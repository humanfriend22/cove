import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join, resolve } from 'node:path';
import { eq } from 'drizzle-orm';
import type {
  ClientToCore,
  CollectionUse,
  ServiceDetails,
  ServiceInfo,
  ServiceTypes,
  WidgetTypes,
} from './protocol.ts';
import { SettingError } from '#sdk/service.ts';
import { findSavedCollections } from './collection.ts';
import { db } from './db.ts';
import { CoveError } from './errors.ts';
import type { Manifest } from './manifest.ts';
import { Plugin } from './plugin.ts';
import { pages, plugins, services, widgets } from './schema.ts';
import type { Secrets } from './secrets.ts';
import { announceServices, readService, readServices, saveServiceStatus, toServiceConfig } from './service.ts';

// Set by startPlugins. A plugin is installed when its folder is in here
export let pluginsFolder: string;
let secrets: Secrets;

// Every installed plugin, also when disabled
const manifests = new Map<string, Manifest>();
const running = new Map<string, Plugin>();

const findDefinition = (plugin: string, type: string) => manifests.get(plugin)?.services.find(({ id }) => id === type);

// Relative to the plugins folder. A plugin without styles has no such file
export const readPluginStyles = () =>
  [...manifests.keys()].map(id => `${id}/ui/style.css`).filter(file => existsSync(join(pluginsFolder, file)));

// Every service of the user, also one whose plugin is not running
export const readServiceList = () =>
  db
    .select()
    .from(services)
    .orderBy(services.label)
    .all()
    .map(({ id, label, plugin, type, state, message }): ServiceInfo => {
      const manifest = manifests.get(plugin);
      return {
        id,
        label,
        plugin: { id: plugin, label: manifest?.label ?? plugin },
        type: { id: type, label: findDefinition(plugin, type)?.label ?? type },
        error: running.has(plugin) ? message : 'Its plugin is not running',
        needsSetup: running.has(plugin) && state === 'needsSetup',
      };
    });

export const readServiceTypes = (): ServiceTypes[] =>
  [...running.keys()].map(id => {
    const { label, description, services } = manifests.get(id)!;
    return { id, label, description, services };
  });

export const readWidgetTypes = (): WidgetTypes[] =>
  [...running.keys()].map(id => {
    const { label, widgets } = manifests.get(id)!;
    return { id, label, widgets };
  });

const readDependents = ({ id, plugin }: typeof services.$inferSelect) =>
  db
    .select()
    .from(services)
    .where(eq(services.plugin, plugin))
    .all()
    .filter(({ type, settings }) =>
      Object.entries(findDefinition(plugin, type)?.settings ?? {}).some(
        ([name, { kind }]) => kind === 'service' && settings[name] === id,
      ),
    );

export function readServiceDetails(id: string): ServiceDetails | undefined {
  const row = readService(id);
  if (!row) return;
  const { plugin, type, label, settings } = row;
  const definition = findDefinition(plugin, type) ?? null;
  return {
    plugin,
    type,
    label,
    settings,
    definition,
    savedSecrets: Object.keys(definition?.settings ?? {}).filter(name => secrets.get(id, name) !== undefined),
    dependents: readDependents(row).map(dependent => dependent.label),
  };
}

type ServiceInput = Parameters<ClientToCore['service.save']>[0];

// Without an id, it is a new service
export function saveService(
  { plugin, type, label, ...input }: ServiceInput,
  id = 's_' + randomBytes(4).toString('hex'),
) {
  const definition = findDefinition(plugin, type);
  if (!definition) throw new CoveError('The plugin for this service is not installed');
  if (!label.trim()) throw new CoveError('A name is needed');

  // Only what the definition lists, and never a secret, which must not end up in cove.db
  const names = Object.keys(definition.settings);
  const isSecret = (name: string) => definition.settings[name]!.kind === 'secret';
  const settings = Object.fromEntries(
    names.filter(name => !isSecret(name) && name in input.settings).map(name => [name, input.settings[name]]),
  );

  for (const name of names.filter(isSecret)) {
    const value = input.secrets[name];
    if (value === null) secrets.remove(id, name);
    else if (value !== undefined) secrets.set(id, name, value);
  }
  db.insert(services)
    .values({ id, plugin, type, label, settings })
    .onConflictDoUpdate({ target: services.id, set: { label, settings } })
    .run();
  restartService(plugin, id);
}

export function deleteService(id: string) {
  const row = readService(id);
  if (!row) return;
  const dependents = readDependents(row);
  db.delete(services).where(eq(services.id, id)).run();
  secrets.removeService(id);
  // Those that depend on it now need setup
  for (const service of [row, ...dependents]) restartService(service.plugin, service.id);
}

// One at a time, so two quick saves cannot start a service twice
let restarts = Promise.resolve();

// Uses what is saved by then. A deleted service is only stopped
function restartService(plugin: string, id: string) {
  db.update(services).set({ state: 'active', message: null }).where(eq(services.id, id)).run();
  announceServices();
  restarts = restarts
    .then(async () => {
      await running.get(plugin)?.stopService(id);
      const row = readService(id);
      // Read again, since Cove may have stopped its plugins meanwhile
      const process = running.get(plugin);
      if (row && process) startService(process, manifests.get(plugin)!, row);
    })
    .catch(console.error);
}

const usesCollection = (settings: Record<string, unknown>, collection: string) =>
  findSavedCollections(settings).filter(({ id }) => id === collection);

// After its fields changed or it was deleted
export function restartServicesUsing(collection: string) {
  for (const { id, plugin, settings } of db.select().from(services).all()) {
    if (usesCollection(settings, collection).length) restartService(plugin, id);
  }
}

export function readCollectionUses(collection: string): CollectionUse[] {
  const cards = db
    .select({ plugin: widgets.plugin, type: widgets.type, settings: widgets.settings, page: pages.label })
    .from(widgets)
    .innerJoin(pages, eq(widgets.page, pages.id))
    .all()
    .map(({ plugin, type, settings, page }) => {
      const label = manifests.get(plugin ?? '')?.widgets.find(({ id }) => id === type)?.label ?? type;
      return { by: 'card' as const, label: `${label} on ${page}`, settings };
    });
  const users = db
    .select()
    .from(services)
    .all()
    .map(({ label, settings }) => ({ by: 'service' as const, label, settings }));

  return [...users, ...cards].flatMap(({ by, label, settings }) => {
    const saved = usesCollection(settings, collection);
    return saved.length ? { by, label, fields: saved.flatMap(({ fieldMap }) => Object.values(fieldMap)) } : [];
  });
}

export function startPlugins(folder: string, openedSecrets: Secrets) {
  pluginsFolder = resolve(folder);
  secrets = openedSecrets;
  mkdirSync(pluginsFolder, { recursive: true });

  for (const id of readdirSync(pluginsFolder)) {
    if (!existsSync(join(pluginsFolder, id, 'manifest.json'))) continue;
    try {
      startPlugin(id);
    } catch (error) {
      // One broken plugin must not take the others with it
      console.error(`Plugin ${id} could not be started:`, error);
    }
  }
}

export async function stopPlugins() {
  await Promise.all([...running.values()].map(plugin => plugin.stop()));
  running.clear();
}

function startPlugin(id: string) {
  const manifest = JSON.parse(readFileSync(join(pluginsFolder, id, 'manifest.json'), 'utf8')) as Manifest;
  if (manifest.id !== id) throw new CoveError(`The folder ${id} contains the plugin ${manifest.id}`);
  manifests.set(id, manifest);

  const { version } = manifest;
  const { enabled } = db
    .insert(plugins)
    .values({ id, version })
    .onConflictDoUpdate({ target: plugins.id, set: { version } })
    .returning()
    .get();
  if (!enabled) return;

  const plugin = new Plugin(join(pluginsFolder, id, 'server.js'), {
    'service.status': saveServiceStatus,
    log: ({ service, level, text }) => console.log(`[${id}] ${service} ${level}: ${text}`),
  });
  running.set(id, plugin);
  for (const row of readServices(id)) startService(plugin, manifest, row);
}

function startService(plugin: Plugin, manifest: Manifest, row: ReturnType<typeof readServices>[number]) {
  try {
    const definition = manifest.services.find(({ id }) => id === row.type);
    if (!definition) throw new SettingError(`${manifest.label} no longer has this kind of service`);
    plugin.startService(toServiceConfig(row, definition, secrets));
  } catch (error) {
    const needsSetup = error instanceof SettingError;
    if (!needsSetup) console.error(error);
    saveServiceStatus({ service: row.id, error: needsSetup ? error.message : 'Something went wrong', needsSetup });
  }
}
