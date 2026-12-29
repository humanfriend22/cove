# UI review before edit mode

**Partly replaced on 2026-12-28:** pages now have three layouts, stored in `pages.layouts`, see `18-edit-mode.md`, part 3. What is below about one column at 48rem, and about the `desktop` and `phone` columns of `widgets`, is how it was before.

From 2026-12-28, and built the same day. Where this differs from `06-ui.md` or `../design/DESIGN.md`, this wins. Those were changed too.

**Why:** edit mode builds on the dashboard, so the grid, the icons and the components should be right first. Less code of our own, and no abstractions that are not needed.

## Agreed

- GridStack places the cards, both when viewing and when editing. Cove no longer works out positions itself, and `arrange.ts` goes.
- 24 columns, and one column when the window is at most 48rem wide. Nothing in between: cards only get thinner.
- The 77 MB icon package never reaches production.
- Components are written plainly, without needless layers.

## Approaches to narrow windows

GridStack's engine was run on a sample layout of six cards.

| | For | Against |
|---|---|---|
| **A. 24 columns, then 1** (chosen) | least code, and the layout stays as the user arranged it | a card a third of the page wide gets down to about 13rem, or 10rem with the sidebar expanded |
| B. also 12 columns, with the `list` layout | cards stay wide | such cards go one per row, with a gap beside each |
| C. `arrange` as GridStack's layout function | wraps best, stacks stay together | Cove still works out positions |

GridStack's default, `moveScale`, keeps each card's share of the width, so a 12-column step with it would change nothing.

## Proposed: the dashboard

- **Database** (agreed, built on 2026-12-28): `widgets` has two JSON columns, `desktop` and `phone`, each `{ x, y, w, h }` as GridStack names them, and `hidden`. They replace `x`, `y`, `width` and `height`. Core checks both in `saveLayout`.
- **`Dashboard.svelte`:** Svelte draws one `.grid-stack-item` per card, and GridStack places them. One effect gives the whole layout to `grid.load()` every time it changes, and its callback hands over the element Svelte drew. `destroy(false)` when the page is left leaves the elements to Svelte.
- **Options:** `staticGrid: true` while viewing, `column: 24`, `cellHeight: 'auto'` (square, first `'3.25rem'`; see `06-ui.md`), `margin: '0.375rem'` (so 0.75rem between cards). `Dashboard.svelte` sets 1 column at a window of 48rem or less, and 24 above it. It looks at the window, not the grid: measuring the grid made some pages flip between the two without end, as the scrollbar came and went.
- **In one column** a card is as tall as its content, up to its height in the grid. This is CSS under `.gs-1`, a class GridStack sets, which has to override GridStack's inline positions.
- **Order in one column:** row by row, left to right. It was down each stack before.
- **`size` in `defineWidget`** stays in `rem`. Columns were proposed, but a column has another width on a phone, and a minimum is about real space.
- **Cost:** about 27 kB gzip of JavaScript, now also when viewing.

Tried on 2026-12-28 in a temporary copy, in Chrome only, and all of it worked: a layout that changes while the page is open (cards added, moved and removed, also while in one column) without drawing the other cards again, one column and back, switching pages, nine cards from 1 by 1 to 24 wide in windows from 360 to 1920px, and resizing cards by dragging, with minimum sizes. Not tried: Safari and touch.

## Proposed: icons

- `icon-nodes.json` from `lucide-static` (0.9 MB) stays on the server, which sends one SVG per icon.
- The search words are in `tags.json`, from the same package. The browser loads it as one file, when the search box gets focus.
- The browser already keeps icons, and `etag` in `src/api/index.ts` lets Cove answer "not changed" instead of sending one again.

## Proposed: components

| Now | Change |
|---|---|
| the icon, or else the first letter, is written out in `Sidebar` and `Pages` | one `PageIcon.svelte` |
| `back` for services is written in `ServiceForm` and `ServiceMessage` | one `BACK`, as `PageForm` has |
| measuring, `rem` maths and the `.page` wrapper in `Dashboard` | gone with `arrange.ts` |
| `Dashboard.svelte` is indented wrongly and `mise run check` passes | they are not formatted. `svelte: true` under `fmt` in `vite.config.ts` turns it on |

## Not now

- Edit mode has its own design. To settle there: `transform: scale()` may not be needed. The panel makes the grid narrower, but does not make it one column, since that depends on the window.
- **A phone layout the user arranges** (agreed). The same widgets with the same settings, and an optional second place for each, in one column of `widgets` called `phone`.
  - It is `null` until the user changes the phone layout. `null` means automatic: the places are worked out from the computer layout each time and never stored, so they follow every change to it.
  - The first change to the phone layout saves a place for every card on the page, since moving one moves others. "Reset to automatic" makes them all `null` again.
  - A card with `null` on a page where others have a place was added later, and goes at the end.
  - A card can be hidden on either one, and keeps its place there (agreed). Nothing reads `hidden` or `phone` yet.
  - It is arranged on a computer only, to start (agreed). On a phone the user can hide cards and change their settings, not move them.
  - Proposed: The grid has 4 columns, since the owner wants small cards side by side. An automatic card is as tall as its content, so its height is rounded up to whole rows when it is first saved.
- **Widgets adapt to their own space** (the owner's idea). An author gives the smallest size at which the widget works. Below it, Cove shows that the card is too small, and the user gives it more space.
- **No title bar** (agreed): `title: false` in `defineWidget` turns it off, for small widgets such as a light button. A warning icon then goes in the card's corner. Built with edit mode.
- **The cells show behind the cards** while editing (agreed), as in `../design/screens/desktop/dashboard-edit-add-widget.png`. Tried on the real grid, on `.grid-stack`:

  ```css
  background-image:
    linear-gradient(var(--background) 0.375rem, transparent 0 calc(100% - 0.375rem), var(--background) 0),
    linear-gradient(90deg, transparent 0.375rem, var(--card) 0 calc(100% - 0.375rem), transparent 0);
  background-size: 100% 3.25rem, calc(100% / 24) 3.25rem;
  ```
- How the UI looks does not change, and no tests are written.

`AddLink` stays (now `components/AddItem.svelte`, which edit mode uses too): Add a page and Add a service both use it.

The code is planned in `17-ui-review-code.md`.
