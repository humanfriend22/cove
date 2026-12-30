// What both modes of a document's editor share
import {
  defineBaseCommands,
  defineBaseKeymap,
  defineHistory,
  defineKeymap,
  defineNodeSpec,
  definePlugin,
  Priority,
  union,
  withPriority,
} from 'prosekit/core';
import { defineGapCursor } from 'prosekit/extensions/gap-cursor';
import { definePlaceholder } from 'prosekit/extensions/placeholder';
import { defineTable, deleteTable, isCellSelection } from 'prosekit/extensions/table';
import { defineText } from 'prosekit/extensions/text';
import { defineVirtualSelection } from 'prosekit/extensions/virtual-selection';
import { chainCommands } from 'prosekit/pm/commands';
import { Fragment, type ResolvedPos, Slice } from 'prosekit/pm/model';
import {
  type Command,
  type EditorState,
  Plugin,
  Selection,
  type Transaction,
} from 'prosekit/pm/state';
import type { EditorView } from 'prosekit/pm/view';
import { createLineKeeper, deleteTableBefore } from './blocks.ts';
import { defineGrid, deleteEmptyLine, gridBeside, renewIds } from './grid.ts';
import { createId } from './settings.ts';
import { createUndoLog } from './undo.ts';

// A document is one text, line by line, with tables and grid blocks in between
export const defineCells = (text: string) =>
  union(
    defineNodeSpec({ name: 'doc', content: `(${text} | table | grid)+`, topNode: true }),
    defineTable(),
    defineGrid(),
    defineNodeSpec({ name: 'tableCell', content: `(${text})+` }),
    defineNodeSpec({ name: 'tableHeaderCell', content: `(${text})+` }),
  );

export const goToCell =
  (isBack: boolean): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    if ($from.depth < 4) return false;
    // Past the whole cell, which can have more lines
    const edge = state.doc.resolve(isBack ? $from.before(-1) : $from.after(-1));
    const next = Selection.findFrom(edge, isBack ? -1 : 1, true);
    // Past the last cell, the browser goes on to what is after the text
    if (!next || next.$from.depth < 4 || next.$from.before(1) !== $from.before(1)) return false;
    dispatch?.(state.tr.setSelection(next).scrollIntoView());
    return true;
  };

// After the last cell, to the line below the table
export const goOnInTable: Command = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.depth < 4) return false;
  if (goToCell(false)(state, dispatch)) return true;
  const below = Selection.near(state.doc.resolve($from.after(1)));
  dispatch?.(state.tr.setSelection(below).scrollIntoView());
  return true;
};

// Otherwise only the text in the cells is deleted
const deleteWholeTable: Command = (state, dispatch) => {
  const { selection } = state;
  if (!isCellSelection(selection)) return false;
  return selection.isRowSelection() && selection.isColSelection() && deleteTable(state, dispatch);
};

export const run =
  (change: (state: EditorState) => Transaction | undefined): Command =>
  (state, dispatch) => {
    const tr = change(state);
    if (tr) dispatch?.(tr);
    return !!tr;
  };

// A widget is not deleted by the same key at once: it is chosen first, and there the key deletes
// it. In a locked block nothing can be chosen
const goToWidget =
  (isBefore: boolean): Command =>
  (state, dispatch, view) => {
    const pos = gridBeside(state, isBefore);
    if (pos === undefined) return false;
    const tr = isBefore ? deleteEmptyLine(state) : undefined;
    if (tr) dispatch?.(tr);
    else if (view) {
      const block = view.nodeDOM(pos) as HTMLElement;
      const widgets = block.querySelectorAll<HTMLElement>('.grid-item[tabindex]');
      widgets[isBefore ? widgets.length - 1 : 0]?.focus();
    }
    return true;
  };

export const isOwn = (html: string) => html.includes('data-pm-slice');

// Each line of what is pasted is a line, also an empty one
export function toLines(text: string, { parent }: ResolvedPos) {
  const { schema } = parent.type;
  const lines = text
    .split(/\r\n?|\n/)
    .map(line => schema.nodes.line!.create(null, line ? schema.text(line) : null));
  return new Slice(Fragment.from(lines), 1, 1);
}

interface Shared {
  isEmpty: (state: EditorState) => boolean;
  copyText: (content: Fragment) => string;
  parseText: (text: string, place: ResolvedPos) => Slice;
}

export const defineShared = ({ isEmpty, copyText, parseText }: Shared) =>
  union(
    defineText(),
    defineBaseKeymap({ preferBlockSelection: false }),
    defineBaseCommands(),
    defineHistory(),
    defineGapCursor(),
    defineVirtualSelection(),
    definePlaceholder({ placeholder: 'Write something', strategy: isEmpty }),
    withPriority(
      defineKeymap({
        Backspace: chainCommands(deleteWholeTable, run(deleteTableBefore), goToWidget(true)),
        Delete: chainCommands(deleteWholeTable, goToWidget(false)),
      }),
      Priority.high,
    ),
    withPriority(
      definePlugin(() => createUndoLog()),
      Priority.lowest,
    ),
    definePlugin(createLineKeeper()),
    definePlugin(
      new Plugin({
        props: {
          transformPasted: slice => renewIds(slice, createId),
          clipboardTextParser: parseText,
          clipboardTextSerializer: ({ content }) => copyText(content),
        },
      }),
    ),
  );

export function isInTable({ state }: { state: EditorState }) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'table') return true;
  }
  return false;
}

// For a click beside or below the text: the cursor goes to the nearest place in it
export function clickNear({ view }: { view: EditorView }, x: number, y: number) {
  const { left, right, top, bottom } = view.dom.getBoundingClientRect();
  const found = view.posAtCoords({
    left: Math.min(Math.max(x, left + 1), right - 1),
    top: Math.min(Math.max(y, top + 1), bottom - 1),
  });
  const { doc, tr } = view.state;
  const isBelow = y > bottom;
  const selection =
    found && !isBelow ? Selection.near(doc.resolve(found.pos)) : Selection.atEnd(doc);
  view.dispatch(tr.setSelection(selection));
  view.focus();
}

// Only a page on https, or on this computer, may read the clipboard
export const canPaste = () => !!navigator.clipboard?.read;

// As a paste with the keys, so that it goes the same way
export async function paste({ view }: { view: EditorView }) {
  const clipboardData = new DataTransfer();
  for (const item of await navigator.clipboard.read()) {
    for (const type of ['text/html', 'text/plain']) {
      if (item.types.includes(type)) {
        clipboardData.setData(type, await (await item.getType(type)).text());
      }
    }
  }
  const options = { clipboardData, bubbles: true, cancelable: true };
  view.dom.dispatchEvent(new ClipboardEvent('paste', options));
}
