import type { ServiceState } from './plugin.ts';
import type { Field, SavedCollection } from '#sdk/builders/index.ts';
import type { ServiceDefinition } from '#sdk/server/service.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';

// Of each layout a dashboard can have
export const COLUMNS = { desktop: 24, tablet: 12, phone: 4 };
export type LayoutName = keyof typeof COLUMNS;

export interface WidgetPlacement {
  x: number;
  y: number;
  w: number;
  h: number;
  hidden?: true;
  // Takes the whole page while it is the only one there
  fill?: true;
}

export type Layout = Record<string, WidgetPlacement>;

export interface Layouts {
  desktop: Layout;
  tablet?: Layout;
  phone?: Layout;
}

// Values by field id
export type CollectionRecord = { id: number; deletedBy: string | null } & Record<string, unknown>;

// One widget on a page
export interface WidgetInfo {
  id: string;
  // Null for Cove's own widgets
  plugin: string | null;
  type: string;
  // Null when the author's is used
  label: string | null;
  settings: Record<string, unknown>;
}

// What is on a page, and where
export interface Dashboard {
  widgets: WidgetInfo[];
  layouts: Layouts;
}

export interface PageInfo {
  id: string;
  label: string;
  // Null when the address is made from the label
  slug: string | null;
  icon: string | null;
  path: string;
  inSidebar: boolean;
  // The document that fills it, for a page that was made by pinning one
  document: string | null;
}

// What the user filled in for a page
export type PageValues = Pick<PageInfo, 'label' | 'slug' | 'icon' | 'inSidebar'>;

// A plugin that is installed, as Settings shows it
export interface PluginInfo {
  id: string;
  label: string;
  description: string;
  version: string;
  // The Cove it was built for, such as 0.3
  cove: string;
  isEnabled: boolean;
  // False when it was built for another Cove, and then it does not run
  isCompatible: boolean;
  // The version it can be updated to
  update: string | null;
  // What it offers, by label
  services: string[];
  widgets: string[];
}

// A plugin that can be installed
export interface StorePlugin {
  id: string;
  label: string;
  description: string;
  version: string;
  // The Cove it needs, when that is not this one
  needsCove: string | null;
}

// The widgets that one plugin offers
export interface WidgetTypes {
  // Null for Cove's own
  id: string | null;
  label: string;
  widgets: (WidgetDefinition & { id: string })[];
}

// One of the user's services, as Settings shows it
export interface ServiceInfo {
  id: string;
  label: string;
  plugin: { id: string; label: string };
  type: { id: string; label: string };
  state: ServiceState;
  // Its methods can be called. Also true for a service whose last check failed
  isRunning: boolean;
  // The collections chosen in its settings, for the widgets that use the service
  collections: Record<string, SavedCollection>;
}

// The services that one plugin offers
export interface ServiceTypes {
  id: string;
  label: string;
  description: string;
  services: ServiceDefinition[];
}

// One saved service, for its form
export interface ServiceDetails {
  plugin: string;
  type: string;
  label: string;
  settings: Record<string, unknown>;
  // Null when its plugin is not installed
  definition: ServiceDefinition | null;
  // Names only: the secrets themselves never leave the server
  savedSecrets: string[];
  // Labels of the services that depend on it
  dependents: string[];
  // The widgets that use it, such as "Containers on Home"
  widgets: string[];
}

// What the user filled in for a service
export interface ServiceValues {
  label: string;
  settings: Record<string, unknown>;
  // Only the changed ones. Null removes one
  secrets: Record<string, string | null>;
}

// What the user fills in for a field
export type FieldValues = Pick<Field, 'kind' | 'choices'> & { label: string };

export type FieldInfo = FieldValues & { id: string };

// A service or widget whose settings point at a collection
export interface CollectionReference {
  by: 'service' | 'widget';
  label: string;
  // Field ids
  fields: string[];
}

export interface CollectionInfo {
  id: string;
  label: string;
  fields: readonly FieldInfo[];
  uses: CollectionReference[];
}

export interface DocumentInfo {
  id: string;
  title: string;
  // Path from the top, such as 'Notes/School'. Null when in no folder
  folder: string | null;
  updatedAt: number;
}

// How its text is edited. It is saved as Markdown in both
export const DOCUMENT_MODES = ['docs', 'markdown'] as const;
export type DocumentMode = (typeof DOCUMENT_MODES)[number];

export interface DocumentOptions {
  mode: DocumentMode;
  openInEdit: boolean;
  // How wide it is
  columns: number;
  // Null for Cove's own
  font: string | null;
  // Whether a widget that is dropped on text goes inside it, and not above or below
  breakText: boolean;
}

export interface DocumentData extends DocumentInfo, DocumentOptions {
  version: number;
  // The editor's JSON
  content: Record<string, unknown>;
}

// By the name of its file
export const THEMES: Record<string, string> = {
  dark: 'Cove Dark',
  light: 'Cove Light',
  harbour: 'Harbour',
  ink: 'Ink',
};
export const DEFAULT_THEME = 'dark';

export interface ThemeInfo {
  name: string;
  // The user's own, on top of the theme
  css: string;
}

export const STALE_DOCUMENT = 'This document was changed somewhere else';

// Newest first
export interface RecordBatch {
  records: CollectionRecord[];
  hasMore: boolean;
}

// The first batch of records
export interface CollectionData extends RecordBatch {
  fields: readonly FieldInfo[];
}

// What rarely changes, and every page needs
export interface AppState {
  pages: PageInfo[];
  // The problem says why the list of plugins to install could not be read
  plugins: { installed: PluginInfo[]; available: StorePlugin[]; problem: string | null };
  theme: ThemeInfo;
}

// What the browser can subscribe to
export type Topic =
  | { topic: 'app' | 'services' | 'collections' | 'documents' }
  | { topic: 'page'; id: string }
  | { topic: 'collection'; id: string; withDeleted?: boolean | undefined };

// Each method is added here when it is built.
// An update has only the properties that change. A save has all of them, and overwrites what has the
// id, or makes a new one without it
export interface ClientToCore {
  ping(input: null): void;
  subscribe(input: Topic): void;
  unsubscribe(input: Topic): void;

  // Its answer is the new collection's id
  'collection.create'(input: { label: string }): string;
  'collection.update'(input: { id: string; label?: string }): void;
  'collection.delete'(input: { id: string }): void;
  // Its answer has the field's id, and how many values did not fit its new type.
  // The timezone is the browser's
  'collection.saveField'(
    input: { id: string; field?: string | undefined; timezone: string } & FieldValues,
  ): { field: string; lost: number };
  'collection.removeField'(input: { id: string; field: string }): void;
  // The batch after the record with the id in after, or the first one without it
  'records.query'(input: {
    collection: string;
    after?: number | undefined;
    withDeleted?: boolean | undefined;
  }): RecordBatch;
  // Unlike other saves, only the fields that changed, by field id: a service may have just changed
  // another one. Its answer is the ids of the records, in the same order
  'records.save'(input: {
    collection: string;
    records: ({ id?: number } & Record<string, unknown>)[];
  }): number[];
  'records.delete'(input: { collection: string; records: number[] }): void;
  'records.restore'(input: { collection: string; records: number[] }): void;
  'document.read'(input: { id: string }): DocumentData;
  // Its answer is the new document's id
  'document.create'(input: { folder: string | null }): string;
  // Its answer is the new version. The version sent is the one that was changed
  'document.save'(input: { id: string; version: number; content: DocumentData['content'] }): number;
  'document.update'(
    input: { id: string; title?: string; folder?: string | null } & Partial<DocumentOptions>,
  ): void;
  'document.delete'(input: { id: string }): void;
  // Puts a page in the sidebar that it fills
  'document.pin'(input: { id: string }): void;
  // The widgets on pages that show it, such as "Document on Home"
  'document.widgets'(input: { id: string }): string[];
  'folder.create'(input: { parent: string | null; name: string }): void;
  'folder.update'(input: { path: string; name?: string; parent?: string | null }): void;
  // Only an empty one
  'folder.delete'(input: { path: string }): void;
  'theme.update'(input: Partial<ThemeInfo>): void;
  'page.save'(input: { id?: string } & PageValues): void;
  // Every page in the sidebar. Those left out leave it
  'page.order'(input: { ids: string[] }): void;
  // Every widget and layout of the page. Those left out are removed
  'page.arrange'(input: { id: string } & Dashboard): void;
  'page.delete'(input: { id: string }): void;
  // Reads the list of plugins again
  'plugin.check'(input: null): void;
  // Or updates it
  'plugin.install'(input: { id: string }): void;
  'plugin.enable'(input: { id: string; isEnabled: boolean }): void;
  // Also deletes its services
  'plugin.remove'(input: { id: string }): void;
  // Only of plugins that are turned on
  'widget.types'(input: null): WidgetTypes[];
  'service.types'(input: null): ServiceTypes[];
  'service.read'(input: { id: string }): ServiceDetails;
  // The plugin and type of one that exists cannot change
  'service.save'(input: { id?: string; plugin: string; type: string } & ServiceValues): void;
  'service.delete'(input: { id: string }): void;
  // Its answer is what the method returned
  'service.call'(input: { service: string; method: string; args: unknown[] }): unknown;
}

// What core sends to an open page
export interface CoreToClient {
  // Everything at first, then only the parts that changed
  'app.data'(input: Partial<AppState>): void;
  // All of them, also when only one changed
  'services.data'(input: { services: ServiceInfo[] }): void;
  // All of them, without their records
  'collections.data'(input: { collections: CollectionInfo[] }): void;
  // Every folder's path and every document, without their content
  'documents.data'(input: { folders: string[]; documents: DocumentInfo[] }): void;
  // One that is new or changed. After anything else, all of them are sent again
  'documents.changed'(input: { document: DocumentInfo }): void;
  'page.data'(input: { id: string } & Dashboard): void;
  // Everything in it. Null when the collection does not exist any more
  'collection.data'(input: {
    id: string;
    withDeleted?: boolean | undefined;
    data: CollectionData | null;
  }): void;
  // Only the records that changed, each with all its values. Deleted ones have deletedBy set
  'collection.changed'(input: { id: string; records: CollectionRecord[] }): void;
}
