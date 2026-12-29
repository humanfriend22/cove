// Run with: node tests/demo/run.ts, after mise run build:ui and mise run build:plugins. Stop it with Ctrl+C
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { item } from '../../plugins/demo/collections.ts';
import { start } from '#api/index.ts';
import { Collection } from '#core/collection.ts';
import { db, openDatabase } from '#core/db.ts';
import { COVE_BUILD_DIR } from '#core/env.ts';
import { Plugin } from '#core/plugin.ts';
import { pages, plugins, services, widgets } from '#core/schema.ts';
import { openSecrets, secrets } from '#core/secrets.ts';
import { Service } from '#core/service.ts';

// Not 3000, so cove serve can run beside it
const PORT = 3001;

const folder = mkdtempSync(join(tmpdir(), 'cove-demo-'));
process.on('exit', () => rmSync(folder, { recursive: true }));

openDatabase(folder);
openSecrets(folder);

// What the user will do in Settings
const items = Collection.create('Items', item);
db.insert(plugins).values({ id: 'demo', version: '0.0.1' }).run();
db.insert(services)
  .values([
    { id: 's_account', plugin: 'demo', type: 'account', label: 'My account', settings: {} },
    {
      id: 's_ticker',
      plugin: 'demo',
      type: 'ticker',
      label: 'My ticker',
      settings: { account: 's_account', items },
    },
  ])
  .run();
db.insert(pages)
  .values({
    id: 'p_demo',
    label: 'Demo',
    position: 0,
    layouts: { desktop: { w_recent: { x: 0, y: 0, w: 6, h: 10 } } },
  })
  .run();
db.insert(widgets)
  .values({
    id: 'w_recent',
    page: 'p_demo',
    plugin: 'demo',
    type: 'recent',
    settings: { ticker: 's_ticker' },
  })
  .run();
secrets.set('s_account', 'token', 'abc');

const collection = Collection.open(items.id)!;
collection.onRecordsChange('user', records => {
  for (const record of records) console.log('Record:', record[items.fieldMap.title!]);
});

Service.load();
Plugin.load(join(COVE_BUILD_DIR, 'plugins'));
await start(PORT);
console.log(`Open http://localhost:${PORT}/demo`);

await once(process, 'SIGINT');
await Plugin.stopAll();
console.log(`Stopped with ${collection.query().length} records saved`);
// Open streams would keep it running
process.exit();
