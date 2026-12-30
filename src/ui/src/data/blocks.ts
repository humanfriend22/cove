// What is in a document: lines of text, and tables and grid blocks between them
import type { Node, Schema } from 'prosekit/pm/model';
import { type EditorState, Plugin, Selection, type Transaction } from 'prosekit/pm/state';

function createTable({ nodes }: Schema): Node {
  const { line, table, tableRow, tableHeaderCell, tableCell } = nodes;
  const row = (cell: typeof tableCell) =>
    tableRow!.create(
      null,
      Array.from({ length: 3 }, () => cell!.create(null, line!.create())),
    );
  return table!.create(null, [row(tableHeaderCell), row(tableCell), row(tableCell)]);
}

export function startOf(doc: Node, index: number) {
  let start = 0;
  for (let before = 0; before < index; before++) start += doc.child(before).nodeSize;
  return start;
}

const isLine = (node: Node) => node.type.name === 'line';
// In Docs mode, a line that is part of a list or quote is more than an empty place
const isEmptyLine = ({ type, content, attrs }: Node) =>
  type.name === 'line' && !content.size && !attrs.level && !attrs.quotes;
const isTable = (node: Node | null | undefined) => node?.type.name === 'table';

// The table with the cursor, as its number in the document
export function currentTable({ doc, selection }: EditorState) {
  const index = selection.$from.index(0);
  return isTable(doc.maybeChild(index)) ? index : undefined;
}

const withCursorAt = (tr: Transaction, start: number) =>
  tr.setSelection(Selection.near(tr.doc.resolve(start + 1))).scrollIntoView();

// Below the line at `pos`, or in place of an empty one. From inside a table, below that
export function addBelow(state: EditorState, pos: number, node: Node) {
  const $pos = state.doc.resolve(pos);
  const index = Math.min($pos.index(0), state.doc.childCount - 1);
  const start = startOf(state.doc, index);
  const child = state.doc.child(index);
  const { nodeSize } = child;
  const at = isEmptyLine(child) ? start : start + nodeSize;
  return { tr: state.tr.replaceWith(at, start + nodeSize, node), at };
}

export function addTable(state: EditorState) {
  const { tr, at } = addBelow(state, state.selection.from, createTable(state.schema));
  return withCursorAt(tr, at);
}

export function addDivider(state: EditorState, pos: number) {
  const { line, divider: own } = state.schema.nodes;
  const divider = own?.create() ?? line!.create(null, state.schema.text('---'));
  const { tr, at } = addBelow(state, pos, divider);
  // The cursor below it, so that the divider is seen
  const after = at + divider.nodeSize;
  if (tr.doc.resolve(after).nodeAfter?.type !== line) tr.insert(after, line!.create());
  return withCursorAt(tr, after);
}

// `gap` counts the places between lines and tables, from 0 above the first one
export function moveTable(state: EditorState, index: number, gap: number) {
  if (gap === index || gap === index + 1) return;
  const { doc, tr } = state;
  const table = doc.child(index);
  const start = startOf(doc, index);
  tr.delete(start, start + table.nodeSize);
  const at = startOf(doc, gap) - (gap > index ? table.nodeSize : 0);
  return withCursorAt(tr.insert(at, table), at);
}

export function deleteTable(state: EditorState, index: number) {
  const start = startOf(state.doc, index);
  const tr = state.tr.delete(start, start + state.doc.child(index).nodeSize);
  return tr.setSelection(Selection.near(tr.doc.resolve(start))).scrollIntoView();
}

// Backspace at the start of the line after a table
export function deleteTableBefore(state: EditorState) {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth !== 1 || $from.parentOffset > 0) return;
  const index = $from.index(0) - 1;
  return index >= 0 && isTable(state.doc.child(index)) ? deleteTable(state, index) : undefined;
}

// There is always a line to type on above, below and between tables and grid blocks, and at the end
export const createLineKeeper = () =>
  new Plugin({
    appendTransaction(transactions, _before, { doc, tr, schema }) {
      if (!transactions.some(({ docChanged }) => docChanged)) return;
      const isIsland = (node: Node | null) => !!node && ['table', 'grid'].includes(node.type.name);
      const places: number[] = [];
      let start = 0;
      for (let index = 0; index <= doc.childCount; index++) {
        const [above, below] = [doc.maybeChild(index - 1), doc.maybeChild(index)];
        const isNeeded = isIsland(above) || isIsland(below) || !below;
        if (isNeeded && ![above, below].some(node => node && isLine(node))) places.push(start);
        start += below?.nodeSize ?? 0;
      }
      for (const place of places.toReversed()) tr.insert(place, schema.nodes.line!.create());
      return places.length ? tr : undefined;
    },
  });
