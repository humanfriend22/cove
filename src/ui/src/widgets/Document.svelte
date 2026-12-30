<!-- One document, which can only be read here. The widgets in it work as anywhere -->
<script lang="ts">
  import { union } from 'prosekit/core';
  import { untrack } from 'svelte';
  import type { DocumentData } from '#protocol/browser.ts';
  import Editor from '../components/documents/Editor.svelte';
  import { cove, request } from '../data/cove.svelte.ts';
  import {
    createDocumentEditor,
    defineFixedBoxes,
    type DocumentEditor,
    showContent,
  } from '../data/editor.ts';
  import { useFont } from '../data/fonts.ts';
  import { CELL_REM } from '../data/grid.ts';
  import { cellSize, GridSpace } from '../data/gridSpace.svelte.ts';
  import { useLayout } from '../data/layout.ts';
  import { defineGridView } from '../data/gridView.ts';

  interface Props {
    // The document's id
    document: string;
    scale: boolean;
  }
  const { document: id, scale }: Props = $props();

  // On a phone the text would be too small to read
  const layout = useLayout();
  const isScaled = $derived(scale && layout() !== 'phone');

  let shown = $state.raw<DocumentData>();
  let editor = $state.raw<DocumentEditor>();
  let failure = $state<string>();
  const space = new GridSpace();
  $effect.pre(() => {
    space.isScaled = isScaled;
    if (shown) space.columns = shown.columns;
  });

  function show(read: DocumentData) {
    if (editor && shown?.id === read.id && shown.mode === read.mode) {
      showContent(editor, read.content);
    } else {
      const extra = union(defineGridView(), defineFixedBoxes());
      editor = createDocumentEditor(read.content, read.mode, extra);
    }
    shown = read;
    failure = undefined;
  }

  // Again after every save, and after a reconnect
  const updatedAt = $derived(cove.documents?.find(document => document.id === id)?.updatedAt);
  $effect(() => {
    if (!cove.connected || updatedAt === undefined) return;
    let isOld = false;
    request('document.read', { id })
      .then(read => {
        if (!isOld) untrack(() => show(read));
      })
      .catch((reason: Error) => {
        if (!isOld) failure = reason.message;
      });
    return () => (isOld = true);
  });

  let width = $state(0);
  let outer = $state(0);
  let inner = $state(0);
  const zoom = $derived(
    isScaled && shown && width ? Math.min(1, width / (shown.columns * cellSize())) : 1,
  );
</script>

{#if failure}
  <p class="card-notice">{failure}</p>
{:else}
  <div
    class="document-widget"
    bind:offsetWidth={outer}
    bind:clientWidth={inner}
    style:--scrollbar="{outer - inner}px"
  >
    <div bind:clientWidth={width}>
      {#if editor && shown}
        <div
          class={['page', { scaled: isScaled }]}
          style:--width="{shown.columns * CELL_REM}rem"
          style:--document-font={useFont(shown.font)}
          style:zoom
        >
          {#key editor}
            <Editor {editor} {space} editing={false} />
          {/key}
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .document-widget {
    box-sizing: border-box;
    height: 100%;
    padding: 1rem;
    /* The scrollbar is in this space, so that both sides look the same */
    padding-right: max(0px, 1rem - var(--scrollbar));
    overflow-y: auto;
    /* Or a scrollbar that comes and goes would change the scale, and so come and go again */
    scrollbar-gutter: stable;
  }

  .page {
    max-width: var(--width);
    margin-inline: auto;
  }

  .scaled {
    width: var(--width);
  }

  /* The card has its own space around it */
  .page :global(.editor-space) {
    margin-top: 0;
  }

  .page :global(.editor-space > .editor) {
    padding: 0;
  }
</style>
