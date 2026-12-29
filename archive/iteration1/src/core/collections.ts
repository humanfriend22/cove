import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type {
  Collection,
  CollectionAccess,
  CollectionShape,
  FieldType,
  JSON,
  PluginDefinition,
  Row,
} from '../sdk/types.ts';

const NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const DEFAULT_LIMIT = 1000;

// What a plugin must send for each field kind
const VALUE_TYPES: Record<FieldType['kind'], 'string' | 'number' | 'boolean'> = {
  text: 'string',
  number: 'number',
  date: 'string',
  checkbox: 'boolean',
  select: 'string',
  relation: 'string',
};

const COLUMN_TYPES: Record<FieldType['kind'], string> = {
  text: 'TEXT',
  number: 'REAL',
  date: 'TEXT',
  checkbox: 'INTEGER',
  select: 'TEXT',
  relation: 'TEXT',
};

/**
 * @brief Create the registry and grants tables; safe on every boot
 * @param db Open database
 */
export function createCollectionsTables(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS collections (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      owner TEXT,
      shape TEXT NOT NULL,
      UNIQUE (owner, name)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS collection_grants (
      plugin_id TEXT NOT NULL,
      collection_key TEXT NOT NULL,
      collection_id TEXT NOT NULL REFERENCES collections (id),
      access TEXT NOT NULL CHECK (access IN ('EXTERNAL_R', 'EXTERNAL_RW')),
      mapping TEXT NOT NULL,
      PRIMARY KEY (plugin_id, collection_key)
    ) STRICT`);
}

/**
 * @brief Build a plugin's own collection id: `<pluginId>__<key>`
 * @param pluginId Owning plugin
 * @param key Key declared in the plugin's `collections`
 * @return Collection id
 * @throws Invalid name, or `__` in either part
 */
export function buildInternalCollectionId(pluginId: string, key: string): string {
  for (const part of [pluginId, key]) {
    if (!NAME_PATTERN.test(part) || part.includes('__'))
      throw new Error(`invalid plugin id or collection key "${part}"`);
  }
  return `${pluginId}__${key}`;
}

/**
 * @brief Build a collection's table name: `c_<id>`
 * @param collectionId Collection id
 * @return Table name
 * @throws Invalid name
 */
export function buildTableName(collectionId: string): string {
  if (!NAME_PATTERN.test(collectionId)) throw new Error(`invalid collection id "${collectionId}"`);
  return `c_${collectionId}`;
}

/**
 * @brief Build one column definition, such as `"high" REAL`
 * @param field Field name
 * @param type Field type
 * @return Column SQL
 * @throws Name is `id` or invalid
 */
function buildColumnSQL(field: string, type: FieldType): string {
  if (field === 'id' || !NAME_PATTERN.test(field)) throw new Error(`invalid field name "${field}"`);
  return `"${field}" ${COLUMN_TYPES[type.kind]}`;
}

/**
 * @brief Insert a registry row, or update `name` and `shape`; never changes `owner`
 * @param db Open database
 * @param collection Collection to record
 */
export function registerCollection(db: DatabaseSync, collection: Collection): void {
  db.prepare(
    `INSERT INTO collections (id, name, owner, shape) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET name = excluded.name, shape = excluded.shape`,
  ).run(collection.id, collection.name, collection.owner, JSON.stringify(collection.shape));
}

/**
 * @brief Create a collection's table, or add its missing columns; never drops or retypes
 * @param db Open database
 * @param collection Collection to create
 * @throws Invalid id or field name
 */
export function createCollectionTable(db: DatabaseSync, collection: Collection): void {
  const table = buildTableName(collection.id);
  const columns = Object.entries(collection.shape).map(([field, type]) => buildColumnSQL(field, type));

  db.exec(`CREATE TABLE IF NOT EXISTS "${table}" (${['id TEXT PRIMARY KEY', ...columns].join(', ')}) STRICT`);

  const existing = new Set(
    (db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string }[]).map(column => column.name),
  );
  for (const [field, type] of Object.entries(collection.shape)) {
    if (existing.has(field)) continue;
    db.exec(`ALTER TABLE "${table}" ADD COLUMN ${buildColumnSQL(field, type)}`);
  }
}

export type ResolvedCollection = {
  id: string;
  table: string;
  shape: CollectionShape;
  access: CollectionAccess;
  // Plugin field name to column name. Identity for a plugin's own collection.
  mapping: Record<string, string>;
};

/**
 * @brief Look up what a plugin may do with a collection key; grant first, else its own
 * @param db Open database
 * @param pluginId Calling plugin; from core, never from the plugin
 * @param key Key declared in the plugin's `collections`
 * @return Table, shape, access and mapping
 * @throws No such collection, or mapping names a missing column
 */
export function resolveCollection(db: DatabaseSync, pluginId: string, key: string): ResolvedCollection {
  const grant = db
    .prepare('SELECT collection_id, access, mapping FROM collection_grants WHERE plugin_id = ? AND collection_key = ?')
    .get(pluginId, key) as { collection_id: string; access: CollectionAccess; mapping: string } | undefined;

  const collectionId = grant?.collection_id ?? buildInternalCollectionId(pluginId, key);
  const row = db.prepare('SELECT id, owner, shape FROM collections WHERE id = ?').get(collectionId) as
    | { id: string; owner: string | null; shape: string }
    | undefined;

  if (!row || (!grant && row.owner !== pluginId)) throw new Error(`plugin "${pluginId}" has no collection "${key}"`);

  const shape: CollectionShape = JSON.parse(row.shape);
  const mapping: Record<string, string> = grant
    ? JSON.parse(grant.mapping)
    : Object.fromEntries(Object.keys(shape).map(field => [field, field]));

  for (const [field, column] of Object.entries(mapping)) {
    if (!Object.hasOwn(shape, column)) throw new Error(`field "${field}" is not mapped to a column`);
  }

  return {
    id: row.id,
    table: buildTableName(row.id),
    shape,
    access: grant?.access ?? 'INTERNAL_RW',
    mapping,
  };
}

/**
 * @brief Convert a plugin value to a bindable SQLite value; booleans become 1 or 0
 * @param value Value from the plugin
 * @return Bindable value
 * @throws Array or object
 */
function buildSQLValue(value: JSON): string | number | null {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new Error('value must be text, number, checkbox or null');
}

/**
 * @brief Read rows through the plugin's mapping; ordered by `id`
 * @param db Open database
 * @param pluginId Calling plugin; from core, never from the plugin
 * @param key Key declared in the plugin's `collections`
 * @param where Equality filters, ANDed; `null` matches NULL
 * @param limit Max rows, at least 1; default 1000
 * @return Rows with the plugin's field names; checkboxes as booleans
 * @throws No such collection, unknown where field, non-scalar value, bad limit
 */
export function queryCollection(
  db: DatabaseSync,
  pluginId: string,
  key: string,
  where: Record<string, JSON> = {},
  limit: number = DEFAULT_LIMIT,
): Row[] {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer');

  const resolved = resolveCollection(db, pluginId, key);

  const conditions: string[] = [];
  const params: (string | number)[] = [];
  for (const [field, value] of Object.entries(where)) {
    if (field !== 'id' && !Object.hasOwn(resolved.mapping, field)) throw new Error(`unknown field "${field}"`);
    const column = field === 'id' ? 'id' : resolved.mapping[field]!;
    const sqlValue = buildSQLValue(value);
    if (sqlValue === null) {
      conditions.push(`"${column}" IS NULL`);
    } else {
      conditions.push(`"${column}" = ?`);
      params.push(sqlValue);
    }
  }

  const selected = ['id', ...Object.values(resolved.mapping)].map(column => `"${column}"`);
  const rows = db
    .prepare(
      `SELECT ${selected.join(', ')} FROM "${resolved.table}"
       ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
       ORDER BY id LIMIT ?`,
    )
    .all(...params, limit) as Record<string, string | number | null>[];

  return rows.map(row => {
    const result: Row = { id: row.id as string };
    for (const [field, column] of Object.entries(resolved.mapping)) {
      const value = row[column] ?? null;
      result[field] = resolved.shape[column]?.kind === 'checkbox' && value !== null ? value === 1 : value;
    }
    return result;
  });
}

/**
 * @brief Upsert and remove rows through the plugin's mapping, all or nothing
 * @param db Open database
 * @param pluginId Calling plugin; from core, never from the plugin
 * @param key Key declared in the plugin's `collections`
 * @param upsert Rows to insert or update; missing `id` gets a new one; unlisted fields are left as they are
 * @param remove Ids to delete; unknown ids are ignored
 * @return The collection id and the ids of rows that really changed; a write that sets the same values changes nothing
 * @throws No such collection, read-only, unknown field, wrong value type, non-string id
 */
export function writeCollection(
  db: DatabaseSync,
  pluginId: string,
  key: string,
  upsert: Row[] = [],
  remove: string[] = [],
): { collectionId: string; changedIds: string[] } {
  const resolved = resolveCollection(db, pluginId, key);
  if (resolved.access === 'EXTERNAL_R') throw new Error(`collection "${key}" is read-only`);

  const changedIds = new Set<string>();
  db.exec('BEGIN');
  try {
    for (const { id = randomUUID(), ...fields } of upsert) {
      if (typeof id !== 'string') throw new Error('id must be text');

      const columns = [`"id"`];
      const values: (string | number | null)[] = [id];
      for (const [field, value] of Object.entries(fields)) {
        if (!Object.hasOwn(resolved.mapping, field)) throw new Error(`unknown field "${field}"`);
        const column = resolved.mapping[field]!;
        const kind = resolved.shape[column]!.kind;
        if (value !== null && typeof value !== VALUE_TYPES[kind]) throw new Error(`field "${field}" must be ${kind}`);
        columns.push(`"${column}"`);
        values.push(buildSQLValue(value));
      }

      // The update only happens when a listed value differs, so an unchanged write reports no change
      const differs = columns
        .slice(1)
        .map(column => `${column} IS NOT excluded.${column}`)
        .join(' OR ');
      const { changes } = db
        .prepare(
          `INSERT INTO "${resolved.table}" (${columns.join(', ')})
         VALUES (${columns.map(() => '?').join(', ')})
         ON CONFLICT (id) DO UPDATE SET ${columns.map(column => `${column} = excluded.${column}`).join(', ')}
         WHERE ${differs || '0'}`,
        )
        .run(...values);
      if (Number(changes) > 0) changedIds.add(id);
    }

    const removeRow = db.prepare(`DELETE FROM "${resolved.table}" WHERE id = ?`);
    for (const id of remove) if (Number(removeRow.run(id).changes) > 0) changedIds.add(id);

    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
  return { collectionId: resolved.id, changedIds: [...changedIds] };
}

/**
 * @brief Register and create the tables for the collections a plugin declared
 * @param db Open database
 * @param pluginId Plugin that declared them; from core, never from the plugin
 * @param declared The `collections` of the plugin's definition; `EXTERNAL_*` ones are skipped, they need a grant
 * @throws Invalid plugin id, key or field name
 */
export function registerPluginCollections(
  db: DatabaseSync,
  pluginId: string,
  declared: PluginDefinition['collections'],
): void {
  for (const [key, { shape, access }] of Object.entries(declared)) {
    if (access !== 'INTERNAL_RW') continue;
    const collection = {
      id: buildInternalCollectionId(pluginId, key),
      name: key,
      owner: pluginId,
      shape,
    };
    registerCollection(db, collection);
    createCollectionTable(db, collection);
  }
}
