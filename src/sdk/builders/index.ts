import type { AnyService } from '../server/service.ts';

interface PrimitiveSettingOptions<T, O extends boolean = boolean> {
  label?: string;
  optional?: O;
  default?: T;
  // Only for a field of a shape: other names that the user's field may have, such as "due" for a date
  matches?: readonly string[];
}

export interface Field<T = unknown, O extends boolean = boolean> extends PrimitiveSettingOptions<T, O> {
  kind: 'text' | 'number' | 'boolean' | 'date' | 'datetime' | 'select';
  choices?: readonly string[];
}

export type Shape = Record<string, Field>;

// Any field of a record can be empty
export type RecordOf<S extends Shape> = { id: number } & {
  [K in keyof S]: (S[K] extends Field<infer T> ? T : never) | null;
};

export type ReferenceSettingOptions<O extends boolean = boolean> = Omit<
  PrimitiveSettingOptions<never, O>,
  'default' | 'matches'
>;

export interface SecretSetting<O extends boolean = boolean> extends ReferenceSettingOptions<O> {
  kind: 'secret';
}

export interface CollectionSetting<
  S extends Shape = Shape,
  O extends boolean = boolean,
> extends ReferenceSettingOptions<O> {
  kind: 'collection';
  shape: S;
}

// What is saved for a collection setting, once the user has picked one
export interface SavedCollection {
  id: string;
  // field name, field id
  fieldMap: Record<string, string>;
}

export interface ServiceSetting<O extends boolean = boolean> extends ReferenceSettingOptions<O> {
  kind: 'service';
  type: string;
}

// Exists only for TypeScript, to remember which service a setting asks for
declare const _service: unique symbol;
export type ServiceSettingOf<T, O extends boolean = boolean> = ServiceSetting<O> & {
  [_service]?: T;
};

// Only for Cove's own widgets, so no function makes one. The name of its file is saved
export interface PictureSetting extends ReferenceSettingOptions {
  kind: 'picture';
}

// What a list can hold. No secret, which is saved by the name of its setting, and no other list
export type ListItem = Field | CollectionSetting | ServiceSetting;
export type ListGroup = Record<string, ListItem>;

export interface ListSetting<
  I extends ListItem | ListGroup = ListItem | ListGroup,
  O extends boolean = boolean,
> extends ReferenceSettingOptions<O> {
  kind: 'list';
  item: I;
  // What one row is called, such as "source"
  itemLabel?: string;
}

// Whether a list's rows hold a collection, and so are in data
export type HasCollection<I> = I extends { kind: string }
  ? I extends CollectionSetting
    ? true
    : false
  : true extends { [K in keyof I]: I[K] extends CollectionSetting ? true : false }[keyof I]
    ? true
    : false;

export type Setting = Field | SecretSetting | CollectionSetting | ServiceSetting | ListSetting;

const primitive =
  <T>(kind: Field['kind']) =>
  <const O extends boolean = false>(options: PrimitiveSettingOptions<T, O> = {}): Field<T, O> => ({
    kind,
    ...options,
  });

export const text = primitive<string>('text');
export const number = primitive<number>('number');
export const boolean = primitive<boolean>('boolean');
export const date = primitive<string>('date');
// An exact moment as UTC text, such as 2026-12-26T09:00:00.000Z
export const datetime = primitive<string>('datetime');

export const select = <const T extends string, const O extends boolean = false>(
  choices: readonly T[],
  options: PrimitiveSettingOptions<NoInfer<T>, O> = {},
): Field<T, O> => ({
  kind: 'select',
  choices,
  ...options,
});

export const secret = <const O extends boolean = false>(
  options: ReferenceSettingOptions<O> = {},
): SecretSetting<O> => ({
  kind: 'secret',
  ...options,
});

export const collection = <S extends Shape, const O extends boolean = false>(
  shape: S,
  options: ReferenceSettingOptions<O> = {},
): CollectionSetting<S, O> => ({
  kind: 'collection',
  shape,
  ...options,
});

// Takes the id and only the type of the service, so that a widget does not bring in its code.
// Without the default, leaving out the type would allow any id
export function service<S extends AnyService = never>(
  type: S['id'],
  options: ReferenceSettingOptions<true> & { optional: true },
): ServiceSettingOf<S, true>;
// Two forms, because TypeScript does not work out optional once the service's type is given by hand
export function service<S extends AnyService = never>(
  type: S['id'],
  options?: ReferenceSettingOptions<false>,
): ServiceSettingOf<S, false>;
export function service(type: string, options: ReferenceSettingOptions = {}): ServiceSetting {
  return { kind: 'service', type, ...options };
}

// Rows of one setting, or of a group of them
export const list = <const I extends ListItem | ListGroup, const O extends boolean = false>(
  item: I,
  options: ReferenceSettingOptions<O> & { itemLabel?: string } = {},
): ListSetting<I, O> => ({ kind: 'list', item, ...options });
