import { fork, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { dirname } from 'node:path';
import * as v from 'valibot';
import { CoveError } from '../sdk/errors.ts';
import {
  CORE_TO_PLUGIN,
  fail,
  ok,
  PLUGIN_TO_CORE,
  PLUGIN_TO_CORE_NOTIFICATIONS,
  RESPONSE_SCHEMA,
  type CoreToPlugin,
  type CoreToPluginMessage,
  type PluginToCore,
  type PluginToCoreMessage,
  type PluginToCoreNotifications,
  type Response,
} from '../sdk/protocol.ts';
import type { Integrations } from '../sdk/types.ts';
import type { InstanceState } from './integrations.ts';
import { parse, PLUGIN_ID } from './utils.ts';

export type PluginStatus = 'stopped' | 'starting' | 'running' | 'crashed';

export type Handlers = {
  [K in Exclude<keyof PluginToCore, 'plugin.ready'>]?: (
    payload: PluginToCore[K][0],
    instanceId: string | undefined,
  ) => Promise<PluginToCore[K][1]>;
};

type PluginEvents = { ready: [] } & {
  [K in keyof PluginToCoreNotifications]: [PluginToCoreNotifications[K], string | undefined];
};

interface PendingRequest {
  result: v.GenericSchema;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type PluginToCoreRequest = Extract<PluginToCoreMessage, { kind: 'request' }>;
type PluginToCoreNotification = Extract<PluginToCoreMessage, { kind: 'notification' }>;

const RESTART_DELAYS = [10_000, 30_000, 60_000];
const STABLE_AFTER = 5 * 60_000;

export class Plugin extends EventEmitter<PluginEvents> {
  readonly id: string;
  // the instances core has handed to this process; a plugin may only speak for these
  readonly instances = new Map<string, InstanceState>();

  readonly #entry: string;
  readonly #handlers: Handlers;
  #integrations: Integrations = {};
  #status: PluginStatus = 'stopped';
  #child: ChildProcess | null = null;
  #ready: PromiseWithResolvers<void> | null = null;
  #pending = new Map<number, PendingRequest>();
  #requestId = 0;
  #enabled = false;
  #restarts = 0;
  #restartTimer: ReturnType<typeof setTimeout> | null = null;
  #lastSpawn = 0;

  constructor(id: string, entry: string, handlers: Handlers = {}) {
    super();
    PLUGIN_ID.assert(id);
    this.id = id;
    this.#entry = entry;
    this.#handlers = handlers;
  }

  get status() {
    return this.#status;
  }

  get integrations() {
    return this.#integrations;
  }

  // does not throw on a failed start; check `status`
  async start() {
    if (this.#child) return;
    this.#enabled = true;
    this.#restarts = 0;
    this.#cancelRestart();
    await this.#spawn();
  }

  async stop() {
    this.#enabled = false;
    this.#cancelRestart();
    await Promise.allSettled(
      [...this.instances]
        .filter(([, state]) => state.status === 'running')
        .map(([instanceId]) => this.request('lifecycle.stop', {}, { instanceId, timeout: 2_000 })),
    );
    await this.#kill();
  }

  request<K extends keyof CoreToPlugin>(
    method: K,
    payload: CoreToPlugin[K][0],
    { instanceId, timeout = 30_000 }: { instanceId?: string; timeout?: number } = {},
  ): Promise<CoreToPlugin[K][1]> {
    const child = this.#child;
    if (!child?.connected) return Promise.reject(new CoveError('not_connected', `plugin "${this.id}" is not running`));

    const id = this.#requestId++;
    const { promise, resolve, reject } = Promise.withResolvers<CoreToPlugin[K][1]>();
    const timer = setTimeout(() => {
      this.#pending.delete(id);
      reject(new CoveError('timeout', `plugin "${this.id}" did not answer "${method}" in ${timeout}ms`));
    }, timeout);
    this.#pending.set(id, { result: CORE_TO_PLUGIN[method][1], resolve, reject, timer });
    this.#send(child, { kind: 'request', id, method, payload, ...(instanceId && { instanceId }) } as never);
    return promise;
  }

  async #spawn() {
    if (this.#child) return;
    this.#status = 'starting';
    this.#lastSpawn = Date.now();

    const ready = Promise.withResolvers<void>();
    this.#ready = ready;
    const timer = setTimeout(() => ready.reject(new CoveError('timeout', 'no "plugin.ready" in 10000ms')), 10_000);

    // an empty environment, so a plugin never sees core's secrets
    this.#child = fork(this.#entry, [], {
      cwd: dirname(this.#entry),
      execArgv: ['--max-old-space-size=256'],
      env: { NODE_ENV: process.env['NODE_ENV'] },
    });
    this.#child.once('exit', (code, signal) => this.#handleExit(code, signal));
    this.#child.on('error', error => console.error(`[${this.id}]`, error.message));
    this.#child.on('message', message => this.#onMessageFromPlugin(message as PluginToCoreMessage));

    try {
      await ready.promise;
      this.#status = 'running';
      this.emit('ready');
    } catch (error) {
      console.error(`[${this.id}] failed to start:`, (error as Error).message);
      await this.#kill();
      this.#status = this.#enabled ? 'crashed' : 'stopped';
      this.#scheduleRestart();
    } finally {
      clearTimeout(timer);
      this.#ready = null;
    }
  }

  #send(child: ChildProcess, message: CoreToPluginMessage) {
    if (child.connected) child.send(message, error => error && console.error(`[${this.id}]`, error.message));
  }

  #handleExit(code: number | null, signal: NodeJS.Signals | null) {
    const wasRunning = this.#status === 'running';
    this.#child = null;
    this.#status = code === 0 || signal === 'SIGTERM' ? 'stopped' : 'crashed';
    this.instances.clear();

    this.#ready?.reject(new CoveError('not_connected', `plugin exited (${signal ?? code})`));
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(new CoveError('not_connected', `plugin exited (${signal ?? code})`));
    }
    this.#pending.clear();

    if (wasRunning && this.#status === 'crashed') this.#scheduleRestart();
  }

  #scheduleRestart() {
    if (Date.now() - this.#lastSpawn >= STABLE_AFTER) this.#restarts = 0;
    const delay = RESTART_DELAYS[this.#restarts];
    if (delay === undefined || !this.#enabled || this.#restartTimer) return;

    this.#restarts++;
    this.#restartTimer = setTimeout(() => {
      this.#restartTimer = null;
      void this.#spawn();
    }, delay);
  }

  #cancelRestart() {
    if (this.#restartTimer) clearTimeout(this.#restartTimer);
    this.#restartTimer = null;
  }

  async #kill() {
    const child = this.#child;
    if (!child || child.exitCode !== null || child.signalCode !== null) return;

    const exited = new Promise<void>(resolve => child.once('exit', () => resolve()));
    child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
    await exited;
    clearTimeout(timer);
  }

  // everything from here down is handling what the plugin sent, so none of it is trusted
  #onMessageFromPlugin(message: PluginToCoreMessage) {
    switch (message?.kind) {
      case 'response':
        return this.#handleResponse(message);
      case 'notification':
        return this.#handleNotification(message);
      case 'request':
        return void this.#handleRequest(message);
    }
  }

  #handleResponse(raw: Response) {
    const message = v.safeParse(RESPONSE_SCHEMA, raw);
    if (!message.success) return;

    const pending = this.#pending.get(message.output.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(message.output.id);

    if (!message.output.ok) {
      const { code, message: text } = message.output.error;
      return pending.reject(new CoveError(code, text));
    }
    try {
      pending.resolve(parse(pending.result, message.output.value, 'result'));
    } catch (error) {
      pending.reject(error as Error);
    }
  }

  #handleNotification({ method, payload, instanceId }: PluginToCoreNotification) {
    // an unlisted name such as "error" would crash core if emitted
    if (!Object.hasOwn(PLUGIN_TO_CORE_NOTIFICATIONS, method)) return;
    if (instanceId !== undefined && !this.instances.has(instanceId)) return;

    const result = v.safeParse(PLUGIN_TO_CORE_NOTIFICATIONS[method], payload);
    if (result.success) (this as EventEmitter).emit(method, result.output, instanceId);
  }

  async #handleRequest({ id, method, payload, instanceId }: PluginToCoreRequest) {
    // reply to the process that asked, even if a new one has started by then
    const child = this.#child;
    if (!child) return;

    const handler = (Object.hasOwn(this.#handlers, method) ? this.#handlers[method as keyof Handlers] : undefined) as
      | ((payload: unknown, instanceId: string | undefined) => Promise<unknown>)
      | undefined;

    let reply;
    try {
      if (instanceId !== undefined && !this.instances.has(instanceId))
        throw new CoveError('internal', 'not an instance of this plugin');
      if (!Object.hasOwn(PLUGIN_TO_CORE, method)) throw new CoveError('internal', `unknown method "${method}"`);
      const input = parse(PLUGIN_TO_CORE[method][0], payload, method);

      if (method === 'plugin.ready') {
        if (!this.#ready) throw new CoveError('internal', '"plugin.ready" was not expected');
        this.#integrations = (input as PluginToCore['plugin.ready'][0]).integrations;
        this.#ready.resolve();
        reply = ok(id, null);
      } else if (!handler) {
        reply = fail(id, 'internal', `core does not handle "${method}"`);
      } else {
        reply = ok(id, (await handler(input, instanceId)) ?? null);
      }
    } catch (error) {
      const code = error instanceof CoveError ? error.code : 'internal';
      reply = fail(id, code, error instanceof Error ? error.message : String(error));
    }

    this.#send(child, reply);
  }
}
