import { Collection, onDefinitionChange } from '#core/collection.ts';
import { findUsesOfService, onPagesChange, Page, readCollectionUses } from '#core/pages.ts';
import { onPluginsChange, Plugin } from '#core/plugin.ts';
import { onServicesChange, Service } from '#core/service.ts';
import { onStoreChange, Release } from '#core/store.ts';
import { onThemeChange, readTheme, updateTheme } from '#core/theme.ts';
import { CoveError } from '#core/utils.ts';
import type {
  ClientToCore,
  CollectionData,
  CollectionInfo,
  CoreToClient,
  FieldInfo,
  PageInfo,
  PageTypes,
  PluginInfo,
  ServiceDetails,
  ServiceInfo,
  ServiceTypes,
  StorePlugin,
  Topic,
  WidgetTypes,
} from '#protocol/browser.ts';
import { OWN_WIDGETS } from '#protocol/widgets.ts';
import { Channel, type Connection, type InputOf } from '#protocol/channel.ts';

const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);

const toServiceInfo = (service: Service): ServiceInfo => {
  const { record, state, isRunning, data, savedSecrets, plugin, definition } = service;
  return {
    id: record.id,
    label: record.label,
    plugin: { id: record.plugin, label: plugin?.manifest.label ?? record.plugin },
    type: { id: record.type, label: definition?.label ?? record.type },
    state,
    isRunning,
    data,
    secrets: savedSecrets,
  };
};

function toServiceDetails({ record, definition, savedSecrets, dependents }: Service): ServiceDetails {
  const { id, plugin, type, label, settings } = record;
  return {
    plugin,
    type,
    label,
    settings,
    definition: definition ?? null,
    savedSecrets: savedSecrets.map(({ name }) => name),
    dependents: dependents.map(({ record }) => record.label),
    uses: findUsesOfService(id),
  };
}

function toPluginInfo(plugin: Plugin): PluginInfo {
  const { id, manifest, enabled, isCompatible } = plugin;
  const { label, description, version, cove, services, widgets, pages } = manifest;
  return {
    id,
    label,
    description,
    version,
    cove,
    isEnabled: enabled,
    isCompatible,
    update: Release.findUpdateFor(plugin)?.entry.version ?? null,
    services: services.map(({ label }) => label),
    widgets: widgets.map(({ label }) => label),
    pages: pages.map(({ label }) => label),
  };
}

function listPlugins() {
  const available = Release.list()
    .filter(({ id }) => !Plugin.get(id))
    .map(({ id, entry: { label, description, version, cove }, isCompatible }): StorePlugin => ({
      id,
      label,
      description,
      version,
      needsCove: isCompatible ? null : cove,
    }));
  return {
    installed: Plugin.list().map(toPluginInfo).sort(byLabel),
    available: available.sort(byLabel),
    problem: Release.problem,
  };
}

// Those that can run and have any, by name
const listPluginsWith = (kind: 'services' | 'widgets' | 'pages') =>
  Plugin.list()
    .filter(({ isUsable, manifest }) => isUsable && manifest[kind].length)
    .map(({ id, manifest }) => ({ ...manifest, id }))
    .sort(byLabel);

const listServiceTypes = (): ServiceTypes[] =>
  listPluginsWith('services').map(({ id, label, description, services }) => ({
    id,
    label,
    description,
    services,
  }));

const listWidgetTypes = (): WidgetTypes[] => [
  { id: null, label: 'Cove', widgets: OWN_WIDGETS },
  ...listPluginsWith('widgets').map(({ id, label, widgets }) => ({ id, label, widgets })),
];

const listPageTypes = (): PageTypes[] => listPluginsWith('pages').map(({ id, label, pages }) => ({ id, label, pages }));

function findService(id: string) {
  const service = Service.get(id);
  if (!service) throw new CoveError('This service does not exist any more');
  return service;
}

function findPage(id: string) {
  const page = Page.get(id);
  if (!page) throw new CoveError('This page does not exist any more');
  return page;
}

const listPages = () =>
  Page.list().map(({ record, path }): PageInfo => ({
    id: record.id,
    label: record.label,
    slug: record.slug,
    icon: record.icon,
    path,
    inSidebar: record.position !== null,
    plugin: record.plugin,
    type: record.type,
    settings: record.settings,
  }));

// Stored fields also have their columns, which the browser must not see
const toFieldInfo = ({ id, label, kind, choices }: FieldInfo): FieldInfo => ({ id, label, kind, choices });

function listCollections() {
  const findUses = readCollectionUses();
  return Collection.list().map(({ id, label, fields }): CollectionInfo => ({
    id,
    label,
    fields: fields.map(toFieldInfo),
    uses: findUses(id),
  }));
}

function findCollection(id: string) {
  const collection = Collection.open(id);
  if (!collection) throw new CoveError('This collection does not exist any more');
  return collection;
}

function toCollectionData(id: string, withDeleted?: boolean): CollectionData | null {
  const collection = Collection.open(id);
  if (!collection) return null;

  return {
    label: collection.label,
    fields: collection.fields.map(toFieldInfo),
    ...collection.query('user', { withDeleted }),
  };
}

type Send = <K extends keyof CoreToClient>(method: K, input: InputOf<CoreToClient, K>) => void;

// Each sends its data now and after every change, and returns functions that stop it
const topics = {
  app(send: Send) {
    const sendPlugins = () => send('app.data', { plugins: listPlugins() });
    send('app.data', { pages: listPages(), plugins: listPlugins(), theme: readTheme() });
    return [
      onPagesChange(page => {
        if (page === null) send('app.data', { pages: listPages() });
      }),
      onPluginsChange(sendPlugins),
      onStoreChange(sendPlugins),
      onThemeChange(() => send('app.data', { theme: readTheme() })),
    ];
  },

  services(send: Send) {
    const sendAll = () => send('services.data', { services: Service.list().map(toServiceInfo) });
    sendAll();
    // Plugins have the labels of their services
    return [onServicesChange(sendAll), onPluginsChange(sendAll)];
  },

  collections(send: Send) {
    const sendAll = () => send('collections.data', { collections: listCollections() });
    sendAll();
    // The last two can change what uses a collection
    return [
      onDefinitionChange(sendAll),
      onServicesChange(change => {
        if (change === 'setup') sendAll();
      }),
      onPagesChange(sendAll),
    ];
  },

  page(send: Send, id: string) {
    const sendAll = () => {
      const dashboard = Page.get(id)?.readDashboard() ?? { widgets: [], layouts: { desktop: {} } };
      send('page.data', { id, ...dashboard });
    };
    sendAll();
    return [
      onPagesChange(page => {
        if (page === id) sendAll();
      }),
    ];
  },

  collection(send: Send, id: string, withDeleted?: boolean) {
    const sendAll = () => send('collection.data', { id, withDeleted, data: toCollectionData(id, withDeleted) });
    sendAll();
    const stops = [
      onDefinitionChange(collection => {
        if (collection.id === id) sendAll();
      }),
    ];
    const collection = Collection.open(id);
    if (collection) {
      stops.push(collection.onRecordsChange('user', records => send('collection.changed', { id, records })));
    }
    return stops;
  },
};

function startTopic(send: Send, input: Topic) {
  if (input.topic === 'collection') return topics.collection(send, input.id, input.withDeleted);
  if (input.topic === 'page') return topics.page(send, input.id);
  return topics[input.topic](send);
}

function keyOf(input: Topic) {
  if (!('id' in input)) return input.topic;
  const deleted = 'withDeleted' in input && input.withDeleted ? ' withDeleted' : '';
  return `${input.topic} ${input.id}${deleted}`;
}

function describeError(error: unknown) {
  if (error instanceof CoveError) return error.message;
  console.error(error);
  return 'Internal error';
}

export function connectClient(connection: Connection) {
  const subscriptions = new Map<string, (() => void)[]>();

  const handlers: ClientToCore = {
    ping() {},
    subscribe(input) {
      const key = keyOf(input);
      if (!subscriptions.has(key)) subscriptions.set(key, startTopic(send, input));
    },
    unsubscribe(input) {
      const key = keyOf(input);
      subscriptions.get(key)?.forEach(stop => stop());
      subscriptions.delete(key);
    },
    // A new collection starts with one text field
    'collection.create': ({ label, shape = { Name: { kind: 'text' } } }) => Collection.create(label, shape),
    'collection.update'({ id, label }) {
      const collection = findCollection(id);
      if (label !== undefined) collection.rename(label);
    },
    'collection.delete': ({ id }) => Collection.delete(id),
    'collection.saveField'({ id, field, timezone, ...values }) {
      const collection = findCollection(id);
      if (field === undefined) return { field: collection.addField(values).id, lost: 0 };
      return { field, lost: collection.updateField(field, values, timezone) };
    },
    'collection.removeField': ({ id, field }) => findCollection(id).removeField(field),
    'records.query': ({ collection, after, withDeleted }) =>
      findCollection(collection).query('user', { after, withDeleted }),
    'records.save': ({ collection, records }) =>
      findCollection(collection)
        .save(records, 'user')
        .map(record => record.id),
    'records.delete'({ collection, records }) {
      findCollection(collection).delete(records, 'user');
    },
    'records.restore'({ collection, records }) {
      findCollection(collection).restore(records);
    },
    'theme.update': changes => updateTheme(changes),
    'page.save'({ id, ...values }) {
      if (id === undefined) Page.create(values);
      else findPage(id).save(values);
    },
    'page.order': ({ ids }) => Page.order(ids),
    'page.arrange': ({ id, ...dashboard }) => findPage(id).arrange(dashboard),
    'page.delete': ({ id }) => findPage(id).delete(),
    'plugin.check': () => Release.check(),
    'plugin.install'({ id }) {
      const release = Release.get(id);
      if (!release) throw new CoveError('This plugin is not in the list any more');
      return release.install();
    },
    'plugin.enable': ({ id, isEnabled }) => Plugin.setEnabled(id, isEnabled),
    'plugin.remove': ({ id }) => Plugin.remove(id),
    'widget.types': listWidgetTypes,
    'page.types': listPageTypes,
    'service.types': listServiceTypes,
    'service.read': ({ id }) => toServiceDetails(findService(id)),
    'service.save'({ id, ...values }) {
      if (id === undefined) Service.create(values);
      else findService(id).save(values);
    },
    'service.delete'({ id }) {
      findService(id).delete();
    },
    'service.changeSecret'({ id, name, value }) {
      findService(id).changeSecret(name, value);
    },
    'service.call'({ service, method, args }) {
      return findService(service).call(method, args);
    },
  };

  const browser = new Channel<ClientToCore, CoreToClient>(connection, handlers, describeError);
  // Fails only when the tab is gone
  const send: Send = (method, input) =>
    void browser.request(method, input).catch(error => {
      if (connection.connected) console.error(error);
    });

  connection.on('disconnect', () => {
    for (const stops of subscriptions.values()) stops.forEach(stop => stop());
  });
}
