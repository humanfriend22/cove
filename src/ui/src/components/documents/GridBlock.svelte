<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import type { SvelteNodeViewProps } from 'prosekit/svelte';
  import { fromStore } from 'svelte/store';
  import { findWidget } from '../../data/widgets.svelte.ts';
  import { countCells } from '../../data/layout.ts';
  import {
    CELL_REM,
    changeGrid,
    deleteWidget,
    type Edge,
    fitTo,
    type Grid,
    gridOf,
    type GridWidget,
    hasTextBeside,
    moveIn,
    resizeBlock,
    resizeWidget,
    type Size,
  } from '../../data/grid.ts';
  import { cellSize, useGridSpace } from '../../data/gridSpace.svelte.ts';
  import Card from '../dashboard/Card.svelte';
  import Icon from '../Icon.svelte';

  const { node, view, getPos }: SvelteNodeViewProps = $props();
  const space = useGridSpace();
  const saved = $derived(fitTo(gridOf(fromStore(node).current), space.columns));

  // While an edge or corner is dragged
  let resized = $state.raw<Grid>();
  const drag = $derived(space.drag);
  const dropped = $derived(
    drag?.drop && 'grid' in drag.drop && drag.drop.pos === getPos() ? drag.drop.grid : undefined,
  );
  const block = $derived(resized ?? dropped ?? saved);
  // What is dragged here from another block shows as an empty place
  const shown = $derived(
    block.widgets.filter(({ id }) => saved.widgets.some(widget => widget.id === id)),
  );
  const target = $derived(dropped?.widgets.find(({ id }) => id === drag?.id));

  const isStacked = $derived(saved.w > space.available);
  const isUnlocked = $derived(space.editing && !saved.locked && !isStacked);
  const isWrapped = $derived(hasTextBeside(block, Math.min(space.columns, space.available)));
  const isMoved = $derived(!!drag?.isBlock && saved.widgets.some(({ id }) => id === drag.id));

  let element: HTMLElement;

  const save = (grid: Grid) => {
    const pos = getPos();
    if (pos !== undefined && JSON.stringify(grid) !== JSON.stringify(saved)) {
      view.dispatch(changeGrid(view.state, pos, grid));
    }
  };

  function leastOf(widget: GridWidget): Size {
    const file = findWidget(widget);
    return file ? countCells(file.widget.size.min, CELL_REM) : { w: 1, h: 1 };
  }

  function describeTooSmall(widget: GridWidget) {
    const least = leastOf(widget);
    if (isStacked || (widget.w >= least.w && widget.h >= least.h)) return;
    return `Too small: ${widget.w} × ${widget.h} cells, needs at least ${least.w} × ${least.h}`;
  }

  function resize(event: PointerEvent, work: (cells: Size) => Grid) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget as HTMLElement;
    handle.setPointerCapture(event.pointerId);
    const cell = cellSize();
    const move = ({ clientX, clientY }: PointerEvent) => {
      resized = work({
        w: Math.round((clientX - event.clientX) / cell),
        h: Math.round((clientY - event.clientY) / cell),
      });
    };
    const end = ({ type }: PointerEvent) => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      if (type === 'pointerup' && resized) save(resized);
      resized = undefined;
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  }

  // Its corner is on the free side, away from the edge of the page
  const resizeCorner = (event: PointerEvent, widget: GridWidget) => {
    const start = saved;
    const way = start.side === 'right' ? -1 : 1;
    resize(event, ({ w, h }) =>
      resizeWidget(
        start,
        widget.id,
        { w: widget.w + w * way, h: widget.h + h },
        leastOf(widget),
        space.columns,
      ),
    );
  };

  const resizeEdge = (event: PointerEvent, edge: Edge) => {
    const start = saved;
    resize(event, ({ w, h }) => {
      const size = edge === 'bottom' ? start.h + h : start.w + (edge === 'left' ? -w : w);
      return resizeBlock(start, edge, size, space.columns);
    });
  };

  // At the edge of the text a widget has no gap, so that both start and end at the same place
  const GAP = '0.375rem';
  const isWhole = $derived(block.w >= space.columns);
  const outLeft = ({ x }: GridWidget) =>
    x === 0 && (isWhole || block.side !== 'right') ? GAP : '0rem';
  const outRight = ({ x, w }: GridWidget) =>
    x + w === block.w && (isWhole || block.side !== 'left') ? GAP : '0rem';

  const edges = $derived<Edge[]>(
    block.side === 'full'
      ? ['left', 'right', 'bottom']
      : [block.side === 'left' ? 'right' : 'left', 'bottom'],
  );

  function useKey(event: KeyboardEvent, widget: GridWidget) {
    const { id, x, y, w, h } = widget;
    const [right, down] = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[event.key] ?? [0, 0];
    if (right || down) {
      const size = { w: w + right!, h: h + down! };
      if (event.shiftKey) save(resizeWidget(saved, id, size, leastOf(widget), space.columns));
      else {
        // As far as it takes to get past what is there
        const moved = Array.from({ length: Math.max(saved.w, saved.h) }, (_, step) =>
          moveIn(saved, id, x + right! * (step + 1), y + down! * (step + 1)),
        ).find(({ widgets }) => {
          const now = widgets.find(widget => widget.id === id)!;
          return now.x !== x || now.y !== y;
        });
        if (moved) save(moved);
      }
    } else if (event.key === 'Enter' || event.key === ' ') space.selected = id;
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      const tr = deleteWidget(view.state, id);
      if (tr) view.dispatch(tr);
      view.focus();
    } else if (event.key === 'Escape') {
      space.selected = undefined;
      view.focus();
    } else return;
    event.preventDefault();
  }
</script>

<div
  bind:this={element}
  class={[
    'grid-block',
    block.side,
    {
      wrapped: isWrapped,
      unlocked: isUnlocked,
      arranging: isUnlocked,
      stacked: isStacked,
      moved: isMoved,
    },
  ]}
  style:--w={block.w}
  style:--h={block.h}
>
  <Tooltip.Provider delayDuration={300}>
    {#each shown as widget (widget.id)}
      {const isDragged = $derived(drag?.id === widget.id && !drag.isBlock)}
      <!-- A widget that can be moved is a button, and otherwise only what is around it -->
      <!-- svelte-ignore a11y_no_static_element_interactions -->
      <div
        class={['grid-item', { dragged: isDragged }]}
        style:--x={widget.x}
        style:--y={widget.y}
        style:--item-w={widget.w}
        style:--item-h={widget.h}
        style:--out-left={outLeft(widget)}
        style:--out-right={outRight(widget)}
        style:order={widget.y * 100 + widget.x}
        style:translate={isDragged && drag ? 'none' : undefined}
        style:left={isDragged && drag ? `${drag.ghost.left}px` : undefined}
        style:top={isDragged && drag ? `${drag.ghost.top}px` : undefined}
        {...
          isUnlocked && {
            role: 'button',
            tabindex: 0,
            'aria-label': 'Set up this widget',
            'aria-pressed': space.selected === widget.id,
            onmousedown: (event: MouseEvent) => event.preventDefault(),
            oncontextmenu: (event: Event) => event.preventDefault(),
            onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
              if (event.button !== 0) return;
              event.currentTarget.focus({ preventScroll: true });
              space.grab(view, event, event.currentTarget, widget.id);
            },
            onkeydown: (event: KeyboardEvent) => useKey(event, widget),
          }
        }
      >
        <Card
          info={widget}
          inert={isUnlocked}
          borderless={widget.borderless}
          tooSmall={describeTooSmall(widget)}
        />
        {#if isUnlocked}
          <span
            class="corner"
            role="presentation"
            onpointerdown={event => resizeCorner(event, widget)}
          ></span>
        {/if}
      </div>
    {/each}
    {#if target}
      <div
        class="grid-place"
        style:--x={target.x}
        style:--y={target.y}
        style:--item-w={target.w}
        style:--item-h={target.h}
        style:--out-left={outLeft(target)}
        style:--out-right={outRight(target)}
      ></div>
    {/if}
  </Tooltip.Provider>
  {#if space.editing && !isStacked}
    <div class="grid-buttons">
      <button
        type="button"
        title={saved.locked ? 'Unlock, to move and set up' : 'Lock, to use'}
        aria-label={saved.locked ? 'Unlock these widgets' : 'Lock these widgets'}
        onclick={() => {
          space.selected = undefined;
          save({ ...saved, locked: !saved.locked });
        }}
      >
        <Icon name={saved.locked ? 'lock' : 'lock-open'} size={16} />
      </button>
      {#if saved.widgets.length > 1 && isUnlocked}
        <button
          type="button"
          class="move"
          title="Drag to move all of it"
          aria-label="Move these widgets together"
          onmousedown={event => event.preventDefault()}
          onpointerdown={event => {
            if (event.button === 0) space.grab(view, event, element, saved.widgets[0]!.id, true);
          }}
        >
          <Icon name="grip-vertical" size={16} />
        </button>
      {/if}
    </div>
  {/if}
  {#if isUnlocked}
    {#each edges as edge (edge)}
      <div
        class={['grid-edge', edge]}
        role="presentation"
        onpointerdown={event => resizeEdge(event, edge)}
      ></div>
    {/each}
  {/if}
</div>

<style>
  .grid-block {
    --cell: 3rem;
    position: relative;
    /* The boxes of lines beside it go on below it, and would catch the mouse */
    z-index: 1;
    /* Never beside another block, so text has a block on one side only */
    clear: both;
    width: calc(var(--w) * var(--cell));
    height: calc(var(--h) * var(--cell));
    user-select: text;
  }

  .right {
    margin-left: auto;
  }

  .wrapped.left {
    float: left;
    margin-right: 0.625rem;
  }

  .wrapped.right {
    float: right;
    margin-left: 0.625rem;
  }

  .grid-item,
  .grid-place {
    position: absolute;
    top: calc(var(--y) * var(--cell) + 0.375rem);
    left: calc(var(--x) * var(--cell) + 0.375rem - var(--out-left));
    width: calc(var(--item-w) * var(--cell) - 0.75rem + var(--out-left) + var(--out-right));
    height: calc(var(--item-h) * var(--cell) - 0.75rem);
  }

  .grid-item {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  }

  .unlocked .grid-item {
    cursor: grab;
    user-select: none;
    -webkit-touch-callout: none;
  }

  /* Under the pointer is then what it is dragged over */
  .grid-item.dragged {
    position: fixed;
    z-index: 2;
    pointer-events: none;
  }

  .corner {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 1.5rem;
    height: 1.5rem;
    cursor: nwse-resize;
    touch-action: none;
  }

  .right .corner {
    right: auto;
    left: 0;
    cursor: nesw-resize;
  }

  /* In the margin of the page, where it covers no text */
  .grid-buttons {
    position: absolute;
    z-index: 1;
    top: 0.375rem;
    right: 100%;
    display: flex;
    flex-direction: column;
    opacity: 0;
  }

  .right > .grid-buttons {
    right: auto;
    left: 100%;
  }

  .grid-block:hover > .grid-buttons,
  .grid-buttons:focus-within {
    opacity: 1;
  }

  .move {
    cursor: grab;
    touch-action: none;
  }

  /* A finger cannot hover, and there is no margin on a small screen */
  @media (pointer: coarse), (max-width: 48rem) {
    .grid-buttons,
    .right > .grid-buttons {
      right: 0.5rem;
      left: auto;
      flex-direction: row;
      opacity: 1;
    }
  }

  .grid-edge {
    position: absolute;
    touch-action: none;
  }

  .grid-edge.bottom {
    inset: auto 0 -0.1875rem;
    height: 0.5rem;
    cursor: ns-resize;
  }

  .grid-edge.right {
    inset: 0 -0.1875rem 0 auto;
    width: 0.5rem;
    margin: 0;
    cursor: ew-resize;
  }

  .grid-edge.left {
    inset: 0 auto 0 -0.1875rem;
    width: 0.5rem;
    cursor: ew-resize;
  }

  /* One column: as high as its content, up to its height in the grid */
  .stacked {
    display: flex;
    flex-direction: column;
    width: auto;
    height: auto;

    > .grid-item {
      position: static;
      display: flex;
      flex-direction: column;
      width: auto;
      height: auto;
      max-height: calc(var(--item-h) * var(--cell) - 0.75rem);
      margin: 0.375rem 0;
    }
  }
</style>
