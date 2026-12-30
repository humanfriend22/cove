<script lang="ts">
  import type { ChainedCommands, Editor } from '@tiptap/core';
  import { Toolbar } from 'bits-ui';
  import Icon from '../Icon.svelte';

  interface Props {
    editor: Editor;
    // Changes with every change in the editor, which is not reactive itself
    revision: number;
  }
  const { editor, revision }: Props = $props();

  interface Tool {
    label: string;
    icon: string;
    run: (chain: ChainedCommands) => ChainedCommands;
    // What it is called when the text at the cursor already is this
    active?: [string, Record<string, unknown>?];
  }

  const groups: Tool[][] = [
    [
      { label: 'Bold', icon: 'bold', run: c => c.toggleBold(), active: ['bold'] },
      { label: 'Italic', icon: 'italic', run: c => c.toggleItalic(), active: ['italic'] },
      {
        label: 'Underline',
        icon: 'underline',
        run: c => c.toggleUnderline(),
        active: ['underline'],
      },
      { label: 'Strike', icon: 'strikethrough', run: c => c.toggleStrike(), active: ['strike'] },
      { label: 'Inline code', icon: 'code', run: c => c.toggleCode(), active: ['code'] },
    ],
    [
      {
        label: 'Heading',
        icon: 'heading-1',
        run: c => c.toggleHeading({ level: 2 }),
        active: ['heading', { level: 2 }],
      },
      {
        label: 'Small heading',
        icon: 'heading-2',
        run: c => c.toggleHeading({ level: 3 }),
        active: ['heading', { level: 3 }],
      },
      { label: 'List', icon: 'list', run: c => c.toggleBulletList(), active: ['bulletList'] },
      {
        label: 'Numbered list',
        icon: 'list-ordered',
        run: c => c.toggleOrderedList(),
        active: ['orderedList'],
      },
      {
        label: 'Checklist',
        icon: 'list-checks',
        run: c => c.toggleTaskList(),
        active: ['taskList'],
      },
      { label: 'Quote', icon: 'quote', run: c => c.toggleBlockquote(), active: ['blockquote'] },
      {
        label: 'Code block',
        icon: 'square-code',
        run: c => c.toggleCodeBlock(),
        active: ['codeBlock'],
      },
      {
        label: 'Table',
        icon: 'table',
        run: c => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
      },
    ],
    [
      { label: 'Undo', icon: 'undo-2', run: c => c.undo() },
      { label: 'Redo', icon: 'redo-2', run: c => c.redo() },
    ],
  ];

  const tableTools: Tool[] = [
    { label: 'Add row below', icon: 'between-horizontal-start', run: c => c.addRowAfter() },
    { label: 'Add column right', icon: 'between-vertical-start', run: c => c.addColumnAfter() },
    { label: 'Delete row', icon: 'fold-vertical', run: c => c.deleteRow() },
    { label: 'Delete column', icon: 'fold-horizontal', run: c => c.deleteColumn() },
    { label: 'Delete table', icon: 'trash', run: c => c.deleteTable() },
  ];

  const view = $derived.by(() => {
    void revision;
    return {
      shown: editor.isActive('table') ? [...groups, tableTools] : groups,
      active: new Set(
        groups
          .flat()
          .filter(({ active }) => active && editor.isActive(...active))
          .map(({ label }) => label),
      ),
      isLink: editor.isActive('link'),
    };
  });

  // Undefined while no address is being typed
  let link = $state<string>();

  const openLink = () => (link = (editor.getAttributes('link').href as string | undefined) ?? '');

  function saveLink(event: SubmitEvent) {
    event.preventDefault();
    const href = link?.trim();
    link = undefined;
    const chain = editor.chain().focus().extendMarkRange('link');
    if (href) chain.setLink({ href }).run();
    else chain.unsetLink().run();
  }
</script>

<div class="toolbar-place">
  {#if link !== undefined}
    <form class="link-form popup" onsubmit={saveLink}>
      <input
        bind:value={link}
        aria-label="Link address"
        placeholder="https://"
        onkeydown={event => event.key === 'Escape' && (link = undefined)}
        {@attach node => node.focus()}
      />
      <button>Save</button>
    </form>
  {/if}
  <!-- Pressing a button must not take the cursor out of the text -->
  <Toolbar.Root
    class="editor-toolbar popup"
    orientation="vertical"
    aria-label="Formatting"
    onmousedown={event => event.preventDefault()}
  >
    {#each view.shown as group, index (index)}
      {#each group as { label, icon, run, active } (label)}
        <Toolbar.Button
          aria-label={label}
          title={label}
          aria-pressed={active ? view.active.has(label) : undefined}
          onclick={() => run(editor.chain().focus()).run()}
        >
          <Icon name={icon} size={16} />
        </Toolbar.Button>
      {/each}
      {#if index === 0}
        <Toolbar.Button
          aria-label="Link"
          title="Link"
          aria-pressed={view.isLink}
          onclick={openLink}
        >
          <Icon name="link" size={16} />
        </Toolbar.Button>
      {/if}
    {/each}
  </Toolbar.Root>
</div>

<style>
  .toolbar-place {
    position: fixed;
    z-index: 1;
    top: 50%;
    right: 0.75rem;
    translate: 0 -50%;
    display: flex;
    align-items: center;
    gap: 0.5rem;
  }

  .link-form {
    display: flex;
    gap: 0.25rem;
  }

  .toolbar-place :global(.editor-toolbar) {
    display: flex;
    flex-direction: column;
    max-height: calc(100dvh - 2rem);
    overflow-y: auto;
  }

  .toolbar-place :global(.editor-toolbar button) {
    flex: none;
    display: grid;
    place-items: center;
    width: 2rem;
    height: 2rem;
    padding: 0;
  }

  @media (max-width: 48rem) {
    .toolbar-place {
      top: auto;
      right: 0.5rem;
      bottom: 0.5rem;
      left: 0.5rem;
      translate: none;
      flex-direction: column;
      align-items: stretch;
    }

    .toolbar-place :global(.editor-toolbar) {
      flex-direction: row;
      overflow-x: auto;
    }
  }
</style>
