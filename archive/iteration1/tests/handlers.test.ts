import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { openDatabase } from '../src/core/db.ts';
import { createHandlers } from '../src/core/handlers.ts';
import { Plugin } from '../src/core/plugin.ts';
import { createSecretsTable } from '../src/core/secrets.ts';

const entry = fileURLToPath(new URL('./fixtures/secrets-plugin.js', import.meta.url));

describe('secret handlers over real plugin processes', () => {
  const db = openDatabase(':memory:');
  const key = randomBytes(32);
  let plugins: Plugin[] = [];

  async function startPlugin(pluginId: string) {
    const plugin = new Plugin(entry, createHandlers(db, key, pluginId));
    await plugin.start({ collections: [], settings: {} });
    plugins.push(plugin);
    return plugin;
  }

  beforeEach(() => {
    db.exec('DROP TABLE IF EXISTS secrets');
    createSecretsTable(db);
  });

  afterEach(async () => {
    await Promise.all(plugins.map(plugin => plugin.stop()));
    plugins = [];
  });

  it('round-trips a secret and returns null for a missing one', async () => {
    const plugin = await startPlugin('one');
    expect(plugin.status).toBe('running');
    expect(await plugin.request('call', { fn: 'get', args: { name: 'pw' } })).toBeNull();
    await plugin.request('call', { fn: 'set', args: { name: 'pw', value: 'hunter2' } });
    expect(await plugin.request('call', { fn: 'get', args: { name: 'pw' } })).toBe('hunter2');
  });

  it('keeps secrets separate per plugin', async () => {
    const one = await startPlugin('one');
    const two = await startPlugin('two');
    await one.request('call', { fn: 'set', args: { name: 'pw', value: 'from-one' } });
    expect(await two.request('call', { fn: 'get', args: { name: 'pw' } })).toBeNull();
  });

  it('deletes a secret', async () => {
    const plugin = await startPlugin('one');
    await plugin.request('call', { fn: 'set', args: { name: 'pw', value: 'x' } });
    await plugin.request('call', { fn: 'remove', args: { name: 'pw' } });
    expect(await plugin.request('call', { fn: 'get', args: { name: 'pw' } })).toBeNull();
  });

  it('stores ciphertext, not the plain value', async () => {
    const plugin = await startPlugin('one');
    await plugin.request('call', { fn: 'set', args: { name: 'pw', value: 'hunter2' } });
    const row = db.prepare('SELECT value FROM secrets').get() as { value: Uint8Array };
    expect(Buffer.from(row.value).includes('hunter2')).toBe(false);
  });
});
