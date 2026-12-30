<script lang="ts">
  import { DropdownMenu } from 'bits-ui';
  import { type Transaction, TextSelection } from 'prosekit/pm/state';
  import { addDivider, deleteTable } from '../../data/blocks.ts';
  import { canPaste, paste } from '../../data/editing.ts';
  import type { DocumentEditor } from '../../data/editor.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import Icon from '../Icon.svelte';

  interface Props {
    editor: DocumentEditor;
    // Where it was asked for: on the screen, and in the document
    target: { x: number; y: number; pos: number } | undefined;
  }
  let { editor, target = $bindable() }: Props = $props();

  // Those of the last time while the menu closes
  let point = $state({ x: 0, y: 0, pos: 0 });
  $effect.pre(() => {
    if (target) point = target;
  });

  const now = $derived(target && editor.state);
  const hasSelection = $derived(!!now && !now.selection.empty);
  // The number of the table it is in
  const table = $derived.by(() => {
    const place = now?.doc.resolve(point.pos);
    return place && place.depth > 1 ? place.index(0) : undefined;
  });

  // Done when the menu has closed, since copying needs the focus to be in the text
  let chosen: (() => unknown) | undefined;

  function change(tr: Transaction | undefined) {
    if (tr) editor.view.dispatch(tr);
  }

  async function pasteHere() {
    const { selection, doc, tr } = editor.state;
    if (point.pos < selection.from || point.pos > selection.to) {
      change(tr.setSelection(TextSelection.near(doc.resolve(point.pos))));
    }
    try {
      await paste(editor);
    } catch {
      showError('The browser did not let Cove read the clipboard');
    }
  }
</script>

{#snippet item(label: string, icon: string, work: () => unknown, disabled = false, danger = false)}
  <DropdownMenu.Item {disabled} class={danger ? 'danger' : ''} onSelect={() => (chosen = work)}>
    <Icon name={icon} size={16} />
    {label}
  </DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root
  bind:open={
    () => !!target,
    isOpen => {
      if (!isOpen) target = undefined;
    }
  }
>
  <DropdownMenu.Portal>
    <DropdownMenu.Content
      customAnchor={{ getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0) }}
      side="bottom"
      align="start"
      aria-label="Text"
      oncontextmenu={event => event.preventDefault()}
      onCloseAutoFocus={event => {
        event.preventDefault();
        editor.focus();
        void chosen?.();
        chosen = undefined;
      }}
    >
      {@render item('Cut', 'scissors', () => document.execCommand('cut'), !hasSelection)}
      {@render item('Copy', 'copy', () => document.execCommand('copy'), !hasSelection)}
      {@render item('Paste', 'clipboard-paste', pasteHere, !canPaste())}
      {@render item('Select all', 'square-dashed-text', () => editor.commands.selectAll())}
      <DropdownMenu.Separator />
      {#if table === undefined}
        {@render item('Add a divider', 'separator-horizontal', () =>
          change(addDivider(editor.state, point.pos)),
        )}
      {:else}
        {@render item(
          'Delete table',
          'trash',
          () => change(deleteTable(editor.state, editor.state.doc.resolve(point.pos).index(0))),
          false,
          true,
        )}
      {/if}
    </DropdownMenu.Content>
  </DropdownMenu.Portal>
</DropdownMenu.Root>
