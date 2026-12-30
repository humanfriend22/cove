// Draws Markdown as what it means, or as it is typed while it is edited
import { definePlugin } from 'prosekit/core';
import type { Node } from 'prosekit/pm/model';
import { type EditorState, Plugin, PluginKey, type Transaction } from 'prosekit/pm/state';
import { Decoration, DecorationSet, type EditorView } from 'prosekit/pm/view';
import { drawBox } from './boxes.ts';
import { openLink } from './links.ts';
import { type Line, type Piece, type PieceKind, piecesByLine, readMarkdown } from './markdown.ts';

// Lines that follow each other, which are one text. A table comes between two of them, and each
// of its cells has its own
interface Run {
  source: string;
  lines: Line[];
  pieces: Piece[];
  // Where each line starts: in the document, and in the source
  positions: number[];
  offsets: number[];
}

interface Formatting {
  runs: Run[];
  lines: Drawn[];
  decorations: DecorationSet;
  // Whether the characters of the Markdown show
  isRaw: boolean;
}

const key = new PluginKey<Formatting>('cove-formatting');

function readRuns(doc: Node): Run[] {
  const runs: Run[] = [];
  function visit(parent: Node, start: number) {
    let texts: string[] = [];
    let positions: number[] = [];
    const finish = () => {
      if (!texts.length) return;
      const source = texts.join('\n');
      const { lines, pieces } = readMarkdown(source);
      let offset = 0;
      const offsets = texts.map(text => (offset += text.length + 1) - text.length - 1);
      runs.push({ source, lines, pieces, positions, offsets });
      texts = [];
      positions = [];
    };
    parent.forEach((child, offset) => {
      if (child.type.name === 'line') {
        texts.push(child.textContent);
        positions.push(start + offset + 1);
      } else {
        finish();
        visit(child, start + offset + 1);
      }
    });
    finish();
  }
  visit(doc, 0);
  return runs;
}

// The run and line of a place in the document
function findLine(runs: Run[], pos: number) {
  for (const run of runs) {
    const index = run.positions.findLastIndex(start => start <= pos);
    const start = run.positions[index];
    if (start === undefined) return;
    const end = start + lengthOf(run, index);
    if (pos <= end) return { run, index, line: run.lines[index]! };
  }
  return undefined;
}

const lengthOf = ({ offsets, source }: Run, index: number) =>
  (offsets[index + 1] ?? source.length + 1) - offsets[index]! - 1;

function toggleBox(view: EditorView, getPos: () => number | undefined) {
  const at = getPos();
  if (at === undefined) return;
  const isChecked = view.state.doc.textBetween(at + 1, at + 2) !== ' ';
  view.dispatch(view.state.tr.insertText(isChecked ? ' ' : 'x', at + 1, at + 2));
}

// One line of the document, and what it looks like. Lines with the same look are drawn the same
interface Drawn {
  start: number;
  end: number;
  look: string;
  draw: () => Decoration[];
}

function drawLine(start: number, length: number, line: Line, pieces: Piece[], isRaw: boolean) {
  const { kind, level, quotes, gutter, marker, isFirst, isLast } = line;
  const decorations: Decoration[] = [];
  const classes = [
    kind !== 'text' && kind,
    level && 'indented',
    quotes && 'quote',
    isFirst && 'first',
    isLast && 'last',
    isRaw && 'raw',
  ].filter(Boolean);
  if (classes.length) {
    const style = level ? `--level: ${level}` : '';
    decorations.push(
      Decoration.node(start - 1, start + length + 1, {
        class: classes.join(' '),
        style,
        ...((kind === 'code' || kind === 'fence') && { spellcheck: 'false' }),
      }),
    );
  }
  if (gutter) {
    const names = ['gutter', !isRaw && (marker ?? 'hidden-gutter')].filter(Boolean);
    decorations.push(Decoration.inline(start, start + gutter, { class: names.join(' ') }));
  }
  if (isRaw) return decorations;
  for (const { kind, from, to, address, isChecked = false } of pieces) {
    if (kind === 'box') {
      decorations.push(
        Decoration.widget(start + from, drawBox(isChecked, toggleBox), {
          key: `box-${isChecked}`,
          side: -1,
          stopEvent: () => true,
        }),
      );
    }
    const attributes = address
      ? { nodeName: 'a', href: address }
      : { class: kind === 'box' ? 'syntax' : kind };
    decorations.push(Decoration.inline(start + from, start + to, attributes));
  }
  return decorations;
}

function listLines(runs: Run[], isRaw: boolean): Drawn[] {
  return runs.flatMap(run => {
    const { source, lines, positions } = run;
    const inLines = piecesByLine(run, source.split('\n'));
    return lines.map((line, at): Drawn => {
      const start = positions[at]!;
      const length = lengthOf(run, at);
      const { unit: _, ...looks } = line;
      return {
        start,
        end: start + length,
        look: JSON.stringify([length, looks, isRaw || inLines[at]]),
        draw: () => drawLine(start, length, line, inLines[at]!, isRaw),
      };
    });
  });
}

// Only lines that look different are drawn again: drawing all of a long document takes too long
function redraw(tr: Transaction, before: Formatting, lines: Drawn[]) {
  const old = before.lines;
  let decorations = before.decorations;
  let changed: Drawn[];
  if (!tr.docChanged) {
    changed = lines.filter(({ look }, index) => look !== old[index]!.look);
  } else {
    decorations = decorations.map(tr.mapping, tr.doc);
    // What was replaced has lost what was drawn on it, also when it looks the same
    let [from, to] = [Infinity, -Infinity];
    for (const [index, map] of tr.mapping.maps.entries()) {
      const rest = tr.mapping.slice(index + 1);
      map.forEach((_from, _to, start, end) => {
        from = Math.min(from, rest.map(start, -1));
        to = Math.max(to, rest.map(end, 1));
      });
    }
    const most = Math.min(lines.length, old.length);
    let first = 0;
    while (first < most && lines[first]!.end < from && lines[first]!.look === old[first]!.look) {
      first++;
    }
    let last = 0;
    while (
      last < most - first &&
      lines.at(-1 - last)!.start > to &&
      lines.at(-1 - last)!.look === old.at(-1 - last)!.look
    ) {
      last++;
    }
    changed = lines.slice(first, lines.length - last);
  }
  if (!changed.length) return decorations;
  const gone = changed.flatMap(({ start, end }) =>
    decorations
      .find(start - 1, end + 1)
      .filter(({ from, to }) => from >= start - 1 && to <= end + 1),
  );
  return decorations.remove(gone).add(
    tr.doc,
    changed.flatMap(({ draw }) => draw()),
  );
}

export const showMarkdown = (view: EditorView, isRaw: boolean) =>
  view.dispatch(view.state.tr.setMeta(key, isRaw));

// The line at a place, or else with the cursor, and the text it is in. None in Docs mode
export const lineAt = (state: EditorState, pos = state.selection.head) =>
  findLine(key.getState(state)?.runs ?? [], pos);

export const INLINE: ReadonlySet<PieceKind> = new Set([
  'bold',
  'italic',
  'underline',
  'strike',
  'inline-code',
  'link',
]);

export function isInCode(state: EditorState) {
  const kind = lineAt(state)?.line.kind;
  return kind === 'code' || kind === 'fence';
}

// Going up or down, the browser stays in what is in front of a list's text, as that has a width
// of its own. Without it for a moment, it is text like the rest
function keepLevel({ dom }: EditorView) {
  const flatten = ({ key: name }: KeyboardEvent) => {
    if (name !== 'ArrowUp' && name !== 'ArrowDown') return;
    dom.classList.add('flat');
    requestAnimationFrame(() => dom.classList.remove('flat'));
  };
  dom.addEventListener('keydown', flatten, true);
  return { destroy: () => dom.removeEventListener('keydown', flatten, true) };
}

export const defineFormatting = () =>
  definePlugin(
    new Plugin<Formatting>({
      key,
      state: {
        init(_config, { doc }) {
          const runs = readRuns(doc);
          const lines = listLines(runs, false);
          const decorations = DecorationSet.create(
            doc,
            lines.flatMap(({ draw }) => draw()),
          );
          return { runs, lines, decorations, isRaw: false };
        },
        apply(tr, before) {
          const isRaw = (tr.getMeta(key) as boolean | undefined) ?? before.isRaw;
          if (!tr.docChanged && isRaw === before.isRaw) return before;
          const runs = tr.docChanged ? readRuns(tr.doc) : before.runs;
          const lines = listLines(runs, isRaw);
          return { runs, lines, decorations: redraw(tr, before, lines), isRaw };
        },
      },
      props: {
        decorations: state => key.getState(state)!.decorations,
        handleDOMEvents: { click: openLink, auxclick: openLink },
      },
      view: keepLevel,
    }),
  );
