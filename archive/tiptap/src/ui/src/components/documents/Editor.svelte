<script lang="ts">
  import { Editor } from '@tiptap/core';
  import { onMount, untrack } from 'svelte';
  import SlashMenu from './SlashMenu.svelte';
  import Toolbar from './Toolbar.svelte';
  import { extensions, type SlashRenderer } from '../../data/editor.ts';
  import { load, record, restore, store } from '../../data/history.ts';
  import type { SlashItem } from '../../data/slash.ts';

  interface Props {
    id: string;
    content: Record<string, unknown>;
    editing: boolean;
    onchange: (content: Record<string, unknown>) => void;
  }
  const { id, content, editing, onchange }: Props = $props();

  let element = $state<HTMLElement>();
  let editor = $state.raw<Editor>();
  let revision = $state(0);
  // It holds something this version cannot show, so saving would lose it
  let isBroken = $state(false);

  let slash = $state.raw<{ items: SlashItem[]; rect: DOMRect; pick: (item: SlashItem) => void }>();
  let active = $state(0);

  type Shown = Parameters<NonNullable<ReturnType<SlashRenderer>['onUpdate']>>[0];

  const renderSlash: SlashRenderer = () => {
    const show = ({ items, clientRect, command }: Shown) => {
      const rect = clientRect?.();
      slash = rect ? { items, rect, pick: command } : undefined;
      active = 0;
    };
    return {
      onStart: show,
      onUpdate: show,
      onExit: () => (slash = undefined),
      onKeyDown({ event }) {
        if (!slash) return false;
        const { items, pick } = slash;
        if (event.key === 'Escape') slash = undefined;
        else if (!items.length) return false;
        else if (event.key === 'ArrowDown') active = (active + 1) % items.length;
        else if (event.key === 'ArrowUp') active = (active + items.length - 1) % items.length;
        else if (event.key === 'Enter') pick(items[active]!);
        else return false;
        return true;
      },
    };
  };

  // A box ticked while reading is not a change the editor makes itself
  function tick(event: Event) {
    const box = event.target as HTMLInputElement;
    const item = box.closest('li');
    if (!editor || editor.isEditable || box.type !== 'checkbox' || !item) return;
    const position = editor.view.posAtDOM(item, 0) - 1;
    const node = editor.state.doc.nodeAt(position);
    if (node?.type.name !== 'taskItem') return;
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(position, undefined, { ...node.attrs, checked: box.checked }),
    );
  }

  onMount(() => {
    let broken = false;
    const made = new Editor({
      element: element!,
      extensions: extensions(renderSlash),
      content: untrack(() => content),
      editable: untrack(() => editing),
      enableContentCheck: true,
      onContentError: () => (broken = true),
    });
    isBroken = broken;
    if (broken) made.setEditable(false, false);
    else {
      const restored = restore(load(id), made.getJSON(), made.schema);
      made.view.updateState(restored.state.reconfigure({ plugins: made.state.plugins }));
      let history = restored.history;
      made.on('transaction', ({ transaction, appendedTransactions }) => {
        revision++;
        const all = [transaction, ...appendedTransactions];
        if (!all.some(({ docChanged }) => docChanged)) return;
        history = record(history, all, made.schema);
        store(id, history);
        onchange(made.getJSON());
      });
      element!.addEventListener('change', tick);
    }
    editor = made;
    return () => made.destroy();
  });

  $effect(() => {
    if (!editor || isBroken) return;
    editor.setEditable(editing, false);
    // Untracked, or this would run again for its own change
    untrack(() => revision++);
  });
</script>

{#if isBroken}
  <p class="box error">This document has something this version of Cove cannot show.</p>
{/if}
<div class="editor" bind:this={element}></div>

{#if editor && editing && !isBroken}
  <Toolbar {editor} {revision} />
{/if}
{#if slash}
  <SlashMenu items={slash.items} rect={slash.rect} {active} onpick={slash.pick} />
{/if}
