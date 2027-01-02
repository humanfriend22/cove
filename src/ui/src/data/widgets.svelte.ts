import type { SavedCollection } from '@cove/sdk/builders';
import type { PageDefinition, WidgetDefinition } from '@cove/sdk/client';
import type { Component } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { ASSETS_ADDRESS } from '#protocol/address.ts';
import type { WidgetInfo } from '#protocol/browser.ts';
import {
  findChosenServices,
  findSavedCollections,
  isSavedCollection,
  labelOf,
  listLeaves,
  mapSetting,
  valueOf,
} from '#protocol/settings.ts';
import { OWN_WIDGETS, PICTURE_WIDGET } from '#protocol/widgets.ts';
import { findCollection, type LiveCollection } from './collections.ts';
import { cove, request } from './cove.svelte.ts';
import { describePluginProblem, findPlugin } from './plugins.svelte.ts';
import Picture from '../widgets/Picture.svelte';

type Settings = Record<string, unknown>;

// A built .svelte file in a plugin's widgets folder
interface WidgetFile {
  default: Component<Record<string, unknown>>;
  widget: WidgetDefinition;
}

// And one in its pages folder
interface PageFile {
  default: WidgetFile['default'];
  page: PageDefinition;
}

// What the functions below need to know of a widget or page
type Definition = Pick<WidgetDefinition, 'settings'>;

// Files of plugins, by address. Null when one could not be loaded
const files = new SvelteMap<string, unknown>();
const requested = new Set<string>();

const OWN_FILES: Record<string, WidgetFile> = {
  [PICTURE_WIDGET]: {
    default: Picture as unknown as WidgetFile['default'],
    widget: OWN_WIDGETS.find(({ id }) => id === PICTURE_WIDGET)!,
  },
};

async function loadFile(address: string) {
  try {
    files.set(address, await import(/* @vite-ignore */ address));
  } catch (error) {
    console.error(error);
    files.set(address, null);
  }
}

// Undefined while it is loading, and null when it could not be loaded
function findPluginFile<T>(plugin: string, path: string) {
  if (!cove.plugins) return;
  const found = findPlugin(plugin);
  if (!found || describePluginProblem(plugin)) return null;
  // With its version and Cove, or an open page would keep the file from before an update
  const address = `${ASSETS_ADDRESS}/plugins/${plugin}/ui/${path}.js?v=${found.version}-${found.cove}`;
  if (!requested.has(address)) {
    requested.add(address);
    void loadFile(address);
  }
  return files.get(address) as T | null | undefined;
}

export const findWidget = ({ plugin, type }: Pick<WidgetInfo, 'plugin' | 'type'>) =>
  plugin === null ? (OWN_FILES[type] ?? null) : findPluginFile<WidgetFile>(plugin, `widgets/${type}`);

export const findPluginPage = (plugin: string, type: string) => findPluginFile<PageFile>(plugin, `pages/${type}`);

export const nameOf = (info: WidgetInfo) => info.label ?? findWidget(info)?.widget.label ?? info.type;

// Whether data is still on its way, or what the user has to do first
export function checkSettings(definition: Definition, settings: Settings) {
  let isLoading = false;
  let missing: string | undefined;
  const need = (collection: SavedCollection) => {
    const found = findCollection(collection.id);
    isLoading ||= found.isLoading;
    // Called again after each batch, until every record is there
    void found.loadMore();
    return found;
  };

  for (const [name, setting] of Object.entries(definition.settings)) {
    if (setting.kind !== 'list' || setting.optional) continue;
    const rows = settings[name] as unknown[] | undefined;
    if (!rows?.length) missing ??= `Add a ${setting.itemLabel ?? 'row'}`;
  }

  for (const leaf of listLeaves(definition.settings, settings)) {
    const { kind, optional } = leaf.setting;
    const value = valueOf(leaf);
    if (value === undefined) {
      if (optional) continue;
      const isReference = ['collection', 'service', 'picture'].includes(kind);
      missing ??= isReference ? `Choose a ${kind}` : `${labelOf(leaf)} is empty`;
    } else if (kind === 'collection') {
      if (need(value as SavedCollection).isDeleted) missing ??= 'Its collection was deleted';
    } else if (kind === 'service') {
      // The services always arrive before the pages and their widgets
      const service = cove.services.find(({ id }) => id === value);
      if (!service) missing ??= 'Its service was deleted';
      else findSavedCollections(service.data).forEach(need);
    }
  }
  return { isLoading: isLoading && !missing, missing };
}

// The services a widget or page uses, and those that fill its collections
export function findServicesOf(definition: Definition, settings: Settings) {
  const services = findChosenServices(definition.settings, settings);
  const collections = findSavedCollections(settings).map(({ id }) => id);
  return cove.services.filter(
    service =>
      services.includes(service.id) || findSavedCollections(service.data).some(({ id }) => collections.includes(id)),
  );
}

// Assigning to a field shows the new value and saves it
function toItem(
  collection: LiveCollection,
  fieldMap: SavedCollection['fieldMap'],
  record: ReturnType<LiveCollection['read']>[number],
) {
  const item = { id: record.id };
  for (const [name, field] of Object.entries(fieldMap)) {
    Object.defineProperty(item, name, {
      enumerable: true,
      get: () => record[field],
      set(value: unknown) {
        // bind:checked does this to an empty field when it is shown, without anyone clicking
        if (value === false && record[field] === null) return;
        record[field] = value;
        collection.change(record.id, field, value);
      },
    });
  }
  return item;
}

// What LiveRecords describes in the SDK
function readItems({ id, fieldMap }: SavedCollection) {
  const collection = findCollection(id);
  const items = collection.read().map(record => toItem(collection, fieldMap, record));
  // A matched field may have been removed from the collection since
  const matched = Object.entries(fieldMap).filter(([, field]) => collection.fields.some(({ id }) => id === field));
  return Object.assign(items, {
    id,
    label: collection.label,
    fields: matched.map(([name]) => name),
    async add(values: Record<string, unknown>) {
      const record = Object.fromEntries(matched.map(([name, field]) => [field, values[name]]));
      const [added] = await request('records.save', { collection: id, records: [record] });
      return added;
    },
    async remove(record: number) {
      await request('records.delete', { collection: id, records: [record] });
    },
  });
}

// Puts the records in place of each collection in a service's data. It has no definition to go by
function readData(value: unknown): unknown {
  if (isSavedCollection(value)) return readItems(value);
  if (Array.isArray(value)) return value.map(readData);
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, readData(inner)]));
}

// The browser does not know which methods a service has, so any other name is taken for one
function openService(id: string) {
  const info = $derived(cove.services.find(service => service.id === id));
  const data = $derived(readData(info?.data ?? {}));

  return new Proxy(
    {},
    {
      get(_, name) {
        if (name === 'data') return data;
        if (name === 'running') return info?.isRunning ?? false;
        // JavaScript looks for then on anything that is awaited
        if (typeof name === 'symbol' || name === 'then') return;
        return (...args: unknown[]) => request('service.call', { service: id, method: name, args });
      },
    },
  );
}

// Turns the saved settings of a card or page into props, which follow every change.
// Settings are a function for the same reason
export function buildProps(definition: Definition, settings: () => Settings) {
  const props: Record<string, unknown> = {};
  for (const [name, setting] of Object.entries(definition.settings)) {
    const saved = $derived(settings()[name]);
    const prop = $derived(
      mapSetting(name, setting, saved, leaf => {
        const value = valueOf(leaf);
        if (value === undefined) return;
        if (leaf.setting.kind === 'collection') return readItems(value as SavedCollection);
        if (leaf.setting.kind === 'service') return openService(value as string);
        return value;
      }),
    );
    // A getter, so what reads it is redrawn when it changes
    Object.defineProperty(props, name, { get: () => prop, enumerable: true });
  }
  return props;
}
