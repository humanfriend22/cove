import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { Channel, type InputOf } from '#protocol/channel.ts';
import type { CoreMethods, PluginMethods } from '#protocol/plugin.ts';
import { db } from './db.ts';
import type { Manifest } from './manifest.ts';
import { COVE_ROOT } from './env.ts';
import { plugins } from './schema.ts';
import { resolveRetryWaitDuration, Service } from './service.ts';
import { fieldNamesToIds, fieldIdsToNames } from './values.ts';

// Run from the source, or from the build in build/server
const ENTRY = import.meta.filename.endsWith('.ts')
  ? join(COVE_ROOT, 'src/runtime/entry.ts')
  : join(import.meta.dirname, 'entry.js');
const CALM_MS = 600_000;
const PING_INTERVAL_MS = 10_000;
const MAX_UNANSWERED_PINGS = 3;

type PluginChannel = Channel<CoreMethods, PluginMethods>;

export class Plugin {
  static folder: string;
  static readonly #all = new Map<string, Plugin>();

  readonly id: string;
  readonly manifest: Manifest;
  enabled: boolean;
  isRunning = false;

  #child: ChildProcess | undefined;
  #channel: PluginChannel | undefined;
  #stopped: Promise<void> = Promise.resolve();
  #startedAt = 0;
  #crashes = 0;
  #restartTimer: NodeJS.Timeout | undefined;

  static load(folder: string) {
    Plugin.folder = resolve(folder);
    mkdirSync(Plugin.folder, { recursive: true });

    for (const id of readdirSync(Plugin.folder)) {
      const file = join(Plugin.folder, id, 'manifest.json');
      if (!existsSync(file)) continue;

      try {
        const manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
        if (manifest.id !== id) throw new Error(`Its manifest is for the plugin ${manifest.id}`);
        Plugin.#all.set(id, new Plugin(manifest));
      } catch (error) {
        console.error(`Plugin ${id} could not be loaded:`, error);
      }
    }

    for (const plugin of Plugin.list()) if (plugin.enabled) plugin.#start();
    for (const service of Service.list()) service.attemptStart();
  }

  static get(id: string) {
    return Plugin.#all.get(id);
  }

  static list() {
    return [...Plugin.#all.values()];
  }

  static async stopAll() {
    await Promise.all(Plugin.list().map(plugin => plugin.#stop()));
  }

  private constructor(manifest: Manifest) {
    const { id, version } = manifest;
    this.id = id;
    this.manifest = manifest;
    this.enabled = db
      .insert(plugins)
      .values({ id, version })
      .onConflictDoUpdate({ target: plugins.id, set: { version } })
      .returning()
      .get().enabled;
  }

  get hasCrashed() {
    return this.#restartTimer !== undefined;
  }

  get services() {
    return Service.list().filter(({ record }) => record.plugin === this.id);
  }

  async enable() {
    this.#setEnabled(true);
    await this.#stopped;
    // It may have been turned off again while it was stopping
    if (this.enabled && !this.isRunning) this.#start();
  }

  async disable() {
    this.#setEnabled(false);
    await this.#stop();
    // They show that it is turned off
    for (const service of this.services) service.attemptStart();
  }

  request<K extends keyof PluginMethods>(method: K, input: InputOf<PluginMethods, K>) {
    return this.#channel!.request(method, input);
  }

  #setEnabled(enabled: boolean) {
    db.update(plugins).set({ enabled }).where(eq(plugins.id, this.id)).run();
    this.enabled = enabled;
  }

  #start() {
    clearTimeout(this.#restartTimer);
    this.#restartTimer = undefined;
    const path = join(Plugin.folder, this.id, 'index.js');
    const child = fork(ENTRY, [path], { serialization: 'advanced' });
    child.on('disconnect', () => this.#handleCrash(child));
    child.on('error', error => {
      console.error(error);
      this.#handleCrash(child);
    });
    this.#child = child;
    this.#channel = new Channel(child, this.#buildMessageHandlers());
    this.#startedAt = Date.now();
    this.isRunning = true;
    this.#watch(child, this.#channel);
    for (const service of this.services) service.attemptStart();
  }

  #stop() {
    clearTimeout(this.#restartTimer);
    this.#restartTimer = undefined;
    this.isRunning = false;
    const child = this.#child;
    this.#stopped = Promise.all(this.services.map(service => service.stop())).then(() => {
      if (child?.connected) child.disconnect();
    });
    return this.#stopped;
  }

  // Finds a process stuck in a loop, which stays connected but never answers
  #watch(child: ChildProcess, channel: PluginChannel) {
    let unanswered = 0;
    const timer = setInterval(() => {
      if (!child.connected) return clearInterval(timer);
      if (unanswered === MAX_UNANSWERED_PINGS) return this.#handleCrash(child);
      unanswered++;
      channel.request('ping', null).then(
        () => (unanswered = 0),
        () => {},
      );
    }, PING_INTERVAL_MS);
    timer.unref();
  }

  #handleCrash(child: ChildProcess) {
    child.kill('SIGKILL');
    // Cove stopped it, or this crash was already reported: error and disconnect can both come
    if (!this.isRunning || child !== this.#child) return;
    this.isRunning = false;
    if (Date.now() - this.#startedAt > CALM_MS) this.#crashes = 0;
    this.#restartTimer = setTimeout(() => this.#start(), resolveRetryWaitDuration(this.#crashes));
    this.#crashes++;

    for (const service of this.services) {
      void service.stop();
      // Shows that the plugin crashed
      service.attemptStart();
    }
  }

  #resolveService(id: string) {
    const service = Service.get(id);
    if (service?.record.plugin !== this.id) throw new Error(`This plugin has no service ${id}`);
    return service;
  }

  #buildMessageHandlers(): CoreMethods {
    return {
      'data.get': ({ service, collection, id }) => {
        const mapped = this.#resolveService(service).resolveCollection(collection);
        const row = mapped.collection.get(id, service);
        return row && fieldIdsToNames(mapped, row);
      },
      'data.query': ({ service, collection, after }) => {
        const mapped = this.#resolveService(service).resolveCollection(collection);
        const { records } = mapped.collection.query(service, { after });
        return records.map(row => fieldIdsToNames(mapped, row));
      },
      'data.save': ({ service, collection, records }) => {
        const mapped = this.#resolveService(service).resolveCollection(collection);
        const changes = records.map(record => fieldNamesToIds(mapped, record));
        return mapped.collection.save(changes, service).map(row => fieldIdsToNames(mapped, row));
      },
      'data.delete': ({ service, collection, ids }) => {
        this.#resolveService(service).resolveCollection(collection).collection.delete(ids, service);
      },
      'service.state': ({ service, state }) => this.#resolveService(service).receiveState(state),
      log: ({ service, level, text }) => console.log(`[${this.id}] ${service} ${level}: ${text}`),
    };
  }
}
