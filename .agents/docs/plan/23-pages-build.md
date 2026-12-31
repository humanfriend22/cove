# Building plugin pages

**Built on 2026-12-30, by Claude, all of it.** How plugin pages were built, step by step. The design is in `22-pages.md`.

Everything under "Trying it" was tried in Chrome, also at a phone's width. Not in Safari or with touch.

## Rules for whoever builds it

- No git commands, no tests (owner's choice while the code still changes), no new packages.
- `src/core/schema.ts` already has `plugin`, `type` and `settings` on `pages`, so it does not change and `data/` stays.
- Behaviour and layout go in a component's `<style>`. Colours and spacing between things go in `theme.css`.
- The owner may have `mise run dev` running on ports 3000 and 5173. Do not stop it. Try things with `COVE_BUILD_DIR` and `COVE_DATA_DIR` set to temporary folders. The port is fixed in `src/cli/index.ts`, so start Cove on another one from a small script outside the repo.

## Agreed on 2026-12-30, after the first version of this plan

- A page is one of two types: **dashboard** or **plugin**.
- A plugin page is a Svelte file drawn raw in `<main>`, as Cove's own Settings is: no grid, no card, and no box, padding or title from Cove.
- The credit for weather data is in the plugin's description, which Settings: Plugins shows. The widget and the page have none.

The owner was told the choices below, and then said to build it:

1. `usePlace` is put off. Only the credit needed it. If a widget needs it later, it returns `'dashboard' | 'plugin'`.
2. No strip for a service with a problem, since it would be Cove's own UI in a raw page. The sidebar's warning icon already shows the problem and opens the service.
3. A page's form can create a missing collection, as a service's form can. A card's cannot. Otherwise a plugin with only a page would need its collection made by hand.
4. Nothing shows while a page loads.
5. When a page stopped with an error, it is tried again after its settings or any service change. There is no "Try again" button.

## Tried already

In a temporary copy, with a page that imports the `forecast` widget:

- One client build gives `ui/widgets/forecast.js`, `ui/pages/overview.js` and one `ui/style.css`.
- The widget's code moves to a shared file with a hash in its name, `ui/assets/forecast-<hash>.js`. So `?v=` on the page's own file is enough, and an updated page never gets an old widget.

## 1. Widgets inside a page

**File:** `src/ui/src/base.css`.

- A widget in a page still uses `var(--row)` and `var(--inset)`, which only cards set. Give them values for everywhere else: `:root { --row: 2.75rem; --inset: 0px; }`. Not `0`: without a unit, `calc()` with it fails. Cards keep overriding both.
- The SDK does not change.

## 2. The build

**Files:** `tools/build/plugin.config.ts`, `src/core/manifest.ts`.

- `Manifest` gets `pages: (PageDefinition & { id: string })[]`.
- `loadWidget` becomes `loadDefinitions(kind: 'widget' | 'page')`. It globs `widgets/*.svelte` or `pages/*.svelte`, reads the export of that name, and fills in `id` from the file's name. Without the export: `<file> must export a page, made with definePage`, and the same for a widget.
- `refuseSameIds('pages', pages)`. A widget and a page may share an id.
- The client build runs when there is a widget or a page. The names of its inputs are `widgets/<id>` and `pages/<id>`; `entryFileNames` stays `[name].js`.

**Check:** `mise run build:plugins`, then `build/plugins/weather/ui/widgets/forecast.js` exists and the manifest has `"pages":[]`. Cards do not load until step 5, which has the new address.

## 3. Protocol

**File:** `src/protocol/browser.ts`.

- `PageInfo` gets `plugin: string | null`, `type: string | null` (both null for a dashboard) and `settings: Record<string, unknown>`. `PageValues` picks them too, so `page.save` always has all three.
- `PluginInfo` gets `pages: string[]`, by label.
- New `PageTypes { id: string; label: string; pages: (PageDefinition & { id: string })[] }`, and `'page.types'(input: null): PageTypes[]`, only of plugins that are turned on.
- `CollectionReference.by` becomes `'service' | 'widget' | 'page'`.
- `ServiceDetails.widgets` becomes `uses: { by: 'widget' | 'page'; label: string }[]`.

## 4. Core and API

**Files:** `src/core/pages.ts`, `src/api/client.ts`.

- `readPageList` adds the three new properties.
- `savePage` takes them, and refuses:

  | Case | Message |
  |---|---|
  | A new page whose plugin is not usable, or has no such page | `There is no such page to add` |
  | One of `plugin` and `type` is null and the other is not | the same |
  | A saved page with another `plugin` or `type` | `A page cannot become one of another type` |

  An existing page can be saved while its plugin is off or removed. An empty required setting is never refused.
- `saveDashboard` refuses a plugin page: `Only a dashboard has cards`.
- `describeWidgets` becomes `describeUsers`, which returns `{ by, label, settings, definition }` for every widget and every plugin page. The label of a page is its own; that of a widget stays "Containers on Home".
- `findWidgetUsesOf` becomes `findUsesOfCollection(collection): CollectionReference[]`, and `findWidgetsWithService` becomes `findUsesOfService(service): ServiceDetails['uses']`.
- `client.ts`: `listPluginsWith` also takes `'pages'`, `listPageTypes` answers `page.types`, and `toPluginInfo` adds `pages`.

No new events: `announcePageChange(null)` already sends the pages again, and what uses each collection.

## 5. UI: data

**Files in `src/ui/src/data/`:** `widgets.svelte.ts`, `cove.svelte.ts`, `collectionScreen.svelte.ts`, `plugins.svelte.ts`.

- **Files of plugins:** the part of `findWidget` that loads a file becomes `findPluginFile<T>(plugin: string, path: string): T | null | undefined`, with the address `/cove/assets/plugins/<plugin>/ui/<path>.js?v=<version>-<cove>`. `findWidget` passes `widgets/<type>`. New `findPluginPage({ plugin, type }: { plugin: string; type: string })` passes `pages/<type>` and returns `{ default, page }`. As now, undefined means loading and null means it cannot be loaded.
- `checkSettings`, `findServicesOf` and `buildProps` only read `settings`, so their first parameter becomes `Pick<WidgetDefinition, 'settings'>`, which a page also fits.
- **Services must arrive before pages.** `cove.svelte.ts` subscribes to `app` first and `services` second. A plugin page is drawn as soon as `app` arrives, so for a moment it would say "Its service was deleted". Swap the two, and say why in the comment. Core answers in order.
- `describeUses` says `The page <label> uses it.` for `by: 'page'`.
- Export `PluginProblem`, for step 6.

## 6. UI: showing a page

**Files:** new `src/ui/src/components/page/PluginPage.svelte`; `pages/Page.svelte`, `components/Empty.svelte`, `components/page/PageContextMenu.svelte`, `theme.css`.

- `Page.svelte`: a page with a plugin shows `<PluginPage {page} />`, still inside `{#key page.id}`, and without `PageContextMenu`, so a right click is the browser's own. `?edit` does nothing there.
- `PageContextMenu`: no "Edit layout" for a page with a plugin. The sidebar uses the same menu.
- `Empty`: `action` becomes `{ label: string; path?: string; run?: () => unknown }`, one of the two. With `run` it is a `<button class="primary">`. Give the button the same margin as `.empty a` in `theme.css`.
- `PluginPage` takes `{ page: PageInfo }` and adds no element of its own. It calls `setStatusSetter(() => {})`, or a widget in the page that uses `useStatus` would throw. It draws the first of these that applies:

  | Case | Shows |
  |---|---|
  | `describePluginProblem(page.plugin)` | `Empty` with its text and action |
  | the file is null | `Empty`: `This page could not be loaded` |
  | the file is undefined, or `checkSettings` is loading | nothing |
  | `checkSettings` has `missing` | `Empty` with that text, and the action `Page settings` to `/cove/settings/pages/<id>` |
  | otherwise | the page, in a `<svelte:boundary>` whose `failed` is `This page could not be loaded` |

- An `$effect` that reads `page.settings` and `cove.services` calls the boundary's `reset`, only when it failed. `Card.svelte` does this for settings.

## 7. UI: Settings

**Files in `src/ui/src/pages/settings/`:** `AddPage`, `PageForm`, `EditPage`, `Pages`, `Plugin`, `ServiceForm`, new `NewPage`; `router.ts`, `theme.css`.

- **`AddPage`:** built like `AddService`: a search box, "Your own" with Dashboard, then a group for each plugin from `page.types`. Each item has the page's label and `description`, and leads to `/cove/settings/pages/new/<plugin>/<type>`. Dashboard shows also while the list loads or fails, and is searched too.
- **`router.ts`:** `'/new/:plugin/:type'` opens `NewPage`.
- **`NewPage`:** built like `NewService`, with `page.types`. When there is none: `There is no such page to add.`
- **`PageForm`** gets `plugin?: { id: string; type: string; definition: PageDefinition | null }`, left out for a dashboard:
  - A new page starts with the definition's `label` and `icon`.
  - `SettingsForm` comes after "Show in the sidebar", with `canCreate`, and starts with `fillIn(definition.settings, saved?.settings ?? {})`.
  - It saves `dropEmpty(...)`. Without a definition, it saves the settings as they were, so a page can be renamed while its plugin is off.
  - The subtitle is the plugin's label, or its id when it is not installed. The title of a new page is the definition's label.
- **`EditPage`:** for a page with a plugin, waits for `page.types` and passes the definition, or null when it is not in there. If the request fails, null too.
- **`Pages`:** a row of a plugin page has a small outlined tag with the plugin's label, before the address. `.tag` in `theme.css`: `.small`'s size, a `1px` border in `--border`, `--radius`, `padding: 0 0.375rem`, muted.
- **`Plugin`:** `offers('Pages', installed.pages)`, and `kept` becomes `Also deletes its services. Collections, cards and pages stay.`
- **`ServiceForm`:** effects come from `saved.uses`: `The page <label> uses it` for a page, `<label> uses it` for a widget.

## 8. Weather plugin

**Files in `plugins/weather/`:** new `days.ts`, new `pages/overview.svelte`, `widgets/forecast.svelte`, `package.json` (version `0.2.0`).

- `days.ts` takes three things out of the widget, for both to use: `sortDays(days)`, `findToday(sorted)` (the last day with `now`) and `degrees(value)`.
- `overview`: label `Weather`, description `The weather now and the next days`, icon `cloud-sun`, and the setting `weather: service<typeof weather>('weather')`.
- It shows the temperature now as `<h1>`, today's conditions, a "Refresh" button and `<Forecast {weather} />`, with its own padding and layout. The button calls `weather.refresh()`, and is disabled while that runs or `weather.running` is false. Without a forecast yet, it shows the button and what the widget says.
- `forecast`: remove the credit under the list.

## 9. Trying it

`mise run check`, `mise run build:ui` and `mise run build:plugins`, and then in Chrome, against temporary folders:

1. Add a Weather service with a city, and create its collection in the form. Add the page from "Add a page". It opens with data, and Refresh works.
2. Reload the page a few times. "Its service was deleted" never flashes.
3. Save the page without a service: `Choose a service`, and its link opens the form. Choose one: the page appears without a reload.
4. Give the service an unknown city: the page keeps its last data, and the sidebar's warning icon opens the service.
5. Turn the plugin off, then on: the message with "Turn on", then the page. Rename the page while it is off: its settings are still there afterwards.
6. Remove the plugin: the page stays in the sidebar and says why it is empty.
7. The confirmation for deleting the service names the page, and so does the one for deleting the collection if a page chose it directly.
8. A dashboard with the `forecast` card still works, with its status in the title bar.
9. At a phone's width, the page and the form fit.
10. Throw an error in `overview` for a moment: `This page could not be loaded`, and the sidebar still works.

## 10. Docs

- `22-pages.md`: mark the steps done, and move what was agreed from "Proposed" here.
- `10-sdk.md`: plugin pages are built.
- `00-discussion.md`, "Where to pick up" and "Not built yet"; `13-build-order.md`; and in `../design/DESIGN.md` the menu and "Adding", which still name documents.
