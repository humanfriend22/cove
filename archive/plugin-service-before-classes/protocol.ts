import type { Field } from '#sdk/builders.ts';
import type { ServiceDefinition } from '#sdk/service.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';

// Values by field id
export type CollectionRecord = { id: string; deletedBy: string | null } & Record<string, unknown>;

// One widget on a page
export interface WidgetData {
  id: string;
  // Null for Cove's own widgets
  plugin: string | null;
  type: string;
  settings: Record<string, unknown>;
  // In columns and rows of the grid
  x: number;
  y: number;
  width: number;
  height: number;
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
  // Null when all is well
  error: string | null;
  needsSetup: boolean;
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
}

export type FieldInfo = Pick<Field, 'kind' | 'choices'> & { id: string; label: string };

// A service or card whose settings point at a collection
export interface CollectionUse {
  by: 'service' | 'card';
  label: string;
  // Field ids
  fields: string[];
}

export interface CollectionInfo {
  id: string;
  label: string;
  fields: readonly FieldInfo[];
  uses: CollectionUse[];
}

// What is on an open page. Missing has the ids of collections that do not exist any more
export interface PageData {
  widgets: WidgetData[];
  missing: string[];
}

// All of a collection's records, and the fields they have
export interface CollectionData {
  id: string;
  fields: readonly FieldInfo[];
  records: CollectionRecord[];
}

// What an open page asks of core
export interface ClientToCore {
  // Only the changed fields. A record without an id is new
  'collection.save'(input: { records: ({ id?: string } & Record<string, unknown>)[] }): void;
  'page.save'(input: Pick<PageInfo, 'label' | 'slug' | 'icon'>): { path: string };
  // The pages in the sidebar, in order
  'pages.order'(input: { ids: string[] }): void;
  'page.layout'(input: { widgets: WidgetData[] }): void;
  'collection.delete'(input: { ids: string[] }): void;
  'collection.restore'(input: { ids: string[] }): void;
  'collection.create'(input: { label: string }): { id: string };
  'collection.rename'(input: { label: string }): void;
  // The timezone decides which day a moment falls on. Lost is how many values did not fit
  'field.save'(input: Omit<FieldInfo, 'id'> & { timezone: string }): { lost: number };
  // A secret that is null is removed, and one left out stays as it is
  'service.save'(input: {
    plugin: string;
    type: string;
    label: string;
    settings: Record<string, unknown>;
    secrets: Record<string, string | null>;
  }): void;
}

// What core sends to an open page
export interface CoreToClient {
  // All of them, also when only one changed
  'services.data'(input: { services: ServiceInfo[] }): void;
  // All of them, without their records
  'collections.data'(input: { collections: CollectionInfo[] }): void;
  'pages.data'(input: { pages: PageInfo[] }): void;
  'page.data'(input: PageData): void;
  'collection.data'(input: CollectionData): void;
  'collection.changed'(input: { id: string; records: CollectionRecord[] }): void;
}
