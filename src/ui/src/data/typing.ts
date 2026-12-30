// What keys do in code, in the header of a table and at the end of formatting
import type { Node } from 'prosekit/pm/model';
import { type EditorState, TextSelection, type Transaction } from 'prosekit/pm/state';
import { INLINE, lineAt } from './formatting.ts';
import { groupOf } from './markdown.ts';

const MARKS = /`{3,}|~{3,}/;

// What a next line of the same quote or list starts with: "> " stays, and "- " is a space
const continued = (start: string) => start.replace(/[^\s>]/g, ' ');

const createLine = ({ schema }: EditorState, text: string): Node =>
  schema.nodes.line!.create(null, text ? schema.text(text) : null);

const putCursor = (tr: Transaction, pos: number) =>
  tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();

// Enter in code. After its first line it is closed too, or all text below would become code
export function addCodeLine(state: EditorState) {
  const { $from, empty } = state.selection;
  const found = empty && lineAt(state);
  if (!found) return;
  const { run, line } = found;
  const text = $from.parent.textContent;
  const at = $from.parentOffset;
  if (line.kind === 'code') {
    const space = /^\s*/.exec(text.slice(line.gutter))![0];
    const start = text.slice(0, Math.min(at, line.gutter + space.length));
    return state.tr.split($from.pos).insertText(start).scrollIntoView();
  }
  if (line.kind !== 'fence' || !line.isFirst || at < text.length) return;
  const { 0: marks, index } = MARKS.exec(text)!;
  const start = continued(text.slice(0, index));
  // A new first line above other code leaves the last code without an end
  const isOpen = run.lines.some(
    ({ kind, isFirst, isLast }) => isLast && (kind === 'code' || isFirst),
  );
  const lines = [createLine(state, start)];
  if (isOpen) lines.push(createLine(state, start + marks));
  const below = $from.after();
  return putCursor(state.tr.insert(below, lines), below + 1 + start.length);
}

// The end of the code is already there, so typing it goes to it
export function typeCodeEnd(state: EditorState, typed: string) {
  const { $from, empty } = state.selection;
  const found = empty && lineAt(state);
  if (!found || found.line.kind !== 'code' || $from.parentOffset < $from.parent.content.size)
    return;
  const { run, index, line } = found;
  const next = run.lines[index + 1];
  if (next?.kind !== 'fence' || next.unit !== line.unit) return;
  const end = $from.doc.resolve($from.after()).nodeAfter!;
  const marks = MARKS.exec(end.textContent)![0];
  const text = $from.parent.textContent + typed;
  if (!text.endsWith(marks)) return;
  const kept = text.length - marks.length;
  const isEmpty = !text.slice(line.gutter, kept).trim();
  const tr = isEmpty
    ? state.tr.delete($from.before(), $from.after())
    : state.tr.delete($from.start() + kept, $from.pos);
  return putCursor(tr, tr.mapping.map($from.after()) + 1 + end.content.size);
}

// A header starts bold, with the characters for it, so that they can be taken away
export function typeInHeader(state: EditorState, typed: string) {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth < 4 || $from.node(-1).type.name !== 'tableHeaderCell') return;
  if ($from.node(-1).childCount > 1 || $from.parent.content.size) return;
  // Other characters can be the start of Markdown
  if (!/^[\p{L}\p{N}]/u.test(typed)) return;
  return putCursor(state.tr.insertText(`**${typed}**`), $from.pos + 2 + typed.length);
}

// Backspace in a header without text. "****" by itself would be a divider
export function clearHeader(state: EditorState) {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset !== 2 || $from.parent.textContent !== '****') return;
  return state.tr.delete($from.start(), $from.end());
}

// Escape goes to plain text: after bold and the like, or else below code, a list, a quote or
// a heading
export function leaveFormatting(state: EditorState) {
  const { selection, doc, tr } = state;
  const found = selection instanceof TextSelection && lineAt(state);
  if (!found) return;
  const { run, index, line } = found;
  const { lines, pieces, positions, offsets } = run;

  const at = offsets[index]! + selection.head - positions[index]!;
  const ends = pieces
    .filter(({ kind, from, to }) => INLINE.has(kind) && from <= at && at <= to)
    .map(({ to }) => pieces.find(({ kind, from }) => kind === 'syntax' && from === to)?.to ?? to);
  const end = Math.max(at, ...ends);
  if (end > at) {
    const inLine = offsets.findLastIndex(offset => offset <= end);
    return putCursor(tr, positions[inLine]! + end - offsets[inLine]!);
  }

  if (line.kind === 'text' && !line.level) return;
  const $head = selection.$head;
  if (line.level && $head.parent.content.size === line.gutter) {
    return tr.delete($head.start(), $head.end()).scrollIntoView();
  }
  const [, last] = groupOf(lines, index);
  const next = lines[last + 1];
  if (next?.kind === 'text' && !next.level) return putCursor(tr, positions[last + 1]!);

  const added = [createLine(state, '')];
  const { kind, isFirst, isLast, unit } = lines[last]!;
  if (isLast && (kind === 'code' || isFirst)) {
    const first = doc.resolve(positions[unit]!).parent.textContent;
    const { 0: marks, index: start } = MARKS.exec(first)!;
    added.unshift(createLine(state, continued(first.slice(0, start)) + marks));
  }
  const below = doc.resolve(positions[last]!).after();
  const size = added.reduce((sum, { nodeSize }) => sum + nodeSize, 0);
  return putCursor(tr.insert(below, added), below + size - 1);
}
