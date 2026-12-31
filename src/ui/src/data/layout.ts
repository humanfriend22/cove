import type { WidgetDefinition } from '@cove/sdk/client';
import { GridStackEngine } from 'gridstack';
import { getContext, setContext } from 'svelte';
import {
  COLUMNS,
  type Dashboard,
  type Layout,
  type LayoutName,
  type WidgetPlacement,
  type WidgetInfo,
} from '#protocol/browser.ts';
import { findWidget } from './widgets.svelte.ts';

const GAP_REM = 0.75;
// How wide a page usually is in each layout. Sizes in cells are worked out from it, so they are
// the same in every window
export const PAGE_REM = { desktop: 75, tablet: 48, phone: 24 };
const cellOf = (name: LayoutName) => PAGE_REM[name] / COLUMNS[name];

// Which layout a widget is shown in, also when that of a phone is looked at on a computer
const LAYOUT = Symbol('layout');
export const shareLayout = (name: () => LayoutName) => setContext(LAYOUT, name);
export const useLayout = () => getContext<() => LayoutName>(LAYOUT);

type Size = Pick<WidgetPlacement, 'w' | 'h'>;

// A widget's size in columns and rows
export function countCells(size: WidgetDefinition['size']['min'], cellRem: number): Size {
  const [w, h] = size.map(length => Math.ceil((parseFloat(length) + GAP_REM) / cellRem));
  return { w: w!, h: h! };
}

export function toCells(size: WidgetDefinition['size']['min'], name: LayoutName): Size {
  const { w, h } = countCells(size, cellOf(name));
  return { w: Math.min(w, COLUMNS[name]), h };
}

// The smallest size at which a widget works. One cell while its file is loading
export function minimumOf(info: WidgetInfo | undefined, name: LayoutName): Size {
  const file = info && findWidget(info);
  return file ? toCells(file.widget.size.min, name) : { w: 1, h: 1 };
}

// The first free space, row by row
export function findFreePlace(size: Size, layout: Layout, name: LayoutName): WidgetPlacement {
  // Not the page's own grid, which may show another layout
  const engine = new GridStackEngine({ column: COLUMNS[name] });
  const place = { x: 0, y: 0, ...size };
  engine.findEmptyPosition(
    place,
    Object.values(layout).filter(({ hidden }) => !hidden),
  );
  return { x: place.x, y: place.y, ...size };
}

const endOf = (layout: Layout) =>
  Math.max(0, ...Object.values(layout).map(({ y, h, hidden }) => (hidden ? 0 : y + h)));

// Two cards next to each other on a tablet, and one on a phone. One that takes more than half of
// the desktop layout, does not work in half a row, or has no neighbour, gets a row of its own
function arrange(desktop: Layout, name: LayoutName, findMinimum: (id: string) => Size): Layout {
  const columns = COLUMNS[name];
  const layout: Layout = {};
  // The card that has space beside it
  let half: WidgetPlacement | undefined;
  let end = 0;
  const cards = Object.entries(desktop).sort(([, a], [, b]) => a.y - b.y || a.x - b.x);
  for (const [id, { w, h, hidden, fill }] of cards) {
    const min = findMinimum(id);
    const height = Math.max(min.h, Math.round((h * cellOf('desktop')) / cellOf(name)));
    const place: WidgetPlacement = { x: 0, y: end, w: columns, h: height };
    if (fill) place.fill = true;
    layout[id] = place;
    if (hidden) {
      place.hidden = true;
      continue;
    }
    const isHalf = name === 'tablet' && w <= COLUMNS.desktop / 2 && min.w <= columns / 2;
    if (isHalf && half) {
      half.w = place.w = place.x = columns / 2;
      place.y = half.y;
      half.h = place.h = Math.max(half.h, height);
      end = half.y + half.h;
      half = undefined;
    } else {
      end += height;
      half = isHalf ? place : undefined;
    }
  }
  return layout;
}

// A layout with a place for every widget
export function readLayout({ widgets, layouts }: Dashboard, name: LayoutName): Layout {
  const complete = (saved: Layout, sizeOf: (id: string) => Size, ids: string[]) => {
    const layout = { ...saved };
    for (const id of ids) {
      const { w, h } = sizeOf(id);
      layout[id] ??= { x: 0, y: endOf(layout), w, h };
    }
    return layout;
  };
  const desktop = complete(
    layouts.desktop,
    () => ({ w: 8, h: 6 }),
    widgets.map(({ id }) => id),
  );
  if (name === 'desktop') return desktop;
  const automatic = arrange(desktop, name, id =>
    minimumOf(
      widgets.find(widget => widget.id === id),
      name,
    ),
  );
  const saved = layouts[name];
  return saved ? complete(saved, id => automatic[id]!, Object.keys(automatic)) : automatic;
}

// Also one for every place whose widget is gone, which shows an error there
export function listCards(dashboard: Dashboard, layout: Layout): WidgetInfo[] {
  const lost = Object.keys({ ...dashboard.layouts.desktop, ...layout }).filter(
    id => !dashboard.widgets.some(widget => widget.id === id),
  );
  return [
    ...dashboard.widgets,
    ...lost.map(id => ({ id, plugin: null, type: '', label: 'Missing card', settings: {} })),
  ];
}
