import { beforeEach, describe, expect, it } from 'vite-plus/test';
import {
  createCollectionsTables,
  createCollectionTable,
  buildInternalCollectionId,
  queryCollection,
  registerCollection,
  registerPluginCollections,
  resolveCollection,
  writeCollection,
  buildTableName,
} from '../src/core/collections.ts';
import { openDatabase } from '../src/core/db.ts';
import type { Collection } from '../src/sdk/types.ts';

const forecast: Collection = {
  id: 'weather__forecast',
  name: 'Forecast',
  owner: 'weather',
  shape: { city: { kind: 'text' }, high: { kind: 'number' }, rain: { kind: 'checkbox' } },
};

function columns(db: ReturnType<typeof openDatabase>, table: string) {
  return (db.prepare(`PRAGMA table_info("${table}")`).all() as { name: string; type: string }[]).map(
    column => `${column.name}:${column.type}`,
  );
}

describe('collections', () => {
  const db = openDatabase(':memory:');

  function grant(pluginId: string, key: string, collectionId: string, access: string, mapping: string) {
    db.prepare(
      'INSERT INTO collection_grants (plugin_id, collection_key, collection_id, access, mapping) VALUES (?, ?, ?, ?, ?)',
    ).run(pluginId, key, collectionId, access, mapping);
  }

  beforeEach(() => {
    db.exec('DROP TABLE IF EXISTS collection_grants; DROP TABLE IF EXISTS collections');
    db.exec('DROP TABLE IF EXISTS "c_weather__forecast"');
    createCollectionsTables(db);
  });

  it('creates a typed table from the shape', () => {
    createCollectionTable(db, forecast);
    expect(columns(db, 'c_weather__forecast')).toEqual(['id:TEXT', 'city:TEXT', 'high:REAL', 'rain:INTEGER']);
  });

  it('adds missing columns without touching existing rows', () => {
    createCollectionTable(db, forecast);
    db.exec(`INSERT INTO c_weather__forecast (id, city) VALUES ('1', 'Oslo')`);
    createCollectionTable(db, {
      ...forecast,
      shape: { ...forecast.shape, day: { kind: 'date' } },
    });
    expect(columns(db, 'c_weather__forecast')).toContain('day:TEXT');
    expect(db.prepare('SELECT city FROM c_weather__forecast').get()).toEqual({ city: 'Oslo' });
  });

  it('rejects bad field names and the reserved id field', () => {
    const bad = (shape: Collection['shape']) => () => createCollectionTable(db, { ...forecast, shape });
    expect(bad({ 'x"; DROP TABLE collections; --': { kind: 'text' } })).toThrow('invalid field');
    expect(bad({ id: { kind: 'text' } })).toThrow('invalid field');
  });

  it('registers a collection and updates it on re-register', () => {
    registerCollection(db, forecast);
    registerCollection(db, { ...forecast, name: 'Forecasts', shape: { city: { kind: 'text' } } });
    const row = db.prepare('SELECT * FROM collections').get() as Record<string, string>;
    expect(row.owner).toBe('weather');
    expect(row.name).toBe('Forecasts');
    expect(JSON.parse(row.shape as string)).toEqual({ city: { kind: 'text' } });
  });

  it('builds internal ids that map straight to table names', () => {
    expect(buildInternalCollectionId('weather', 'forecast')).toBe('weather__forecast');
    expect(buildTableName('weather__forecast')).toBe('c_weather__forecast');
  });

  it('rejects plugin ids and keys that could make ids ambiguous', () => {
    expect(() => buildInternalCollectionId('my__plugin', 'forecast')).toThrow('invalid');
    expect(() => buildInternalCollectionId('weather', 'a__b')).toThrow('invalid');
    expect(() => buildInternalCollectionId('Weather', 'forecast')).toThrow('invalid');
  });

  it('rejects collection ids that are not valid table names', () => {
    expect(() => buildTableName('weather.forecast')).toThrow('invalid collection id');
  });

  describe('resolveCollection', () => {
    it("resolves a plugin's own collection as read-write with an identity mapping", () => {
      registerCollection(db, forecast);
      expect(resolveCollection(db, 'weather', 'forecast')).toEqual({
        id: 'weather__forecast',
        table: 'c_weather__forecast',
        shape: forecast.shape,
        access: 'INTERNAL_RW',
        mapping: { city: 'city', high: 'high', rain: 'rain' },
      });
    });

    it('resolves a granted collection with its access and mapping', () => {
      const tasks: Collection = {
        id: 'a1b2',
        name: 'Tasks',
        owner: null,
        shape: { name: { kind: 'text' }, deadline: { kind: 'date' } },
      };
      registerCollection(db, tasks);
      grant('todo', 'tasks', 'a1b2', 'EXTERNAL_R', JSON.stringify({ title: 'name', due: 'deadline' }));
      expect(resolveCollection(db, 'todo', 'tasks')).toEqual({
        id: 'a1b2',
        table: 'c_a1b2',
        shape: tasks.shape,
        access: 'EXTERNAL_R',
        mapping: { title: 'name', due: 'deadline' },
      });
    });

    it('rejects a grant whose mapping points at a column that does not exist', () => {
      registerCollection(db, forecast);
      grant('todo', 'places', 'weather__forecast', 'EXTERNAL_R', JSON.stringify({ town: 'gone' }));
      expect(() => resolveCollection(db, 'todo', 'places')).toThrow('not mapped to a column');
    });

    it('treats inherited object keys as missing, not as columns', () => {
      registerCollection(db, forecast);
      grant('todo', 'places', 'weather__forecast', 'EXTERNAL_R', JSON.stringify({ town: 'toString' }));
      expect(() => resolveCollection(db, 'todo', 'places')).toThrow('not mapped to a column');
    });

    it('rejects a key the plugin has no collection or grant for', () => {
      registerCollection(db, forecast);
      expect(() => resolveCollection(db, 'weather', 'missing')).toThrow('has no collection');
    });

    it("does not let one plugin reach another plugin's internal collection", () => {
      registerCollection(db, forecast);
      expect(() => resolveCollection(db, 'other', 'forecast')).toThrow('has no collection');
    });
  });

  describe('queryCollection', () => {
    beforeEach(() => {
      registerCollection(db, forecast);
      createCollectionTable(db, forecast);
      db.exec(`
        INSERT INTO c_weather__forecast (id, city, high, rain) VALUES
          ('1', 'Oslo', 12.5, 1),
          ('2', 'Rome', 24, 0),
          ('3', 'Lima', NULL, NULL)`);
    });

    it('returns all rows with checkbox values as booleans', () => {
      expect(queryCollection(db, 'weather', 'forecast', {}, 100)).toEqual([
        { id: '1', city: 'Oslo', high: 12.5, rain: true },
        { id: '2', city: 'Rome', high: 24, rain: false },
        { id: '3', city: 'Lima', high: null, rain: null },
      ]);
    });

    it('filters with where, including checkbox and null values', () => {
      expect(queryCollection(db, 'weather', 'forecast', { city: 'Rome' }, 100)).toHaveLength(1);
      expect(queryCollection(db, 'weather', 'forecast', { rain: true }, 100)).toEqual([
        { id: '1', city: 'Oslo', high: 12.5, rain: true },
      ]);
      expect(queryCollection(db, 'weather', 'forecast', { high: null }, 100)).toHaveLength(1);
      expect(queryCollection(db, 'weather', 'forecast', { id: '2' }, 100)).toHaveLength(1);
    });

    it('applies limit', () => {
      expect(queryCollection(db, 'weather', 'forecast', {}, 2).map(row => row.id)).toEqual(['1', '2']);
      expect(() => queryCollection(db, 'weather', 'forecast', {}, 0)).toThrow('limit');
    });

    it('defaults to 1000 rows when no limit is given', () => {
      const insert = db.prepare('INSERT INTO c_weather__forecast (id, city) VALUES (?, ?)');
      for (let i = 0; i < 1100; i++) insert.run(`x${i}`, 'Bergen');
      expect(queryCollection(db, 'weather', 'forecast')).toHaveLength(1000);
    });

    it('rejects unknown where fields and non-scalar values', () => {
      expect(() => queryCollection(db, 'weather', 'forecast', { nope: 1 }, 100)).toThrow('unknown field');
      expect(() => queryCollection(db, 'weather', 'forecast', { city: ['a'] }, 100)).toThrow('must be text');
    });

    it('rejects inherited object keys as where fields', () => {
      expect(() => queryCollection(db, 'weather', 'forecast', { toString: 1 })).toThrow('unknown field');
    });

    it('rejects a plugin with no access to the collection', () => {
      expect(() => queryCollection(db, 'other', 'forecast', {}, 100)).toThrow('has no collection');
    });

    it('renames fields through a grant mapping and hides unmapped columns', () => {
      grant('todo', 'places', 'weather__forecast', 'EXTERNAL_R', JSON.stringify({ town: 'city' }));
      expect(queryCollection(db, 'todo', 'places', { town: 'Oslo' }, 100)).toEqual([{ id: '1', town: 'Oslo' }]);
      expect(() => queryCollection(db, 'todo', 'places', { high: 1 }, 100)).toThrow('unknown field');
    });
  });

  describe('writeCollection', () => {
    const all = () => queryCollection(db, 'weather', 'forecast');

    beforeEach(() => {
      registerCollection(db, forecast);
      createCollectionTable(db, forecast);
    });

    it('inserts rows, generating ids and storing checkboxes as integers', () => {
      writeCollection(db, 'weather', 'forecast', [
        { city: 'Oslo', rain: true },
        { id: 'r2', city: 'Rome', rain: false },
      ]);
      const rows = all();
      expect(rows).toHaveLength(2);
      expect(rows.find(row => row.id === 'r2')).toEqual({
        id: 'r2',
        city: 'Rome',
        high: null,
        rain: false,
      });
      expect(db.prepare("SELECT rain FROM c_weather__forecast WHERE id = 'r2'").get()).toEqual({
        rain: 0,
      });
    });

    it('updates only the listed fields of an existing row', () => {
      writeCollection(db, 'weather', 'forecast', [{ id: 'r1', city: 'Oslo', high: 10 }]);
      writeCollection(db, 'weather', 'forecast', [{ id: 'r1', high: 12 }]);
      expect(all()).toEqual([{ id: 'r1', city: 'Oslo', high: 12, rain: null }]);
    });

    it('reports only the rows that really changed', () => {
      const write = (upsert: Parameters<typeof writeCollection>[3], remove?: string[]) =>
        writeCollection(db, 'weather', 'forecast', upsert, remove);
      expect(write([{ id: 'r1', city: 'Oslo' }])).toEqual({
        collectionId: 'weather__forecast',
        changedIds: ['r1'],
      });
      expect(write([{ id: 'r1', city: 'Oslo' }]).changedIds).toEqual([]);
      expect(write([{ id: 'r1', city: 'Rome' }]).changedIds).toEqual(['r1']);
      expect(write([{ id: 'r1' }]).changedIds).toEqual([]);
      expect(write([], ['r1', 'nope']).changedIds).toEqual(['r1']);
    });

    it('removes rows and ignores unknown ids', () => {
      writeCollection(db, 'weather', 'forecast', [{ id: 'r1', city: 'Oslo' }, { id: 'r2' }]);
      writeCollection(db, 'weather', 'forecast', [], ['r1', 'nope']);
      expect(all().map(row => row.id)).toEqual(['r2']);
    });

    it('rejects unknown fields, wrong types and non-text ids', () => {
      const write = (row: Record<string, unknown>) => () => writeCollection(db, 'weather', 'forecast', [row as never]);
      expect(write({ nope: 1 })).toThrow('unknown field "nope"');
      expect(write({ toString: 1 })).toThrow('unknown field');
      expect(write({ high: 'hot' })).toThrow('field "high" must be number');
      expect(write({ rain: 1 })).toThrow('field "rain" must be checkbox');
      expect(write({ id: 5 })).toThrow('id must be text');
    });

    it('rolls back everything when one row is bad', () => {
      expect(() => writeCollection(db, 'weather', 'forecast', [{ id: 'r1', city: 'Oslo' }, { high: 'bad' }])).toThrow(
        'must be number',
      );
      expect(all()).toEqual([]);
    });

    it('rejects writes on a read-only grant and leaves the data alone', () => {
      writeCollection(db, 'weather', 'forecast', [{ id: 'r1', city: 'Oslo' }]);
      grant('todo', 'places', 'weather__forecast', 'EXTERNAL_R', JSON.stringify({ town: 'city' }));
      expect(() => writeCollection(db, 'todo', 'places', [{ id: 'r1', town: 'X' }])).toThrow('read-only');
      expect(all()[0]?.city).toBe('Oslo');
    });

    it('writes through a read-write grant mapping and keeps unmapped columns', () => {
      writeCollection(db, 'weather', 'forecast', [{ id: 'r1', city: 'Oslo', high: 10 }]);
      grant('todo', 'places', 'weather__forecast', 'EXTERNAL_RW', JSON.stringify({ town: 'city' }));
      writeCollection(db, 'todo', 'places', [{ id: 'r1', town: 'Bergen' }]);
      expect(all()).toEqual([{ id: 'r1', city: 'Bergen', high: 10, rain: null }]);
      expect(() => writeCollection(db, 'todo', 'places', [{ id: 'r1', high: 1 }])).toThrow('unknown field');
    });

    it('rejects a plugin with no access to the collection', () => {
      expect(() => writeCollection(db, 'other', 'forecast', [{ city: 'X' }])).toThrow('has no collection');
    });
  });

  describe('registerPluginCollections', () => {
    it('registers and creates only the internal collections', () => {
      registerPluginCollections(db, 'weather', {
        forecast: { shape: { city: { kind: 'text' } }, access: 'INTERNAL_RW' },
        places: { shape: { town: { kind: 'text' } }, access: 'EXTERNAL_R' },
      });
      expect(db.prepare('SELECT id, owner FROM collections').all()).toEqual([
        { id: 'weather__forecast', owner: 'weather' },
      ]);
      expect(columns(db, 'c_weather__forecast')).toEqual(['id:TEXT', 'city:TEXT']);
    });

    it('is safe to run again and adds new fields', () => {
      const declared = (shape: Collection['shape']) => ({ forecast: { shape, access: 'INTERNAL_RW' } }) as const;
      registerPluginCollections(db, 'weather', declared({ city: { kind: 'text' } }));
      registerPluginCollections(db, 'weather', declared({ city: { kind: 'text' }, high: { kind: 'number' } }));
      expect(columns(db, 'c_weather__forecast')).toEqual(['id:TEXT', 'city:TEXT', 'high:REAL']);
    });

    it('rejects a plugin id that cannot form a collection id', () => {
      expect(() =>
        registerPluginCollections(db, 'my__plugin', {
          forecast: { shape: {}, access: 'INTERNAL_RW' },
        }),
      ).toThrow('invalid plugin id');
    });
  });
});
