# Core

## Agreed

### Files

```
src/
  core/                    the server
    db.ts                  opens both databases, and exports `db`, used everywhere, and `secrets`: tokens and passwords, in secrets.db
    schema.ts              Cove's own tables
    collection.ts          Collection: create, open, records, fields. LinkedCollection: one as a type of service sees it
    values.ts              checks values, and converts them when a field changes type
    utils.ts               small helpers: CoveError, ids, and createChangeEvent, which every on...Change function comes from
    env.ts                 every environment variable Cove reads, with its default
    plugin.ts              Plugin: finds the installed ones, their process, crashes and data messages. Manifest: type of a built plugin's manifest.json
    store.ts               Release: the plugins that can be installed, from plugins.json (`07-distribution.md`)
    service.ts             Service: saved services, and starting, stopping and retrying each
    automations.ts         not built yet: triggers, conditions, cron timers
    pages.ts               Page: pages, their addresses, widgets and layouts. Also finds what uses a collection or a service
    theme.ts               the chosen theme, and the CSS made from it
  api/                     everything about the web (`11-protocol.md`)
    index.ts               the web server
    assets.ts              Cove's and the plugins' built files, and icons
    socket.ts              accepts WebSockets, after checking where they come from
    client.ts              one connected browser tab: its methods and what it is subscribed to
  sdk/                     what plugins import
    builders/              text(), number(), collection(), ...
    server/                service.ts: definePlugin, defineService, SettingError and the types of what start() gets and returns
    client/                defineWidget, and Props, the type of what a widget gets. Its own tsconfig.json adds browser types, so server code cannot use them by accident
  runtime/
    entry.ts               the program that runs in the plugin's process
  protocol/                what core, a plugin's process and the UI use to talk to each other
    channel.ts             Channel: requests and answers, between core and a plugin and between core and a browser tab
    plugin.ts              types of the messages between core and a plugin's process
    browser.ts             types of the messages between core and the browser
    settings.ts            goes through settings and the rows of lists, for core, a plugin's process and the browser: mapSetting, listLeaves, findSavedCollections
    address.ts             where the API and assets are, and makes a page's address from its name, for core and the page's form
    themeOptions.ts        the options in Settings, Theme: their choices, and the CSS variables core makes from them
  cli/index.ts             the cove command: starts everything, in order
  ui/                      Cove's own Svelte UI, being built (`13-build-order.md`)
    src/main.ts            connects, and starts the router
    src/router.ts          the addresses
    src/Layout.svelte      the sidebar (Sidebar.svelte) and the page beside it
    src/pages/             one component per kind of address
    src/components/        Dashboard.svelte (GridStack places the cards), Card.svelte (the title bar, loading, and what is wrong), SettingsForm.svelte (an input for each kind of setting), ListSetting.svelte (the rows of a list, each a SettingsForm), and shared parts such as Icon.svelte, PageIcon.svelte, IconPicker.svelte and RightSidebar.svelte
    src/base.css           what works without a theme; theme.css has the look
    src/data/              cove.svelte.ts: the connection, requests, and the live data that core sends
                           collections.ts: live records, and saving the user's changes
                           widgets.svelte.ts: loads widgets, checks a card's settings, and turns them into props
                           problems.ts: how a service's status is shown, and the worst problem of some services
                           settings.ts: fills in a form's defaults, and matches fields by name
                           utils.svelte.ts: small helpers: text, moments in the user's time zone, whether the window is as narrow as a phone, and Task, a request that is on its way
                           floating.ts: windows that float over the page and never overlap
                           notices.svelte.ts: messages at the bottom of the screen, and tryOrShowError
plugins/
tests/
```

- **Changed on 2026-12-31:** a class is for code that shares a subject or state, also when nothing stays in memory. In core: `Collection`, `LinkedCollection` (one per collection setting of a service that runs), `Plugin`, `Service`, `Page` and `Release` (one per plugin that can be installed). Elsewhere: `Channel` (one per connection) and, in the browser, `LiveCollection`. The rest are functions.
- A `Page` is a page as it was when it was read. None is kept in memory, so after a change it has to be read again.
- `db` and `secrets` are global: `initializeDatabase(folder)` is called once at the start, and other files import them. They are not opened on import, so that importing a file creates no database and the demo can choose its folder. Code inside a transaction uses its `tx`.
- `Collection.open(id)` opens each collection once and gives everyone the same object, so every service sees new fields right away. It is undefined when the collection does not exist. `linkServiceType` prepares it for one type of service, such as `weather.weather`, whose services share their ids (`10-sdk.md`, "Record ids").
- Only `collection.ts` touches collection tables, so checks, `deletedBy` and change notices cannot be skipped.
- `api/` imports `core/`, never the other way round.
- `sdk/`, `runtime/` and `protocol/` never import `core/`. `protocol/` runs in the browser too, so it has nothing that needs Node. Core may import the SDK's types and builders.
- `Collection.save()`, `delete()` and `restore()` each announce a change once, after it is in the database. `src/api/` (open pages), `service.ts` (running services) and `automations.ts` (triggers) listen with `collection.onRecordsChange(viewer, listener)`, which returns a function that stops listening. The viewer is `'user'` or a type of service, such as `weather.weather`, since each type only sees its own `externalId`. The listener also hears who made the change.
- `LinkedCollection` is a collection as one type of service sees it: it translates between the plugin's field names and field ids, and skips the changes that type made itself. `Service` and `Plugin` only use collections through it.
- `onDefinitionChange` says whether a change affects services: a field was changed or removed, or the collection was deleted. `Service` listens to it and restarts those that use the collection, so no caller has to.
- `save()` announces only new records and records whose values or deleted state changed. Otherwise two services that save on each other's changes would never stop, and every sync would trigger automations.
- A `Service` listens from just before its `start()` until it stops, fails or crashes, and skips its own writes.

### Plugin and Service

Built on 2026-12-27. The code from before is in `archive/plugin-service-before-classes/`.

Both work like `Collection`: one class, and its file owns all logic about its subject. There is one `Plugin` per installed plugin, also when it is turned off, and one `Service` per saved service, running or not.

- `Plugin` is only about the process: starting and ending it, noticing a crash or a frozen one and starting again, and passing each message to the right service.
- `Service` has its record from the database (`record`), with the settings. It starts, stops and retries itself, and knows which services it needs and which depend on it. Only this class writes to the `services` table, so its record in memory cannot disagree with the database.
- At startup: `initializeDatabase(folder)`, then `Service.load()`, then `Plugin.load(folder)`, which starts everything. `Plugin.stopAll()` when Cove shuts down.
- The two files import each other. That works as long as they use each other only inside methods.
- Core never imports a plugin's code. What it knows about a plugin comes from `manifest.json`.

**For the API**

| To | Use |
|---|---|
| list services, or fill in a service's form | `Service.list()` and `Service.get(id)`: `record`, `state`, `plugin`, `definition`, `dependents`. Turned into `ServiceInfo` and `ServiceDetails` in `src/api/` |
| add, change, delete one | `Service.create(input)`, `service.save(input)`, `service.delete()` |
| hear about changes | `onServicesChange(listener)` |
| offer services and widgets to add | `manifest` of each `Plugin.list()` that is `enabled` |
| turn a plugin on or off | `Plugin.setEnabled(id, enabled)` |
| show which secrets are saved | `service.savedSecrets`, only their names and labels. `src/api/` never reads a secret |
| replace or remove a saved secret | `service.changeSecret(name, value)`, which restarts the service |
| show what uses a collection | `readCollectionUses()` in `pages.ts`, for services, widgets and plugin pages |
| list, add, change or delete a page | `Page.list()`, `Page.create(values)`, `page.save(values)`, `page.arrange(dashboard)`, `page.delete()` |
| list, install or update plugins | `Release.list()`, `release.install()`, `Release.findUpdateFor(plugin)` |

**Starting and stopping**

- `attemptStart()` means "start if you can". If it cannot, it shows why: off, needs setup, crashed or waiting. So it is safe to call at any time, and it is also how a service gets the right status after something else changed.
- When a service is running, it calls `attemptStart()` on those that depend on it. It never starts one that it needs: that could restart one that waits for the user to fix it.
- `stop()` first stops the services that depend on it, and those then show "Waiting for". A crash is a `stop()` and an `attemptStart()` of every service.
- Saving is also a stop and a start. A new run waits until the previous one has closed, so quick saves cannot start a service twice.
- Each run has one `AbortController` (`#controller`). Aborting it stops listening to collections, ends the wait before a retry, and makes the run ignore a result that comes too late.
- `#current` is the run that the plugin's process knows about. While an old run closes, that is still the old one, so its last message is not mistaken for one from the new run.
- `isRunning` is separate from `state`, because "Failing" covers both a service whose last check failed, which still runs, and one whose `start()` failed, which does not.
- What a run needs (secrets filled in, collections opened) is made just before each start. Secrets are never in `record`.
- A chosen collection is kept with its `fieldMap`, which gives the field id for each name the plugin uses (`LinkedCollection`). A field the user has not matched is null in it: it reads empty and is not saved. A matched field that is gone or has another type puts the service in "needs setup".
- Waits, `SettingError` and dependents follow `11-protocol.md` and `02-concepts.md`.

### Errors

- `CoveError` means the message is written for the user and can be shown in the browser. Any other error is a bug or an outside failure: it is logged, and the browser only gets "Something went wrong". There is no class for internal errors.

### Database code

- **During development there are no migrations to keep.** After changing `schema.ts`, delete `data/` and run `vp exec drizzle-kit generate --name init`. `data/migrations/` then only holds what creates an empty database.
- From the first database worth keeping: run `vp exec drizzle-kit generate --name <what-changed>` instead. The next start applies it, and existing migrations are not edited any more.

- Drizzle reads and writes rows in every table.
- Cove's own tables have a Drizzle schema, with relations and migrations generated by `drizzle-kit`.
- Collection tables are created while Cove runs, which Drizzle cannot do. `collection.ts` has the SQL for it: create a table, add a column, add the unique index on a service's `externalId` column. Column types come from Drizzle's `getSQLType()`, so they are defined once.
- Each collection is then described to Drizzle with `sqliteTable`, built from its fields: once for the user, and once for each linked type of service with only that type's `externalId`.
- `save` and `delete` are told who is doing it: `'user'` or a service id. A service that is not linked gets an error.
- Ids are random with a prefix: `c_` for collections, `f_` for fields, `s_` for services. The prefix keeps a service's column apart from field columns. Records use an `INTEGER PRIMARY KEY AUTOINCREMENT`, unique within their collection (built on 2026-12-28). A higher id was added later.

### Cove's own tables

```
plugins       id, enabled
services      id, plugin, type, label, settings
collections   id, label, fields
pages         id, label, slug, icon, plugin, type, settings, position, layouts
widgets       id, page, plugin, type, label, settings
config        key, value      theme, the user's CSS, password hash, timezone
```

- `pages` holds user-built pages (`plugin` and `type` empty) and plugin pages. `position` is the place in the sidebar, empty if not shown.
- `widgets` holds only widgets the user placed, and says what each is. Where they are is in `pages.layouts`, JSON by layout and then by widget id: `{ x, y, w, h }`, and `hidden` (`18-edit-mode.md`, part 3).
- `widgets.plugin` and `pages.plugin` are only ids, and not references to `plugins`: a card outlives its plugin (`07-distribution.md`).
- `widgets.plugin` is null for Cove's own widgets. `pages` still needs whether it is a dashboard or a document, once documents exist.
- A service's state is not stored (`15-status.md`).
- `automations`, `collections.dedupeBy` and `plugins.version` were dropped on 2026-12-31, since nothing used them. The first two come back when they are built. A plugin's version is in its `manifest.json`.
- `settings`, `fields` and `layouts` are JSON in one column. They are always loaded whole and never searched, and every plugin's settings differ. Collection records still use real columns.
- Secrets are never in that JSON or in `cove.db`. They have their own database, `data/secrets.db`, with one table (`service, name, value`), so the user can see where they are and wipe them by deleting the file.
- `secrets.db` is not encrypted: anyone who gets the file has the tokens. `cove.db` can be copied or shared without them. The setup docs should say so.
- A missing secret puts its service in "needs setup". Deleting a service also deletes its secrets, which code has to do since the two files are separate.

## Open

- Tables for logged-in devices and linked cells, once those are decided.
