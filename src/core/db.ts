import { accessSync, chmodSync, constants, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { migrate } from 'drizzle-orm/node-sqlite/migrator';
import { COVE_ROOT } from './env.ts';

const MIGRATIONS = join(COVE_ROOT, 'data/migrations');

// Without $client, a transaction counts as a Database too
export type Database = Omit<ReturnType<typeof drizzle>, '$client'>;

function openMain(file: string): Database {
  const client = new DatabaseSync(file);
  client.exec('PRAGMA journal_mode = WAL');
  client.exec('PRAGMA synchronous = FULL');

  const opened = drizzle({ client });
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
  const list = client.prepare('SELECT name FROM secrets WHERE service = ? ORDER BY name');
  const set = client.prepare('INSERT OR REPLACE INTO secrets VALUES (?, ?, ?)');
  const remove = client.prepare('DELETE FROM secrets WHERE service = ? AND name = ?');
  const removeAll = client.prepare('DELETE FROM secrets WHERE service = ?');

  return {
    get: (service: string, name: string) => get.get(service, name)?.value as string | undefined,
    listNames: (service: string) => list.all(service).map(({ name }) => name as string),
    set: (service: string, name: string, value: string) => void set.run(service, name, value),
    remove: (service: string, name: string) => void remove.run(service, name),
    removeService: (service: string) => void removeAll.run(service),
  };
}

export let db: Database;
// Tokens and passwords, in a file of their own, so that cove.db can be copied or shared without them
export let secrets: ReturnType<typeof openSecrets>;

export function initializeDatabase(folder: string) {
  try {
    mkdirSync(folder, { recursive: true });
    accessSync(folder, constants.R_OK | constants.W_OK | constants.X_OK);
  } catch (error) {
    console.error(`Cove cannot write to ${folder}. It must be writable by user ${process.getuid?.()}.`, error);
    process.exit(1);
  }
  db = openMain(join(folder, 'cove.db'));
  secrets = openSecrets(join(folder, 'secrets.db'));
}
