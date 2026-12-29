// Messages between the Cove core and plugin processes

import type { JSON, PluginDefinition, Row } from './types.ts';

export interface Envelope<T extends string = string, P = unknown> {
  id: string;
  type: T;
  payload: P;
}

export type ErrorInfo = { message: string; code?: string };
export type ResponsePayload<R = JSON> = { ok: true; value: R } | { ok: false; error: ErrorInfo };
export type Response<R = JSON> = Envelope<'response', ResponsePayload<R>>;

export interface CoreToPluginRequests {
  'lifecycle.start': {
    payload: {
      // Keys of the declared collections this plugin has been granted.
      collections: string[];
      settings: Record<string, JSON>;
    };
    result: PluginDefinition;
  };
  'settings.update': { payload: { settings: Record<string, JSON> }; result: null };
  'lifecycle.stop': { payload: Record<string, never>; result: null };
  'lifecycle.health': { payload: Record<string, never>; result: { ok: boolean; detail?: string } };

  /** Render a widget to HTML on the server. */
  render: {
    payload: { widget: string; instanceId: string; settings: Record<string, JSON> };
    result: { html: string; state: JSON };
  };

  /** Invoke a query, command or form exported from a *.server.ts file. */
  call: {
    payload: { fn: string; args: JSON; instanceId?: string; sessionId?: string };
    result: JSON;
  };

  /** A subscribed event (inbox item, collection change, trigger). */
  event: { payload: { name: string; data: JSON }; result: null };
}

export interface PluginToCoreRequests {
  'collection.query': {
    payload: { collection: string; where?: Record<string, JSON>; limit?: number };
    result: Row[];
  };
  'collection.write': {
    payload: { collection: string; upsert?: Row[]; remove?: string[] };
    result: null;
  };

  /** Only the calling plugin's own secrets. */
  'secret.get': { payload: { name: string }; result: string | null };
  'secret.set': { payload: { name: string; value: string }; result: null };
  'secret.remove': { payload: { name: string }; result: null };
}

export interface PluginToCoreNotifications {
  /** Synced state changed; core streams the diff to open screens. */
  'state.update': {
    payload: {
      scope: 'global' | 'instance' | 'session';
      key: string;
      value: JSON;
      instanceId?: string;
      sessionId?: string;
    };
  };
  /** A message for the browser. Core relays it to every open screen; all screens get the same one. */
  'client.message': { payload: { name: string; data: JSON } };
  emit: { payload: { name: string; data: JSON } };
  notify: { payload: { title: string; body?: string; level?: 'info' | 'warning' | 'error' } };
  log: { payload: { level: 'debug' | 'info' | 'warn' | 'error'; message: string } };
}

// ---------------------------------------------------------------------------
// Derived message types
// ---------------------------------------------------------------------------

type MessageOf<M extends { [K in keyof M]: { payload: unknown } }> = {
  [K in keyof M & string]: Envelope<K, M[K]['payload']>;
}[keyof M & string];

export type CoreToPluginRequest = MessageOf<CoreToPluginRequests>;
export type PluginToCoreRequest = MessageOf<PluginToCoreRequests>;
export type PluginToCoreNotification = MessageOf<PluginToCoreNotifications>;

export type CoreToPluginMessage = CoreToPluginRequest | Response;
export type PluginToCoreMessage = PluginToCoreRequest | PluginToCoreNotification | Response;

export interface Channel<Out, In> {
  send(message: Out): void;
  onMessage(handler: (message: In) => void): void;
}

export type CoreToPluginChannel = Channel<CoreToPluginMessage, PluginToCoreMessage>;
export type PluginToCoreChannel = Channel<PluginToCoreMessage, CoreToPluginMessage>;

export type ResultOf<M extends { [K in keyof M]: { result: unknown } }, K extends keyof M> = M[K]['result'];

export const PLUGIN_NOTIFICATIONS = [
  'state.update',
  'client.message',
  'emit',
  'notify',
  'log',
] as const satisfies readonly (keyof PluginToCoreNotifications)[];

// The event name a plugin subscribes to for changes in one of its collections, by key
export function collectionChangedEvent(key: string): string {
  return `collection.${key}.changed`;
}

// Matches that name; the first group is the key
export const COLLECTION_CHANGED = /^collection\.([a-z][a-z0-9_]*)\.changed$/;

export function ok<R extends JSON>(id: string, value: R): Response<R> {
  return { id, type: 'response', payload: { ok: true, value } };
}

export function fail(id: string, message: string, code?: string): Response<never> {
  return {
    id,
    type: 'response',
    payload: { ok: false, error: code === undefined ? { message } : { message, code } },
  };
}
