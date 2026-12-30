// Between the Markdown a document is saved as, and the text that Docs mode edits
import type { NodeJSON } from 'prosekit/core';
import type { Node } from 'prosekit/pm/model';
import { type Line, type Piece, piecesByLine, readMarkdown } from './markdown.ts';

export type Heading = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
export type List = 'bullet' | 'number' | 'task';

// How a line, code or a divider stands on the page
export interface Look {
  quotes: number;
  // How deep it is in lists. Without `list` it belongs to the item above it
  level: number;
  kind: 'text' | Heading;
  list: List | null;
  // The number the first item starts with, when that is not 1
  start: number | null;
  // Follows from the items above it
  number: number;
  checked: boolean;
}

export const PLAIN: Look = {
  quotes: 0,
  level: 0,
  kind: 'text',
  list: null,
  start: null,
  number: 0,
  checked: false,
};

// The order they have in the editor too
export const MARK_NAMES = [
  'link',
  'bold',
  'italic',
  'strike',
  'underline',
  'code',
  'verbatim',
] as const;
type MarkName = (typeof MARK_NAMES)[number];

interface Part {
  text: string;
  // By name: "" for those without attributes, and otherwise the attributes as JSON
  marks: Partial<Record<MarkName, string>>;
}

interface Block {
  type: 'line' | 'codeBlock' | 'divider';
  look: Look;
  // Of code
  info: string;
  parts: Part[];
}

interface Fitting {
  type: string;
  look: Look;
  hasText: boolean;
}

const textOf = ({ parts }: Block) => parts.map(({ text }) => text).join('');
export const isDeep = ({ quotes, level, list, kind }: Look) =>
  quotes > 0 || level > 0 || list !== null || kind !== 'text';
// Spaces are nothing, except as code
const hasText = ({ parts }: Block) =>
  parts.some(({ text, marks }) => text.trim() !== '' || 'code' in marks);
const isBlank = ({ type, look, hasText }: Fitting) =>
  type === 'line' && !look.list && look.kind === 'text' && !hasText;

/// What a line can be

// Makes looks fit each other as they have to in Markdown: an item is at most one deeper than what
// is above it, and numbers count on
export function fitLooks(blocks: Fitting[]): Look[] {
  // The number of the last item at each depth, when it has one
  let above: (number | undefined)[] = [];
  let quotes = 0;
  let afterBlank = false;
  let afterText = false;
  return blocks.map(block => {
    const { type, look } = block;
    if (look.quotes !== quotes) {
      above = [];
      quotes = look.quotes;
      afterText = false;
    }
    let { level, number, start } = look;
    const kind = look.list === 'task' ? 'text' : look.kind;
    if (isBlank(block)) {
      level = Math.min(level, above.length);
      above = above.map(() => undefined);
      afterBlank = true;
      afterText = false;
      return { ...look, level, number: 0 };
    }
    if (look.list) {
      level = Math.min(Math.max(level, 1), above.length + 1);
      const last = above[level - 1];
      if (last !== undefined || (above.length && !afterBlank)) start = null;
      number = last === undefined ? (start ?? 1) : last + 1;
      if (look.list !== 'number') number = 0;
      above.length = level - 1;
      above.push(number || undefined);
    } else {
      number = 0;
      level = Math.min(level, above.length);
      // Right below text it is part of that text
      if (level && afterText && type === 'line' && kind === 'text') level = above.length;
      above.length = level;
    }
    afterBlank = false;
    afterText = type === 'line' && kind === 'text';
    return { ...look, kind, level, number, start };
  });
}

function fit(blocks: Block[]): Block[] {
  const looks = fitLooks(blocks.map(block => ({ ...block, hasText: hasText(block) })));
  return blocks.map((block, index) => ({ ...block, look: looks[index]! }));
}

// Two parts are compared as JSON, where the order counts
const inOrder = (marks: Part['marks']): Part['marks'] =>
  Object.fromEntries(MARK_NAMES.filter(name => name in marks).map(name => [name, marks[name]]));

const sameMarks = (a: Part, b: Part) => MARK_NAMES.every(name => a.marks[name] === b.marks[name]);

function join(parts: Part[]): Part[] {
  const joined: Part[] = [];
  for (const part of parts) {
    const last = joined.at(-1);
    if (!part.text) continue;
    if (last && sameMarks(last, part)) last.text += part.text;
    else joined.push({ text: part.text, marks: inOrder(part.marks) });
  }
  return joined;
}

// Markdown has no marks on the spaces around text, and none in front of the text of a list
function clean(block: Block): Block {
  if (block.type !== 'line') return block;
  const parts = block.parts.flatMap(({ text, marks }) =>
    'code' in marks || 'verbatim' in marks
      ? [{ text, marks }]
      : (text.match(/\s+|\S+/g) ?? []).map(text => ({ text, marks: { ...marks } })),
  );
  const isSpace = ({ text, marks }: Part) => !text.trim() && !('code' in marks);
  for (const name of MARK_NAMES) {
    if (name === 'code' || name === 'verbatim') continue;
    for (const step of [1, -1]) {
      let before: string | undefined;
      for (let at = step > 0 ? 0 : parts.length - 1; parts[at]; at += step) {
        const part = parts[at]!;
        const mark = part.marks[name];
        if (mark !== before && isSpace(part)) delete part.marks[name];
        else before = mark;
      }
    }
  }
  const { look } = block;
  if (isDeep(look)) while (parts[0] && isSpace(parts[0])) parts.shift();
  if (look.kind !== 'text') while (parts.length && isSpace(parts.at(-1)!)) parts.pop();
  return { ...block, parts: join(parts) };
}

/// From Markdown

interface Read {
  blocks: Block[];
  // The lines each block was made of, or undefined when other blocks came from them too
  sources: (string[] | undefined)[];
}

const NAMES: Partial<Record<Piece['kind'], MarkName>> = {
  link: 'link',
  bold: 'bold',
  italic: 'italic',
  strike: 'strike',
  underline: 'underline',
  'inline-code': 'code',
  verbatim: 'verbatim',
};

function readParts(text: string, gutter: number, pieces: Piece[]) {
  const edges = new Set([gutter, text.length]);
  for (const { from, to } of pieces) edges.add(from).add(to);
  const places = [...edges].sort((a, b) => a - b);
  const parts: Part[] = [];
  for (const [index, from] of places.entries()) {
    const to = places[index + 1];
    if (to === undefined) break;
    const over = pieces.filter(piece => piece.from <= from && to <= piece.to);
    if (over.some(({ kind }) => kind === 'syntax' || kind === 'box')) continue;
    const marks: Part['marks'] = {};
    for (const { kind, url, title } of over) {
      const name = NAMES[kind]!;
      marks[name] = name === 'link' ? JSON.stringify({ href: url, title: title ?? null }) : '';
    }
    parts.push({ text: text.slice(from, to), marks });
  }
  return parts;
}

function lookOf(line: Line, text: string, pieces: Piece[]): Look {
  const { kind, level, quotes, gutter, marker = null } = line;
  const typed = Number.parseInt(/\d+/.exec(text.slice(0, gutter))?.[0] ?? '1', 10);
  return {
    ...PLAIN,
    quotes,
    level: level - quotes,
    kind: /^h\d$/.test(kind) ? (kind as Heading) : 'text',
    list: marker,
    start: marker === 'number' && typed !== 1 ? typed : null,
    checked: pieces.some(({ isChecked }) => isChecked),
  };
}

function readLines(texts: string[]): Read {
  const read = readMarkdown(texts.join('\n'));
  const pieces = piecesByLine(read, texts);
  const blocks: Block[] = [];
  const sources: Read['sources'] = [];
  for (let index = 0; index < texts.length; index++) {
    const line = read.lines[index]!;
    const text = texts[index]!;
    const look = lookOf(line, text, pieces[index]!);
    if (line.kind === 'text' || look.kind !== 'text') {
      const parts = readParts(text, line.gutter, pieces[index]!);
      blocks.push(clean({ type: 'line', look, info: '', parts }));
      sources.push([text]);
      continue;
    }
    // Code or a divider right after "- " goes below an item without text
    if (look.list) {
      blocks.push({ type: 'line', look, info: '', parts: [] });
      sources.push(undefined);
    }
    const first = index;
    const own = { ...PLAIN, quotes: look.quotes, level: look.level };
    if (line.kind === 'divider') {
      blocks.push({ type: 'divider', look: own, info: '', parts: [] });
    } else {
      while (!read.lines[index]!.isLast) index++;
      const end = read.lines[index]!.kind === 'fence' ? index : index + 1;
      const code = texts
        .slice(first + 1, Math.max(end, first + 1))
        .map((text, at) => text.slice(read.lines[first + 1 + at]!.gutter))
        .join('\n');
      blocks.push({
        type: 'codeBlock',
        look: own,
        info: /^(?:`{3,}|~{3,})\s*(.*)$/.exec(text.slice(line.gutter))?.[1]?.trim() ?? '',
        parts: code ? [{ text: code, marks: {} }] : [],
      });
    }
    sources.push(look.list ? undefined : texts.slice(first, index + 1));
  }
  return { blocks: fit(blocks), sources };
}

function toJSON({ type, look, info, parts }: Block): NodeJSON {
  const { quotes, level } = look;
  const attrs = type === 'line' ? look : { quotes, level, ...(type === 'codeBlock' && { info }) };
  const content = parts.map(({ text, marks }) => ({
    type: 'text',
    text,
    marks: MARK_NAMES.filter(name => name in marks).map(type =>
      marks[type] ? { type, attrs: JSON.parse(marks[type]) as Record<string, unknown> } : { type },
    ),
  }));
  return { type, attrs: { ...attrs }, ...(content.length && { content }) };
}

/// To Markdown

function blockOf(node: Node): Block {
  const parts: Part[] = [];
  node.forEach(({ text = '', marks }) => {
    const named = marks.map(({ type, attrs }) => [
      type.name,
      type.name === 'link' ? JSON.stringify({ href: attrs.href, title: attrs.title }) : '',
    ]);
    parts.push({ text, marks: Object.fromEntries(named) as Part['marks'] });
  });
  const look = { ...PLAIN, ...node.attrs } as Look & { info?: string };
  const { info = '', ...rest } = look;
  return { type: node.type.name as Block['type'], look: rest, info, parts };
}

interface Style {
  // An address that is its own text stands without brackets
  isBare: boolean;
  // <b> works everywhere, and "**" for example not in the middle of a word next to a quote sign
  hasTags: boolean;
  // Every sign gets a backslash, and nothing is left as Markdown
  isStrict: boolean;
}
const STYLES: Style[] = [
  { isBare: true, hasTags: false, isStrict: false },
  { isBare: false, hasTags: false, isStrict: false },
  { isBare: false, hasTags: true, isStrict: false },
  { isBare: false, hasTags: true, isStrict: true },
];
const STRICT = STYLES.at(-1)!;

const SIGNS: Record<string, string> = { bold: '**', italic: '*', strike: '~~' };
const TAGS: Record<string, string> = { bold: 'b', italic: 'i', strike: 's', underline: 'u' };

// Only what Markdown would take for its own gets a backslash
function escape(text: string, inLink: boolean, { isStrict }: Style) {
  if (isStrict) return text.replace(/[!-/:-@[-`{-~]/g, '\\$&');
  return text.replace(/[\\*_~`<[\]:.@]/g, (sign, at: number) => {
    const [before, after] = [text.slice(0, at), text.slice(at + 1)];
    const isOwn = {
      '\\': !/^[\p{L}\p{N}\s]/u.test(after),
      '*': !(/\s$/.test(before) && /^\s/.test(after)),
      _: !(/\s$/.test(before) && /^\s/.test(after)) && !(/\w$/.test(before) && /^\w/.test(after)),
      '~': !(/\s$/.test(before) && /^\s/.test(after)),
      '`': true,
      '<': /^[a-z/!?]/i.test(after),
      '[': inLink || after.startsWith('^'),
      ']': inLink || /^[([:]/.test(after),
      ':': /(?:https?|ftp|mailto|xmpp)$/i.test(before) && /^\S/.test(after),
      '.': /(?:^|[^\w])www$/i.test(before) && /^\S/.test(after),
      '@': /[\w.+-]$/.test(before) && /^\w/.test(after),
    }[sign];
    return isOwn ? `\\${sign}` : sign;
  });
}

function writeCode(text: string) {
  const runs = new Set(text.match(/`+/g)?.map(({ length }) => length));
  let length = 1;
  while (runs.has(length)) length++;
  const ticks = '`'.repeat(length);
  const needsSpace = /^`|`$/.test(text) || (/^ .* $/.test(text) && text.trim() !== '');
  const space = needsSpace ? ' ' : '';
  return ticks + space + text + space + ticks;
}

function writeLink(json: string, text: string, inside: string, { isBare }: Style) {
  const { href, title } = JSON.parse(json) as { href: string; title: string | null };
  if (isBare && !title && [text, `http://${text}`, `mailto:${text}`].includes(href)) return text;
  const address = encodeSpaces(href).replace(/[\\()<>]|&(?=#?\w+;)/g, '\\$&');
  const more = title ? ` "${title.replace(/[\\"]|&(?=#?\w+;)/g, '\\$&')}"` : '';
  return `[${inside}](${address}${more})`;
}
const encodeSpaces = (address: string) => address.replace(/\s/g, encodeURIComponent);

function writeParts(parts: Part[], style: Style, inside: MarkName[] = []): string {
  let written = '';
  let at = 0;
  while (at < parts.length) {
    const { text, marks } = parts[at]!;
    // The mark that goes on for longest is around the others
    let end = at;
    let around: MarkName | undefined;
    for (const name of MARK_NAMES) {
      if (name === 'code' || name === 'verbatim' || inside.includes(name) || !(name in marks))
        continue;
      let last = at + 1;
      while (parts[last]?.marks[name] === marks[name]) last++;
      if (last > end) [end, around] = [last, name];
    }
    if (!around) {
      if ('code' in marks) written += writeCode(text);
      else if ('verbatim' in marks && !style.isStrict) written += text;
      else written += escape(text, inside.includes('link'), style);
      at++;
      continue;
    }
    const within = parts.slice(at, end);
    const inner = writeParts(within, style, [...inside, around]);
    if (around === 'link') {
      const plain = within.map(({ text }) => text).join('');
      written += writeLink(marks.link!, plain, inner, style);
    } else if (around === 'underline' || style.hasTags) {
      written += `<${TAGS[around]}>${inner}</${TAGS[around]}>`;
    } else written += SIGNS[around]! + inner + SIGNS[around]!;
    at = end;
  }
  return written;
}

const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/;

// The text of a line, without what is in front of it for lists and quotes
function writeText({ look, parts }: Block, style: Style) {
  const text = writeParts(parts, style);
  if (look.kind !== 'text') {
    const signs = '#'.repeat(Number(look.kind[1]));
    return `${signs} ${text.replace(/(^|\s)(#+)$/, '$1\\$2')}`;
  }
  // A start that would be something else
  const isBox = (look.level > 0 || look.list) && /^\[[ xX]\](?=\s|$)/.test(text);
  if (isBox || RULE.test(text)) return text.replace(/\S/, '\\$&');
  return text
    .replace(/^(\s*)(#{1,6}(?=\s|$)|[-+*](?=\s|$)|>)/, '$1\\$2')
    .replace(/^(\s*\d+)([.)])(?=\s|$)/, '$1\\$2');
}

const isSame = (a: Block, b: Block | undefined) => JSON.stringify(a) === JSON.stringify(b);

// Tries the shortest way first, and reads it again to see if it is right
function findText(block: Block) {
  const text = textOf(block);
  const isPlain = block.parts.every(({ marks }) => !Object.keys(marks).length);
  if (isPlain && /^[\p{L}\p{N}\s,;'"()?]*$/u.test(text)) return writeText(block, STYLES[0]!);
  const alone: Block = { ...block, look: { ...PLAIN, kind: block.look.kind } };
  for (const style of STYLES) {
    const written = writeText(block, style);
    if (isSame(alone, readLines([written]).blocks[0])) return written;
  }
  return writeText(block, STRICT);
}

// With each key only one line changes, and the others are the same nodes as before
const blocks = new WeakMap<Node, Block>();
const written = new WeakMap<Node, string>();
// The Markdown as it was typed, of lines that did not change since
const origins = new WeakMap<Node, string[]>();

function recall<Value>(known: WeakMap<Node, Value>, node: Node, find: () => Value) {
  let value = known.get(node);
  if (value === undefined) known.set(node, (value = find()));
  return value;
}

function writeLines(nodes: Node[], own: Block[], isStrict: boolean, hasOrigins: boolean) {
  const lines: string[] = [];
  // How wide what is in front of the text is, at each depth
  let widths: number[] = [];
  let quotes = 0;
  for (const [index, block] of own.entries()) {
    const { type, look } = block;
    if (look.quotes !== quotes) widths = [];
    quotes = look.quotes;
    const text = textOf(block);
    const hasNoLevel = isBlank({ type, look, hasText: hasText(block) });
    const depth = look.list ? look.level - 1 : look.level;
    const space = hasNoLevel ? 0 : widths.slice(0, depth).reduce((sum, width) => sum + width, 0);
    const start = '> '.repeat(quotes) + ' '.repeat(space);
    let marker = '';
    if (look.list) {
      marker = look.list === 'number' ? `${look.number}. ` : '- ';
      widths = [...widths.slice(0, depth), marker.length];
      if (look.list === 'task') marker += look.checked ? '[x] ' : '[ ] ';
    } else if (!hasNoLevel) widths = widths.slice(0, depth);

    const node = nodes[index]!;
    const origin = hasOrigins ? origins.get(node) : undefined;
    if (origin) {
      lines.push(...origin);
    } else if (type === 'divider') {
      lines.push(`${start}---`);
    } else if (type === 'codeBlock') {
      const sign = block.info.includes('`') ? '~' : '`';
      const runs = text.match(sign === '`' ? /`+/g : /~+/g) ?? [];
      const fence = sign.repeat(Math.max(3, ...runs.map(({ length }) => length + 1)));
      const code = text ? text.split('\n') : [];
      lines.push(...[fence + block.info, ...code, fence].map(line => start + line));
    } else {
      const text = isStrict
        ? writeText(block, STRICT).trimStart()
        : recall(written, node, () => findText(block));
      lines.push(start + marker + text);
    }
  }
  return lines;
}

function writeRun(nodes: Node[]): string[] {
  const own = fit(nodes.map(node => recall(blocks, node, () => clean(blockOf(node))))).map(block =>
    // Markdown knows no depth of a line without text
    isBlank({ ...block, hasText: hasText(block) })
      ? { ...block, look: { ...block.look, level: 0 } }
      : block,
  );
  const wanted = own.map(({ look, ...block }) => ({ ...block, look: { ...look, start: null } }));
  const isRight = (lines: string[]) => {
    const { blocks } = readLines(lines);
    return (
      blocks.length === wanted.length &&
      blocks.every(({ look, ...block }, index) =>
        isSame({ ...block, look: { ...look, start: null } }, wanted[index]),
      )
    );
  };
  const typed = writeLines(nodes, own, false, true);
  if (isRight(typed)) return typed;
  const plain = writeLines(nodes, own, false, false);
  return isRight(plain) ? plain : writeLines(nodes, own, true, false);
}

/// Whole documents

const TEXTS = new Set(['line', 'codeBlock', 'divider']);

// Does the work on each group of lines that are next to each other, also in the cells of a table
function eachRun<Child extends { type: unknown }>(
  children: Child[],
  isText: (child: Child) => boolean,
  onRun: (run: Child[]) => NodeJSON[],
  onOther: (child: Child) => NodeJSON,
): NodeJSON[] {
  const made: NodeJSON[] = [];
  let run: Child[] = [];
  const finish = () => {
    if (run.length) made.push(...onRun(run));
    run = [];
  };
  for (const child of children) {
    if (isText(child)) {
      run.push(child);
      continue;
    }
    finish();
    made.push(onOther(child));
  }
  finish();
  return made;
}

export function toDocs(content: NodeJSON) {
  const sources: Read['sources'] = [];
  const visit = (node: NodeJSON): NodeJSON =>
    node.content
      ? {
          ...node,
          content: eachRun(
            node.content,
            ({ type }) => type === 'line',
            run => {
              const texts = run.map(({ content = [] }) => content.map(({ text }) => text).join(''));
              const read = readLines(texts);
              sources.push(...read.sources);
              return read.blocks.map(toJSON);
            },
            visit,
          ),
        }
      : node;
  return { content: visit(content), sources };
}

// So that saving one change leaves all other Markdown as it was typed
export function rememberSources(doc: Node, sources: (string[] | undefined)[]) {
  let index = 0;
  doc.descendants(node => {
    if (!TEXTS.has(node.type.name)) return true;
    const source = sources[index++];
    if (source) origins.set(node, source);
    return false;
  });
}

export function toMarkdown(node: Node): NodeJSON {
  const json = {
    type: node.type.name,
    ...(Object.keys(node.attrs).length && { attrs: node.attrs }),
  };
  if (!node.childCount) return json;
  return {
    ...json,
    content: eachRun(
      [...node.children],
      child => TEXTS.has(child.type.name),
      run =>
        writeRun(run).map(text => ({
          type: 'line',
          ...(text && { content: [{ type: 'text', text }] }),
        })),
      toMarkdown,
    ),
  };
}
