import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { COVE_ROOT } from './env.ts';

const MIGRATIONS = join(COVE_ROOT, 'data/migrations');

const connect = (client: DatabaseSync) => drizzle({ client });

// Without $client, a transaction counts as a Database too
export type Database = Omit<ReturnType<typeof connect>, '$client'>;

function openMain(file: string): Database {
  const client = new DatabaseSync(file);
  client.exec('PRAGMA journal_mode = WAL');
  client.exec('PRAGMA synchronous = FULL');

  const opened = connect(client);
  migrate(opened, { migrationsFolder: MIGRATIONS });
  return opened;
}

function openSecrets(file: string) {
  const client = new DatabaseSync(file);

  chmodSync(file, 0o600);
  client.exec('PRAGMA synchronous = FULL');
  client.exec('PRAGMA secure_delete = ON');
  client.exec(`CREATE TABLE IF NOT EXISTS secrets (
    service TEXT NOT NULL,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (service, name)
  ) STRICT`);

  const get = client.prepare('SELECT value FROM secrets WHERE service = ? AND name = ?');
  const set = client.prepare('INSERT OR REPLACE INTO secrets VALUES (?, ?, ?)');
  const remove = client.prepare('DELETE FROM secrets WHERE service = ? AND name = ?');
  const removeAll = client.prepare('DELETE FROM secrets WHERE service = ?');

  return {
    get: (service: string, name: string) => get.get(service, name)?.value as string | undefined,
    set: (service: string, name: string, value: string) => void set.run(service, name, value),
    remove: (service: string, name: string) => void remove.run(service, name),
    removeService: (service: string) => void removeAll.run(service),
  };
}

export let db: Database;
// Tokens and passwords, in a file of their own, so that cove.db can be copied or shared without them
export let secrets: ReturnType<typeof openSecrets>;

export function openDatabases(folder: string) {
  mkdirSync(folder, { recursive: true });
  db = openMain(join(folder, 'cove.db'));
  secrets = openSecrets(join(folder, 'secrets.db'));
}
