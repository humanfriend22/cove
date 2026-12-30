import type { AnyService } from '../server/service.ts';

interface PrimitiveSettingOptions<T, O extends boolean = boolean> {
  label?: string;
  optional?: O;
  default?: T;
}

export interface Field<T = unknown, O extends boolean = boolean> extends PrimitiveSettingOptions<
  T,
  O
> {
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
  'default'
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

// Only for Cove's own widgets, so no function makes one
export interface DocumentSetting extends ReferenceSettingOptions {
  // A folder is saved as its path, and a picture as the name of its file
  kind: 'document' | 'folder' | 'picture';
}

export type Setting = Field | SecretSetting | CollectionSetting | ServiceSetting;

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
