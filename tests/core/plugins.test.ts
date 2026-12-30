import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vite-plus/test';
import type { StoreEntry } from '#core/store.ts';
import { COVE_SERIES } from '#core/version.ts';

const dir = mkdtempSync(join(tmpdir(), 'cove-'));
const folder = join(dir, 'plugins');
vi.stubEnv('COVE_PLUGINS_INDEX', join(dir, 'index.json'));
// Later, because the address is read when it is imported
const { checkStore, findUpdate, installFromStore, readStore } = await import('#core/store.ts');
const { Plugin } = await import('#core/plugin.ts');
const { Service } = await import('#core/service.ts');
const { openDatabase } = await import('#core/db.ts');
const { openSecrets } = await import('#core/secrets.ts');
const { readDashboard, readPageList, saveDashboard, savePage } = await import('#core/pages.ts');

// Puts a built plugin in the list, whose service says its version
async function publish(version: string, changes: Partial<StoreEntry> = {}, built = version) {
  const { cove = COVE_SERIES } = changes;
  const source = mkdtempSync(join(dir, 'source-'));
  const info = { label: 'Weather', description: 'Forecasts', cove };
  const services = [{ id: 'forecast', label: 'Forecast', settings: {} }];
  const manifest = { id: 'weather', version: built, ...info, services, widgets: [] };
  writeFileSync(join(source, 'manifest.json'), JSON.stringify(manifest));
  writeFileSync(
    join(source, 'index.js'),
    `export default { services: [{ id: 'forecast', settings: {}, start: () => ({
      methods: { version: () => '${version}' },
    }) }] };`,
  );
  const url = `weather-${version}.tar.gz`;
  execFileSync('tar', ['-czf', join(dir, url), '-C', source, '.']);
  const sha256 = createHash('sha256')
    .update(readFileSync(join(dir, url)))
    .digest('hex');
  const entry: StoreEntry = { version, ...info, url, sha256, ...changes };
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ weather: entry }));
  await checkStore();
}

const createService = () =>
  Service.create({
    plugin: 'weather',
    type: 'forecast',
    label: 'Home',
    settings: {},
    secrets: {},
  });
const isRunning = (service: ReturnType<typeof createService>) =>
  vi.waitFor(() => expect(service.isRunning).toBe(true), 5_000);

beforeAll(() => {
  openDatabase(dir);
  openSecrets(dir);
  Plugin.load(folder);
});
beforeEach(() => Plugin.remove('weather'));
afterAll(async () => {
  await Plugin.stopAll();
  rmSync(dir, { recursive: true });
});

test('a plugin is installed, and updated while its service is used', async () => {
  await publish('1.9.0');
  await installFromStore('weather');
  const service = createService();
  await isRunning(service);
  expect(await service.call('version', [])).toBe('1.9.0');
  expect(findUpdate(Plugin.get('weather')!)).toBeNull();

  await publish('1.10.0');
  expect(findUpdate(Plugin.get('weather')!)).toBe('1.10.0');
  await installFromStore('weather');
  await isRunning(service);
  expect(await service.call('version', [])).toBe('1.10.0');
  expect(readdirSync(folder)).toEqual(['weather']);
  expect(readdirSync(join(folder, 'weather')).sort()).toEqual(['index.js', 'manifest.json']);
});

test('when an update goes wrong, the old version goes on', async () => {
  await publish('1.0.0');
  await installFromStore('weather');
  const service = createService();
  await isRunning(service);

  await publish('2.0.0', { sha256: '0'.repeat(64) });
  await expect(installFromStore('weather')).rejects.toThrow('not the plugin that is in the list');
  await publish('2.0.0', {}, '3.0.0');
  await expect(installFromStore('weather')).rejects.toThrow('not what the list says');
  await publish('2.0.0', { url: 'missing.tar.gz' });
  await expect(installFromStore('weather')).rejects.toThrow('could not be downloaded');

  expect(await service.call('version', [])).toBe('1.0.0');
  expect(Plugin.get('weather')!.manifest.version).toBe('1.0.0');
  expect(readdirSync(folder)).toEqual(['weather']);
});

test('a plugin for another Cove is not installed, and does not run', async () => {
  await publish('1.0.0', { cove: '99.0' });
  await expect(installFromStore('weather')).rejects.toThrow('Weather needs Cove 99.0');

  // As after Cove itself was updated
  await publish('1.0.0');
  await installFromStore('weather');
  const service = createService();
  await isRunning(service);
  const plugin = Plugin.get('weather')!;
  await Plugin.setEnabled('weather', false);
  plugin.manifest.cove = '99.0';
  await Plugin.setEnabled('weather', true);
  expect(plugin.isRunning).toBe(false);
  expect(service.state).toMatchObject({ status: 'off', message: 'Its plugin needs an update' });
  expect(findUpdate(plugin)).toBe('1.0.0');

  await installFromStore('weather');
  await isRunning(service);
});

test('it can be turned off and on, also quickly', async () => {
  await publish('1.0.0');
  await installFromStore('weather');
  const service = createService();
  await isRunning(service);
  await Plugin.setEnabled('weather', false);
  expect(service.state).toMatchObject({ status: 'off', message: 'Its plugin is turned off' });
  void Plugin.setEnabled('weather', true);
  void Plugin.setEnabled('weather', false);
  await Plugin.setEnabled('weather', true);
  await isRunning(service);
});

test('removing it deletes its services and keeps its widgets', async () => {
  await publish('1.0.0');
  await installFromStore('weather');
  createService();
  savePage({ label: 'Home', slug: null, icon: null, inSidebar: true });
  const { id } = readPageList()[0]!;
  const widget = { id: 'w_1', plugin: 'weather', type: 'now', label: null, settings: {} };
  const place = { x: 0, y: 0, w: 4, h: 4 };
  saveDashboard(id, { widgets: [widget], layouts: { desktop: { w_1: place } } });

  await Plugin.remove('weather');
  expect(Service.list()).toEqual([]);
  expect(Plugin.get('weather')).toBeUndefined();
  expect(existsSync(join(folder, 'weather'))).toBe(false);
  expect(readDashboard(id).widgets).toEqual([widget]);
});

test('the list is kept when it cannot be read, and what is wrong in it is left out', async () => {
  await publish('1.0.0');
  writeFileSync(join(dir, 'index.json'), 'not JSON');
  await checkStore();
  expect(readStore().problem).toBe('The list of plugins could not be loaded');
  expect([...readStore().entries.keys()]).toEqual(['weather']);

  const good = readStore().entries.get('weather')!;
  const all = { good, '../bad': good, half: { version: '1.0.0' }, none: null };
  writeFileSync(join(dir, 'index.json'), JSON.stringify(all));
  await checkStore();
  expect(readStore().problem).toBeNull();
  expect([...readStore().entries.keys()]).toEqual(['good']);
});

test('an install that Cove did not finish is put right when it starts', () => {
  const other = join(dir, 'unfinished');
  for (const name of ['.old-a', '.new-a', 'b', '.old-b'])
    mkdirSync(join(other, name), { recursive: true });
  Plugin.load(other);
  expect(readdirSync(other).sort()).toEqual(['a', 'b']);
  Plugin.folder = folder;
});
