import { and, eq } from 'drizzle-orm';
import type { openChannel } from '#runtime/channel.ts';
import type { CoreMethods, PluginMethods } from '#runtime/protocol.ts';
import type { CollectionSetting, SavedCollection, Setting } from '#sdk/builders.ts';
import { SettingError, type ServiceDefinition } from '#sdk/service.ts';
import { Collection } from './collection.ts';
import { db } from './db.ts';
import { services } from './schema.ts';
import type { Secrets } from './secrets.ts';
import { toFieldNames } from './values.ts';

const RETRY_WAITS_MS = [1_000, 10_000, 60_000, 300_000];
export const resolveRetryWaitDuration = (failures: number) =>
  RETRY_WAITS_MS[Math.min(failures, RETRY_WAITS_MS.length - 1)];

export interface MappedCollection {
  collection: Collection;
  // field name, cove id. Null when the user has not matched the field: it reads empty and is not saved
  fieldMap: Record<string, string | null>;
}

export interface ServiceConfig {
  id: string;
  type: string;
  label: string;
  settings: Record<string, unknown>;
  // Ids of the services it depends on
  needs: string[];
  // setting name, mapped collection
  collections: Map<string, MappedCollection>;
}

export type PluginChannel = ReturnType<typeof openChannel<CoreMethods, PluginMethods>>;

type ServiceStatus = Parameters<CoreMethods['service.status']>[0];

type StopState = 'waiting' | 'needsSetup' | 'stopping';

interface ServiceEventHandlers {
  status: CoreMethods['service.status'];
  running(): void;
}

export class Service {
  readonly config: ServiceConfig;
  // A function, because a restarted process has a new channel
  readonly #channel: () => PluginChannel;
  readonly #eventHandlers: ServiceEventHandlers;

  #state: StopState | 'starting' | 'running' | 'failed' = 'waiting';
  #error: string | null = null;
  #failures = 0;
  #retryTimer: NodeJS.Timeout | undefined;

  // restart logic
  #attempt = 0;
  #stopped: Promise<unknown> = Promise.resolve();
  #stopListening: (() => void)[] = [];

  constructor(
    config: ServiceConfig,
    channel: () => PluginChannel,
    eventHandlers: ServiceEventHandlers,
  ) {
    this.config = config;
    this.#channel = channel;
    this.#eventHandlers = eventHandlers;
  }

  get state() {
    return this.#state;
  }

  get isActive() {
    return this.#state === 'starting' || this.#state === 'running';
  }

  async start() {
    const { id, type, settings } = this.config;
    const attempt = this.#enter('starting');
    this.reportError(null);
    try {
      await this.#stopped;
      if (attempt !== this.#attempt) return;
      // Before start() has finished, so it misses no change made after it read its records
      this.#listen();
      await this.#channel().request('service.start', { service: id, type, settings });
      if (attempt !== this.#attempt) return;
      this.#state = 'running';
      this.#failures = 0;
      this.#eventHandlers.running();
    } catch {
      // The plugin's process has already reported the error
      if (attempt !== this.#attempt) return;
      this.#enter('failed');
      this.#retryTimer = setTimeout(
        () => void this.start(),
        resolveRetryWaitDuration(this.#failures),
      );
      this.#failures++;
    }
  }

  stop(state: StopState, stopDependents: () => Promise<unknown>) {
    const wasActive = this.isActive;
    // A service with a problem of its own does not start waiting for another
    if (state !== 'waiting' || wasActive || this.#state === 'failed') this.#enter(state);
    if (wasActive) {
      this.#stopped = stopDependents()
        .then(() => this.#channel().request('service.stop', { service: this.config.id }))
        // Fails only when the process is gone, and then the service has stopped too
        .catch(() => {});
    }
    return this.#stopped;
  }

  // The plugin starts it again together with the process
  crashed() {
    if (this.#state === 'stopping' || this.#state === 'needsSetup') return;
    this.#enter('waiting');
    this.reportError('Crashed, trying again');
  }

  reportError(error: string | null, needsSetup = false) {
    if (error !== null && error === this.#error) return;
    this.#error = error;
    this.#eventHandlers.status({ service: this.config.id, error, needsSetup });
  }

  resolveMappedCollection(name: string) {
    const mapped = this.config.collections.get(name);
    if (!mapped) throw new Error(`Service ${this.config.id} has no collection ${name}`);
    return mapped;
  }

  #listen() {
    const { id, collections } = this.config;
    this.#stopListening = [...collections].map(([name, mapped]) =>
      mapped.collection.onChange(id, (rows, by) => {
        if (by === id) return;
        const records = rows.map(row => ({
          ...toFieldNames(mapped, row),
          deleted: row.deletedBy !== null,
        }));
        // Fails only when the process is gone, and then the service starts again anyway
        this.#channel()
          .request('data.changed', { service: id, collection: name, records })
          .catch(() => {});
      }),
    );
  }

  #enter(state: Service['state']) {
    clearTimeout(this.#retryTimer);
    for (const stop of this.#stopListening.splice(0)) stop();
    this.#state = state;
    return ++this.#attempt;
  }
}

type ServiceRow = typeof services.$inferSelect;

export function readServices(plugin: string) {
  return db
    .select()
    .from(services)
    .where(and(eq(services.plugin, plugin), eq(services.state, 'active')))
    .all();
}

export const readService = (id: string) =>
  db.select().from(services).where(eq(services.id, id)).get();

const isRequired = (setting: Setting) => !setting.optional && !('default' in setting);

function toFieldMap(collection: Collection, { shape }: CollectionSetting, saved: SavedCollection) {
  const entries = Object.entries(shape).map(([name, { kind, label = name }]) => {
    const id = saved.fieldMap[name];
    if (!id) return [name, null] as const;
    if (collection.fields.find(field => field.id === id)?.kind !== kind) {
      throw new SettingError(`The field chosen for "${label}" no longer fits`);
    }
    return [name, id] as const;
  });
  return Object.fromEntries(entries);
}

// Throws a SettingError when the user has to fill something in first
export function toServiceConfig(row: ServiceRow, definition: ServiceDefinition, secrets: Secrets) {
  const { id, type, label } = row;
  const config: ServiceConfig = {
    id,
    type,
    label,
    settings: {},
    needs: [],
    collections: new Map(),
  };

  for (const [name, setting] of Object.entries(definition.settings)) {
    const value = setting.kind === 'secret' ? secrets.get(id, name) : row.settings[name];

    if (value === undefined || value === null) {
      if (isRequired(setting)) throw new SettingError(`${setting.label ?? name} is missing`);
      continue;
    }

    if (setting.kind === 'collection') {
      const saved = value as SavedCollection;
      const collection = Collection.open(saved.id);
      if (!collection)
        throw new SettingError(`The collection for "${setting.label ?? name}" does not exist`);
      const fieldMap = toFieldMap(collection, setting, saved);
      collection.linkService(id);
      config.collections.set(name, { collection, fieldMap });
      continue;
    }

    if (setting.kind === 'service') {
      const needed = readService(value as string);
      if (needed?.plugin !== row.plugin || needed.type !== setting.type) {
        throw new SettingError(`The service for "${setting.label ?? name}" does not exist`);
      }
      config.needs.push(needed.id);
    }
    // Settings are saved as JSON, which turns a Date into text
    config.settings[name] = setting.kind === 'datetime' ? new Date(value as string) : value;
  }

  return config;
}

// Called from the service.status handler
export function saveServiceStatus({ service, error, needsSetup }: ServiceStatus) {
  db.update(services)
    .set({ state: needsSetup ? 'needsSetup' : 'active', message: error })
    .where(eq(services.id, service))
    .run();
  announceServices();
}

export function announceServices() {
  for (const listener of listeners) listener();
}

const listeners = new Set<() => void>();

// Called when a service is added, changed or deleted, or its status changes. Returns a function that stops it
export function onServicesChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
