# Edit mode

From 2026-12-28. Where this differs from `06-ui.md` or `../design/DESIGN.md`, section 6, this wins.

## Agreed

Built in three parts, each usable by itself:

1. **Arrange:** open, move, resize, hide, remove, Done and Cancel, with the grid behind the cards.
2. **Add and set up:** the list of widgets, a card's settings, "Too small", `title: false`, and Cove's own widgets (Text, List, Table. No Spacer, since gaps stay).
3. **Layouts:** Computer, Tablet and Phone, see part 3 below.

The panel floats over the page and is dragged by its title, so the page looks the same while editing as after it. On a phone it fills the screen. When two tabs edit the same page, the last Done wins. How layouts are stored: part 3.

## Part 1 (agreed, built on 2026-12-28)

Tried in Chrome with a mouse and a keyboard. Not tried: Safari and touch.

### What the user sees

- **Open:** right-click a page's icon, "Edit layout". It is a link to the page with `?edit`.
- **Panel:** floats at the top right, with a hint, the widgets that can be added, the hidden cards with "Show", and Cancel and Done. With a card selected: its settings (part 2), "Hide card" and "Remove card".
- **Mouse:** drag a card to move it, or its corner to resize it. A click selects it, moving or resizing it does not, and a click beside the cards goes back to the list of widgets. Nothing inside a card can be pressed.
- **Keyboard:** Tab reaches each card, arrows move it, Shift and arrows resize it, Enter selects, Escape clears that, Delete removes.
- **Minimum size:** from the widget's `size.min`, worked out for a page 75rem wide, so it is the same in every window. A card that is already smaller stays as it is.
- **Done** saves everything at once. A refused save shows why, and nothing is lost. **Cancel** drops everything without asking.
- **Leaving** another way with changes asks first, with the browser's own dialog. Without changes it does not ask.
- **At 48rem or less** the panel fills the screen and says that moving cards needs a wider window.

### How it works

| File | Change |
|---|---|
| `src/protocol/browser.ts`, `src/api/client.ts` | `page.arrange`, with a page's id and all its widgets. It calls `saveDashboard` |
| `src/core/pages.ts` | `saveDashboard` refuses a page that does not exist any more |
| `Page.svelte` | gives `Dashboard` the address and whether `?edit` is there, and makes a new one for each page. Otherwise one page's changes could be saved on another |
| `Dashboard.svelte` | `draft`, the user's copy of the widgets, shown instead of the saved ones. After every change, the places of all cards are read back from the grid. GridStack's `change` event alone left some out, so a card could be saved in another row than it was shown in. Hidden cards are left out |
| `EditPanel.svelte` (new) | the panel, saving and leaving |
| `Card.svelte` | `inert` while editing |
| `Sidebar.svelte` | "Edit layout" in the menu |

- `draft` is a copy, so what another tab saves meanwhile changes nothing on the screen.
- The same cards stay on the page when editing starts and ends, so no widget is drawn again.
- In one column GridStack also reports places, and those are ignored. `Dashboard.svelte` sets the number of columns itself and then loads the layout. When GridStack switched by itself, it did so a moment late, and made up places from the other number of columns.
- The page is isolated (`isolation: isolate`), or the resize corners would show through the panel.

### Tried

Opening from the menu and by address, dragging, resizing, every key, the minimum size, hiding and showing, removing, Done with and without changes, Cancel, leaving with and without changes, another tab saving meanwhile, and a window that gets narrow and wide again while editing. The database was checked after Done and Cancel.

## Part 2

Order: a card's settings, adding a card, "Too small" and `title: false`, Cove's own widgets.

### A card's settings (agreed, built on 2026-12-28)

- `CardSettings.svelte` shows a Label input and the same `SettingsForm` as services. Changes go into `draft`, so the card shows them at once, Done saves them and Cancel drops them.
- `SettingsForm` now replaces the whole `values` object on every change, so whoever binds to it is told.
- The form keeps what was typed. A card has no empty settings, so an input with a default would fill itself again while the user clears it.
- A widget that stopped with an error tries again when its settings change, since a half-typed value may have caused it.

### Adding a card (agreed, built on 2026-12-28)

- With no card selected, the panel is "Add a widget": a search box and the widgets, grouped by plugin. Clicking one adds a card in the first free space and opens its settings. "All widgets" at the top goes back to the list.
- The size is the widget's `size.default`, in cells of a page 75rem wide (`src/ui/src/data/layout.ts`). GridStack finds the free space.
- `widget.types` gives the list. `AddItem.svelte` is one row of it, also used for adding a service or a page.

### Cove's own widgets (not built, waiting)

- **Text (agreed on 2026-12-28):** waits for Documents (part 7 of the UI), since it is a small document and should use the same editor. Whether other widgets can be put in it is open. Claude advises against it: it would be cards inside a card.
- **List and Table (proposed):** wait for Collections (part 5). Both show a collection, which cannot be made in the UI yet, and Table uses the same cells as the Collections screen (`06-ui.md`).

### "Too small" and no title bar (agreed, built on 2026-12-28)

- A card with fewer cells than its widget's `size.min` says so instead of showing the widget: "Too small: 4 × 3 cells, needs at least 5 × 4". It goes by cells, not by what is measured, so the answer is the same in every window with that layout. In the automatic Phone layout, where a card is as high as its content, it is not checked.
- Two cards with as many cells are equally wide, on every device. Only the automatic layouts differ, where a card can get a row of its own.
- The panel shows the selected card's size in cells, and the smallest one.
- An automatic layout never makes a card too small: on Tablet, one that does not work in half a row gets a whole one.
- Users see cells, authors only rem. How a widget adapts to its space: `10-sdk.md`.
- `title: false` in `defineWidget` leaves out the title bar, and the text of `useStatus` with it. A problem's warning icon is then in the card's corner.

## Part 3: layouts (agreed, built on 2026-12-28)

| Layout | Window | Columns | Until the user arranges it |
|---|---|---|---|
| Computer (`desktop`) | over 64rem (1024px) | 24 | always arranged by the user |
| Tablet | 40 to 64rem | 12 | two cards per row, one that takes more than half of the computer's width, or does not work in half a row, alone |
| Phone | under 40rem (640px) | 4 | one card per row, as high as its content |

- Tabs in the panel show the page at each width, also on a computer. They offer the layout of this window and smaller ones. Tablet and Phone have an "Automatic" switch, on at first. Turning it off starts from the automatic layout. Turning it on and off again before Done brings back what the user had arranged.
- Place, size and hiding are per layout. A card's settings are shared. A new card goes in the first free space on Computer, and at the bottom of the others.
- Computer fits the window, as before. Tablet and Phone scroll.
- While the panel covers the screen (48rem or less), cards cannot be moved.
- **Stored** in `pages.layouts`, by widget id: `{ desktop: { w_a: { x, y, w, h } }, tablet?, phone? }`. A layout that is left out is automatic. The widgets table only says what a card is, so a widget in a document needs no place.
- A widget without a place goes at the bottom. A place whose widget is gone keeps its space and shows an error there, and can be removed. Neither is refused when saving.
- `src/ui/src/data/layout.ts` works out the automatic layouts. There is one GridStack, which gets other columns and places when the layout changes.
- **Later:** the user's own widths, as one more key in `pages.layouts`. A layout would only store where it starts, and end where the next one does, so they cannot overlap.
