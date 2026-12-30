// ProseMirror cannot save its undo stack, so the changes are saved and made again,
// which builds the stack anew
import { history, redo, undo } from '@tiptap/pm/history';
import { Node, type Schema } from '@tiptap/pm/model';
import { type Command, EditorState, type Transaction } from '@tiptap/pm/state';
import { Step } from '@tiptap/pm/transform';

export const UNDO_DEPTH = 200;
const KEY = 'document-history:';

type Content = Record<string, unknown>;

export interface History {
  // The content before the oldest entry
  base: Content;
  entries: { time: number; steps: unknown[] }[];
}

const apply = (doc: Node, steps: unknown[], schema: Schema) =>
  steps.reduce<Node>((doc, step) => Step.fromJSON(schema, step).apply(doc).doc!, doc);

// The transactions of one change: the one that was made, and those that plugins added to it
export function record(saved: History, transactions: Transaction[], schema: Schema): History {
  const steps = transactions.flatMap(({ steps }) => steps.map(step => step.toJSON() as unknown));
  if (!steps.length) return saved;
  const entries = [...saved.entries, { time: transactions[0]!.time, steps }];
  let { base } = saved;
  while (entries.length > UNDO_DEPTH) {
    base = apply(schema.nodeFromJSON(base), entries.shift()!.steps, schema).toJSON() as Content;
  }
  return { base, entries };
}

function run(state: EditorState, command: Command) {
  let next: EditorState | undefined;
  command(state, transaction => (next = state.apply(transaction)));
  return next;
}

function replay(saved: History, schema: Schema) {
  let state = EditorState.create({
    doc: schema.nodeFromJSON(saved.base),
    plugins: [history({ depth: UNDO_DEPTH })],
  });
  for (const { time, steps } of saved.entries) {
    const transaction = state.tr.setTime(time);
    for (const step of steps) transaction.step(Step.fromJSON(schema, step));
    // A change that was an undo or a redo is made as one again, so the stack is as it was
    const same = [undo, redo]
      .map(command => run(state, command))
      .find(next => next?.doc.eq(transaction.doc));
    state = same ?? state.apply(transaction);
  }
  return state;
}

// The state to continue from. Its history is empty unless the saved one ends at this content
export function restore(saved: History | null, content: Content, schema: Schema) {
  const doc = schema.nodeFromJSON(content);
  if (saved) {
    try {
      const state = replay(saved, schema);
      if (state.doc.eq(doc)) return { history: saved, state };
    } catch (error) {
      console.warn(`The undo history could not be read: ${(error as Error).message}`);
    }
  }
  const fresh: History = { base: content, entries: [] };
  return { history: fresh, state: replay(fresh, schema) };
}

export function load(id: string): History | null {
  try {
    return JSON.parse(localStorage.getItem(KEY + id) ?? 'null') as History | null;
  } catch {
    return null;
  }
}

export function store(id: string, saved: History) {
  try {
    localStorage.setItem(KEY + id, JSON.stringify(saved));
  } catch {
    // Storage is full: this document's undo is not kept
    forget(id);
  }
}

export const forget = (id: string) => localStorage.removeItem(KEY + id);
