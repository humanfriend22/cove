import { Extension, type Extensions } from '@tiptap/core';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import StarterKit from '@tiptap/starter-kit';
import Suggestion, { type SuggestionOptions } from '@tiptap/suggestion';
import { UNDO_DEPTH } from './history.ts';
import { filterItems, type SlashItem } from './slash.ts';

export type SlashRenderer = NonNullable<SuggestionOptions<SlashItem, SlashItem>['render']>;

const slash = (render: SlashRenderer) =>
  Extension.create({
    name: 'slash',
    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem, SlashItem>({
          editor: this.editor,
          char: '/',
          startOfLine: true,
          items: ({ query }) => filterItems(query),
          command: ({ editor, range, props }) => props.run(editor, range),
          render,
        }),
      ];
    },
  });

export const extensions = (renderSlash: SlashRenderer): Extensions => [
  StarterKit.configure({
    heading: { levels: [1, 2, 3] },
    link: { openOnClick: false },
    undoRedo: { depth: UNDO_DEPTH },
  }),
  TaskList,
  // Says yes so a box stays ticked while reading. The editor saves it itself
  TaskItem.configure({ nested: true, onReadOnlyChecked: () => true }),
  TableKit,
  Placeholder.configure({ placeholder: 'Type / for blocks' }),
  slash(renderSlash),
];
