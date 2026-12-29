// Field builders and the types derived from a shape. Type-only apart from the builders.
import type { CollectionShape, FieldType } from './types.ts';

export function text(): { kind: 'text' } {
  return { kind: 'text' };
}

export function number(): { kind: 'number' } {
  return { kind: 'number' };
}

export function checkbox(): { kind: 'checkbox' } {
  return { kind: 'checkbox' };
}

// ISO date string
export function date(): { kind: 'date' } {
  return { kind: 'date' };
}

export function select<const Options extends readonly string[]>(
  options: Options,
): { kind: 'select'; options: Options } {
  return { kind: 'select', options };
}

// `collection` is the key of the target collection; not checked yet
export function relation(collection: string): { kind: 'relation'; collection: string } {
  return { kind: 'relation', collection };
}

type FieldValue<Field extends FieldType> = Field extends { kind: 'number' }
  ? number
  : Field extends { kind: 'checkbox' }
    ? boolean
    : Field extends { kind: 'select'; options: readonly (infer Option)[] }
      ? Option
      : string;

// A row as read: every field can be null because a column can be unset
export type ShapeRow<Shape extends CollectionShape> = {
  id: string;
} & { [Field in keyof Shape]: FieldValue<Shape[Field]> | null };

// Fields a plugin may write; the ones it leaves out are not changed
export type ShapeInput<Shape extends CollectionShape> = {
  [Field in keyof Shape]?: FieldValue<Shape[Field]> | null;
};

export type ShapeWhere<Shape extends CollectionShape> = ShapeInput<Shape> & { id?: string };

export type ReadApi<Shape extends CollectionShape> = {
  get(id: string): Promise<ShapeRow<Shape> | null>;
  query(options?: { where?: ShapeWhere<Shape>; limit?: number }): Promise<ShapeRow<Shape>[]>;
  // Runs when another plugin (or the user) changes rows; `ids` are the changed rows, read them for the new state.
  // Call at the top level, before the plugin starts. A plugin is never told about its own writes.
  onChange(handler: (change: { ids: string[] }) => unknown): void;
};

export type WriteApi<Shape extends CollectionShape> = {
  // Inserts a new row and returns its id
  add(data: ShapeInput<Shape>): Promise<string>;
  // Creates the row or updates it; only the listed fields change
  set(id: string, data: ShapeInput<Shape>): Promise<void>;
  remove(id: string): Promise<void>;
};

// The row type of a collection object, so authors never retype it
export type RowOf<Api> = Api extends { get(id: string): Promise<(infer Row) | null> } ? Row : never;
