import type { NodeJSON } from 'prosekit/core';
import type { Node } from 'prosekit/pm/model';
import { expect, test } from 'vite-plus/test';
import { fitAll } from '#ui/src/data/docsEditor.ts';
import { toMarkdown } from '#ui/src/data/docsText.ts';
import { contentOf, createDocumentEditor } from '#ui/src/data/editor.ts';

const saved = (source: string) => ({
  type: 'doc',
  content: source
    .split('\n')
    .map(text => ({ type: 'line', ...(text && { content: [{ type: 'text', text }] }) })),
});
const open = (source: string) => createDocumentEditor(saved(source), 'docs').state;
const sourceOf = (doc: NodeJSON) =>
  (doc.content ?? [])
    .map(({ content = [] }) => content.map(({ text }) => text).join(''))
    .join('\n');

// Each line as its marks around its text
function show(node: Node) {
  const lines: string[] = [];
  node.descendants(child => {
    if (!child.isTextblock && !child.isAtom) return true;
    if (child.isText) return false;
    const { quotes, level, kind, list, number, checked, info } = child.attrs;
    const look = [
      child.type.name !== 'line' && child.type.name,
      info,
      quotes && `quotes ${quotes}`,
      kind !== 'text' && kind,
      list,
      level && `level ${level}`,
      number,
      checked && 'checked',
    ].filter(Boolean);
    const text = child.children.map(({ text, marks }) =>
      marks.reduceRight(
        (inner, { type, attrs }) => `<${type.name}${attrs.href ?? ''} ${inner}>`,
        text,
      ),
    );
    lines.push(`${look.join(' ')}|${text.join('')}`);
    return false;
  });
  return lines;
}
const read = (source: string) => show(open(source).doc);

test('Markdown becomes formatted text', () => {
  expect(read('# a\n**b *c*** `d`\n- [x] e\n  1. f\n> g\n[h](x.org "i")\n\\*j')).toEqual([
    'h1|a',
    '|<bold b ><bold <italic c>> <code d>',
    'task level 1 checked|e',
    'number level 2 1|f',
    'quotes 1|g',
    '|<linkx.org h>',
    '|*j',
  ]);
  expect(read('> ```js\n>   a\n> ```\n---\n- ***\n![a](b)')).toEqual([
    'codeBlock js quotes 1|  a',
    'divider|',
    'bullet level 1|',
    'divider level 1|',
    '|<verbatim ![a](b)>',
  ]);
});

test('Markdown that was not changed is saved as it was typed', () => {
  const source = '#  a\n* b\n* __c__\n\n1) d\n1) e\n~~~\nf\n~~~\n***\n```\ng\n```\nh\\\n**i\nj**';
  expect(sourceOf(contentOf(open(source)) as unknown as NodeJSON)).toBe(source);
  const state = open('* a\n* __b__\nc');
  const changed = state.apply(state.tr.insertText('d*', state.doc.content.size - 1));
  expect(sourceOf(contentOf(changed) as unknown as NodeJSON)).toBe('* a\n* __b__\ncd\\*');
});

const write = (...content: object[]) => {
  const { state } = createDocumentEditor(saved(''), 'docs');
  const doc = state.schema.nodeFromJSON({ type: 'doc', content });
  doc.check();
  return sourceOf(toMarkdown(doc));
};
const text = (text: string, ...marks: (string | object)[]) => ({
  type: 'text',
  text,
  marks: marks.map(mark => (typeof mark === 'string' ? { type: mark } : mark)),
});
const line = (...content: object[]) => ({ type: 'line', content });

test('signs that were typed stay signs', () => {
  const lines = ['# a', '- b', '1. c', '> d', '2 * 3 * 4', '*e*', 'a_b_c', '---', '[f](g)', '[1]'];
  expect(write(...lines.map(typed => line(text(typed)))).split('\n')).toEqual([
    '\\# a',
    '\\- b',
    '1\\. c',
    '\\> d',
    '2 * 3 * 4',
    '\\*e\\*',
    'a_b_c',
    '\\---',
    '[f\\](g)',
    '[1]',
  ]);
});

test('formatting is written in the shortest way that is read the same', () => {
  const link = { type: 'link', attrs: { href: 'https://x.org', title: null } };
  expect(write(line(text('a'), text(' b ', 'bold'), text('c', 'bold', 'italic')))).toBe(
    'a **b *c***',
  );
  expect(write(line(text('a'), text('"b"', 'bold'), text('c')))).toBe('a<b>"b"</b>c');
  expect(write(line(text('https://x.org', link), text(' '), text('a', link)))).toBe(
    'https://x.org [a](https://x.org)',
  );
  expect(write(line(text('a`b', 'code')))).toBe('``a`b``');
});

/// Any document comes back the same

function createRandom(seed: number) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const WORDS =
  'a|b c|word|"q"|*|**|_|__|~|~~|`|``|\\|<|<b>|</u>|<!--|>|#|##|-|+|1.|12)|[|]|(|)|[x]|[ ]|](|!|![a](b)|:|https://x.org|www.x.org|a@b.co|&amp;|&|---|===|```|.|,|é|$1|{}| |  |\u00a0'.split(
    '|',
  );

function createDoc(random: () => number) {
  const chance = (share: number) => random() < share;
  const pick = <Value>(values: readonly Value[]) => values[Math.floor(random() * values.length)]!;
  const count = (most: number) => Math.floor(random() * (most + 1));
  const createText = () =>
    Array.from({ length: 1 + count(3) }, () => pick(WORDS)).join(pick(['', ' ']));
  const marks = () => [
    ...(chance(0.1)
      ? [
          {
            type: 'link',
            attrs: {
              href: pick(['https://x.org/(a', 'https://y.org/?a=1&lt=2', 'mailto:a@b.co']),
              title: pick([null, 'a "b"']),
            },
          },
        ]
      : []),
    ...['bold', 'italic', 'strike', 'underline', 'code']
      .filter(() => chance(0.2))
      .map(type => ({ type })),
  ];
  const place = () => ({
    quotes: chance(0.2) ? 1 + count(1) : 0,
    level: chance(0.4) ? 1 + count(2) : 0,
  });
  const createBlock = () => {
    const kind = random();
    if (kind < 0.08) return { type: 'divider', attrs: place() };
    if (kind < 0.18) {
      const code = Array.from({ length: count(3) }, () =>
        pick(['', '  ', '```', '~~~~', 'a', '- b', '> c', '  d']),
      ).join('\n');
      return {
        type: 'codeBlock',
        attrs: { ...place(), info: pick(['', 'js']) },
        content: code ? [{ type: 'text', text: code }] : [],
      };
    }
    return {
      type: 'line',
      attrs: {
        ...place(),
        kind: chance(0.15) ? pick(['h1', 'h2', 'h6']) : 'text',
        list: chance(0.4) ? pick(['bullet', 'number', 'task']) : null,
        start: chance(0.2) ? 7 : null,
        checked: chance(0.3),
      },
      content: chance(0.15)
        ? []
        : Array.from({ length: 1 + count(4) }, () => ({
            type: 'text',
            text: createText(),
            marks: marks(),
          })),
    };
  };
  return { type: 'doc', content: Array.from({ length: 1 + count(6) }, createBlock) };
}

// What must stay: every character but spaces, with its marks, and the look of each line
const essence = (doc: Node) =>
  doc.children.map(({ type, attrs, children }) => {
    const { start: _, checked, level, ...look } = attrs;
    const isEmpty = type.name === 'line' && !children.some(({ text }) => text!.trim());
    return JSON.stringify([
      type.name,
      look,
      attrs.list === 'task' && checked,
      isEmpty && !attrs.list ? 0 : level,
      children.flatMap(({ text = '', marks }) =>
        Array.from(
          text.replace(/\s/g, ''),
          sign => sign + marks.map(({ type, attrs }) => type.name + JSON.stringify(attrs)).join(),
        ),
      ),
    ]);
  });

test('any text in Docs mode is the same after it was saved', () => {
  const { schema } = createDocumentEditor(saved(''), 'docs').state;
  const wrong: unknown[] = [];
  for (let seed = 1; seed <= 1000; seed++) {
    const made = createDocumentEditor(saved(''), 'docs').state;
    let state = made.apply(
      made.tr.replaceWith(
        0,
        made.doc.content.size,
        schema.nodeFromJSON({ type: 'doc', content: [] }).content,
      ),
    );
    const json = createDoc(createRandom(seed));
    const nodes = json.content.map(node => made.schema.nodeFromJSON(node));
    state = made.apply(made.tr.replaceWith(0, made.doc.content.size, nodes));
    const fitted = fitAll(state);
    if (fitted) state = state.apply(fitted);
    const markdown = toMarkdown(state.doc);
    const after = createDocumentEditor(
      markdown as unknown as Parameters<typeof createDocumentEditor>[0],
      'docs',
    ).state.doc;
    const [wanted, got] = [essence(state.doc), essence(after)];
    if (JSON.stringify(wanted) !== JSON.stringify(got))
      wrong.push([
        seed,
        sourceOf(markdown),
        wanted.filter((line, index) => line !== got[index]).slice(0, 2),
        got.filter((line, index) => line !== wanted[index]).slice(0, 2),
      ]);
  }
  expect([wrong.length, ...wrong.slice(0, 6)]).toEqual([0]);
}, 120_000);
