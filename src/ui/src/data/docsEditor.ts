// Docs mode: text that is formatted while it is typed. What it is saved as is in docsText.ts
import {
  defineKeymap,
  defineMarkSpec,
  defineNodeSpec,
  definePlugin,
  Priority,
  union,
  withPriority,
} from 'prosekit/core';
import { chainCommands } from 'prosekit/pm/commands';
import { closeHistory } from 'prosekit/pm/history';
import type { Attrs, Node } from 'prosekit/pm/model';
import { type EditorState, Plugin } from 'prosekit/pm/state';
import { Decoration, DecorationSet, type EditorView } from 'prosekit/pm/view';
import { drawBox } from './boxes.ts';
import {
  addLine,
  deleteAtStart,
  deleteAtEnd,
  indent,
  leaveFormatting,
  lineAbove,
  linkBefore,
  setStyle,
  startList,
  toggleList,
  toggleMark,
  typeInHeader,
} from './docsKeys.ts';
import { parseText, pasteHTML } from './docsPaste.ts';
import { fitLooks, isDeep, type Look, PLAIN } from './docsText.ts';
import { defineCells, defineShared, goOnInTable, goToCell, isOwn, run } from './editing.ts';
import { openLink } from './links.ts';

const isOneOf = (...values: unknown[]) => ({
  validate(value: unknown) {
    if (!values.includes(value)) throw new RangeError(`Not possible here: ${String(value)}`);
  },
});
const isCount = {
  validate(value: unknown) {
    if (!Number.isInteger(value) || Number(value) < 0) throw new RangeError('Not a number');
  },
};

const PLACE = { quotes: isCount, level: isCount };
const LOOK: Record<keyof Look, object> = {
  ...PLACE,
  kind: isOneOf('text', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'),
  list: isOneOf(null, 'bullet', 'number', 'task'),
  start: {
    validate(value: unknown) {
      if (value !== null) isCount.validate(value);
    },
  },
  number: isCount,
  checked: isOneOf(true, false),
};

const withDefaults = (attrs: object) =>
  Object.fromEntries(
    Object.entries(attrs).map(([name, attr]) => [
      name,
      { default: PLAIN[name as keyof Look], ...(attr as object) },
    ]),
  );

// What is copied is read again from this. It could have been changed on the way
function readLook(element: HTMLElement): Attrs | false {
  try {
    const look: unknown = JSON.parse(element.dataset.look!);
    return typeof look === 'object' && (look ?? false);
  } catch {
    return false;
  }
}

function draw(attrs: Attrs, ...names: (string | false)[]) {
  const { quotes, level } = attrs as Look;
  const depth = quotes + level;
  return {
    class: [...names, depth > 0 && 'indented', quotes > 0 && 'quote'].filter(Boolean).join(' '),
    'data-look': JSON.stringify(attrs),
    ...(depth && { style: `--level: ${depth}` }),
  };
}

function drawLine({ attrs }: Node) {
  const { kind, list, number } = attrs as Look;
  const isHeading = kind !== 'text';
  return [
    isHeading ? kind : 'p',
    {
      ...draw(attrs, 'line', isHeading && kind),
      ...(list && { 'data-list': list }),
      ...(list === 'number' && { 'data-number': `${number}. ` }),
    },
    0,
  ] as const;
}

const MARKS = [
  { name: 'underline', tag: 'u', tags: ['u'] },
  { name: 'strike', tag: 's', tags: ['s', 'del', 'strike'] },
  { name: 'italic', tag: 'em', tags: ['em', 'i'] },
  { name: 'bold', tag: 'strong', tags: ['strong', 'b'] },
] as const;

const defineContent = () =>
  union(
    defineCells('line | codeBlock | divider'),
    defineNodeSpec({
      name: 'line',
      content: 'text*',
      whitespace: 'pre',
      attrs: withDefaults(LOOK),
      parseDOM: [
        { tag: '.line[data-look]', getAttrs: readLook, preserveWhitespace: 'full' },
        { tag: 'p', preserveWhitespace: 'full' },
      ],
      toDOM: drawLine,
    }),
    defineNodeSpec({
      name: 'codeBlock',
      content: 'text*',
      marks: '',
      code: true,
      attrs: { ...withDefaults(PLACE), info: { default: '', validate: 'string' } },
      parseDOM: [{ tag: 'pre[data-look]', getAttrs: readLook, preserveWhitespace: 'full' }],
      toDOM: ({ attrs }) => [
        'pre',
        { ...draw(attrs, 'code-block'), spellcheck: 'false' },
        ['code', 0],
      ],
    }),
    defineNodeSpec({
      name: 'divider',
      attrs: withDefaults(PLACE),
      parseDOM: [{ tag: 'hr[data-look]', getAttrs: readLook }],
      toDOM: ({ attrs }) => ['hr', draw(attrs, 'rule')],
    }),
    // The last is around the others, as in MARK_NAMES from its end
    defineMarkSpec({
      name: 'verbatim',
      inclusive: false,
      parseDOM: [{ tag: 'span.verbatim' }],
      toDOM: () => ['span', { class: 'verbatim' }, 0],
    }),
    defineMarkSpec({
      name: 'code',
      parseDOM: [{ tag: 'code' }],
      toDOM: () => ['code', { class: 'inline-code', spellcheck: 'false' }, 0],
    }),
    ...MARKS.map(({ name, tag, tags }) =>
      defineMarkSpec({
        name,
        parseDOM: tags.map(tag => ({ tag })),
        toDOM: () => [tag, { class: name }, 0],
      }),
    ),
    defineMarkSpec({
      name: 'link',
      inclusive: false,
      attrs: { href: { validate: 'string' }, title: { default: null, validate: 'string|null' } },
      parseDOM: [
        {
          tag: 'a[href]',
          getAttrs: element => ({
            href: element.getAttribute('href'),
            title: element.getAttribute('title'),
          }),
        },
      ],
      toDOM: ({ attrs: { href, title } }) => ['a', { href, ...(title && { title }) }, 0],
    }),
  );

const isText = ({ isTextblock, type }: Node) => isTextblock || type.name === 'divider';

// Keeps lists as they can be: how deep they go, and their numbers
export function fitAll({ doc, tr }: EditorState) {
  const breaks: number[] = [];
  function visit(parent: Node, start: number) {
    let run: { node: Node; pos: number }[] = [];
    const finish = () => {
      const looks = fitLooks(
        run.map(({ node }) => ({
          type: node.type.name,
          look: { ...PLAIN, ...node.attrs },
          hasText: node.children.some(
            ({ text, marks }) => !!text?.trim() || marks.some(({ type }) => type.name === 'code'),
          ),
        })),
      );
      for (const [index, { node, pos }] of run.entries()) {
        for (const name of ['kind', 'level', 'number'] as const) {
          if (!(name in node.attrs) || node.attrs[name] === looks[index]![name]) continue;
          tr.setNodeAttribute(pos, name, looks[index]![name]);
        }
      }
      run = [];
    };
    parent.forEach((node, offset) => {
      const pos = start + offset;
      if (isText(node)) run.push({ node, pos });
      else {
        finish();
        visit(node, pos + 1);
      }
      if (node.type.name !== 'line') return;
      // Code that was joined with a line brings these
      for (const { index } of node.textContent.matchAll(/\n/g)) breaks.push(pos + 1 + index);
    });
    finish();
  }
  visit(doc, 0);
  for (const at of breaks.toReversed()) tr.delete(at, at + 1).split(at);
  return tr.docChanged ? tr : undefined;
}

function toggleBox(view: EditorView, getPos: () => number | undefined) {
  const at = getPos();
  if (at === undefined) return;
  const line = view.state.doc.resolve(at);
  const { checked } = line.parent.attrs as Look;
  view.dispatch(view.state.tr.setNodeAttribute(line.before(), 'checked', !checked));
}

function drawBoxes(doc: Node) {
  const boxes: Decoration[] = [];
  doc.descendants((node, pos) => {
    const { list, checked } = node.attrs as Partial<Look>;
    if (list === 'task') {
      boxes.push(
        Decoration.widget(pos + 1, drawBox(checked!, toggleBox), {
          key: `box-${checked}`,
          side: -1,
          stopEvent: () => true,
          ignoreSelection: true,
        }),
      );
    }
    return !node.isTextblock;
  });
  return DecorationSet.create(doc, boxes);
}

const createBoxes = () => {
  const plugin: Plugin<DecorationSet> = new Plugin({
    state: {
      init: (_config, { doc }) => drawBoxes(doc),
      apply: (tr, boxes) => (tr.docChanged ? drawBoxes(tr.doc) : boxes),
    },
    props: { decorations: state => plugin.getState(state) },
  });
  return plugin;
};

function typeText(view: EditorView, text: string) {
  const { state } = view;
  const tr = typeInHeader(state, text);
  if (tr) {
    view.dispatch(tr);
    return true;
  }
  if (text !== ' ') return false;
  const typed = state.tr.insertText(' ');
  linkBefore(typed, state.selection.from);
  if (typed.steps.length > 1) {
    view.dispatch(typed.scrollIntoView());
    return true;
  }
  const list = startList(state);
  if (!list) return false;
  // As a change of its own, so that undo gives back what was typed
  view.dispatch(typed);
  const next = startList(view.state, 1);
  if (next) view.dispatch(closeHistory(next));
  return true;
}

function copyText(content: Node['content']) {
  const lines: string[] = [];
  content.descendants(node => {
    if (!node.isTextblock) return true;
    const { list, level = 0, number, checked } = node.attrs as Partial<Look>;
    const marker = {
      none: '',
      bullet: '- ',
      number: `${number}. `,
      task: checked ? '[x] ' : '[ ] ',
    }[list ?? 'none'];
    lines.push('    '.repeat(Math.max(0, level - 1)) + marker + node.textContent);
    return false;
  });
  return lines.join('\n');
}

const mark = (name: string) => run(state => toggleMark(state, name));

export const defineDocs = () =>
  union(
    defineContent(),
    defineShared({
      isEmpty: ({ doc }) => {
        const { type, content, attrs } = doc.firstChild!;
        return (
          doc.childCount === 1 && type.name === 'line' && !content.size && !isDeep(attrs as Look)
        );
      },
      copyText,
      parseText,
    }),
    withPriority(
      defineKeymap({
        Enter: chainCommands(goOnInTable, run(addLine)),
        'Shift-Enter': run(state => addLine(state, true)),
        Escape: run(leaveFormatting),
        Tab: chainCommands(
          run(state => indent(state, false)),
          goToCell(false),
        ),
        'Shift-Tab': chainCommands(
          run(state => indent(state, true)),
          goToCell(true),
        ),
        Backspace: run(deleteAtStart),
        Delete: run(deleteAtEnd),
        ArrowUp: run(lineAbove),
        'Mod-b': mark('bold'),
        'Mod-i': mark('italic'),
        'Mod-u': mark('underline'),
        'Mod-e': mark('code'),
        'Mod-Shift-x': mark('strike'),
        'Mod-Alt-0': run(state => setStyle(state, 'text')),
        'Mod-Alt-1': run(state => setStyle(state, 'h1')),
        'Mod-Alt-2': run(state => setStyle(state, 'h2')),
        'Mod-Alt-3': run(state => setStyle(state, 'h3')),
        'Mod-Shift-7': run(state => toggleList(state, 'number')),
        'Mod-Shift-8': run(state => toggleList(state, 'bullet')),
        'Mod-Shift-9': run(state => toggleList(state, 'task')),
      }),
      Priority.highest,
    ),
    definePlugin(createBoxes()),
    definePlugin(
      new Plugin({
        appendTransaction: (transactions, _before, state) =>
          transactions.some(({ docChanged }) => docChanged) ? fitAll(state) : undefined,
        props: {
          handleDOMEvents: { click: openLink, auxclick: openLink },
          handleTextInput: (view, from, to, text) => from === to && typeText(view, text),
          handlePaste(view, event) {
            const html = event.clipboardData?.getData('text/html');
            if (!html || isOwn(html)) return false;
            const { $from } = view.state.selection;
            const tr = $from.parent.type.spec.code ? undefined : pasteHTML(view.state, html);
            if (tr) {
              view.dispatch(tr);
              return true;
            }
            const text = event.clipboardData!.getData('text/plain');
            return !!text && view.pasteText(text);
          },
        },
      }),
    ),
  );
