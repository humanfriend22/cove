import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { start } from '#api/index.ts';
import { openDatabase } from '#core/db.ts';
import { openDocuments } from '#core/documents.ts';
import { COVE_DATA_DIR, COVE_PLUGINS_DIR } from '#core/env.ts';
import { Plugin } from '#core/plugin.ts';
import { openSecrets } from '#core/secrets.ts';
import { Service } from '#core/service.ts';
import { checkStoreDaily } from '#core/store.ts';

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
  openDatabase(COVE_DATA_DIR);
  openSecrets(COVE_DATA_DIR);
  openDocuments(COVE_DATA_DIR);
  Service.load();
  Plugin.load(COVE_PLUGINS_DIR);
  checkStoreDaily();

  await start(PORT);
  console.log(`Cove is running at http://localhost:${PORT}`);

  await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM')]);
  await Plugin.stopAll();
  process.exit();
}
