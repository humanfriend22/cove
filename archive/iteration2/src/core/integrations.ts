import type { DatabaseSync } from 'node:sqlite';
import { CoveError } from '../sdk/errors.ts';
import type { Setting, SettingMap, StoredValue } from '../sdk/types.ts';
import type { Plugin } from './plugin.ts';
import { INSTANCE_ID } from './utils.ts';

export type InstanceState = {
  status: 'starting' | 'running' | 'needs_setup' | 'missing' | 'error';
  message?: string;
};

type Instance = {
  id: string;
  plugin: string;
  integration: string;
  label: string;
  settings: Record<string, StoredValue>;
  version: string | null;
};

function createIntegrationsTable(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS integrations (
    id          TEXT PRIMARY KEY,
    plugin      TEXT NOT NULL,
    integration TEXT NOT NULL,
    label       TEXT NOT NULL,
    settings    TEXT NOT NULL,
    version     TEXT
  ) STRICT`);
}

export function findInstance(db: DatabaseSync, id: string): Instance | null {
  createIntegrationsTable(db);
  const row = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as
    | (Omit<Instance, 'settings'> & { settings: string })
    | undefined;
  return row ? { ...row, settings: JSON.parse(row.settings) as Instance['settings'] } : null;
}

// null when the value does not fit the setting
function checkValue(db: DatabaseSync, plugin: string, setting: Setting, value: unknown): StoredValue {
  switch (setting.type) {
    case 'text':
      return typeof value === 'string' ? value : null;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    case 'boolean':
      return typeof value === 'boolean' ? value : null;
    case 'select':
      return typeof value === 'string' && setting.options.includes(value) ? value : null;
    case 'integration': {
      const target = typeof value === 'string' ? findInstance(db, value) : null;
      return target?.plugin === plugin && target.integration === setting.integration ? target.id : null;
    }
    // secrets and bindings are not built yet, so neither can be set up
    case 'secret':
    case 'collection':
      return null;
  }
}

// turns stored values into what `lifecycle.start` sends, and lists what is still missing
function resolveSettings(db: DatabaseSync, plugin: string, declared: SettingMap, stored: Instance['settings']) {
  const settings: Record<string, StoredValue> = {};
  const missing: string[] = [];

  for (const [name, setting] of Object.entries(declared)) {
    const value = Object.hasOwn(stored, name) ? checkValue(db, plugin, setting, stored[name]) : null;
    if (value === null && setting.required) missing.push(name);
    settings[name] = setting.type === 'collection' ? false : value;
  }

  return { settings, missing };
}

/**
 * Saves a new instance of an integration the running plugin offers
 * @returns the instance id
 * @throws CoveError `invalid_value`
 */
export function createInstance(
  db: DatabaseSync,
  plugin: Plugin,
  integration: string,
  label: string,
  settings: Record<string, StoredValue> = {},
) {
  const declared = Object.hasOwn(plugin.integrations, integration) ? plugin.integrations[integration]!.settings : null;
  if (!declared) throw new CoveError('invalid_value', `no integration "${integration}"`);

  createIntegrationsTable(db);
  for (const [name, value] of Object.entries(settings)) {
    const setting = Object.hasOwn(declared, name) ? declared[name]! : null;
    // this also keeps secrets out of the table
    if (!setting || (value !== null && checkValue(db, plugin.id, setting, value) === null))
      throw new CoveError('invalid_value', `bad setting "${name}"`);
  }

  const id = INSTANCE_ID.build();
  db.prepare('INSERT INTO integrations (id, plugin, integration, label, settings) VALUES (?, ?, ?, ?, ?)').run(
    id,
    plugin.id,
    integration,
    label,
    JSON.stringify(settings),
  );
  return id;
}

export async function startInstance(db: DatabaseSync, plugin: Plugin, instanceId: string) {
  const instance = findInstance(db, instanceId);
  if (instance?.plugin !== plugin.id) throw new CoveError('invalid_value', `no instance "${instanceId}"`);
  if (plugin.status !== 'running') throw new CoveError('not_connected', `plugin "${plugin.id}" is not running`);

  const current = plugin.instances.get(instanceId)?.status;
  if (current === 'starting' || current === 'running') return;

  if (!Object.hasOwn(plugin.integrations, instance.integration)) {
    plugin.instances.set(instanceId, { status: 'missing' });
    return;
  }

  const declared = plugin.integrations[instance.integration]!.settings;
  const { settings, missing } = resolveSettings(db, plugin.id, declared, instance.settings);
  if (missing.length > 0) {
    plugin.instances.set(instanceId, { status: 'needs_setup', message: `missing: ${missing.join(', ')}` });
    return;
  }

  // registered before sending, so requests made inside `start` are accepted
  const state: InstanceState = { status: 'starting' };
  plugin.instances.set(instanceId, state);
  try {
    await plugin.request('lifecycle.start', { integration: instance.integration, settings }, { instanceId });
    state.status = 'running';
  } catch (error) {
    state.status = 'error';
    state.message = (error as Error).message;
  }
}

export async function stopInstance(plugin: Plugin, instanceId: string) {
  const status = plugin.instances.get(instanceId)?.status;
  try {
    if (status === 'starting' || status === 'running') await plugin.request('lifecycle.stop', {}, { instanceId });
  } finally {
    plugin.instances.delete(instanceId);
  }
}

/** Starts a plugin, and its saved instances each time its process comes up, restarts included */
export async function runPlugin(db: DatabaseSync, plugin: Plugin) {
  createIntegrationsTable(db);
  plugin.on('ready', () => {
    const rows = db.prepare('SELECT id FROM integrations WHERE plugin = ?').all(plugin.id) as { id: string }[];
    for (const { id } of rows)
      startInstance(db, plugin, id).catch(error => console.error(`[${plugin.id}]`, (error as Error).message));
  });
  await plugin.start();
}
