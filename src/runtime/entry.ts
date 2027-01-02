// Runs in a process of its own: imports one plugin, and talks to core over IPC
import { registerHooks } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { Channel, type InputOf } from '#protocol/channel.ts';
import type { SavedCollection, Setting } from '@cove/sdk/builders';
import type { CoreMethods, PluginMethods, RecordData, ServiceState } from '#protocol/plugin.ts';
import { hasCollection, mapSetting, valueOf } from '#protocol/settings.ts';
import {
  SettingError,
  type Interval,
  type Plugin,
  type ProblemOptions,
  type ServiceContext,
  type ServiceParts,
} from '#sdk/server/service.ts';

type StartInput = InputOf<PluginMethods, 'service.start'>;
type ChangeHandler = (records: RecordData[]) => unknown;
interface RunningService {
  controller: AbortController;
  // What start() returned, once it has finished
  parts?: Required<ServiceParts>;
  // What the author gave to onStop
  closers: (() => unknown)[];
  handlers: Map<string, ChangeHandler[]>;
  problems: ReturnType<typeof trackProblems>;
  stopped?: Promise<void>;
}
const running = new Map<string, RunningService>();

// The service whose method threw a SettingError, when another service called it
const thrownBy = new WeakMap<Error, string>();

// Stands in for a timer when a change handler reports a problem
const CHANGE_HANDLER = Symbol('change handler');

const START_LIMIT_SECONDS = 30;
const STOP_LIMIT_SECONDS = 5;
// Node runs a longer timer right away
const MAX_INTERVAL_MS = 2 ** 31;

// Cove adds these to the service that a widget gets
const RESERVED_METHODS = ['data', 'running'];

process.on('disconnect', () => process.exit());
// Ctrl+C in a terminal reaches this process too, but core stops the services first
process.on('SIGINT', () => {});

// An installed plugin is outside Cove's folder, where Node would not find the SDK
const SDK = import.meta.resolve(import.meta.filename.endsWith('.ts') ? '../sdk/server/index.ts' : './sdk.js');
registerHooks({
  resolve: (name, context, next) =>
    name === '@cove/sdk/server' ? { url: SDK, shortCircuit: true } : next(name, context),
});

const { default: plugin } = (await import(pathToFileURL(process.argv[2]!).href)) as {
  default: Plugin;
};

const core = new Channel<PluginMethods, CoreMethods>(process, {
  'service.start': startService,
  'service.stop': ({ service }) => stopService(service),
  'service.call': ({ service, method, args }) => callMethod(service, method, args),
  'data.changed': ({ service, collection, records }) => {
    const { handlers, problems } = running.get(service) ?? {};
    for (const handler of handlers?.get(collection) ?? []) {
      void Promise.try(handler, records).catch(error => {
        // No later run would clear an ordinary error, so it is only logged
        if (error instanceof SettingError) problems!.failed(CHANGE_HANDLER, error);
        else logError(service, toError(error));
      });
    }
  },
  ping() {},
});

const toError = (error: unknown) => (error instanceof Error ? error : new Error(String(error)));

// Both ignore a failed send: then core is gone, and this process ends too
function logError(serviceId: string, { stack, message }: Error) {
  core.request('log', { service: serviceId, level: 'error', text: stack ?? message }).catch(() => {});
}

function toState(error: Error | null): ServiceState {
  if (!error) return { status: 'working', message: null, details: null, setting: null };
  const { message } = error;
  if (!(error instanceof SettingError)) {
    return { status: 'failing', message, details: null, setting: null };
  }
  const { details = null, setting = null } = error.options;
  return { status: 'needsSetup', message, details, setting };
}

function sendState(service: string, state: ServiceState) {
  core.request('service.state', { service, state }).catch(() => {});
}

// Remembers which timers are failing, and tells core only when what the user sees changes.
// Sends nothing before start() has finished
function trackProblems(serviceId: string, stopped: AbortSignal) {
  const problems = new Map<symbol, Error>();
  let warning: ServiceState | null = null;
  let started = false;
  let shown: ServiceState | undefined;

  function update() {
    if (!started) return;
    const all = [...problems.values()];
    const problem = all.find(error => error instanceof SettingError) ?? all[0];
    // An error is worse than a warning, so it is shown first
    const state = problem ? toState(problem) : (warning ?? toState(null));
    if (!isDeepStrictEqual(state, shown)) sendState(serviceId, state);
    shown = state;
  }

  return {
    // Always sends the state, which also clears an error from before this start
    started: () => {
      started = true;
      update();
    },
    worked: (source: symbol) => {
      if (!stopped.aborted && problems.delete(source)) update();
    },
    failed: (source: symbol, thrown: unknown): void => {
      if (stopped.aborted) return;
      const error = toError(thrown);
      const blamed = thrownBy.get(error) ?? serviceId;
      if (blamed !== serviceId) return running.get(blamed)?.problems.failed(source, error);
      if (problems.get(source)?.message !== error.message) logError(serviceId, error);
      problems.set(source, error);
      update();
    },
    warn: (message: string | null, options: ProblemOptions = {}) => {
      if (stopped.aborted) return;
      const { details = null, setting = null } = options;
      warning = message === null ? null : { status: 'warning', message, details, setting };
      update();
    },
  };
}

function openCollection(serviceId: string, collection: string, handlers: RunningService['handlers']) {
  return {
    get: (id: number) => core.request('data.get', { service: serviceId, collection, id }),
    query: ({ after }: { after?: number | undefined } = {}) =>
      core.request('data.query', { service: serviceId, collection, after }),
    save: (records: RecordData[]) => core.request('data.save', { service: serviceId, collection, records }),
    delete: (ids: number[]) => core.request('data.delete', { service: serviceId, collection, ids }),
    on(_event: 'change', handler: ChangeHandler) {
      handlers.set(collection, [...(handlers.get(collection) ?? []), handler]);
    },
  };
}

// What a service gets when it uses another one. Remembers which SettingErrors came from there
function shareService(serviceId: string, { methods, internal }: Required<ServiceParts>) {
  function remember(error: unknown): never {
    if (error instanceof SettingError && !thrownBy.has(error)) thrownBy.set(error, serviceId);
    throw error;
  }
  return new Proxy(internal, {
    get(_, name) {
      const object = Object.hasOwn(methods, name) ? methods : internal;
      // Uses the object itself as this, because private fields do not work through a Proxy
      const value: unknown = Reflect.get(object, name, object);
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        try {
          const result: unknown = value.apply(object, args);
          return result instanceof Promise ? result.catch(remember) : result;
        } catch (error) {
          remember(error);
        }
      };
    },
  });
}

function startTimer(interval: Interval, run: () => unknown, { controller, problems }: RunningService) {
  const delay = Temporal.Duration.from(interval).total('milliseconds');
  if (delay <= 0 || delay >= MAX_INTERVAL_MS) {
    throw new Error('An interval must be more than 0 and less than 25 days');
  }
  const { signal } = controller;
  const timer = Symbol('timer');

  const loop = async () => {
    while (!signal.aborted) {
      try {
        await run();
        problems.worked(timer);
      } catch (error) {
        problems.failed(timer, error);
      }
      // Rejects when the service stops, which ends the wait early
      await sleep(delay, undefined, { signal }).catch(() => {});
    }
  };
  void loop();
}

function buildContext(
  serviceId: string,
  service: RunningService,
  definition: Plugin['services'][number],
  { settings: saved, collections }: StartInput,
): ServiceContext {
  const settings: Record<string, unknown> = {};
  const data: Record<string, unknown> = {};

  for (const [name, setting] of Object.entries<Setting>(definition.settings)) {
    const target = hasCollection(setting) ? data : settings;
    target[name] = mapSetting(name, setting, saved[name], leaf => {
      const { path, setting, value } = leaf;
      // An optional collection or service may not be chosen
      if (setting.kind === 'collection') {
        if (!collections.includes(path)) return;
        return { id: (value as SavedCollection).id, ...openCollection(serviceId, path, service.handlers) };
      }
      if (setting.kind === 'service') {
        if (value === undefined) return;
        const id = value as string;
        const parts = running.get(id)?.parts;
        if (!parts) throw new Error(`${path} is not running`);
        return shareService(id, parts);
      }
      return valueOf(leaf);
    });
  }

  return {
    settings,
    data: data as ServiceContext['data'],
    every: (interval, run) => startTimer(interval, run, service),
    warn: service.problems.warn,
    onStop(close) {
      // A start() that took too long can still open something after Cove gave up on it
      if (service.controller.signal.aborted) void runCloser(serviceId, close);
      else service.closers.push(close);
    },
  };
}

function checkParts({ methods = {}, internal = {} }: ServiceParts): Required<ServiceParts> {
  for (const name of Object.keys(methods)) {
    if (RESERVED_METHODS.includes(name)) throw new Error(`A method cannot be called ${name}`);
    if (name in internal) throw new Error(`${name} is in both methods and internal`);
  }
  return { methods, internal };
}

// Only stops waiting: work that never ends cannot be cancelled
async function withLimit<T>(name: string, seconds: number, work: T | Promise<T>) {
  const limit = Promise.withResolvers<never>();
  const timer = setTimeout(() => limit.reject(new Error(`${name} took longer than ${seconds} s`)), seconds * 1000);
  try {
    return await Promise.race([work, limit.promise]);
  } finally {
    clearTimeout(timer);
  }
}

async function startService(input: StartInput) {
  const { service: serviceId, type } = input;
  if (running.has(serviceId)) throw new Error(`Service ${serviceId} is already running`);
  let service: RunningService | undefined;
  try {
    const definition = plugin.services.find(({ id }) => id === type);
    if (!definition) throw new Error(`The plugin has no service type ${type}`);
    const controller = new AbortController();
    const problems = trackProblems(serviceId, controller.signal);
    service = { controller, closers: [], handlers: new Map(), problems };
    running.set(serviceId, service);
    const context = buildContext(serviceId, service, definition, input);
    const parts = await withLimit('start()', START_LIMIT_SECONDS, definition.start(context));
    service.parts = checkParts(parts ?? {});
    // Core may have stopped it while it was starting
    if (!service.controller.signal.aborted) service.problems.started();
  } catch (thrown) {
    const error = toError(thrown);
    if (!service?.controller.signal.aborted) {
      const blamed = thrownBy.get(error);
      if (blamed) running.get(blamed)?.problems.failed(Symbol('start'), error);
      else {
        logError(serviceId, error);
        sendState(serviceId, toState(error));
      }
      await stopService(serviceId);
    }
    throw error;
  }
}

// A failed start and core can both ask, but what the author gave to onStop must run once
async function stopService(serviceId: string) {
  const service = running.get(serviceId);
  if (service) await (service.stopped ??= closeService(serviceId, service));
}

async function runCloser(serviceId: string, close: () => unknown) {
  try {
    await close();
  } catch (error) {
    logError(serviceId, toError(error));
  }
}

async function closeService(serviceId: string, { controller, closers }: RunningService) {
  controller.abort();
  // All at once, so one that hangs does not keep the others open
  const closed = Promise.all(closers.map(close => runCloser(serviceId, close)));
  try {
    await withLimit('onStop()', STOP_LIMIT_SECONDS, closed);
  } catch (error) {
    logError(serviceId, toError(error));
  }
  running.delete(serviceId);
}

// For the browser, so internal is never looked at
async function callMethod(serviceId: string, name: string, args: unknown[]) {
  const { parts, problems } = running.get(serviceId) ?? {};
  if (!parts || !Object.hasOwn(parts.methods, name)) throw new Error(`It has no method ${name}`);
  try {
    return await parts.methods[name]!(...args);
  } catch (error) {
    // Only the user can fix this, whoever called
    if (error instanceof SettingError) problems!.failed(Symbol('call'), error);
    throw error;
  }
}
