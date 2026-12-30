import { type EditorState, TextSelection, type Transaction } from 'prosekit/pm/state';
import { expect, test } from 'vite-plus/test';
import { createDocumentEditor } from '#ui/src/data/editor.ts';
import {
  addWidget,
  breakLine,
  changeWidget,
  deleteEmptyLine,
  deleteWidget,
  type Grid,
  gridBeside,
  gridOf,
  type GridWidget,
  listGrids,
  moveIn,
  moveWidget,
  putIn,
  resizeBlock,
  resizeWidget,
  type Side,
  takeOut,
  wholeAt,
} from '#ui/src/data/grid.ts';

const widget = (id: string, x: number, y: number, w: number, h: number): GridWidget => ({
  id,
  plugin: 'demo',
  type: 'recent',
  label: null,
  settings: {},
  x,
  y,
  w,
  h,
});
const block = (side: Side, w: number, h: number, ...widgets: GridWidget[]): Grid => ({
  side,
  w,
  h,
  locked: false,
  widgets,
});
const places = ({ widgets }: Grid) => widgets.map(({ id, x, y, w, h }) => [id, x, y, w, h].join());

const COLUMNS = 16;
const one = { w: 1, h: 1 };

// A block is a grid, and any other text a line
const open = (...parts: (string | Grid)[]) =>
  createDocumentEditor({
    type: 'doc',
    content: parts.map(part =>
      typeof part === 'string'
        ? { type: 'line', ...(part && { content: [{ type: 'text', text: part }] }) }
        : { type: 'grid', attrs: part },
    ),
  }).state;

function show(state: EditorState, tr?: Transaction) {
  const { doc } = tr ? state.apply(tr) : state;
  doc.check();
  return doc.children.map(node =>
    node.type.name === 'grid'
      ? `[${gridOf(node).side} ${places(gridOf(node)).join(' ')}]`
      : node.textContent,
  );
}

const placeOf = (state: EditorState, text: string) => {
  let found = 0;
  state.doc.descendants((node, pos) => {
    if (node.isText && node.text!.includes(text)) found = pos + node.text!.indexOf(text);
  });
  return found;
};

test('moving a widget pushes what is in its way down', () => {
  const grid = block('left', 8, 4, widget('a', 0, 0, 4, 2), widget('b', 4, 0, 4, 2));
  const moved = moveIn(grid, 'a', 4, 0);
  expect(places(moved)).toEqual(['a,4,0,4,2', 'b,4,2,4,2']);
  expect(moved.h).toBe(4);
});

test('widgets in a block as high as they are change places, without empty rows', () => {
  const grid = block('left', 4, 5, widget('a', 0, 0, 4, 2), widget('b', 0, 2, 4, 3));
  const swapped = ['a,0,3,4,2', 'b,0,0,4,3'];
  expect(places(moveIn(grid, 'a', 0, 1))).toEqual(places(grid));
  expect(places(moveIn(grid, 'a', 0, 2))).toEqual(swapped);
  expect(places(moveIn(grid, 'a', 0, 9))).toEqual(swapped);
  expect(places(moveIn(grid, 'b', 0, 0))).toEqual(swapped);
  // In a higher one, they stay where they are put
  expect(places(moveIn({ ...grid, h: 9 }, 'b', 0, 5))).toEqual(['a,0,0,4,2', 'b,0,5,4,3']);
});

test('a widget that is alone in its block has nowhere to go in it', () => {
  const grid = block('left', 4, 3, widget('a', 0, 0, 4, 3));
  expect(moveIn(grid, 'a', 3, 5)).toEqual(grid);
});

test('a widget from elsewhere gets its place, if the block is wide enough', () => {
  const grid = block('left', 4, 3, widget('a', 0, 0, 4, 3));
  const put = putIn(grid, widget('b', 0, 0, 4, 2), 0, 0)!;
  expect(places(put)).toEqual(['a,0,2,4,3', 'b,0,0,4,2']);
  expect(put.h).toBe(5);
  expect(putIn(grid, widget('b', 0, 0, 5, 2), 0, 0)).toBeUndefined();
});

test('a block shrinks to what is left, unless it was made larger', () => {
  const widgets = [widget('a', 0, 0, 4, 2), widget('b', 4, 2, 4, 2)];
  expect(takeOut(block('left', 8, 4, ...widgets), 'a')).toMatchObject({ w: 4, h: 2 });
  expect(takeOut(block('left', 10, 6, ...widgets), 'a')).toMatchObject({ w: 10, h: 6 });
  expect(takeOut(block('full', 16, 4, ...widgets), 'a')).toMatchObject({ w: 16, h: 2 });
  expect(takeOut(block('left', 4, 2, widgets[0]!), 'a')).toBeUndefined();
});

test('a block grows with its widget, away from its side, up to the full width', () => {
  const left = block('left', 4, 3, widget('a', 0, 0, 4, 3));
  const resize = (grid: Grid, w: number, h = 3) => resizeWidget(grid, 'a', { w, h }, one, COLUMNS);
  expect(resize(left, 6, 5)).toMatchObject({ side: 'left', w: 6, h: 5 });
  expect(resize(left, 40)).toMatchObject({ side: 'full', w: 16 });
  expect(resize(resize(left, 40), 7)).toMatchObject({ side: 'left', w: 7 });

  const right = block('right', 6, 3, widget('a', 0, 0, 3, 3), widget('b', 3, 0, 3, 3));
  expect(places(resize(right, 5))).toEqual(['a,0,0,5,3', 'b,5,0,3,3']);
  expect(resizeWidget(left, 'a', one, { w: 3, h: 2 }, COLUMNS)).toMatchObject({ w: 3, h: 2 });
});

test('an edge of a block stops at its widgets', () => {
  const grid = block('left', 6, 4, widget('a', 0, 0, 4, 3));
  expect(resizeBlock(grid, 'right', 1, COLUMNS).w).toBe(4);
  expect(resizeBlock(grid, 'bottom', 1, COLUMNS).h).toBe(3);
  const full = resizeBlock(grid, 'right', 20, COLUMNS);
  expect(full).toMatchObject({ side: 'full', w: 16 });
  // From the left, its widgets stay where they are on the page
  const right = resizeBlock({ ...full, widgets: [widget('a', 12, 0, 4, 3)] }, 'left', 6, COLUMNS);
  expect(right).toMatchObject({ side: 'right', w: 6 });
  expect(places(right)).toEqual(['a,2,0,4,3']);
});

const drop = (line: string, at: string, side: 'left' | 'right' = 'left') => {
  const state = open(line, '', block('left', 4, 3, widget('a', 0, 0, 4, 3)), 'end');
  const gap = breakLine(state, placeOf(state, at))!;
  return show(state, moveWidget(state, 'a', { gap, side }, COLUMNS));
};

test('a drop breaks a line at the nearest space', () => {
  expect(drop('one two three', 'wo', 'right')).toEqual([
    'one',
    '[right a,0,0,4,3]',
    'two three',
    '',
    'end',
  ]);
  expect(drop('one two', 'one')).toEqual(['', '[left a,0,0,4,3]', 'one two', '', 'end']);
});

test('marks end above it and start again below', () => {
  expect(drop('x **one *two three* four**', 'hree').slice(0, 3)).toEqual([
    'x **one *two***',
    '[left a,0,0,4,3]',
    '***three* four**',
  ]);
  expect(drop('[one two](https://x.org)', 'two').slice(0, 3)).toEqual([
    '[one](https://x.org)',
    '[left a,0,0,4,3]',
    '[two](https://x.org)',
  ]);
});

test('lists, headings and code stay whole', () => {
  const state = open('- a', '- b', '', '```', 'c d', '```', '# e f');
  for (const text of ['b', 'c d', 'e f'])
    expect(breakLine(state, placeOf(state, text))).toBeUndefined();
  const whole = (text: string) => {
    const { start, end } = wholeAt(state, placeOf(state, text));
    return state.doc.textBetween(start, end, '|');
  };
  expect(whole('b')).toBe('- a|- b');
  expect(whole('c d')).toBe('```|c d|```');
});

test('a new widget goes below the line with the cursor, or below all of its list', () => {
  const add = (text: string) => {
    const state = open('- a', '- b', 'c');
    const at = TextSelection.create(state.doc, placeOf(state, text));
    const ready = state.apply(state.tr.setSelection(at));
    return show(ready, addWidget(ready, widget('n', 0, 0, 4, 3), COLUMNS));
  };
  expect(add('- a')).toEqual(['- a', '- b', '[left n,0,0,4,3]', 'c']);
  expect(add('c')).toEqual(['- a', '- b', 'c', '[left n,0,0,4,3]', '']);
});

test('a widget goes to another block, and an empty block goes', () => {
  const state = open(
    'x',
    block('left', 4, 3, widget('a', 0, 0, 4, 3)),
    'y',
    block('right', 6, 3, widget('b', 0, 0, 6, 3)),
    'z',
  );
  const [, second] = listGrids(state.doc);
  const grid = putIn(second!.grid, widget('a', 0, 0, 4, 3), 0, 0)!;
  const tr = moveWidget(state, 'a', { pos: second!.pos, grid }, COLUMNS);
  expect(show(state, tr)).toEqual(['x', 'y', '[right b,0,3,6,3 a,0,0,4,3]', 'z']);
});

test('one of several widgets gets a block of its own', () => {
  const both = block('left', 8, 3, widget('a', 0, 0, 4, 3), widget('b', 4, 0, 4, 3));
  const state = open('x', both, 'y');
  const gap = { pos: state.doc.content.size };
  expect(show(state, moveWidget(state, 'a', { gap, side: 'right' }, COLUMNS))).toEqual([
    'x',
    '[left b,0,0,4,3]',
    'y',
    '[right a,0,0,4,3]',
    '',
  ]);
});

test('settings are changed in the document, and removing the last widget removes the block', () => {
  const state = open('x', block('left', 4, 3, widget('a', 0, 0, 4, 3)), 'y');
  const changed = state.apply(changeWidget(state, 'a', { label: 'Mine' })!);
  expect(listGrids(changed.doc)[0]!.grid.widgets[0]!.label).toBe('Mine');
  expect(show(state, deleteWidget(state, 'a'))).toEqual(['x', 'y']);
});

test('Backspace after a block comes to it, or takes away an empty line', () => {
  const put = (state: EditorState, at: number) =>
    state.apply(state.tr.setSelection(TextSelection.create(state.doc, at)));
  const state = open('x', block('left', 4, 3, widget('a', 0, 0, 4, 3)), '', 'y');
  expect(gridBeside(put(state, 5), true)).toBe(3);
  expect(gridBeside(put(state, 2), false)).toBe(3);
  expect(gridBeside(put(state, 1), false)).toBeUndefined();
  expect(show(state, deleteEmptyLine(put(state, 5)))).toEqual(['x', '[left a,0,0,4,3]', 'y']);
  expect(deleteEmptyLine(put(state, 7))).toBeUndefined();
});

test('what is not a grid block is not opened', () => {
  const bad = { ...widget('a', 0, 0, 4, 3), plugin: '../../api' };
  expect(() => open('x', block('left', 4, 3, bad), 'y')).toThrow();
});

test('a document can have Recent documents in it, and no other document', () => {
  const own = (type: string) => ({ ...widget('a', 0, 0, 4, 3), plugin: null, type });
  const state = open('x', block('left', 4, 3, own('recent-documents')), 'y');
  expect(show(state)).toEqual(['x', '[left a,0,0,4,3]', 'y']);
  expect(() => open('x', block('left', 4, 3, own('document')), 'y')).toThrow();
});
