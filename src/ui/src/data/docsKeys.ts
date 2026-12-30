// What keys and buttons do in Docs mode. Each gives the change, or undefined when there is none
import { toggleMark as toggle } from 'prosekit/pm/commands';
import type { Mark, Node } from 'prosekit/pm/model';
import { type EditorState, TextSelection, type Transaction } from 'prosekit/pm/state';
import { isDeep, type List, type Look, PLAIN } from './docsText.ts';
import { toAddress } from './links.ts';

export type Style = 'text' | 'h1' | 'h2' | 'h3' | 'quote' | 'code';

const lookOf = (node: Node) => node.attrs as Look;
const isLine = (node: Node | null | undefined) => node?.type.name === 'line';
const isCode = (node: Node | null | undefined) => node?.type.name === 'codeBlock';
const isDivider = (node: Node | null | undefined) => node?.type.name === 'divider';

const setLook = (tr: Transaction, pos: number, changes: Partial<Look>) =>
  tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, ...changes });

const putCursor = (tr: Transaction, pos: number) =>
  tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();

const below = (look: Look): Look => ({ ...look, start: null, checked: false });

interface Block {
  node: Node;
  pos: number;
}

// The lines and code that the selection is in
function chosen({ doc, selection }: EditorState): Block[] {
  const blocks: Block[] = [];
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (node.isTextblock) blocks.push({ node, pos });
      return !node.isTextblock;
    });
  }
  return blocks;
}

/// Links

const ADDRESS = /(?:^|[\s(])((?:https?:\/\/|www\.)\S+?|[\w.+-]+@[\w-]+(?:\.[\w-]+)+)[.,!?;:)'"]*$/i;

// The address that a text ends with, which is the one Markdown would find too
export function findAddress(typed: string) {
  const found = ADDRESS.exec(typed);
  const text = found?.[1];
  if (!text) return;
  const href = /^www\./i.test(text)
    ? `http://${text}`
    : /^https?:/i.test(text)
      ? text
      : `mailto:${text}`;
  return toAddress(href) ? { text, href, index: found.index + found[0].indexOf(text) } : undefined;
}

// Makes a link of an address that ends at a place
export function linkBefore(tr: Transaction, pos: number) {
  const { parent, parentOffset } = tr.doc.resolve(pos);
  const found = isLine(parent) && findAddress(parent.textBetween(0, parentOffset));
  if (!found) return;
  const from = pos - parentOffset + found.index;
  const to = from + found.text.length;
  const { link, code, verbatim } = tr.doc.type.schema.marks;
  if ([link, code, verbatim].some(type => tr.doc.rangeHasMark(from, to, type!))) return;
  tr.addMark(from, to, link!.create({ href: found.href }));
}

// The link with the cursor, or the one that is chosen
export function currentLink({ selection, schema, doc }: EditorState) {
  const { $from, empty } = selection;
  const type = schema.marks.link!;
  const isIn = (node: Node | null) => node && type.isInSet(node.marks);
  const mark = isIn($from.nodeAfter) || (empty && isIn($from.nodeBefore));
  if (!mark) return;
  let [from, to] = [$from.pos, $from.pos];
  const has = (pos: number) => mark.isInSet(doc.resolve(pos).nodeAfter?.marks ?? []);
  while (from > $from.start() && has(from - 1)) from--;
  while (to < $from.end() && has(to)) to++;
  return { from, to, href: mark.attrs.href as string };
}

// Without an address the link goes away, and its text stays
export function setLink(state: EditorState, address: string) {
  const { selection, schema, tr } = state;
  const type = schema.marks.link!;
  const current = currentLink(state);
  const { from, to } = selection.empty && current ? current : selection;
  if (!address) return tr.removeMark(from, to, type);
  const mark = type.create({ href: address });
  if (from < to) return tr.removeMark(from, to, type).addMark(from, to, mark);
  if (!isLine(selection.$from.parent)) return;
  return tr.replaceSelectionWith(schema.text(address, [mark]), false).scrollIntoView();
}

/// Marks

export function hasMark({ selection, storedMarks, schema, doc }: EditorState, name: string) {
  const type = schema.marks[name]!;
  if (selection.empty) return !!type.isInSet(storedMarks ?? selection.$from.marks());
  let [isIn, isOut] = [false, false];
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, node => {
      if (!node.isText) return;
      if (type.isInSet(node.marks)) isIn = true;
      else isOut = true;
    });
  }
  return isIn && !isOut;
}

export function toggleMark(state: EditorState, name: string) {
  let changed: Transaction | undefined;
  toggle(state.schema.marks[name]!, null, { removeWhenPresent: false })(
    state,
    tr => (changed = tr),
  );
  return changed;
}

// A header starts bold, unless bold was just turned off
export function typeInHeader(state: EditorState, typed: string) {
  const { $from, empty } = state.selection;
  if (!empty || state.storedMarks || $from.depth < 4 || !isLine($from.parent)) return;
  const cell = $from.node(-1);
  if (cell.type.name !== 'tableHeaderCell' || cell.childCount > 1 || cell.textContent) return;
  const text = state.schema.text(typed, [state.schema.marks.bold!.create()]);
  return state.tr.replaceSelectionWith(text, false).scrollIntoView();
}

/// Lines

function addCodeLine(state: EditorState, canLeave: boolean) {
  const { $from, $to, empty } = state.selection;
  const { parent, parentOffset, pos } = $from;
  if (!$from.sameParent($to)) return;
  const text = parent.textContent;
  // The third Enter at its end
  if (canLeave && empty && parentOffset === text.length && text.endsWith('\n\n')) {
    const tr = state.tr.delete(pos - 2, pos);
    const at = tr.mapping.map($from.after());
    const { quotes, level } = lookOf(parent);
    tr.insert(at, state.schema.nodes.line!.create({ quotes, level }));
    return putCursor(tr, at + 1);
  }
  const line = text.slice(text.lastIndexOf('\n', parentOffset - 1) + 1, parentOffset);
  return state.tr.insertText(`\n${/^\s*/.exec(line)![0]}`).scrollIntoView();
}

// Enter. With Shift, the new line belongs to the same item of a list
export function addLine(state: EditorState, isSame = false) {
  const { selection } = state;
  if (!(selection instanceof TextSelection)) return;
  const { $from, empty } = selection;
  if (isCode($from.parent)) return addCodeLine(state, !isSame);
  if (!isLine($from.parent)) return;
  const look = lookOf($from.parent);
  if (empty && !$from.parent.content.size && isDeep(look) && !isSame) {
    const { list, level, quotes, kind } = look;
    // One step at a time, as with Backspace
    const changes =
      kind !== 'text'
        ? { kind: 'text' as const }
        : level > 1 && list
          ? { level: level - 1 }
          : list || level
            ? { list: null, level: 0 }
            : { quotes: quotes - 1 };
    return setLook(state.tr, $from.before(), changes).scrollIntoView();
  }

  const marks = state.storedMarks ?? $from.marks();
  const tr = state.tr;
  if (!empty) tr.deleteSelection();
  else linkBefore(tr, $from.pos);
  const at = tr.selection.$from;
  if (!isLine(at.parent)) return tr.scrollIntoView();
  const own = lookOf(at.parent);
  const next = isSame ? { ...below(own), list: null } : below(own);
  if (at.parentOffset === 0 && at.parent.content.size && !isSame) {
    // The line itself goes down, so a heading stays one
    setLook(tr, at.before(), { start: null });
    tr.insert(at.before(), at.parent.type.create({ ...own, kind: 'text', checked: false }));
    return tr.scrollIntoView();
  }
  const isEnd = at.parentOffset === at.parent.content.size;
  tr.split(at.pos, 1, [
    { type: at.parent.type, attrs: { ...next, kind: isEnd || isSame ? 'text' : own.kind } },
  ]);
  return tr.ensureMarks(marks).scrollIntoView();
}

function toLines({ schema }: EditorState, node: Node, look: Partial<Look>) {
  const { quotes, level } = lookOf(node);
  return node.textContent
    .split('\n')
    .map(text =>
      schema.nodes.line!.create({ quotes, level, ...look }, text ? schema.text(text) : null),
    );
}

// Backspace at the start of a line takes away what it is, before it joins the line above
export function deleteAtStart(state: EditorState) {
  const { $from, empty } = state.selection;
  const { parent, parentOffset } = $from;
  if (!empty || parentOffset || !parent.isTextblock) return;
  const { tr } = state;
  const start = $from.before();
  if (isCode(parent)) {
    tr.replaceWith(start, start + parent.nodeSize, toLines(state, parent, {}));
    return putCursor(tr, start + 1);
  }
  const { kind, list, level, quotes } = lookOf(parent);
  if (kind !== 'text') return setLook(tr, start, { kind: 'text' });
  if (list) return setLook(tr, start, { list: null });
  if (level) return setLook(tr, start, { level: 0 });
  if (quotes) return setLook(tr, start, { quotes: quotes - 1 });
  const above = $from.node(-1).maybeChild($from.index(-1) - 1);
  if (isDivider(above)) return tr.delete(start - above!.nodeSize, start).scrollIntoView();
  if (!isCode(above)) return;
  if (!parent.content.size && $from.node(-1).childCount > 1) tr.delete(start, start + 2);
  return putCursor(tr, start - 1);
}

// Delete at the end of a line, before a divider or code
export function deleteAtEnd(state: EditorState) {
  const { $from, empty } = state.selection;
  const { parent, parentOffset } = $from;
  if (!empty || !parent.isTextblock || parentOffset < parent.content.size) return;
  const { tr } = state;
  const next = $from.node(-1).maybeChild($from.index(-1) + 1);
  const end = $from.after();
  if (isDivider(next)) return tr.delete(end, end + next!.nodeSize);
  if (isCode(parent) && isLine(next)) {
    return next!.content.size ? putCursor(tr, end + 1) : tr.delete(end, end + next!.nodeSize);
  }
  if (!isCode(next)) return;
  if (parent.content.size) return putCursor(tr, end + 1);
  return putCursor(tr.delete($from.before(), end), $from.before() + 1);
}

// Tab, in lists and code
export function indent(state: EditorState, isBack: boolean) {
  const { $from } = state.selection;
  if ($from.depth !== 1) return;
  if (isCode($from.parent)) return isBack ? undefined : state.tr.insertText('  ');
  const items = chosen(state).filter(({ node }) => isLine(node) && lookOf(node).level > 0);
  if (!items.length) return;
  const { tr } = state;
  for (const { node, pos } of items) {
    const { level } = lookOf(node);
    setLook(tr, pos, { level: Math.max(1, level + (isBack ? -1 : 1)), start: null });
  }
  return tr.scrollIntoView();
}

// The arrow has nowhere to go from code that the document starts with
export function lineAbove(state: EditorState) {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth !== 1 || $from.before() || !isCode($from.parent)) return;
  if ($from.parent.textBetween(0, $from.parentOffset).includes('\n')) return;
  return putCursor(state.tr.insert(0, state.schema.nodes.line!.create()), 1);
}

const STARTS: [RegExp, List][] = [
  [/^-$/, 'bullet'],
  [/^\d{1,9}\.$/, 'number'],
  [/^\[ ?\]$/, 'task'],
];

// "- ", "1. " and "[] " start a list. `typed` says how many characters came after it
export function startList(state: EditorState, typed = 0) {
  const { $from, empty } = state.selection;
  const { parent, parentOffset, pos } = $from;
  if (!empty || !isLine(parent) || lookOf(parent).list || lookOf(parent).kind !== 'text') return;
  const text = parent.textBetween(0, parentOffset - typed);
  const list = STARTS.find(([start]) => start.test(text))?.[1];
  if (!list) return;
  const number = Number.parseInt(text, 10);
  return setLook(state.tr.delete($from.start(), pos), $from.before(), {
    list,
    level: Math.max(1, lookOf(parent).level),
    start: list === 'number' && number !== 1 ? number : null,
  });
}

export function toggleList(state: EditorState, list: List) {
  const lines = chosen(state).filter(({ node }) => isLine(node));
  if (!lines.length) return;
  const isOn = lines.every(({ node }) => lookOf(node).list === list);
  const { tr } = state;
  for (const { node, pos } of lines) {
    const { level } = lookOf(node);
    setLook(
      tr,
      pos,
      isOn ? { list: null, level: 0 } : { list, level: Math.max(1, level), start: null },
    );
  }
  return tr;
}

const isStyle = (node: Node, style: Style) => styleOf(node) === style;
function styleOf(node: Node): Style | undefined {
  if (isCode(node)) return 'code';
  const { kind, quotes } = lookOf(node);
  if (kind === 'text') return quotes ? 'quote' : 'text';
  return kind === 'h1' || kind === 'h2' || kind === 'h3' ? kind : undefined;
}

// Lines become one block of code, and the other way around
export function setStyle(state: EditorState, style: Style) {
  const { tr, schema, selection } = state;
  const blocks = chosen(state);
  if (!blocks.length || blocks.every(({ node }) => isStyle(node, style))) return;
  if (style === 'code') {
    const { $from, $to } = selection;
    const [first, last] = [blocks[0]!, blocks.at(-1)!];
    const size = blocks.reduce((sum, { node }) => sum + node.nodeSize, 0);
    const end = last.pos + last.node.nodeSize;
    // Not across tables and widgets
    if (end - first.pos !== size || selection.ranges.length > 1) return;
    const text = blocks.map(({ node }) => node.textContent).join('\n');
    const { quotes, level, list } = { ...PLAIN, ...first.node.attrs };
    tr.replaceWith(
      first.pos,
      end,
      schema.nodes.codeBlock!.create(
        { quotes, level: list ? level - 1 : level },
        text ? schema.text(text) : null,
      ),
    );
    const move = (pos: number) =>
      pos - blocks.filter(block => block.pos > first.pos && block.pos < pos).length;
    return tr
      .setSelection(TextSelection.create(tr.doc, move($from.pos), move($to.pos)))
      .scrollIntoView();
  }
  const look: Partial<Look> =
    style === 'quote'
      ? { kind: 'text', quotes: 1 }
      : { kind: style, quotes: 0, ...(style !== 'text' && { checked: false }) };
  const textAt = (pos: number) => {
    let more = 0;
    for (const { node, pos: start } of blocks) {
      if (isCode(node) && start < pos) {
        more += node.textContent.slice(0, pos - start - 1).split('\n').length - 1;
      }
    }
    return pos + more;
  };
  for (const { node, pos } of blocks.toReversed()) {
    if (isCode(node)) tr.replaceWith(pos, pos + node.nodeSize, toLines(state, node, look));
    // A checkbox and a heading do not go together
    else if (style !== 'text' && style !== 'quote' && lookOf(node).list === 'task')
      setLook(tr, pos, { ...look, list: null, level: 0 });
    else setLook(tr, pos, look);
  }
  if (selection instanceof TextSelection && blocks.some(({ node }) => isCode(node))) {
    const { anchor, head } = selection;
    tr.setSelection(TextSelection.create(tr.doc, textAt(anchor), textAt(head)));
  }
  return tr.scrollIntoView();
}

// What the toolbar shows
export function currentStyle(state: EditorState) {
  const [first] = chosen(state);
  const list = first && isLine(first.node) ? lookOf(first.node).list : null;
  return { style: first && styleOf(first.node), list };
}

// Escape goes to plain text: after bold and the like, or else below code, a list, a quote or
// a heading
export function leaveFormatting(state: EditorState) {
  const { selection, storedMarks, tr, schema } = state;
  if (!(selection instanceof TextSelection)) return;
  const { $head } = selection;
  const { parent } = $head;
  const marks: readonly Mark[] = storedMarks ?? $head.marks();
  if (marks.length) {
    let at = $head.pos;
    const has = () =>
      tr.doc.resolve(at).nodeAfter?.marks.some(mark => marks.some(other => other.eq(mark)));
    while (at < $head.end() && has()) at++;
    return putCursor(tr, at).setStoredMarks([]);
  }

  const container = $head.node(-1);
  const isOwn = (node: Node | null | undefined): node is Node =>
    !!node && (isLine(node) || isCode(node) || isDivider(node));
  if (isLine(parent) && !isDeep(lookOf(parent))) return;
  if (isLine(parent) && !parent.content.size) return setLook(tr, $head.before(), PLAIN);
  let index = $head.index(-1);
  let end = $head.after();
  const isInGroup = ({ attrs }: Node) => attrs.quotes > 0 || attrs.level > 0;
  while (isInGroup(container.child(index))) {
    const next = container.maybeChild(index + 1);
    if (!isOwn(next) || !isInGroup(next)) break;
    end += next.nodeSize;
    index++;
  }
  const next = container.maybeChild(index + 1);
  if (!isLine(next) || isDeep(lookOf(next!))) tr.insert(end, schema.nodes.line!.create());
  return putCursor(tr, end + 1);
}
