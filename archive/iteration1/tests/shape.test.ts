import { describe, expect, it } from 'vite-plus/test';
import { collection, field } from '../src/sdk/sdk.ts';
import type { RowOf } from '../src/sdk/sdk.ts';

describe('field builders', () => {
  it('build plain kind objects', () => {
    expect([field.text(), field.number(), field.checkbox(), field.date()]).toEqual([
      { kind: 'text' },
      { kind: 'number' },
      { kind: 'checkbox' },
      { kind: 'date' },
    ]);
    expect(field.select(['a', 'b'])).toEqual({ kind: 'select', options: ['a', 'b'] });
    expect(field.relation('tasks')).toEqual({ kind: 'relation', collection: 'tasks' });
  });
});

describe('collection', () => {
  it('rejects a key that is declared twice', () => {
    const definition = { shape: { name: field.text() }, access: 'INTERNAL_RW' } as const;
    collection('dup_key', definition);
    expect(() => collection('dup_key', definition)).toThrow('already declared');
  });

  // Never runs; `vp check` type checks it, which is the test
  it.skip('derives row types and hides writes on read-only collections', () => {
    const readings = collection('type_readings', {
      shape: {
        city: field.text(),
        high: field.number(),
        rain: field.checkbox(),
        sky: field.select(['sunny', 'cloudy']),
      },
      access: 'INTERNAL_RW',
    });
    const shared = collection('type_shared', {
      shape: { name: field.text() },
      access: 'EXTERNAL_R',
    });

    type Reading = RowOf<typeof readings>;
    const reading: Reading = { id: '1', city: 'Oslo', high: null, rain: true, sky: 'sunny' };
    expect(reading.city).toBe('Oslo');

    void readings.set('1', { high: 12, sky: 'cloudy' });
    void readings.query({ where: { rain: true }, limit: 5 });
    void shared.query();

    // @ts-expect-error high is a number
    void readings.set('1', { high: 'hot' });
    // @ts-expect-error not one of the options
    void readings.set('1', { sky: 'rainy' });
    // @ts-expect-error no such field
    void readings.set('1', { nope: 1 });
    // @ts-expect-error read-only collections have no set
    void shared.set('1', { name: 'x' });
    // @ts-expect-error read-only collections have no add
    void shared.add({ name: 'x' });
  });
});
