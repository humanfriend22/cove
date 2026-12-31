import {
  createDocument,
  createFolder,
  deleteDocument,
  deleteFolder,
  listDocuments,
  listFolders,
  onDocumentsChange,
  readDocument,
  saveDocument,
  updateDocument,
  updateFolder,
} from '#core/documents.ts';
import { CoveError } from '#core/errors.ts';
import { Collection, findReferencedFields, onDefinitionChange } from '#core/collection.ts';
import {
  deletePage,
  findWidgetsWith,
  pinDocument,
  findWidgetUsesOf,
  onPagesChange,
  orderPages,
  readDashboard,
  readPageList,
  saveDashboard,
  savePage,
} from '#core/pages.ts';
import { onPluginsChange, Plugin } from '#core/plugin.ts';
import { checkStore, findUpdate, installFromStore, onStoreChange, readStore } from '#core/store.ts';
import { COVE_MAJOR_VERSION } from '#core/version.ts';
import { onThemeChange, readTheme, updateTheme } from '#core/theme.ts';
import { secrets } from '#core/secrets.ts';
import type {
  ClientToCore,
  CollectionData,
  CollectionInfo,
  CoreToClient,
  FieldInfo,
  PluginInfo,
  ServiceDetails,
  ServiceInfo,
  ServiceTypes,
  StorePlugin,
  Topic,
  WidgetTypes,
} from '#protocol/browser.ts';
import { OWN_WIDGETS } from '#protocol/widgets.ts';
import { onServicesChange, Service } from '#core/service.ts';
import { Channel, type Connection, type InputOf } from '#protocol/channel.ts';

const toServiceInfo = (service: Service): ServiceInfo => {
  const { record, state, isRunning, collections, plugin, definition } = service;
  return {
    id: record.id,
    label: record.label,
    plugin: { id: record.plugin, label: plugin?.manifest.label ?? record.plugin },
    type: { id: record.type, label: definition?.label ?? record.type },
    state,
    isRunning,
    collections,
  };
};

function toServiceDetails({ record, definition, dependents }: Service): ServiceDetails {
  const { id, plugin, type, label, settings } = record;
  return {
    plugin,
    type,
    label,
    settings,
    definition: definition ?? null,
    savedSecrets: Object.entries(definition?.settings ?? {})
      .filter(([name, { kind }]) => kind === 'secret' && secrets.get(id, name) !== undefined)
      .map(([name]) => name),
    dependents: dependents.map(({ record }) => record.label),
    widgets: findWidgetsWith('service', id),
  };
}

function toPluginInfo(plugin: Plugin): PluginInfo {
  const { id, manifest, enabled, isCompatible } = plugin;
  const { label, description, version, cove, services, widgets } = manifest;
  return {
    id,
    label,
    description,
    version,
    cove,
    isEnabled: enabled,
    isCompatible,
    update: findUpdate(plugin),
    services: services.map(({ label }) => label),
    widgets: widgets.map(({ label }) => label),
  };
}

function listPlugins() {
  const byLabel = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label);
  const { entries, problem } = readStore();
  const available = [...entries]
    .filter(([id]) => !Plugin.get(id))
    .map(([id, { label, description, version, cove }]): StorePlugin => ({
      id,
      label,
      description,
      version,
      needsCove: cove === COVE_MAJOR_VERSION ? null : cove,
    }));
  return {
    installed: Plugin.list().map(toPluginInfo).sort(byLabel),
    available: available.sort(byLabel),
    problem,
  };
}

// Those that can run and have any, by name
const listPluginsWith = (kind: 'services' | 'widgets') =>
  Plugin.list()
    .filter(({ isUsable, manifest }) => isUsable && manifest[kind].length)
    .map(({ id, manifest }) => ({ ...manifest, id }))
    .sort((a, b) => a.label.localeCompare(b.label));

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

function findService(id: string) {
  const service = Service.get(id);
  if (!service) throw new CoveError('This service does not exist any more');
  return service;
}

// Stored fields also have their columns, which the browser must not see
const toFieldInfo = ({ id, label, kind, choices }: FieldInfo): FieldInfo => ({
  id,
  label,
  kind,
  ...(choices && { choices }),
});

const listCollections = () =>
  Collection.list().map(({ id, label, fields }): CollectionInfo => ({
    id,
    label,
    fields: fields.map(toFieldInfo),
    uses: [
      ...Service.list().flatMap(({ record }) => {
        const fields = findReferencedFields(record.settings, id);
        return fields ? [{ by: 'service' as const, label: record.label, fields }] : [];
      }),
      ...findWidgetUsesOf(id),
    ],
  }));

function findCollection(id: string) {
  const collection = Collection.open(id);
  if (!collection) throw new CoveError('This collection does not exist any more');
  return collection;
}

function toCollectionData(id: string, withDeleted?: boolean): CollectionData | null {
  const collection = Collection.open(id);
  if (!collection) return null;

  return {
    fields: collection.fields.map(toFieldInfo),
    ...collection.query('user', { withDeleted }),
  };
}

type Send = <K extends keyof CoreToClient>(method: K, input: InputOf<CoreToClient, K>) => void;

// Each sends its data now and after every change, and returns a function that stops it
const topics = {
  app(send: Send) {
    const sendPlugins = () => send('app.data', { plugins: listPlugins() });
    send('app.data', { pages: readPageList(), plugins: listPlugins(), theme: readTheme() });
    const stops = [
      onPagesChange(page => {
        if (page === null) send('app.data', { pages: readPageList() });
      }),
      onPluginsChange(sendPlugins),
      onStoreChange(sendPlugins),
      onThemeChange(() => send('app.data', { theme: readTheme() })),
    ];
    return () => stops.forEach(stop => stop());
  },

  services(send: Send) {
    const sendAll = () => send('services.data', { services: Service.list().map(toServiceInfo) });
    sendAll();
    return onServicesChange(sendAll);
  },

  documents(send: Send) {
    const sendAll = () => send('documents.data', { folders: listFolders(), documents: listDocuments() });
    sendAll();
    return onDocumentsChange(document => {
      if (document) send('documents.changed', { document });
      else sendAll();
    });
  },

  collections(send: Send) {
    const sendAll = () => send('collections.data', { collections: listCollections() });
    sendAll();
    // The last two can change what uses a collection
    const stops = [
      onDefinitionChange(sendAll),
      onServicesChange(change => {
        if (change === 'setup') sendAll();
      }),
      // Also called with null after a page's widgets were saved
      onPagesChange(page => {
        if (page === null) sendAll();
      }),
    ];
    return () => stops.forEach(stop => stop());
  },

  page(send: Send, id: string) {
    const sendAll = () => send('page.data', { id, ...readDashboard(id) });
    sendAll();
    return onPagesChange(page => {
      if (page === id) sendAll();
    });
  },

  collection(send: Send, id: string, withDeleted?: boolean) {
    const sendAll = () => send('collection.data', { id, withDeleted, data: toCollectionData(id, withDeleted) });
    sendAll();
    const stopDefinition = onDefinitionChange(collection => {
      if (collection === id) sendAll();
    });
    const stopRecords = Collection.open(id)?.onRecordsChange('user', records =>
      send('collection.changed', { id, records }),
    );
    return () => {
      stopDefinition();
      stopRecords?.();
    };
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
  const subscriptions = new Map<string, () => void>();

  const handlers: ClientToCore = {
    ping() {},
    subscribe(input) {
      const key = keyOf(input);
      if (!subscriptions.has(key)) subscriptions.set(key, startTopic(send, input));
    },
    unsubscribe(input) {
      const key = keyOf(input);
      subscriptions.get(key)?.();
      subscriptions.delete(key);
    },
    // A new collection starts with one text field
    'collection.create': ({ label }) => Collection.create(label, { Name: { kind: 'text' } }).id,
    'collection.update'({ id, label }) {
      const collection = findCollection(id);
      if (label !== undefined) collection.rename(label);
    },
    'collection.delete'({ id }) {
      Collection.delete(id);
      Service.restartUsersOf(id);
    },
    'collection.saveField'({ id, field, label, kind, choices, timezone }) {
      const collection = findCollection(id);
      const values = { kind, ...(choices && { choices }) };
      if (field === undefined) return { field: collection.addField(label, values).id, lost: 0 };
      const lost = collection.updateField(field, { label, ...values }, timezone);
      Service.restartUsersOf(id);
      return { field, lost };
    },
    'collection.removeField'({ id, field }) {
      findCollection(id).removeField(field);
      Service.restartUsersOf(id);
    },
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
    'document.read'({ id }) {
      const document = readDocument(id);
      if (!document) throw new CoveError('This document does not exist any more');
      return document;
    },
    'document.create': ({ folder }) => createDocument(folder),
    'document.save': ({ id, version, content }) => saveDocument(id, { version, content }),
    'document.update': ({ id, ...changes }) => updateDocument(id, changes),
    'document.delete': ({ id }) => deleteDocument(id),
    'document.pin'({ id }) {
      const document = readDocument(id);
      if (!document) throw new CoveError('This document does not exist any more');
      pinDocument(id, document.title);
    },
    'document.widgets': ({ id }) => findWidgetsWith('document', id),
    'folder.create': ({ parent, name }) => createFolder(parent, name),
    'folder.update': ({ path, ...changes }) => updateFolder(path, changes),
    'folder.delete': ({ path }) => deleteFolder(path),
    'theme.update': changes => updateTheme(changes),
    'page.save'({ id, ...values }) {
      savePage(values, id);
    },
    'page.order': ({ ids }) => orderPages(ids),
    'page.arrange': ({ id, ...dashboard }) => saveDashboard(id, dashboard),
    'page.delete': ({ id }) => deletePage(id),
    'plugin.check': checkStore,
    'plugin.install': ({ id }) => installFromStore(id),
    'plugin.enable': ({ id, isEnabled }) => Plugin.setEnabled(id, isEnabled),
    'plugin.remove': ({ id }) => Plugin.remove(id),
    'widget.types': listWidgetTypes,
    'service.types': listServiceTypes,
    'service.read': ({ id }) => toServiceDetails(findService(id)),
    'service.save'({ id, ...values }) {
      if (id === undefined) return void Service.create(values);
      const service = findService(id);
      const { plugin, type } = service.record;
      if (values.plugin !== plugin || values.type !== type) {
        throw new CoveError('A service cannot become one of another type');
      }
      service.save(values);
    },
    'service.delete'({ id }) {
      findService(id).delete();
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
    for (const stop of subscriptions.values()) stop();
  });
}
