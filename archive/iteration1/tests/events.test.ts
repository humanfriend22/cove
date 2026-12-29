import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vite-plus/test';
import { createCollectionsTables, registerPluginCollections } from '../src/core/collections.ts';
import { openDatabase } from '../src/core/db.ts';
import { createCollectionEvents } from '../src/core/events.ts';
import { createHandlers } from '../src/core/handlers.ts';
import { Plugin } from '../src/core/plugin.ts';

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

describe('collection change events over real plugin processes', () => {
  const db = openDatabase(':memory:');
  const plugins = new Map<string, Plugin>();

  async function startPlugin(pluginId: string, file: string, options?: { maxPerWindow: number }) {
    const events = createCollectionEvents(db, plugins, options);
    const plugin = new Plugin(fixture(file), createHandlers(db, randomBytes(32), pluginId, events));
    await plugin.start({ collections: [], settings: {} });
    registerPluginCollections(db, pluginId, plugin.definition!.collections);
    plugins.set(pluginId, plugin);
    return plugin;
  }

  const call = (plugin: Plugin, fn: string, args: object = {}) => plugin.request('call', { fn, args: args as never });

  const grantPlaces = (pluginId: string) =>
    db
      .prepare(
        "INSERT INTO collection_grants (plugin_id, collection_key, collection_id, access, mapping) VALUES (?, 'places', 'weather__forecast', 'EXTERNAL_R', ?)",
      )
      .run(pluginId, JSON.stringify({ town: 'city' }));

  beforeEach(() => {
    db.exec('DROP TABLE IF EXISTS collection_grants; DROP TABLE IF EXISTS collections');
    db.exec('DROP TABLE IF EXISTS "c_weather__forecast"');
    createCollectionsTables(db);
  });

  afterEach(async () => {
    await Promise.all([...plugins.values()].map(plugin => plugin.stop()));
    plugins.clear();
    vi.restoreAllMocks();
  });

  it('tells a plugin that can use the collection, but not the plugin that wrote', async () => {
    const weather = await startPlugin('weather', 'collections-plugin.js');
    const viewer = await startPlugin('viewer', 'listener-plugin.js');
    grantPlaces('viewer');

    await call(weather, 'set', { id: 'r1', data: { city: 'Oslo' } });

    await vi.waitFor(async () => expect(await call(viewer, 'seen')).toEqual(['r1']));
    expect(await call(weather, 'seen')).toEqual([]);
  });

  it('does not tell a plugin that has no access to the collection', async () => {
    const weather = await startPlugin('weather', 'collections-plugin.js');
    const viewer = await startPlugin('viewer', 'listener-plugin.js');
    const stranger = await startPlugin('stranger', 'listener-plugin.js');
    grantPlaces('viewer');

    await call(weather, 'set', { id: 'r1', data: { city: 'Oslo' } });

    // Events reach plugins in order, so once the viewer has it the stranger would too
    await vi.waitFor(async () => expect(await call(viewer, 'seen')).toEqual(['r1']));
    expect(await call(stranger, 'seen')).toEqual([]);
  });

  it('sends nothing for a write that changes nothing, and reports removals', async () => {
    const weather = await startPlugin('weather', 'collections-plugin.js');
    const viewer = await startPlugin('viewer', 'listener-plugin.js');
    grantPlaces('viewer');

    await call(weather, 'set', { id: 'a', data: { city: 'Oslo' } });
    await call(weather, 'set', { id: 'a', data: { city: 'Oslo' } });
    await call(weather, 'remove', { id: 'nope' });
    await call(weather, 'remove', { id: 'a' });
    await call(weather, 'set', { id: 'b', data: { city: 'Rome' } });

    await vi.waitFor(async () => expect(await call(viewer, 'seen')).toEqual(['a', 'a', 'b']));
  });

  it('stops delivering to a plugin that is flooded, which breaks loops', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const weather = await startPlugin('weather', 'collections-plugin.js', { maxPerWindow: 2 });
    const viewer = await startPlugin('viewer', 'listener-plugin.js');
    grantPlaces('viewer');

    for (const id of ['a', 'b', 'c', 'd']) await call(weather, 'set', { id, data: { city: id } });

    await vi.waitFor(async () => expect(await call(viewer, 'seen')).toEqual(['a', 'b']));
    expect(error).toHaveBeenCalledTimes(1);
  });
});
