import { describe, expect, it } from 'vite-plus/test';
import { initializeDatabase } from '../src/core/db.ts';

describe('initializeDatabase', () => {
  it('creates every fixed table', () => {
    const db = initializeDatabase(':memory:');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string;
    }[];
    expect(tables.map(table => table.name)).toEqual(
      expect.arrayContaining(['secrets', 'collections', 'collection_grants']),
    );
  });

  it('keeps foreign keys on', () => {
    const db = initializeDatabase(':memory:');
    expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
  });
});
