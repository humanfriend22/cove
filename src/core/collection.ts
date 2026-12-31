import { isDeepStrictEqual } from 'node:util';
import { and, asc, desc, eq, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import { getTableConfig, integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { SavedCollection, Shape } from '#sdk/builders/index.ts';
import type { CollectionRecord, FieldValues } from '#protocol/browser.ts';
import type { RecordData } from '#protocol/plugin.ts';
import { db, type Database } from './db.ts';
import { collections, type StoredField } from './schema.ts';
import { assertLabel, CoveError, createChangeEvent, createId } from './utils.ts';
import { normalizeValue, convertValue, type Value } from './values.ts';

function buildStoredField({ label, kind, choices }: FieldValues): StoredField {
  const id = createId('f');
  return { id, column: id, label, kind, choices };
}

const BATCH = 200;

const COLUMN_TYPES = {
  text: (name: string) => text(name),
  number: (name: string) => real(name),
  boolean: (name: string) => integer(name, { mode: 'boolean' }),
  date: (name: string) => text(name),
  datetime: (name: string) => text(name),
  select: (name: string) => text(name),
};

/**
 * Builds a Drizzle sqliteTable with one optional externalId column included
 * @param id table id in SQLite
 * @param fields which fields to include in this view
 * @param externalIdColumn which externalId column to include
 * @returns a drizzle table
 */
function describeTable(id: string, fields: StoredField[], externalIdColumn?: string) {
  return sqliteTable(id, {
    // Never given out twice, and a higher one was added later
    id: integer().primaryKey({ autoIncrement: true }),
    deletedBy: text(),
    ...(externalIdColumn && { externalId: text(externalIdColumn) }),
    // turns into Record<id, ReturnType<Columns[kind]>>
    ...Object.fromEntries(fields.map(field => [field.id, COLUMN_TYPES[field.kind](field.column)])),
  });
}

function createTable(tx: Database, table: ReturnType<typeof describeTable>) {
  const { name, columns } = getTableConfig(table);
  const lines = columns.map(column => {
    const key = column.primary ? ' PRIMARY KEY AUTOINCREMENT' : '';
    return sql`${sql.identifier(column.name)} ${sql.raw(column.getSQLType() + key)}`;
  });
  tx.run(sql`CREATE TABLE ${sql.identifier(name)} (${sql.join(lines, sql`, `)}) STRICT`);
}

const buildArrayIncludeCondition = (table: ReturnType<typeof describeTable>, ids: number[]) =>
  sql`${table.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;

// Values by field id. externalId is the service's own id for the record
type PartialRecord = { id?: number; externalId?: string } & Record<string, unknown>;

// excludes externalId from comparison
const looksSame = (before: object, after: object) =>
  isDeepStrictEqual({ ...before, externalId: null }, { ...after, externalId: null });

// Records as the listener's viewer sees them, deleted ones included. By is who changed them
type ChangeListener = (records: CollectionRecord[], by: string) => void;

// When any collection is added, changed or deleted, but not for its records.
// It affects services when a field that they use may have changed or gone
const [onDefinitionChange, announceDefinitionChange] = createChangeEvent<{ id: string; affectsServices: boolean }>();
export { onDefinitionChange };

// The collections that saved settings point at
const findReferencedCollections = (settings: Record<string, unknown>) =>
  (Object.values(settings) as (Partial<SavedCollection> | null)[]).filter(
    (value): value is SavedCollection => value?.id !== undefined && value.fieldMap !== undefined,
  );

/**
 * @param settings settings to look through for collection references
 * @param collection only find fields that are in this collection
 * @returns field ids in a given Collection referenced in a given Settings
 */
export function findReferencedFields(settings: Record<string, unknown>, collection: string) {
  const saved = findReferencedCollections(settings).filter(({ id }) => id === collection);
  if (saved.length) return [...new Set(saved.flatMap(({ fieldMap }) => Object.values(fieldMap)))];
}

function assertField({ label, kind, choices }: FieldValues) {
  assertLabel(label);
  if (!Object.hasOwn(COLUMN_TYPES, kind)) throw new CoveError(`There is no field type ${kind}`);
  if (kind === 'select' && !choices?.length) throw new CoveError('A select field needs at least one choice');
}

export class Collection {
  static readonly #opened = new Map<string, Collection>();

  readonly id: string;
  #fields: StoredField[];
  // The table as the user and each linked type of service see it, with only their own externalId
  readonly #tables = new Map<string, ReturnType<typeof describeTable>>();
  readonly #listeners = new Set<{ viewer: string; listener: ChangeListener }>();

  /// Collection CRUD

  static create(label: string, shape: Shape): SavedCollection {
    assertLabel(label);
    const id = createId('c');
    const entries = Object.entries(shape).map(
      ([name, field]) => [name, buildStoredField({ label: name, ...field })] as const,
    );
    const fields = entries.map(([, field]) => field);
    for (const field of fields) assertField(field);

    db.transaction(tx => {
      createTable(tx, describeTable(id, fields));
      tx.insert(collections).values({ id, label, fields }).run();
    });
    announceDefinitionChange({ id, affectsServices: false });

    return { id, fieldMap: Object.fromEntries(entries.map(([name, field]) => [name, field.id])) };
  }

  static open(id: string) {
    const opened = Collection.#opened.get(id);
    if (opened) return opened;
    const row = db.select().from(collections).where(eq(collections.id, id)).get();
    if (!row) return;
    const collection = new Collection(id, row.fields);
    Collection.#opened.set(id, collection);
    return collection;
  }

  static list() {
    return db
      .select()
      .from(collections)
      .orderBy(asc(sql`lower(${collections.label})`))
      .all();
  }

  static delete(id: string) {
    // Without this, any other table could be dropped
    if (!Collection.open(id)) throw new CoveError('This collection does not exist any more');
    db.transaction(tx => {
      tx.delete(collections).where(eq(collections.id, id)).run();
      tx.run(sql`DROP TABLE ${sql.identifier(id)}`);
    });
    Collection.#opened.delete(id);
    announceDefinitionChange({ id, affectsServices: true });
  }

  private constructor(id: string, fields: StoredField[]) {
    this.id = id;
    this.#fields = fields;
    this.#tables.set('user', describeTable(id, fields));
  }

  get fields(): readonly StoredField[] {
    return this.#fields;
  }

  // Adds the column for the ids that services of this type give to records
  linkServiceType(type: string) {
    const exists = db.get(sql`SELECT 1 FROM pragma_table_info(${this.id}) WHERE name = ${type}`);
    if (!exists) {
      const table = sql.identifier(this.id);
      const column = sql.identifier(type);
      const index = sql.identifier(`${this.id}_${type}`);
      db.transaction(tx => {
        tx.run(sql`ALTER TABLE ${table} ADD COLUMN ${column} text`);
        tx.run(sql`CREATE UNIQUE INDEX ${index} ON ${table} (${column})`);
      });
    }
    this.#tables.set(type, describeTable(this.id, this.#fields, type));
  }

  onRecordsChange(viewer: string, listener: ChangeListener) {
    const entry = { viewer, listener };
    this.#listeners.add(entry);
    return () => void this.#listeners.delete(entry);
  }

  /// Records CRUD

  get(id: number, by = 'user') {
    const table = this.#tableAs(by);
    return db
      .select()
      .from(table)
      .where(and(eq(table.id, id), isNull(table.deletedBy)))
      .get();
  }

  // Newest first. after is the id of the last record of the batch before
  query(
    by = 'user',
    { after, withDeleted = false }: { after?: number | undefined; withDeleted?: boolean | undefined } = {},
  ) {
    const table = this.#tableAs(by);
    const rows = db
      .select()
      .from(table)
      .where(
        and(withDeleted ? undefined : isNull(table.deletedBy), after === undefined ? undefined : lt(table.id, after)),
      )
      .orderBy(desc(table.id))
      // One more than is returned, which tells whether there are more
      .limit(BATCH + 1)
      .all();
    return { records: rows.slice(0, BATCH), hasMore: rows.length > BATCH };
  }

  save(records: PartialRecord[], by: string) {
    const table = this.#tableAs(by);
    const checked = records.map(record => this.#normalizeRecord(record, by));

    // Saving the same values again is not a change
    const changed: { id: number }[] = [];
    const saved = db.transaction(tx =>
      checked.map(({ id, ...values }) => {
        const { externalId } = values;
        if (id !== undefined || externalId !== undefined) {
          const match = id === undefined ? eq(table.externalId!, externalId) : eq(table.id, id);
          const before = tx.select().from(table).where(match).get();
          if (before) {
            const after = tx
              .update(table)
              .set({
                ...values,
                deletedBy: sql`nullif(${table.deletedBy}, ${by === 'user' ? null : by})`,
              })
              .where(match)
              .returning()
              .get()!;
            if (!looksSame(before, after)) changed.push(after);
            return after;
          }
          if (id !== undefined) throw new CoveError(`No record with id ${id}`);
        }

        const added = tx
          .insert(table)
          .values(values as typeof table.$inferInsert)
          .returning()
          .get();
        changed.push(added);
        return added;
      }),
    );
    this.#announceRecordChanges(changed, by);
    return saved;
  }

  delete(ids: number[], by: string) {
    const table = this.#tableAs(by);
    const deleted = db
      .update(table)
      .set({ deletedBy: by })
      .where(and(buildArrayIncludeCondition(table, ids), isNull(table.deletedBy)))
      .returning()
      .all();
    this.#announceRecordChanges(deleted, by);
    return deleted;
  }

  restore(ids: number[]) {
    const table = this.#tableAs('user');
    const restored = db
      .update(table)
      .set({ deletedBy: null })
      .where(and(buildArrayIncludeCondition(table, ids), isNotNull(table.deletedBy)))
      .returning()
      .all();
    this.#announceRecordChanges(restored, 'user');
    return restored;
  }

  rename(label: string) {
    assertLabel(label);
    db.update(collections).set({ label }).where(eq(collections.id, this.id)).run();
    announceDefinitionChange({ id: this.id, affectsServices: false });
  }

  /// Field CRUD

  addField(values: FieldValues) {
    assertField(values);
    const added = buildStoredField(values);
    const fields = [...this.#fields, added];
    db.transaction(tx => {
      this.#addColumn(tx, added);
      this.#saveFields(tx, fields);
    });
    this.#applyDefinition(fields, false);
    return added;
  }

  // Returns how many values did not fit and are now empty. They are still in the old column.
  // The timezone decides which day a moment falls on
  updateField(fieldId: string, values: FieldValues, timezone: string) {
    assertField(values);
    const { label, kind, choices } = values;
    const { oldColumns = [], ...before } = this.#fieldFor(fieldId);
    const fits = kind === before.kind && (before.choices ?? []).every(choice => choices?.includes(choice));
    const old = { column: before.column, kind: before.kind, choices: before.choices };
    const changed: StoredField = {
      id: fieldId,
      column: fits ? before.column : `${fieldId}_${oldColumns.length + 2}`,
      label,
      kind,
      choices,
      oldColumns: fits ? oldColumns : [...oldColumns, old],
    };
    const fields = this.#fields.map(field => (field.id === fieldId ? changed : field));

    const lost = db.transaction(tx => {
      const lost = fits ? 0 : this.#convertValues(tx, changed, timezone);
      this.#saveFields(tx, fields);
      return lost;
    });
    this.#applyDefinition(fields, true);
    return lost;
  }

  // The column and its values stay in the database
  removeField(fieldId: string) {
    this.#fieldFor(fieldId);
    const fields = this.#fields.filter(({ id }) => id !== fieldId);
    this.#saveFields(db, fields);
    this.#applyDefinition(fields, true);
  }

  // Fills the field's new column from its current one. Returns how many values did not fit
  #convertValues(tx: Database, changed: StoredField, timezone: string) {
    this.#addColumn(tx, changed);
    const from = this.#tableAs('user');
    const to = describeTable(this.id, [changed]);

    let lost = 0;
    const records: Record<string, unknown>[] = tx.select().from(from).all();
    for (const { id, [changed.id]: value } of records) {
      if (value === null) continue;
      const converted = convertValue(changed, value as Value, timezone);
      if (converted === null) lost++;
      else
        tx.update(to)
          .set({ [changed.id]: converted })
          .where(eq(to.id, id as number))
          .run();
    }
    return lost;
  }

  #announceRecordChanges(records: { id: number }[], by: string) {
    if (!records.length) return;
    const ids = records.map(({ id }) => id);
    for (const { viewer, listener } of this.#listeners) {
      const table = this.#tableAs(viewer);
      const changed = db.select().from(table).where(buildArrayIncludeCondition(table, ids)).all();
      listener(changed, by);
    }
  }

  #tableAs(by: string) {
    const table = this.#tables.get(by);
    if (!table) throw new Error(`${by} is not linked to collection ${this.id}`);
    return table;
  }

  #fieldFor(id: string) {
    const field = this.#fields.find(field => field.id === id);
    if (!field) throw new CoveError('This field does not exist any more');
    return field;
  }

  // converts values to SQL type; validates changes as well
  #normalizeRecord(record: PartialRecord, by: string): PartialRecord {
    const { id, externalId } = record;
    if (id !== undefined && !Number.isInteger(id)) throw new Error('id must be a whole number');
    if (externalId !== undefined) {
      if (by === 'user') throw new Error('user cannot set externalId');
      if (typeof externalId !== 'string') throw new Error('externalId must be text');
    }
    const checked = Object.entries(record).map(([key, value]) =>
      key === 'id' || key === 'externalId' ? [key, value] : [key, normalizeValue(this.#fieldFor(key), value)],
    );
    return Object.fromEntries(checked);
  }

  #addColumn(tx: Database, field: StoredField) {
    const { columns } = getTableConfig(describeTable(this.id, [field]));
    const type = columns.find(column => column.name === field.column)!.getSQLType();
    tx.run(sql`ALTER TABLE ${sql.identifier(this.id)} ADD COLUMN ${sql.identifier(field.column)} ${sql.raw(type)}`);
  }

  #saveFields(tx: Database, fields: StoredField[]) {
    tx.update(collections).set({ fields }).where(eq(collections.id, this.id)).run();
  }

  #applyDefinition(fields: StoredField[], affectsServices: boolean) {
    this.#fields = fields;
    for (const by of this.#tables.keys()) {
      this.#tables.set(by, describeTable(this.id, fields, by === 'user' ? undefined : by));
    }
    announceDefinitionChange({ id: this.id, affectsServices });
  }
}

// A collection as the services of one type see it, with their own field names and record ids
export class LinkedCollection {
  readonly #collection: Collection;
  readonly #serviceType: string;
  // The service's field names, with the id of the field chosen for each.
  // One that was not chosen is null: it reads empty and is not saved
  readonly #fieldMap: Record<string, string | null>;

  constructor(collection: Collection, serviceType: string, fieldMap: Record<string, string | null>) {
    collection.linkServiceType(serviceType);
    this.#collection = collection;
    this.#serviceType = serviceType;
    this.#fieldMap = fieldMap;
  }

  get(id: number) {
    const record = this.#collection.get(id, this.#serviceType);
    return record && this.#toNames(record);
  }

  query(after?: number) {
    const { records } = this.#collection.query(this.#serviceType, { after });
    return records.map(record => this.#toNames(record));
  }

  save(records: RecordData[]) {
    const changes = records.map(record => this.#toFieldIds(record));
    return this.#collection.save(changes, this.#serviceType).map(record => this.#toNames(record));
  }

  delete(ids: number[]) {
    this.#collection.delete(ids, this.#serviceType);
  }

  // Not called for what services of this type changed themselves
  onChange(listener: (records: RecordData[]) => void) {
    return this.#collection.onRecordsChange(this.#serviceType, (records, by) => {
      if (by === this.#serviceType) return;
      listener(records.map(record => ({ ...this.#toNames(record), deleted: record.deletedBy !== null })));
    });
  }

  #toFieldIds({ id, externalId, ...values }: RecordData) {
    const record: Record<string, unknown> = {};
    for (const [name, value] of Object.entries(values)) {
      if (!Object.hasOwn(this.#fieldMap, name)) throw new Error(`There is no field ${name}`);
      const field = this.#fieldMap[name];
      if (field) record[field] = value;
    }
    if (id !== undefined) record.id = id;
    if (externalId !== undefined) record.externalId = externalId;
    return record as PartialRecord;
  }

  #toNames(record: RecordData): RecordData {
    const values = Object.entries(this.#fieldMap).map(([name, field]) => [name, field && record[field]]);
    return { id: record.id, externalId: record.externalId, ...Object.fromEntries(values) };
  }
}
