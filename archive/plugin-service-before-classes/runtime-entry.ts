// standalone program that dynamically imports a plugin & communicates w/ core over IPC

import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { openChannel } from './channel.ts';
import type { Plugin } from '#sdk/define.ts';
import type { CoreMethods, PluginMethods, RecordData, ServiceState } from './protocol.ts';
import { SettingError, type ServiceClass } from '#sdk/service.ts';
import { isDeepStrictEqual } from 'node:util';

type ChangeHandler = (records: RecordData[]) => unknown;
interface RunningService {
  object: InstanceType<ServiceClass>;
  controller: AbortController;
  handlers: Map<string, ChangeHandler[]>;
  problems: ReturnType<typeof trackProblems>;
  stopped?: Promise<void>;
}
const running = new Map<string, RunningService>();

// Stands in for a timer when a change handler reports a problem
const CHANGE_HANDLER = Symbol('change handler');

const START_LIMIT_SECONDS = 30;
const STOP_LIMIT_SECONDS = 5;

process.on('disconnect', () => process.exit());
// Ctrl+C in a terminal reaches this process too, but core stops the services first
process.on('SIGINT', () => {});

// An installed plugin is outside Cove's folder, where Node would not find the SDK
const SDK = import.meta.resolve('../sdk/index.ts');
registerHooks({
  resolve: (name, context, next) =>
    name === '@cove/sdk' ? { url: SDK, shortCircuit: true } : next(name, context),
});

const { default: plugin } = (await import(pathToFileURL(process.argv[2]!).href)) as {
  default: Plugin;
};

const core = openChannel<PluginMethods, CoreMethods>(process, {
  'service.start': ({ service, type, settings }) => startService(service, type, settings),
  'service.stop': ({ service }) => stopService(service),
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
  core
    .request('log', { service: serviceId, level: 'error', text: stack ?? message })
    .catch(() => {});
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

// Remembers which timers are failing, and tells core only when what the user sees changes
function trackProblems(serviceId: string, stopped: AbortSignal) {
  const problems = new Map<symbol, Error>();
  let warning: ServiceState | null = null;
  let shown = toState(null);

  function update() {
    const all = [...problems.values()];
    const problem = all.find(error => error instanceof SettingError) ?? all[0];
    // An error is worse than a warning, so it is shown first
    const state = problem ? toState(problem) : (warning ?? toState(null));
    if (!isDeepStrictEqual(state, shown)) sendState(serviceId, state);
    shown = state;
  }

  return {
    worked: (source: symbol) => {
      if (!stopped.aborted && problems.delete(source)) update();
    },
    failed: (source: symbol, thrown: unknown) => {
      if (stopped.aborted) return;
      const error = toError(thrown);
      if (problems.get(source)?.message !== error.message) logError(serviceId, error);
      problems.set(source, error);
      update();
    },
    warn: (message: string | null, { details = null, setting = null }: ProblemOptions) => {
      if (stopped.aborted) return;
      warning = message === null ? null : { status: 'warning', message, details, setting };
      update();
    },
  };
}

function openCollection(
  serviceId: string,
  collection: string,
  handlers: RunningService['handlers'],
) {
  return {
    get: (id: string) => core.request('data.get', { service: serviceId, collection, id }),
    query: () => core.request('data.query', { service: serviceId, collection }),
    save: (records: RecordData[]) =>
      core.request('data.save', { service: serviceId, collection, records }),
    delete: (ids: string[]) => core.request('data.delete', { service: serviceId, collection, ids }),
    on(_event: 'change', handler: ChangeHandler) {
      handlers.set(collection, [...(handlers.get(collection) ?? []), handler]);
    },
  };
}

function createService(
  serviceId: string,
  type: string,
  saved: Record<string, unknown>,
): RunningService {
  const Class = plugin.services.find(({ definition }) => definition.id === type);
  if (!Class) throw new Error(`The plugin has no service type ${type}`);

  const controller = new AbortController();
  const handlers: RunningService['handlers'] = new Map();
  const settings: Record<string, unknown> = {};
  const data: Record<string, unknown> = {};

  for (const [name, setting] of Object.entries(Class.definition.settings)) {
    if (setting.kind === 'collection') {
      data[name] = openCollection(serviceId, name, handlers);
    } else if (setting.kind === 'service') {
      const needed = running.get(saved[name] as string);
      if (!needed) throw new Error(`${name} is not running`);
      settings[name] = needed.object;
    } else {
      settings[name] = saved[name] ?? ('default' in setting ? setting.default : undefined);
    }
  }

  const problems = trackProblems(serviceId, controller.signal);
  const context = {
    settings,
    data,
    worked: problems.worked,
    failed: problems.failed,
    stopped: controller.signal,
  };
  return { object: new Class(context as never), controller, handlers, problems };
}

// Only stops waiting: work that never ends cannot be cancelled
async function withLimit(name: string, seconds: number, work: void | Promise<void>) {
  const limit = Promise.withResolvers<never>();
  const timer = setTimeout(
    () => limit.reject(new Error(`${name} took longer than ${seconds} s`)),
    seconds * 1000,
  );
  try {
    await Promise.race([work, limit.promise]);
  } finally {
    clearTimeout(timer);
  }
}

async function startService(serviceId: string, type: string, settings: Record<string, unknown>) {
  if (running.has(serviceId)) throw new Error(`Service ${serviceId} is already running`);
  let service: RunningService | undefined;
  try {
    service = createService(serviceId, type, settings);
    running.set(serviceId, service);
    await withLimit('start()', START_LIMIT_SECONDS, service.object.start());
  } catch (error) {
    // Core may have stopped it while it was starting
    if (!service?.controller.signal.aborted) {
      logError(serviceId, toError(error));
      sendStatus(serviceId, toError(error));
      await stopService(serviceId);
    }
    throw error;
  }
}

// A failed start and core can both ask, but the author's stop() must run once
async function stopService(serviceId: string) {
  const service = running.get(serviceId);
  if (service) await (service.stopped ??= closeService(serviceId, service));
}

async function closeService(serviceId: string, service: RunningService) {
  service.controller.abort();
  try {
    await withLimit('stop()', STOP_LIMIT_SECONDS, service.object.stop());
  } catch (error) {
    logError(serviceId, toError(error));
  }
  running.delete(serviceId);
}
