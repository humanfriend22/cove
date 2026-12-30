// Run with: mise run seed, while Cove is stopped
import { item } from '../../plugins/demo/collections.ts';
import { Collection } from '#core/collection.ts';
import { db, openDatabase } from '#core/db.ts';
import { COVE_DATA_DIR } from '#core/env.ts';
import { findPage, readPages } from '#core/pages.ts';
import { pages, plugins, services, widgets } from '#core/schema.ts';
import { openSecrets, secrets } from '#core/secrets.ts';

openDatabase(COVE_DATA_DIR);
openSecrets(COVE_DATA_DIR);

const seeded =
  findPage('demo') ||
  db
    .select()
    .from(services)
    .all()
    .some(s => s.id === 's_account');
if (seeded) {
  console.log(`The demo is already in ${COVE_DATA_DIR}`);
  process.exit();
}

// What the user will do in Settings
const items = Collection.create('Items', item);
// Cove adds this row itself once it has loaded the plugin
db.insert(plugins).values({ id: 'demo', version: '0.0.1' }).onConflictDoNothing().run();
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
    position: Math.max(-1, ...readPages().map(page => page.position ?? -1)) + 1,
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

console.log(`Added the demo to ${COVE_DATA_DIR}`);
