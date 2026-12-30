// What typing / offers
import type { ChainedCommands, Editor, Range } from '@tiptap/core';

export interface SlashItem {
  label: string;
  // Lucide name
  icon: string;
  run: (editor: Editor, range: Range) => void;
}

// Takes the / and what was typed after it away first
const block =
  (change: (chain: ChainedCommands) => ChainedCommands) => (editor: Editor, range: Range) =>
    void change(editor.chain().focus().deleteRange(range)).run();

export const SLASH_ITEMS: SlashItem[] = [
  { label: 'Heading', icon: 'heading-1', run: block(c => c.setHeading({ level: 2 })) },
  { label: 'Small heading', icon: 'heading-2', run: block(c => c.setHeading({ level: 3 })) },
  { label: 'Text', icon: 'type', run: block(c => c.setParagraph()) },
  { label: 'List', icon: 'list', run: block(c => c.toggleBulletList()) },
  { label: 'Numbered list', icon: 'list-ordered', run: block(c => c.toggleOrderedList()) },
  { label: 'Checklist', icon: 'list-checks', run: block(c => c.toggleTaskList()) },
  { label: 'Quote', icon: 'quote', run: block(c => c.toggleBlockquote()) },
  { label: 'Divider', icon: 'minus', run: block(c => c.setHorizontalRule()) },
  { label: 'Code', icon: 'code', run: block(c => c.toggleCodeBlock()) },
  {
    label: 'Table',
    icon: 'table',
    run: block(c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true })),
  },
];

export const filterItems = (query: string) =>
  SLASH_ITEMS.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase()));
