import type { WidgetDefinition } from '@cove/sdk/client';
import type { Component } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import type { ServiceInfo, WidgetInfo } from '#protocol/browser.ts';
import {
  DOCUMENT_WIDGET,
  OWN_WIDGETS,
  PICTURE_WIDGET,
  RECENT_DOCUMENTS_WIDGET,
} from '#protocol/widgets.ts';
import { findCollection, type LiveCollection } from './collections.ts';
import { cove, request } from './cove.svelte.ts';
import { describePluginProblem, findPlugin } from './plugins.svelte.ts';
import type { SettingDefinitions } from './settings.ts';

type SavedCollection = ServiceInfo['collections'][string];
type Settings = Record<string, unknown>;

// What a built .svelte file in a plugin's widgets folder exports
interface WidgetFile {
  default: Component<Record<string, unknown>>;
  widget: WidgetDefinition;
}

// By address. Null when it could not be loaded
const files = new SvelteMap<string, WidgetFile | null>();
const requested = new Set<string>();

// Loaded only when one is shown, since a document brings the whole editor
const OWN_FILES: Record<string, () => Promise<Pick<WidgetFile, 'default'>>> = {
  [DOCUMENT_WIDGET]: async () =>
    (await import('../widgets/Document.svelte')) as unknown as WidgetFile,
  [RECENT_DOCUMENTS_WIDGET]: async () =>
    (await import('../widgets/RecentDocuments.svelte')) as unknown as WidgetFile,
  [PICTURE_WIDGET]: async () =>
    (await import('../widgets/Picture.svelte')) as unknown as WidgetFile,
};

async function loadOwn(type: string): Promise<WidgetFile | null> {
  const widget = OWN_WIDGETS.find(({ id }) => id === type);
  const load = OWN_FILES[type];
  return widget && load ? { default: (await load()).default, widget } : null;
}

async function loadFile(address: string, load: () => Promise<WidgetFile | null>) {
  try {
    files.set(address, await load());
  } catch (error) {
    console.error(error);
    files.set(address, null);
  }
}

// Undefined while it is loading, and null when it could not be loaded
export function findWidget({ plugin, type }: Pick<WidgetInfo, 'plugin' | 'type'>) {
  if (plugin !== null) {
    if (!cove.plugins) return;
    if (describePluginProblem(plugin)) return null;
  }
  const found = plugin === null ? undefined : findPlugin(plugin);
  // With its version and Cove, or an open page would keep the file from before an update
  const address = found
    ? `/assets/plugins/${plugin}/ui/${type}.js?v=${found.version}-${found.cove}`
    : type;
  if (!requested.has(address)) {
    requested.add(address);
    void loadFile(address, () =>
      plugin === null ? loadOwn(type) : import(/* @vite-ignore */ address),
    );
  }
  return files.get(address);
}

export const usesDocuments = (settings: SettingDefinitions) =>
  Object.values(settings).some(({ kind }) => kind === 'document' || kind === 'folder');

// Its label, or else that of the document it shows, or else the author's
export function nameOf(info: WidgetInfo) {
  if (info.label) return info.label;
  const widget = findWidget(info)?.widget;
  const setting = Object.entries(widget?.settings ?? {}).find(
    ([, { kind }]) => kind === 'document',
  );
  const shown = setting && cove.documents?.find(({ id }) => id === info.settings[setting[0]]);
  return shown?.title ?? widget?.label ?? info.type;
}

// Whether data is still on its way, or else what the user has to do before the widget can be shown
export function checkSettings(widget: WidgetDefinition, settings: Settings) {
  let isLoading = usesDocuments(widget.settings) && !cove.documents;
  let missing: string | undefined;
  const need = (collection: SavedCollection) => {
    const found = findCollection(collection.id);
    isLoading ||= found.isLoading;
    return found;
  };

  for (const [name, setting] of Object.entries(widget.settings)) {
    const { kind, label = name, optional } = setting;
    const value = settings[name] ?? ('default' in setting ? setting.default : undefined);
    if (value === undefined) {
      if (optional) continue;
      const isReference = ['collection', 'service', 'document', 'picture'].includes(kind);
      missing ??= isReference ? `Choose a ${kind}` : `${label} is empty`;
    } else if (kind === 'collection') {
      if (need(value as SavedCollection).isDeleted) missing ??= 'Its collection was deleted';
    } else if (kind === 'service') {
      // The services always arrive before the widgets of a page
      const service = cove.services.find(({ id }) => id === value);
      if (!service) missing ??= 'Its service was deleted';
      else Object.values(service.collections).forEach(need);
    } else if (kind === 'document') {
      if (cove.documents && !cove.documents.some(({ id }) => id === value)) {
        missing ??= 'This document was deleted';
      }
    } else if (kind === 'folder') {
      if (cove.documents && !cove.folders.includes(value as string)) {
        missing ??= 'This folder was renamed, moved or deleted';
      }
    }
  }
  return { isLoading: isLoading && !missing, missing };
}

// The services a widget uses, and those that fill its collections
export function findServicesOf(widget: WidgetDefinition, settings: Settings) {
  const chosen = (kind: 'service' | 'collection') =>
    Object.entries(widget.settings)
      .filter(([name, setting]) => setting.kind === kind && settings[name])
      .map(([name]) => settings[name]);
  const services = chosen('service');
  const collections = (chosen('collection') as SavedCollection[]).map(({ id }) => id);
  return cove.services.filter(
    service =>
      services.includes(service.id) ||
      Object.values(service.collections).some(({ id }) => collections.includes(id)),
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
    Object.fromEntries(
      Object.entries(info?.collections ?? {}).map(([name, saved]) => [name, readItems(saved)]),
    ),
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

// Turns a card's saved settings into its widget's props, which follow every change.
// Settings are a function for the same reason
export function buildProps(widget: WidgetDefinition, settings: () => Settings) {
  const props: Record<string, unknown> = {};
  for (const [name, setting] of Object.entries(widget.settings)) {
    const saved = $derived(settings()[name]);
    const prop = $derived.by(() => {
      const value = saved ?? ('default' in setting ? setting.default : undefined);
      if (value === undefined) return;
      if (setting.kind === 'collection') return readItems(value as SavedCollection);
      if (setting.kind === 'service') return openService(value as string);
      return value;
    });
    // A getter, so a widget that reads it is redrawn when it changes
    Object.defineProperty(props, name, { get: () => prop, enumerable: true });
  }
  return props;
}
