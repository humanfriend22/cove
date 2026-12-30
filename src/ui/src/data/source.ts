// Changes to a line of Markdown: what the toolbar and Enter do with it. Each gives what to replace
export interface Edit {
  from: number;
  to: number;
  text: string;
}

export const MARKS = {
  bold: ['**', '**'],
  italic: ['*', '*'],
  underline: ['<u>', '</u>'],
  strike: ['~~', '~~'],
  code: ['`', '`'],
} as const;

export type Mark = keyof typeof MARKS;

// What a line starts with that is not its text: "- ", "1. ", "> ", "## ", "- [ ] "
const LINE_START = /^\s*(?:>\s?)*(?:(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s+)?|#{1,6}\s+)?/;

const starsBefore = (text: string) => /\**$/.exec(text)![0].length;
const starsAfter = (text: string) => /^\**/.exec(text)![0].length;

function isWrapped(source: string, from: number, to: number, mark: Mark) {
  const [open, close] = MARKS[mark];
  const [before, after] = [source.slice(0, from), source.slice(to)];
  if (mark !== 'bold' && mark !== 'italic') return before.endsWith(open) && after.startsWith(close);
  // "**" is bold, "*" italic and "***" both
  const stars = Math.min(starsBefore(before), starsAfter(after));
  return mark === 'bold' ? stars >= 2 : stars % 2 === 1;
}

// The characters may be chosen too, on both sides or on only one
function withoutMark(source: string, from: number, to: number, mark: Mark): [number, number] {
  const [open, close] = MARKS[mark];
  const chosen = source.slice(from, to);
  const isStars = mark === 'bold' || mark === 'italic';
  let left = isStars ? starsAfter(chosen) : chosen.startsWith(open) ? open.length : 0;
  let right = isStars ? starsBefore(chosen) : chosen.endsWith(close) ? close.length : 0;
  if (left && right) {
    if (isStars) left = right = Math.min(left, right);
  } else if (left && !source.startsWith(close, to)) {
    left = 0;
  } else if (right && !source.endsWith(open, from)) {
    right = 0;
  }
  return chosen.length > left + right ? [from + left, to - right] : [from, to];
}

// What is chosen of the line, without spaces around it and without the characters of the mark
function findPart(line: string, from: number, to: number, mark: Mark): [number, number] {
  let left = Math.max(from, LINE_START.exec(line)![0].length);
  let right = to;
  while (left < right && /\s/.test(line[left]!)) left++;
  while (right > left && /\s/.test(line[right - 1]!)) right--;
  return withoutMark(line, left, right, mark);
}

// Whether what is chosen has the mark. Undefined when there is no text in it
export function hasMark(line: string, from: number, to: number, mark: Mark) {
  const [left, right] = from === to ? [from, to] : findPart(line, from, to, mark);
  return left < right || from === to ? isWrapped(line, left, right, mark) : undefined;
}

// Puts the characters around the text, or takes them away
export function setMark(line: string, from: number, to: number, mark: Mark, isOn: boolean): Edit[] {
  if (hasMark(line, from, to, mark) !== !isOn) return [];
  const [open, close] = MARKS[mark];
  // With nothing chosen, the cursor goes between them
  const [left, right] = from === to ? [from, to] : findPart(line, from, to, mark);
  if (!isOn) {
    return [
      { from: left - open.length, to: left, text: '' },
      { from: right, to: right + close.length, text: '' },
    ];
  }
  return [
    { from: left, to: left, text: open },
    { from: right, to: right, text: close },
  ];
}

const LIST_LINE = /^(\s*(?:>\s?)*)(?:([-+*]|\d+[.)])(\s+)(\[[ xX]\]\s+)?)?/;

// What the next line starts with after Enter in a list or quote. Empty when that ends, on a line
// with nothing in it, and undefined when it is neither
export function continueLine(line: string, at: number): string | undefined {
  const [marker, quote = '', bullet, space = '', box] = LIST_LINE.exec(line.slice(0, at))!;
  if (!bullet && !quote.includes('>')) return;
  if (marker.length === at && !line.slice(at).trim()) return '';
  const number = bullet && Number.parseInt(bullet, 10);
  const next = number ? `${number + 1}${bullet.at(-1)}` : (bullet ?? '');
  return `${quote}${next}${space}${box ? '[ ] ' : ''}`;
}

const INDENT = '    ';

// Tab moves a line of a list deeper, Shift and Tab moves it back
export function indentLine(line: string, isBack: boolean): Edit | undefined {
  if (!LIST_LINE.exec(line)![2]) return;
  if (!isBack) return { from: 0, to: 0, text: INDENT };
  return { from: 0, to: Math.min(INDENT.length, /^ */.exec(line)![0].length), text: '' };
}
