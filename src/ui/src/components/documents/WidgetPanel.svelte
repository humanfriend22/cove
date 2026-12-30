<!-- Adds a widget to a document, or sets one up -->
<script lang="ts">
  import { useEditorDerivedValue } from 'prosekit/svelte';
  import type { WidgetTypes } from '#protocol/browser.ts';
  import type { DocumentEditor } from '../../data/editor.ts';
  import { floating } from '../../data/floating.ts';
  import {
    addWidget,
    CELL_REM,
    changeWidget,
    deleteWidget,
    findWidgetIn,
    type GridWidget,
  } from '../../data/grid.ts';
  import type { GridSpace } from '../../data/gridSpace.svelte.ts';
  import { countCells } from '../../data/layout.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import { createWidget } from '../../data/settings.ts';
  import { nameOf } from '../../data/widgets.svelte.ts';
  import AddWidget from '../dashboard/AddWidget.svelte';
  import CardSettings from '../dashboard/CardSettings.svelte';
  import RightSidebar from '../RightSidebar.svelte';
  import SwitchField from '../SwitchField.svelte';

  interface Props {
    editor: DocumentEditor;
    space: GridSpace;
    isAdding: boolean;
  }
  let { editor, space, isAdding = $bindable() }: Props = $props();

  const now = useEditorDerivedValue((current: DocumentEditor) => current.state.doc);
  const chosen = $derived(findWidgetIn($now, space.selected)?.widget);

  // One that is chosen takes the place of the list
  $effect(() => {
    if (space.selected) isAdding = false;
  });
  // It can also be deleted with the keyboard, or by undo
  $effect(() => {
    if (!chosen) space.selected = undefined;
  });

  function add(plugin: string | null, widget: WidgetTypes['widgets'][number]) {
    const least = countCells(widget.size.min, CELL_REM);
    if (least.w > space.columns) {
      showError(
        `${widget.label} needs ${least.w} columns, and this document has ${space.columns}. Make it wider in the document's settings`,
      );
      return;
    }
    const { w, h } = countCells(widget.size.default, CELL_REM);
    const info = createWidget(plugin, widget);
    const placed = { ...info, x: 0, y: 0, w: Math.min(w, space.columns), h };
    editor.view.dispatch(addWidget(editor.state, placed, space.columns));
    space.selected = info.id;
  }

  function change(id: string, changes: Partial<GridWidget>) {
    const tr = changeWidget(editor.state, id, changes);
    if (tr) editor.view.dispatch(tr);
  }

  function remove(id: string) {
    const tr = deleteWidget(editor.state, id);
    if (tr) editor.view.dispatch(tr);
    close();
  }

  function close() {
    space.selected = undefined;
    isAdding = false;
    editor.focus();
  }

  const place = floating({
    name: 'document-widget',
    handle: 'header',
    canHang: true,
    onPhone: 'cover',
    // Left of the toolbar, and below Done
    start: ({ width }, screen) => ({ left: screen.width - width - 88, top: 144 }),
  });
</script>

<svelte:window
  onpointerdown={({ target }) => {
    const isBeside =
      target instanceof Element &&
      target.closest('.document-scroll') &&
      !target.closest('.grid-block, .floating, .editor-toolbar');
    if (isBeside) space.selected = undefined;
  }}
/>

{#if chosen || isAdding}
  <div class="floating" {@attach place}>
    <RightSidebar
      title={chosen ? nameOf(chosen) : 'Add a widget'}
      {...chosen && { subtitle: `${chosen.w} × ${chosen.h} cells` }}
      onclose={close}
    >
      {#key chosen?.id}
        <div class="panel-body">
          {#if chosen}
            <CardSettings info={chosen} onchange={changes => change(chosen.id, changes)} />
            <SwitchField
              label="Show border"
              bind:checked={
                () => !chosen.borderless, checked => change(chosen.id, { borderless: !checked })
              }
            />
            <button type="button" class="danger" onclick={() => remove(chosen.id)}>
              Remove widget
            </button>
          {:else}
            <AddWidget onadd={add} inDocument />
          {/if}
        </div>
      {/key}
    </RightSidebar>
  </div>
{/if}

<style>
  .panel-body {
    display: flex;
    flex-direction: column;
  }
</style>
