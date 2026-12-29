// The plugin's end of the protocol. Runs inside the plugin process.

import { randomUUID } from 'node:crypto';
import {
  fail,
  ok,
  type CoreToPluginMessage,
  type CoreToPluginRequest,
  type CoreToPluginRequests,
  type PluginToCoreNotifications,
  type PluginToCoreRequests,
  type Response,
  collectionChangedEvent,
} from './protocol.ts';
import type { ReadApi, ShapeInput, ShapeRow, ShapeWhere, WriteApi } from './shape.ts';
import type { CollectionAccess, CollectionDefinition, CollectionShape, JSON, PluginDefinition, Row } from './types.ts';

export * as field from './shape.ts';
export type { RowOf } from './shape.ts';

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const handlers = new Map<string, (payload: any) => Promise<unknown>>();
const pending = new Map<string, PendingRequest>();

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  process.on('message', message => onMessageFromCore(message as CoreToPluginMessage));
}

function onMessageFromCore(message: CoreToPluginMessage) {
  if (message.type === 'response') return handleResponse(message);
  void handleRequest(message);
}

function handleResponse(message: Response) {
  const entry = pending.get(message.id);
  if (!entry) return;
  clearTimeout(entry.timer);
  pending.delete(message.id);
  if (message.payload.ok) entry.resolve(message.payload.value);
  else entry.reject(new Error(message.payload.error.message));
}

async function handleRequest(message: CoreToPluginRequest) {
  const handler = handlers.get(message.type);

  let reply;
  if (!handler) {
    reply = fail(message.id, `plugin does not handle "${message.type}"`, 'unsupported');
  } else {
    try {
      reply = ok(message.id, ((await handler(message.payload)) ?? null) as JSON);
    } catch (error) {
      reply = fail(message.id, error instanceof Error ? error.message : String(error), 'handler_error');
    }
  }

  if (process.connected) process.send?.(reply);
}

function onRequest<K extends keyof CoreToPluginRequests>(
  type: K,
  handler: (payload: CoreToPluginRequests[K]['payload']) => Promise<CoreToPluginRequests[K]['result']>,
) {
  handlers.set(type, handler);
  listen();
}

function sendMessageToCore<K extends keyof PluginToCoreNotifications>(
  type: K,
  payload: PluginToCoreNotifications[K]['payload'],
) {
  if (process.connected) process.send?.({ id: randomUUID(), type, payload });
}

export function request<K extends keyof PluginToCoreRequests>(
  type: K,
  payload: PluginToCoreRequests[K]['payload'],
  timeout = 30_000,
): Promise<PluginToCoreRequests[K]['result']> {
  if (!process.connected || !process.send) return Promise.reject(new Error('not connected to core'));
  listen();

  const id = randomUUID();
  const { promise, resolve, reject } = Promise.withResolvers<PluginToCoreRequests[K]['result']>();
  const timer = setTimeout(() => {
    pending.delete(id);
    reject(new Error(`core did not answer "${type}" in ${timeout}ms`));
  }, timeout);
  pending.set(id, { resolve, reject, timer });
  process.send({ id, type, payload });
  return promise;
}

// ---------------------------------------------------------------------------
// What plugin authors see: `import cove from "cove"`
// ---------------------------------------------------------------------------

/** Returned by definePlugin. Only carries the UI message types, for `Register`. */
export interface PluginHandle<Messages> {
  readonly messages?: Messages;
}

/**
 * Plugin projects declare their plugin once so cove.ui.send knows the message names:
 *   declare module "cove" { interface Register { plugin: typeof plugin } }
 */
export interface Register {}

type UIMessages = Register extends { plugin: PluginHandle<infer M> } ? M : Record<string, JSON>;

let currentSettings: Record<string, JSON> = {};

const listeners = new Map<string, Array<(data: JSON) => unknown>>();

const declaredCollections: Record<string, CollectionDefinition> = {};
let started = false;

function emit(name: string, data: JSON) {
  sendMessageToCore('emit', { name, data });
}

/** Subscribe to a bus event. Call before core starts the plugin so the subscription is reported. */
function on(name: string, handler: (data: JSON) => unknown) {
  const list = listeners.get(name) ?? [];
  list.push(handler);
  listeners.set(name, list);
}

/**
 * Declare a collection and get an object to read and write it. Call at the top level of a
 * file, before core starts the plugin. `EXTERNAL_R` collections have no write methods.
 */
export function collection<Shape extends CollectionShape, Access extends CollectionAccess>(
  key: string,
  definition: { shape: Shape; access: Access },
): Access extends 'EXTERNAL_R' ? ReadApi<Shape> : ReadApi<Shape> & WriteApi<Shape> {
  if (started) throw new Error(`collection "${key}" must be declared before the plugin starts`);
  if (Object.hasOwn(declaredCollections, key)) throw new Error(`collection "${key}" is already declared`);
  declaredCollections[key] = definition;

  const write = (changes: { upsert?: Row[]; remove?: string[] }) =>
    request('collection.write', { collection: key, ...changes });
  // The id comes last so a stray `id` in the data cannot override it
  const toRow = (id: string, data: ShapeInput<Shape>) => ({ ...data, id }) as Row;

  // Core still checks access, so the write methods exist at runtime for every collection
  const api = {
    query: async (options: { where?: ShapeWhere<Shape>; limit?: number } = {}) =>
      (await request('collection.query', {
        collection: key,
        ...(options as { where?: Record<string, JSON>; limit?: number }),
      })) as ShapeRow<Shape>[],
    get: async (id: string) =>
      ((await request('collection.query', { collection: key, where: { id }, limit: 1 }))[0] ??
        null) as ShapeRow<Shape> | null,
    add: async (data: ShapeInput<Shape>) => {
      const id = randomUUID();
      await write({ upsert: [toRow(id, data)] });
      return id;
    },
    set: async (id: string, data: ShapeInput<Shape>) => {
      await write({ upsert: [toRow(id, data)] });
    },
    remove: async (id: string) => {
      await write({ remove: [id] });
    },
    onChange: (handler: (change: { ids: string[] }) => unknown) =>
      on(collectionChangedEvent(key), data => handler(data as { ids: string[] })),
  };
  return api as never;
}

/** Plugin-level settings, merged with global defaults. Always the latest values. */
function settings(): Record<string, JSON> {
  return currentSettings;
}

function log(message: string, level: PluginToCoreNotifications['log']['payload']['level'] = 'info') {
  sendMessageToCore('log', { level, message });
}

function notify(alert: PluginToCoreNotifications['notify']['payload']) {
  sendMessageToCore('notify', alert);
}

/** Send a message to every open screen. The browser receives it via `onMessage` from "cove/ui". */
function send<K extends keyof UIMessages>(name: K, data: UIMessages[K]) {
  sendMessageToCore('client.message', { name, data: data as JSON });
}

/** Callable from the UI via rpc. Throwing rejects the caller's promise. */
type ServerFunction = (args: JSON) => Promise<JSON | void>;

type PluginInput = Partial<Omit<PluginDefinition, 'widgets' | 'subscriptions' | 'collections'>> & {
  functions?: Record<string, ServerFunction>;
};

/** Declare the plugin and start answering core. Widgets arrive with the UI build. */
function definePlugin<Messages extends Record<string, JSON> = Record<string, JSON>>(
  input: PluginInput = {},
): PluginHandle<Messages> {
  onRequest('lifecycle.start', async start => {
    currentSettings = start.settings;
    started = true;
    return {
      widgets: [],
      pages: input.pages ?? [],
      secrets: input.secrets ?? [],
      settings: input.settings ?? {},
      collections: { ...declaredCollections },
      subscriptions: [...listeners.keys()],
    };
  });
  onRequest('settings.update', async update => {
    currentSettings = update.settings;
    return null;
  });
  onRequest('lifecycle.stop', async () => null);
  onRequest('lifecycle.health', async () => ({ ok: true }));
  onRequest('call', async ({ fn, args }) => {
    const target = input.functions && Object.hasOwn(input.functions, fn) ? input.functions[fn] : undefined;
    if (!target) throw new Error(`plugin has no function "${fn}"`);
    return (await target(args)) ?? null;
  });
  onRequest('event', async ({ name, data }) => {
    await Promise.all((listeners.get(name) ?? []).map(handler => handler(data)));
    return null;
  });
  return {};
}

const cove = {
  emit,
  on,
  log,
  notify,
  settings,
  definePlugin,
  secrets: {
    get: (name: string) => request('secret.get', { name }),
    set: (name: string, value: string) => request('secret.set', { name, value }),
    remove: (name: string) => request('secret.remove', { name }),
  },
  ui: { send },
};

export default cove;
