import type {
  CollectionSetting,
  ListSetting,
  PictureSetting,
  RecordOf,
  SecretSetting,
  ServiceSettingOf,
  Setting,
  Shape,
} from '../builders/index.ts';
import type { IsData, PlainValueOf, Service, UndefinedIfOptional } from '../server/service.ts';

// No secrets: they never leave the server
export type WidgetSettings = Record<string, Exclude<Setting, SecretSetting> | PictureSetting>;

type Size = [width: `${number}rem`, height: `${number}rem`];

export interface WidgetDefinition<S extends WidgetSettings = WidgetSettings> {
  // The file's name when left out. Pages save it, so a renamed file needs its old name here
  id?: string;
  label: string;
  size: { default: Size; min: Size };
  // False leaves out the title bar, and with it the text of useStatus
  title?: boolean;
  settings: S;
}

export interface PageDefinition<S extends WidgetSettings = WidgetSettings> {
  // The file's name when left out. Pages save it, so a renamed file needs its old name here
  id?: string;
  // The label and icon fill in the form of a new page
  label: string;
  // Shown where a page is added
  description: string;
  // Name of a Lucide icon
  icon?: string;
  settings: S;
}

// Assigning to a field of a record saves it
export type LiveRecords<C extends Shape> = RecordOf<C>[] & {
  // The collection's id and name
  readonly id: string;
  readonly label: string;
  // Names of the fields that the user matched
  readonly fields: readonly (keyof C)[];
  // Its answer is the new record's id
  add(values: Partial<Omit<RecordOf<C>, 'id'>>): Promise<number>;
  // Marks it as deleted. The user can restore it in Collections
  remove(id: number): Promise<void>;
};

type RowOf<I> = I extends { kind: string }
  ? PropOf<I>
  : { readonly [K in keyof I]: PropOf<I[K]> | UndefinedIfOptional<I[K]> };

type LiveDataOf<S> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? K : never]: PropOf<S[K]> | UndefinedIfOptional<S[K]>;
};

type LiveServiceOf<T> =
  T extends Service<infer S, any, infer M, any>
    ? M & { readonly data: LiveDataOf<S>; readonly running: boolean }
    : never;

type PropOf<S> =
  S extends CollectionSetting<infer C>
    ? LiveRecords<C>
    : S extends ListSetting<infer I>
      ? readonly RowOf<I>[]
      : S extends ServiceSettingOf<infer T>
        ? LiveServiceOf<T>
        : PlainValueOf<S>;

export type Props<W extends { settings: WidgetSettings }> = {
  readonly [K in keyof W['settings']]: PropOf<W['settings'][K]> | UndefinedIfOptional<W['settings'][K]>;
};

export const defineWidget = <S extends WidgetSettings>(widget: WidgetDefinition<S>) => widget;

export const definePage = <S extends WidgetSettings>(page: PageDefinition<S>) => page;
