import { asc, eq, getTableColumns, sql } from 'drizzle-orm';
import { toSlug } from '#protocol/address.ts';
import {
  COLUMNS,
  type CollectionReference,
  type Dashboard,
  type Layout,
  type LayoutName,
  type PageInfo,
  type PageValues,
  type ServiceDetails,
  type WidgetPlacement,
} from '#protocol/browser.ts';
import { OWN_WIDGETS } from '#protocol/widgets.ts';
import { findReferencedFields } from './collection.ts';
import { db } from './db.ts';
import { CoveError } from './errors.ts';
import { Plugin } from './plugin.ts';
import { pages, widgets } from './schema.ts';
import { createChangeEvent, createId } from './utils.ts';

// Addresses that Cove uses itself
const RESERVED = ['api', 'assets', 'collections', 'settings', 'login'];

type PageRow = typeof pages.$inferSelect;

// With a page's id when its widgets change, and with null when the list of pages does
const [onPagesChange, announcePageChange] = createChangeEvent<string | null>();
export { onPagesChange };

/// Reading pages

const resolveSlug = ({ slug, label }: Pick<PageRow, 'slug' | 'label'>) => slug ?? toSlug(label);

const readPage = (id: string) => db.select().from(pages).where(eq(pages.id, id)).get();

// Those in the sidebar first, in their order there
const readPages = () =>
  db
    .select()
    .from(pages)
    .orderBy(sql`${pages.position} IS NULL`, asc(pages.position), asc(pages.label))
    .all();

export const readPageList = () =>
  readPages().map((page): PageInfo => ({
    id: page.id,
    label: page.label,
    slug: page.slug,
    icon: page.icon,
    path: `/${resolveSlug(page)}`,
    inSidebar: page.position !== null,
    plugin: page.plugin,
    type: page.type,
    settings: page.settings,
  }));

const findPage = (slug: string) => readPages().find(page => resolveSlug(page) === slug);

const { page: pageColumn, ...widgetColumns } = getTableColumns(widgets);

export const readDashboard = (page: string): Dashboard => ({
  widgets: db.select(widgetColumns).from(widgets).where(eq(pageColumn, page)).all(),
  layouts: readPage(page)?.layouts ?? { desktop: {} },
});

/// Finding what widgets and pages use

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

const findPageDefinition = (plugin: string, type: string | null) =>
  Plugin.get(plugin)?.manifest.pages.find(({ id }) => id === type);

const describePluginPages = () =>
  readPages().flatMap(({ plugin, type, label, settings }) =>
    plugin === null ? [] : [{ by: 'page' as const, label, settings, definition: findPageDefinition(plugin, type) }],
  );

const describeUsers = () => [...describeWidgets(), ...describePluginPages()];

export const findUsesOfCollection = (collection: string) =>
  describeUsers().flatMap(({ by, label, settings }): CollectionReference[] => {
    const fields = findReferencedFields(settings, collection);
    return fields ? [{ by, label, fields }] : [];
  });

export const findUsesOfService = (service: string): ServiceDetails['uses'] =>
  describeUsers()
    .filter(({ settings, definition }) =>
      Object.entries(definition?.settings ?? {}).some(
        ([name, { kind }]) => kind === 'service' && settings[name] === service,
      ),
    )
    .map(({ by, label }) => ({ by, label }));

/// Changing pages

const findEndOfSidebar = () => Math.max(-1, ...readPages().map(page => page.position ?? -1)) + 1;

function assertPageType({ plugin, type }: Pick<PageValues, 'plugin' | 'type'>) {
  if (plugin === null && type === null) return;
  const isOffered = plugin !== null && Plugin.get(plugin)?.isUsable && findPageDefinition(plugin, type);
  if (!isOffered) throw new CoveError('There is no such page to add');
}

// Without an id, it is a new page. One that enters the sidebar goes to its end
export function savePage({ label, slug, icon, inSidebar, plugin, type, settings }: PageValues, id?: string) {
  const saved = id ? readPage(id) : undefined;
  if (id && !saved) throw new CoveError('This page does not exist any more');
  // One that exists can be saved while its plugin is off or removed
  if (!saved) assertPageType({ plugin, type });
  else if (saved.plugin !== plugin || saved.type !== type) {
    throw new CoveError('A page cannot become one of another type');
  }
  if (!label.trim()) throw new CoveError('A name is needed');
  if (slug !== null && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new CoveError('An address can only have lowercase letters, numbers and - between them');
  }
  const address = resolveSlug({ label, slug });
  if (!address)
    throw new CoveError('This name has no letters or numbers to make an address from, so choose an address');
  if (RESERVED.includes(address)) throw new CoveError(`Cove uses the address /${address} itself, so choose another`);
  const other = findPage(address);
  if (other && other.id !== id) throw new CoveError(`${other.label} is already at /${address}, so choose another`);

  const values = {
    label,
    slug,
    icon,
    plugin,
    type,
    settings,
    position: inSidebar ? (saved?.position ?? findEndOfSidebar()) : null,
  };
  if (id) db.update(pages).set(values).where(eq(pages.id, id)).run();
  else {
    db.insert(pages)
      .values({ id: createId('p'), ...values })
      .run();
  }
  announcePageChange(null);
  return `/${address}`;
}

// Pages that are not listed leave the sidebar
export function orderPages(ids: string[]) {
  db.transaction(tx => {
    tx.update(pages).set({ position: null }).run();
    for (const [position, id] of ids.entries()) tx.update(pages).set({ position }).where(eq(pages.id, id)).run();
  });
  announcePageChange(null);
}

export function deletePage(id: string) {
  db.delete(pages).where(eq(pages.id, id)).run();
  announcePageChange(null);
}

function assertPlacement({ x, y, w, h }: WidgetPlacement, columns: number) {
  const isWhole = [x, y, w, h].every(Number.isInteger);
  if (!isWhole || x < 0 || y < 0 || w < 1 || h < 1 || x + w > columns) {
    throw new CoveError('A card does not fit on the page');
  }
}

// Replaces every widget and layout of the page
export function saveDashboard(page: string, { widgets: list, layouts }: Dashboard) {
  const saved = readPage(page);
  if (!saved) throw new CoveError('This page does not exist any more');
  if (saved.plugin !== null) throw new CoveError('Only a dashboard has cards');
  for (const [name, layout] of Object.entries(layouts)) {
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
