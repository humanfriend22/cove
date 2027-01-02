# Planning conversation, 2026-12-23

A recap for later sessions. The numbered files hold the decisions; this holds the reasons and the path to them.

## Why planning first

This is the owner's third attempt. Starting to code without the whole plan led to confusion and getting lost. The owner wants every feature, the UI, the classes and the Plugin SDK planned, writes the code by hand, and does not want AI-generated code. Schemas, protocol, validation and storage should be discussed from day one.

## What was done to the repo

- The second attempt's `src/` was moved to what is now `archive/iteration2/`. The first attempt, with its design docs, is in `archive/iteration1/`.
- A GSD new-project workflow was started and dropped, because it has agents write and commit code. A `git init` it ran was removed (there were no commits).

## How the design moved

- **Scope:** a general platform, not an all-in-one app. Canvas is the first plugin and is built last.
- **Automations:** chosen over each plugin offering its own notify option, kept small so Home Assistant is not rebuilt. Cron triggers were added.
- **Services:** went from plugin > integration > instance, to plugin > connection > service, to one concept, the service, which may refer to another service of the same plugin. This came from the owner wanting one Google sign-in shared by Calendar and Tasks without extra layers in small plugins.
- **Actions:** first tied to a service type; the owner preferred actions that take a service as an input.
- **Definitions:** Valibot was considered and dropped for Cove's own builders. A schema cannot cross the process boundary as it is, and only a few kinds are needed.
- **Combining data:** row merging was rejected in favour of relations, lookups, linked cells and repeat-hiding.
- **Storage:** PocketBase (Go), PostgreSQL and JSON records were considered. JSON records were proposed, then dropped: the owner wanted fast filtering on real columns, and never deleting columns removes most of the table code.
- **Rendering:** the owner wants little JavaScript, ready-made HTML and data-only updates. HTML swapping and a live/static widget flag were proposed and dropped. Server rendering was later dropped too. See "Rendering: how it got here" below.

## Rendering: how it got here

This took the most back and forth, so the reasoning is kept. The outcome is the last group; the first group describes server rendering, which was **rejected**.

Earlier, while server rendering was the plan:

- **Browser-only rendering** was suggested first. The owner wants the page to arrive as finished HTML, with CSS doing the layout.
- **A live/static flag** per widget was dropped: the owner asked why it was needed, and sending data only when it changes makes it unnecessary.
- **Building with `mount()` first** and adding server rendering later was dropped, because it makes JavaScript build the layout. `mount()` remains only as a fallback for a failed render.
- **Svelte is also a server dependency**: `render()` runs in the plugin's process, not only in the browser.
- **Old HTML cannot be hydrated with new data.** Hydration expects the HTML to match the data, so a cached copy keeps the data it was drawn from. The browser hydrates with that, then applies the newer data.
- **Redrawing in the background after changes** was dropped, because nobody can know when data will stop changing. Proposed instead: each collection has a version number and the check happens when a page is opened: a thousand writes overnight cost one redraw. While a page is open, updates go straight to the browser and the cached HTML is not involved.
- **Core knows what a widget reads**, because widgets never read the database; core reads the collections named in their settings. The exception is a widget calling its backend for something live, which happens after loading and is not in the cached HTML.
- **A time limit (TTL) on cached HTML** was called unnecessary, since version numbers are exact. That was wrong: text such as "due tomorrow" goes stale without any write.

What replaced it (the owner's idea, agreed):

- **Page HTML without data, built once and cached.** The browser saves it with the last data, so later visits are instant. The layout is still HTML and CSS; JavaScript only fills in content.
- **Server rendering and the version-number cache were rejected** because this needs neither. Also gone: `render()` in plugin processes, hydration, and stale time text, since the browser draws using its own clock.
- **Two delivery modes** were dropped with them, since they were about when to render on the server.
- **The cost** is loading cards on the first visit from a device, and widget content needs JavaScript.
- **A long cache header on the HTML was not used**, because the browser would keep showing an old layout. The service worker checks for a newer one instead.

**Later, on 2026-12-26, HTML built by the server was dropped too.** The owner wanted pages to change smoothly, with the sidebar and stream kept. Cove's UI became a single-page app with a router. The cost: on the first load the layout waits for JavaScript. A saved page (service worker) can make up for that later.

## Why Svelte

- The owner chose it for its reactive variables: the SDK can offer typed shared state that updates the UI behind the scenes. It also compiles to direct DOM updates, with no virtual DOM.
- **Each plugin bundling its own Svelte** was suggested, to avoid the version lock. The owner chose one Cove-provided version, since Svelte is mature enough to stay pinned for a long time. It also lets reactive state be shared directly; separate copies of Svelte cannot track each other's state.

## Saving changes

- An explicit call for every save was suggested, because assigning hides failures. The owner's rule was better: instant inputs sync by themselves, forms keep local variables until a button press.
- Sending a checkbox with no delay was suggested, then corrected: on a fast network every click in a burst would become its own save. The first change is sent at once and the rest are limited.
- Later the owner asked why any of it had to be sent at once. Now a checkbox waits 300 ms, a text field saves on Enter or on leaving it, and most other things are forms. That removed the typing timer and the "not saved" marks.
- The bursts led to an automation cooldown, then a "wait" setting, for bursts of changes. Both were put off: they are easy to add later, and timing rules are what Home Assistant already does.

## Inherited settings

- Widgets inheriting settings from their page went back and forth, and was dropped. For a plugin's own page it is not needed, because the page's code passes settings to its widgets. For pages the user builds, the real wish was shared settings such as units, which became "standard settings" under Later in `03-settings.md`.
- Alerts are not a widget setting, because they must work with no page open. They are an automation, with exceptions kept in a field on the record (proposed).

## UI components

- shadcn-svelte and UnoCSS were considered. Both put the look in the markup or the component, so a theme could not fully change it. Bits UI has behaviour without a look.
- Wrapping Bits UI in Cove's own components was suggested, so it could be swapped later. The owner rejected it: Bits UI already has the components, docs and styling hooks, and a pinned version is enough.
- The cost: a major Bits UI update can break plugins and themes. Plugins live in the owner's repo and can be fixed in the same change; users' own themes cannot.

## SDK sketch: services

- **Record ids:** one `key` per record was suggested. The owner brought back the column per service from the second attempt, which lets several services know the same record. On 2026-12-30 it became one column per type of service, since a service that was added again saved everything twice. Hidden fields starting with `_`, which authors would handle themselves, were considered: `save` would still have to match on them, and two plugins could use the same name.
- **Sending changes out:** `unlinked()` was suggested, then replaced by the owner's change handler, where the service's id is null for a record it does not know.
- **`id` meaning the service's own id inside a service** was suggested, with `idIn()` and `link()` to translate. The owner's version is simpler: `id` is always Cove's, and the service's id is a separate field, `externalId`.
- **Sync direction setting** and **Cove replaying missed changes** were suggested and dropped: direction is the plugin's business, and checking on startup covers missed changes.
- **Services as classes:** `defineService` with `start` returning functions was suggested. The owner proposed a class, which suits something with settings, a connection, methods and several copies.
- **Marking records as deleted** came from that check: a removed row leaves nothing to compare, and the next sync would bring the record back.

## Step 1: why the code looks as it does

- **One `Collection` object per collection**, shared by all services, was the owner's idea. Opening one per service left the others with old fields after a change.
- **`Collection.create` returns only what a setting saves**, `{ id, fieldMap }`. Returning the open object too was tried and dropped: `open` should be the only way to get one.
- **A `connections` table** for mappings was suggested. The owner pointed out that a collection is just a setting, so its mapping belongs in that setting's value.
- **Secrets** were first planned as encrypted in `cove.db` with a key file, then as a JSON file. The owner chose a separate database, which is easy to see and wipe.
- **`datetime` stays a `Date`**: a `Temporal` value cannot be sent between processes, and Safari on iOS did not support it up to 26.5. Temporal is fine for date math inside core. **Replaced on 2026-12-27** by UTC text (`03-settings.md`): the owner asked to drop `Date`, which JSON cannot carry. Dropping the `datetime` kind too was considered, but Cove needs to know which columns hold times. So was dropping `date`, but some things belong to a day and not a moment.
- **One kind of action**: a separate "quick" mode was considered. Using `await` or not already covers it.

## Step 2: the Plugin class

- **Splitting `plugins.ts` into a class per process**, with `services.ts` deciding what runs, was suggested when the file got messy. The owner preferred one `Plugin` class that manages a plugin. It fits better, since dependencies and crashes never cross plugins.
- **`services.ts`** for reading saved services was planned. The owner preferred those functions in `service.ts`, next to the class.
- **Ending the process with its last service** was agreed earlier, then dropped: the owner expected it to be always there for actions, and that needs fewer rules. The cost is memory for an enabled plugin with no services, about 79 MB measured on the owner's Mac, part of it shared between processes.

## Plugin and Service again (2026-12-27)

- **Loose functions for saved services** came from classes that only covered running ones. The owner had expected the classes to hold all of it, as `Collection` does.
- **Too many fields for the state** in `Service` was the owner's complaint. Four of them belonged to one run, which an `AbortController` replaces.
- **A service starting the ones it needs** was the owner's question. Not chosen: every service is started anyway, and it could restart one that waits for the user.

## Addresses and page slugs

- **`/api` for data and pages at `/`** was the owner's idea. Files moved under `/assets`, so that a page can be called `plugins`. On 2026-12-31 both moved under `/cove`, and so did Settings and Collections, also the owner's idea, so that pages can use every other address.
- **A stored slug that survives renaming** was suggested. The owner first preferred making it from a label with limited characters, then a label with an optional slug, which also lets the label be any text.
- **WebSockets** were looked at again. They would keep answers and updates in order, and avoid the limit of about 6 connections without HTTPS. SSE with ordinary requests stayed: a request already has an answer, the browser reconnects by itself, and Node needs no library.
- **WebSockets were chosen after all**, on 2026-12-27. The owner found the code for a page's stream too complicated. It was, because the 6-connection limit meant packing everything a page needs into one stream. With one WebSocket the browser asks for each thing by itself. HTTP is easier to debug and for other programs to use, but those would need a separate, stable API anyway.

## Widgets as components

- **A `<Widget of={...}>` wrapper** for plugin pages was planned, giving each widget its card, title and loading state. The owner dropped it: in a page, a widget is just a Svelte component the author passes data into.
- That made settings a prop everywhere, instead of a hidden Svelte context, at the cost of one more line in each widget.
- **A widget's `id`** became optional, because it always had to match the file name. It is now only for keeping the old id after renaming the file. Services keep theirs, since one file can hold several.

## What a widget gets from a service (2026-12-27)

- **Actions as a widget's only way to reach a service** was the plan. The owner asked how a large file or a live terminal would fit. Neither suits an action, which has a form and is picked by the user.
- **Plugin-level streams beside actions** were considered, with the service setting as only a reference. Calling the service's own methods was chosen: a service setting then means the same everywhere, and a widget needs one concept instead of two.
- **Actions in widgets** were dropped with it, so there is one way to do things. Then actions and automations were put off altogether, since adding them later changes nothing else.
- **How to mark what the browser may call** took the longest. Every public method would leak something like `getToken()`. A list of names, properties for server code, a decorator (Node cannot run them, and types cannot see them), `defineMethod` around each function, and a `methods` object in the class were all considered.
- **`defineService` replaced the class.** The owner asked whether a class was the best way at all. Most of the trouble came from it: `this` needs arrow functions, `private` is only for TypeScript, and a connection is an empty field until `start()`. The earlier reasons for a class (settings, a connection, methods, several copies) hold for a function too. `setup` was renamed to `start` by the owner.
- **`useWidget` was dropped.** A widget got ids and handed them back to Cove to get the records. Now Cove does that first and passes the records as props. `useWidget('containers')` was the owner's wish, but a name alone has no types without generating them, and taking its result apart would stop updates without a warning.
- **Defaults in a page** do not work, since Cove is not between a page and its widget. Renaming `default` to `initial` was suggested; the owner kept `default`.
- **`onStop` or a `stop` function** (2026-12-28): the owner asked for a `stop` beside `start`, with a shared context. The context would have empty fields until `start` fills them, the same trouble as with classes. A `stop` returned from `start` does not exist when `start` fails halfway, so each retry could leave a connection open. `onStop` was kept.
- **One SDK package** became three on 2026-12-27. The owner wanted `@cove/client` and `@cove/server`. `@cove/builders` was added because a file such as the demo's `collections.ts` is used by a service and by a widget, and neither side should load the other's code.
- **Three SDK packages became one** on 2026-12-28: `@cove/sdk`, with `builders`, `client` and `server` as its exports, so there is one `package.json`.
- **Home Assistant** has no types between its Python and its browser code. The author writes them by hand.

## Core plugin, and documents for plugins (2026-12-30)

- **A core plugin** with the same API as other plugins, but imported into Cove, was the owner's idea, so that Documents and Collections would be optional. A switch that hides their screens was chosen instead (`06-ui.md`, "Built-in parts").
- **A setting for one document**, with its content as a list of lines, was suggested first. The owner sees the API being used for backups and syncing, so it became a folder of documents, as Markdown.
- **Sync logic in Cove** was ruled out by the owner: it is the plugin's job, as with collections.

## Building

- `cove build` and `cove dev` were commands of the CLI. The owner pointed out that `cove` is for a production server, where Vite is not even installed, so they became development commands.
- **Our own code for building Cove's browser files** was replaced by plain `vp build`, also the owner's idea. A plugin's build still needs code (`14-project.md`).

## The UI, planned again (2026-12-26)

The owner asked to start the UI from the beginning, ignoring the docs. `06-ui.md` has the result.

- **Fixed 24 columns** replaced a choice of 12, 24 or 48, which few would change.
- **Squashed cards** were the owner's worry about a stretching grid, and turning a grid into a phone page looked like the hard part. A minimum width per widget solves both. Wrapping card by card would have split two cards stacked beside a tall one, so whole stacks move.
- **A demo of the grid** was built outside the repo. After trying it, the owner had gaps close by themselves, with a Spacer widget for deliberate ones. After trying edit mode in Cove, the owner changed this: gaps stay. So there is no Spacer.
- **Single values only in Text** was suggested, then dropped: Cove should replace Notion in most ways. That led to documents beside dashboards.
- **Notes as records in a collection** was suggested for now. The owner put notes off until there are nested pages.
- **A side panel showing a clicked record** was suggested. The owner rejected it: a record is raw data, and showing it is a widget's job.
- **Creating a collection while adding a card** was suggested. The owner preferred that a card may be incomplete and say so, since a user may want a collection with a different shape. The shortcut is for later.
- **One Edit button for a whole collection** was the owner's first wish, then editing cell by cell. That also leaves only one kind of conflict: the same cell changing while it is open.
- **Remembering what a service last sent**, so that an edit stays until the source really changes, was suggested. The owner suggested locking what a service provides, worked out per cell, then dropped that too: users own their data, and a service may overwrite what it fills. It needs no code beyond an icon on those columns.
- **Light, dark and follow the device** as a setting beside the theme was suggested. The owner preferred one grid of themes with dark as the default, so a theme has one look and there is one thing to choose.

## Service status

- **Authors setting the tag, color and text themselves** was considered. Cove picks the tag and color from the state instead, so they mean the same in every plugin.
- **Authors only throwing** was the smallest choice. The owner chose to add `this.warn()`, for a service that still works.
- **"Failing"** was kept apart from "Crashed": a check that fails is one service, usually because a website is down, while a crash stops all services of the plugin.

## Not discussed yet

- UI: documents, automations.
- Plugin SDK: logging and notifications, developer tools.
- Security other than secrets storage.
- Where alerts are delivered; showing how fresh data is.
- Browser automation on a Raspberry Pi (memory, sharing one Chromium).
- Backups, deployment and testing.

`archive/iteration1/docs/` answered many of these for an earlier design. Treat those answers as old input, not decisions.

## Where to pick up

As of 2027-01-01. The main design is settled. Follow `13-build-order.md`: before each step, settle the open proposals listed for it, one question at a time.

**Documents were built, then removed on 2026-12-30** (`21-documents.md`). The owner decided this after a review: they were half of the UI's code, and matter little to Cove as a whole. The Picture widget and "fill the page" stayed.

The rest of the UI was simplified on the same day: shared helpers in `core/utils.ts` and `ui/src/data/`, fewer files for Settings, and clearer names. Next: releasing plugins from GitHub (`07-distribution.md`; core and the Plugins screen are done). The List and Table widgets were dropped on 2026-12-29: plugins can provide them. Collections is built (`19-collections.md`), but the owner has not confirmed Claude's choices in it. The trial on the Pi is still to be done. The Text widget waited for the documents' editor, so it needs a new decision.

On 2026-12-29 the UI was cleaned up and the look split into `theme.css` (`20-ui-cleanup.md`). On 2026-12-30 Settings got its Theme category: four themes, a few options and the user's CSS (`06-ui.md`, "Themes").

Edit mode was built on 2026-12-28, all three parts except Cove's own widgets (`18-edit-mode.md`). The same day: animations (`../design/DESIGN.md`, "Motion"), and a tooltip on the sidebar's warning icon. Part 3 of the UI, Settings: Services and Pages, was also built on 2026-12-28. The owner liked where Services was going, and has not looked at Pages yet.

For each piece, ask whether the owner writes it or Claude does. Claude wrote parts 2 and 3, edit mode and Collections when asked.

**After releasing (2026-12-30):** the scripts and workflows are written (`07-distribution.md`); the owner still has to enable Pages (source: GitHub Actions) and push. Next, the owner wants to clean up, finish the SDK and write a proper test plugin.

**Done on 2026-12-30:** plugin pages, with a weather plugin that has one (`22-pages.md`, `23-pages-build.md`). `useStream` and `usePlace` are put off. Next is not chosen. `tests/`, `plugins/demo` and `mise run seed` are deleted.

**Done on 2026-12-31:** `src/core/` was reviewed and cleaned up by Claude, on the owner's request: 15 files became 11, with the new classes `LinkedCollection`, `Page` and `Release` (`12-core.md`). The unused `automations` table, `dedupeBy` and `plugins.version` were dropped. What the browser sends and gets did not change.

**Built on 2026-12-31:** the Canvas plugin, with courses, assignments, grades and modules (`24-canvas.md`). Its service was tried with the owner's account on 2027-01-01, its page not.

**Designed on 2027-01-01:** the School and Calendar plugins, with their UI (`25-school.md`, `26-calendar.md`). A better page for the Canvas plugin was drawn first. The owner uses Canvas for only two classes, so it became a page that any plugin can feed. Agreed the same day: text is saved in records. How a class gets its data from several sources was agreed later that day (`25-school.md`, "Where a class gets its data"). A School service holds the sources and classes. **Being built, by following `28-school-build.md`:** steps 1 to 6 and 8 are done: the `list` setting, adding records from a page, which now also gets more than 200, Canvas saving texts and events, School with its page and widget, and Calendar with its page and two widgets. In step 5 the owner set up a class with homework from one source and its grade from another, and it was right. School has replaced the page of the Canvas plugin, which is gone. A class can be disabled, and then what is in its Canvas course is nowhere in Cove (`24-canvas.md`, "Disabled courses"). Next, the owner uses School and Calendar for a few days before step 7, Google Sheets and Infinite Campus. The owner asked for an agent to write this code. What the owner confirmed for it is listed there.

**Access, 2027-01-01** (`27-access.md`): Cove gets no login of its own, and works at any address and behind a proxy without a setting. The origin check only compares `Origin` with `Host`. The owner chose this over the `COVE_ORIGINS` setting designed earlier that day. Left: telling the user why Cove cannot connect, which needs a UI design first, and the Compose example with a proxy.

**Docker is back** (noted on 2027-01-01), set up by the owner: `14-project.md`, "Docker".

**Done on 2027-01-02:** `src/` and `plugins/` were reviewed and simplified by Claude, on the owner's request, without changing what they do: 167 files became 154. Small helpers of the UI are in one file, `src/ui/src/data/utils.svelte.ts`, and comments that repeated the code are gone. The version from before is in `archive/before-cleanup-2027-01-02/`.

### What works now

| Part | State |
|---|---|
| Core (`src/core/`) | services, collections, fields, pages and layouts can all be read and changed. `Plugin` and `Service` are classes, with a status for each service |
| Plugin processes (`src/runtime/`) | start, stop, retry and restart after a crash. Widgets can call a service's methods |
| SDK (`src/sdk/`) | `@cove/sdk/builders`, `@cove/sdk/server` (`definePlugin`, `defineService`, `SettingError`) and `@cove/sdk/client` (`defineWidget`, `definePage`, `Props`, `useStatus`) |
| WebSocket (`src/api/`) | `ping`, `subscribe` and `unsubscribe`, `collection.create`, `update`, `delete`, `saveField` and `removeField`, `records.query`, `save`, `delete` and `restore`, `service.call`, `types`, `read`, `save` and `delete`, `theme.update`, and `page.save`, `order`, `arrange` and `delete` |
| UI (`src/ui/src/`) | the frame: router, dark theme (`theme.css`), icons, and the sidebar with the live list of pages and a warning icon for a broken service. `/` goes to the first page. A dashboard with its cards, title bars and live data. Settings: Services and Pages, to add, change and delete them, and to reorder pages, and Theme. Right-clicking a page's icon opens a menu. The Collections screen, and messages at the bottom centre |
| Builds | `mise run build:ui` and `mise run build:plugins`, with `manifest.json` |

Cards on a dashboard can be added, set up, moved, resized, hidden and removed, with a layout each for Computer, Tablet and Phone. Which part does what: `12-core.md`.

To look at it: `mise run dev`, and open `http://localhost:5173`. An empty `data/` shows "Cove has no pages yet".

### Not built yet

- **SDK:** `useStream`, and files, bytes and streams in methods.
- **Sidebar:** running jobs, and the phone version behind a menu button.
- **Settings: Services:** "Checked 4 min ago" and "Trying again in 3 min", since core does not send these times. An optional secret that was saved can only be removed in Settings: Secrets, not in the service's form.
- **UI:** offline use. The sidebar shows that the connection to Cove is lost, and an open page keeps its last data, but Cove cannot be opened or reloaded without its server, nor can a screen that was not opened before.
- **Plugin build:** the check for a missing `Portal` (`06-ui.md`), and the required SDK, Svelte and Bits UI versions in the manifest.
- **Docker:** the image and the Compose file exist. Whether the image has been run is not noted, and the trial on the Pi is still to be done.
- **Step 1:** undoing a type change (the old columns are kept for it). Linked cells are still proposed in `04-storage.md`, for after step 6.
- **Access:** the messages that say why Cove cannot connect, and the Compose example with a proxy (`27-access.md`).
- **Actions and automations** are put off. They run as jobs (`11-protocol.md`). The owner agreed to that with some hesitation, so check it again then.

- **Cards:** the buttons on cards that need something, except "Try again", since they open screens that did not exist yet. Settings: Services exists now, so the ones for a service can be built. The same goes for "Add widgets" on an empty page. A card whose plugin no longer has that widget only says "This widget could not be loaded".

### Not tested

- Safari and phones: nothing in the new UI was tried there, including icons drawn with `<use>`, and reordering pages by touch, which relies on the browser's own dragging.
- There are no automated tests now: `tests/` is deleted until the design settles. Everything was tried by hand or with a script in Chrome.
- Edit mode with touch, and in Safari.
- Collections in Safari, with touch or at a phone's width.

### Good to know

- For only lint and types: `TSRS_LINT_RUN_EXTERNAL_CODE=1 vp check --no-fmt`.
- To try the UI without touching `build/` or `data/`: set `COVE_BUILD_DIR` and `COVE_DATA_DIR` to temporary folders for the builds and `mise run server`.
- GridStack adds classes to the grid itself, and Svelte removes them whenever a class in `class={...}` changes. That is why `Dashboard.svelte` names `grid-stack-animate`: without it the cards jump.
- Bits UI's docs for each component are listed at https://bits-ui.com/llms.txt. The owner wants its components used where one fits.
- Cove's own components keep only essential layout in `<style>`, outside any layer. The look goes in `theme.css`, under a shared class where one fits (`20-ui-cleanup.md`).
- A light theme must set `color-scheme: light`, since `--heading` is made from it (`../design/DESIGN.md`, section 3).
- Bits UI loads on every page, because the sidebar uses its `ContextMenu`. The build's warning about a file over 500 kB is that file, and is expected.
- On 2026-12-26 Claude wrote a UI for steps 5 and 6. The owner did not like it and had it deleted. Some of what `06-ui.md` says about files in `src/ui` describes that code. The agreed behaviour still stands until the owner changes it.
- The old HTTP API is in `archive/api-http/`.

### Small things left in the code

- "The connection is closed" is logged when a tab closes just before its answer. Harmless.
- Offered, not decided: `onDefinitionChange` as a static method on `Collection`, like `Service.onChange`.

## How the owner likes to work

Plain, short explanations with a concrete sketch. One question at a time. Say so when an earlier suggestion was wrong. Measure or research rather than guess. The owner often improves a proposal by asking why it is needed; prefer fewer concepts. Record a decision as agreed only after a clear yes. Do not run workflows that write code or use git. For each piece of code, ask whether to write it together or write it for the owner; when together, give exact code in small steps, and check their file afterwards.
