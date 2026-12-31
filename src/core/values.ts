import type { StoredField } from './schema.ts';
import { CoveError } from './utils.ts';

function isDay(value: unknown) {
  try {
    return value === Temporal.PlainDate.from(value as string).toString();
  } catch {
    return false;
  }
}

const toUTC = (instant: Temporal.Instant) => instant.toString({ smallestUnit: 'millisecond' });

function isMoment(value: unknown) {
  try {
    return typeof value === 'string' && !!Temporal.Instant.from(value);
  } catch {
    return false;
  }
}

export function problemWith(field: Pick<StoredField, 'kind' | 'choices'>, value: unknown) {
  switch (field.kind) {
    case 'text':
      if (typeof value !== 'string') return 'must be text';
      break;
    case 'number':
      if (!Number.isFinite(value)) return 'must be a number';
      break;
    case 'boolean':
      if (typeof value !== 'boolean') return 'must be true or false';
      break;
    case 'date':
      if (!isDay(value)) return 'must be a date like 2026-12-26';
      break;
    case 'datetime':
      if (!isMoment(value)) return 'must be a date and time with a timezone, like 2026-12-26T09:00:00Z';
      break;
    case 'select':
      if (!field.choices?.includes(value as string)) return `must be one of: ${field.choices?.join(', ')}`;
      break;
  }
  return null;
}

// Validates & returns the value as it is stored in the field
export function normalizeValue(field: StoredField, value: unknown) {
  if (value === null) return null;
  const problem = problemWith(field, value);
  if (problem) throw new CoveError(`${field.label} ${problem}`);
  return field.kind === 'datetime' ? toUTC(Temporal.Instant.from(value as string)) : value;
}

function parseDate(text: string, timezone: string) {
  try {
    return Temporal.Instant.from(text).toZonedDateTimeISO(timezone).toPlainDate().toString();
  } catch {
    return Temporal.PlainDate.from(text).toString();
  }
}

function parseDatetime(text: string, timezone: string) {
  try {
    return toUTC(Temporal.Instant.from(text));
  } catch {
    return toUTC(Temporal.PlainDateTime.from(text).toZonedDateTime(timezone).toInstant());
  }
}

function parse(field: StoredField, text: string, timezone: string) {
  switch (field.kind) {
    case 'text':
    case 'select':
      return text;
    case 'number':
      return text === '' ? null : Number(text);
    case 'boolean':
      return { true: true, 1: true, false: false, 0: false }[text.toLowerCase()];
    case 'date':
      return parseDate(text, timezone);
    case 'datetime':
      return parseDatetime(text, timezone);
  }
}

export type Value = string | number | boolean | null;

export function convertValue(field: StoredField, value: Value, timezone: string) {
  if (value === null) return null;
  // As text it would be "true", which is not a number
  if (field.kind === 'number' && typeof value === 'boolean') return Number(value);
  const text = String(value);
  try {
    const converted = parse(field, field.kind === 'text' ? text : text.trim(), timezone);
    return problemWith(field, converted) ? null : converted;
  } catch {
    return null;
  }
}
