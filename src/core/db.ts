import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { COVE_ROOT } from './env.ts';

const MIGRATIONS = join(COVE_ROOT, 'data/migrations');

const connect = (client: DatabaseSync) => drizzle({ client });

// Without $client, a transaction counts as a Database too
export type Database = Omit<ReturnType<typeof connect>, '$client'>;

export let db: Database;
export function openDatabase(folder: string) {
  mkdirSync(folder, { recursive: true });

  const client = new DatabaseSync(join(folder, 'cove.db'));
  client.exec('PRAGMA journal_mode = WAL');
  client.exec('PRAGMA synchronous = FULL');

  const opened = connect(client);
  migrate(opened, { migrationsFolder: MIGRATIONS });
  db = opened;
}
