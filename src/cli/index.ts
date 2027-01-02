import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { start } from '#api/index.ts';
import { initializeDatabase } from '#core/db.ts';
import { COVE_DATA_DIR, COVE_PLUGINS_DIR } from '#core/env.ts';
import { Plugin } from '#core/plugin.ts';
import { Service } from '#core/service.ts';
import { Release } from '#core/store.ts';

const PORT = 3000;

const { positionals } = parseArgs({ allowPositionals: true });
const [command] = positionals;

switch (command) {
  case 'serve':
    await serve();
    break;
  default:
    console.error('Usage: cove serve');
    process.exit(1);
}

async function serve() {
  initializeDatabase(COVE_DATA_DIR);
  Service.load();
  Plugin.load(COVE_PLUGINS_DIR);
  Release.checkDaily();

  await start(PORT);
  console.log(`Cove is running at http://localhost:${PORT}`);

  await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM')]);
  await Plugin.stopAll();
  process.exit();
}
