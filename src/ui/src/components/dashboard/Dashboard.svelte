<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import { GridStack } from 'gridstack';
  import { untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import {
    COLUMNS,
    type Dashboard as DashboardData,
    type LayoutName,
    type Layouts,
    type WidgetPlacement,
    type WidgetInfo,
  } from '#protocol/browser.ts';
  import { cove, follow } from '../../data/cove.svelte.ts';
  import { listCards, minimumOf, PAGE_REM, readLayout, shareLayout } from '../../data/layout.ts';
  import Card from './Card.svelte';
  import EditPanel from './EditPanel.svelte';
  import Empty from '../Empty.svelte';

  interface Props {
    page: string;
    // The page's address
    path: string;
    isEditing: boolean;
  }
  const { page, path, isEditing }: Props = $props();

  $effect(() => {
    const topic = { topic: 'page', id: page } as const;
    // Reads whether Cove is connected, and following again after a reconnect is not done here
    return untrack(() => follow(topic));
  });

  const saved = $derived(cove.dashboards[page]);
  const isLoaded = $derived(saved !== undefined);
  // The user's own copy until Done, so what another tab saves does not change it
  let draft = $derived(
    isEditing && isLoaded ? untrack(() => $state.snapshot(saved) as DashboardData) : undefined,
  );
  let selected = $state<string>();

  const phone = new MediaQuery('max-width: 39.99rem');
  const tablet = new MediaQuery('max-width: 64rem');
  const fitting = $derived<LayoutName>(
    phone.current ? 'phone' : tablet.current ? 'tablet' : 'desktop',
  );
  // While editing, the user can also look at the layouts of smaller windows
  let chosen = $state<LayoutName>();
  const name = $derived(draft && chosen && COLUMNS[chosen] < COLUMNS[fitting] ? chosen : fitting);

  shareLayout(() => name);

  const shownDashboard = $derived(draft ?? saved);
  const layout = $derived(shownDashboard && readLayout(shownDashboard, name));
  const shown = $derived(
    shownDashboard &&
      layout &&
      listCards(shownDashboard, layout)
        .flatMap(info => {
          const place = layout[info.id];
          return place && !place.hidden ? [{ info, place }] : [];
        })
        // Row by row, which is also the order in which Tab reaches them. Not while editing, when it
        // would take the focus from a card that is moved with the keyboard
        .sort((a, b) => (draft ? 0 : a.place.y - b.place.y || a.place.x - b.place.x)),
  );
  // The only card can take the whole page
  const isFilled = $derived(shown?.length === 1 && !!shown[0]!.place.fill);
  // One card per row, as high as what is in it
  const isStacked = $derived(!isFilled && name === 'phone' && !shownDashboard?.layouts.phone);
  const columns = $derived(isStacked ? 1 : COLUMNS[name]);

  // The desktop layout is as many rows as it needs, and its cells shrink until all of them fit
  const rows = $derived(Math.max(1, ...(shown ?? []).map(({ place: { y, h } }) => y + h)));

  // Below this, the edit panel covers the page
  const narrow = new MediaQuery('max-width: 48rem');
  const isArranging = $derived(!!draft?.layouts[name] && !narrow.current && !isFilled);

  const cells: Record<string, HTMLElement> = {};
  let grid = $state.raw<GridStack>();

  function createGrid(node: HTMLElement) {
    const created = GridStack.init(
      {
        column: COLUMNS.desktop,
        // As high as they are wide
        cellHeight: 'auto',
        margin: '0.375rem',
        // Cards stay where they are put, also with space above them
        mode: 'float',
        staticGrid: true,
        alwaysShowResizeHandle: true,
        // Cards can be there before the grid, and it would place them without their ids
        auto: false,
      },
      node,
    )!;
    created.on('change', keepPlaces);
    created.on('dragstart resizestart', () => (isDragged = true));
    grid = created;
    return () => {
      grid = undefined;
      created.destroy(false);
    };
  }

  // A card that is smaller already stays as it is
  function findMinimum(info: WidgetInfo, place: WidgetPlacement) {
    // Not left out, or GridStack would keep the minimum from another layout
    if (!isArranging) return { minW: 1, minH: 1 };
    const { w, h } = minimumOf(info, name);
    return { minW: Math.min(place.w, w), minH: Math.min(place.h, h) };
  }

  // In cells and not as it is measured, so a card is not fine in one window and too small in another
  function describeTooSmall(info: WidgetInfo, { w, h }: WidgetPlacement) {
    const min = minimumOf(info, name);
    if (isStacked || isFilled || (w >= min.w && h >= min.h)) return;
    return `Too small: ${w} × ${h} cells, needs at least ${min.w} × ${min.h}`;
  }

  // GridStack reports changes while it is loaded too, with cards that are still in another layout
  let isLoading = false;

  // Moving one card can move others too, and GridStack does not report all of them
  function keepPlaces() {
    if (isLoading || !isArranging || !draft || !layout) return;
    const moved = { ...layout };
    let isMoved = false;
    for (const { id, x = 0, y = 0, w = 1, h = 1 } of grid?.engine.nodes ?? []) {
      const old = layout[id!];
      if (!old || (x === old.x && y === old.y && w === old.w && h === old.h)) continue;
      isMoved = true;
      moved[id!] = { ...old, x, y, w, h };
    }
    // The grid is loaded again whenever this changes
    if (isMoved) draft = { ...draft, layouts: { ...draft.layouts, [name]: moved } };
  }

  function remove(id: string) {
    if (!draft) return;
    draft = {
      widgets: draft.widgets.filter(info => info.id !== id),
      layouts: Object.fromEntries(
        Object.entries(draft.layouts).map(([name, { [id]: _, ...others }]) => [name, others]),
      ) as unknown as Layouts,
    };
    selected = undefined;
  }

  // Clicking beside the cards goes back to the list of widgets. Where the press began counts too,
  // or resizing a card or selecting text in the panel could end as such a click
  let pressed: EventTarget | null = null;
  // The browser also reports a click after a card was moved or resized, which does not select it
  let isDragged = false;
  const isBeside = (target: EventTarget | null) =>
    target instanceof Element &&
    !!target.closest('main') &&
    !target.closest('.grid-stack-item, .floating');

  function useKey(event: KeyboardEvent, id: string, { x, y, w, h }: WidgetPlacement) {
    const changes: Record<string, Partial<WidgetPlacement>> = event.shiftKey
      ? {
          ArrowLeft: { w: w - 1 },
          ArrowRight: { w: w + 1 },
          ArrowUp: { h: h - 1 },
          ArrowDown: { h: h + 1 },
        }
      : {
          ArrowLeft: { x: x - 1 },
          ArrowRight: { x: x + 1 },
          ArrowUp: { y: y - 1 },
          ArrowDown: { y: y + 1 },
        };
    const change = changes[event.key];
    if (change && isArranging) grid?.update(cells[id]!, change);
    else if (event.key === 'Enter' || event.key === ' ') selected = id;
    else if (event.key === 'Delete' || event.key === 'Backspace') remove(id);
    else if (event.key === 'Escape') selected = undefined;
    else return;
    event.preventDefault();
  }

  $effect(() => {
    grid?.setStatic(!isArranging);
  });

  // Svelte draws the cards, and GridStack places them
  $effect(() => {
    const items = (shown ?? []).map(({ info, place }) => ({
      id: info.id,
      ...place,
      ...findMinimum(info, place),
    }));
    isLoading = true;
    // Before loading, or GridStack would make up places from those in the other number of columns
    grid?.column(columns, 'none');
    grid?.load(items, (_grid, { id }, isNew) => (isNew ? cells[id!] : undefined));
    isLoading = false;
    untrack(keepPlaces);
  });
</script>

<svelte:window
  onpointerdowncapture={({ target }) => {
    pressed = target;
    isDragged = false;
  }}
  onclick={({ target }) => {
    if (isBeside(pressed) && isBeside(target)) selected = undefined;
  }}
/>

{#if shown?.length === 0 && !draft}
  <Empty title="This page is empty" />
{:else}
  <Tooltip.Provider delayDuration={300}>
    <div
      class={[
        'dashboard',
        {
          fits: name === 'desktop' && !isFilled,
          stacked: isStacked,
          filled: isFilled,
          framed: name !== fitting,
        },
      ]}
      style:--page-width="{PAGE_REM[name]}rem"
      style:--columns={columns}
      style:--rows={rows}
    >
      <!-- GridStack adds grid-stack-animate itself, but Svelte removes it when another class changes -->
      <div
        class={['grid-stack grid-stack-animate', { editing: draft, arranging: isArranging }]}
        {@attach createGrid}
      >
        {#each shown as { info, place } (info.id)}
          <div
            class="grid-stack-item"
            bind:this={cells[info.id]}
            {...
              draft && {
                role: 'button',
                tabindex: 0,
                'aria-pressed': selected === info.id,
                onclick: () => {
                  if (isDragged) return;
                  selected = info.id;
                  // GridStack keeps the browser from doing it, and the arrow keys need it
                  cells[info.id]?.focus();
                },
                onkeydown: (event: KeyboardEvent) => useKey(event, info.id, place),
              }
            }
          >
            <div class="grid-stack-item-content">
              <Card {info} inert={!!draft} tooSmall={describeTooSmall(info, place)} />
            </div>
          </div>
        {/each}
      </div>
    </div>
    {#if draft}
      <EditPanel
        {page}
        {path}
        bind:draft
        bind:selected
        bind:name={() => name, value => (chosen = value)}
        {fitting}
        {isArranging}
        isCovering={narrow.current}
        onremove={remove}
      />
    {/if}
  </Tooltip.Provider>
{/if}

<style>
  /* Keeps what GridStack puts in front, such as the resize corners, behind the edit panel */
  .dashboard {
    isolation: isolate;
  }

  /* With the margin of each card, 1rem around the page */
  .grid-stack {
    margin: 0.625rem;
    /* Only the cards move slowly. With the grid too, they would go too far and come back */
    transition: none;
  }

  /* Only while editing, or the cards would lag behind a window or sidebar that changes its width */
  .grid-stack:not(.editing) > .grid-stack-item {
    transition: none;
  }

  /* A layout of a smaller window */
  .framed {
    width: 100%;
    max-width: var(--page-width);
    min-height: 100dvh;
    margin-inline: auto;
  }

  .filled {
    height: calc(100dvh - var(--bar-height));
    min-height: 0;

    > .grid-stack {
      width: 100%;
      height: 100% !important;
      margin: 0;
    }

    /* GridStack sets the place of the card inline */
    > .grid-stack > .grid-stack-item {
      inset: 0 !important;
      width: 100% !important;
      height: 100% !important;
    }

    > .grid-stack > .grid-stack-item > .grid-stack-item-content {
      inset: 0;
    }
  }

  .dashboard:not(.stacked, .filled) {
    container-type: inline-size;

    > .grid-stack {
      --cell: calc((100cqw - 1.25rem) / var(--columns));
      /* GridStack works it out too, but only a moment after the window changes */
      --gs-cell-height: var(--cell) !important;
      width: calc(var(--cell) * var(--columns));
      margin-inline: auto;
    }
  }

  .dashboard.fits {
    container-type: size;
    height: 100dvh;
    overflow: clip;

    > .grid-stack {
      --cell: min((100cqw - 1.25rem) / var(--columns), (100cqh - 1.25rem) / var(--rows));
    }

    /* The cells, down to the bottom of the window */
    > .arranging {
      min-height: round(down, 100cqh - 1.25rem, var(--cell));
    }
  }

  .grid-stack-item > .grid-stack-item-content {
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    overflow: hidden;
  }

  /* A page that scrolls has four more rows of cells */
  .arranging {
    min-height: calc(var(--cell) * (var(--rows) + 4));
  }

  .editing .grid-stack-item {
    cursor: pointer;
  }

  .arranging .grid-stack-item {
    cursor: grab;
  }

  /* One column: as tall as its content, up to its height in the grid. GridStack sets the rest inline */
  .stacked > .grid-stack {
    /* Keeps the margins of two cards apart */
    display: flex;
    flex-direction: column;
    height: auto !important;

    > .grid-stack-item {
      position: static;
      height: auto !important;
    }

    > .grid-stack-item > .grid-stack-item-content {
      position: static;
      display: flex;
      flex-direction: column;
      max-height: calc(var(--gs-h) * 6rem - 0.75rem);
      margin: 0.375rem;
    }
  }
</style>
