import { CoveError } from './errors.ts';
import {
  fail,
  ok,
  type CoreToPluginMessage,
  type PluginToCore,
  type PluginToCoreMessage,
  type PluginToCoreNotifications,
} from './protocol.ts';

type Pending = {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

const pending = new Map<number, Pending>();
let requestId = 0;
let listening = false;

export type IncomingRequest = Extract<CoreToPluginMessage, { kind: 'request' }>;
export type IncomingNotification = Extract<CoreToPluginMessage, { kind: 'notification' }>;

let requestHandler: ((message: IncomingRequest) => Promise<unknown>) | null = null;
let notificationHandler: ((message: IncomingNotification) => void) | null = null;

/** Sets who answers requests Core sends to the plugin */
export function setCoreToPluginRequestHandler(handler: (message: IncomingRequest) => Promise<unknown>) {
  requestHandler = handler;
}

/** Sets who receives notifications from Core */
export function setCoreToPluginNotificationHandler(handler: (message: IncomingNotification) => void) {
  notificationHandler = handler;
}

function listen() {
  if (listening) return;
  listening = true;

  process.on('message', (message: CoreToPluginMessage) => {
    switch (message.kind) {
      case 'response': {
        const r = pending.get(message.id);
        if (!r) return;
        clearTimeout(r.timer);
        pending.delete(message.id);
        if (message.ok) r.resolve(message.value);
        else r.reject(new CoveError(message.error.code, message.error.message));
        return;
      }
      case 'notification': {
        notificationHandler?.(message);
        return;
      }
      case 'request': {
        const answer = requestHandler ?? (async () => Promise.reject(new CoveError('internal', 'plugin is not ready')));
        const reply = (response: PluginToCoreMessage) => process.send!(response);
        answer(message).then(
          value => reply(ok(message.id, value ?? null)),
          error =>
            reply(
              fail(
                message.id,
                error instanceof CoveError ? error.code : 'internal',
                error instanceof Error ? error.message : String(error),
              ),
            ),
        );
      }
    }
  });
}

/**
 * Sends a request to Core and awaits the response;
 * @param method name of the request, a key of PluginToCore
 * @param payload what the request carries; its shape depends on the method
 * @param options `instanceId`: the Integration instance asking (none = the plugin itself); `timeout`: ms to wait before rejecting
 * @returns the response value for that method
 * @throws CoveError("not_connected" | "timeout")
 */
export function request<K extends keyof PluginToCore>(
  method: K,
  payload: PluginToCore[K][0],
  { instanceId, timeout = 30_000 }: { instanceId?: string | undefined; timeout?: number } = {},
) {
  // we have to be a child process
  if (!(process.connected && process.send)) return Promise.reject(new CoveError('not_connected'));

  listen();

  // increment requestId, setup the timeout, and store the promise to reject
  const id = requestId++;
  const { promise, resolve, reject } = Promise.withResolvers<PluginToCore[K][1]>();
  const timer = setTimeout(() => {
    pending.delete(id);
    reject(new CoveError('timeout', `core did not answer "${method}" in ${timeout}ms`));
  }, timeout);
  pending.set(id, { resolve, reject, timer });

  // send request and return promise
  process.send!({ kind: 'request', id, instanceId, method, payload });
  return promise;
}

/**
 * Sends a notification to Core.
 * A failure to send is logged, never thrown.
 * @param method name of the notification, a key of PluginToCoreNotifications
 * @param payload what the notification carries
 * @param instanceId the Integration instance it is about (none = the plugin itself)
 */
export function notify<K extends keyof PluginToCoreNotifications>(
  method: K,
  payload: PluginToCoreNotifications[K],
  instanceId?: string,
) {
  // a plugin run outside Core has nobody to tell
  if (!(process.connected && process.send)) return;

  process.send({ kind: 'notification', instanceId, method, payload }, error => {
    if (error) console.error(`could not send "${method}" to core:`, error.message);
  });
}
