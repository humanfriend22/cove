import { expect, test } from 'vite-plus/test';
import { readMarkdown } from '#ui/src/data/markdown.ts';

const pieces = (source: string) =>
  readMarkdown(source).pieces.map(({ kind, from, to }) => `${kind} ${source.slice(from, to)}`);
const kinds = (source: string) => readMarkdown(source).lines.map(({ kind }) => kind);
const units = (source: string) => readMarkdown(source).lines.map(({ unit }) => unit);

test('marks are told from the characters around them', () => {
  expect(pieces('a **b *c***')).toEqual([
    'syntax **',
    'bold b *c*',
    'syntax **',
    'syntax *',
    'italic c',
    'syntax *',
  ]);
  expect(pieces('`x` <u>y</u> ~~z~~')).toEqual([
    'syntax `',
    'inline-code x',
    'syntax `',
    'syntax <u>',
    'underline y',
    'syntax </u>',
    'syntax ~~',
    'strike z',
    'syntax ~~',
  ]);
  expect(pieces('2\\*3')).toEqual(['syntax \\']);
});

test('only safe addresses are links', () => {
  expect(readMarkdown('[a](https://x.org)').pieces[1]).toMatchObject({
    kind: 'link',
    address: 'https://x.org/',
  });
  expect(pieces('see https://x.org')).toEqual(['link https://x.org']);
  // Shown as it was typed
  expect(pieces('[a](javascript:alert)')).toEqual(['verbatim [a](javascript:alert)']);
});

test('lines of a paragraph and of code belong together, those of a list do not', () => {
  expect(units('a\nb\n\nc')).toEqual([0, 0, 2, 3]);
  expect(units('- a\n- b')).toEqual([0, 1]);
  expect(units('```\na\n\nb\n```\nc')).toEqual([0, 0, 0, 0, 0, 5]);
});

test('each line has its kind', () => {
  expect(kinds('# a\n---\n```js\n# b\n```')).toEqual(['h1', 'divider', 'fence', 'code', 'fence']);
  // Not closed yet
  expect(kinds('```\na')).toEqual(['fence', 'code']);
  // Spaces in front, a line below text, and HTML are all text
  expect(kinds('    a\n---\n<div>\n#')).toEqual(['text', 'divider', 'text', 'text']);
});

test('lists and quotes say how deep a line is', () => {
  const { lines } = readMarkdown('- a\n    1. b\n- [x] c\n\n> d\n> - e');
  expect(lines.map(({ level, gutter, marker }) => [level, gutter, marker])).toEqual([
    [1, 2, 'bullet'],
    [2, 7, 'number'],
    [1, 2, 'task'],
    [0, 0, undefined],
    [1, 2, undefined],
    [2, 4, 'bullet'],
  ]);
});

test('text right below a list or quote is not part of it', () => {
  const levels = (source: string) => readMarkdown(source).lines.map(({ level }) => level);
  expect(levels('- a\nb')).toEqual([1, 0]);
  expect(levels('> a\n**b**\n> c')).toEqual([1, 0, 1]);
  expect(levels('- a\n  b\n- c')).toEqual([1, 1, 1]);
});

test('a text is read the same in parts', () => {
  const source = '# a **b**\n\n```\n\n# c\n\n```\n\n- d\n\n    e *f*\n\ng';
  const { lines } = readMarkdown(source);
  expect(lines.map(({ kind }) => kind)).toEqual([
    'h1',
    'text',
    'fence',
    'code',
    'code',
    'code',
    'fence',
    ...Array<string>(6).fill('text'),
  ]);
  expect(lines[10]!.level).toBe(1);
  expect(pieces(source)).toEqual([
    'syntax # ',
    'syntax **',
    'bold b',
    'syntax **',
    'syntax *',
    'italic f',
    'syntax *',
  ]);
});

test('an item, checkbox or heading without text yet is one already', () => {
  const looks = (source: string) =>
    readMarkdown(source).lines.map(({ kind, marker = '' }) => `${kind} ${marker}`);
  expect(looks('a\n- \n- [ ] \n1. \n# ')).toEqual([
    'text ',
    'text bullet',
    'text task',
    'text number',
    'h1 ',
  ]);
});

test('tags are marks when they are closed', () => {
  expect(pieces('<b>a</b> <i>')).toEqual(['syntax <b>', 'bold a', 'syntax </b>', 'verbatim <i>']);
});

test('spaces that keep ticks apart are not code, and a backslash hides only the next sign', () => {
  expect(pieces('`` `a ``')).toEqual(['syntax `` ', 'inline-code `a', 'syntax  ``']);
  expect(pieces('\\\\*a*')).toEqual(['syntax \\', 'syntax *', 'italic a', 'syntax *']);
});

test('an address with a backslash is not a link', () => {
  expect(pieces('https\\://x.org')).toEqual(['syntax \\']);
});

test('a line less deep in quotes starts anew', () => {
  const quotes = (source: string) => readMarkdown(source).lines.map(({ quotes }) => quotes);
  expect(quotes('> > a\n> b\nc')).toEqual([2, 1, 0]);
  expect(quotes('> > a\n> \n> b')).toEqual([2, 1, 1]);
});
