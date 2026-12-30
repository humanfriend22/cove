<script lang="ts">
  import { defineReadonly } from 'prosekit/extensions/readonly';
  import { ProseKit } from 'prosekit/svelte';
  import type { Snippet } from 'svelte';
  import { type DocumentEditor, isDocs } from '../../data/editor.ts';
  import { showMarkdown } from '../../data/formatting.ts';
  import { cellSize, type GridSpace, shareGridSpace } from '../../data/gridSpace.svelte.ts';
  import TableHandle from './TableHandle.svelte';
  import TextMenu from './TextMenu.svelte';
  import './editor.css';

  interface Props {
    editor: DocumentEditor;
    editing: boolean;
    space: GridSpace;
    // What needs the editor too, such as its toolbar
    children?: Snippet;
  }
  const { editor, editing, space, children }: Props = $props();

  // svelte-ignore state_referenced_locally
  shareGridSpace(space);
  let width = $state<DOMRectReadOnly>();
  $effect(() => {
    // Rounding can make it a little less than it is
    if (space.isScaled) space.available = Infinity;
    else if (width) space.available = Math.floor(width.width / cellSize() + 0.01);
  });

  let target = $state<{ x: number; y: number; pos: number }>();

  $effect(() => {
    if (!isDocs(editor.state)) showMarkdown(editor.view, editing);
    if (editing) return;
    return editor.use(defineReadonly());
  });

  function openMenu(event: MouseEvent) {
    // Shift gives the browser's own, with its spelling. A long press chooses text on a phone
    const isTouch = (event as PointerEvent).pointerType === 'touch';
    if (!editing || event.shiftKey || isTouch) return;
    // A widget may have its own
    if ((event.target as Element).closest('.grid-block')) return;
    const { clientX: x, clientY: y } = event;
    const pos = editor.view.posAtCoords({ left: x, top: y })?.pos;
    if (pos === undefined) return;
    event.preventDefault();
    target = { x, y, pos };
  }
</script>

<ProseKit {editor}>
  <div class={['editor-space', { reading: !editing }]}>
    <!-- The editor gives it its role -->
    <!-- svelte-ignore a11y_no_static_element_interactions -->
    <div
      class="editor"
      aria-label="Text of the document"
      oncontextmenu={openMenu}
      bind:contentRect={width}
      {@attach editor.mount}
    ></div>
    {#if editing}
      <TableHandle {editor} onmenu={place => (target = place)} />
      <TextMenu {editor} bind:target />
    {/if}
  </div>
  {@render children?.()}
</ProseKit>

{#if space.drag?.mark}
  {const { left, top, width, height } = $derived(space.drag.mark)}
  <div
    class="drop-mark"
    style:left="{left}px"
    style:top="{top}px"
    style:width="{width}px"
    style:height="{height}px"
  ></div>
{/if}

<style>
  .editor-space {
    position: relative;
    margin-top: 1.5rem;
  }

  .editor {
    /* Around widgets at its end too */
    display: flow-root;
    isolation: isolate;
  }

  .drop-mark {
    position: fixed;
    z-index: 1;
    pointer-events: none;
  }
</style>
