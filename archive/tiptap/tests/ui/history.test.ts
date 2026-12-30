import { history, redo, undo } from '@tiptap/pm/history';
import { Schema } from '@tiptap/pm/model';
import { type Command, EditorState, type Transaction } from '@tiptap/pm/state';
import { expect, test } from 'vite-plus/test';
import { record, restore, type History } from '#ui/src/data/history.ts';

const schema = new Schema({
  nodes: { doc: { content: 'paragraph+' }, paragraph: { content: 'text*' }, text: {} },
});
const empty = { type: 'doc', content: [{ type: 'paragraph' }] };

// An editor that records what happens to it, with a second between changes
function setup() {
  let state = EditorState.create({ doc: schema.nodeFromJSON(empty), plugins: [history()] });
  let saved: History = { base: empty, entries: [] };
  let time = 0;
  const apply = (transaction: Transaction) => {
    transaction.setTime((time += 1000));
    saved = record(saved, [transaction], schema);
    state = state.apply(transaction);
  };
  return {
    type: (text: string) => apply(state.tr.insertText(text, state.doc.content.size - 1)),
    run: (command: Command) => void command(state, apply),
    text: () => state.doc.textContent,
    json: () => state.doc.toJSON() as Record<string, unknown>,
    saved: () => JSON.parse(JSON.stringify(saved)) as History,
  };
}

function reopen(saved: History, content: Record<string, unknown>) {
  const restored = restore(saved, content, schema);
  let { state } = restored;
  const run = (command: Command) => {
    command(state, transaction => (state = state.apply(transaction)));
    return state.doc.textContent;
  };
  return { ...restored, run };
}

test('undo works after reopening', () => {
  const editor = setup();
  editor.type('one');
  editor.type(' two');
  const again = reopen(editor.saved(), editor.json());
  expect(again.state.doc.textContent).toBe('one two');
  expect(again.run(undo)).toBe('one');
  expect(again.run(undo)).toBe('');
});

test('what was undone stays undone, and can be redone', () => {
  const editor = setup();
  editor.type('one');
  editor.type(' two');
  editor.run(undo);
  const again = reopen(editor.saved(), editor.json());
  expect(again.state.doc.textContent).toBe('one');
  expect(again.run(redo)).toBe('one two');
});

test('only the newest 200 changes are kept', () => {
  const editor = setup();
  for (let index = 0; index < 205; index++) editor.type('a');
  const saved = editor.saved();
  expect(saved.entries).toHaveLength(200);
  expect(reopen(saved, editor.json()).history.entries).toHaveLength(200);
});

test('content that was changed somewhere else starts an empty history', () => {
  const editor = setup();
  editor.type('one');
  const other = { type: 'doc', content: [{ type: 'paragraph' }] };
  const again = reopen(editor.saved(), other);
  expect(again.history).toEqual({ base: other, entries: [] });
  expect(again.run(undo)).toBe('');
});

test('a history that cannot be read starts an empty one', () => {
  const broken = { base: empty, entries: [{ time: 0, steps: [{ stepType: 'nope' }] }] };
  expect(restore(broken, empty, schema).history.entries).toEqual([]);
});
