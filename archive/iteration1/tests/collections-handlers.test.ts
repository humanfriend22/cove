import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { createCollectionsTables, registerPluginCollections } from '../src/core/collections.ts';
import { openDatabase } from '../src/core/db.ts';
import { createHandlers } from '../src/core/handlers.ts';
import { Plugin } from '../src/core/plugin.ts';

const entry = fileURLToPath(new URL('./fixtures/collections-plugin.js', import.meta.url));

describe('collection objects over real plugin processes', () => {
  const db = openDatabase(':memory:');
  let plugins: Plugin[] = [];

  // Starts a plugin and, like core's boot, creates the collections it declared
  async function startPlugin(pluginId: string, { register = true } = {}) {
    const plugin = new Plugin(entry, createHandlers(db, randomBytes(32), pluginId));
    await plugin.start({ collections: [], settings: {} });
    plugins.push(plugin);
    if (register) registerPluginCollections(db, pluginId, plugin.definition!.collections);
    return plugin;
  }

  const call = (plugin: Plugin, fn: string, args: object = {}) => plugin.request('call', { fn, args: args as never });

  beforeEach(() => {
    db.exec('DROP TABLE IF EXISTS collection_grants; DROP TABLE IF EXISTS collections');
    db.exec('DROP TABLE IF EXISTS "c_weather__forecast"');
    createCollectionsTables(db);
  });

  afterEach(async () => {
    await Promise.all(plugins.map(plugin => plugin.stop()));
    plugins = [];
  });

  it('reports the declared collections in the plugin definition', async () => {
    const plugin = await startPlugin('weather');
    expect(plugin.definition?.collections).toEqual({
      forecast: {
        shape: { city: { kind: 'text' }, rain: { kind: 'checkbox' } },
        access: 'INTERNAL_RW',
      },
      places: { shape: { town: { kind: 'text' } }, access: 'EXTERNAL_R' },
    });
  });

  it('adds a row, reads it back with a real boolean, and filters', async () => {
    const plugin = await startPlugin('weather');
    const id = (await call(plugin, 'add', { data: { city: 'Oslo', rain: true } })) as string;
    await call(plugin, 'add', { data: { city: 'Rome', rain: false } });

    expect(await call(plugin, 'get', { id })).toEqual({ id, city: 'Oslo', rain: true });
    expect(await call(plugin, 'get', { id: 'nope' })).toBeNull();
    expect(await call(plugin, 'query', { where: { rain: false } })).toEqual([
      expect.objectContaining({ city: 'Rome', rain: false }),
    ]);
    expect(await call(plugin, 'query', { limit: 1 })).toHaveLength(1);
  });

  it('sets only the listed fields and removes rows', async () => {
    const plugin = await startPlugin('weather');
    await call(plugin, 'set', { id: 'r1', data: { city: 'Oslo', rain: true } });
    await call(plugin, 'set', { id: 'r1', data: { rain: false } });
    expect(await call(plugin, 'get', { id: 'r1' })).toEqual({
      id: 'r1',
      city: 'Oslo',
      rain: false,
    });

    await call(plugin, 'remove', { id: 'r1' });
    expect(await call(plugin, 'get', { id: 'r1' })).toBeNull();
  });

  it('fails when core has no such collection for the plugin', async () => {
    const plugin = await startPlugin('other', { register: false });
    await expect(call(plugin, 'query')).rejects.toThrow('plugin "other" has no collection');
  });

  it('reads a read-only grant through its mapping and rejects writes', async () => {
    const weather = await startPlugin('weather');
    await call(weather, 'set', { id: 'r1', data: { city: 'Oslo', rain: true } });

    const viewer = await startPlugin('viewer', { register: false });
    db.prepare(
      'INSERT INTO collection_grants (plugin_id, collection_key, collection_id, access, mapping) VALUES (?, ?, ?, ?, ?)',
    ).run('viewer', 'places', 'weather__forecast', 'EXTERNAL_R', JSON.stringify({ town: 'city' }));

    expect(await call(viewer, 'queryPlaces')).toEqual([{ id: 'r1', town: 'Oslo' }]);
    await expect(call(viewer, 'setPlaces', { id: 'r1', data: { town: 'X' } })).rejects.toThrow('read-only');
    expect(await call(weather, 'get', { id: 'r1' })).toEqual({
      id: 'r1',
      city: 'Oslo',
      rain: true,
    });
  });
});
