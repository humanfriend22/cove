# Plugin pages

Agreed and built on 2026-12-30. How: `23-pages-build.md`. What a page is for its author: `10-sdk.md`, "Pages" and "Where a widget is". `useStream` is put off until a plugin needs it.

## Build

- One client build for widgets and pages, so that a page shares the code of a widget it imports, and one `style.css` covers both. It runs when there is either.
- Widgets are built to `ui/widgets/<id>.js` and pages to `ui/pages/<id>.js`.
- `manifest.json` gets `pages`. The build refuses two pages with the same id. A widget and a page can have the same one.

## Adding and changing

- "Add a page" lists Dashboard, and then plugin pages by plugin. A new one is at `/cove/settings/pages/new/:plugin/:type`.
- One form: name, icon, address, "Show in the sidebar" and the page's settings. The same form changes it. A plugin page has no edit mode.
- A page can be saved with a required setting empty.
- `page.save` takes `plugin`, `type` and `settings` for a plugin page. `plugin` and `type` cannot change.
- `PageInfo` gets `plugin`, `type` and `settings`, so there is no `page.read`.
- `page.types` lists the pages of each plugin, as `widget.types` does.

## Showing

- **Changed by the owner on 2026-12-30:** a page is a dashboard or a plugin page. A plugin page is a Svelte file drawn raw beside the sidebar, as Cove's own Settings is. Cove adds no box, padding or title, and a right click is the browser's own.
- It is shown once all of its collections have loaded.

Cove shows a message in the middle instead of the page:

| Case | Message |
|---|---|
| Plugin removed, off or incompatible | what a card says |
| The plugin has no such page any more, its file does not load, or it throws while drawing | This page could not be loaded |
| A required setting is empty, or what it chose was deleted | such as "Choose a service", with a link to the page's settings |

When a service it uses has a problem, a thin strip at the top was planned. It was left out, since the page is now drawn raw, and the sidebar's warning icon shows it.

## Follows from how widgets work

Assumed, and not objected to:

- Page settings count as uses, so deleting a service or a collection names the pages too.
- Removing or turning off a plugin keeps its pages.
- A plugin's screen in Settings lists its pages.

## Weather plugin

An official plugin in `plugins/weather`, released like any other, to try pages with.

- Data from Open-Meteo, which needs no API key for non-commercial use (check its terms).
- A service with a `city` setting and a collection for the daily forecast. It runs `every` 30 minutes, throws `SettingError` for an unknown city, and has a method `refresh`.
- A widget `forecast` with the next days. It shows the temperature now with `useStatus`.
- A page `overview` with the conditions now, a button to refresh, and `forecast`.

Claude's choices while building it, not confirmed by the owner:

- A second setting, `units`: Celsius or Fahrenheit.
- "Portland, Oregon" picks among cities with the same name. What follows the comma must be the region, country or country code.
- The temperature now is a field on today's record, so it stays when the service is down.
- Open-Meteo's terms ask for credit. It was a link under the list; the owner decided on 2026-12-30 that the plugin's description is enough.
- `plugins` was added to `include` in the root `tsconfig.json`, without which plugin `.ts` files had no Temporal types.
