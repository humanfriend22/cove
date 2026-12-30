// Grid blocks: widgets between the lines of a document, on a grid with text beside it.
// Sizes and places are in cells, which are as wide as a column of the document
import { GridStackEngine } from 'gridstack';
import { defineNodeSpec } from 'prosekit/core';
import { Fragment, type Node, Slice } from 'prosekit/pm/model';
import { type EditorState, Selection } from 'prosekit/pm/state';
import type { WidgetInfo } from '#protocol/browser.ts';
import { DOCUMENT_WIDGET } from '#protocol/widgets.ts';
import { addBelow, startOf } from './blocks.ts';
import { INLINE, lineAt } from './formatting.ts';
import { isDeep, type Look } from './docsText.ts';
import { groupOf } from './markdown.ts';

// With less, text goes below the block and not beside it
const TEXT_COLUMNS = 6;
export const CELL_REM = 3;

export type Side = 'left' | 'right' | 'full';
export interface GridWidget extends WidgetInfo {
  x: number;
  y: number;
  w: number;
  h: number;
  // Looks like part of the text. Left out when it has a border
  borderless?: boolean;
}

export interface Grid {
  side: Side;
  w: number;
  h: number;
  locked: boolean;
  widgets: GridWidget[];
}

const isCount = (value: unknown, least: number) =>
  Number.isInteger(value) && Number(value) >= least;
// These become part of the address its file is loaded from
const isName = (value: unknown) => typeof value === 'string' && /^\w[\w.-]*$/.test(value);
const isObject = (value: unknown) =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Not the Document widget, so that a document never contains itself
function isWidget(value: unknown) {
  if (!isObject(value)) return false;
  const { id, plugin, type, label, settings, x, y, w, h, borderless } = value as Record<
    string,
    unknown
  >;
  return (
    isName(id) &&
    (plugin === null ? type !== DOCUMENT_WIDGET : isName(plugin)) &&
    isName(type) &&
    (label === null || typeof label === 'string') &&
    isObject(settings) &&
    [undefined, true, false].includes(borderless as undefined) &&
    [x, y].every(place => isCount(place, 0)) &&
    [w, h].every(size => isCount(size, 1))
  );
}

const CHECKS: Record<keyof Grid, (value: unknown) => boolean> = {
  side: value => ['left', 'right', 'full'].includes(value as string),
  w: value => isCount(value, 1),
  h: value => isCount(value, 1),
  locked: value => typeof value === 'boolean',
  widgets: value => Array.isArray(value) && value.length > 0 && value.every(isWidget),
};

// What is pasted can come from anywhere
function parseGrid(text: string): Grid | false {
  try {
    const grid = JSON.parse(text) as Grid;
    return Object.entries(CHECKS).every(([name, check]) => check(grid[name as keyof Grid])) && grid;
  } catch {
    return false;
  }
}

export const defineGrid = () =>
  defineNodeSpec({
    name: 'grid',
    atom: true,
    // Typing would replace one that is selected, with its widgets
    selectable: false,
    attrs: Object.fromEntries(
      Object.entries(CHECKS).map(([name, check]) => [
        name,
        {
          validate(value: unknown) {
            if (!check(value)) throw new RangeError(`Not a grid block: ${name}`);
          },
        },
      ]),
    ),
    parseDOM: [
      {
        tag: 'div[data-grid]',
        getAttrs: element => parseGrid(element.getAttribute('data-grid')!),
      },
    ],
    toDOM: ({ attrs }) => ['div', { 'data-grid': JSON.stringify(attrs) }],
  });

const isGrid = (node: Node) => node.type.name === 'grid';
export const gridOf = (node: Node) => node.attrs as Grid;

export function listGrids(doc: Node) {
  const found: { pos: number; grid: Grid }[] = [];
  doc.forEach((node, pos) => {
    if (isGrid(node)) found.push({ pos, grid: gridOf(node) });
  });
  return found;
}

export function findWidgetIn(doc: Node, id: string | undefined) {
  for (const { pos, grid } of listGrids(doc)) {
    const widget = grid.widgets.find(widget => widget.id === id);
    if (widget) return { pos, grid, widget };
  }
  return undefined;
}

/// Places in one block

export const endOf = (widgets: GridWidget[]) => ({
  w: Math.max(0, ...widgets.map(({ x, w }) => x + w)),
  h: Math.max(0, ...widgets.map(({ y, h }) => y + h)),
});

// A full block is as wide as the document, also after that changed
export const fitTo = (grid: Grid, columns: number): Grid => ({
  ...grid,
  w: grid.side === 'full' ? columns : Math.min(grid.w, columns),
});

export const hasTextBeside = ({ side, w }: Grid, columns: number) =>
  side !== 'full' && w + TEXT_COLUMNS <= columns;

// The narrowest the document can be with the widgets it has
export const leastColumns = (doc: Node) =>
  Math.max(1, ...listGrids(doc).map(({ grid }) => endOf(grid.widgets).w));

// Moves or resizes one widget, and what is in its way goes down
function arrange(
  widgets: GridWidget[],
  columns: number,
  id: string,
  change: Partial<Pick<GridWidget, 'x' | 'y' | 'w' | 'h'>>,
): GridWidget[] {
  const engine = new GridStackEngine({ column: columns, mode: 'float' });
  for (const { id, x, y, w, h } of widgets) engine.addNode({ id, x, y, w, h });
  const node = engine.nodes.find(node => node.id === id)!;
  engine.moveNode(node, change);
  return widgets.map(widget => {
    const { x = 0, y = 0, w = 1, h = 1 } = engine.nodes.find(({ id }) => id === widget.id)!;
    return { ...widget, x, y, w, h };
  });
}

// From the right to the left, so that a block on the right is worked out as one on the left
const mirror = (grid: Grid): Grid => ({
  ...grid,
  widgets: grid.widgets.map(widget => ({ ...widget, x: grid.w - widget.x - widget.w })),
});

function sideFor(old: Side, w: number, columns: number, whenNotFull: Side = 'left'): Side {
  if (w >= columns) return 'full';
  return old === 'full' ? whenNotFull : old;
}

const clamp = (value: number, least: number, most: number) =>
  Math.max(least, Math.min(value, most));

const isTight = ({ h, widgets }: Grid) => h === endOf(widgets).h;

// A block no higher than its widgets stays so
const heightFor = (old: Grid, widgets: GridWidget[]) =>
  isTight(old) ? endOf(widgets).h : Math.max(old.h, endOf(widgets).h);

// Takes out rows that no widget is in
function closeRows(widgets: GridWidget[]) {
  const isEmpty = (row: number) => !widgets.some(({ y, h }) => y <= row && row < y + h);
  const empty = Array.from({ length: endOf(widgets).h }, (_, row) => row).filter(isEmpty);
  return widgets.map(widget => ({
    ...widget,
    y: widget.y - empty.filter(row => row < widget.y).length,
  }));
}

// Puts a widget at a place in a block, whether it was in it already or not. In a block that is as
// high as its widgets, they stay close together: it goes above or below what it is dropped on
function placeIn(grid: Grid, widget: GridWidget, toX: number, toY: number): Grid {
  const isClose = isTight(grid);
  const left = grid.widgets.filter(({ id }) => id !== widget.id);
  const others = isClose ? closeRows(left) : left;
  const { h: end } = endOf(others);
  const x = clamp(toX, 0, grid.w - widget.w);
  let y = clamp(toY, 0, Math.max(grid.h - widget.h, end));
  if (isClose) {
    for (const other of others.toSorted((a, b) => a.y - b.y)) {
      const isOver = x < other.x + other.w && other.x < x + widget.w && y < other.y + other.h;
      if (isOver && y >= other.y + other.h / 2) y = other.y + other.h;
    }
  }
  // Below the others first. Put in its place at once, it would be the one that has to give way
  const arranged = arrange([...others, { ...widget, x: 0, y: end }], grid.w, widget.id, { x, y });
  const placed = isClose ? closeRows(arranged) : arranged;
  const isNew = left.length === grid.widgets.length;
  const order = isNew ? [...grid.widgets, widget] : grid.widgets;
  const widgets = order.map(({ id }) => placed.find(other => other.id === id)!);
  return { ...grid, widgets, h: heightFor(grid, widgets) };
}

export const moveIn = (grid: Grid, id: string, x: number, y: number) =>
  placeIn(
    grid,
    grid.widgets.find(widget => widget.id === id)!,
    x,
    y,
  );

// Undefined when the block is too narrow for it
export const putIn = (grid: Grid, widget: GridWidget, x: number, y: number) =>
  widget.w > grid.w ? undefined : placeIn(grid, widget, x, y);

// The block shrinks to what is left, unless it was made larger than its widgets
export function takeOut(grid: Grid, id: string): Grid | undefined {
  const old = endOf(grid.widgets);
  const left = grid.widgets.filter(widget => widget.id !== id);
  if (!left.length) return;
  const isClose = { w: grid.side !== 'full' && grid.w === old.w, h: grid.h === old.h };
  const start = {
    x: isClose.w ? Math.min(...left.map(({ x }) => x)) : 0,
    y: isClose.h ? Math.min(...left.map(({ y }) => y)) : 0,
  };
  const widgets = left.map(widget => ({
    ...widget,
    x: widget.x - start.x,
    y: widget.y - start.y,
  }));
  const end = endOf(widgets);
  return { ...grid, widgets, w: isClose.w ? end.w : grid.w, h: isClose.h ? end.h : grid.h };
}

export interface Size {
  w: number;
  h: number;
}

// The block grows with it, away from the side it is at
export function resizeWidget(
  old: Grid,
  id: string,
  size: Size,
  least: Size,
  columns: number,
): Grid {
  const isMirrored = old.side === 'right';
  const grid = isMirrored ? mirror(old) : old;
  const widget = grid.widgets.find(widget => widget.id === id)!;
  // One that is smaller already can stay as it is
  const w = clamp(size.w, Math.min(least.w, widget.w), columns - widget.x);
  const h = Math.max(size.h, Math.min(least.h, widget.h));
  const canNarrow =
    grid.w === endOf(grid.widgets).w && (grid.side !== 'full' || grid.widgets.length === 1);
  const room = Math.max(grid.w, widget.x + w);
  const widgets = arrange(grid.widgets, room, id, { w, h });
  const width = canNarrow ? endOf(widgets).w : room;
  const resized = {
    ...grid,
    widgets,
    w: width,
    h: heightFor(grid, widgets),
    side: sideFor(grid.side, width, columns),
  };
  return isMirrored ? mirror(resized) : resized;
}

export type Edge = 'left' | 'right' | 'bottom';

export function resizeBlock(old: Grid, edge: Edge, size: number, columns: number): Grid {
  if (edge === 'bottom') return { ...old, h: Math.max(size, endOf(old.widgets).h) };
  const grid = edge === 'left' ? mirror(old) : old;
  const w = clamp(size, endOf(grid.widgets).w, columns);
  const side = sideFor(grid.side, w, columns, edge === 'left' ? 'right' : 'left');
  const resized = { ...grid, w, side };
  return edge === 'left' ? mirror(resized) : resized;
}

/// Places in the text

export type Gap =
  // Between two lines or blocks
  | { pos: number }
  // Inside the line that starts there. What is between `from` and `to` goes, and the marks around
  // it end above and start again below
  | { line: number; from: number; to: number; close: string; open: string };

// Not in a heading, list, quote or code
function isPlainText(state: EditorState, pos: number) {
  const { parent } = state.doc.resolve(pos);
  if (parent.type.name !== 'line') return false;
  if (parent.attrs.kind) return !isDeep(parent.attrs as Look);
  const line = lineAt(state, pos)?.line;
  return line?.kind === 'text' && !line.level;
}

export function breakLine(state: EditorState, pos: number): Gap | undefined {
  const $pos = state.doc.resolve(pos);
  if ($pos.depth !== 1 || !isPlainText(state, pos)) return;
  const text = $pos.parent.textContent;
  const at = $pos.parentOffset;
  // Only Markdown has pieces. In Docs mode the marks are in the line itself
  const found = lineAt(state, pos);
  const start = found?.run.offsets[found.index] ?? 0;
  const { pieces, source } = found?.run ?? { pieces: [], source: '' };

  const isHidden = (from: number, to: number) =>
    pieces.some(
      piece => piece.kind === 'syntax' && piece.from < start + to && start + from < piece.to,
    );
  const spaces = [...text.matchAll(/\s+/g)]
    .map(({ 0: space, index }) => ({ from: index, to: index + space.length }))
    .filter(({ from, to }) => !isHidden(from, to));
  const distance = ({ from, to }: { from: number; to: number }) => Math.max(from - at, at - to, 0);
  const edges = [
    { from: 0, to: 0 },
    { from: text.length, to: text.length },
  ];
  const { from, to } = [...edges, ...spaces].reduce((best, other) =>
    distance(other) < distance(best) ? other : best,
  );
  if (!text.slice(0, from).trim()) return { pos: $pos.before() };
  if (!text.slice(to).trim()) return { pos: $pos.after() };

  const around = pieces
    .filter(piece => INLINE.has(piece.kind) && piece.from < start + from && start + to < piece.to)
    .map(piece => {
      const before = pieces.find(({ kind, to }) => kind === 'syntax' && to === piece.from);
      const after = pieces.find(({ kind, from }) => kind === 'syntax' && from === piece.to);
      return {
        from: piece.from,
        open: before ? source.slice(before.from, before.to) : '',
        close: after ? source.slice(after.from, after.to) : '',
      };
    })
    .toSorted((a, b) => a.from - b.from);
  return {
    line: $pos.before(),
    from,
    to,
    open: around.map(({ open }) => open).join(''),
    close: around
      .toReversed()
      .map(({ close }) => close)
      .join(''),
  };
}

// What stays whole around a place: a paragraph, list, quote or block of code, a table or grid
export function wholeAt(state: EditorState, pos: number) {
  const { doc } = state;
  const $pos = doc.resolve(pos);
  const index = Math.min($pos.index(0), doc.childCount - 1);
  const start = startOf(doc, index);
  const child = doc.child(index);
  const found = child.type.name === 'line' && lineAt(state, start + 1);
  if (!found) {
    const isInGroup = (node: Node | null) =>
      !!node && (node.attrs.level > 0 || node.attrs.quotes > 0);
    let [from, to] = [start, start + child.nodeSize];
    if (!isInGroup(child)) return { start: from, end: to };
    for (let at = index - 1; isInGroup(doc.maybeChild(at)); at--) from -= doc.child(at).nodeSize;
    for (let at = index + 1; isInGroup(doc.maybeChild(at)); at++) to += doc.child(at).nodeSize;
    return { start: from, end: to };
  }
  const { lines, positions } = found.run;
  const [first, last] = groupOf(lines, found.index);
  return { start: positions[first]! - 1, end: doc.resolve(positions[last]!).after() };
}

function insertAt(state: EditorState, gap: Gap, node: Node) {
  const { tr, schema, doc } = state;
  if ('pos' in gap) return tr.insert(gap.pos, node);
  const line = doc.nodeAt(gap.line)!;
  const textOf = (text: string) => (text ? Fragment.from(schema.text(text)) : Fragment.empty);
  const { content } = line;
  return tr.replaceWith(gap.line, gap.line + line.nodeSize, [
    line.copy(content.cut(0, gap.from).append(textOf(gap.close))),
    node,
    line.copy(textOf(gap.open).append(content.cut(gap.to))),
  ]);
}

/// Changes to the document. Each is one step for undo

export const changeGrid = ({ tr, doc }: EditorState, pos: number, changes: Partial<Grid>) =>
  tr.setNodeMarkup(pos, undefined, { ...doc.nodeAt(pos)!.attrs, ...changes });

const createBlock = (
  { schema }: EditorState,
  widget: GridWidget,
  side: Side,
  columns: number,
): Node => {
  const { w, h } = widget;
  return schema.nodes.grid!.create({
    side: sideFor(side, w, columns),
    w,
    h,
    locked: false,
    widgets: [{ ...widget, x: 0, y: 0 }],
  } satisfies Grid);
};

// Below the line with the cursor, but never inside a list or code
export function addWidget(state: EditorState, widget: GridWidget, columns: number) {
  const { from } = state.selection;
  const pos = isPlainText(state, from) ? from : wholeAt(state, from).end - 1;
  const { tr, at } = addBelow(state, pos, createBlock(state, widget, 'left', columns));
  return tr.setSelection(Selection.near(tr.doc.resolve(at + 1))).scrollIntoView();
}

export function changeWidget(state: EditorState, id: string, changes: Partial<GridWidget>) {
  const found = findWidgetIn(state.doc, id);
  if (!found) return;
  const widgets = found.grid.widgets.map(widget =>
    widget.id === id ? { ...widget, ...changes } : widget,
  );
  return changeGrid(state, found.pos, { widgets });
}

export function deleteWidget(state: EditorState, id: string) {
  const found = findWidgetIn(state.doc, id);
  if (!found) return;
  const left = takeOut(found.grid, id);
  return left ? changeGrid(state, found.pos, left) : state.tr.delete(found.pos, found.pos + 1);
}

export type Drop =
  // With the block as it is after the drop
  { pos: number; grid: Grid } | { gap: Gap; side: 'left' | 'right' };

export function moveBlock(state: EditorState, pos: number, drop: Extract<Drop, { gap: Gap }>) {
  const node = state.doc.nodeAt(pos)!;
  const grid = gridOf(node);
  const side = grid.side === 'full' ? 'full' : drop.side;
  if ('pos' in drop.gap && (drop.gap.pos === pos || drop.gap.pos === pos + 1)) {
    return side === grid.side ? undefined : changeGrid(state, pos, { side });
  }
  const tr = insertAt(state, drop.gap, node.type.create({ ...grid, side }));
  const old = tr.mapping.map(pos);
  return tr.delete(old, old + 1);
}

export function moveWidget(state: EditorState, id: string, drop: Drop, columns: number) {
  const found = findWidgetIn(state.doc, id);
  if (!found) return;
  const { pos, grid, widget } = found;
  if ('grid' in drop && drop.pos === pos) {
    const isSame = JSON.stringify(drop.grid) === JSON.stringify(grid);
    return isSame ? undefined : changeGrid(state, pos, drop.grid);
  }
  if ('gap' in drop && grid.widgets.length === 1) return moveBlock(state, pos, drop);
  const tr =
    'gap' in drop
      ? insertAt(state, drop.gap, createBlock(state, widget, drop.side, columns))
      : changeGrid(state, drop.pos, drop.grid);
  // Replacing the other block does not move this one
  const old = tr.mapping.map(pos);
  const left = takeOut(grid, id);
  return left ? tr.setNodeMarkup(old, undefined, left) : tr.delete(old, old + 1);
}

// The block that Backspace at the start of a line, or Delete at its end, comes to
export function gridBeside({ selection, doc }: EditorState, isBefore: boolean) {
  const { $from, empty } = selection;
  const edge = isBefore ? 0 : $from.parent.content.size;
  if (!empty || $from.depth !== 1 || $from.parentOffset !== edge) return;
  const index = $from.index(0) + (isBefore ? -1 : 1);
  const node = doc.maybeChild(index);
  return node && isGrid(node) ? startOf(doc, index) : undefined;
}

// An empty line between a block and other text goes, and not the block
export function deleteEmptyLine({ selection, doc, tr }: EditorState) {
  const { $from } = selection;
  const next = doc.maybeChild($from.index(0) + 1);
  const isLine = $from.parent.type.name === 'line' && next?.type.name === 'line';
  if ($from.parent.content.size || !isLine) return;
  tr.delete($from.before(), $from.after());
  return tr.setSelection(Selection.near(tr.doc.resolve($from.before() + 1)));
}

// Two widgets never have the same id, also when one is a copy
export function renewIds(slice: Slice, createId: () => string) {
  const renew = (fragment: Fragment): Fragment =>
    Fragment.from(
      fragment.content.map(node => {
        if (!isGrid(node)) return node.content.size ? node.copy(renew(node.content)) : node;
        const widgets = gridOf(node).widgets.map(widget => ({ ...widget, id: createId() }));
        return node.type.create({ ...node.attrs, widgets });
      }),
    );
  return new Slice(renew(slice.content), slice.openStart, slice.openEnd);
}
