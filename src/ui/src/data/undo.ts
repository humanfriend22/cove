// What can be undone in a document, kept so that it is still there after a reload
import { closeHistory, undo, undoDepth } from 'prosekit/pm/history';
import type { Node } from 'prosekit/pm/model';
import { EditorState, Plugin, PluginKey, Selection } from 'prosekit/pm/state';
import { Step } from 'prosekit/pm/transform';

// What one undo takes back
type Group = readonly Step[];

interface Log {
  // The document before the first group
  base: Node;
  done: readonly Group[];
  // The last one is what redo does next
  undone: readonly Group[];
}

export interface SavedUndo {
  base: unknown;
  done: unknown[][];
  undone: unknown[][];
}

const MAX_GROUPS = 200;

const key = new PluginKey<Log>('cove-undo');
const startAt = (base: Node): Log => ({ base, done: [], undone: [] });

// Must come after the history plugin, whose new state it reads
export const createUndoLog = () =>
  new Plugin<Log>({
    key,
    state: {
      init: (_config, { doc }) => startAt(doc),
      apply(tr, log, before, after) {
        if (!tr.docChanged) return log;
        const { done, undone } = log;
        // prosemirror-history marks its own changes with this, and has no other way to tell them
        const own = tr.getMeta('history$') as { redo: boolean } | undefined;
        if (own) {
          const group = (own.redo ? undone : done).at(-1);
          if (!group) return startAt(after.doc);
          return own.redo
            ? { ...log, done: [...done, group], undone: undone.slice(0, -1) }
            : { ...log, done: done.slice(0, -1), undone: [...undone, group] };
        }
        const last = undoDepth(after) > undoDepth(before) ? undefined : done.at(-1);
        return {
          ...log,
          done: last ? [...done.slice(0, -1), [...last, ...tr.steps]] : [...done, tr.steps],
          undone: [],
        };
      },
    },
  });

const toJSON = (groups: readonly Group[]) => groups.map(steps => steps.map(step => step.toJSON()));

export function readUndo(state: EditorState): SavedUndo {
  const { base, done, undone } = key.getState(state)!;
  const old = done.slice(0, -MAX_GROUPS);
  const start = old.flat().reduce((doc, step) => step.apply(doc).doc!, base);
  return { base: start.toJSON(), done: toJSON(done.slice(old.length)), undone: toJSON(undone) };
}

// Undo puts the cursor where it was before a change, so it goes to the change first
function moveTo(state: EditorState, step: Step) {
  let at: number | undefined;
  step.getMap().forEach(from => (at ??= from));
  at ??= (step as Step & { from?: number }).from ?? 0;
  return state.apply(state.tr.setSelection(Selection.near(state.doc.resolve(at))));
}

// Makes every change again on the document as it was. Without what was saved if that does not end
// in the same document, such as after a change in another tab
export function restoreUndo(state: EditorState, saved: SavedUndo): EditorState {
  try {
    const { schema, plugins } = state;
    let next = EditorState.create({ doc: schema.nodeFromJSON(saved.base), plugins });
    for (const steps of [...saved.done, ...saved.undone.toReversed()]) {
      const group = steps.map(step => Step.fromJSON(schema, step));
      if (group[0]) next = moveTo(next, group[0]);
      const { tr } = next;
      for (const step of group) tr.step(step);
      next = next.apply(closeHistory(tr));
    }
    for (const _ of saved.undone) undo(next, tr => (next = next.apply(tr)));
    if (!next.doc.eq(state.doc)) return state;
    return next.apply(next.tr.setSelection(Selection.atStart(next.doc)));
  } catch {
    return state;
  }
}

const PREFIX = 'document-undo:';
const MAX_LENGTH = 1_000_000;

export function storeUndo(id: string, state: EditorState) {
  const saved = readUndo(state);
  let text = JSON.stringify(saved);
  if (text.length > MAX_LENGTH || saved.done.length + saved.undone.length === 0) text = '';
  localStorage.removeItem(PREFIX + id);
  while (text) {
    try {
      localStorage.setItem(PREFIX + id, text);
      return;
    } catch {
      // The browser gives all of Cove a few MB
      const other = Object.keys(localStorage).find(name => name.startsWith(PREFIX));
      if (!other) return;
      localStorage.removeItem(other);
    }
  }
}

export function loadUndo(id: string, state: EditorState) {
  const text = localStorage.getItem(PREFIX + id);
  return text ? restoreUndo(state, JSON.parse(text) as SavedUndo) : state;
}
