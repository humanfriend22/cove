import { Collection, collection, deleteCollections } from './collection.ts';
import { CoveError } from './errors.ts';
import { buildSecrets, type Secrets } from './secrets.ts';
import { request, setCoreToPluginRequestHandler } from './transport.ts';
import type { CollectionShape, Setting, SettingMap } from './types.ts';

// What a setting looks like to the Integration reading it
type SettingValue<T extends Setting> = T extends { type: 'text' | 'secret' }
  ? string
  : T extends { type: 'number' }
    ? number
    : T extends { type: 'boolean' }
      ? boolean
      : T extends { type: 'select'; options: readonly (infer O)[] }
        ? O
        : T extends { type: 'integration' }
          ? string // the id of the instance the user picked
          : T extends { type: 'collection'; fields: infer F extends CollectionShape }
            ? Collection<F>
            : never;

// An optional setting the user left blank is null
type SettingValues<S extends SettingMap> = {
  [K in keyof S]: S[K] extends { required: true } ? SettingValue<S[K]> : SettingValue<S[K]> | null;
};

// What an Integration's functions receive
export type Context<S extends SettingMap = SettingMap> = {
  instanceId: string;
  settings: SettingValues<S>;
  /** Secrets this instance keeps for itself */
  secrets: Secrets;
  /** A collection only this instance can reach */
  collection<const T extends CollectionShape>(key: string, shape: T): Collection<T>;
};

export type Integration<S extends SettingMap = SettingMap> = {
  settings?: S;
  start?(ctx: Context<S>): unknown;
  stop?(ctx: Context<S>): unknown;
  migrate?(ctx: Context<S> & { previousVersion: string }): unknown;
  call?: Record<string, (ctx: Context<S>, args: any) => unknown>;
};

export type PluginConfiguration<I extends Record<string, SettingMap>> = {
  integrations: { [K in keyof I]: Integration<I[K]> };
};

/**
 * Turns the settings Core sent into what the Integration sees: a collection setting arrives as a
 * boolean (is it set up?) and becomes a Collection handle, or null when it is not set up
 * @param integration the Integration, for the settings it declared
 * @param instanceId the instance the settings belong to
 * @param values the settings as Core sent them
 */
function buildSettings(integration: Integration<any>, instanceId: string, values: Record<string, unknown>) {
  const settings = { ...values };
  const declared: SettingMap = integration.settings ?? {};
  for (const [name, setting] of Object.entries(declared)) {
    if (setting.type !== 'collection') continue;

    // `required` is for Core, which checks the mapping; the collection itself only needs the fields
    const shape = Object.fromEntries(
      Object.entries(setting.fields).map(([field, { required: _required, ...rest }]) => [field, rest]),
    );
    settings[name] = values[name] === true ? collection(name, shape as CollectionShape, instanceId) : null;
  }
  return settings;
}

function buildContext(
  integration: Integration<any>,
  instanceId: string,
  values: Record<string, unknown>,
): Context<any> {
  return {
    instanceId,
    settings: buildSettings(integration, instanceId, values),
    secrets: buildSecrets(instanceId),
    collection: (key, shape) => collection(key, shape, instanceId),
  };
}

/**
 * Registers a plugin's Integrations with Core and runs them when Core asks
 * @param plugin the Integrations this plugin offers, by key
 */
export function definePlugin<const I extends Record<string, SettingMap>>(plugin: PluginConfiguration<I>) {
  const integrations: Record<string, Integration<any>> = plugin.integrations;
  const running = new Map<string, { integration: Integration<any>; ctx: Context<any> }>();

  const find = (key: string) => {
    const integration = integrations[key];
    if (!integration) throw new CoveError('internal', `no integration "${key}"`);
    return integration;
  };

  setCoreToPluginRequestHandler(async message => {
    if (!message.instanceId) throw new CoveError('internal', `"${message.method}" needs an instanceId`);

    switch (message.method) {
      case 'lifecycle.start': {
        const integration = find(message.payload.integration);
        const ctx = buildContext(integration, message.instanceId, message.payload.settings);
        running.set(ctx.instanceId, { integration, ctx });
        try {
          await integration.start?.(ctx);
        } catch (error) {
          running.delete(ctx.instanceId);
          deleteCollections(ctx.instanceId);
          throw error;
        }
        return null;
      }
      case 'lifecycle.migrate': {
        const integration = find(message.payload.integration);
        const { settings, previousVersion } = message.payload;
        try {
          await integration.migrate?.({ ...buildContext(integration, message.instanceId, settings), previousVersion });
        } finally {
          deleteCollections(message.instanceId);
        }
        return null;
      }
      case 'lifecycle.stop': {
        const instance = running.get(message.instanceId);
        running.delete(message.instanceId);
        try {
          await instance?.integration.stop?.(instance.ctx);
        } finally {
          deleteCollections(message.instanceId);
        }
        return null;
      }
      case 'call': {
        const instance = running.get(message.instanceId);
        if (!instance) throw new CoveError('internal', `instance "${message.instanceId}" is not running`);

        const fn = instance.integration.call?.[message.payload.fn];
        if (!fn) throw new CoveError('internal', `no function "${message.payload.fn}"`);

        return fn(instance.ctx, message.payload.args);
      }
      default:
        throw new CoveError('internal', `"${message.method}" is not supported`);
    }
  });

  request('plugin.ready', {
    integrations: Object.fromEntries(
      Object.entries(integrations).map(([key, { settings = {} }]) => [key, { settings }]),
    ) as never,
  }).catch(error => {
    // without the announcement Core cannot use this plugin, so fail loudly instead of idling
    console.error('could not announce integrations to core:', error.message);
    process.exit(1);
  });
}
