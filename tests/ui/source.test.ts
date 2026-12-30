import { expect, test } from 'vite-plus/test';
import {
  continueLine,
  type Edit,
  hasMark,
  indentLine,
  type Mark,
  setMark,
} from '#ui/src/data/source.ts';

const change = (source: string, edits: Edit[]) =>
  edits.reduceRight(
    (text, { from, to, text: put }) => text.slice(0, from) + put + text.slice(to),
    source,
  );

// "|" is where what is chosen starts and ends
function toggle(marked: string, mark: Mark) {
  const [before, chosen, after] = marked.split('|') as [string, string, string];
  const source = before + chosen + after;
  const [from, to] = [before.length, before.length + chosen.length];
  return change(source, setMark(source, from, to, mark, !hasMark(source, from, to, mark)));
}

test('a mark goes around the text, and not around spaces', () => {
  expect(toggle('a |b| c', 'bold')).toBe('a **b** c');
  expect(toggle('a| b |c', 'italic')).toBe('a *b* c');
  expect(toggle('|a|', 'underline')).toBe('<u>a</u>');
});

test('it is taken away, whether its characters are chosen or not', () => {
  expect(toggle('**|b|**', 'bold')).toBe('b');
  expect(toggle('|**b**|', 'bold')).toBe('b');
  expect(toggle('|~~b~~|', 'strike')).toBe('b');
});

test('bold and italic do not take each other for their own', () => {
  expect(toggle('**|b|**', 'italic')).toBe('***b***');
  expect(toggle('*|b|*', 'bold')).toBe('***b***');
  expect(toggle('***|b|***', 'italic')).toBe('**b**');
  expect(toggle('***|b|***', 'bold')).toBe('*b*');
});

test('it goes after what the line starts with', () => {
  expect(toggle('|- [ ] two|', 'bold')).toBe('- [ ] **two**');
  expect(toggle('|## three|', 'bold')).toBe('## **three**');
  expect(hasMark('- ', 0, 2, 'bold')).toBeUndefined();
});

const enter = (line: string) => continueLine(line, line.length);

test('Enter goes on with a list or quote, and ends it on an empty line', () => {
  expect(enter('- a')).toBe('- ');
  expect(enter('  9. a')).toBe('  10. ');
  expect(enter('- [x] a')).toBe('- [ ] ');
  expect(enter('> a')).toBe('> ');
  expect(enter('- ')).toBe('');
  expect(enter('a')).toBeUndefined();
  expect(enter('-a')).toBeUndefined();
});

test('Tab moves only lines of a list', () => {
  expect(change('- b', [indentLine('- b', false)!])).toBe('    - b');
  expect(change('    - b', [indentLine('    - b', true)!])).toBe('- b');
  expect(indentLine('a', false)).toBeUndefined();
});
