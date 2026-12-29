import { CoveError } from '#core/errors.ts';
import { Collection, findReferencedFields, onDefinitionChange } from '#core/collection.ts';
import {
  deletePage,
  findWidgetsWithService,
  findWidgetUsesOf,
  onPagesChange,
  orderPages,
  readDashboard,
  readPageList,
  saveDashboard,
  savePage,
} from '#core/pages.ts';
import { Plugin } from '#core/plugin.ts';
import { secrets } from '#core/secrets.ts';
import type {
  ClientToCore,
  CollectionData,
  CollectionInfo,
  CoreToClient,
  FieldInfo,
  ServiceDetails,
  ServiceInfo,
  ServiceTypes,
  Topic,
  WidgetTypes,
} from '#protocol/browser.ts';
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
    widgets: findWidgetsWithService(id),
  };
}

// Those that are turned on and have any, by name
const listPluginsWith = (kind: 'services' | 'widgets') =>
  Plugin.list()
    .filter(({ enabled, manifest }) => enabled && manifest[kind].length)
    .map(({ id, manifest }) => ({ ...manifest, id }))
    .sort((a, b) => a.label.localeCompare(b.label));

const listServiceTypes = (): ServiceTypes[] =>
  listPluginsWith('services').map(({ id, label, description, services }) => ({
    id,
    label,
    description,
    services,
  }));

const listWidgetTypes = (): WidgetTypes[] =>
  listPluginsWith('widgets').map(({ id, label, widgets }) => ({ id, label, widgets }));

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

function toCollectionData(id: string): CollectionData | null {
  const collection = Collection.open(id);
  if (!collection) return null;

  return {
    fields: collection.fields.map(toFieldInfo),
    records: collection.query(),
  };
}

type Send = <K extends keyof CoreToClient>(method: K, input: InputOf<CoreToClient, K>) => void;

// Each sends its data now and after every change, and returns a function that stops it
const topics = {
  pages(send: Send) {
    const sendAll = () => send('pages.data', { pages: readPageList() });
    sendAll();
    return onPagesChange(page => {
      if (page === null) sendAll();
    });
  },

  services(send: Send) {
    const sendAll = () => send('services.data', { services: Service.list().map(toServiceInfo) });
    sendAll();
    return onServicesChange(sendAll);
  },

  collections(send: Send) {
    const sendAll = () => send('collections.data', { collections: listCollections() });
    sendAll();
    // The last two can change what uses a collection
    const stops = [onDefinitionChange(sendAll), onServicesChange(sendAll), onPagesChange(sendAll)];
    return () => stops.forEach(stop => stop());
  },

  page(send: Send, id: string) {
    const sendAll = () => send('page.data', { id, ...readDashboard(id) });
    sendAll();
    return onPagesChange(page => {
      if (page === id) sendAll();
    });
  },

  collection(send: Send, id: string) {
    const sendAll = () => send('collection.data', { id, data: toCollectionData(id) });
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

const startTopic = (send: Send, input: Topic) =>
  'id' in input ? topics[input.topic](send, input.id) : topics[input.topic](send);

const keyOf = (input: Topic) => ('id' in input ? `${input.topic} ${input.id}` : input.topic);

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
    'collection.save'({ id, records }) {
      const collection = Collection.open(id);
      if (!collection) throw new CoveError('This collection does not exist any more');
      collection.save(records, 'user');
    },
    'page.create'(values) {
      savePage(values);
    },
    'page.save'({ id, ...values }) {
      savePage(values, id);
    },
    'page.order': ({ ids }) => orderPages(ids),
    'page.arrange': ({ id, ...dashboard }) => saveDashboard(id, dashboard),
    'page.delete': ({ id }) => deletePage(id),
    'widget.types': listWidgetTypes,
    'service.types': listServiceTypes,
    'service.read': ({ id }) => toServiceDetails(findService(id)),
    'service.create'({ plugin, type, label, settings, secrets }) {
      Service.create({ plugin, type, label, settings, secrets });
    },
    'service.save'({ id, label, settings, secrets }) {
      const service = findService(id);
      service.save({ ...service.record, label, settings, secrets });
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
