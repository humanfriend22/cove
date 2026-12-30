import { type EditorState, TextSelection, type Transaction } from 'prosekit/pm/state';
import { expect, test } from 'vite-plus/test';
import { addDivider } from '#ui/src/data/blocks.ts';
import * as keys from '#ui/src/data/docsKeys.ts';
import { contentOf, createDocumentEditor } from '#ui/src/data/editor.ts';
import { breakLine, wholeAt } from '#ui/src/data/grid.ts';

const toLines = (source: string) =>
  source
    .split('\n')
    .map(text => ({ type: 'line', ...(text && { content: [{ type: 'text', text }] }) }));

const inHeader = (source: string) => [
  { type: 'line' },
  {
    type: 'table',
    content: [
      { type: 'tableRow', content: [{ type: 'tableHeaderCell', content: toLines(source) }] },
    ],
  },
  { type: 'line' },
];

// From Markdown, where "¦" is the cursor, or both ends of what is chosen
function open(source: string, wrap: (source: string) => object[] = toLines) {
  let { state } = createDocumentEditor({ type: 'doc', content: wrap(source) }, 'docs');
  const places: number[] = [];
  for (;;) {
    let at = -1;
    state.doc.descendants((node, pos) => {
      const found = node.text?.indexOf('¦') ?? -1;
      if (found >= 0 && at < 0) at = pos + found;
    });
    if (at < 0) break;
    places.push(at);
    state = state.apply(state.tr.delete(at, at + 1));
  }
  const [from = 1, to = from] = places;
  return state.apply(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
}

const save = (state: EditorState) => {
  const { content } = contentOf(state) as { content: { content?: { text: string }[] }[] };
  return content.map(({ content = [] }) => content.map(({ text }) => text).join('')).join('\n');
};

type Work = (state: EditorState) => Transaction | undefined;

// As Markdown again, with the cursor as "¦"
function change(source: string, ...works: Work[]) {
  let state = open(source);
  for (const work of works) {
    const tr = work(state);
    if (!tr) return undefined;
    state = state.apply(tr);
  }
  state.doc.check();
  return save(state.apply(state.tr.insertText('¦', state.selection.head)));
}

const enter: Work = state => keys.addLine(state);
const type =
  (text: string): Work =>
  state =>
    state.tr.insertText(text);

test('Enter goes on with a list, and leaves it on an empty item', () => {
  expect(change('- a¦', enter)).toBe('- a\n- ¦');
  expect(change('3. a¦b\n4. c', enter)).toBe('3. a\n4. ¦b\n5. c');
  expect(change('- [x] a¦', enter)).toBe('- [x] a\n- [ ] ¦');
  expect(change('- a\n  - b¦', enter, enter)).toBe('- a\n  - b\n- ¦');
  expect(change('- a¦', enter, enter)).toBe('- a\n¦');
  expect(change('> a¦', enter, enter)).toBe('> a\n¦');
});

test('Enter after a heading goes to normal text, and keeps marks', () => {
  expect(change('# a¦', enter)).toBe('# a\n¦');
  expect(change('# a¦b', enter)).toBe('# a\n# ¦b');
  expect(change('# ¦a', enter)).toBe('\n# ¦a');
  expect(change('**a¦**', enter, type('b'))).toBe('**a**\n**b¦**');
});

test('Shift and Enter stay in the item', () => {
  expect(change('- a¦\n- b', state => keys.addLine(state, true), type('c'))).toBe('- a\n  c¦\n- b');
});

test('Enter in code adds a line, and the third one leaves it', () => {
  expect(change('```\n  a¦\n```', enter)).toBe('```\n  a\n  ¦\n```\n');
  expect(change('```\na¦\n```\nb', enter, enter)).toBe('```\na\n\n¦\n```\nb');
  expect(change('```\na¦\n```\nb', enter, enter, enter)).toBe('```\na\n```\n¦\nb');
});

test('Backspace takes away what a line is', () => {
  expect(change('# ¦a', keys.deleteAtStart)).toBe('¦a');
  expect(change('- ¦a', keys.deleteAtStart)).toBe('¦a');
  expect(change('> > ¦a', keys.deleteAtStart)).toBe('> ¦a');
  expect(change('1. a\n2. ¦b\n3. c', keys.deleteAtStart, keys.deleteAtStart)).toBe(
    '1. a\n¦b\n1. c',
  );
  expect(change('```\n¦a\nb\n```', keys.deleteAtStart)).toBe('¦a\nb\n');
  expect(change('a\n---\n¦b', keys.deleteAtStart)).toBe('a\n¦b');
  expect(change('```\na\n```\n¦b', keys.deleteAtStart)).toBe('```\na¦\n```\nb');
  expect(change('a\n¦b', keys.deleteAtStart)).toBeUndefined();
});

test('Delete does not join text with code or a divider', () => {
  expect(change('a¦\n---\nb', keys.deleteAtEnd)).toBe('a¦\nb');
  expect(change('a¦\n```\nb\n```', keys.deleteAtEnd)).toBe('a\n```\n¦b\n```\n');
  expect(change('a¦\nb', keys.deleteAtEnd)).toBeUndefined();
});

test('code that is joined with a line becomes lines', () => {
  expect(change('a¦b\n```\nc¦d\ne\n```', state => state.tr.deleteSelection())).toBe('a¦d\ne\n');
});

test('Tab moves items deeper, and numbers follow', () => {
  const deeper: Work = state => keys.indent(state, false);
  const back: Work = state => keys.indent(state, true);
  expect(change('1. a\n2. ¦b\n3. c', deeper)).toBe('1. a\n   1. ¦b\n2. c');
  expect(change('1. a\n2. ¦b\n3. c', deeper, deeper)).toBe('1. a\n   1. ¦b\n2. c');
  expect(change('- a\n  - ¦b\n    - c', back)).toBe('- a\n- ¦b\n  - c');
  expect(change('¦a', deeper)).toBeUndefined();
});

test('a list starts with its sign and a space', () => {
  const space: Work[] = [type(' '), state => keys.startList(state, 1)];
  expect(change('\\-¦', ...space)).toBe('- ¦');
  expect(change('1.¦', ...space)).toBe('1. ¦');
  expect(change('[]¦', ...space)).toBe('- [ ] ¦');
  expect(change('\\*¦', ...space)).toBeUndefined();
  expect(change('a -¦', ...space)).toBeUndefined();
});

test('buttons turn lists and styles on and off', () => {
  const list =
    (name: 'bullet' | 'number' | 'task'): Work =>
    state =>
      keys.toggleList(state, name);
  const style =
    (name: keys.Style): Work =>
    state =>
      keys.setStyle(state, name);
  expect(change('¦a\nb¦', list('number'))).toBe('1. a\n2. b¦');
  expect(change('- ¦a\n- b¦', list('bullet'))).toBe('a\nb¦');
  expect(change('- ¦a\n- b¦', list('task'))).toBe('- [ ] a\n- [ ] b¦');
  expect(change('> a¦', style('h2'))).toBe('## a¦');
  expect(change('- [ ] a¦', style('h1'))).toBe('# a¦');
  expect(change('a¦', style('quote'))).toBe('> a¦');
  expect(change('**a**¦b\nc¦d', style('code'))).toBe('```\nab\nc¦d\n```\n');
  expect(change('```\na\nb¦c\n```', style('text'))).toBe('a\nb¦c\n');
  expect(change('a¦', style('text'))).toBeUndefined();
});

test('marks go on and off, and show in the toolbar', () => {
  const bold: Work = state => keys.toggleMark(state, 'bold');
  expect(change('¦a **b**¦', bold)).toBe('**a b¦**');
  expect(change('**¦a¦ b**', bold)).toBe('a¦ **b**');
  expect(keys.hasMark(open('¦a **b**¦'), 'bold')).toBe(false);
  expect(keys.hasMark(open('a **¦b¦**'), 'bold')).toBe(true);
  expect(keys.currentStyle(open('- a¦'))).toEqual({ style: 'text', list: 'bullet' });
});

test('Escape goes after marks, or else below', () => {
  expect(change('**a¦b** c', keys.leaveFormatting, type('d'))).toBe('**ab**d¦ c');
  expect(change('- a¦\n- b\nc', keys.leaveFormatting)).toBe('- a\n- b\n¦c');
  expect(change('```\na¦\n```', keys.leaveFormatting)).toBe('```\na\n```\n¦');
  expect(change('- a\n- ¦', keys.leaveFormatting)).toBe('- a\n¦');
  expect(change('a¦', keys.leaveFormatting)).toBeUndefined();
});

test('addresses become links when they are typed', () => {
  const link: Work = state => {
    const { tr } = state;
    keys.linkBefore(tr, state.selection.from);
    return tr;
  };
  expect(change('see https\\://x.org/a.¦', link, type(' '))).toBe('see https://x.org/a. ¦');
  expect(keys.findAddress('www.x.org,')).toEqual({
    text: 'www.x.org',
    href: 'http://www.x.org',
    index: 0,
  });
  expect(keys.findAddress('a@b.co')?.href).toBe('mailto:a@b.co');
  expect(keys.findAddress('a.b')).toBeUndefined();
});

test('a link is put on what is chosen, changed and removed', () => {
  const set =
    (address: string): Work =>
    state =>
      keys.setLink(state, address);
  expect(change('¦a¦ b', set('https://x.org'))).toBe('[a](https://x.org)¦ b');
  expect(change('[a¦b](https://x.org)', set('https://y.org'))).toContain('(https://y.org)');
  expect(change('[a¦b](https://x.org)', set(''))).toBe('a¦b');
  expect(change('¦', set('https://x.org'), type(' '))).toBe('https://x.org ¦');
});

test('a header starts bold', () => {
  const state = open('¦', inHeader);
  expect(state.apply(keys.typeInHeader(state, 'a')!).doc.textContent).toBe('a');
  expect(keys.hasMark(state.apply(keys.typeInHeader(state, 'a')!), 'bold')).toBe(true);
  expect(keys.typeInHeader(state.apply(state.tr.setStoredMarks([])), 'a')).toBeUndefined();
});

test('a widget splits text between words, and lists stay whole', () => {
  const state = open('a **b ¦c** d\n- e\n- f');
  expect(breakLine(state, state.selection.from)).toMatchObject({ line: 0, from: 3, to: 4 });
  const list = state.doc.child(0).nodeSize;
  expect(wholeAt(state, list + 1)).toEqual({ start: list, end: state.doc.content.size });
  expect(breakLine(state, list + 1)).toBeUndefined();
});

test('a divider goes below, with a line after it', () => {
  expect(change('a¦', state => addDivider(state, state.selection.from))).toBe('a\n---\n¦');
});
