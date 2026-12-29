import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { Field } from '@cove/sdk';

type Settings = Record<string, unknown>;

export const plugins = sqliteTable('plugins', {
  id: text().primaryKey(),
  version: text().notNull(),
  enabled: integer({ mode: 'boolean' }).notNull().default(true),
});

export const services = sqliteTable('services', {
  id: text().primaryKey(),
  plugin: text()
    .notNull()
    .references(() => plugins.id),
  type: text().notNull(),
  label: text().notNull(),
  settings: text({ mode: 'json' }).$type<Settings>().notNull(),
  state: text({ enum: ['active', 'needsSetup'] })
    .notNull()
    .default('active'),
  message: text(),
});

export interface StoredField extends Pick<Field, 'kind' | 'choices'> {
  id: string;
  column: string;
  label: string;
  // Left by type changes, oldest first, so a change can be undone
  oldColumns?: Pick<StoredField, 'column' | 'kind' | 'choices'>[];
}

export const collections = sqliteTable('collections', {
  id: text().primaryKey(),
  label: text().notNull(),
  fields: text({ mode: 'json' }).$type<StoredField[]>().notNull(),
  // Ids of the fields that decide whether two records are shown as one
  dedupeBy: text({ mode: 'json' }).$type<string[]>().notNull().default([]),
});

// A page the user built has no plugin or type
export const pages = sqliteTable('pages', {
  id: text().primaryKey(),
  label: text().notNull(),
  // Null when the address is made from the label
  slug: text(),
  plugin: text().references(() => plugins.id),
  type: text(),
  settings: text({ mode: 'json' }).$type<Settings>().notNull().default({}),
  // Place in the sidebar, null when not shown there
  position: integer(),
  // Name of a Lucide icon
  icon: text(),
});

export const widgets = sqliteTable('widgets', {
  id: text().primaryKey(),
  page: text()
    .notNull()
    .references(() => pages.id, { onDelete: 'cascade' }),
  // Null for Cove's own widgets
  plugin: text().references(() => plugins.id),
  type: text().notNull(),
  settings: text({ mode: 'json' }).$type<Settings>().notNull().default({}),
  x: integer().notNull(),
  y: integer().notNull(),
  width: integer().notNull(),
  height: integer().notNull(),
});

export const automations = sqliteTable('automations', {
  id: text().primaryKey(),
  label: text().notNull(),
  enabled: integer({ mode: 'boolean' }).notNull().default(true),
  trigger: text({ mode: 'json' }).$type<unknown>().notNull(),
  condition: text({ mode: 'json' }).$type<unknown>(),
  actions: text({ mode: 'json' }).$type<unknown[]>().notNull(),
});

export const config = sqliteTable('config', {
  key: text().primaryKey(),
  value: text({ mode: 'json' }).$type<unknown>().notNull(),
});
