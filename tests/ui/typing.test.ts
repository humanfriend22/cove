import type { EditorState, Transaction } from 'prosekit/pm/state';
import { TextSelection } from 'prosekit/pm/state';
import { expect, test } from 'vite-plus/test';
import { createDocumentEditor } from '#ui/src/data/editor.ts';
import {
  addCodeLine,
  clearHeader,
  leaveFormatting,
  typeCodeEnd,
  typeInHeader,
} from '#ui/src/data/typing.ts';

const toLines = (text: string) =>
  text
    .split('\n')
    .map(line => ({ type: 'line', ...(line && { content: [{ type: 'text', text: line }] }) }));

const inHeader = (text: string) => [
  {
    type: 'table',
    content: [{ type: 'tableRow', content: [{ type: 'tableHeaderCell', content: toLines(text) }] }],
  },
];

// "|" is the cursor
function change(
  marked: string,
  work: (state: EditorState) => Transaction | undefined,
  wrap: (text: string) => object[] = toLines,
) {
  const content = { type: 'doc', content: wrap(marked) } as Parameters<
    typeof createDocumentEditor
  >[0];
  const { state } = createDocumentEditor(content);
  let cursor = 0;
  state.doc.descendants((node, pos) => {
    if (node.isText && node.text!.includes('|')) cursor = pos + node.text!.indexOf('|');
  });
  const tr = state.tr.delete(cursor, cursor + 1);
  const ready = state.apply(tr.setSelection(TextSelection.create(tr.doc, cursor)));
  const done = work(ready);
  if (!done) return undefined;
  const after = ready.apply(done);
  const { doc, selection } = after.apply(after.tr.insertText('|'));
  expect(selection.empty).toBe(true);
  return doc.textBetween(0, doc.content.size, '\n');
}

test('Enter after the first line of code also ends the code', () => {
  expect(change('```js|\na', addCodeLine)).toBe('```js\n|\n```\na');
  expect(change('> ```|', addCodeLine)).toBe('> ```\n> |\n> ```');
  expect(change('- ```|', addCodeLine)).toBe('- ```\n  |\n  ```');
  // It took the first line of the code below as its end
  expect(change('```|\n\n```\nb\n```', addCodeLine)).toBe('```\n|\n```\n\n```\nb\n```');
});

test('Enter in code that has an end adds only a line, as deep as the one above', () => {
  expect(change('```|\na\n```', addCodeLine)).toBe('```\n|\na\n```');
  expect(change('```\n  a|b\n```', addCodeLine)).toBe('```\n  a\n  |b\n```');
  expect(change('```\na\n```|', addCodeLine)).toBeUndefined();
  expect(change('a|', addCodeLine)).toBeUndefined();
});

const tick = (state: EditorState) => typeCodeEnd(state, '`');

test('typing the end of code goes to the end that is there', () => {
  expect(change('```\na\n``|\n```', tick)).toBe('```\na\n```|');
  expect(change('```\na``|\n```', tick)).toBe('```\na\n```|');
  expect(change('```\n`|\n```', tick)).toBeUndefined();
  expect(change('```\n``|\nb\n```', tick)).toBeUndefined();
});

test('Escape goes after bold and the like', () => {
  expect(change('a **b|c** d', leaveFormatting)).toBe('a **bc**| d');
  expect(change('***b|***', leaveFormatting)).toBe('***b***|');
  expect(change('x\n`b|`', leaveFormatting)).toBe('x\n`b`|');
  expect(change('a| **b**', leaveFormatting)).toBeUndefined();
});

test('Escape goes below code, lists, quotes and headings', () => {
  expect(change('```\na|\n```\nb', leaveFormatting)).toBe('```\na\n```\n|b');
  expect(change('```\na|\n```', leaveFormatting)).toBe('```\na\n```\n|');
  expect(change('```\na|', leaveFormatting)).toBe('```\na\n```\n|');
  expect(change('```|', leaveFormatting)).toBe('```\n```\n|');
  expect(change('- a|\n- b\nc', leaveFormatting)).toBe('- a\n- b\n|c');
  expect(change('- a\n- |', leaveFormatting)).toBe('- a\n|');
  expect(change('> a|\n# b', leaveFormatting)).toBe('> a\n|\n# b');
  expect(change('# a|', leaveFormatting)).toBe('# a\n|');
});

test('a header starts bold, as Markdown', () => {
  const type = (text: string) => (state: EditorState) => typeInHeader(state, text);
  expect(change('|', type('a'), inHeader)).toContain('**a|**');
  expect(change('|', type('*'), inHeader)).toBeUndefined();
  expect(change('b|', type('a'), inHeader)).toBeUndefined();
  expect(change('|', type('a'))).toBeUndefined();
  expect(change('**|**', clearHeader, inHeader)?.trim()).toBe('|');
});
