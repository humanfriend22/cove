import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

function connect(folder: string) {
  const file = join(folder, 'secrets.db');
  const db = new DatabaseSync(file);

  chmodSync(file, 0o600);
  db.exec('PRAGMA synchronous = FULL');
  db.exec('PRAGMA secure_delete = ON');
  db.exec(`CREATE TABLE IF NOT EXISTS secrets (
    service TEXT NOT NULL,
    name TEXT NOT NULL,
    value TEXT NOT NULL,
    PRIMARY KEY (service, name)
  ) STRICT`);

  const get = db.prepare('SELECT value FROM secrets WHERE service = ? AND name = ?');
  const set = db.prepare('INSERT OR REPLACE INTO secrets VALUES (?, ?, ?)');
  const remove = db.prepare('DELETE FROM secrets WHERE service = ? AND name = ?');
  const removeAll = db.prepare('DELETE FROM secrets WHERE service = ?');

  return {
    get: (service: string, name: string) => get.get(service, name)?.value as string | undefined,
    set: (service: string, name: string, value: string) => void set.run(service, name, value),
    remove: (service: string, name: string) => void remove.run(service, name),
    removeService: (service: string) => void removeAll.run(service),
  };
}

export let secrets: ReturnType<typeof connect>;

export function openSecrets(folder: string) {
  secrets = connect(folder);
}
