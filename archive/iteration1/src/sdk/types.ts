// Shared types between sdk and core; mostly sqlite data shapes that are then mapped in db.ts

export type JSON = null | boolean | number | string | JSON[] | { [key: string]: JSON };

export type Row = { id?: string } & { [field: string]: JSON };

export type FieldType =
  | { kind: 'text' }
  | { kind: 'number' }
  | { kind: 'date' }
  | { kind: 'checkbox' }
  | { kind: 'select'; options: readonly string[] }
  | { kind: 'relation'; collection: string };

export type CollectionShape = Record<string, FieldType>;
export type Collection = {
  /** Stable internal id. Users never type it. */
  id: string;
  /** Display name. Two plugins may each have an "Items" collection. */
  name: string;
  /** Id of the plugin that owns it, or null when the user owns it. */
  owner: string | null;
  // The collection's fields.
  shape: CollectionShape;
};

export type CollectionAccess = 'INTERNAL_RW' | 'EXTERNAL_R' | 'EXTERNAL_RW';
export type CollectionDefinition = {
  shape: CollectionShape;
  access: CollectionAccess;
};

// Settings for plugins, pages, and widgets
export type SettingScope = 'global' | 'plugin' | 'page' | 'instance';
export type SettingField =
  | { kind: 'toggle'; default?: boolean }
  | { kind: 'text'; default?: string }
  | { kind: 'number'; default?: number }
  | { kind: 'select'; options: string[]; default?: string };

export type WidgetDefinition = {
  type: string;
  name: string;
  icon?: string;
  settings: Record<string, SettingField>;
};

export type PageDefinition = {
  type: string;
  name: string;
  settings: Record<string, SettingField>;
};

export type SecretDefinition = {
  name: string; // "campus_password"
  label: string; // "Password"
  kind: 'text' | 'password';
  optional?: boolean;
};

export type PluginDefinition = {
  widgets: WidgetDefinition[];
  pages: PageDefinition[];
  secrets: SecretDefinition[];
  settings: Record<string, SettingField>;
  collections: Record<string, CollectionDefinition>;
  subscriptions: string[];
};
