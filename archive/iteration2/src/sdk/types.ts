// Data both sides use. Each shape is a schema, and its type is derived from it.

import * as v from 'valibot';

export const NAME_PATTERN = /^[a-z][a-z0-9_]*$/;
const NAMED = v.pipe(v.string(), v.regex(NAME_PATTERN));

// IPC only carries JSON, so there is nothing to check at runtime
export type JSON = null | boolean | number | string | JSON[] | { [key: string]: JSON };
export const JSON_SCHEMA = v.custom<JSON>(() => true);

const OPTIONS = v.pipe(v.array(v.string()), v.readonly());

export const FIELD_SCHEMA = v.variant('type', [
  v.object({ type: v.literal('text') }),
  v.object({ type: v.literal('number') }),
  v.object({ type: v.literal('date') }),
  v.object({ type: v.literal('boolean') }),
  v.object({ type: v.literal('select'), options: OPTIONS }),
]);
export type Field = v.InferOutput<typeof FIELD_SCHEMA>;

export const FIELD_NAME = v.pipe(
  NAMED,
  v.notValue('id'),
  v.check(name => !name.startsWith('cove_'), 'the cove_ prefix is reserved'),
);

// How a plugin defines a Collection's shape
export const SHAPE_SCHEMA = v.record(FIELD_NAME, FIELD_SCHEMA);
export type CollectionShape = v.InferOutput<typeof SHAPE_SCHEMA>;

const BASE = { label: v.optional(v.string()), required: v.optional(v.boolean()) };
export const SETTING_SCHEMA = v.variant('type', [
  v.object({ ...BASE, type: v.picklist(['text', 'number', 'boolean', 'secret']) }),
  v.object({ ...BASE, type: v.literal('select'), options: OPTIONS }),
  v.object({ ...BASE, type: v.literal('integration'), integration: NAMED }),
  v.object({
    ...BASE,
    type: v.literal('collection'),
    fields: v.record(FIELD_NAME, v.intersect([FIELD_SCHEMA, v.object({ required: v.optional(v.boolean()) })])),
  }),
]);
export type Setting = v.InferOutput<typeof SETTING_SCHEMA>;

export const SETTING_MAP_SCHEMA = v.record(NAMED, SETTING_SCHEMA);
export type SettingMap = v.InferOutput<typeof SETTING_MAP_SCHEMA>;

export const INTEGRATIONS_SCHEMA = v.record(NAMED, v.object({ settings: SETTING_MAP_SCHEMA }));
export type Integrations = v.InferOutput<typeof INTEGRATIONS_SCHEMA>;

// the value of one setting as Core stores and sends it
export const STORED_VALUE_SCHEMA = v.nullable(v.union([v.string(), v.number(), v.boolean()]));
export type StoredValue = v.InferOutput<typeof STORED_VALUE_SCHEMA>;

export type FieldValue<F extends Field> = F extends { type: 'number' }
  ? number
  : F extends { type: 'boolean' }
    ? boolean
    : F extends { type: 'select'; options: readonly (infer O)[] }
      ? O
      : string;

// The actual type of a record within a Collection
// `id` is the plugin's own id. `coveId` is the row's Cove UUID and exists only in user-owned collections.
export type CollectionRecord<S extends CollectionShape> = {
  id: string;
  coveId?: string;
} & {
  [K in keyof S]: FieldValue<S[K]> | null;
};

export type CollectionValues<T extends CollectionShape> = {
  [K in keyof T]: FieldValue<T[K]> | null;
};
