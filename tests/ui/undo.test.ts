import { redo, redoDepth, undo, undoDepth } from 'prosekit/pm/history';
import type { EditorState } from 'prosekit/pm/state';
import { expect, test } from 'vite-plus/test';
import { createDocumentEditor } from '#ui/src/data/editor.ts';
import { readUndo, restoreUndo } from '#ui/src/data/undo.ts';

const open = (text = 'one') =>
  createDocumentEditor({
    type: 'doc',
    content: [{ type: 'line', content: [{ type: 'text', text }] }],
  }).state;

// Each time later than the last, so every one is an undo of its own
let time = 1_000_000;
const type = (state: EditorState, text: string) =>
  state.apply(state.tr.insertText(text, state.doc.content.size - 1).setTime((time += 10_000)));

function run(state: EditorState, command: typeof undo) {
  let next = state;
  command(state, tr => (next = state.apply(tr)));
  return next;
}

// As a reload does: through JSON, into a new editor with the document as it was saved
const reload = (state: EditorState) =>
  restoreUndo(
    createDocumentEditor(state.doc.toJSON()).state,
    JSON.parse(JSON.stringify(readUndo(state))),
  );

test('undo and redo work after a reload', () => {
  let state = reload(run(type(type(type(open(), ' two'), ' three'), ' four'), undo));
  expect(state.doc.textContent).toBe('one two three');
  expect([undoDepth(state), redoDepth(state)]).toEqual([2, 1]);
  expect(run(state, redo).doc.textContent).toBe('one two three four');
  state = run(run(state, undo), undo);
  expect(state.doc.textContent).toBe('one');
  expect(redoDepth(reload(state))).toBe(3);
});

test('typing after an undo forgets what was undone', () => {
  const state = reload(type(run(type(open(), ' two'), undo), ' three'));
  expect([undoDepth(state), redoDepth(state)]).toEqual([1, 0]);
  expect(run(state, undo).doc.textContent).toBe('one');
});

test('changes in quick succession stay one undo', () => {
  let state = open();
  for (const letter of ' two') {
    state = state.apply(state.tr.insertText(letter, state.doc.content.size - 1).setTime(time));
  }
  expect(undoDepth(reload(state))).toBe(1);
});

test('only the last 200 are kept', () => {
  let state = open();
  for (let index = 0; index < 210; index++) state = type(state, '.');
  state = reload(state);
  expect(undoDepth(state)).toBe(200);
  for (let index = 0; index < 200; index++) state = run(state, undo);
  expect(state.doc.textContent).toBe('one..........');
});

test('nothing is restored into a document that was changed elsewhere', () => {
  const other = open('something else');
  expect(restoreUndo(other, readUndo(type(open(), ' two')))).toBe(other);
  expect(restoreUndo(other, { base: { type: 'gone' }, done: [], undone: [] })).toBe(other);
});
