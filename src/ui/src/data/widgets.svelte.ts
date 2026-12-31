import type { PageDefinition, WidgetDefinition } from '@cove/sdk/client';
import type { Component } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { ASSETS_ADDRESS } from '#protocol/address.ts';
import type { ServiceInfo, WidgetInfo } from '#protocol/browser.ts';
import { OWN_WIDGETS, PICTURE_WIDGET } from '#protocol/widgets.ts';
import { findCollection, type LiveCollection } from './collections.ts';
import { cove, request } from './cove.svelte.ts';
import { describePluginProblem, findPlugin } from './plugins.svelte.ts';
import Picture from '../widgets/Picture.svelte';

type SavedCollection = ServiceInfo['collections'][string];
type Settings = Record<string, unknown>;

// What a built .svelte file in a plugin's widgets folder exports
interface WidgetFile {
  default: Component<Record<string, unknown>>;
  widget: WidgetDefinition;
}

// The same in its pages folder
interface PageFile {
  default: WidgetFile['default'];
  page: PageDefinition;
}

// What the functions below need to know of a widget or page
type Definition = Pick<WidgetDefinition, 'settings'>;

// Files of plugins, by address. Null when one could not be loaded
const files = new SvelteMap<string, unknown>();
const requested = new Set<string>();

// Cove's own widgets, by type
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

// Its label, or else the author's
export const nameOf = (info: WidgetInfo) => info.label ?? findWidget(info)?.widget.label ?? info.type;

// Whether data is still on its way, or else what the user has to do before the widget or page can be shown
export function checkSettings(definition: Definition, settings: Settings) {
  let isLoading = false;
  let missing: string | undefined;
  const need = (collection: SavedCollection) => {
    const found = findCollection(collection.id);
    isLoading ||= found.isLoading;
    return found;
  };

  for (const [name, setting] of Object.entries(definition.settings)) {
    const { kind, label = name, optional } = setting;
    const value = settings[name] ?? ('default' in setting ? setting.default : undefined);
    if (value === undefined) {
      if (optional) continue;
      const isReference = ['collection', 'service', 'picture'].includes(kind);
      missing ??= isReference ? `Choose a ${kind}` : `${label} is empty`;
    } else if (kind === 'collection') {
      if (need(value as SavedCollection).isDeleted) missing ??= 'Its collection was deleted';
    } else if (kind === 'service') {
      // The services always arrive before the pages and their widgets
      const service = cove.services.find(({ id }) => id === value);
      if (!service) missing ??= 'Its service was deleted';
      else Object.values(service.collections).forEach(need);
    }
  }
  return { isLoading: isLoading && !missing, missing };
}

// The services a widget or page uses, and those that fill its collections
export function findServicesOf(definition: Definition, settings: Settings) {
  const chosen = (kind: 'service' | 'collection') =>
    Object.entries(definition.settings)
      .filter(([name, setting]) => setting.kind === kind && settings[name])
      .map(([name]) => settings[name]);
  const services = chosen('service');
  const collections = (chosen('collection') as SavedCollection[]).map(({ id }) => id);
  return cove.services.filter(
    service =>
      services.includes(service.id) || Object.values(service.collections).some(({ id }) => collections.includes(id)),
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

function readItems({ id, fieldMap }: SavedCollection) {
  const collection = findCollection(id);
  return collection.read().map(record => toItem(collection, fieldMap, record));
}

// The browser does not know which methods a service has, so any other name is taken for one
function openService(id: string) {
  const info = $derived(cove.services.find(service => service.id === id));
  const data = $derived(
    Object.fromEntries(Object.entries(info?.collections ?? {}).map(([name, saved]) => [name, readItems(saved)])),
  );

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
    const prop = $derived.by(() => {
      const value = saved ?? ('default' in setting ? setting.default : undefined);
      if (value === undefined) return;
      if (setting.kind === 'collection') return readItems(value as SavedCollection);
      if (setting.kind === 'service') return openService(value as string);
      return value;
    });
    // A getter, so what reads it is redrawn when it changes
    Object.defineProperty(props, name, { get: () => prop, enumerable: true });
  }
  return props;
}
