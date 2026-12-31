import { asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { toSlug } from '#protocol/address.ts';
import {
  COLUMNS,
  type CollectionReference,
  type Dashboard,
  type Layout,
  type LayoutName,
  type PageValues,
  type ServiceDetails,
  type WidgetPlacement,
} from '#protocol/browser.ts';
import { OWN_WIDGETS } from '#protocol/widgets.ts';
import { findReferencedFields } from './collection.ts';
import { db } from './db.ts';
import { Plugin } from './plugin.ts';
import { pages, widgets } from './schema.ts';
import { Service } from './service.ts';
import { assertLabel, CoveError, createChangeEvent, createId, findSettingNames } from './utils.ts';

type PageRecord = typeof pages.$inferSelect;

// With a page's id when its widgets change, and with null when the list of pages does
const [onPagesChange, announcePageChange] = createChangeEvent<string | null>();
export { onPagesChange };

const { page: pageColumn, ...widgetColumns } = getTableColumns(widgets);

const resolveSlug = ({ slug, label }: Pick<PageRecord, 'slug' | 'label'>) => slug ?? toSlug(label);

const findPageDefinition = (plugin: string, type: string | null) =>
  Plugin.get(plugin)?.manifest.pages.find(({ id }) => id === type);

function assertPlacement({ x, y, w, h }: WidgetPlacement, columns: number) {
  const isWhole = [x, y, w, h].every(Number.isInteger);
  if (!isWhole || x < 0 || y < 0 || w < 1 || h < 1 || x + w > columns) {
    throw new CoveError('A card does not fit on the page');
  }
}

// A page as it was when it was read. None is kept in memory, so after a change it has to be read again
export class Page {
  readonly record: PageRecord;

  /// Page CRUD

  // Those in the sidebar first, in their order there
  static list() {
    return db
      .select()
      .from(pages)
      .orderBy(sql`${pages.position} IS NULL`, asc(pages.position), asc(pages.label))
      .all()
      .map(record => new Page(record));
  }

  static get(id: string) {
    const record = db.select().from(pages).where(eq(pages.id, id)).get();
    return record && new Page(record);
  }

  static create(values: PageValues) {
    const { plugin, type } = values;
    const isDashboard = plugin === null && type === null;
    const isOffered = plugin !== null && Plugin.get(plugin)?.isUsable && findPageDefinition(plugin, type);
    if (!isDashboard && !isOffered) throw new CoveError('There is no such page to add');

    db.insert(pages)
      .values({ id: createId('p'), ...Page.#check(values) })
      .run();
    announcePageChange(null);
  }

  // Pages that are not listed leave the sidebar
  static order(ids: string[]) {
    db.transaction(tx => {
      tx.update(pages).set({ position: null }).run();
      for (const [position, id] of ids.entries()) tx.update(pages).set({ position }).where(eq(pages.id, id)).run();
    });
    announcePageChange(null);
  }

  /**
   * @param values what the user filled in
   * @param saved the page as it is now, unless it is a new one
   * @returns what to store. A page that enters the sidebar goes to its end
   */
  static #check({ inSidebar, ...values }: PageValues, saved?: PageRecord) {
    const { label, slug, icon, plugin, type, settings } = values;
    assertLabel(label);
    if (slug !== null && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
      throw new CoveError('An address can only have lowercase letters, numbers and - between them');
    }
    const address = resolveSlug(values);
    if (!address) {
      throw new CoveError('This name has no letters or numbers to make an address from, so choose an address');
    }
    if (address === 'cove') throw new CoveError('Cove uses the address /cove itself, so choose another');

    const all = Page.list().map(({ record }) => record);
    const other = all.find(record => resolveSlug(record) === address);
    if (other && other.id !== saved?.id) {
      throw new CoveError(`${other.label} is already at /${address}, so choose another`);
    }
    const endOfSidebar = Math.max(-1, ...all.map(({ position }) => position ?? -1)) + 1;
    const position = inSidebar ? (saved?.position ?? endOfSidebar) : null;
    return { label, slug, icon, plugin, type, settings, position };
  }

  private constructor(record: PageRecord) {
    this.record = record;
  }

  get path() {
    return `/${resolveSlug(this.record)}`;
  }

  // Of a plugin page, while its plugin is installed
  get definition() {
    const { plugin, type } = this.record;
    return plugin === null ? undefined : findPageDefinition(plugin, type);
  }

  // Also works while its plugin is off or removed
  save(values: PageValues) {
    const { id, plugin, type } = this.record;
    if (values.plugin !== plugin || values.type !== type) {
      throw new CoveError('A page cannot become one of another type');
    }
    db.update(pages).set(Page.#check(values, this.record)).where(eq(pages.id, id)).run();
    announcePageChange(null);
  }

  delete() {
    db.delete(pages).where(eq(pages.id, this.record.id)).run();
    announcePageChange(null);
  }

  /// Its widgets

  readDashboard(): Dashboard {
    const { id, layouts } = this.record;
    return { widgets: db.select(widgetColumns).from(widgets).where(eq(pageColumn, id)).all(), layouts };
  }

  // Replaces every widget and layout of the page
  arrange({ widgets: list, layouts }: Dashboard) {
    const { id: page, plugin } = this.record;
    if (plugin !== null) throw new CoveError('Only a dashboard has cards');
    for (const [name, layout] of Object.entries(layouts)) {
      if (!Object.hasOwn(COLUMNS, name)) throw new CoveError(`There is no layout ${name}`);
      const columns = COLUMNS[name as LayoutName];
      for (const placement of Object.values(layout as Layout)) assertPlacement(placement, columns);
    }
    db.transaction(tx => {
      tx.update(pages).set({ layouts }).where(eq(pages.id, page)).run();
      tx.delete(widgets).where(eq(widgets.page, page)).run();
      for (const { id, plugin, type, label, settings } of list) {
        tx.insert(widgets).values({ id, page, plugin, type, label, settings }).run();
      }
    });
    announcePageChange(page);
  }
}

/// Finding what uses a collection or a service

const describeServices = () =>
  Service.list().map(({ record: { label, settings } }) => ({ by: 'service' as const, label, settings }));

// Every widget on every page, with a label such as "Containers on Home"
const describeWidgets = () =>
  db
    .select({
      plugin: widgets.plugin,
      type: widgets.type,
      label: widgets.label,
      settings: widgets.settings,
      page: pages.label,
    })
    .from(widgets)
    .innerJoin(pages, eq(widgets.page, pages.id))
    .all()
    .map(({ plugin, type, label, settings, page }) => {
      const offered = plugin === null ? OWN_WIDGETS : Plugin.get(plugin)?.manifest.widgets;
      const definition = offered?.find(({ id }) => id === type);
      return {
        by: 'widget' as const,
        label: `${label ?? definition?.label ?? type} on ${page}`,
        settings,
        definition,
      };
    });

const describePluginPages = () =>
  Page.list()
    .filter(({ record }) => record.plugin !== null)
    .map(({ record: { label, settings }, definition }) => ({ by: 'page' as const, label, settings, definition }));

// Reads everything that has settings once, and returns a function that finds what uses one collection
export function readCollectionUses() {
  const users = [...describeServices(), ...describeWidgets(), ...describePluginPages()];
  return (collection: string) =>
    users.flatMap(({ by, label, settings }): CollectionReference[] => {
      const fields = findReferencedFields(settings, collection);
      return fields ? [{ by, label, fields }] : [];
    });
}

// The services that need it are its dependents
export const findUsesOfService = (service: string): ServiceDetails['uses'] =>
  [...describeWidgets(), ...describePluginPages()]
    .filter(({ settings, definition }) =>
      findSettingNames(definition, 'service').some(name => settings[name] === service),
    )
    .map(({ by, label }) => ({ by, label }));
