import { DatabaseSync } from 'node:sqlite';
import { createCollectionsTables } from './collections.ts';
import { createSecretsTable } from './secrets.ts';

/**
 * @brief Open the database and set the connection pragmas; creates no tables
 * @param path File path, or `:memory:`
 * @return The open connection
 */
export function openDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
  `);
  return db;
}

/**
 * @brief Open the database and create every fixed table; safe on every boot
 * @param path File path, or `:memory:`
 * @return The open connection
 */
export function initializeDatabase(path: string): DatabaseSync {
  const db = openDatabase(path);
  createSecretsTable(db);
  createCollectionsTables(db);
  return db;
}
