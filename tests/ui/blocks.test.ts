import { type EditorState, TextSelection, type Transaction } from 'prosekit/pm/state';
import { expect, test } from 'vite-plus/test';
import { addDivider, addTable, deleteTableBefore, moveTable } from '#ui/src/data/blocks.ts';
import { addLink, createDocumentEditor, wrap } from '#ui/src/data/editor.ts';

const open = (...lines: string[]) =>
  createDocumentEditor({
    type: 'doc',
    content: lines.map(text => ({
      type: 'line',
      ...(text && { content: [{ type: 'text', text }] }),
    })),
  }).state;

// The place of `text`, or right after it
function find(state: EditorState, text: string, isAfter = false) {
  let at = 1;
  state.doc.descendants((node, pos) => {
    const found = node.isText ? node.text!.indexOf(text) : -1;
    if (found >= 0) at = pos + found + (isAfter ? text.length : 0);
  });
  return at;
}

const choose = (state: EditorState, from: number, to = from) =>
  state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));

// Each line as its text, and a table as its name
function show(state: EditorState, tr?: Transaction) {
  const { doc } = tr ? state.apply(tr) : state;
  doc.check();
  return doc.children.map(block => (block.type.name === 'table' ? 'table' : block.textContent));
}

const withTable = (...lines: string[]) => {
  const state = open(...lines);
  return state.apply(addTable(choose(state, 1)));
};

test('a table goes below the line with the cursor, or in place of an empty one', () => {
  const state = withTable('a', 'b');
  expect(show(state)).toEqual(['a', 'table', 'b']);
  // The cursor is in it, ready to type
  expect(state.selection.$from.node(1).type.name).toBe('table');
  expect(show(withTable('', 'b'))).toEqual(['', 'table', 'b']);
});

test('there is always a line above, below and between tables', () => {
  const one = withTable('');
  expect(show(one)).toEqual(['', 'table', '']);
  expect(show(one.apply(addTable(one)))).toEqual(['', 'table', '', 'table', '']);
});

test('a table moves to between any lines, and not onto its own place', () => {
  const state = withTable('a', 'b', 'c');
  expect(show(state, moveTable(state, 1, 4))).toEqual(['a', 'b', 'c', 'table', '']);
  expect(show(state, moveTable(state, 1, 3))).toEqual(['a', 'b', 'table', 'c']);
  expect(show(state, moveTable(state, 1, 0))).toEqual(['', 'table', 'a', 'b', 'c']);
  expect(moveTable(state, 1, 1)).toBeUndefined();
  expect(moveTable(state, 1, 2)).toBeUndefined();
});

test('Backspace after a table deletes the table', () => {
  const table = withTable('a', 'b');
  const state = choose(table, find(table, 'b'));
  expect(show(state, deleteTableBefore(state))).toEqual(['a', 'b']);
  const first = choose(state, 1);
  expect(deleteTableBefore(first)).toBeUndefined();
});

test('a divider goes below the line, with a line to type on after it', () => {
  const state = open('a', 'b');
  expect(show(state, addDivider(state, 1))).toEqual(['a', '---', 'b']);
  expect(show(state, addDivider(state, find(state, 'b')))).toEqual(['a', 'b', '---', '']);
});

test('bold goes around what is chosen, on each line, and off again', () => {
  const start = open('some words', '', '- more', '**done**');
  let state = choose(start, find(start, 'words'), find(start, '**done**', true));
  state = state.apply(wrap(state, 'bold')!);
  expect(show(state)).toEqual(['some **words**', '', '- **more**', '**done**']);
  expect(show(state, wrap(state, 'bold'))).toEqual(['some words', '', '- more', 'done']);
});

test('with nothing chosen, the cursor goes between the characters', () => {
  const start = open('a ');
  let state = choose(start, 3);
  state = state.apply(wrap(state, 'bold')!);
  expect(show(state)).toEqual(['a ****']);
  expect(state.selection.from).toBe(5);
  expect(show(state, wrap(state, 'bold'))).toEqual(['a ']);
});

test('a link keeps the text, and the cursor goes where the address is typed', () => {
  const start = open('see this');
  let state = choose(start, find(start, 'this'), find(start, 'this', true));
  state = state.apply(addLink(state)!);
  expect(show(state, state.tr.insertText('x.org'))).toEqual(['see [this](x.org)']);
});
