import { describe, expect, it } from 'vite-plus/test';
import { convertValue, normalizeValue, problemWith } from '#core/values.ts';
import type { StoredField } from '#core/schema.ts';

const field = (kind: StoredField['kind']) =>
  ({ id: 'f', column: 'f', label: 'Field', kind }) as StoredField;

describe('problemWith for date fields (isDay)', () => {
  const date = field('date');

  it('accepts a plain day', () => {
    expect(problemWith(date, '2026-12-26')).toBeNull();
  });

  it('accepts a leap day', () => {
    expect(problemWith(date, '2024-02-29')).toBeNull();
  });

  it('rejects an impossible day', () => {
    expect(problemWith(date, '2023-02-29')).not.toBeNull();
  });

  it('rejects a day with a time', () => {
    expect(problemWith(date, '2026-12-26T09:00:00Z')).not.toBeNull();
  });

  it('rejects non-text values', () => {
    expect(problemWith(date, 20261226)).not.toBeNull();
    expect(problemWith(date, { year: 2026, month: 12, day: 26 })).not.toBeNull();
  });
});

describe('problemWith for datetime fields (isMoment)', () => {
  const datetime = field('datetime');

  it('accepts a UTC moment', () => {
    expect(problemWith(datetime, '2026-12-26T09:00:00Z')).toBeNull();
  });

  it('accepts a moment with an offset', () => {
    expect(problemWith(datetime, '2026-12-26T09:00:00+02:00')).toBeNull();
  });

  it('rejects a moment without a timezone', () => {
    expect(problemWith(datetime, '2026-12-26T09:00:00')).not.toBeNull();
  });

  it('rejects a plain day', () => {
    expect(problemWith(datetime, '2026-12-26')).not.toBeNull();
  });

  it('rejects non-text values', () => {
    expect(problemWith(datetime, 1766739600000)).not.toBeNull();
  });
});

describe('normalizeValue for datetime fields (toUTC)', () => {
  const datetime = field('datetime');

  it('stores an offset moment as UTC with millisecond precision', () => {
    expect(normalizeValue(datetime, '2026-12-26T09:00:00+02:00')).toBe('2026-12-26T07:00:00.000Z');
  });

  it('truncates sub-millisecond digits', () => {
    expect(normalizeValue(datetime, '2026-12-26T09:00:00.123456789Z')).toBe(
      '2026-12-26T09:00:00.123Z',
    );
  });

  it('keeps null', () => {
    expect(normalizeValue(datetime, null)).toBeNull();
  });
});

describe('convertValue', () => {
  const zone = 'America/New_York';
  const select = { ...field('select'), choices: ['open', 'done'] };
  const convert = (kind: StoredField['kind'], value: string | number | boolean | null) =>
    convertValue(field(kind), value, zone);

  it('keeps null', () => {
    expect(convert('text', null)).toBeNull();
  });

  it('turns any value into text, keeping spaces', () => {
    expect(convert('text', 42)).toBe('42');
    expect(convert('text', false)).toBe('false');
    expect(convert('text', '  hi  ')).toBe('  hi  ');
  });

  it('converts to a number', () => {
    expect(convert('number', ' 42.5 ')).toBe(42.5);
  });

  it('gives null for text that is not a number', () => {
    expect(convert('number', 'abc')).toBeNull();
    expect(convert('number', '   ')).toBeNull();
  });

  it('converts to a boolean', () => {
    expect(convert('boolean', ' TRUE ')).toBe(true);
    expect(convert('boolean', 1)).toBe(true);
    expect(convert('boolean', 'false')).toBe(false);
    expect(convert('boolean', 0)).toBe(false);
  });

  it('gives null for text that is not a boolean', () => {
    expect(convert('boolean', 'yes')).toBeNull();
    expect(convert('boolean', 'constructor')).toBeNull();
  });

  it('converts a moment to the day it falls on in the timezone', () => {
    expect(convert('date', '2026-12-26T02:00:00Z')).toBe('2026-12-25');
    expect(convert('date', ' 2026-12-26 ')).toBe('2026-12-26');
  });

  it('converts to a datetime, reading local times in the timezone', () => {
    expect(convert('datetime', '2026-12-26T09:00:00+02:00')).toBe('2026-12-26T07:00:00.000Z');
    expect(convert('datetime', '2026-12-26T09:00:00')).toBe('2026-12-26T14:00:00.000Z');
    expect(convert('datetime', '2026-12-26')).toBe('2026-12-26T05:00:00.000Z');
  });

  it('gives null for text that is not a day or moment', () => {
    expect(convert('date', 'soon')).toBeNull();
    expect(convert('datetime', 'soon')).toBeNull();
  });

  it('converts to a select only when the value is a choice', () => {
    expect(convertValue(select, ' done ', zone)).toBe('done');
    expect(convertValue(select, 'later', zone)).toBeNull();
  });
});
