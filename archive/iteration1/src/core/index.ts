import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { registerPluginCollections } from './collections.ts';
import { initializeDatabase } from './db.ts';
import { createCollectionEvents } from './events.ts';
import { createHandlers } from './handlers.ts';
import { printPluginOutput } from './output.ts';
import { Plugin } from './plugin.ts';
import { loadMasterKey } from './secrets.ts';

/**
 * @brief Open the database, start every plugin and run until SIGINT or SIGTERM
 * @throws Missing or invalid `COVE_MASTER_KEY`, or a plugin folder whose name is not a valid id
 */
export async function serve(): Promise<void> {
  const dataDir = resolve(process.env['COVE_DATA_DIR'] ?? 'data');
  const pluginsDir = join(dataDir, 'plugins');
  mkdirSync(pluginsDir, { recursive: true });

  const key = loadMasterKey();
  const db = initializeDatabase(join(dataDir, 'cove.db'));

  // One folder per plugin, named by its id, with the built entry at `server.js`
  const plugins = new Map<string, Plugin>();
  const collectionChanged = createCollectionEvents(db, plugins);
  for (const folder of readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    const entry = join(pluginsDir, folder.name, 'server.js');
    if (!existsSync(entry)) {
      console.warn(`plugin "${folder.name}": no server.js, skipped`);
      continue;
    }

    const plugin = new Plugin(entry, createHandlers(db, key, folder.name, collectionChanged));
    printPluginOutput(folder.name, plugin);
    plugins.set(folder.name, plugin);
    // Nothing grants collections or resolves settings yet, so the plugin gets neither
    await plugin.start({ collections: [], settings: {} });
    if (plugin.definition) registerPluginCollections(db, folder.name, plugin.definition.collections);
    console.log(`plugin "${folder.name}": ${plugin.status}`);
  }

  async function shutdown() {
    await Promise.all([...plugins.values()].map(plugin => plugin.stop()));
    db.close();
    process.exit(0);
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
