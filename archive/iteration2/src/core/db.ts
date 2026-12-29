import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { Field } from '../sdk/types.ts';

export type Row = Record<string, unknown>;

/**
 * Checks if value satisfies Temporal.PlainDate or .Instant
 * @param value a string like ISO Date: "2026-12-21" or ISO timestamp: "2026-12-21T10:00:00Z"
 * @throws if not of the types above
 * @returns the bool
 */
export function isISODate(value: any): boolean {
  try {
    Temporal.PlainDate.from(value);
    return true;
  } catch {}
  try {
    Temporal.Instant.from(value);
    return true;
  } catch {}
  return false;
}

const BOOLEANS: Record<string, number> = {
  '0': 0,
  '1': 1,
  false: 0,
  true: 1,
};

/**
 * Converts a stored SQLite value to a new field type.
 * @returns the converted SQL value, or `null` when it does not convert
 */
function cast(value: string | number | null, field: Field): string | number | null {
  if (value === null) return null;

  switch (field.type) {
    case 'text':
      return String(value);
    case 'number': {
      if (typeof value === 'string' && value.trim() === '') return null;
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    case 'boolean':
      if (typeof value === 'number') return value ? 1 : 0;
      return Object.hasOwn(BOOLEANS, value) ? BOOLEANS[value]! : null;
    case 'date':
      return isISODate(value) ? value : null;
    case 'select':
      return field.options.includes(String(value)) ? String(value) : null;
  }
}

export function initializeDatabase(path = './cove.db') {
  const db = new DatabaseSync(path);
  db.function('cove_cast', { deterministic: true }, (value, field) =>
    // stored values in STRICT tables are only text, integer, real or null
    cast(value as string | number | null, JSON.parse(String(field)) as Field),
  );
  return db;
}

export const quote = (name: string) => `"${name}"`;
export const random = (length: number) => randomUUID().replaceAll('-', '').slice(0, length);

export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
