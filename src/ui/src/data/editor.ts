// The editor of a document, in one of its two modes. Here is the one for Markdown, where what is
// typed is what is saved. The other is in docsEditor.ts
import {
  createEditor,
  defineKeymap,
  defineNodeSpec,
  definePlugin,
  type Extension,
  type NodeJSON,
  Priority,
  union,
  withPriority,
} from 'prosekit/core';
import { chainCommands, splitBlock } from 'prosekit/pm/commands';
import {
  DOMParser as SchemaParser,
  Fragment,
  type Node,
  type Schema,
  Slice,
} from 'prosekit/pm/model';
import { type Command, type EditorState, Plugin, TextSelection } from 'prosekit/pm/state';
import type { DocumentData, DocumentMode } from '#protocol/browser.ts';
import { defineDocs } from './docsEditor.ts';
import { insertNodes } from './docsPaste.ts';
import { rememberSources, toDocs, toMarkdown } from './docsText.ts';
import {
  defineCells,
  defineShared,
  goOnInTable,
  goToCell,
  isOwn,
  run,
  toLines,
} from './editing.ts';
import { defineFormatting, isInCode } from './formatting.ts';
import { renewIds } from './grid.ts';
import { createId } from './settings.ts';
import { continueLine, hasMark, indentLine, type Mark, setMark } from './source.ts';
import { addCodeLine, clearHeader, leaveFormatting, typeCodeEnd, typeInHeader } from './typing.ts';

const defineContent = () =>
  union(
    defineCells('line'),
    defineNodeSpec({
      name: 'line',
      content: 'text*',
      marks: '',
      whitespace: 'pre',
      parseDOM: [{ tag: 'p', preserveWhitespace: 'full' }],
      toDOM: () => ['p', 0],
    }),
  );

const continueList: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type.name !== 'line' || isInCode(state)) return false;
  const next = continueLine($from.parent.textContent, $from.parentOffset);
  if (next === undefined) return false;
  const { tr } = state;
  if (next) tr.split($from.pos).insertText(next);
  else tr.delete($from.start(), $from.pos);
  dispatch?.(tr.scrollIntoView());
  return true;
};

const indent =
  (isBack: boolean): Command =>
  (state, dispatch) => {
    const { $from } = state.selection;
    if ($from.depth !== 1) return false;
    const edit = indentLine($from.parent.textContent, isBack);
    if (!edit) return false;
    const start = $from.start();
    dispatch?.(state.tr.insertText(edit.text, start + edit.from, start + edit.to));
    return true;
  };

const addLine = chainCommands(run(addCodeLine), continueList);

const isEmpty = ({ doc }: EditorState) =>
  doc.childCount === 1 && doc.firstChild!.type.name === 'line' && !doc.firstChild!.content.size;

export const defineMarkdown = () =>
  union(
    defineContent(),
    defineFormatting(),
    defineShared({
      isEmpty,
      copyText: content => content.textBetween(0, content.size, '\n'),
      parseText: toLines,
    }),
    withPriority(
      defineKeymap({
        Enter: chainCommands(goOnInTable, addLine),
        'Shift-Enter': chainCommands(addLine, splitBlock),
        Escape: run(leaveFormatting),
        Tab: chainCommands(indent(false), goToCell(false)),
        'Shift-Tab': chainCommands(indent(true), goToCell(true)),
        Backspace: run(clearHeader),
        'Mod-b': run(state => wrap(state, 'bold')),
        'Mod-i': run(state => wrap(state, 'italic')),
        'Mod-u': run(state => wrap(state, 'underline')),
        'Mod-e': run(state => wrap(state, 'code')),
        'Mod-k': run(addLink),
      }),
      Priority.highest,
    ),
    definePlugin(
      new Plugin({
        props: {
          handleTextInput(view, _from, _to, text) {
            const tr = typeCodeEnd(view.state, text) ?? typeInHeader(view.state, text);
            if (tr) view.dispatch(tr);
            return !!tr;
          },
          // From elsewhere only the text, since formatting is something you see here
          handlePaste(view, event) {
            const { clipboardData } = event;
            const text = clipboardData?.getData('text/plain');
            if (!text || isOwn(clipboardData!.getData('text/html'))) return false;
            view.pasteText(text);
            return true;
          },
        },
      }),
    ),
  );

/// Both modes

export const isDocs = ({ schema }: EditorState) => !!schema.nodes.codeBlock;

const schemas: Partial<Record<DocumentMode, Schema>> = {};
const schemaOf = (mode: DocumentMode) =>
  (schemas[mode] ??= createEditor({
    extension: mode === 'docs' ? defineDocs() : defineMarkdown(),
  }).schema);

// What was copied from a document in the other mode
function pasteOther(state: EditorState, html: string) {
  const isFromDocs = html.includes('data-look');
  if (state.selection.$from.parent.type.spec.code || isFromDocs === isDocs(state)) return;
  if (!isFromDocs && !/<p[ >]/.test(html)) return;
  const other = schemaOf(isFromDocs ? 'docs' : 'markdown');
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  const { content } = SchemaParser.fromSchema(other).parseSlice(body, {
    preserveWhitespace: 'full',
  });
  try {
    const doc = other.topNodeType.createChecked(null, content);
    const { content: nodes = [] } = isFromDocs ? toMarkdown(doc) : toDocs(doc.toJSON()).content;
    const fragment = Fragment.fromJSON(state.schema, nodes);
    const { content: copied } = renewIds(new Slice(fragment, 0, 0), createId);
    if (isDocs(state)) return insertNodes(state, copied.content);
    const isText = (node: Node | null) => Number(!!node?.isTextblock);
    const slice = new Slice(copied, isText(copied.firstChild), isText(copied.lastChild));
    return state.tr.replaceSelection(slice).scrollIntoView();
  } catch {
    // Only some cells of a table, which are pasted as text
    return undefined;
  }
}

const defineConversion = () =>
  withPriority(
    definePlugin(
      new Plugin({
        props: {
          handlePaste(view, event) {
            const html = event.clipboardData?.getData('text/html') ?? '';
            const tr = isOwn(html) ? pasteOther(view.state, html) : undefined;
            if (tr) view.dispatch(tr);
            return !!tr;
          },
        },
      }),
    ),
    Priority.high,
  );

const createMarkdownEditor = (content: NodeJSON, more: Extension[]) =>
  createEditor({
    extension: union(defineMarkdown(), defineConversion(), ...more),
    defaultContent: content,
  });

export type DocumentEditor = ReturnType<typeof createMarkdownEditor>;

// From what is saved, which is the same in both modes. Throws when it cannot show it. `prepare`
// can give the editor a state of its own, with the same document
export function createDocumentEditor(
  saved: DocumentData['content'],
  mode: DocumentMode = 'markdown',
  more?: Extension,
  prepare: (state: EditorState) => EditorState = state => state,
): DocumentEditor {
  const content = saved as unknown as NodeJSON;
  const extra = more ? [more] : [];
  if (mode === 'markdown') {
    const editor = createMarkdownEditor(content, extra);
    editor.state.doc.check();
    editor.updateState(prepare(editor.state));
    return editor;
  }
  const { content: docs, sources } = toDocs(content);
  const editor = createEditor({
    extension: union(defineDocs(), defineConversion(), ...extra),
    defaultContent: docs,
  });
  editor.state.doc.check();
  editor.updateState(prepare(editor.state));
  rememberSources(editor.state.doc, sources);
  // Only their commands for text differ, and those are not used through the editor
  return editor as unknown as DocumentEditor;
}

// What is saved
export const contentOf = (state: EditorState) =>
  (isDocs(state) ? toMarkdown(state.doc) : state.doc.toJSON()) as DocumentData['content'];

// Shows what was saved somewhere else. Only the part that differs is replaced, so that widgets
// around it keep running
export function showContent({ view }: DocumentEditor, saved: DocumentData['content']) {
  const { schema, doc: old, tr } = view.state;
  const content = saved as unknown as NodeJSON;
  const doc = schema.nodeFromJSON(isDocs(view.state) ? toDocs(content).content : content);
  doc.check();
  const most = Math.min(old.childCount, doc.childCount);
  let first = 0;
  while (first < most && old.child(first).eq(doc.child(first))) first++;
  if (first === old.childCount && first === doc.childCount) return;
  let last = 0;
  while (
    last < most - first &&
    old.child(old.childCount - 1 - last).eq(doc.child(doc.childCount - 1 - last))
  ) {
    last++;
  }
  const sizeOf = (nodes: readonly Node[]) => nodes.reduce((sum, { nodeSize }) => sum + nodeSize, 0);
  const from = sizeOf(old.children.slice(0, first));
  const to = old.content.size - sizeOf(old.children.slice(old.childCount - last));
  view.dispatch(tr.replaceWith(from, to, doc.children.slice(first, doc.childCount - last)));
}

// For where a document is only shown: its checkboxes are part of it, and cannot be used
export const defineFixedBoxes = () =>
  definePlugin(
    new Plugin({
      view(view) {
        const update = () => {
          for (const box of view.dom.querySelectorAll<HTMLInputElement>('.box-of-task')) {
            box.disabled = true;
          }
        };
        update();
        return { update };
      },
    }),
  );

/// Markdown as text

// Puts the characters of bold and the like around what is chosen, or takes them away
export function wrap(state: EditorState, mark: Mark) {
  const { doc, selection, tr } = state;
  const parts: { text: string; start: number; from: number; to: number }[] = [];
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      if (node.type.name !== 'line') return true;
      const start = pos + 1;
      const from = Math.max(0, $from.pos - start);
      const to = Math.min(node.content.size, $to.pos - start);
      if (from < to || selection.empty) parts.push({ text: node.textContent, start, from, to });
      return false;
    });
  }
  // Off only when all of it has the mark
  const isOn = parts.some(({ text, from, to }) => hasMark(text, from, to, mark) === false);
  const edits = parts.flatMap(({ text, start, from, to }) =>
    setMark(text, from, to, mark, isOn).map(edit => ({
      ...edit,
      from: start + edit.from,
      to: start + edit.to,
    })),
  );
  if (!edits.length) return;
  // From the end, so that the places of the others stay right
  for (const { from, to, text } of edits.toReversed()) tr.insertText(text, from, to);
  if (selection instanceof TextSelection) {
    // The same text stays chosen, without the new characters
    const from = tr.mapping.map(selection.from, selection.empty ? -1 : 1);
    const to = tr.mapping.map(selection.to, -1);
    const inside = selection.empty && tr.doc.content.size > doc.content.size;
    const cursor = from + (edits[0]?.text.length ?? 0);
    tr.setSelection(
      inside ? TextSelection.create(tr.doc, cursor) : TextSelection.create(tr.doc, from, to),
    );
  }
  return tr;
}

// [text](address), with the cursor where something still has to be typed
export function addLink(state: EditorState) {
  const { from, to, $from, $to } = state.selection;
  if (!$from.sameParent($to) || $from.parent.type.name !== 'line') return;
  const text = state.doc.textBetween(from, to);
  const isAddress = /^https?:\/\/\S+$/.test(text);
  const tr = state.tr.insertText(isAddress ? `[](${text})` : `[${text}]()`, from, to);
  const cursor = isAddress || !text ? from + 1 : from + text.length + 3;
  return tr.setSelection(TextSelection.create(tr.doc, cursor)).scrollIntoView();
}
