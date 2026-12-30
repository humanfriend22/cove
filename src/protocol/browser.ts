import type { ServiceState } from './plugin.ts';
import type { Field, SavedCollection } from '#sdk/builders/index.ts';
import type { ServiceDefinition } from '#sdk/server/service.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';

// Of each layout a dashboard can have
export const COLUMNS = { desktop: 24, tablet: 12, phone: 4 };
export type LayoutName = keyof typeof COLUMNS;

// Where a widget is on its page, in columns and rows, with the names GridStack uses
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
  // It keeps its place for when it is shown again
  hidden?: true;
}

// Places by widget id
export type Layout = Record<string, Place>;

// One that is left out is worked out from the desktop layout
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
}

// What the user filled in for a page
export type PageValues = Pick<PageInfo, 'label' | 'slug' | 'icon' | 'inSidebar'>;

// The widgets that one plugin offers
export interface WidgetTypes {
  id: string;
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

export interface DocumentData extends DocumentInfo {
  version: number;
  openInEdit: boolean;
  // The editor's JSON
  content: Record<string, unknown>;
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

// What the browser can subscribe to
export type Topic =
  | { topic: 'pages' | 'services' | 'collections' | 'documents' }
  | { topic: 'page'; id: string }
  | { topic: 'collection'; id: string; withDeleted?: boolean | undefined };

// Each method is added here when it is built
export interface ClientToCore {
  ping(input: null): void;
  subscribe(input: Topic): void;
  unsubscribe(input: Topic): void;

  // Its answer is the new collection's id
  'collection.create'(input: { label: string }): string;
  'collection.rename'(input: { id: string; label: string }): void;
  'collection.delete'(input: { id: string }): void;
  // Its answer is the new field's id
  'collection.addField'(input: { id: string } & FieldValues): string;
  // Its answer is how many values did not fit the new type. The timezone is the browser's
  'collection.updateField'(
    input: { id: string; field: string; timezone: string } & FieldValues,
  ): number;
  'collection.removeField'(input: { id: string; field: string }): void;
  // The batch after the record with the id in after, or the first one without it
  'collection.query'(input: {
    id: string;
    after?: number | undefined;
    withDeleted?: boolean | undefined;
  }): RecordBatch;
  // Only the fields that changed, by field id. A record without an id is new.
  // Its answer is the ids of the records, in the same order
  'collection.save'(input: {
    id: string;
    records: ({ id?: number } & Record<string, unknown>)[];
  }): number[];
  'collection.deleteRecords'(input: { id: string; records: number[] }): void;
  'collection.restoreRecords'(input: { id: string; records: number[] }): void;
  'document.read'(input: { id: string }): DocumentData;
  // Its answer is the new document's id
  'document.create'(input: { folder: string | null }): string;
  // Its answer is the new version. The version sent is the one that was changed
  'document.save'(input: { id: string; version: number; content: DocumentData['content'] }): number;
  'document.update'(input: {
    id: string;
    title?: string | undefined;
    folder?: string | null | undefined;
    openInEdit?: boolean | undefined;
  }): void;
  'document.delete'(input: { id: string }): void;
  'folder.create'(input: { parent: string | null; name: string }): void;
  'folder.rename'(input: { path: string; name: string }): void;
  'folder.move'(input: { path: string; parent: string | null }): void;
  // Only an empty one
  'folder.delete'(input: { path: string }): void;
  'page.create'(input: PageValues): void;
  'page.save'(input: { id: string } & PageValues): void;
  // Every page in the sidebar. Those left out leave it
  'page.order'(input: { ids: string[] }): void;
  // Every widget and layout of the page. Those left out are removed
  'page.arrange'(input: { id: string } & Dashboard): void;
  'page.delete'(input: { id: string }): void;
  // Only of plugins that are turned on
  'widget.types'(input: null): WidgetTypes[];
  'service.types'(input: null): ServiceTypes[];
  'service.read'(input: { id: string }): ServiceDetails;
  'service.create'(input: { plugin: string; type: string } & ServiceValues): void;
  'service.save'(input: { id: string } & ServiceValues): void;
  'service.delete'(input: { id: string }): void;
  // Its answer is what the method returned
  'service.call'(input: { service: string; method: string; args: unknown[] }): unknown;
}

// What core sends to an open page
export interface CoreToClient {
  // All of them, also when only one changed
  'services.data'(input: { services: ServiceInfo[] }): void;
  // All of them, without their records
  'collections.data'(input: { collections: CollectionInfo[] }): void;
  'pages.data'(input: { pages: PageInfo[] }): void;
  // Every folder's path and every document, without their content
  'documents.data'(input: { folders: string[]; documents: DocumentInfo[] }): void;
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
