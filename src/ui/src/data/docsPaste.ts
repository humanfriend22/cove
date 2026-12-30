// What is pasted into Docs mode from elsewhere, with its formatting
import {
  Fragment,
  type Mark,
  type Node,
  type ResolvedPos,
  type Schema,
  Slice,
} from 'prosekit/pm/model';
import { type EditorState, Selection } from 'prosekit/pm/state';
import { findAddress } from './docsKeys.ts';
import { isDeep, type Look, MARK_NAMES, PLAIN } from './docsText.ts';
import { toAddress } from './links.ts';

type Marks = Map<string, Record<string, unknown> | null>;

interface Place {
  look: Look;
  marks: Marks;
  keepsSpaces: boolean;
}

const SKIPPED = 'script, style, template, noscript, head, title, svg, iframe, object';
const BLOCKS =
  'address, article, aside, blockquote, dd, details, div, dl, dt, fieldset, figcaption, figure, footer, form, h1, h2, h3, h4, h5, h6, header, li, main, nav, ol, p, section, table, tbody, thead, tfoot, tr, td, th, ul';

const TAGS: Record<string, string> = {
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  u: 'underline',
  ins: 'underline',
  s: 'strike',
  del: 'strike',
  strike: 'strike',
  code: 'code',
  kbd: 'code',
  samp: 'code',
  tt: 'code',
};

function readMarks(element: HTMLElement, around: Marks): Marks {
  const marks = new Map(around);
  const name = TAGS[element.localName];
  if (name) marks.set(name, null);
  const { fontWeight, fontStyle, textDecoration, textDecorationLine } = element.style;
  if (fontWeight) {
    if (/^(bold|bolder|[6-9]00)$/.test(fontWeight)) marks.set('bold', null);
    else marks.delete('bold');
  }
  if (fontStyle === 'italic') marks.set('italic', null);
  else if (fontStyle) marks.delete('italic');
  const lines = `${textDecoration} ${textDecorationLine}`;
  if (lines.includes('underline')) marks.set('underline', null);
  if (lines.includes('line-through')) marks.set('strike', null);
  if (element.localName === 'a') {
    const href = element.getAttribute('href') ?? '';
    if (/^[a-z]+:/i.test(href) && toAddress(href)) marks.set('link', { href });
  }
  // Links have a line already
  if (marks.has('link')) marks.delete('underline');
  return marks;
}

class Reader {
  nodes: Node[] = [];
  #schema: Schema;
  #hasTables: boolean;
  #line: { look: Look; parts: { text: string; marks: Marks }[] } | undefined;
  // The next line is the first of an item in a list
  #item: Partial<Look> | undefined;

  constructor(schema: Schema, hasTables: boolean) {
    this.#schema = schema;
    this.#hasTables = hasTables;
  }

  #start(look: Look) {
    this.#line = { look: { ...look, ...this.#item }, parts: [] };
    this.#item = undefined;
  }

  finish() {
    if (!this.#line) return;
    const { look, parts } = this.#line;
    this.#line = undefined;
    const last = parts.at(-1);
    if (last) last.text = last.text.replace(/ $/, '');
    const { marks: types, nodes } = this.#schema;
    const texts = parts
      .filter(({ text }) => text)
      .map(({ text, marks }) =>
        this.#schema.text(
          text,
          MARK_NAMES.filter(name => marks.has(name)).map(name =>
            types[name]!.create(marks.get(name)),
          ),
        ),
      );
    this.nodes.push(withLinks(nodes.line!.create(look, texts)));
  }

  #readText(typed: string, { look, marks, keepsSpaces }: Place) {
    let text = typed.replace(/\r/g, '');
    if (!keepsSpaces) {
      text = text.replace(/[ \t\n]+/g, ' ');
      const before = this.#line?.parts.at(-1)?.text ?? ' ';
      if (before.endsWith(' ')) text = text.trimStart();
      if (!text) return;
    }
    for (const [index, line] of text.split('\n').entries()) {
      if (index) this.finish();
      if (!line && !index) continue;
      if (!this.#line) this.#start(look);
      this.#line!.parts.push({ text: line, marks });
    }
  }

  #readTable(element: HTMLElement) {
    const { table, tableRow, tableCell, tableHeaderCell, line } = this.#schema.nodes;
    const rows = [...(element as HTMLTableElement).rows].map(row =>
      tableRow!.create(
        null,
        [...row.cells].map(cell => {
          const reader = new Reader(this.#schema, false);
          reader.read(cell, { look: PLAIN, marks: new Map(), keepsSpaces: false });
          const type = cell.localName === 'th' ? tableHeaderCell! : tableCell!;
          const spans = { colspan: cell.colSpan, rowspan: cell.rowSpan };
          return type.create(spans, reader.nodes.length ? reader.nodes : line!.create());
        }),
      ),
    );
    const filled = rows.filter(({ childCount }) => childCount);
    if (filled.length) this.nodes.push(table!.create(null, filled));
  }

  read(parent: ParentNode, place: Place) {
    for (const node of parent.childNodes) {
      if (node.nodeType === 3) this.#readText(node.nodeValue ?? '', place);
      else if (node instanceof HTMLElement) this.#readElement(node, place);
    }
    if (parent instanceof HTMLElement && (parent.matches(BLOCKS) || parent.localName === 'body')) {
      this.finish();
    }
  }

  #readElement(element: HTMLElement, place: Place) {
    const { localName: tag, style } = element;
    if (element.matches(SKIPPED) || style.display === 'none') return;
    const { look } = place;
    if (tag === 'br') {
      if (!this.#line) this.#start(look);
      this.finish();
      return;
    }
    if (tag === 'input') {
      if (element.getAttribute('type') === 'checkbox' && this.#item && !this.#line) {
        this.#item = { list: 'task', checked: element.hasAttribute('checked') };
      }
      return;
    }
    const isBlock = element.matches(BLOCKS);
    if (isBlock || tag === 'hr' || tag === 'pre') this.finish();
    const { quotes, level } = look;
    if (tag === 'hr') {
      this.nodes.push(this.#schema.nodes.divider!.create({ quotes, level }));
      return;
    }
    if (tag === 'pre') {
      const text = element.textContent.replace(/\r/g, '').replace(/\n$/, '');
      const info = /\blanguage-([\w+#-]+)/.exec(element.innerHTML)?.[1] ?? '';
      const content = text ? this.#schema.text(text) : null;
      this.nodes.push(this.#schema.nodes.codeBlock!.create({ quotes, level, info }, content));
      return;
    }
    if (tag === 'table' && this.#hasTables) return this.#readTable(element);

    const inside: Place = {
      look: { ...look },
      marks: readMarks(element, place.marks),
      keepsSpaces: style.whiteSpace ? style.whiteSpace.startsWith('pre') : place.keepsSpaces,
    };
    if (/^h[1-6]$/.test(tag)) inside.look.kind = tag as Look['kind'];
    if (tag === 'blockquote') inside.look.quotes++;
    if (tag === 'ul' || tag === 'ol') inside.look.level++;
    if (tag === 'li') {
      const box = element.getAttribute('aria-checked');
      const isNumbered = element.parentElement?.localName === 'ol';
      const start = Number((element.parentElement as HTMLOListElement | null)?.start) || 1;
      this.#item = {
        list: box ? 'task' : isNumbered ? 'number' : 'bullet',
        checked: box === 'true',
        start: isNumbered && start > 1 ? start : null,
      };
      inside.look.level = Math.max(1, inside.look.level);
    }
    this.read(element, inside);
    if (tag === 'li') this.#item = undefined;
  }
}

// Addresses in plain text become links, as when they are typed
function withLinks(line: Node): Node {
  const { link, code, verbatim } = line.type.schema.marks;
  const texts = line.children.flatMap(node => {
    if ([link, code, verbatim].some(type => type!.isInSet(node.marks))) return [node];
    const { text = '', marks } = node;
    const made: Node[] = [];
    const add = (from: number, to: number, more: readonly Mark[]) => {
      if (from < to) made.push(line.type.schema.text(text.slice(from, to), more));
    };
    let done = 0;
    for (const { 0: word, index } of text.matchAll(/\S+/g)) {
      const found = findAddress(word);
      if (!found) continue;
      const from = index + found.index;
      add(done, from, marks);
      done = from + found.text.length;
      add(from, done, link!.create({ href: found.href }).addToSet(marks));
    }
    add(done, text.length, marks);
    return made;
  });
  return line.copy(Fragment.from(texts));
}

export function parseText(text: string, { parent }: ResolvedPos) {
  const { schema } = parent.type;
  const lines = text
    .split(/\r\n?|\n/)
    .map(line => withLinks(schema.nodes.line!.create(null, line ? schema.text(line) : null)));
  return new Slice(Fragment.from(lines), 1, 1);
}

export function readHTML(body: ParentNode, schema: Schema, hasTables: boolean) {
  const reader = new Reader(schema, hasTables);
  reader.read(body, { look: PLAIN, marks: new Map(), keepsSpaces: false });
  reader.finish();
  return reader.nodes;
}

const isPlain = (node: Node | undefined) =>
  node?.type.name === 'line' && !isDeep(node.attrs as Look);

export function insertNodes(state: EditorState, nodes: readonly Node[]) {
  const { $from, empty } = state.selection;
  const { tr } = state;
  // In place of an empty line, and not between two halves of it
  if (empty && isPlain($from.parent) && !$from.parent.content.size) {
    tr.replaceWith($from.before(), $from.after(), nodes);
    const end = $from.before() + Fragment.from(nodes).size;
    return tr.setSelection(Selection.near(tr.doc.resolve(end), -1)).scrollIntoView();
  }
  const slice = new Slice(
    Fragment.from(nodes),
    isPlain(nodes[0]) ? 1 : 0,
    isPlain(nodes.at(-1)) ? 1 : 0,
  );
  return tr.replaceSelection(slice).scrollIntoView();
}

// Undefined when there is nothing in it to paste
export function pasteHTML(state: EditorState, html: string) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const nodes = readHTML(body, state.schema, state.selection.$from.depth === 1);
  return nodes.length ? insertNodes(state, nodes) : undefined;
}
