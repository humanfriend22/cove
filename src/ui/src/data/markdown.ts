// Reads Markdown, and says how each line and piece of it looks
import type { Nodes, Parents } from 'mdast';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { gfmFromMarkdown } from 'mdast-util-gfm';
import { gfm } from 'micromark-extension-gfm';
import { toAddress } from './links.ts';

// Spaces in front do not make code, "---" below a line does not make it a heading, HTML is text,
// and tables are the editor's own
const unwanted = { disable: { null: ['codeIndented', 'setextUnderline', 'htmlFlow', 'table'] } };

// What these look for is found already. They would also find an address that was escaped
const withoutTransforms = gfmFromMarkdown().map(extension => ({ ...extension, transforms: [] }));

const parse = (source: string) =>
  fromMarkdown(source, { extensions: [gfm(), unwanted], mdastExtensions: withoutTransforms });

export type LineKind =
  | 'text'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'code'
  | 'fence'
  | 'divider';

export interface Line {
  kind: LineKind;
  // Lines of one paragraph, or of one block of code, have the same number
  unit: number;
  // How deep it is in lists and quotes
  level: number;
  quotes: number;
  // How many characters in front are not its text, such as "  - "
  gutter: number;
  marker?: 'bullet' | 'number' | 'task';
  isFirst?: boolean;
  isLast?: boolean;
}

export type PieceKind =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'inline-code'
  | 'link'
  // Characters that only say how something looks
  | 'syntax'
  // "[ ]" or "[x]"
  | 'box'
  // Markdown that Cove does not show in another way, such as a picture
  | 'verbatim';

export interface Piece {
  kind: PieceKind;
  from: number;
  to: number;
  address?: string;
  // Of a link, as it was typed
  url?: string;
  title?: string;
  // Of a box
  isChecked?: boolean;
}

export interface Markdown {
  lines: Line[];
  pieces: Piece[];
}

const KINDS = { strong: 'bold', emphasis: 'italic', delete: 'strike', link: 'link' } as const;
const GUTTER = /^[\s>]*/;
const MARKER = /^[\s>]*(?:[-+*]|\d+[.)])(?:\s+|$)/;

// Without text, Markdown often does not take these for what they are
const UNFINISHED =
  /^[\s>]*(?:(?:[-+*]|\d+[.)])\s+(?:\[[ xX]\]\s*)?|(?:(?:[-+*]|\d+[.)])\s+)?#{1,6}\s+)$/;

const TAGS: Record<string, PieceKind> = { b: 'bold', i: 'italic', u: 'underline', s: 'strike' };

function readPart(source: string): Markdown {
  const texts = source.split('\n');
  const filled = texts.map(text => (UNFINISHED.test(text) ? `${text.trimEnd()} x` : text));
  let end = 0;
  const starts = texts.map(text => (end += text.length + 1) - text.length - 1);
  // The place in the source, which does not have what was filled in
  const offsetOf = ({ line, column }: { line: number; column: number }) =>
    starts[line - 1]! + Math.min(column - 1, texts[line - 1]!.length);
  const lines = texts.map((_, unit): Line => ({
    kind: 'text',
    unit,
    level: 0,
    quotes: 0,
    gutter: 0,
  }));
  const pieces: Piece[] = [];

  const add = (kind: PieceKind, from: number, to: number, more?: Partial<Piece>) => {
    if (from < to) pieces.push({ kind, from, to, ...more });
  };

  function readText({ children }: Parents) {
    // Markdown has no underline of its own, and "**" does not work everywhere
    const open = new Map<string, number>();
    for (const child of children) {
      if (!child.position) continue;
      const from = offsetOf(child.position.start);
      const to = offsetOf(child.position.end);
      if (child.type === 'html') {
        const [, slash, tag = ''] = /^<(\/?)([bius])>$/.exec(child.value) ?? [];
        const start = open.get(tag);
        const isClosed = children.some(
          other =>
            other.type === 'html' &&
            other.value === `</${tag}>` &&
            other.position!.start.offset! > child.position!.start.offset!,
        );
        if (tag && !slash && isClosed) open.set(tag, to);
        else if (tag && slash && start !== undefined) {
          add('syntax', start - 3, start);
          add(TAGS[tag]!, start, from);
          add('syntax', from, to);
          open.delete(tag);
        } else add('verbatim', from, to);
      } else if (child.type === 'inlineCode') {
        const text = source.slice(from, to);
        const ticks = /^`*/.exec(text)![0].length;
        // Spaces that only keep ticks in the code apart from those around it
        const space = /^`+ .*[^ ].* `+$/s.test(text) ? 1 : 0;
        add('syntax', from, from + ticks + space);
        add('inline-code', from + ticks + space, to - ticks - space);
        add('syntax', to - ticks - space, to);
      } else if (child.type === 'text') {
        for (const { index } of source.slice(from, to).matchAll(/\\[!-/:-@[-`{-~]/g)) {
          add('syntax', from + index, from + index + 1);
        }
      } else if (child.type in KINDS) {
        const { children: inside } = child as Parents;
        const [first, last] = [inside[0]?.position, inside.at(-1)?.position];
        const start = first ? offsetOf(first.start) : from;
        const end = last ? offsetOf(last.end) : to;
        let more: Partial<Piece> | undefined;
        if (child.type === 'link') {
          const address = toAddress(child.url);
          // One that could run code, or has no text to click on, stays as it was typed
          if (address === undefined || !inside.length) {
            add('verbatim', from, to);
            continue;
          }
          more = { address, url: child.url, ...(child.title && { title: child.title }) };
        }
        add('syntax', from, start);
        add(KINDS[child.type as keyof typeof KINDS], start, end, more);
        add('syntax', end, to);
        readText(child as Parents);
      } else if (child.type !== 'break') add('verbatim', from, to);
    }
  }

  function readBlock(node: Nodes, level: number, quotes: number) {
    const { start, end } = node.position!;
    const [first, last] = [start.line - 1, end.line - 1];
    const set = (index: number, line: Partial<Line>) => Object.assign(lines[index]!, line);

    if (node.type === 'root') {
      for (const child of node.children) readBlock(child, level, quotes);
    } else if (node.type === 'blockquote') {
      for (let index = first; index <= last; index++) {
        const gutter = GUTTER.exec(texts[index]!)![0].length;
        set(index, { level: level + 1, quotes: quotes + 1, gutter });
      }
      for (const child of node.children) readBlock(child, level + 1, quotes + 1);
    } else if (node.type === 'list') {
      for (const item of node.children) {
        const at = item.position!.start;
        const isTask = typeof item.checked === 'boolean';
        for (const child of item.children) readBlock(child, level + 1, quotes);
        const gutter = MARKER.exec(texts[at.line - 1]!)?.[0].length ?? 0;
        const marker = isTask ? 'task' : node.ordered ? 'number' : 'bullet';
        set(at.line - 1, { level: level + 1, quotes, gutter, marker });
        if (isTask) {
          const box = source.indexOf('[', offsetOf(at));
          pieces.push({ kind: 'box', from: box, to: box + 3, isChecked: item.checked === true });
          add('syntax', box + 3, box + 4);
        }
      }
    } else {
      for (let index = first; index <= last; index++) {
        const inFront = level ? GUTTER.exec(texts[index]!)![0].length : 0;
        // Spaces inside code are its own
        const gutter = Math.min(inFront, start.column - 1);
        set(index, { unit: first, level, quotes, gutter });
      }
      if (node.type === 'heading') {
        const text = node.children[0]?.position;
        // Only "#"
        if (!text) return;
        set(first, { kind: `h${node.depth}` });
        add('syntax', offsetOf(start), offsetOf(text.start));
        add('syntax', offsetOf(node.children.at(-1)!.position!.end), offsetOf(end));
        readText(node);
      } else if (node.type === 'code') {
        for (let index = first; index <= last; index++) set(index, { kind: 'code' });
        const isClosed = last > first && /^[\s>]*(?:`{3,}|~{3,})\s*$/.test(texts[last]!);
        set(first, { kind: 'fence', isFirst: true });
        set(last, { isLast: true, ...(isClosed && { kind: 'fence' }) });
      } else if (node.type === 'thematicBreak') {
        set(first, { kind: 'divider' });
      } else if ('children' in node) {
        readText(node as Parents);
      } else add('verbatim', offsetOf(start), offsetOf(end));
    }
  }

  readBlock(parse(filled.join('\n')), 0, 0);
  return { lines, pieces };
}

const FENCE = /^[\s>]*(?:(?:[-+*]|\d+[.)])\s+)*(`{3,}(?=[^`]*$)|~{3,})(.*)$/;

const LINE = /^\s*((?:>\s?)*)(\s*)((?:[-+*]|\d+[.)])(?=\s|$))?/;

// Parts that can be read by themselves: they start after an empty line, but not inside code or
// with spaces, which can belong to the list above. A line also starts one when it is less deep in
// quotes than the line above, when it is plain text below a list, or when it starts a list:
// Markdown would often make those part of the text above
function split(source: string) {
  const parts: string[] = [];
  let lines: string[] = [];
  let fence: { marks: string; quotes: number } | undefined;
  let quotes = 0;
  let hasItem = false;
  for (const line of source.split('\n')) {
    const [start, signs = '', spaces, marker] = LINE.exec(line)!;
    const depth = signs.replace(/\s/g, '').length;
    const isEmpty = start.length === line.length && !marker;
    // Code ends with the quote or list it is in
    if (fence && (depth < fence.quotes || (hasItem && !isEmpty && /^\S/.test(line) && !depth))) {
      fence = undefined;
    }
    const isApart =
      (lines.at(-1)?.trim() === '' && /^\S/.test(line)) ||
      (depth < quotes && (!isEmpty || depth > 0)) ||
      (!isEmpty && hasItem && !spaces && !marker && !/^\s/.test(line)) ||
      (!!marker && !hasItem);
    if (!fence && lines.length && isApart) {
      parts.push(lines.join('\n'));
      lines = [];
      hasItem = false;
    }
    lines.push(line);
    quotes = depth;
    if (!fence && marker) hasItem = true;
    const [, marks, rest] = FENCE.exec(line) ?? [];
    if (!marks) continue;
    if (!fence) fence = { marks, quotes };
    else if (marks.startsWith(fence.marks) && !rest!.trim()) fence = undefined;
  }
  return [...parts, lines.join('\n')];
}

// The first and last line of what belongs together: a paragraph, code, or a whole list or quote
export function groupOf(lines: Line[], index: number): [number, number] {
  const belong = (a: Line, b: Line | undefined) =>
    !!b && (a.unit === b.unit || (a.level > 0 && b.level > 0));
  let [first, last] = [index, index];
  while (belong(lines[first]!, lines[first - 1])) first--;
  while (belong(lines[last]!, lines[last + 1])) last++;
  return [first, last];
}

// Reading takes a while, and with each key only one part changes
const known = new Map<string, Markdown>();
const MAX_KNOWN = 5000;

export function readMarkdown(source: string): Markdown {
  const all: Markdown = { lines: [], pieces: [] };
  let offset = 0;
  for (const part of split(source)) {
    let read = known.get(part);
    if (!read) {
      if (known.size >= MAX_KNOWN) known.clear();
      known.set(part, (read = readPart(part)));
    }
    const above = all.lines.length;
    for (const line of read.lines) all.lines.push({ ...line, unit: line.unit + above });
    for (const piece of read.pieces) {
      all.pieces.push({ ...piece, from: piece.from + offset, to: piece.to + offset });
    }
    offset += part.length + 1;
  }
  return all;
}

// The pieces of each line, with places in that line. One piece can go on over more lines
export function piecesByLine({ lines, pieces }: Markdown, texts: string[]): Piece[][] {
  const found: Piece[][] = lines.map(() => []);
  let end = 0;
  const starts = texts.map(text => (end += text.length + 1) - text.length - 1);
  let index = 0;
  for (const piece of pieces.toSorted((a, b) => a.from - b.from)) {
    while (index + 1 < lines.length && starts[index + 1]! <= piece.from) index++;
    for (let at = index; at < lines.length && starts[at]! < piece.to; at++) {
      const from = Math.max(piece.from - starts[at]!, lines[at]!.gutter);
      const to = Math.min(piece.to - starts[at]!, texts[at]!.length);
      if (from < to) found[at]!.push({ ...piece, from, to });
    }
  }
  return found;
}
