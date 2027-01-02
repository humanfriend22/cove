# Cove UI design spec

Designed on 2026-12-26 with the owner. This covers everything decided, everything drawn, what was rejected, and what is still open.

**How to read the marks**

- **[Owner]** the owner said it.
- **[Design]** chosen by the designer (Claude). The owner saw it and said the whole is good, but did not confirm these one by one. Change one if there is a reason, and say so.
- **[Open]** not decided.

Updated on 2026-12-27, when the owner and Claude planned how to build it. Those decisions are marked **[Owner]** too. The pictures and `html/` were not redrawn, so where they differ, this text wins.

Contents: 1 Principles, 2 Differences from the plan, 3 Look, 4 Frame, 5 Shared parts, 6 Dashboards, 7 Documents, 8 Collections, 9 Settings, 10 Messages and errors, 11 Phone, 12 Accessibility, 13 Building it, 14 Later, 15 Open questions, 16 How it got here, 17 Files.

---

## 1. Principles

1. **Glance first.** Cove is opened to see what is going on, then left. Doing something is one click away. Setting up stays out of the way.
2. **No titles or button bars.** [Owner] Dashboards have no page title and no Edit button. Settings and Collections follow the same rule [Design]. Documents are the exception: the title is part of the document.
3. **Cove draws the title bar, authors own everything below it.** [Owner] The title bar has the widget's label, the status its author sets, and a warning icon when a service has a problem (section 6). Cove puts nothing else on a widget. Controls go in the right sidebar, or in the margin beside a block.
4. **One pattern for adding and setting up.** [Design, confirmed by the owner for Collections] The right sidebar lists what can be added. Clicking something replaces that list with its settings. This is the same for widgets, services, pages, plugins and fields.
5. **Success is silent.** Only problems and things that can be undone show a message.
6. **Themes can change everything visual.** The design relies on the variables in `tokens/`, never on a fixed colour.

---

## 2. Differences from the plan

`../plan/06-ui.md` was written before this design. These are the changes:

| `06-ui.md` says | Now |
|---|---|
| An Edit button turns on edit mode | right-click the page's icon in the sidebar, then "Edit layout" [Owner] |
| Edit mode shows drag handles | the whole card drags. Only a resize corner is drawn [Design] |
| The page may get narrower beside the panel | the grid zooms out to fit, so the layout never rearranges while editing [Design] |
| A document can always be typed in | an Edit button beside the title, and a default per document [Owner] |
| Each step of adding a service is its own page | the right sidebar, beside the list. It should still have its own address [Design] |
| Installable plugins are listed below the installed ones | they are in the right sidebar [Design] |
| A box below the themes for the user's CSS | the same place, but collapsed until opened [Owner] |
| "Edit fields" unlocks the columns of the table | fields are edited in the right sidebar [Owner] |
| Each collection has a view of its deleted records | a "Show deleted" switch [Owner] |
| Pages show nothing about their type | only pages that are not dashboards get a tag [Design] |
| A card's title is up to its widget | Cove draws a title bar on every widget [Owner] |
| "Edit fields" does not say when changes are saved | each change is saved at once, and there is no Cancel [Owner] |
| The Edit button is hidden on phones | phones have "Edit cards": add, remove, set up. No moving [Design] |
| Automations are in the build order (step 7) | put off. No part of the UI refers to them [Owner] |

Everything else in `06-ui.md` still stands, such as the 24 columns, cards sliding up, addresses, saving, `?safe-theme` and Bits UI.

---

## 3. Look

[Owner] Direction A, "Panels": near-black, mint accent, thin borders, small corners, outlined buttons.

### Colours

The values are in `tokens/cove-dark.css`. Names are shadcn's, plus `--success`, `--warning` (each with a foreground where needed) and one new name, `--heading`.

| Variable | Dark | Used for |
|---|---|---|
| `--background` | `#101014` | page, and inside inputs |
| `--card` | `#18181c` | cards, tables, right sidebar, toolbar |
| `--popover` | `#222227` | menus, messages |
| `--secondary` | `#1f1f24` | hover |
| `--accent` / `--accent-foreground` | `#17302a` / `#63e2b7` | the selected page, row or category |
| `--primary` / `--primary-foreground` | `#63e2b7` / `#0d2018` | filled button, focus, switch when on, checkbox |
| `--foreground` | `#c9c9cf` | normal text |
| `--heading` | `#f0f0f2` | titles, names, values |
| `--muted-foreground` | `#9a9aa3` | labels, hints, second lines |
| `--border` | `#2d2d33` | lines and card edges |
| `--input` | `#47474f` | edges of inputs and buttons, switch when off |
| `--warning` | `#f2c97d` | problems that may fix themselves, due today |
| `--destructive` | `#ee9090` | errors, failures, delete |
| `--radius` | `4px` | everything |

- `--heading` is needed because the design uses two strengths of text. A shadcn theme does not have it, so the base CSS makes it from `--foreground`, pushed towards white or black: `color-mix(in srgb, var(--foreground), CanvasText 72%)`. `CanvasText` follows the color-scheme of the theme, so a light theme must set that.
- `tokens/cove-light.css` is a first version of the light theme. [Design]
- `harbour.css` and `ink.css` were samples made from the two rejected directions. They come with Cove since 2026-12-30 [Owner].

### Type and size

- System font: `system-ui, -apple-system, 'Segoe UI', sans-serif`. No web font, so nothing loads. A document can have a font of its own (`../plan/21-documents.md`). The pictures were taken on Linux, so letters look slightly different on a Mac.
- 14px on 20px lines. Second lines and hints 13px. Tags 12px. Panel titles 16px, weight 600.
- Weights: 400 text, 500 names and labels, 600 titles and filled buttons.
- Documents: 16px on 26px. Title 28 on 36, small heading 19 on 26.
- Numbers in columns use `font-variant-numeric: tabular-nums`.
- `../plan/06-ui.md` sizes grid rows in `rem`. Treat the pixel values here as 1rem = 16px and write them in `rem` where text is involved.

### Spacing

- 16px around page content and inside panels. 12px between cards, and between the parts of a bottom row.
- 18px between fields in a form. 6px between a label and its input.

### Floating windows

- **Two floating windows never overlap, anywhere in Cove** [Owner]. One that is opened or dragged goes to the nearest free place beside the others.
- These are the edit panel of a dashboard, a document's toolbar and settings, a question before deleting, and a message. Menus, lists and tooltips are not windows: they close by themselves.
- Every floating window uses `floating` in `src/ui/src/data/floating.ts`, which keeps this rule.
- On a phone a panel fills the screen, so there is nothing beside it.

### Motion

- Short and small, so nothing jumps [Owner]. Colours change in 120ms on hover, and tooltips and lists fade in and out in 120ms. The right-click menu opens and closes at once [Owner]. The edit panel and what is in it slide in, and the chosen tab moves, in 180ms. While editing, cards move to their new place in 300ms. Another page or settings panel shows at once, without fading, since that looked like a flash [Owner]. The sidebar widens in 180ms. Phone screens slide up in 180ms, the page list slides in from the left in 180ms, loading bars fade over 1.6s, the running icon turns once a second.
- With `prefers-reduced-motion: reduce`, all of it stops and things appear in place.

---

## 4. Frame

### Addresses

[Owner] The address says what is open, so reloading, Back and ordinary links work. What is temporary stays in memory.

| What | Address |
|---|---|
| `/` | goes to the first page in the sidebar, without adding a step to Back. With none there, to the first other page. With no pages at all, it shows "Cove has no pages yet" |
| a category in Settings | `/cove/settings/services` |
| an open service, page or plugin | `/cove/settings/services/s_ab12` |
| adding a service | `/cove/settings/services/new/canvas/account` |
| a collection | `/cove/collections/c_ab12` |
| a dashboard or document being edited | `/school?edit` |

In memory only: the selected widget, the open field, search text, and changes that are not saved yet. Leaving edit mode with unsaved changes asks first.

### Sidebar

**Files:** every desktop screen; `dashboard-icon-menu`.

- A 56px bar on the left with a line on its right. 8px padding, 40x40 buttons, 4px apart, 18px icons with a 1.75 stroke.
- From the top: a button that expands it, with the connection to Cove on or beside it (`../plan/06-ui.md`), one icon per page, then empty space, then running jobs (only while there are any), a warning icon (only while a service has a problem), Collections, Settings.
- The current page has the `--accent` background and `--accent-foreground` icon.
- Hovering an icon shows nothing [Owner], except the warning icon, whose tooltip says what is wrong [Owner]. The names show when the sidebar is widened, and in the right-click menu.
- Expanding shows the names and pushes the page aside, as in the plan. It was only drawn in the rejected direction B (`history/direction-b-home.png`): 216px wide, same order.
- **Warning icon:** opens Settings, Services, with the worst service already open. [Design]

### The menu on a page's icon

- [Owner] Right-clicking a page's icon opens Cove's own menu. A normal click only opens the page.
- [Owner, 2026-12-30] Right-clicking the page itself, beside its widgets, opens the same menu. On a widget it is the widget's own, or else the browser's. Not while editing.
- [Design] Every page icon has it, not only the current page's. It shows the page's name at the top in muted text, then:

| Page | Items |
|---|---|
| dashboard | Edit layout; Name, icon and address |
| plugin page | Name, icon and address |

- "Edit layout" is a link to the page's address with `?edit`, so it also works from another page.
- "Name, icon and address" opens Settings, Pages, with that page open.
- 220px wide, items 36px high, beside the icon. Esc or clicking elsewhere closes it.

---

## 5. Shared parts

Build these once.

| Part | Details |
|---|---|
| **Button** | 32px high, 14px side padding, `--input` border, no fill. Hover: border and text turn `--primary`. In a panel's bottom row: 36px |
| **Filled button** | `--primary` fill, `--primary-foreground` text, weight 600. One per screen: the button that finishes something. In a form it is `type="submit"` |
| **Delete button** | a normal button with `--destructive` text. The last step, inside the confirmation, is filled with `--destructive` |
| **Input** | 34px high, 10px side padding, `--background` fill, `--input` border |
| **Select** | looks like an input with a down arrow. Its list is drawn below it in `--popover`. When a needed one is empty it says "Choose..." |
| **Switch** | 36x20, 14px knob, 3px inside. Label on the left, switch on the right, and the whole row can be clicked |
| **Checkbox** | the browser's own, 16px, `accent-color: var(--primary)` |
| **Right sidebar** | see below |
| **Settings form** | see below |
| **List of rows** | a bordered box with a line between rows. Hover: `--secondary`. Open row: `--accent`. The whole row is clickable |
| **Toolbar** | its own bordered box, 48px high, 5px padding, with 36px buttons without borders (icon and word) |
| **Message** | see section 10 |
| **Confirmation** | see below |

**Switch or checkbox?** [Owner asked for switches, especially in settings] A switch changes a setting. A checkbox marks something as done, and is used in tables, to-do lists and widgets.

### Right sidebar

- 352px wide, `--card`, with a line on its left. In dashboard edit mode it was drawn at 312px, to leave the grid more room.
- Three parts: a header (16px padding), a body that scrolls, and a bottom row with two equal buttons.
- **List state:** a title such as "Add a widget", a search box, then items grouped by plugin with a small muted heading and a plus on the right. Cove's own group comes first, then plugins in alphabetical order.
- **Settings state:** a back link with the list's title, the item's name, its type or plugin in muted text, then the form.
- Bottom row: Cancel and Done where the screen changes as you go (dashboards, widgets in documents). Cancel and Save where nothing happens until you save (services, pages). Only Done for a collection's fields, since each change is saved at once.
- **Never** a popup, because a popup would cover the thing being changed.

### Settings form

One component, made from the builders in `../plan/03-settings.md`. It is used for cards, widgets in documents, services and pages.

- A label above each input, weight 500.
- A widget's settings start with a **Label** input [Owner], which Cove adds. It is empty at first and shows the author's label as a hint.
- `boolean` is a switch row, with its label on the left and no label above.
- `collection` is a select, and once chosen, a row per field below it: the shape's field name (88px, muted) and a select with the collection's fields. Fields with the same name and kind are matched already.
- `secret` is a password input. A saved one shows dots.
- `select` with one possible value is filled in already.
- Saving always works, also with something missing.

### Confirmation

[Design] Deleting something others depend on asks in place, in the sidebar, where the button was. **Files:** `collections-delete-field`, `settings-delete-service`.

- A box with a `--destructive` border: what is being deleted, what uses it or stops working (by name), what is kept, then Keep and a filled Delete.
- Used for collections, fields, services, pages and plugins.
- A single record does not ask. It shows Undo instead.
- A widget does not ask, because Cancel brings it back.

---

## 6. Dashboards

### Viewing

**Files:** `dashboard`, `dashboard-icon-menu`.

- Only the grid: 24 columns of square cells, 12px gaps, 16px around it. The cells shrink until the whole page fits in the window [Owner].
- A card is only the box around a widget: `--card`, 1px `--border`, `--radius`. There is no separate card in the data or the code. [Owner]
- **Title bar** [Owner]: Cove draws one on every widget, as in the pictures. Below it, everything is the widget's, and the rows in the pictures are examples of what authors might draw.
  - On the left is the label: the user's own, or the author's from `defineWidget` when the user left it empty.
  - On the right is the widget's status, such as "1 stopped". The author gives one short line of text and how severe it is, and Cove picks the colour (`../plan/10-sdk.md`, "Widgets").
  - When a service that fills its collections has a problem, a warning icon shows at the right end. Hovering says what is wrong, and clicking opens that service. The widget keeps showing its data.
- Nothing about editing shows on hover.

### Edit mode

**Files:** `dashboard-edit-add-widget`, `dashboard-edit-new-card`, `dashboard-edit-card-settings`; `prototypes/dashboard.html`.

- [Owner] The right sidebar opens with the widgets that can be added.
- The empty grid cells show faintly, down to the bottom of the window.
- **The sidebar floats** over the page and is dragged by its title, so the layout is exactly what you get afterwards [Owner].
- A see-through layer covers each card, so nothing inside a widget can be pressed by accident.
  - **Click** selects it: a 2px `--primary` outline, and its settings in the sidebar.
  - **Drag** moves it. The whole card is the handle.
  - **The bottom-right corner** resizes it.
  - **Keyboard:** Tab reaches each card, Enter selects, arrows move, Shift and arrows resize, Delete removes.
- Cards push others down, and stay where they are put, with gaps if the user leaves them [Owner].
- **Adding:** click a widget. It goes in the first free space, is selected, and its settings open, since a new card usually needs a collection.
- A card with something missing says so ("Choose a collection") with a button that opens its settings.
- "All widgets" goes back to the list. "Remove widget" is at the end of the form.
- **Cancel** puts everything back. **Done** saves everything at once.

---

## 7. Documents

**`../plan/21-documents.md` is newer and wins where the two differ.** A document is no longer a page type, and the Edit button is a round one at the bottom right.

**Files:** `document-*`; `prototypes/document.html`.

A page of text with widgets between paragraphs.

### Layout

- A 720px column in the middle, 40px from the top, at least 64px at the sides.
- The title is first. It is the page's name [Design]: changing it renames the page, and its address too if no address was set.
- [Owner] A button right beside the title: **Edit**, or **Done** while editing (with a `--primary` border).
- The same choice is in the menu on the page's icon, for when the title has scrolled away. [Design]

### Reading and editing

| | Reading | Editing |
|---|---|---|
| typing | no | yes |
| checkboxes, links, widgets | work | work |
| controls in the margin, hints | none | yes |
| empty lines | hidden | shown |

- [Owner] Each document has a default for how it opens, so it can be used as reference or storage. It is the switch "Open ready to edit" in the page's settings, off at first. A new, empty document opens in editing.
- It saves while you type, and says nothing about it. So there is no Cancel.

### Adding things

- `/` on an empty line opens a list: Heading, Small heading, Text, List, Numbered list, Checklist, Quote, Divider, then every widget by plugin.
- Typing filters it (`/tab` finds Table). Up and Down choose, Enter adds, Esc closes. 280px wide, up to 340px high.
- Shortcuts at the start of a line, followed by a space: `#`, `##`, `-`, `1.`, `[]`, `>`. `---` makes a divider.
- Hints in muted text: "Write, or type / to add something" on the last line, "Type / to add something" on an empty line you are in.
- Clicking below the text continues on the last line.

### Keys

- Enter starts a new block, of the same kind in lists. Enter on an empty list item ends the list.
- Backspace at the start turns a block into text, and then joins it to the one above.
- Up and Down move between blocks.

### Controls in the margin

- [Design] Hovering a block, while editing, shows controls to its left, never on it. The plan rules out hover controls for dashboards. Here they only exist while editing.
- **Grip:** drag to move the block (a 2px `--primary` line shows where it lands). Click for a menu: turn into another kind, or delete.
- **Settings icon**, for widgets only, left of the grip.

### Widgets

- As wide as the text, or the full width of the page with the "Full width" switch in its settings.
- As tall as the content, up to 360px, then it scrolls inside.
- Settings open in the right sidebar, with the same form as on a dashboard.
- They always work, also while editing.

### Formatting

- Selecting text shows a small bar above it: Bold, Italic, Link. Link turns the bar into an input; Enter adds the link.

---

## 8. Collections

**`../plan/19-collections.md` is newer and wins where the two differ,** such as where the toolbar's actions are.

**Files:** `collections*`; `prototypes/collections.html`.

### Layout

- The list of collections on the left (256px): the actions, a line, a search box, then the collections. No record counts beside them for now (agreed on 2026-12-28).
- The table fills the rest. The right sidebar is closed until it is needed.
- [Owner] **The page never scrolls.** A long table scrolls inside its own box, and a short one ends where its rows end.
- [Owner] **The toolbar is its own box** at the bottom of the screen, 12px below the table's space: New record, Edit fields, and at the right end Show deleted.

### Table

- Rows and header 44px high, 14px side padding, lines between columns too. The header stays in view.
- Every column is 144px, which fits a date and its edit button [Owner]. When they do not fit, the table scrolls sideways.
- Everything is at the left [Owner]. Dates are shown as saved (`2027-01-12`).
- A column filled by a service has a plug icon. Hovering says which service, and that changes may be overwritten.
- The last column (48px) holds the delete icon, shown when hovering the row. It stays in view when scrolling sideways.
- [Owner] No sorting for now. Clicking a column header does nothing, so that the click is free for sorting later. [Design]

### Editing a cell

- Double-click, or the pencil that shows on hover. The value is selected.
- Enter or clicking elsewhere saves. Esc cancels. Tab saves and opens the next cell.
- A choice opens a list in the cell, ending with "Empty". A checkbox takes one click.
- A cell that changes while it is open: see `../plan/06-ui.md`. Not drawn.

### Records

- Newest records are first (agreed on 2026-12-28). New record adds one at the top, scrolls to it and opens its first cell.
- Deleting shows "Record deleted" with Undo for 5 seconds.
- [Owner] **Show deleted** is a switch with the number of deleted records, only there when there are any. [Design] They appear at the top, in muted text, cannot be edited, and each has Restore. It turns off when you open another collection.

### Fields

- [Owner] In the right sidebar. The toolbar button is highlighted while it is open.
- **Edit collection:** its name, the fields (icon for the type, plug icon if a service fills it; no reordering for now, agreed on 2026-12-28), and "Add a field" with the six types: Text, Number, Yes or no, Date, Datetime, Choice.
- **One field:** click it in that list. Its name, type, and for Choice the list of choices. If a service fills it, that is said here.
- **Changing a type:** values that do not fit show as empty, and the form says how many. Changing it back brings them back.
- A field that becomes a Choice starts with the different values it already has, up to 20. [Design]
- [Owner] Each change is saved at once, and the table follows. The bottom row has only Done, which closes the sidebar. Everything but a deletion can be reversed by changing it back, and a deletion asks first.
- **New collection** asks only for its label. Create makes it with one text field, "Name", and then its fields open for editing.

---

## 9. Settings

**Files:** `settings-*`; `prototypes/settings.html`.

- Categories on the left (200px): Theme, Secrets, Pages, Services, Plugins. Services shows how many have a problem, in `--warning`. Plugins shows how many updates there are, in `--primary`.
- A list in the middle, the right sidebar on the right. The sidebar always shows something: what can be added, or what is open.
- Each category, and each open row, has its own address.

### Secrets

- The saved secrets, in a list for each service, by label only. A value is never shown, since it never reaches the browser.
- **Replace** turns the row into a password input with Cancel and Save. **Remove** asks first, and says so when the service needs the secret.
- Nothing can be added here: a secret is first typed in the form of its service.
- No right sidebar here.

### Services

- Rows 60px high: a status dot, name, plugin and type below it; on the right the status and a detail.
- Problems come first.

| Status | Colour | Detail, for example |
|---|---|---|
| Needs setup | `--destructive` | Access token expired; Missing: Account |
| Last check failed | `--warning` | Trying again in 3 min |
| Waiting for Personal | muted | |
| Starting | muted | |
| Working | normal, with a `--success` dot | Checked 4 min ago; Connected |

- When there is a problem, the form starts with a box that says what is wrong and what to do about it.
- Save returns to the list, and the status changes there.
- Adding: pick a type from the list. The form starts with a name, then the service's own settings.

### Pages

- Two lists: "In the sidebar" (drag, or arrow keys, to reorder; the icons in the sidebar move along) and "Not in the sidebar".
- Rows 48px high: icon, name, address.
- [Owner asked for a better way to show the type] Dashboards have no label. A plugin page has a small outlined tag with the plugin's name. [Design]
- The form: name, icon, address, "Show in the sidebar", and the settings of a plugin page.
- The address input is empty and shows the one made from the name.
- **Icon:** a search box and a grid of six per row. The current icon is first. Without a search it shows 18, with one up to 30. Searching also looks at Lucide's tags, so "dog" finds the paw print.
- Adding: a search box, Dashboard, then plugin pages by plugin, each with a line of explanation.

### Plugins

- Rows 60px high: name, number of services; on the right the Update button, then the version at the edge. [Owner] That order.
- Updating is one click and never automatic.
- The sidebar lists plugins to install, with a line about each.
- An open plugin shows what it does, its services, widgets and pages, a "Turned on" switch, and Remove. Turning it off keeps everything. Removing it also deletes its services, which are listed first.

### Theme

- A grid of previews, at least 220px wide each. Clicking one applies it at once.
- [Owner] A row of options below them: font, corners, accent, background and text. Each writes into Your CSS. A colour that is set has a button that goes back to the theme's.
- [Owner] **Your CSS** is a closed row below them that says "None" or "In use". Opening it shows a text box, 200px high, with Save.
- No right sidebar here.

---

## 10. Messages and errors

**Files:** `message-*`, `phone/cannot-reach-cove`; `prototypes/message-*.html`. All [Design], following the table in `../plan/06-ui.md`.

| What happened | What shows |
|---|---|
| Cove cannot be reached | the connection's icon in the sidebar turns red. The page stays as it was, and a save fails with a message. It tries again every second |
| something that can be undone | a message with Undo, 5 seconds |
| saving takes over 1 second | "Saving..." in the same place |
| a change was not saved | the input goes back, and a message with a `--destructive` border stays until closed |
| something worked | nothing |
| a service has a problem | the warning icon in the sidebar, on its cards, and its row in Services. Never a message |

- **Place:** the bottom centre of the screen, 24px up. In Collections 80px, above the toolbar. One place for all of them.
- **Running:** after 1 second a turning icon shows above the warning icon. Clicking it lists what runs, with the seconds. A failed one stays there, with the reason, until dismissed. When only failed ones are left, the icon becomes a cross in a circle, in `--destructive`.

### Cards that need something

One line saying what is wrong, and one button that fixes it, below the title bar. The widget keeps its place and settings. The others are not affected. When its plugin is not installed, Cove may only know the plugin's id.

| Text | Button |
|---|---|
| Choose a collection | Open settings |
| The collection Books was deleted | Choose another |
| Infinite Campus is turned off. Your settings are kept | Turn on |
| Sonarr isn't installed. Your settings are kept | Install |
| This widget stopped working | Try again |
| This widget no longer exists | Remove widget |

### Nothing to show

| Where | Text | Button |
|---|---|---|
| first load on a device | grey bars in each card, fading slightly | |
| empty dashboard | This page is empty | Add widgets (opens edit mode) |
| no pages at all | Cove has no pages yet | Add a page |
| unknown address | There is no page at /skool | Go to Home |

The empty dashboard matters most: right-click is invisible until you know it, so a new page must show the way.

---

## 11. Phone

**Files:** `screens/phone`, `html/phone`; `prototypes/phone.html`, which is one app with every screen.

[Owner] A menu button at the top right lists the pages. Holding a page's name opens its menu. The right sidebar fills the screen.

| Computer | Phone |
|---|---|
| sidebar | a 300px list from the right, with icons and names, rows 48px |
| right-click on an icon | hold a page's name in that list |
| right sidebar | a full screen that slides up, with its buttons at the bottom |
| anything on hover | buttons in the top bar |
| categories in Settings | a row of tabs. A dot instead of a number |
| list of collections | the name in the top bar opens it |

- **Top bar:** 52px. The page's name on the left, and the menu button (with a `--warning` dot when a service has a problem) at the right end. The menu opens from the right. A setting to move both to the left comes later (agreed on 2026-12-29). For a document the name is left out, since the title is right below.
- **Actions are at the top** (agreed on 2026-12-29), where people expect them. There is no bottom toolbar. A screen's buttons are in the top bar, just left of the menu button. A full-screen panel has Cancel at the top left, its title, and Save or Done at the top right. Remove and Delete stay at the end of a form.
- **Dashboards:** one card per row, in the order of the computer's layout, row by row. Cards are as tall as their content, up to their height on a computer. The user can arrange it differently, on a computer (`../plan/18-edit-mode.md`, part 3) [Owner].
- **Edit cards:** tap a card for its settings, add, remove. Moving and resizing need a wider screen, because the layout comes from the computer. A new card goes in the first free space of that layout.
- **Collections:** the top bar has New, Fields and Deleted. Tapping a cell outlines it and changes the top bar to a cross, Edit and Delete record. The table scrolls sideways.
- **Documents:** while editing, the top bar works on the block you tapped: Add, settings (for a widget), up, down, delete. Add opens the `/` list as a full screen.
- **Settings:** the top bar has "Add a service", "Add a page" or "Install a plugin".
- Everything you tap is at least 44px. Text in inputs is 16px, or iOS zooms in.

**Try on a real phone:** holding a link may open the phone's own menu. Reordering pages needs a hold before the drag, or the list cannot be scrolled.

---

## 12. Accessibility

- Everything works with a keyboard. Dragging always has arrow keys as well.
- Focus is a 2px `--ring` outline.
- Buttons with only an icon have an `aria-label`. The current page and category have `aria-current="page"`.
- Colour is never the only sign: a problem also has words or an icon.
- Text contrast is at least 4.5:1 in the two Cove themes. Keep that when changing `--muted-foreground`.
- Messages use `role="status"`, failures `role="alert"`.

---

## 13. Building it

### Bits UI

Checked in the source of version 2.24.3.

| Part | Use |
|---|---|
| menu on a page's icon | `ContextMenu`. It already opens on a 700ms hold on touch screens. By default it opens at the pointer, not beside the icon; either is fine. Its trigger sets `tabindex="-1"`, so make sure the link can still be reached with Tab. Add `-webkit-touch-callout: none` to the link |
| switch | `Switch` (`Root`, `Thumb`) |
| layouts in the edit panel | `Tabs` |
| select | `Select` |
| a card's problem on hover | `Tooltip` |
| list of running jobs | `Popover` |
| the `/` list, lists with search | `Command` may fit |
| "Your CSS" | `<details>` or `Collapsible` |
| toolbar | `Toolbar`, or a plain `role="toolbar"` |

### GridStack

- Version 14.1.1 measures the scale of an element's ancestors while dragging, so scaling the grid is supported in its code. Use `transform: scale()` with `transform-origin: top left`, and set the grid's width to the normal one. The prototype uses CSS `zoom` and its own drag code, so **this has not been tried with GridStack itself**. Try it before building the rest of edit mode.
- The see-through layer must be part of what GridStack drags.

### Icons

- [Owner] Icons and their search words both come from `lucide-static` (1.96.0: 2,212 icons). The server draws the icons from its `icon-nodes.json`.
- The search words are in the icon picker, built on 2026-12-28: only `tags.json` (626 kB, 82 kB compressed), taken when Cove is built. The whole package is 78 MB, so it stays out of the Docker image: the server build includes only `icon-nodes.json`. Load the words only when the picker opens.
- An icon is drawn with `<svg viewBox="0 0 24 24"><use href="/cove/assets/icons/house#icon" /></svg>`, so it takes the colour of the text around it. For this, `renderIcon` in `src/api/assets.ts` has to give its `<svg>` the id `icon`, and use the thinner line. Both are done, and it works in Chrome; Safari is not tried yet.
- Some icons were renamed: `triangle-alert` is now `triangle-exclamation-point`, `trash-2` is `trash`. `renderIcon` only knows the current names, so if Lucide renames an icon, a page that uses it shows no icon until another is chosen.
- Icons in the design: `panel-left`, `house`, `database`, `sliders-horizontal`, `triangle-exclamation-point`, `loader-circle`, `circle-x`, `pencil`, `plus`, `x`, `trash`, `plug`, `grip-vertical`, `columns-3-cog`, `chevron-down`, `menu`, `arrow-up`, `arrow-down`, `check`; types: `type`, `hash`, `square-check`, `calendar`, `calendar-clock`, `list`; documents: `heading-1`, `heading-2`, `list-ordered`, `list-checks`, `quote`, `minus`, `bold`, `italic`, `link`.

### What the UI needs from core

Check each against `../plan/11-protocol.md`:

- which cards and services use a collection, a field or a service, by name, for the confirmation
- which service fills a field
- the time of the last check, and of the next one after a failure
- a widget's `label`: a column on `widgets` that can be null, and the same in `WidgetInfo`
- which services fill the collections of each widget on a page, for the warning icon
- the list of running and failed jobs
- how a document opens by default

### Order

[Owner] By screen, not by part: a shared part is made when a screen first needs it. The list is in `../plan/13-build-order.md`, "Cove's own UI".

---

## 14. Later

- **Automations.** [Owner] "A bit complicated", so put off. `later/automations` has the drawings: a category in Settings; When, Only if, Then; actions one level deeper in the sidebar. None of it is agreed, including an action of Cove's own, "Change this record".
- **Sorting** in the Collections table. [Owner]
- **Why Cove cannot connect.** Not drawn: signed out of the portal, a proxy that changes `Host`, and a proxy without WebSockets (`../plan/27-access.md`). Cove has no login screen.
- A store page for themes.
- Creating a missing service or collection from inside a form.
- In documents: pictures and files, links to other pages, columns, and values from a collection inside a sentence.
- Relations, lookups and linked cells.

---

## 15. Open questions

1. Whether the "Name" input on services, pages, collections and fields becomes "Label" too, as on widgets. Proposed: yes.
2. Which editor library documents use, and how a document is stored.
3. Where notifications go, if not through Home Assistant.
4. Whether the sidebar on dashboards should be 312px or 352px like the others.
5. Whether a widget can have a one-line headline, such as "1 due today". It was the idea behind direction C and the designer's suggestion. The owner chose A without commenting on it, so it is **not** part of this design.

---

## 16. How it got here

In order, with what was turned down.

1. **Three directions**, each with Home and Collections. A "Panels" (what the plan described), B "Soft blocks" (filled shapes, amber), C "Answer first" (no boxes, large answers). The owner chose A.
2. **Where Edit goes.** The owner found a button on the page annoying. First choice: a menu on the page's title, with its left edge at the arrow. Then the owner changed that: remove the title, and right-click the icon.
3. **Where a widget's controls go.** Not on the card, since authors own it. The owner liked the sidebar.
4. **Settings.** Drawn with the sidebar pattern. The owner asked for: the CSS box collapsed, icon search, a better sign for the page type, switches, and Update before the version.
5. **Collections.** Fields in the sidebar. "Deleted" was first an item in the left list, and the owner made it a switch. "Edit fields" was the last column's header and "New record" the last row. The owner moved them to a toolbar, separate from the table, with the page at a fixed height. Sorting was put off.
6. **Automations** were drawn, then put off as too complicated.
7. **Documents** were first always editable. The owner wanted an Edit button beside the title, and a default per document, so it can also be reference or storage.
8. **Phone**, then **messages and errors**. The owner approved the whole.
9. **The title bar**, on 2026-12-27. A strip below the widget was suggested for service problems, since authors owned the whole card. The owner first made a standard bar optional, then required it, with a way for authors to set a status in its corner. That removed the strip.
10. **Cancel for a collection's fields** was dropped, because core saves each change at once and nearly all of them can be reversed.

---

## 17. Files

`html/` has the same names as `screens/`.

| Screen | Desktop | Phone |
|---|---|---|
| Dashboard | `dashboard`, `dashboard-icon-menu`, `dashboard-edit-add-widget`, `dashboard-edit-new-card`, `dashboard-edit-card-settings` | `home`, `page-list`, `hold-a-page`, `edit-cards`, `add-widget`, `card-settings` |
| Document | `document-reading`, `document-add-with-slash`, `document-block-menu`, `document-widget-settings`, `document-format-text` | `document-reading`, `document-writing`, `document-add` |
| Collections | `collections`, `collections-edit-cell`, `collections-choice-cell`, `collections-record-deleted`, `collections-show-deleted`, `collections-edit-fields`, `collections-one-field`, `collections-delete-field`, `collections-new` | `collections`, `collections-switch`, `collections-cell-tapped`, `collections-edit-fields` |
| Settings | `settings-services-add`, `settings-service-problem`, `settings-delete-service`, `settings-pages`, `settings-add-page`, `settings-icon-search`, `settings-page-document`, `settings-plugins`, `settings-plugin-details`, `settings-theme`, `settings-theme-css-open`, `settings-theme-light` | `settings-services`, `settings-service-problem`, `settings-pages`, `settings-plugins`, `settings-theme` |
| Messages | `message-cannot-reach-cove`, `message-change-not-saved`, `message-running`, `message-cards-that-need-something`, `message-first-load`, `message-empty-dashboard`, `message-no-pages`, `message-no-page-here` | `cannot-reach-cove` |

Files that start with `school` or `calendar` belong to those plugins (`../plan/25-school.md`, `../plan/26-calendar.md`).

### Shortcuts in the prototypes, not part of the design

- School, Shelter and Server have no content.
- Some buttons do nothing, such as Save under "Your CSS" and those on the example cards.
- Dates are typed text, and today is Tuesday 12 January 2027.
- On the phone, "Can't reach Cove" does not disable the inputs. It should.
- Editing in documents covers the basics only. Pasting, undo across blocks and selecting several blocks are the editor library's job.
