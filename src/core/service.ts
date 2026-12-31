import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { eq } from 'drizzle-orm';
import { STATUS_TEXT, type ServiceState, type ServiceStatus } from '#protocol/plugin.ts';
import type { CollectionSetting, SavedCollection } from '#sdk/builders/index.ts';
import { SettingError } from '#sdk/server/service.ts';
import { Collection, findReferencedFields } from './collection.ts';
import { db } from './db.ts';
import { CoveError } from './errors.ts';
import { Plugin } from './plugin.ts';
import { services } from './schema.ts';
import { secrets } from './secrets.ts';
import { problemWith, fieldIdsToNames } from './values.ts';

const RETRY_WAITS_MS = [1_000, 10_000, 60_000, 300_000];
export const resolveRetryWaitDuration = (failures: number) =>
  RETRY_WAITS_MS[Math.min(failures, RETRY_WAITS_MS.length - 1)]!;

export interface CollectionWithFieldMap {
  collection: Collection;
  // request field name, real field id
  fieldMap: Record<string, string | null>;
}

interface ServiceConfig {
  settings: Record<string, unknown>;
  // setting name, selected collection
  collections: Map<string, CollectionWithFieldMap>;
}

type ServiceRecord = typeof services.$inferSelect;
type ServiceInput = Omit<ServiceRecord, 'id'> & {
  // One that is null is removed, and one left out stays as it is
  secrets: Record<string, string | null>;
};

// Setup is when any service is added, saved or deleted, and state is whether and how it runs
type ServiceChange = 'setup' | 'state';
const listeners = new Set<(change: ServiceChange) => void>();
export function onServicesChange(listener: (change: ServiceChange) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
function announceServiceChange(change: ServiceChange) {
  for (const listener of listeners) listener(change);
}

// Whether one service is the other, or needs it, directly or through others
const leadsTo = (from: string, to: string): boolean =>
  from === to || !!Service.get(from)?.needs.some(id => leadsTo(id, to));

/**
 * Checks the fields that the user chose for a collection setting
 * @param name the setting's name
 * @param shape the fields that the service asks for
 * @param collection the chosen collection
 * @param saved the chosen field ids
 * @returns field ids by the service's own field names, null for one that was not chosen
 */
function buildFieldMap(
  name: string,
  { shape }: CollectionSetting,
  collection: Collection,
  saved: SavedCollection,
): CollectionWithFieldMap['fieldMap'] {
  const entries = Object.entries(shape).map(([field, { kind, label = field }]) => {
    const id = saved.fieldMap[field];
    if (!id) return [field, null];
    if (collection.fields.find(field => field.id === id)?.kind !== kind) {
      throw new SettingError(`The field chosen for "${label}" no longer fits`, { setting: name });
    }
    return [field, id];
  });
  return Object.fromEntries(entries);
}

export class Service {
  static readonly #all = new Map<string, Service>();

  record: ServiceRecord;
  state: ServiceState = { status: 'starting', message: null, details: null, setting: null };
  isRunning = false;

  #controller: AbortController | undefined;
  // The run that the plugin's process knows about: an older one, until that has closed
  #current: { signal: AbortSignal; collections: ServiceConfig['collections'] } | undefined;
  #closed = Promise.resolve();

  /// Service CRUD

  static load() {
    for (const row of db.select().from(services).all()) Service.#all.set(row.id, new Service(row));
  }

  static create(input: ServiceInput) {
    const id = 's_' + randomBytes(4).toString('hex');
    const { plugin, type, label } = input;
    const service = new Service({ id, plugin, type, label, settings: {} });
    service.#write(input);
    Service.#all.set(id, service);
    announceServiceChange('setup');
    service.attemptStart();
    return service;
  }

  static get(id: string) {
    return Service.#all.get(id);
  }

  static list() {
    return [...Service.#all.values()].sort((a, b) => a.record.label.localeCompare(b.record.label));
  }

  private constructor(row: ServiceRecord) {
    this.record = row;
  }

  get plugin() {
    return Plugin.get(this.record.plugin);
  }

  get definition() {
    return this.plugin?.manifest.services.find(({ id }) => id === this.record.type);
  }

  get needs() {
    return this.#chosen<string>('service').map(([, id]) => id);
  }

  get collections() {
    return Object.fromEntries(this.#chosen<SavedCollection>('collection'));
  }

  get dependents() {
    return Service.list().filter(({ needs }) => needs.includes(this.record.id));
  }

  save(input: ServiceInput) {
    this.#write(input);
    announceServiceChange('setup');
    this.#restart();
  }

  delete() {
    const { id } = this.record;
    const { dependents } = this;
    void this.stop();
    db.delete(services).where(eq(services.id, id)).run();
    secrets.removeService(id);
    Service.#all.delete(id);
    announceServiceChange('setup');

    for (const dependent of dependents) dependent.attemptStart();
  }

  /// Starting and stopping

  // After the collection's fields changed or it was deleted
  static restartUsersOf(collection: string) {
    for (const service of Service.list()) {
      if (findReferencedFields(service.record.settings, collection)) service.#restart();
    }
  }

  attemptStart() {
    if (this.#controller) return;
    const { plugin, record } = this;
    if (!plugin) {
      const isThere = existsSync(join(Plugin.folder, record.plugin));
      return this.#setState(
        'off',
        `Its plugin ${isThere ? 'could not be loaded' : 'is not installed'}`,
      );
    }
    if (!plugin.enabled) return this.#setState('off', 'Its plugin is turned off');
    if (!plugin.isCompatible) return this.#setState('off', 'Its plugin needs an update');
    if (plugin.hasCrashed) return this.#setState('crashed', 'Its plugin stopped, trying again');
    if (!plugin.isRunning) return;

    try {
      const config = this.#readConfig();
      const blocker = this.#findBlocker();
      if (blocker) return this.#setState('waiting', `Waiting for ${blocker.record.label}`);

      // While it is tried again, the user keeps seeing the problem until it works
      if (!['failing', 'crashed'].includes(this.state.status)) this.#setState('starting');
      this.#controller = new AbortController();
      this.#run(plugin, config, this.#controller.signal).catch(error => this.#handleError(error));
    } catch (error) {
      this.#handleError(error);
    }
  }

  // Resolves when it has closed. The ones that depend on it stop first, since they may still be using it
  stop() {
    if (!this.#controller) return this.#closed;
    this.#controller.abort();
    this.#controller = undefined;
    this.isRunning = false;
    announceServiceChange('state');

    const dependentsClosed = this.dependents.map(dependent => {
      const closed = dependent.stop();
      // Shows what it waits for
      dependent.attemptStart();
      return closed;
    });
    const { id } = this.record;
    this.#closed = Promise.all([this.#closed, ...dependentsClosed])
      .then(() => this.plugin!.request('service.stop', { service: id }))
      // Fails only when the process is gone, and then the service has stopped too
      .catch(() => {})
      .then(() => {
        const collections = this.#current?.collections.values() ?? [];
        for (const { collection } of collections) collection.unlinkService(id);
      });
    return this.#closed;
  }

  /// Messages from widgets and the plugin's process

  // For a widget. What the author wrote in an error is shown to the user
  async call(method: string, args: unknown[]) {
    const signal = this.#controller?.signal;
    if (!signal || !this.isRunning) throw this.#describeProblem();

    const stopped = Promise.withResolvers<never>();
    const reject = () => stopped.reject();
    signal.addEventListener('abort', reject);
    try {
      const call = this.plugin!.request('service.call', { service: this.record.id, method, args });
      return await Promise.race([call, stopped.promise]);
    } catch (error) {
      if (signal.aborted) throw this.#describeProblem();
      throw new CoveError((error as Error).message);
    } finally {
      signal.removeEventListener('abort', reject);
    }
  }

  // From the plugin's process. A run that was stopped can still send its last state
  receiveState(state: ServiceState) {
    if (!this.#current || this.#current.signal.aborted) return;
    this.#setState(state.status, state.message, state);
    if (state.status === 'needsSetup') void this.stop();
  }

  resolveCollection(setting: string) {
    const mapped = this.#current?.collections.get(setting);
    if (!mapped) throw new Error(`Service ${this.record.id} has no collection ${setting}`);
    return mapped;
  }

  async #run(plugin: Plugin, { settings, collections }: ServiceConfig, signal: AbortSignal) {
    await this.#closed;
    if (signal.aborted) return;

    const { id, type } = this.record;
    this.#current = { signal, collections };
    for (const [name, mapped] of collections) {
      mapped.collection.linkService(id);
      // Before start() has finished, so it misses no change made after it read its records
      const stopListening = mapped.collection.onRecordsChange(id, (rows, by) => {
        if (by === id) return;
        const records = rows.map(row => ({
          ...fieldIdsToNames(mapped, row),
          deleted: row.deletedBy !== null,
        }));
        // Fails only when the process is gone, and then the service starts again anyway
        plugin.request('data.changed', { service: id, collection: name, records }).catch(() => {});
      });
      signal.addEventListener('abort', stopListening);
    }

    for (let failures = 0; !signal.aborted; failures++) {
      try {
        await plugin.request('service.start', {
          service: id,
          type,
          settings,
          collections: [...collections.keys()],
        });
        break;
      } catch {
        // The plugin's process has already reported the error. Stopping ends the wait early
        const wait = resolveRetryWaitDuration(failures);
        await setTimeout(wait, undefined, { signal }).catch(() => {});
      }
    }
    if (signal.aborted) return;
    this.isRunning = true;
    announceServiceChange('state');
    for (const dependent of this.dependents) dependent.attemptStart();
  }

  // The settings of one kind that the user filled in, with their names
  #chosen<T>(kind: string) {
    const { settings } = this.record;
    return Object.entries(this.definition?.settings ?? {})
      .filter(([name, setting]) => setting.kind === kind && settings[name])
      .map(([name]) => [name, settings[name] as T] as const);
  }

  #restart() {
    void this.stop();
    this.#setState('starting');
    this.attemptStart();
  }

  // The service that has the problem, not one in between that is waiting too
  #findBlocker(): Service | undefined {
    for (const id of this.needs) {
      const needed = Service.get(id);
      if (needed && !needed.isRunning) return needed.#findBlocker() ?? needed;
    }
  }

  // Throws a SettingError when the user has to fill something in first
  #readConfig(): ServiceConfig {
    const { plugin, definition, record } = this;
    if (!definition) throw new SettingError('Its plugin no longer has this kind of service');

    const config: ServiceConfig = { settings: {}, collections: new Map() };
    for (const [name, setting] of Object.entries(definition.settings)) {
      const { kind, label = name } = setting;
      const value = kind === 'secret' ? secrets.get(record.id, name) : record.settings[name];
      const buildError = (message: string) => new SettingError(message, { setting: name });

      if (value === undefined || value === null) {
        if (!setting.optional && !('default' in setting)) throw buildError(`${label} is missing`);
        continue;
      }

      if (setting.kind === 'collection') {
        const saved = value as SavedCollection;
        const collection = Collection.open(saved.id);
        if (!collection) throw buildError(`The collection for "${label}" does not exist`);
        const fieldMap = buildFieldMap(name, setting, collection, saved);
        config.collections.set(name, { collection, fieldMap });
        continue;
      }

      if (setting.kind === 'service') {
        const needed = Service.get(value as string);
        if (needed?.plugin !== plugin || needed?.record.type !== setting.type)
          throw buildError(`The service for "${label}" does not exist`);
      } else if (setting.kind !== 'secret') {
        const problem = problemWith(setting, value);
        if (problem) throw buildError(`${label} ${problem}`);
      }
      config.settings[name] = value;
    }
    return config;
  }

  #write({ label, ...input }: ServiceInput) {
    const { id, plugin, type } = this.record;
    if (!this.definition) throw new CoveError('The plugin for this service is not installed');
    if (!label.trim()) throw new CoveError('A name is needed');

    // Only what the definition lists, and never a secret, which must not end up in cove.db
    const settings: Record<string, unknown> = {};
    const changedSecrets: [name: string, value: string | null][] = [];
    for (const [name, { kind, label = name }] of Object.entries(this.definition.settings)) {
      const secret = input.secrets[name];
      const needed = kind === 'service' && input.settings[name];
      // Neither could ever start
      if (needed && leadsTo(needed as string, id)) {
        throw new CoveError(`The service for "${label}" needs this one, so choose another`);
      }
      if (kind !== 'secret') {
        if (name in input.settings) settings[name] = input.settings[name];
      } else if (secret !== undefined) changedSecrets.push([name, secret]);
    }

    this.record = db
      .insert(services)
      .values({ id, plugin, type, label, settings })
      .onConflictDoUpdate({ target: services.id, set: { label, settings } })
      .returning()
      .get();
    for (const [name, value] of changedSecrets) {
      if (value === null) secrets.remove(id, name);
      else secrets.set(id, name, value);
    }
  }

  #describeProblem() {
    const { status, message } = this.state;
    // It can stop while the user still sees the state from before
    const isStale = status === 'working' || status === 'warning';
    const problem = `${this.record.label} ${isStale ? 'is not running' : STATUS_TEXT[status]}`;
    return new CoveError(message && !isStale ? `${problem}: ${message}` : problem);
  }

  #handleError(error: unknown) {
    if (error instanceof SettingError)
      return this.#setState('needsSetup', error.message, error.options);
    console.error(error);
    this.#setState('failing', 'Something went wrong');
  }

  #setState(
    status: ServiceStatus,
    message: string | null = null,
    options: Partial<Pick<ServiceState, 'details' | 'setting'>> = {},
  ) {
    const { details = null, setting = null } = options;
    this.state = { status, message, details, setting };
    announceServiceChange('state');
  }
}
