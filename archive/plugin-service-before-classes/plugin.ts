import { fork, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { openChannel } from '#runtime/channel.ts';
import type { CoreMethods, PluginMethods } from '#runtime/protocol.ts';
import { resolveRetryWaitDuration, Service, type PluginChannel, type ServiceConfig } from './service.ts';
import { toFieldIds, toFieldNames } from './values.ts';

const ENTRY = join(import.meta.dirname, '../runtime/entry.ts');
const CALM_MS = 600_000;
const PING_INTERVAL_MS = 10_000;
const MAX_UNANSWERED_PINGS = 3;

type PluginEventHandlers = Pick<CoreMethods, 'service.status' | 'log'>;

interface PluginProcess {
  child: ChildProcess;
  channel: PluginChannel;
}

export class Plugin {
  readonly #path: string;
  readonly #eventHandlers: PluginEventHandlers;
  readonly #services = new Map<string, Service>();
  #process: PluginProcess | undefined;

  // restart/crash handling
  #startedAt = 0;
  #crashes = 0;
  #restartTimer: NodeJS.Timeout | undefined;
  #stopped = false;

  constructor(path: string, eventHandlers: PluginEventHandlers) {
    this.#path = path;
    this.#eventHandlers = eventHandlers;
    this.start();
  }

  start() {
    this.#restartTimer = undefined;
    this.#startedAt = Date.now();
    const child = fork(ENTRY, [this.#path], { serialization: 'advanced' });
    child.on('disconnect', () => this.#handleCrash());
    child.on('error', error => {
      console.error(error);
      this.#handleCrash();
    });
    const channel = openChannel<CoreMethods, PluginMethods>(child, this.#messageHandlers());
    this.#process = { child, channel };
    this.#watch();
    this.#updateWaiting();
  }

  async stop() {
    this.#stopped = true;
    await Promise.all([...this.#services.keys()].map(id => this.stopService(id)));
    clearTimeout(this.#restartTimer);
    if (this.#process?.child.connected) this.#process.child.disconnect();
  }

  startService(config: ServiceConfig) {
    if (this.#services.has(config.id)) throw new Error(`Service ${config.id} is already running`);
    const service = new Service(config, () => this.#process!.channel, {
      status: this.#eventHandlers['service.status'],
      running: () => this.#updateWaiting(),
    });
    this.#services.set(config.id, service);
    this.#updateWaiting();
  }

  async stopService(id: string) {
    const service = this.#services.get(id);
    if (!service) return;
    await this.#stopWithDependents(service, 'stopping');
    this.#services.delete(id);
    for (const { collection } of service.config.collections.values()) collection.unlinkService(id);
  }

  // Starts every waiting service that has what it needs, and tells the others what they wait for
  #updateWaiting() {
    if (this.#restartTimer || this.#stopped) return;
    for (const service of this.#services.values()) {
      if (service.state !== 'waiting') continue;
      const problem = this.#problemFor(service);
      if (problem) service.reportError(`Waiting for ${problem}`);
      else void service.start();
    }
  }

  // Names the service that has the problem, not one in between that is waiting too
  #problemFor(service: Service): string | undefined {
    for (const id of service.config.needs) {
      const needed = this.#services.get(id);
      if (!needed) return 'another service';
      if (needed.state !== 'running') return this.#problemFor(needed) ?? needed.config.label;
    }
  }

  // The ones that depend on it stop first, since they may still be using it
  #stopWithDependents(service: Service, state: Parameters<Service['stop']>[0]): Promise<unknown> {
    const stopped = service.stop(state, () => {
      const dependents = [...this.#services.values()].filter(({ config }) => config.needs.includes(service.config.id));
      return Promise.all(dependents.map(dependent => this.#stopWithDependents(dependent, 'waiting')));
    });
    this.#updateWaiting();
    return stopped;
  }

  #messageHandlers(): CoreMethods {
    return {
      'data.get': ({ service, collection, id }) => {
        const mapped = this.#resolveService(service).resolveMappedCollection(collection);
        const row = mapped.collection.get(id, service);
        return row && toFieldNames(mapped, row);
      },
      'data.query': ({ service, collection }) => {
        const mapped = this.#resolveService(service).resolveMappedCollection(collection);
        return mapped.collection.query(service).map(row => toFieldNames(mapped, row));
      },
      'data.save': ({ service, collection, records }) => {
        const mapped = this.#resolveService(service).resolveMappedCollection(collection);
        const changes = records.map(record => toFieldIds(mapped, record));
        return mapped.collection.save(changes, service).map(row => toFieldNames(mapped, row));
      },
      'data.delete': ({ service, collection, ids }) => {
        this.#resolveService(service).resolveMappedCollection(collection).collection.delete(ids, service);
      },
      'service.status': status => {
        const service = this.#resolveService(status.service);
        if (!service.isActive) return;
        service.reportError(status.error, status.needsSetup);
        if (status.needsSetup) void this.#stopWithDependents(service, 'needsSetup');
      },
      log: entry => {
        this.#resolveService(entry.service);
        this.#eventHandlers.log(entry);
      },
    };
  }

  #resolveService(id: string) {
    const service = this.#services.get(id);
    if (!service) throw new Error(`This plugin is not running service ${id}`);
    return service;
  }

  // Finds a process stuck in a loop, which stays connected but never answers
  #watch() {
    const { child, channel } = this.#process!;
    // Counts pings, not time, so a computer waking from sleep does not look like silence
    let unanswered = 0;
    const timer = setInterval(() => {
      if (!child.connected || this.#process?.child !== child) return clearInterval(timer);
      if (unanswered === MAX_UNANSWERED_PINGS) return this.#handleCrash();
      unanswered++;
      channel.request('ping', null).then(
        () => (unanswered = 0),
        () => {},
      );
    }, PING_INTERVAL_MS);
    timer.unref();
  }

  #handleCrash() {
    // One crash can be reported twice, by error and by disconnect
    if (this.#restartTimer) return;
    this.#process?.child.kill('SIGKILL');
    if (this.#stopped) return;

    for (const service of this.#services.values()) service.crashed();

    if (Date.now() - this.#startedAt > CALM_MS) this.#crashes = 0;
    const wait = resolveRetryWaitDuration(this.#crashes);
    this.#crashes++;
    this.#restartTimer = setTimeout(() => this.start(), wait);
  }
}
