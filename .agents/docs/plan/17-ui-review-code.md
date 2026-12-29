# UI review: the code

**Goal:** GridStack places the cards, and the UI has less code of its own.
**Design:** `16-ui-review.md`

Claude built it on 2026-12-28, when asked. No git and no new tests (`AGENTS.md`). It was tried in Chrome. Each task works without the ones after it.

After each task: `mise run check` passes without warnings.

## Task 1: format `.svelte` files

First, so later changes are not mixed with formatting.

- [x] `vite.config.ts`: add `svelte: true` to `fmt`, after `arrowParens: 'avoid'`.
- [x] Run `vp fmt`. It changes `Card`, `Dashboard`, `Field` and `IconPicker`, only their layout.

## Task 2: GridStack

- [x] `src/protocol/browser.ts`: add this. In `src/core/pages.ts`, delete `const COLUMNS = 24` and import it, without `type`.

```ts
// Of a dashboard
export const COLUMNS = 24;
```

- [x] `src/ui/src/base.css`, as the first line. The layer lets our components and themes override it:

```css
@import 'gridstack/dist/gridstack.css' layer(cove);
```

- [x] Replace `src/ui/src/components/Dashboard.svelte`:

```svelte
<script lang="ts">
  import { Tooltip } from 'bits-ui';
  import { GridStack } from 'gridstack';
  import { untrack } from 'svelte';
  import { COLUMNS } from '#protocol/browser.ts';
  import { cove, follow } from '../data/connection.svelte.ts';
  import Card from './Card.svelte';
  import Empty from './Empty.svelte';

  const { page }: { page: string } = $props();

  // Below this, cards go in one column and are only as tall as what is in them
  const ONE_COLUMN_REM = 48;
  const remPx = parseFloat(getComputedStyle(document.documentElement).fontSize);

  $effect(() => {
    const topic = { topic: 'page', id: page } as const;
    // Reads whether Cove is connected, and following again after a reconnect is not done here
    return untrack(() => follow(topic));
  });

  const widgets = $derived(cove.layouts[page]);
  const cells: Record<string, HTMLElement> = {};
  let grid = $state.raw<GridStack>();

  function createGrid(node: HTMLElement) {
    const created = GridStack.init(
      {
        column: COLUMNS,
        columnOpts: {
          columnMax: COLUMNS,
          breakpoints: [{ w: ONE_COLUMN_REM * remPx, c: 1 }],
          // One column can make the scrollbar go away. With the grid's own width, that would switch back
          breakpointForWindow: true,
        },
        cellHeight: '3.25rem',
        margin: '0.375rem',
        staticGrid: true,
        // Cards can be there before the grid, and it would place them without their ids
        auto: false,
      },
      node,
    )!;
    grid = created;
    return () => {
      grid = undefined;
      created.destroy(false);
    };
  }

  // Svelte draws the cards, and GridStack places them
  $effect(() => {
    const items = (widgets ?? []).map(({ id, desktop }) => ({ id, ...desktop }));
    grid?.load(items, (_grid, { id }, isNew) => (isNew ? cells[id!] : undefined));
  });
</script>

{#if widgets?.length === 0}
  <Empty title="This page is empty" />
{:else}
  <Tooltip.Provider delayDuration={300}>
    <div class="grid-stack" {@attach createGrid}>
      {#each widgets as info (info.id)}
        <div class="grid-stack-item" bind:this={cells[info.id]}>
          <div class="grid-stack-item-content"><Card {info} /></div>
        </div>
      {/each}
    </div>
  </Tooltip.Provider>
{/if}

<style>
  @layer cove {
    /* With the margin of each card, 1rem around the page */
    .grid-stack {
      margin: 0.625rem;
    }

    .grid-stack-item > .grid-stack-item-content {
      display: grid;
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      overflow: hidden;
    }

    /* One column: as tall as its content, up to its height in the grid. GridStack sets the rest inline */
    .grid-stack:global(.gs-1) {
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
        max-height: calc(var(--gs-h) * 3.25rem - 0.75rem);
        margin: 0.375rem;
      }
    }
  }
</style>
```

- [x] Delete `src/ui/src/components/arrange.ts`.

Why it is written this way:

| Code | Reason |
|---|---|
| `columnMax: COLUMNS` | without it GridStack goes back to 12 columns |
| `breakpointForWindow` | measuring the grid made the page flip between 24 columns and 1 without end, at some window widths |
| `auto: false` | without it, every card is 1 by 1 when returning to a page |
| `load` with a callback | one call handles added, moved and removed cards. One at a time, they would push each other away |
| `cells` is not `$state` | it is only read when GridStack asks for an element |
| `grid` is `$state.raw` | the effect has to run again once the grid exists |
| `!important` | GridStack sets these heights inline |

**Look at it:** `mise run build:ui`, `mise run build:plugins`, `node tests/demo/run.ts`, then `http://localhost:3001/demo`. The demo has one card, so put a few more in `tests/demo/run.ts` for this.

- [x] Wide: 0.75rem between cards, 1rem around the page.
- [x] Window at 48rem (768px) or narrower: one column, row by row, each card as tall as its content. Wider again: the old layout is back.
- [x] To Settings and back, and to another page and back: the same layout.
- [ ] Safari and touch: **not tried yet**.

## Task 3: write things once

- [x] New `src/ui/src/components/PageIcon.svelte`:

```svelte
<script lang="ts">
  import Icon from './Icon.svelte';

  const { icon, label }: { icon: string | null; label: string } = $props();
</script>

{#if icon}<Icon name={icon} />{:else}{Array.from(label)[0]?.toUpperCase()}{/if}
```

- [x] `Sidebar.svelte` and `pages/settings/Pages.svelte`: replace that `{#if}` with `<PageIcon {icon} {label} />`. `Pages` no longer imports `Icon`.
- [x] `ServiceForm.svelte`: add this at the top. Use `back={BACK}`, and `router.navigate(BACK.path)` in `remove`.

```svelte
<script lang="ts" module>
  export const BACK = {
    path: '/settings/services',
    label: 'Add a service',
    phoneLabel: 'Services',
  } as const;
</script>
```

- [x] `ServiceMessage.svelte`: import `BACK` from `./ServiceForm.svelte`, and use `back={BACK}`.
- [x] Look at the sidebar, Settings: Pages, and one service in Settings.

## Task 4: the docs

- [x] `06-ui.md`: the grid section describes `arrange.ts`, the first line of "Agreed" says JavaScript does not lay widgets out, and "Proposed" says GridStack only loads in edit mode.
- [x] `12-core.md`: `arrange.ts` in the list of files.
- [x] `../design/DESIGN.md`, section 6: scaling the grid is an open question for edit mode.
- [x] `00-discussion.md`: "Where to pick up".

## Next: edit mode

It gets its own design. This prepares it: `grid.setStatic(false)` turns on dragging, `minW` and `minH` are worked out from `size`, which stays in `rem`, and `grid.save(false)` gives the layout for `saveLayout`.
