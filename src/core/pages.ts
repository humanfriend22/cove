import { randomBytes } from 'node:crypto';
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
  type WidgetPlacement,
  type WidgetInfo,
} from '#protocol/browser.ts';
import { DOCUMENT_WIDGET, OWN_WIDGETS } from '#protocol/widgets.ts';
import { Collection, findReferencedCollections, findReferencedFields } from './collection.ts';
import { db } from './db.ts';
import { CoveError } from './errors.ts';
import { Plugin } from './plugin.ts';
import { pages, widgets } from './schema.ts';
import { dedupe } from './utils.ts';

const newId = (kind: 'p' | 'w') => `${kind}_${randomBytes(4).toString('hex')}`;

// Addresses that Cove uses itself
const RESERVED = ['api', 'assets', 'collections', 'documents', 'settings', 'login'];

type PageRow = typeof pages.$inferSelect;

const listeners = new Set<(id: string | null) => void>();

// Called with a page's id when its widgets change, and with null when the list of pages does.
// Returns a function that stops it
export function onPagesChange(listener: (id: string | null) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function announce(id: string | null) {
  for (const listener of listeners) listener(id);
}

export const slugOf = ({ slug, label }: Pick<PageRow, 'slug' | 'label'>) => slug ?? toSlug(label);

export const readPage = (id: string) => db.select().from(pages).where(eq(pages.id, id)).get();

// Those in the sidebar first, in their order there
export const readPages = () =>
  db
    .select()
    .from(pages)
    .orderBy(sql`${pages.position} IS NULL`, asc(pages.position), asc(pages.label))
    .all();

// By page, the document that is all there is on it
function findPinned() {
  const all = db.select().from(widgets).all();
  return new Map(
    readPages().flatMap(({ id, layouts }) => {
      const [first, ...others] = all.filter(({ page }) => page === id);
      const isPinned =
        first?.plugin === null &&
        first.type === DOCUMENT_WIDGET &&
        !others.length &&
        layouts.desktop[first.id]?.fill;
      return isPinned ? [[id, first.settings.document as string]] : [];
    }),
  );
}

export const readPageList = () => {
  const pinned = findPinned();
  return readPages().map((page): PageInfo => ({
    id: page.id,
    label: page.label,
    slug: page.slug,
    icon: page.icon,
    path: `/${slugOf(page)}`,
    inSidebar: page.position !== null,
    document: pinned.get(page.id) ?? null,
  }));
};

export const findPage = (slug: string) => readPages().find(page => slugOf(page) === slug);

const { page: pageColumn, ...widgetColumns } = getTableColumns(widgets);

export const readDashboard = (page: string): Dashboard => ({
  widgets: db.select(widgetColumns).from(widgets).where(eq(pageColumn, page)).all(),
  layouts: readPage(page)?.layouts ?? { desktop: {} },
});

export const openCollections = (ids: string[]) =>
  dedupe(ids).flatMap(id => Collection.open(id) ?? []);

export const findCollectionIds = (list: WidgetInfo[]) =>
  list.flatMap(({ settings }) => findReferencedCollections(settings).map(({ id }) => id));

// Every widget on every page, with a name such as "Containers on Home"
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
        name: `${label ?? definition?.label ?? type} on ${page}`,
        settings,
        definition,
      };
    });

// The widgets that use a collection
export const findWidgetUsesOf = (collection: string) =>
  describeWidgets().flatMap(({ name, settings }): CollectionReference[] => {
    const fields = findReferencedFields(settings, collection);
    return fields ? [{ by: 'widget', label: name, fields }] : [];
  });

export const findWidgetsWith = (wanted: 'service' | 'document', chosen: string) =>
  describeWidgets()
    .filter(({ settings, definition }) =>
      Object.entries(definition?.settings ?? {}).some(
        ([name, { kind }]) => kind === wanted && settings[name] === chosen,
      ),
    )
    .map(({ name }) => name);

const endOfSidebar = () => Math.max(-1, ...readPages().map(page => page.position ?? -1)) + 1;

// Without an id, it is a new page. One that enters the sidebar goes to its end
export function savePage({ label, slug, icon, inSidebar }: PageValues, id?: string) {
  const saved = id ? readPage(id) : undefined;
  if (id && !saved) throw new CoveError('This page does not exist any more');
  if (!label.trim()) throw new CoveError('A name is needed');
  if (slug !== null && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) {
    throw new CoveError('An address can only have lowercase letters, numbers and - between them');
  }
  const address = slugOf({ label, slug });
  if (!address)
    throw new CoveError(
      'This name has no letters or numbers to make an address from, so choose an address',
    );
  if (RESERVED.includes(address))
    throw new CoveError(`Cove uses the address /${address} itself, so choose another`);
  const other = findPage(address);
  if (other && other.id !== id)
    throw new CoveError(`${other.label} is already at /${address}, so choose another`);

  const values = {
    label,
    slug,
    icon,
    position: inSidebar ? (saved?.position ?? endOfSidebar()) : null,
  };
  if (id) db.update(pages).set(values).where(eq(pages.id, id)).run();
  else {
    db.insert(pages)
      .values({ id: newId('p'), ...values })
      .run();
  }
  announce(null);
  return `/${address}`;
}

// The page it already has comes back, with the name and icon it was given
export function pinDocument(document: string, title: string) {
  const position = endOfSidebar();
  const [had] = [...findPinned()].find(([, shown]) => shown === document) ?? [];
  if (had) {
    if (readPage(had)!.position === null) {
      db.update(pages).set({ position }).where(eq(pages.id, had)).run();
    }
    return announce(null);
  }

  const own = toSlug(title) || 'document';
  let slug = own;
  for (let number = 2; RESERVED.includes(slug) || findPage(slug); number++) {
    slug = `${own}-${number}`;
  }
  const page = newId('p');
  const widget = newId('w');
  const place = { x: 0, y: 0, w: COLUMNS.desktop, h: 14, fill: true as const };
  db.transaction(tx => {
    tx.insert(pages)
      .values({
        id: page,
        label: title,
        slug: slug === toSlug(title) ? null : slug,
        icon: 'file-text',
        position,
        layouts: { desktop: { [widget]: place } },
      })
      .run();
    tx.insert(widgets)
      .values({
        id: widget,
        page,
        plugin: null,
        type: DOCUMENT_WIDGET,
        settings: { document, scale: true },
      })
      .run();
  });
  announce(null);
}

// Pages that are not listed leave the sidebar
export function orderPages(ids: string[]) {
  db.transaction(tx => {
    tx.update(pages).set({ position: null }).run();
    for (const [position, id] of ids.entries())
      tx.update(pages).set({ position }).where(eq(pages.id, id)).run();
  });
  announce(null);
}

export function deletePage(id: string) {
  db.delete(pages).where(eq(pages.id, id)).run();
  announce(null);
}

function checkPlace({ x, y, w, h }: WidgetPlacement, columns: number) {
  const isWhole = [x, y, w, h].every(Number.isInteger);
  if (!isWhole || x < 0 || y < 0 || w < 1 || h < 1 || x + w > columns) {
    throw new CoveError('A card does not fit on the page');
  }
}

// Replaces every widget and layout of the page
export function saveDashboard(page: string, { widgets: list, layouts }: Dashboard) {
  if (!readPage(page)) throw new CoveError('This page does not exist any more');
  for (const [name, layout] of Object.entries(layouts)) {
    const columns = COLUMNS[name as LayoutName];
    for (const place of Object.values(layout as Layout)) checkPlace(place, columns);
  }
  db.transaction(tx => {
    tx.update(pages).set({ layouts }).where(eq(pages.id, page)).run();
    tx.delete(widgets).where(eq(widgets.page, page)).run();
    for (const { id, plugin, type, label, settings } of list) {
      tx.insert(widgets).values({ id, page, plugin, type, label, settings }).run();
    }
  });
  announce(page);
  // It may have become a page for one document, or no longer be one
  announce(null);
}
