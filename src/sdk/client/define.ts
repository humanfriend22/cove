import type {
  CollectionSetting,
  PictureSetting,
  RecordOf,
  SecretSetting,
  ServiceSettingOf,
  Setting,
} from '../builders/index.ts';
import type { PlainValueOf, Service, UndefinedIfOptional } from '../server/service.ts';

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
type LiveDataOf<S> = {
  readonly [K in keyof S as S[K] extends CollectionSetting ? K : never]: S[K] extends CollectionSetting<infer C>
    ? RecordOf<C>[] | UndefinedIfOptional<S[K]>
    : never;
};

type LiveServiceOf<T> =
  T extends Service<infer S, any, infer M, any>
    ? M & { readonly data: LiveDataOf<S>; readonly running: boolean }
    : never;

type PropOf<S> =
  S extends CollectionSetting<infer C>
    ? RecordOf<C>[]
    : S extends ServiceSettingOf<infer T>
      ? LiveServiceOf<T>
      : PlainValueOf<S>;

export type Props<W extends { settings: WidgetSettings }> = {
  readonly [K in keyof W['settings']]: PropOf<W['settings'][K]> | UndefinedIfOptional<W['settings'][K]>;
};

export const defineWidget = <S extends WidgetSettings>(widget: WidgetDefinition<S>) => widget;

export const definePage = <S extends WidgetSettings>(page: PageDefinition<S>) => page;
