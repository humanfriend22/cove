// How the SDK and Core communicate over IPC. Each message is defined once, as a schema.

import * as v from 'valibot';
import { COVE_ERROR_CODES, type CoveErrorCode } from './errors.ts';
import { INTEGRATIONS_SCHEMA, JSON_SCHEMA, STORED_VALUE_SCHEMA } from './types.ts';

// Every request and notification can carry an `instanceId`: which Integration instance sent it,
// or which one Core is addressing. Without one, it concerns the plugin itself.

type Requests = Record<string, readonly [payload: v.GenericSchema, result: v.GenericSchema]>;

const NONE = v.null();
const EMPTY = v.object({});
const RECORD = v.record(v.string(), JSON_SCHEMA);
const SETTINGS = v.record(v.string(), STORED_VALUE_SCHEMA);
const CHANGED = v.object({ changed: v.array(v.string()) });

// Wait for a response
export const PLUGIN_TO_CORE = {
  // Sent once at startup: the integrations this plugin offers and the settings each one takes
  'plugin.ready': [v.object({ integrations: INTEGRATIONS_SCHEMA }), NONE],

  // Create the collection, or open it and migrate it to this shape
  'collection.open': [v.object({ key: v.string(), shape: v.record(v.string(), v.unknown()) }), NONE],
  'collection.delete': [v.object({ key: v.string() }), NONE],
  'collection.subscribe': [v.object({ key: v.string() }), NONE],

  'data.get': [v.object({ collection: v.string(), id: v.string() }), v.nullable(RECORD)],
  'data.query': [
    v.object({ collection: v.string(), limit: v.optional(v.number()), after: v.optional(v.string()) }),
    v.object({ records: v.array(RECORD), next: v.optional(v.string()) }),
  ],
  'data.write': [v.object({ collection: v.string(), records: v.array(RECORD) }), CHANGED],
  'data.delete': [v.object({ collection: v.string(), ids: v.array(v.string()) }), CHANGED],

  'secret.get': [v.object({ name: v.string() }), v.nullable(v.string())],
  'secret.set': [v.object({ name: v.string(), value: v.string() }), NONE],
  'secret.delete': [v.object({ name: v.string() }), NONE],
} as const satisfies Requests;

export const CORE_TO_PLUGIN = {
  // A collection setting arrives as a boolean: whether the user has set it up
  'lifecycle.start': [v.object({ integration: v.string(), settings: SETTINGS }), v.unknown()],
  // Runs before `start` when the stored plugin version differs from the running one
  'lifecycle.migrate': [v.object({ integration: v.string(), settings: SETTINGS, previousVersion: v.string() }), NONE],
  'lifecycle.stop': [EMPTY, NONE],
  'internal.health': [EMPTY, v.object({ ok: v.boolean(), detail: v.optional(v.string()) })],
  'settings.update': [v.object({ settings: SETTINGS }), NONE],
  call: [v.object({ fn: v.string(), args: JSON_SCHEMA, sessionId: v.optional(v.string()) }), JSON_SCHEMA],
  'internal.render': [
    v.object({ widget: v.string(), instanceId: v.string(), settings: SETTINGS }),
    v.object({ html: v.string(), state: JSON_SCHEMA }),
  ],
} as const satisfies Requests;

// Don't wait for responses
export const PLUGIN_TO_CORE_NOTIFICATIONS = {
  'state.update': v.object({
    scope: v.picklist(['global', 'instance', 'session']),
    key: v.string(),
    value: JSON_SCHEMA,
    instanceId: v.optional(v.string()),
    sessionId: v.optional(v.string()),
  }),
  'client.message': v.object({ name: v.string(), data: JSON_SCHEMA }),
  notify: v.object({
    title: v.string(),
    body: v.optional(v.string()),
    level: v.optional(v.picklist(['info', 'warning', 'error'])),
  }),
  // What the plugin says about its own work; the latest one wins
  status: v.object({ level: v.picklist(['ok', 'warning', 'error']), message: v.optional(v.string()) }),
} as const satisfies Record<string, v.GenericSchema>;

export const CORE_TO_PLUGIN_NOTIFICATIONS = {
  'collection.changed': v.object({ key: v.string(), ids: v.array(v.string()) }),
} as const satisfies Record<string, v.GenericSchema>;

export const RESPONSE_SCHEMA = v.variant('ok', [
  v.object({ kind: v.literal('response'), id: v.number(), ok: v.literal(true), value: v.optional(v.unknown()) }),
  v.object({
    kind: v.literal('response'),
    id: v.number(),
    ok: v.literal(false),
    error: v.object({ code: v.picklist(COVE_ERROR_CODES), message: v.string() }),
  }),
]);
export type Response = v.InferOutput<typeof RESPONSE_SCHEMA>;

export function ok(id: number, value: unknown): Response {
  return { kind: 'response', id, ok: true, value };
}

export function fail(id: number, code: CoveErrorCode, message: string): Response {
  return { kind: 'response', id, ok: false, error: { code, message } };
}

// Types, all derived from the schemas above
type TypesOf<R extends Requests> = { [K in keyof R]: [v.InferOutput<R[K][0]>, v.InferOutput<R[K][1]>] };
type PayloadsOf<N extends Record<string, v.GenericSchema>> = { [K in keyof N]: v.InferOutput<N[K]> };

export type PluginToCore = TypesOf<typeof PLUGIN_TO_CORE>;
export type CoreToPlugin = TypesOf<typeof CORE_TO_PLUGIN>;
export type PluginToCoreNotifications = PayloadsOf<typeof PLUGIN_TO_CORE_NOTIFICATIONS>;
export type CoreToPluginNotifications = PayloadsOf<typeof CORE_TO_PLUGIN_NOTIFICATIONS>;

type ValueOf<T> = T[keyof T];

type RequestOf<C extends Record<string, [unknown, unknown]>> = ValueOf<{
  [K in keyof C & string]: { kind: 'request'; id: number; instanceId?: string; method: K; payload: C[K][0] };
}>;

type NotificationOf<N extends Record<string, unknown>> = ValueOf<{
  [K in keyof N & string]: { kind: 'notification'; instanceId?: string; method: K; payload: N[K] };
}>;

export type PluginToCoreMessage = RequestOf<PluginToCore> | NotificationOf<PluginToCoreNotifications> | Response;
export type CoreToPluginMessage = RequestOf<CoreToPlugin> | NotificationOf<CoreToPluginNotifications> | Response;
