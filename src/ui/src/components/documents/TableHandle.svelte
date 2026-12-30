<script lang="ts">
  import type { Transaction } from 'prosekit/pm/state';
  import { useEditorDerivedValue } from 'prosekit/svelte';
  import { currentTable, moveTable, startOf } from '../../data/blocks.ts';
  import type { DocumentEditor } from '../../data/editor.ts';
  import { scrollNearEdge } from '../../data/scroll.ts';
  import Icon from '../Icon.svelte';

  interface Props {
    editor: DocumentEditor;
    // A finger cannot right-click, so there a tap on the handle opens the menu
    onmenu: (target: { x: number; y: number; pos: number }) => void;
  }
  const { editor, onmenu }: Props = $props();

  const now = useEditorDerivedValue((current: DocumentEditor) => ({
    doc: current.state.doc,
    current: currentTable(current.state),
  }));

  const DRAG_AFTER = 4;

  let rail = $state<HTMLElement>();
  let hovered = $state<number>();
  let overHandle = $state(false);
  let place = $state({ top: 0, height: 0 });

  // The table that is dragged, and where it would go
  let drag = $state<{ index: number; startY: number; y: number; moving: boolean }>();
  let gap = $state<number>();
  let lineTop = $state(0);
  let wasDragged = false;

  const last = $derived($now.doc.childCount - 1);
  // With no mouse over a table, as on a touch screen, it is the one with the cursor
  const index = $derived.by(() => {
    const table = drag?.index ?? hovered ?? $now.current;
    return table !== undefined && isTable(table) ? table : undefined;
  });

  const isTable = (child: number) => $now.doc.maybeChild(child)?.type.name === 'table';
  const elementOf = (block: number) =>
    editor.view.nodeDOM(startOf(editor.state.doc, block)) as HTMLElement | null;
  const rectOf = (block: number) => elementOf(block)?.getBoundingClientRect();
  const topOfSpace = () => rail?.offsetParent?.getBoundingClientRect().top ?? 0;

  function measure() {
    const element = index === undefined ? undefined : elementOf(index);
    if (!element) return;
    const { top, height } = element.getBoundingClientRect();
    place = { top: top - topOfSpace(), height };
  }

  $effect(() => {
    void $now.doc;
    measure();
  });
  $effect(() => {
    const observer = new ResizeObserver(measure);
    observer.observe(editor.view.dom);
    return () => observer.disconnect();
  });

  function hover({ pointerType, clientX, clientY }: PointerEvent) {
    if (pointerType !== 'mouse' || drag) return;
    const space = rail?.offsetParent?.getBoundingClientRect();
    if (!space || clientX < space.left || clientX > space.right || clientY > space.bottom) {
      hovered = undefined;
      return;
    }
    hovered = undefined;
    for (let block = 0; block <= last; block++) {
      const rect = isTable(block) ? rectOf(block) : undefined;
      if (rect && clientY >= rect.top && clientY <= rect.bottom) hovered = block;
    }
  }

  function findGap(y: number) {
    let found = 0;
    for (let block = 0; block <= last; block++) {
      const rect = rectOf(block);
      if (rect && y > rect.top + rect.height / 2) found = block + 1;
    }
    gap = found;
    const below = found <= last ? rectOf(found) : undefined;
    const above = found > 0 ? rectOf(found - 1) : undefined;
    const edge =
      below && above ? (above.bottom + below.top) / 2 : below ? below.top - 6 : above!.bottom + 6;
    lineTop = edge - topOfSpace();
  }

  // Scrolls while the pointer is held near the top or bottom, also when it does not move
  $effect(() => {
    if (!drag?.moving) return;
    const scroller = rail!.closest('.document-scroll')!;
    let frame = requestAnimationFrame(function step() {
      if (!drag) return;
      if (scrollNearEdge(scroller, drag.y)) findGap(drag.y);
      frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  });

  function apply(tr: Transaction | undefined) {
    if (tr) editor.view.dispatch(tr);
    hovered = undefined;
  }

  function endDrag(drop: boolean) {
    // Esc already ended it
    if (!drag) return;
    if (drop && drag.moving && gap !== undefined) {
      apply(moveTable(editor.state, drag.index, gap));
      editor.focus();
    }
    wasDragged = drag.moving;
    drag = gap = undefined;
  }
</script>

<svelte:window
  onpointermove={hover}
  onkeydown={event => {
    if (event.key === 'Escape' && drag) endDrag(false);
  }}
/>

{#if overHandle || drag}
  <div class="block-shade" style:top="{place.top}px" style:height="{place.height}px"></div>
{/if}
{#if gap !== undefined}<div class="drop-line" style:top="{lineTop}px"></div>{/if}

<!-- As high as the table, so that the handle of a long one stays in view -->
<div
  bind:this={rail}
  class={['block-rail', { absent: index === undefined }]}
  style:top="{place.top}px"
  style:height="{place.height}px"
>
  <button
    type="button"
    aria-label="Move this table"
    aria-keyshortcuts="ArrowUp ArrowDown"
    title="Drag to move"
    onmousedown={event => event.preventDefault()}
    onpointerenter={() => (overHandle = true)}
    onpointerleave={() => (overHandle = false)}
    onpointerdown={event => {
      if (event.button !== 0 || index === undefined) return;
      wasDragged = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      drag = { index, startY: event.clientY, y: event.clientY, moving: false };
    }}
    onpointermove={({ clientY }) => {
      if (!drag) return;
      drag.y = clientY;
      if (Math.abs(clientY - drag.startY) > DRAG_AFTER) drag.moving = true;
      if (drag.moving) findGap(clientY);
    }}
    onpointerup={() => endDrag(true)}
    onpointercancel={() => endDrag(false)}
    onkeydown={event => {
      if (index === undefined) return;
      const gap = { ArrowUp: index - 1, ArrowDown: index + 2 }[event.key];
      if (gap === undefined) return;
      event.preventDefault();
      if (gap >= 0 && gap <= last + 1) apply(moveTable(editor.state, index, gap));
    }}
    onclick={event => {
      const isTouch = (event as Event as PointerEvent).pointerType === 'touch';
      if (wasDragged || !isTouch || index === undefined) return;
      const { left, bottom } = event.currentTarget.getBoundingClientRect();
      const { selection, doc } = editor.state;
      const isHere = currentTable(editor.state) === index;
      onmenu({ x: left, y: bottom, pos: isHere ? selection.from : startOf(doc, index) + 4 });
    }}
  >
    <Icon name="grip-vertical" size={16} />
  </button>
</div>

<style>
  .block-rail {
    position: absolute;
    left: 0.375rem;
    pointer-events: none;
  }

  .absent {
    visibility: hidden;
  }

  button {
    position: sticky;
    top: 0.5rem;
    display: grid;
    place-items: center;
    cursor: grab;
    pointer-events: auto;
    /* Or a finger would scroll instead of drag */
    touch-action: none;
  }

  button:active {
    cursor: grabbing;
  }

  .block-shade,
  .drop-line {
    position: absolute;
    right: 1.625rem;
    left: 1.625rem;
    pointer-events: none;
  }

  .drop-line {
    height: 2px;
    translate: 0 -50%;
  }
</style>
