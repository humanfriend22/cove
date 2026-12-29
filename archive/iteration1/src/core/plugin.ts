import { fork, type ChildProcess } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { dirname } from 'node:path';
import type {
  CoreToPluginRequests,
  PluginToCoreMessage,
  PluginToCoreNotification,
  PluginToCoreNotifications,
  Response,
} from '../sdk/protocol.ts';
import {
  PLUGIN_NOTIFICATIONS,
  ok,
  fail,
  type PluginToCoreRequest,
  type PluginToCoreRequests,
} from '../sdk/protocol.ts';
import type { JSON, PluginDefinition } from '../sdk/types.ts';
import { randomUUID } from 'node:crypto';

interface PendingRequest {
  resolve: (v: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

type PluginEvents = {
  [K in keyof PluginToCoreNotifications]: [PluginToCoreNotifications[K]['payload']];
};

export type Handlers = {
  [K in keyof PluginToCoreRequests]?: (
    payload: PluginToCoreRequests[K]['payload'],
  ) => Promise<PluginToCoreRequests[K]['result']>;
};

export type PluginStatus = 'stopped' | 'starting' | 'running' | 'crashed';

const RESTART_DELAYS = [10_000, 30_000, 60_000];
const STABLE_AFTER = 5 * 60_000;

function determineMessageType(message: PluginToCoreMessage) {
  if (message.type === 'response') return 'response';
  if ((PLUGIN_NOTIFICATIONS as readonly string[]).includes(message.type)) return 'notification';
  return 'request';
}

export class Plugin extends EventEmitter<PluginEvents> {
  #child: ChildProcess | null = null;
  #pending = new Map<string, PendingRequest>();
  #handlers: Handlers;
  #entry: string;
  #definition: PluginDefinition | null = null;

  #status: PluginStatus = 'stopped';

  #startPayload: CoreToPluginRequests['lifecycle.start']['payload'] | null = null;
  #enabled = false;
  #restarts = 0;
  #restartTimer: ReturnType<typeof setTimeout> | null = null;
  #lastSpawn = 0;

  get status() {
    return this.#status;
  }

  get definition() {
    return this.#definition;
  }

  constructor(entry: string, handlers: Handlers = {}) {
    super();
    this.#entry = entry;
    this.#handlers = handlers;
  }

  async start(payload: CoreToPluginRequests['lifecycle.start']['payload']) {
    if (this.#child) return;
    this.#startPayload = payload;
    this.#enabled = true;
    this.#restarts = 0;
    this.#cancelRestart();
    await this.#spawn();
  }

  async #spawn() {
    if (this.#child || !this.#startPayload) return;
    this.#status = 'starting';
    this.#lastSpawn = Date.now();

    this.#child = fork(this.#entry, [], {
      cwd: dirname(this.#entry),
      execArgv: ['--max-old-space-size=256'],
      env: { NODE_ENV: process.env['NODE_ENV'] },
    });
    this.#child.once('exit', (code, signal) => this.#handleExit(code, signal));
    this.#child.on('error', error => {
      console.error(error);
      if (!this.#child?.pid) this.#child = null;
    });

    this.#child.on('message', m => this.#onMessageFromPlugin(m as PluginToCoreMessage));

    try {
      this.#definition = await this.request('lifecycle.start', this.#startPayload, 10_000);
      this.#status = 'running';
    } catch (error) {
      console.error(error);
      await this.#kill();
      this.#status = 'crashed';
      this.#scheduleRestart();
    }
  }

  async stop() {
    this.#enabled = false;
    this.#cancelRestart();
    await this.#kill();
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

    if (this.#status === 'running') {
      await this.request('lifecycle.stop', {}, 2_000).catch(() => {});
    }

    child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 2_000);
    await exited;
    clearTimeout(timer);
  }

  request<K extends keyof CoreToPluginRequests>(
    type: K,
    payload: CoreToPluginRequests[K]['payload'],
    timeout = 30_000,
  ): Promise<CoreToPluginRequests[K]['result']> {
    if (!this.#child) return Promise.reject(new Error('plugin is not running'));
    const id = randomUUID();
    const { promise, resolve, reject } = Promise.withResolvers<CoreToPluginRequests[K]['result']>();
    const timer = setTimeout(() => {
      this.#pending.delete(id);
      reject(new Error(`plugin did not answer "${type}" in ${timeout}ms`));
    }, timeout);
    this.#pending.set(id, { resolve, reject, timer });
    this.#child.send({ id, type, payload });
    return promise;
  }

  #handleExit(code: number | null, signal: NodeJS.Signals | null) {
    this.#child = null;
    const wasRunning = this.#status === 'running';
    this.#status = code === 0 || signal === 'SIGTERM' ? 'stopped' : 'crashed';
    if (wasRunning && this.#status === 'crashed') this.#scheduleRestart();
    for (const { reject, timer } of this.#pending.values()) {
      clearTimeout(timer);
      reject(new Error(`plugin exited (${signal ?? code})`));
    }
    this.#pending.clear();
  }

  #onMessageFromPlugin(message: PluginToCoreMessage) {
    switch (determineMessageType(message)) {
      case 'response':
        return this.#handleResponse(message as Response);

      case 'notification': {
        const { type, payload } = message as PluginToCoreNotification;
        return void (this as EventEmitter).emit(type, payload);
      }

      case 'request':
        return void this.#handleRequest(message as PluginToCoreRequest);
    }
  }

  async #handleRequest(message: PluginToCoreRequest) {
    // Reply to the process that asked, even if a new one has started by the time we answer.
    const child = this.#child;
    // hasOwn: the type comes from the plugin and could be something like "toString".
    const handler = (Object.hasOwn(this.#handlers, message.type) ? this.#handlers[message.type] : undefined) as
      | ((payload: unknown) => Promise<unknown>)
      | undefined;

    let reply;
    if (!handler) {
      reply = fail(message.id, `core does not handle "${message.type}"`, 'unsupported');
    } else {
      try {
        reply = ok(message.id, ((await handler(message.payload)) ?? null) as JSON);
      } catch (error) {
        reply = fail(message.id, error instanceof Error ? error.message : String(error), 'handler_error');
      }
    }

    if (child?.connected) child.send(reply);
  }

  #handleResponse(message: Response) {
    const pending = this.#pending.get(message.id);
    if (!pending) return;
    clearTimeout(pending.timer);
    this.#pending.delete(message.id);
    if (message.payload.ok) pending.resolve(message.payload.value);
    else pending.reject(new Error(message.payload.error.message));
  }
}
