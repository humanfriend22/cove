import { fork, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import { Channel, type InputOf } from '#protocol/channel.ts';
import type { CoreMethods, PluginMethods } from '#protocol/plugin.ts';
import type { PageDefinition, WidgetDefinition } from '#sdk/client/define.ts';
import type { ServiceDefinition } from '#sdk/server/service.ts';
import { db } from './db.ts';
import { COVE_MINOR_VERSION, COVE_ROOT } from './env.ts';
import { plugins } from './schema.ts';
import { Service } from './service.ts';
import { createChangeEvent, resolveRetryWaitDuration } from './utils.ts';

// Run from the source, or from the build in build/server
const ENTRY = import.meta.filename.endsWith('.ts')
  ? join(COVE_ROOT, 'src/runtime/entry.ts')
  : join(import.meta.dirname, 'entry.js');
const CALM_MS = 600_000;
const PING_INTERVAL_MS = 10_000;
const MAX_UNANSWERED_PINGS = 3;

type PluginChannel = Channel<CoreMethods, PluginMethods>;

// A built plugin's manifest.json
export interface Manifest {
  id: string;
  version: string;
  // The Cove it was built for, such as 0.3
  cove: string;
  label: string;
  description: string;
  services: ServiceDefinition[];
  widgets: (WidgetDefinition & { id: string })[];
  pages: (PageDefinition & { id: string })[];
}

// While a plugin is installed, its new and old files are beside its folder
const NEW = '.new-';
const OLD = '.old-';

// When one is installed, updated, removed, or turned on or off
const [onPluginsChange, announcePluginChange] = createChangeEvent();
export { onPluginsChange };

export class Plugin {
  // The folder with a folder for each plugin
  static root: string;
  static readonly #all = new Map<string, Plugin>();
  // The last change to each plugin, which the next one waits for
  static readonly #turns = new Map<string, Promise<unknown>>();

  readonly id: string;
  readonly manifest: Manifest;
  enabled: boolean;
  isRunning = false;

  #child: ChildProcess | undefined;
  #channel: PluginChannel | undefined;
  #startedAt = 0;
  #crashes = 0;
  #restartTimer: NodeJS.Timeout | undefined;

  static load(root: string) {
    Plugin.root = resolve(root);
    mkdirSync(Plugin.root, { recursive: true });
    Plugin.#cleanUpInstalls();

    for (const id of readdirSync(Plugin.root)) {
      const file = join(Plugin.root, id, 'manifest.json');
      if (!existsSync(file)) continue;

      try {
        const manifest = JSON.parse(readFileSync(file, 'utf8')) as Manifest;
        if (manifest.id !== id) throw new Error(`Its manifest is for the plugin ${manifest.id}`);
        Plugin.#all.set(id, new Plugin(manifest));
      } catch (error) {
        console.error(`Plugin ${id} could not be loaded:`, error);
      }
    }

    for (const plugin of Plugin.list()) if (plugin.isUsable) plugin.#start();
    for (const service of Service.list()) service.attemptStart();
  }

  // Cove may have stopped while it was installing. The old version comes back if the new one was not in place yet
  static #cleanUpInstalls() {
    for (const name of readdirSync(Plugin.root)) {
      const path = join(Plugin.root, name);
      if (name.startsWith(NEW)) rmSync(path, { recursive: true });
      if (!name.startsWith(OLD)) continue;

      const folder = join(Plugin.root, name.slice(OLD.length));
      if (existsSync(folder)) rmSync(path, { recursive: true });
      else renameSync(path, folder);
    }
  }

  static get(id: string) {
    return Plugin.#all.get(id);
  }

  static list() {
    return [...Plugin.#all.values()];
  }

  // Also true for one that could not be loaded
  static hasFolder(id: string) {
    return existsSync(join(Plugin.root, id));
  }

  static async stopAll() {
    await Promise.all(Plugin.list().map(plugin => plugin.#stop()));
  }

  static #inTurn(id: string, work: () => Promise<void>) {
    const turn = (Plugin.#turns.get(id) ?? Promise.resolve()).then(work);
    Plugin.#turns.set(
      id,
      turn.catch(() => {}),
    );
    return turn;
  }

  /**
   * Installs a plugin, or puts another version in its place
   * @param unpack puts its files in a folder, and returns its manifest once it has checked them
   */
  static install(id: string, unpack: (folder: string) => Promise<Manifest>) {
    return Plugin.#inTurn(id, async () => {
      const folder = join(Plugin.root, id);
      const fresh = join(Plugin.root, NEW + id);
      const old = join(Plugin.root, OLD + id);
      try {
        mkdirSync(fresh);
        const manifest = await unpack(fresh);
        const before = Plugin.get(id);
        if (before) await before.#stop();
        try {
          if (existsSync(folder)) renameSync(folder, old);
          renameSync(fresh, folder);
          Plugin.#all.set(id, new Plugin(manifest));
        } catch (error) {
          if (existsSync(old)) {
            rmSync(folder, { recursive: true, force: true });
            renameSync(old, folder);
          }
          if (before) before.#resume();
          throw error;
        }
        Plugin.get(id)!.#resume();
        announcePluginChange();
      } finally {
        rmSync(fresh, { recursive: true, force: true });
        rmSync(old, { recursive: true, force: true });
      }
    });
  }

  // Its services go too. What they saved in collections stays, and so do its widgets on pages
  static remove(id: string) {
    return Plugin.#inTurn(id, async () => {
      const plugin = Plugin.get(id);
      if (!plugin) return;
      await plugin.#stop();
      rmSync(plugin.folder, { recursive: true, force: true });
      for (const service of plugin.services) service.delete();
      db.delete(plugins).where(eq(plugins.id, id)).run();
      Plugin.#all.delete(id);
      announcePluginChange();
    });
  }

  static setEnabled(id: string, enabled: boolean) {
    return Plugin.#inTurn(id, async () => {
      const plugin = Plugin.get(id);
      if (!plugin || plugin.enabled === enabled) return;
      db.update(plugins).set({ enabled }).where(eq(plugins.id, id)).run();
      plugin.enabled = enabled;
      announcePluginChange();
      if (!enabled) await plugin.#stop();
      plugin.#resume();
    });
  }

  private constructor(manifest: Manifest) {
    const { id } = manifest;
    this.id = id;
    this.manifest = manifest;
    // One that was installed before keeps its row, so it stays turned off
    db.insert(plugins).values({ id }).onConflictDoNothing().run();
    this.enabled = db.select().from(plugins).where(eq(plugins.id, id)).get()!.enabled;
  }

  get folder() {
    return join(Plugin.root, this.id);
  }

  get hasCrashed() {
    return this.#restartTimer !== undefined;
  }

  get isCompatible() {
    return this.manifest.cove === COVE_MINOR_VERSION;
  }

  get isUsable() {
    return this.enabled && this.isCompatible;
  }

  get services() {
    return Service.list().filter(({ record }) => record.plugin === this.id);
  }

  request<K extends keyof PluginMethods>(method: K, input: InputOf<PluginMethods, K>) {
    return this.#channel!.request(method, input);
  }

  // After it was stopped. One that cannot run has services that say why
  #resume() {
    if (this.isUsable) this.#start();
    else for (const service of this.services) service.attemptStart();
  }

  #cancelRestart() {
    clearTimeout(this.#restartTimer);
    this.#restartTimer = undefined;
  }

  #start() {
    this.#cancelRestart();
    const child = fork(ENTRY, [join(this.folder, 'index.js')], { serialization: 'advanced' });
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

  async #stop() {
    this.#cancelRestart();
    this.isRunning = false;
    const child = this.#child;
    await Promise.all(this.services.map(service => service.stop()));
    if (child?.connected) child.disconnect();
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

  #resolveCollection(service: string, setting: string) {
    return this.#resolveService(service).resolveCollection(setting);
  }

  #buildMessageHandlers(): CoreMethods {
    return {
      'data.get': ({ service, collection, id }) => this.#resolveCollection(service, collection).get(id),
      'data.query': ({ service, collection, after }) => this.#resolveCollection(service, collection).query(after),
      'data.save': ({ service, collection, records }) => this.#resolveCollection(service, collection).save(records),
      'data.delete': ({ service, collection, ids }) => this.#resolveCollection(service, collection).delete(ids),
      'service.state': ({ service, state }) => this.#resolveService(service).receiveState(state),
      log: ({ service, level, text }) => console.log(`[${this.id}] ${service} ${level}: ${text}`),
    };
  }
}
