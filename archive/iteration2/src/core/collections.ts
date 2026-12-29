import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import * as v from 'valibot';
import { CoveError } from '../sdk/errors.ts';
import type { PluginToCore } from '../sdk/protocol.ts';
import { SHAPE_SCHEMA, type CollectionShape, type Field } from '../sdk/types.ts';
import { isISODate, quote, random, transaction, type Row } from './db.ts';
import { ARCHIVE_COLUMN, COLLECTION_ID, HIDDEN_COLUMN, NAME, parse, PLUGIN_ID } from './utils.ts';

export type CollectionScope = { plugin: string; instance?: string };

const MAX_COLLECTIONS_PER_PLUGIN = 100;
const MAX_QUERY_LIMIT = 1000;

const COLUMN_TYPES = {
  text: 'TEXT',
  number: 'REAL',
  date: 'TEXT',
  boolean: 'INTEGER',
  select: 'TEXT',
} as const satisfies Record<Field['type'], string>;

// shared by the live and archived registries
const COLLECTION_COLUMNS = `
  id       TEXT PRIMARY KEY,
  plugin   TEXT,
  instance TEXT,
  key      TEXT NOT NULL,
  label    TEXT NOT NULL,
  shape    TEXT NOT NULL`;

function ensureRegistries(db: DatabaseSync) {
  // plugin and instance are NULL for a collection the user created
  db.exec(`CREATE TABLE IF NOT EXISTS collections (${COLLECTION_COLUMNS}) STRICT`);

  // a plain UNIQUE would let two plugin-level rows share a key, since NULLs never compare equal
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS collections_scope
    ON collections (plugin, COALESCE(instance, ''), key)`);

  // deleted collections; their tables stay, and a scope and key may repeat here
  db.exec(`CREATE TABLE IF NOT EXISTS archived_collections (${COLLECTION_COLUMNS},
    archived_at TEXT NOT NULL
  ) STRICT`);

  // one row per archived column, which is named cove_archive_<id>
  db.exec(`CREATE TABLE IF NOT EXISTS archived_fields (
    id          TEXT PRIMARY KEY,
    collection  TEXT NOT NULL,
    name        TEXT NOT NULL,
    old_field   TEXT NOT NULL,
    new_field   TEXT,
    version     TEXT,
    archived_at TEXT NOT NULL
  ) STRICT`);
}

function findCollection(db: DatabaseSync, scope: CollectionScope, key: string) {
  ensureRegistries(db);
  const row = db
    .prepare("SELECT id, shape FROM collections WHERE plugin = ? AND COALESCE(instance, '') = ? AND key = ?")
    .get(scope.plugin, scope.instance ?? '', key) as { id: string; shape: string } | undefined;
  return row ? { id: row.id, shape: JSON.parse(row.shape) as CollectionShape } : null;
}

function migrateTable(db: DatabaseSync, table: string, stored: CollectionShape, next: CollectionShape) {
  const addColumn = (name: string, field: Field) =>
    db.exec(`ALTER TABLE ${quote(table)} ADD COLUMN ${quote(name)} ${COLUMN_TYPES[field.type]}`);

  for (const [name, before] of Object.entries(stored)) {
    // Does this key exist in the new shape?
    const after = Object.hasOwn(next, name) ? next[name]! : null;

    // Did this field stay a select & does the new shape not include one of the old options?
    const lostOption =
      before.type === 'select' &&
      after?.type === 'select' &&
      before.options.some(option => !after.options.includes(option));

    // if the type didn't change and we didn't lose an option, no need to migrate this column
    if (after && after.type === before.type && !lostOption) continue;

    // generate the random id; archived, the new column name, is now cove_archive_{id}
    const id = random(16);
    const archived = ARCHIVE_COLUMN.build(id);

    // rename the column to archived
    db.exec(`ALTER TABLE ${quote(table)} RENAME COLUMN ${quote(name)} TO ${quote(archived)}`);

    // log that we archived a field
    db.prepare(
      `INSERT INTO archived_fields (id, collection, name, old_field, new_field, archived_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(id, table, name, JSON.stringify(before), after && JSON.stringify(after), new Date().toISOString());

    // if this key wasn't deleted, add the column and cast the data to the new field type
    if (after) {
      addColumn(name, after);
      db.prepare(`UPDATE ${quote(table)} SET ${quote(name)} = cove_cast(${quote(archived)}, ?)`).run(
        JSON.stringify(after),
      );
    }
  }

  // for every key in the new shape, if it isn't in the old one, its a new field
  for (const [name, field] of Object.entries(next)) if (!Object.hasOwn(stored, name)) addColumn(name, field);
}

/**
 * Makes a collection exist and match the shape. Creates the table on first
 * open; later opens add, archive and convert columns.
 * @returns the opened collection; its `table` is the collection's id
 * @throws CoveError `rule_assertion_failed` for a bad plugin or key, `invalid_shape`,
 *   `cap_exceeded` if the plugin has too many collections
 */
export function openCollection(db: DatabaseSync, scope: CollectionScope, key: string, rawShape: unknown) {
  PLUGIN_ID.assert(scope.plugin);
  NAME.assert(key);
  const shape = parse(SHAPE_SCHEMA, rawShape, 'shape');
  ensureRegistries(db);

  const table = transaction(db, () => {
    const existing = findCollection(db, scope, key);

    if (!existing) {
      // a single plugin can only make so many collections
      const { count } = db.prepare('SELECT COUNT(*) AS count FROM collections WHERE plugin = ?').get(scope.plugin) as {
        count: number;
      };
      if (count >= MAX_COLLECTIONS_PER_PLUGIN)
        throw new CoveError('cap_exceeded', `${scope.plugin} has too many collections`);

      // the id is the table name
      const id = COLLECTION_ID.build();
      const columns = [
        'id TEXT PRIMARY KEY',
        ...Object.entries(shape).map(([name, field]) => quote(name) + ' ' + COLUMN_TYPES[field.type]),
      ];
      db.exec(`CREATE TABLE ${quote(id)} (${columns.join(', ')}) STRICT`);

      // register the collection; the label starts as the key
      // oxfmt-ignore
      db.prepare('INSERT INTO collections (id, plugin, instance, key, label, shape) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, scope.plugin, scope.instance ?? null, key, key, JSON.stringify(shape));

      return id;
    }

    migrateTable(db, existing.id, existing.shape, shape);

    // update the shape
    db.prepare('UPDATE collections SET shape = ? WHERE id = ?').run(JSON.stringify(shape), existing.id);
    return existing.id;
  });

  // scope.instance only names the collection; an internal one is addressed by `id`
  return new Collection(db, table, shape);
}

function hasColumn(db: DatabaseSync, table: string, column: string) {
  return db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name = ?').get(table, column) !== undefined;
}

/** Adds the instance's hidden column to a user collection; does nothing if it is there */
export function bindInstance(db: DatabaseSync, table: string, instance: string) {
  const column = HIDDEN_COLUMN.build(instance);
  if (!hasColumn(db, table, column)) db.exec(`ALTER TABLE ${quote(table)} ADD COLUMN ${quote(column)} TEXT`);
}

/** Drops the instance's hidden column; its rows stay */
export function unbindInstance(db: DatabaseSync, table: string, instance: string) {
  const column = HIDDEN_COLUMN.build(instance);
  if (hasColumn(db, table, column)) db.exec(`ALTER TABLE ${quote(table)} DROP COLUMN ${quote(column)}`);
}

const TO_SQL_VALUES = {
  text: v.string(),
  number: v.pipe(v.number(), v.finite()),
  date: v.pipe(v.string(), v.check(isISODate)),
  boolean: v.pipe(v.boolean(), v.transform(Number)),
};
function toSQLValue(name: string, field: Field, value: unknown) {
  const schema = field.type === 'select' ? v.picklist(field.options) : TO_SQL_VALUES[field.type];
  const result = v.safeParse(v.nullable(schema), value);
  if (!result.success) throw new CoveError('invalid_value', `bad value for field "${name}" (${field.type})`);
  return result.output;
}

/**
 * Reads and writes the records of one collection's table.
 * With an instance (a bound user collection), ids are the instance's own, records also carry
 * `coveId`, and rows it has no id for are not visible.
 */
export class Collection {
  readonly table: string;
  readonly shape: CollectionShape;
  readonly instance: string | undefined;

  readonly #db: DatabaseSync;
  /** The column records are addressed by */
  readonly #primary_key: string;

  constructor(db: DatabaseSync, table: string, shape: CollectionShape, instance?: string) {
    this.#db = db;
    this.table = table;
    this.shape = shape;
    this.instance = instance;
    this.#primary_key = instance === undefined ? 'id' : HIDDEN_COLUMN.build(instance);
  }

  /**
   * Upserts records by id in one transaction.
   * Listed fields replace, unlisted are kept; a new record's unlisted fields are null, and null unsets.
   * With an instance, ids are the instance's own and a new row gets a generated Cove id.
   * @returns ids that really changed; a record with identical values is not reported
   * @throws CoveError `invalid_value` or `unknown_field`; nothing is applied
   */
  write(rows: Row[]): string[] {
    return transaction(this.#db, () => {
      const changed: string[] = [];

      for (const row of rows) {
        const id = row.id;

        // validate id
        if (typeof id !== 'string' || id === '') throw new CoveError('invalid_value', 'record needs a string id');

        // get all fields (columns excluding id)
        const fields = Object.keys(row).filter(name => name !== 'id' && name !== 'coveId');

        // convert each field's value to SQL
        const values = fields.map(name => {
          const field = this.shape[name];
          if (!field) throw new CoveError('unknown_field', `no field "${name}"`);
          return toSQLValue(name, field, row[name]);
        });

        // a hidden column has no unique constraint for ON CONFLICT, so look the row up first
        const exists =
          this.#db.prepare(`SELECT 1 FROM ${quote(this.table)} WHERE ${quote(this.#primary_key)} = ?`).get(id) !==
          undefined;

        if (!exists) {
          // add the column; if its an Integration, use the uuid for primary key
          const columns =
            this.instance === undefined ? [this.#primary_key, ...fields] : ['id', this.#primary_key, ...fields];
          const ids = this.instance === undefined ? [id] : [randomUUID(), id];
          const placeholders = '?,'.repeat(columns.length - 1) + '?';
          this.#db
            .prepare(`INSERT INTO ${quote(this.table)} (${columns.map(quote).join(', ')}) VALUES (${placeholders})`)
            .run(...ids, ...values);
          changed.push(id);
        } else if (fields.length > 0) {
          // set all the fields
          const current = fields.map(quote).join(', ');
          const incoming = '?, '.repeat(fields.length - 1) + '?';
          const { changes } = this.#db
            .prepare(
              `UPDATE ${quote(this.table)} SET (${current}) = (${incoming})
               WHERE ${quote(this.#primary_key)} = ? AND (${current}) IS NOT (${incoming})`,
            )
            .run(...values, id, ...values);
          if (changes > 0) changed.push(id);
        }
      }

      return changed;
    });
  }

  /**
   * Deletes records by id in one transaction.
   * @returns ids that existed and were removed
   */
  delete(ids: string[]): string[] {
    return transaction(this.#db, () => {
      const changed: string[] = [];

      for (const id of ids) {
        const { changes } = this.#db
          .prepare(`DELETE FROM ${quote(this.table)} WHERE ${quote(this.#primary_key)} = ?`)
          .run(id);
        if (changes > 0) changed.push(id);
      }

      return changed;
    });
  }

  /** One record by id, or null. */
  get(id: string): Row | null {
    const row = this.#db.prepare(`SELECT * FROM ${quote(this.table)} WHERE ${quote(this.#primary_key)} = ?`).get(id);
    return row ? this.#toRecord(row) : null;
  }

  /**
   * Records ordered by id. `next` is set when more remain; pass it as `after`.
   * With an instance, only rows it has an id for are returned.
   */
  query({ limit, after }: Omit<PluginToCore['data.query'][0], 'collection'> = {}) {
    if (!limit) limit = MAX_QUERY_LIMIT;
    // NULL never compares greater, so rows without an id for this instance are skipped
    const rows = this.#db
      .prepare(
        `SELECT * FROM ${quote(this.table)} WHERE ${quote(this.#primary_key)} > ? ORDER BY ${quote(this.#primary_key)} LIMIT ?`,
      )
      .all(after ?? '', limit + 1);
    const records = rows.slice(0, limit).map(row => this.#toRecord(row));
    return rows.length > limit ? { records, next: records.at(-1)!.id as string } : { records };
  }

  /** With an instance, `id` is the instance's own id and `coveId` is the row's */
  #toRecord(row: Row) {
    const record: Row = this.instance === undefined ? { id: row.id } : { id: row[this.#primary_key], coveId: row.id };
    for (const [name, field] of Object.entries(this.shape)) {
      const value = row[name] ?? null;
      record[name] = field.type === 'boolean' && value !== null ? value === 1 : value;
    }
    return record;
  }
}
