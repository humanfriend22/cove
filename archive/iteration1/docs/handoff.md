# Cove design spec

Dec 14, 2026 · @Lasya

> **Dec 20, 2026: the plugin protocol and the data layer were redesigned.** `docs/collections-agent.md` replaces the handoff for the data layer, and the old protocol spec is kept in `archive/docs/protocol-spec.md`. The new design covers: the plugin IPC protocol, the message catalog, collections (storage, shapes, the `collection()` API, access, events) and the plugin author API for collections. Where this file disagrees, the spec wins. The old code is in `archive/`. Out of date here as a result: the **Collections** and **Events** concept sections, the **Author API** block (`collection(key, { shape, access })`, `field` builders, `RowOf`), the protocol list under **Plugin runtime and protocol** (`collection.query`, `collection.write`, `event`, `lifecycle.health`), the "typed SQLite columns per collection field" decision, the `EXTERNAL_R` / `EXTERNAL_RW` grant and mapping model (deferred, not dropped), and the **Current state** section. Everything else (principles, UI, themes, widgets, pages, distribution) still stands.

## Overview

Cove is a self-hosted, plugin-powered personal dashboard and workspace: one place to see live data from many services and to jot things down, configured entirely by the user. It combines a Home Assistant-style data model (integrations fill data, dashboards show it) with Notion-style pages, and it runs anywhere Docker runs.

**The problem it starts from.** Checking grades in both Infinite Campus and Canvas, and keeping up with college emails buried in a home inbox. No existing self-hosted dashboard (Homepage, Homarr, Dashy, Glance) or Notion alternative (AppFlowy, AFFiNE) covers this: dashboards target homelab services, and workspaces only hold data typed by hand.

**Principles**

- **Plugins provide function and structure; users own the look.** Plugins never set colors, fonts or sizes. Every plugin fits every theme.
- **Writing a plugin must be easy.** Svelte components plus TypeScript server code, with no hand-written API layer or serialization.
- **Capture first, sort later.** Anything can land in an inbox; plugins pick out what they understand.
- **Never silently stale.** Every data source shows when it last updated and alerts when it breaks.
- **Fast and secure by default.** Small core, each plugin in its own process, nothing exposed directly to the internet.

**Goal for the first release (MVP):** a morning dashboard that shows Infinite Campus and Canvas grades, upcoming assignments and college emails, with alerts for anything new.

**Not in the MVP:** native renderers (GPUI, LVGL, mobile), federation between Cove nodes, third-party plugin sandboxing and permissions, the AI chat, client-side navigation. These are designed for (see Later features) but not built yet.

**Hard constraints**

- Language: TypeScript for the core, shell UI and plugins.
- Runtime: Node.js 26 with **pnpm** for packages. Do not use Bun or Deno.
- No SvelteKit. Svelte + Vite only, with a hand-written server and router.
- Deployed with Docker.

## Decisions and stack

The whole system is TypeScript on Node 26, with Svelte for UI, Vite for builds and SQLite for storage, shipped as a Docker image.

| Area                | Choice                                                                                                  | Why                                                                                                                                                                                                                                                                              |
| ------------------- | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Language            | TypeScript everywhere                                                                                   | Plugins, Svelte compiler and core share one language and one set of types                                                                                                                                                                                                        |
| Runtime             | Node 26 + pnpm                                                                                          | Node strips types and runs `.ts` natively; `erasableSyntaxOnly` in tsconfig bans enums and namespaces; `node --env-file` loads `.env`; pnpm handles installs and workspaces. Nub was dropped (Dec 18): it adds nothing beyond this, and Vite+ (`vp install`) does not support it |
| Toolchain           | Vite+ (`vp`) over pnpm                                                                                  | One CLI for install, format (Oxfmt), lint (Oxlint, type-aware), type check, test (Vitest) and pack (tsdown). Config in `vite.config.ts`. Run `vp check` and `vp test`; `vp run <script>` for `package.json` scripts. Import test APIs from `vite-plus/test`                      |
| UI                  | Svelte 5 components                                                                                     | Familiar authoring model; `svelte/server` render + `hydrate` give server rendering without a framework                                                                                                                                                                           |
| Server              | Plain `node:http` + small router using `URLPattern`                                                     | Cove pages are user-created and dynamic; plugins load at runtime; file-based routing adds nothing                                                                                                                                                                                |
| Builds              | Vite + `vite-plugin-svelte` (build time only)                                                           | Official Svelte toolchain; TS, CSS, server/client builds, hot reload, programmatic `build()`                                                                                                                                                                                     |
| Storage             | SQLite via built-in `node:sqlite` (WAL mode)                                                            | No extra dependency or database container; backups are one folder                                                                                                                                                                                                                |
| Live updates        | Server-Sent Events + plain POST for actions                                                             | Built into HTTP; avoids a WebSocket dependency                                                                                                                                                                                                                                   |
| Plugin IPC          | JSON messages over a child\_process.fork IPC channel, typed with shared TS types                        | Built-in message channel with no framing code; the transport can change later (worker threads, containers) without touching plugin code; switch to protobuf only if non-TS plugins arrive                                                                                        |
| Validation          | Valibot                                                                                                 | Manifests and server-function arguments. Plugin definitions are not validated for now (plugins are audited); add later                                                                                                                                                           |
| Scraping            | Plugin-managed (for example Puppeteer in the plugin itself)                                             | Keeps core small; no core-proxied browser API for now                                                                                                                                                                                                                            |
| Plugin distribution | Plugins live in this repo; CI publishes per-plugin GitHub Releases and an `index.json` (decided Dec 19) | Contributors open a PR (review is the audit); public downloads need no token                                                                                                                                                                                                     |
| Deployment          | Docker image based on `node:26-slim`                                                                    | Stock Node; the build step outputs plain JavaScript                                                                                                                                                                                                                              |
| Repository          | One package: `src/` (core, shell, sdk, cli) with `plugins/` beside it                                   | Every plugin, first-party or contributed, lives in `plugins/<id>/` as a pnpm workspace package that depends on `cove: workspace:*`; none is shipped in the Docker image                                                                                                          |

**Rejected alternatives** (do not reintroduce without discussion)

- **Go core:** would still need Node for plugins and the Svelte compiler, meaning two runtimes and a protocol from day one. Revisit only if a small single binary becomes a hard requirement.
- **Rust + GPUI as the main UI:** GPUI's web support renders to one canvas (no accessibility, text selection or find-in-page). Kept as a possible future native renderer.
- **SvelteKit:** its build-time routing and remote functions overlap with Cove's own runtime plugin loading and `$server` codegen.
- **Bun, Deno:** ruled out by the owner.
- **Compiling plugins at install time:** would put Vite and the Svelte compiler in the runtime. Plugins are compiled at publish time instead.
- **GitHub Packages (npm):** requires an access token even to install public packages.
- **Plugins drawing their own UI natively:** plugins describe UI with core components so renderers stay swappable.
- **Dynamic `import()` of plugin code into the core:** ES modules cannot be unloaded, so plugins could not be updated, hot-reloaded or removed without restarting Cove.
- **Worker threads for plugins:** start faster and use less memory, but a native crash or out-of-memory error in one plugin can take down the core. Possible later as another transport behind the same SDK interface.
- **Registering collections at runtime (localStorage style):** shapes must be known up front for typed codegen, for matching "requested by shape" collections, and for migrations. Plugins declare collections instead.
- **Plugins started on demand:** plugins run for as long as they are enabled; this lets core read a plugin's definition at startup instead of cold-starting processes on request. Idle shutdown can be added later without changing the protocol.

## Architecture

A single Cove node serves a Svelte shell, loads prebuilt plugins, runs each plugin in its own Node process, and keeps all data in SQLite.

_Diagram: The core owns collections and secrets; plugins reach them only through it (Cove architecture · core, plugin processes)_

By design, plugins reach collections and secrets only through the core. They use the network and any browser automation directly. All plugins are audited before install for now, so there is no permission model (see Plugin runtime and protocol).

**Components**

- **Cove node (core):** HTTP server and router, page renderer, collections API (SQLite), event bus, secrets store, settings resolver, plugin manager, SSE hub.
- **Shell UI:** Cove's own Svelte app, built with Vite and shipped inside the image. Its screens (login, settings, plugin gallery, the page view) are built-in pages, written like plugin pages.
- **Plugin processes:** one Node process per enabled plugin, started at boot via child\_process.fork, talking JSON over its IPC channel to the core.
- **Renderers (clients):** the browser for the MVP. Later: GPUI desktop, mobile apps, LVGL kiosks, all speaking the same protocol.

**Request flow for `/p/home`**

1. Router matches `/p/:pageId`; session cookie is checked.
2. Core loads the page's widget list from SQLite.
3. For each widget, core resolves its settings and asks the owning plugin process to render it; the process returns an HTML string. Built-in widgets render in core, in-process.
4. Core inserts the widget HTML into the shell, adds theme CSS variables, one `<link>` per plugin stylesheet on the page, a `<script type="module">` per widget that needs hydrating, and an import map pointing `svelte` and the core components at the shell's single copy.
5. Browser shows the HTML immediately, hydrates interactive widgets one by one, and opens the SSE stream.
6. Button presses and server-function calls go to the core as POST requests, which routes them to the right plugin process; resulting state changes stream back over SSE as data for the affected widgets, and the hydrated widgets update.

## Core concepts

Everything in Cove is built from seven concepts: widgets, pages, collections, events, the inbox, themes and settings. Sources (scheduled data feeds) come later.

**Widgets.** The unit of UI on a page. Cove ships basic widgets (text, heading, to-do, image, collection views); plugins add new widget types. Each widget instance stores its plugin, widget type, settings and position, and has its own instance ID. Position is opaque JSON owned by the layout component (an index in notes mode, a grid cell in dashboard mode), so layout can grow without a schema change. A widget cannot use other widgets; shared UI goes in components. Layout pieces such as Columns are components, not widgets.

**Pages.** A page is a Svelte component, and layout is always code. Built-in pages (login, settings, plugin gallery, the page view) and plugin pages are written the same way, from core components, widgets and the plugin's own components. User-created pages are data (a stored list of widget instances) rendered by one of two built-in page types:

- **Notes mode:** widgets flow down the page like Notion; `/` opens a menu of every widget type, drag handles reorder.
- **Dashboard mode:** widgets sit on a grid with fixed sizes, for wall displays and kiosks.

Switching mode swaps which built-in page type renders the same stored widgets. Settings panels for widgets are generated from each widget's settings schema. Later, pages sync as CRDT documents (Yjs or Automerge) for multi-device editing and federation.

**Collections.** Typed tables, like Notion databases: entries share typed fields (text, number, date, select, checkbox, relation). One SQLite table per collection.

- **Identity:** a stable internal ID plus a display name. Two plugins can each create "Items" without clashing. Users never type IDs.
- **Declared by plugins, with an access mode** (`CollectionAccess`):
  - `INTERNAL_RW`: private to the plugin. Core creates it on first start; the plugin reads and writes freely; no user step. Owned by the plugin.
  - `EXTERNAL_R` / `EXTERNAL_RW`: shared with the user. In settings the user picks any collection, or creates a new one for the plugin, and maps each of the plugin's fields to one of its columns (decided Dec 19). The mapping is checked when the user saves it, and a bad mapping fails there. The plugin gets access only after that, at the declared level (read or read-write); core rejects writes on a read-only grant. A collection the user creates is owned by the user.
- **Owner:** `Collection.owner` is `string | null`: the owning plugin's id, or `null` when the user owns it (decided Dec 19, replacing the `CollectionOwner` union). Converting a collection to user-owned on uninstall sets it to `null`.
- **Fields and columns (decided Dec 19):** a field is the plugin-facing name and kind in a shape (`city: text`); a column is what is in the SQLite table. A mapping translates plugin field to column, so a plugin never sees real column names. Plugin collections are private, so users cannot add fields to them; sharing goes through user-owned collections and a mapping. (`userFields` was removed.)
- **Keys, ids and tables (decided Dec 19):** a plugin names a collection by the key it declared in `collections`; core pairs it with the calling plugin's id, so there are no handles. An `INTERNAL_RW` collection has the id `<pluginId>__<key>` (neither part may contain `__`) and its table is `c_<id>`; the `c_` prefix keeps collection tables apart from fixed tables like `secrets`. User-created collections get random ids. A registry table `collections(id, name, owner, shape)` records every collection (`UNIQUE (owner, name)`), and `collection_grants(plugin_id, collection_key, collection_id, access, mapping)` records which plugin may use which shared collection. A grant's mapping is always stored explicitly and is `NOT NULL`, so a grant cannot expose unmapped columns. A plugin's own collection has no grant row, and core builds an identity mapping from its shape.
- **Uninstall:** ask whether to delete a plugin's internal collections or convert them to user-owned.
- **Relations** between collections work like Notion relations. Any view widget (table, board, calendar, chart, gallery) can show any collection.
- **Where the types live:** `src/sdk/types.ts` defines `Collection`, `CollectionShape` and `FieldType` once. Core adds only the SQLite mapping (tables, columns, migrations).

**Events (decided Dec 19, replacing the idea of a general plugin-to-plugin bus).** Plugins talk to each other only through shared collections. When a collection changes, core sends an `event` to every other plugin that subscribed with `onChange` and can use that collection; the payload is just the changed row ids, so a subscriber reads the current state itself. Core also uses the `event` request for things that are not data (timers, "sync now"). `cove.emit` (and the `emit` message) is not implemented: nothing needs a plugin to publish to others yet, and a named event would bypass the grant and mapping model. Filters like `on('inbox.added', filter, handler)` are not built. Alerts (notifications, dashboard highlights) should become subscribers; where they are delivered is still open.

**Loop protection (decided Dec 19).** Two plugins can trigger each other (A writes `X`, B reacts and writes `Y`, A reacts and writes `X`). Three layers: a plugin is never told about its own writes; a write that sets the same values reports no change and sends no event, so most loops reach a fixed point and stop; and a circuit breaker drops delivery to a plugin that gets more than 50 events for one name in 10 seconds and logs an error. Tracking what caused each write (hop counts) was left out; add it only if accidental loops still get through.

**Inbox (quick capture).** A built-in collection for raw captures: shared links, photos, text, hotkey notes. Plugins claim items they understand (a Recipes plugin claims recipe links and fills a Recipes collection from schema.org Recipe data); unclaimed items stay as notes. Sources: mobile share sheet, PWA Web Share Target, desktop hotkey, later email.

**Themes.** Design tokens (colors, radii, fonts, spacing). The web renderer emits them as CSS variables; native renderers read them directly. Web users may add extra CSS targeting stable class names (`.cove-card`, `[data-role="muted"]`). Plugins reference semantic roles only (`title`, `muted`, `primary`, `positive`, `warning`), never raw values.

**Settings.** Four levels, resolved by core from the innermost outward: **widget instance**, then **page**, then **plugin**, then **global**, then the declared default. Each placed widget has its own settings. Plugins never see the levels: core passes one merged flat object in `lifecycle.start` (plugin level) and `render` (per instance). Plugin-wide settings are declared in `plugin.ts`; widget settings are declared in each widget's `meta`. Core stores them as `(level, scope id, key)`.

## Plugin SDK

A plugin is a folder of TypeScript server code and Svelte UI; folders decide where code runs, and a codegen step connects the UI to the server with full types. This API is the hardest thing to change later, so design it carefully.

**Folder layout**

```
grades-plugin/
  plugin.ts            # entry: id, name, secrets, settings, collections
  campus.ts            # server code: any files, any structure
  lib/
    db.ts
  shared/              # pure code usable on both sides
    types.ts
  ui/                  # Svelte UI: runs in the browser and during server rendering
    widgets/           # user-insertable, auto-registered
      Grades.svelte
    pages/             # full pages the plugin provides, auto-registered
      GradeHistory.svelte
    components/        # reusable pieces, not in the / menu
      GradeRow.svelte
```

**Entry file (`plugin.ts`)** declares the plugin's identity and what it needs. There is no permissions field. The build writes `manifest.json` (`id`, `name`, `version`, `sdk`) from it; everything else (widgets, pages, secrets, settings, collections, subscriptions) is read from the running plugin when core starts it.

```ts
export default definePlugin({
  id: 'infinite-campus',
  name: 'Infinite Campus',
  sdk: '^1.0.0',
  secrets: [
    { name: 'campus_username', label: 'Username', kind: 'text' },
    { name: 'campus_password', label: 'Password', kind: 'password' },
  ],
  settings: {},
});

// collections.ts: declared at the top level of any file, not inside definePlugin
export const grades = collection('grades', {
  shape: { class: field.text(), grade: field.text(), percent: field.number() },
  access: 'INTERNAL_RW',
});
export const tasks = collection('tasks', {
  shape: { title: field.text(), due: field.date(), done: field.checkbox() },
  access: 'EXTERNAL_RW',
});
```

**Author API (decided Dec 17; where it differs from the sketches around it, this block wins).** Authors write `import cove, { collection, field } from "cove"`. `src/sdk/sdk.ts` is the server-side SDK and runs only in the plugin process; core never imports it. The browser gets a separate SDK (`cove/ui`, Phase 3).

```ts
cove.emit(name, data)            // publish to the bus
cove.on(name, handler)           // subscribe to a bus event (top level, before core starts the plugin)
cove.log(message, level?)        // level: debug | info | warn | error, default info
cove.notify({ title, body?, level? })   // alert the user
cove.settings()                  // current merged plugin-level settings (call each time, do not cache)
cove.ui.send(name, data)         // message to every open screen
cove.definePlugin<Messages>({ pages?, secrets?, settings?, functions? })
collection(key, { shape, access })   // declare a collection; returns an object to read and write it (named export)
field.text() field.number() field.checkbox() field.date() field.select([...]) field.relation(key)   // field builders, under the named export `field`
```

- **Collections are declared with `collection(key, { shape, access })` (decided Dec 19), not inside `definePlugin`.** Like `cove.on`, it is called at the top level of any file before core starts the plugin (it throws if called after `lifecycle.start`, or twice for one key); `lifecycle.start` reports the declared collections in the definition. It returns an object, so other files import it and there is no circular import through the entry file. Methods: `get(id)`, `query({ where?, limit? })`, and, except for `EXTERNAL_R` (no write methods in the type; core still enforces it), `add(data)` (returns the new id), `set(id, data)` (creates or updates; only the listed fields change, which differs from Firestore's `setDoc`) and `remove(id)`. Row types come from the shape through the builders, so authors never write a second schema: every field reads as `T | null`, writes take any subset, and `RowOf<typeof collection>` names the row type. Valibot and JSON Schema were considered for shapes and not used: core keeps its small `{ kind }` format, and an adapter can be added in the SDK later without touching core.
- `cove.ui.send` is the only way to push to the browser; everything for the page lives under `cove.ui`. All screens get the same message (`client.message` carries `{ name, data }`, no instance or session id). The browser side is `onMessage(name, handler)` from `cove/ui`.
- Message types come from the `Messages` type parameter of `definePlugin`. To avoid circular imports, the plugin project ships a `cove.d.ts` with `declare module "cove" { interface Register { plugin: typeof plugin } }`; `ui.send` reads `Messages` from `Register` and falls back to `Record<string, Json>`.
- UI-callable server functions are registered explicitly in the `functions:` object of `definePlugin` (`{ name: async (args) => ... }`). This replaces the sketch below where any exported `query`/`command`/`form` is discovered. Core's `call` request looks the name up there (`Object.hasOwn`); an unknown name or a throw rejects the caller's promise. `$server` stubs and their types will be generated from that object. Per-function types and `instanceId` are not passed yet.
- `subscriptions` in the definition is filled from `cove.on` calls when `lifecycle.start` arrives. Authors never write it, and a `cove.on` made after startup is not reported.
- `widgets` is always `[]` until the UI build exists (Phase 3).
- **State vs settings are separate.** Settings are declared once (`SettingField` records on the plugin, each page and each widget) and drive the config modals; core resolves a key innermost-first (instance, page, plugin, global, default) and the plugin only sees the merged result. Plugin-level settings reach the plugin in `lifecycle.start` and again, as a full replacement, in the core-to-plugin `settings.update` request; `cove.settings()` returns the latest. State is free-shaped data the plugin pushes (`state.update`); core does not look inside it.
- **State is one-way.** The plugin owns it; the UI reads it reactively and changes it by calling a function, which updates state. There is no UI write path, so the plugin needs no reactivity API. The `session` scope is probably unused (all screens are identical; per-browser state belongs in localStorage) but is still in `protocol.ts` and not yet removed.
- UI code is ordinary browser code: authors may use `localStorage`, `fetch` and so on directly. All plugin UIs share one origin, so same-named localStorage keys collide; the owner decided that is the author's responsibility (no shim).

**Server code** is any file outside `ui/` and `shared/`. A file that exports `state`, `query`, `command` or `form` is a server module the UI may reach. API names follow SvelteKit remote functions so Svelte developers recognize them.

```ts
// campus.ts
export const grades = state.global<Grade[]>([]);
export const selectedClass = state.instance<string | null>(null);

export const refreshNow = command(async () => {
  const password = await secrets.get('campus_password');
  // sign in and scrape with the plugin's own browser automation (e.g. Puppeteer)
  grades.set(await scrapeGrades(password));
});
export const getHistory = query(async (cls: string) => db.history(cls));
export const addNote = form(schema, async values => {
  /* ... */
});
```

- `state.global(init)`: one value for the whole plugin. `state.instance(init)`: one per widget instance. `state.session(init)`: one per open screen.
- `query`: reads, callable repeatedly. `command`: mutations from event handlers. `form`: validated form submissions.
- Anything else exported (a db handle, helpers) never reaches the UI.
- State is declared in server code, not in widget files; a widget imports it through `$server`.

**Codegen: the `$server` module.** `cove dev` and `cove build` read the server modules and generate typed UI modules at `$server/<path>`, where the path is relative to the plugin root (`$server/campus` is `campus.ts`, `$server/lib/grades` is `lib/grades.ts`):

- state becomes a reactive value with `.set()`;
- `query`/`command`/`form` become async stubs with the same types that call the server.

**Svelte components run in the UI zone.**

```svelte
<!-- ui/widgets/Grades.svelte -->
<script module>
  export const meta = { name: "Grades", icon: "school", settings: { showPercent: toggle() } };
</script>

<script>
  import { grades, selectedClass, refreshNow } from "$server/campus";
  import GradeRow from "../components/GradeRow.svelte";
  let expanded = $state(false); // client-only state
</script>

<Card title="Grades">
  {#each grades.value as row}
    <GradeRow {row} onclick={() => selectedClass.set(row.class)} />
  {/each}
  <Button onclick={refreshNow}>Refresh</Button>
</Card>
```

`meta` (name, icon, settings) lives in each widget's own file. `icon` is optional; core shows a default.

**Rules (enforced by the build and a TS/lint plugin)**

1. Folders decide where code runs. `ui/` runs in the browser and also on the server during rendering. `shared/` must work on both sides and may not import server code, `ui/` or Node modules. Everything else is server code and may import `shared/` but not `ui/`.
2. `ui/` reaches server code only through `$server/<path>`. A direct runtime import of a server file is a build error. `import type` from anywhere is allowed.
3. Inside `ui/`: widgets cannot import other widgets; pages may import widgets and components; components cannot import widgets or pages.
4. Everything synced or passed to/from server functions must be serializable (plain data, dates, arrays, objects). Class instances or functions are build errors pointing at the offending export.
5. Browser-only APIs (`window`, `document`) go in `onMount` or an effect, because `ui/` code also runs during server rendering.
6. Plugins use core components and semantic roles, never raw colors or sizes. Raw HTML is allowed through an `<Html>` escape hatch, which marks the plugin "web only".

Errors must say what happened and how to fix it, for example: `ui/widgets/Grades.svelte imports db from lib/db.ts. ui/ can only use exported state and server functions through $server/campus.`

**Core components (MVP set):** Card, Stack, Row, Columns, Text (with roles), Stat, Table, List, Button, Toggle, TextInput, Select, DateInput, Form, Chart (line, bar, pie, from a collection or array), Markdown, Image, Badge, Html (escape hatch). Covering common needs in core keeps plugins small and portable to future native renderers. Core components are provided once, by the shell in the browser and by core in the plugin process; plugins do not bundle them.

**Forms.** Inside `<Form>`, inputs are client-local until submit. Simple client behavior is declarative props (`required`, `visible={toggleValue}`, `disabled`). Submit sends all values once to a `form` handler.

**Dependencies.** Plugin authors install packages normally (with pnpm). `cove build` bundles them into the plugin's own UI or server output. Server dependencies must be pure JS (no native addons). Heavy UI libraries are split and loaded with dynamic `import()` only when a widget renders. `svelte` and the core components are always external, provided by the shell through an import map. The build warns on large UI bundles. Plugins that scrape bring their own browser automation.

**CLI (`cove`, part of this package, never in the runtime image)**

- `cove create <name>`: scaffold the layout above with a working example widget.
- `cove dev`: run the plugin against a local Cove with hot reload, regenerate `$server` types, preview widgets in several themes.
- `cove build`: produce `manifest.json`, `server.js`, `ui/*.js`, `styles.css`, packed as `<id>-<version>.tar.gz`.

## Plugin runtime and protocol

Each enabled plugin runs in its own Node process, started at boot with child\_process.fork, and talks to the core over its built-in IPC channel.

**Process model**

- Started with child\_process.fork when Cove boots (or when the plugin is enabled); messages travel over the built-in IPC channel as JSON. Core sends `lifecycle.start` and the plugin replies with its definition. A plugin that fails to start never blocks Cove booting or page rendering.
- All plugins are trusted for now, so no permission flags are applied. Updating, hot-reloading or uninstalling kills the process and a new version starts fresh: ES modules cannot be unloaded, so plugin code is never loaded into the core with dynamic import().
- Crashed plugins are restarted after 10s, 30s, then 1 minute; if the third restart also crashes, the plugin stays `crashed` until it is started again by hand. A plugin that crashes 5 minutes or more after its last spawn gets all three restarts back. Core marks a crashed plugin's widgets with an error state, never crashing the core or page render. Per-plugin memory limit (--max-old-space-size).
- Plugins are forked with an empty environment (only `NODE_ENV`), so they never see core's master key or other env vars.
- Core manages each plugin with one `Plugin` class (`src/core/plugin.ts`), which only does communication and process management: it forks the process, does the `lifecycle.start` handshake, matches responses to requests by id with timeouts, answers the plugin's own requests through a `Handlers` object passed in by core (so it has no database dependency), re-emits each notification as an event named after its type (`log`, `notify`, `emit`, `state.update`), tracks `status`, and restarts on crash. `start()` does not throw on a failed handshake; check `status`.

**Messages: core → plugin**

- `lifecycle.start`: the keys of the granted collections and resolved plugin-level settings; the plugin replies with its definition (widgets, pages, secrets, settings, collections, subscriptions). `lifecycle.stop`, `lifecycle.health`. `settings.update`: the full merged plugin-level settings after a change.
- `render`: widget type, instance ID, resolved settings → HTML string plus initial synced state.
- `call`: invoke a `query`/`command`/`form` with arguments → result.
- `event`: a subscribed event (a collection change today; later triggers). For a change, `data` is `{ ids }`.

**Messages: plugin → core**

- `collection.query` (`collection` key, optional `where` equality filters and `limit`, default 1000) and `collection.write` (`collection` key, `upsert` rows and `remove` ids, all or nothing). There is no subscribe request: a plugin subscribes by naming the event (`collectionChangedEvent(key)` in `protocol.ts`, `collection.<key>.changed`) with `cove.on`, so core reads it from the definition's `subscriptions`. Core resolves the key for the calling plugin; writes on `EXTERNAL_R` grants are rejected. A failed request reaches the plugin as a rejected promise carrying only the error message.
- `secret.get`, `secret.set`, `secret.remove` (only the plugin's own secrets).
- `state.update` (synced state changed → core streams updates to screens), `client.message` (a `{ name, data }` message that core relays to every open screen), `emit` (publish to the bus), `notify` (alert the user), `log`. These need no reply; core re-emits each as an event on the `Plugin` object.

Every message is `{ id, type, payload }` with responses matched by `id` (the message `id`, not the widget instance ID, which travels as `instanceId` in the payload). Types are defined once in `src/sdk/`: `types.ts` (data shared everywhere, including `PluginDefinition`, what a plugin is) and `protocol.ts` (messages), used by core, SDK and codegen. Network access and browser automation are not proxied by core for now; plugins use `fetch` and Puppeteer themselves.

**Transport.** `src/sdk/protocol.ts` holds only what both sides agree on: the message types, the `Channel` interface with `CoreChannel` and `PluginChannel` aliases, and small helpers (`ok`, `fail`, `PLUGIN_NOTIFICATIONS`). Each side's implementation lives in its own file: core's end is the `Plugin` class in `src/core/plugin.ts`, and the plugin's end is `src/sdk/sdk.ts` (plain functions over `process`: `request`, `sendMessageToCore`, `onRequest`, with `definePlugin` and the other author-facing functions on top; no `connect()` object, since a plugin process has exactly one channel). The MVP transport is `child_process.fork`. Plugin authors never see the transport and must not call `process.exit()` or start their own threads.

**Trust**

- There is no permissions model for the MVP: every plugin is audited before it is installed, and no sandbox or `node --permission` flags are applied. Do not add permission fields to `plugin.ts` or the manifest yet.
- Collections are scoped by the calling plugin's id and key: a plugin can only name internal collections it declared and external ones the user granted in its settings, and only reaches the columns its mapping names. This is part of the data model, not a security boundary.
- For untrusted third-party plugins (later), add declared permissions (domains, secrets, browser), `node --permission` flags (they prevent accidents but are not a defense against malicious code), core-proxied network and browser access, and run plugin processes in a separate container with no access to `/data`.

**Plugin files on disk**

```
/data/plugins/<id>/<version>/
  manifest.json        # id, name, version, sdk
  server.js
  ui/*.js
  styles.css
```

Versioned paths make updates and rollbacks a pointer change. Cove refuses plugins whose `sdk` range is incompatible.

## Web server and rendering

The server is a plain `node:http` app with a small `URLPattern` router that renders pages from database widgets, hydrates per widget, and streams updates over SSE.

**Routes (MVP)**

- `GET /p/:pageId`: render a page (full HTML).
- `GET /settings`, `/plugins`, `/login`: shell screens.
- `POST /rpc/:pluginId/:fn`: server-function calls and actions.
- `GET /events`: SSE stream for the current session's open pages.
- `GET /assets/*`, `/plugins/:id/:version/*`: static files with long-lived cache headers (URLs are versioned or hashed).

**Rendering**

- Render each widget through its plugin process (built-in widgets in core); wrap each in `<div data-cove-widget="<instanceId>">`.
- Put page content inside one container, `<main id="page">`. Persistent UI (nav, live connection, future chat panel) goes outside it.
- `hydrateWidgets(container)` finds widgets inside an element and hydrates only those with client logic. Every widget has a cleanup step that closes its subscriptions when removed.
- Build the content area separately from the HTML shell so a partial render is a small change later.
- One copy of Svelte and of the core components served by the shell; an import map resolves plugin imports to them.
- Render errors from a plugin produce an error card for that widget only.

**Navigation.** Full page loads for the MVP. Client-side navigation (swap `#page`, `history.pushState`) and cross-document view transitions are planned for later; the structure above keeps that change small.

## Security

Security basics ship with the first server code, because no framework provides them.

**Web**

- Check the `Origin` header on every request that changes data (CSRF protection).
- Sessions in `HttpOnly`, `Secure`, `SameSite=Lax` cookies. Single user, password login for the MVP; passkeys later.
- Security headers on every response; a Content Security Policy that allows only Cove's own scripts.
- Never expose Cove directly to the internet: remote access through Tailscale or a Cloudflare Tunnel, HTTPS via a reverse proxy such as Caddy.

**Secrets**

- Encrypted at rest with a master key from a Docker secret or environment variable.
- Never sent to the browser; only the owning plugin can read its own secrets, through the core (`secret.get`/`set`/`delete`).
- Browser sign-in sessions that a plugin saves (cookies after the user signs in) are stored as secrets too.

**Containers**

- Non-root user, read-only root filesystem, one writable `/data` volume, all Linux capabilities dropped, never mount the Docker socket.

**Data and accounts**

- Respect each service's rules: no getting around a school's OAuth or email-forwarding restrictions. Sign-ins happen through a browser window the user controls.
- Plugin downloads are checked against a SHA-256 hash from the index before install; signatures (Sigstore cosign) come later.
- AI plugin (later): read access only to collections the user picks; any write, send or device action requires confirmation in the chat.

## Distribution and deployment

**Decided Dec 19:** all plugins live in this repo under `plugins/`, and contributors add or change one by opening a pull request. There is no separate plugin repo, no `cove-plugins` index repo and no npm package for authors. The Docker image ships only core and shell, with no plugins; users install plugins from the gallery. CI builds each plugin, publishes it as a GitHub Release file, and maintains `index.json`.

**Developing a plugin.** A plugin is `plugins/<id>/` with its own `package.json` (its `version` is the plugin version) and `cove: workspace:*` as a dependency, so `import cove from "cove"` resolves through pnpm's workspace link in plain node and in forked processes. `pnpm-workspace.yaml` lists `plugins/*`. The lint rule keeps plugins from importing core. A pull request must pass `vp check`, `vp test` and `cove build` for the plugin.

**Publishing a plugin**

1. A pull request that adds a plugin or raises its `version` is reviewed and merged. Review is the audit: every plugin in the repo is audited before it is listed.
2. On merge to the main branch, a GitHub Actions workflow finds each plugin whose version has no release yet, runs `cove build`, packs `<id>-<version>.tar.gz`, computes its SHA-256, and attaches both to a GitHub Release in this repo (tag `<id>-v<version>`).
3. The same workflow regenerates `index.json`: id, name, latest version, download URL, hash, SDK range. Where `index.json` is hosted is open (see Open questions).

**Installing a plugin**

1. The plugin gallery reads `index.json`.
2. The user confirms the install.
3. Cove downloads the release file (no token needed), verifies the hash, unpacks to `/data/plugins/<id>/<version>/`, starts the plugin, and registers its widgets and pages.

For local development, Cove also loads plugins from a configured folder (such as `plugins/`) without the index.

**Runtime dependencies of the Cove image**

- Built into Node: `node:http`, `node:sqlite`, `node:crypto`, `node:zlib`, `child_process`, `fetch`.
- Bundled small libraries: Svelte runtime, Valibot, a tar reader, later a passkey library.
- Put everything in `devDependencies` and bundle at build time, so the image ships one built folder, not a large `node_modules`. Only the `core` and `shell` build outputs go in the image; `cli` stays out.
- Never in the image: Vite, the Svelte compiler, the `cove` CLI, plugin libraries. Chromium for scraping plugins is not part of the MVP image (see Open questions).

**Docker Compose**

```yaml
services:
  cove:
    image: cove/cove # based on node:26-slim
    user: '1000:1000'
    read_only: true
    cap_drop: [ALL]
    volumes: ['./data:/data']
    secrets: [cove_master_key]
```

Backups are the `./data` folder: SQLite database, pages, installed plugins, encrypted secrets.

## Roadmap

Six phases lead to the milestone that matters: Phase 5, when the owner checks Cove each morning instead of three separate sites. Keep Phases 1–3 deliberately rough; spend care on the plugin SDK's shape.

1. **Core skeleton.** Server and router, page render function, theme tokens as CSS variables, single-user password login, web security basics, collections in SQLite with a simple API, settings storage and resolution, built-in widgets and pages in-process.
   - Done when: you can log in and see a page of hardcoded widgets rendered from the database.
2. **Plugin runtime.** Load plugins from a local folder, fork plugin processes at boot, JSON IPC protocol, `lifecycle.start` handshake, `query`/`command` RPC, secrets API, render widgets through plugin processes, per-widget hydration, SSE updates. First plugin: Weather (no login).
   - Done when: a Weather widget shows live data and refreshes on its own.
3. **Plugin developer tools.** `cove create`, `cove dev` with hot reload, `cove build`, `$server` codegen, clear rule-violation errors.
   - Done when: a new plugin from the template takes minutes, not hours.
4. **Sources and scraping.** Sources (scheduled values with `updatedAt`, `refreshing` and error info), change detection, sync health, saved browser sign-in sessions (stored by the plugin as secrets). Plugins: Infinite Campus, then Canvas (API token if the school allows, else a browser session driven by the plugin's own Puppeteer).
   - Done when: grades update by themselves, and Cove reports when a login expires.
5. **Daily dashboard.** College email plugin (IMAP + IDLE on a personal inbox), Grades and Assignments widgets, alerts for new grades, assignments and emails.
   - Done when: Cove replaces checking Infinite Campus, Canvas and the home inbox separately.
6. **Editing.** Page editor in notes and dashboard modes, slash menu, generated settings panels, install from GitHub Releases via the index.
   - Done when: a new page and a new plugin can be added without touching code.

**Instructions for the implementer.** Start with Phase 1. One package: `src/core`, `src/shell`, `src/sdk` (types, `definePlugin`, `state`, `query`, `command`, `form`, core components) and `src/cli`, with `plugins/` (starting with `plugins/weather`) beside `src/`. `src/sdk` must never import from `core` or `shell`. Use Vite+ (`vp install`, `vp check`, `vp test`) for packages and checks, and plain `node` (type stripping) for running TypeScript. Write tests for the protocol and the `$server` codegen. Ask before changing any decision in the Decisions table.

## Implementation status

As of Dec 19, 2026. Phase 1 is under way. Core storage for secrets and collections is finished and tested end to end: a real forked plugin can set, get and remove its own secrets, and query and write its own and granted collections, through the real `Plugin` class, `createHandlers`, `secrets.ts`, `collections.ts` and an in-memory SQLite database (`vp test`: 53 tests and 1 type-level test that only `vp check` runs; `vp check`: clean). The SDK types, the `Plugin` class and the plugin-side SDK exist. The CLI entry `src/cli/index.ts` and `serve()` in `src/core/index.ts` exist (Dec 19) and were smoke-tested with a real plugin, but there is no HTTP server yet.

**Decisions made Dec 18 and 19 (details below and in the sections they belong to):** Vite+ is the toolchain; no schema migrations in the MVP; master key from the `COVE_MASTER_KEY` env var only; typed SQLite columns per collection field; `Collection.owner` is `string | null`; `definition.ts` merged into `types.ts`; the `Register` interface in `sdk.ts` is kept; every plugin lives in `plugins/` in this repo with CI-published releases and an `index.json`; plugins and the SDK must not import core (lint rule); tests live in `tests/`, never `src/`.

**Written and checked (`vp check` is clean: format, lint, type check):**

- `src/sdk/types.ts`: core data types. Imports nothing.
- `PluginDefinition` and its parts (pages now have `settings` too; sources were removed and deferred) live at the end of `src/sdk/types.ts`. `definition.ts` was merged into it on Dec 19.
- `src/sdk/protocol.ts`: envelope, request and notification maps (including `client.message` and `settings.update`), `Channel` types, small helpers.
- `src/core/plugin.ts`: the exported `Plugin` class, written by the owner function by function: fork (`cwd` is the entry's folder, `--max-old-space-size=256`, empty env), handshake, requests in both directions, notifications as events, status, graceful stop, restart. A plugin that exits on its own stays `stopped` (decided). There is no status-change event yet (later). Pass `entry` as an absolute path.
- `src/sdk/sdk.ts`: the plugin's end. Internal: `onRequest`, `sendMessageToCore`, `request`. Public default export `cove`: `emit` (sends a message core ignores), `on`, `log`, `notify`, `settings`, `secrets.get/set/remove`, `ui.send`, `definePlugin` (answers `lifecycle.start/stop/health`, `settings.update`, `call` from `functions:`, and `event`). Named exports: `collection` (see Author API), `field` (a namespace holding the builders, so `text`, `date` and `number` never shadow an author's own names) and the `RowOf` type. Tested against a real forked plugin and the real `Plugin` class (see `tests/handlers.test.ts` and `tests/collections-handlers.test.ts`). `request` is exported so a plugin (or a test fixture) can call core directly.
- `src/sdk/shape.ts` (written by the assistant on request, Dec 19): the field builders (`text`, `number`, `checkbox`, `date`, `select`, `relation`, exposed to authors as `field.text()` and so on) and the types derived from a shape (`ShapeRow`, `ShapeInput`, `ShapeWhere`, `ReadApi`, `WriteApi`, `RowOf`). It imports only `types.ts`. `select` uses a `const` type parameter so option names stay literal; `relation`'s target is a plain key and is not checked yet. Type-level tests live in `tests/shape.test.ts` (an `it.skip` body full of `@ts-expect-error` lines, checked by `vp check`).
- `src/core/handlers.ts` (written by the assistant on request, Dec 19): `createHandlers(db, key, pluginId, onCollectionChanged?): Handlers`. Built once per plugin, so `pluginId` comes from core and a plugin can only reach its own secrets and the collections it may use (the payloads never carry a plugin id). Maps `secret.get/set/remove` to `secrets.ts` (a missing secret becomes `null`) and `collection.query/write` to `collections.ts`. An optional fourth argument, `onCollectionChanged(collectionId, writerId, ids)`, is called after a write that really changed rows; `serve()` passes the dispatcher from `events.ts`.
- `tests/handlers.test.ts` + `tests/fixtures/secrets-plugin.js`: the first tests, run with `vp test`. They fork a real plugin and drive the secret round trip through the real `Plugin` class and a real in-memory DB: round trip and missing secret, isolation between two plugins, remove, and that the stored value is ciphertext. The fixture is plain JavaScript (fork entries must be) and imports `sdk.ts`.
- `src/core/collections.ts` (written by the assistant on request, Dec 19, in the owner's style; the owner renamed some functions): `createCollectionsTables(db)`, `buildInternalCollectionId(pluginId, key)`, `buildTableName(id)`, `registerCollection(db, collection)`, `createCollectionTable(db, collection)`, `registerPluginCollections(db, pluginId, declared)` (registers and creates the plugin's `INTERNAL_RW` collections; used by the boot file), `resolveCollection(db, pluginId, key)` (returns `{ id, table, shape, access, mapping }`; grant first, else the plugin's own collection, and it throws if the mapping names a missing column), `queryCollection(db, pluginId, key, where?, limit?)` and `writeCollection(db, pluginId, key, upsert?, remove?)`. Behavior: `where` is equality only, joined with AND, and `null` matches NULL; results are ordered by `id`; the default `limit` is 1000 and an explicit limit is not capped; checkboxes are stored as 1 or 0 and returned as booleans. `writeCollection` returns `{ collectionId, changedIds }`, where only rows whose values really changed count (the update runs only `WHERE` a listed value differs, and removing a missing id changes nothing). It merges the listed fields into an existing row, generates an id when none is given, checks each value against its field kind (select options and relation targets are not checked), runs in one transaction, and rejects `EXTERNAL_R`. Lookups use `Object.hasOwn`, never `in` or plain indexing, so keys like `toString` are not treated as fields. Doxygen comments describe each function; keep them as short fragments without periods. Tests: `tests/collections.test.ts` (storage functions) and `tests/collections-handlers.test.ts` + `tests/fixtures/collections-plugin.js` (through a forked plugin). Open: grant-time mapping validation (field kind against column type) is not written, a write sends no change events, and `BEGIN` does not nest, so callers must not hold a transaction open.

- `src/core/db.ts`: `openDatabase(path)` opens `node:sqlite` and sets `journal_mode = WAL`, `foreign_keys = ON` and `busy_timeout = 5000`, then returns the handle. It creates no tables. **Decided Dec 18: no schema migrations for the MVP.** Code assumes the database is in sync with the current schema; fixed tables (`secrets`, ...) are created with `CREATE TABLE IF NOT EXISTS` at startup, and a schema change during development means deleting the dev database. Do not add `migrate` or `PRAGMA user_version` until the owner asks. Collection tables are created per plugin from declared shapes.
- `src/cli/index.ts` (written by the assistant on request, Dec 19): the entry point, run with `pnpm start` (`node src/cli/index.ts serve`). Plain `process.argv`, no dependency: `serve` runs the server, no argument or `help` prints usage, anything else prints an error and sets exit code 1. Later commands (`dev`, `build`, `create`, see Plugin SDK) are added to its `switch`. There is no `bin` entry yet.
- `src/core/index.ts` (written by the assistant on request, Dec 19): exports `serve()`, which the CLI calls. It reads `COVE_MASTER_KEY` (required) and `COVE_DATA_DIR` (default `./data`, git-ignored), calls `initializeDatabase` on `<data>/cove.db`, then starts every plugin: one folder per plugin under `<data>/plugins/`, named by its id, with the built entry at `server.js`. For each plugin it calls `printPluginOutput`, then after `lifecycle.start` it calls `registerPluginCollections` with the declared collections; `EXTERNAL_*` ones are skipped because they need a grant. SIGINT and SIGTERM stop the plugins and close the database. Smoke-tested by hand through the CLI with a plugin that declared a collection, wrote a row, logged and notified; there is no automated test for `serve` or the CLI. **Limits and open points:** the versioned `/data/plugins/<id>/<version>/` layout and `manifest.json` are not read (the folder name is the id, and a bad name throws on startup); `lifecycle.start` gets `collections: []` and `settings: {}` because grants and settings resolution do not exist yet; collections are registered after the handshake, so a plugin that touches a collection while it is still loading, before core has the definition, gets `has no collection`; `emit` and `client.message` from plugins are not handled yet; there is no HTTP server.
- `src/core/events.ts` (written by the assistant on request, Dec 19): `createCollectionEvents(db, plugins, { maxPerWindow = 50, windowMs = 10_000 })` returns `collectionChanged(collectionId, writerId, ids)`. For each running plugin other than the writer, it reads the plugin's `definition.subscriptions`, matches `collection.<key>.changed`, checks with `resolveCollection` that the plugin can use that collection (a plugin with no grant is skipped), applies the circuit breaker, then sends `event` with `{ ids }` without waiting (failures are logged). `plugins` is the live `Map` from `serve()`. Tested with real forked plugins in `tests/events.test.ts` (fixtures `collections-plugin.js` and `listener-plugin.js`): a listener is told, the writer is not, a plugin without access is not, unchanged writes and missing removals send nothing, and a flood is cut off. Not done: events are not coalesced, so a burst of writes sends one event each.
- `src/core/output.ts` (written by the assistant on request, Dec 19): `printPluginOutput(pluginId, plugin)` listens to a plugin's `log` and `notify` events and prints them tagged `[pluginId]`. Log levels map onto the console methods of the same name. **Alerts are only printed for now** (`[id] notification (level): title - body`, level defaults to `info`); where alerts are delivered is still an open question and they should become bus subscribers. Tested in `tests/output.test.ts` with a fixture plugin.
- `src/core/db.ts`: `initializeDatabase(path)` (Dec 19) opens the database and creates every fixed table (secrets, collections, grants); the boot file uses it. `openDatabase` stays the low-level opener that creates no tables, which is what most tests use. Add any new fixed table's `create...Table` call to `initializeDatabase`. Tested in `tests/db.test.ts`.
- `src/core/secrets.ts`: **done (Dec 19)**. The owner wrote `loadMasterKey`, `createSecretsTable`, `encrypt` and the first SQL themselves (the assistant's first version was deleted on Dec 18); the assistant then wrote `decrypt`, `setSecret`, `getSecret`, `deleteSecret` and `secretContext` on request, smoke-tested against an in-memory DB. Open: `key` is still passed as a parameter; the owner is considering loading it inside the file instead. Contents: `loadMasterKey()`, `createSecretsTable(db)`, `getSecret(db, key, pluginId, name)`, `setSecret(db, key, pluginId, name, value)`, `deleteSecret(db, pluginId, name)` (reached by plugins as `secret.remove`), with private `encrypt`/`decrypt`. Table `secrets(plugin_id, name, value BLOB)`, `PRIMARY KEY (plugin_id, name)`, `STRICT`. Values are AES-256-GCM encrypted (`iv | tag | ciphertext`); `JSON.stringify([pluginId, name])` is bound as AAD so a copied row fails to decrypt. Read the file before editing; do not write into it unless asked. Reached by plugins through `createHandlers` (tested); no boot file calls `createSecretsTable` or `loadMasterKey` yet.

**Done on the plugin side (Dec 19):** `cove.secrets` and `collection(...)` objects are thin wrappers over `request(...)`, and the test fixtures use them. The fixture `tests/fixtures/collections-plugin.js` declares its own collections, and the test registers them the way core's boot will (from `plugin.definition.collections`).

**Not started, plugin side:** `state.set` (sends `state.update`), `render` and widgets.

**Not started, core side:** `cove.emit` and event filters (collection change events are done), grant-time mapping validation for the settings flow, handling `client.message`, a plugin manager that scans plugin folders and starts each one, the `/rpc/:pluginId/:fn` route that sends `call`, sending `settings.update` on change, and all of Phase 1 (HTTP server, router, SQLite, login, theme, settings storage, built-in widgets and pages).

**Not started, UI side (Phase 3):** the `$server` codegen, the `cove/ui` browser SDK (`rpc`, `onMessage`, read-only reactive `state`), the build, widgets, pages and server rendering, `plugins/weather`. Open decision there: server rendering at all, or client-only widgets (browser APIs like `localStorage` break SSR unless used in `onMount`).

**Suggested order:**

Revised Dec 18: core storage first, because the plugin-side wrappers (`secrets`, collections, `state.set`) are thin `request(...)` calls that cannot be tested end to end until core answers them.

1. Core side storage (done Dec 19): `db.ts`, `secrets.ts` (encrypted with AES-256-GCM, scoped by plugin id; **decided Dec 18:** master key from the `COVE_MASTER_KEY` env var only, base64 of 32 bytes; a Docker secret file fallback can be added later) and `collections.ts`. **Decided Dec 18: typed SQLite columns, one per field** (not JSON per entry). All tables `STRICT` with `id TEXT PRIMARY KEY`. Mapping: text → TEXT, number → REAL, date → TEXT (ISO), checkbox → INTEGER 0/1, select → TEXT, relation → TEXT (target row id). Table and column names are validated against `^[a-z][a-z0-9_]*$` and quoted; values always use bound parameters. On start, `createCollectionTable` adds columns missing from the table (`ALTER TABLE ADD COLUMN`); removed or retyped fields still mean deleting the dev database.
2. Plugin side: `secrets` and `collections` (done Dec 19), then `state.set`.
   Smaller open items: whether `key` stays a parameter of the secrets functions or is loaded inside `secrets.ts` (options discussed: load and cache it in the module, keep passing it, or a `createSecrets(db, key)` closure); the versioned plugin layout and manifest for the boot file; and workspace setup for `plugins/` (see Open questions).
3. Core side: event bus and plugin manager, so a plugin does something end to end. (The first test, a secret round trip through a forked plugin, exists in `tests/handlers.test.ts`.)
4. `plugins/weather` against the SDK, then the rest of Phase 1 in `src/core`, then Phase 2 wiring `Plugin` into page render.

**Working notes for the next session**

- The owner prefers to settle a design in conversation before code is written, and asks for code explicitly ("write X"). Early on they said not to write anything; do not assume permission to write files.
- Prefer few types, plain functions and small files. The owner pushed back on extra types, wrapper layers and indirection several times (`connect()`, `PluginOptions`, `PluginError`, a `source` abstraction). Ask before adding structure.
- Use "widget", not "block". A widget `type` is the kind (`"grades"`); `instanceId` is one placed widget. The message envelope `id` is a different thing.
- The owner decided against permissions, sources, core-proxied http/browser, and on-demand plugin start for the MVP. Do not reintroduce them without asking.
- Plain `node` runs `.ts` files by stripping types, so it cannot run `enum`, `namespace` or constructor parameter properties; `erasableSyntaxOnly` makes `tsc` reject them. Relative imports need the `.ts` extension. Plugin `entry` files given to `fork` must be plain JavaScript.
- Vite+ is in place (Dec 18). The `start` script (`node src/cli/index.ts serve`) and `pack.entry` point at `src/cli/index.ts`.
- Aliases (Dec 19): `cove` is the server SDK (`src/sdk/sdk.ts`) and `core/*` is `src/core/*`. They are declared twice and must stay in sync: `paths` in `tsconfig.json` (type check) and `resolve.alias` in `vite.config.ts` (Vitest and Vite, written as anchored regexes so `cove/ui` is not rewritten). Plain `node` and forked plugin processes read neither, so fixtures still use relative imports. `cove/ui` (browser SDK) is added when that file exists, and tests for it need a browser-like environment.
- **Plugins and the SDK must not import core.** Enforced by a lint rule (`no-restricted-imports`, a `lint.overrides` entry in `vite.config.ts`) on `plugins/**`, `tests/fixtures/**` and `src/sdk/**`; it rejects any import path with a `core` segment (the `core/` alias or a relative path). It is a guardrail, not a security boundary: real isolation is the separate process, and `cove build` should later bundle plugins with no way to resolve core. Tests are not covered (they import core on purpose).
- Tests and test fixtures go in the top-level `tests/` directory, mirroring what they test, never under `src/`. Import code under test with `../src/...`; run with `vp test`.
- Collections are hand-written on `node:sqlite` for the MVP, not an ORM or query builder. Drizzle has an official `node:sqlite` driver but assumes compile-time schemas; Kysely fits dynamic tables but its `node:sqlite` dialects are community packages of unchecked maintenance. Revisit Kysely if queries grow beyond equality filters (sorting, ranges, relation joins).
- Other settled answers from Dec 19: one database connection is opened once and passed around (a second connection would not inherit `foreign_keys` or `busy_timeout`, and `:memory:` connections do not share data); the plugin SDK is inlined into each plugin's bundle by `cove build`, not shared, because the saving is a few KB and sharing would couple installed plugins to core's SDK version; `Row.id` stays optional (absent when a plugin writes a new row, present on reads).
- Naming: the owner prefers full names (`openDatabase`, not `openDb`). Use "field" for the plugin-facing name and "column" for the SQLite table, and keep the two apart. `src/core/db.ts` was written by the assistant on request ("write it"); the owner still decides the next file's approach first.
- Since Dec 17 the owner writes `src/core/plugin.ts` themselves (and renames things in `sdk.ts`); read the file before editing. Do not write into their files unless asked. Steps should be numbered and explicit, not quiz-style. On macOS use `sed -i ''`.

## Later features

These are designed for but not built in the MVP; the MVP must not block them.

- **Sources:** a state value plus freshness info (`updatedAt`, `refreshing`, last error) and a refresh schedule with quiet hours and triggers. Likely a thin helper over `state.global` that runs its timer inside the plugin process and reports status to core for alerts; core-side scheduling, change-detection events and sleeping plugins can follow. "Never silently stale" depends on this.
- **Quick capture and sharing:** inbox collection, mobile share target, PWA Web Share Target, desktop hotkey.
- **Recipes plugin:** listens for shared links, fills a Recipes collection from schema.org Recipe data, recipe widget with servings scaling.
- **College tracker:** Colleges collection linked to the email inbox; deadlines pulled from emails.
- **AI chat widget:** Cove exposes collections, pages and plugin actions as tools through an MCP server; a Memories collection the user can edit; local (Ollama) or cloud model per widget; confirmation before any write.
- **Receive-only mail server:** SMTP inbound via a relay (Cloudflare Email Routing, Mailgun, Postmark) or a self-hosted listener; IMAP remains the default.
- **GitCMS plugin:** schema-defined collections of files in a git repo, generated forms, commit and push on save, conflict check before writing.
- **Home automation plugin:** Devices and Rooms collections, actions callable with confirmation.
- **Renderers:** mobile apps rendering core components as SwiftUI / Jetpack Compose (or one cross-platform renderer), client logic in an embedded JS engine, `<Html>` widgets in a WebView; GPUI desktop; LVGL kiosks as thin view-only clients whose client logic runs in the plugin process.
- **Federation:** a Cove node offers its widgets and data to a parent node over the same protocol; pages sync as CRDTs.
- **Third-party plugins:** declared permissions (domains, secrets, browser) checked by core, sandbox containers, permission prompts on install and update, signed releases, "Works everywhere" vs "Web only" badges.
- **Core-proxied network and browser access:** `http.fetch` and browser messages through core, with a shared browser container, if plugins need it.
- **Validation of plugin definitions** with Valibot when plugins stop being audited.
- **Templates:** bundles of plugins + pages (Student, Smart home).
- **Client-side navigation** and passkeys.
- **Go plugins** for data-only integrations, over the same protocol (would justify switching IPC to protobuf).

## Open questions

- Where is `index.json` hosted? Options: GitHub Pages, a file on a dedicated branch served through `raw.githubusercontent.com`, or a release asset on a fixed tag. Needs to be a public URL that needs no token, and CI must be able to update it.
- Is a plugin's release triggered by a version bump on merge (current plan), or by a manually pushed tag?
- Setting up the workspace: `pnpm-workspace.yaml` (`plugins/*`) and a root `package.json` `exports` entry for `"."` pointing at the SDK are not done yet.
- Does the school allow Canvas personal access tokens for students? If not, Canvas uses a browser session like Infinite Campus.
- Does Infinite Campus allow notifications to a personal email address? Is external forwarding allowed from the school Gmail account? Do not get around either restriction.
- Is a small single binary ever a hard requirement? If yes, revisit a Go core.
- Where does Chromium run for plugins that scrape with their own Puppeteer, now that there is no browser container? Decide before Phase 4.
- Notes mode: can a user place widgets side by side? Layout is code and positions are opaque JSON, so this depends on how the built-in notes page is written.
- Can a page override any plugin setting key, or only Cove-defined keys (timezone, locale, units)? Current default: any plugin key.
- Authoring syntax for collection shapes and settings: SDK helpers (`field.text()`, `toggle()`) or Valibot schemas converted to plain data inside the plugin process.
- How the UI side reads instance and page settings (plugin-level settings are `cove.settings()`; the `render` payload carries instance settings).
- Without sources, a plugin that refreshes on its own timer reports nothing when a refresh fails, so data can go silently stale. Acceptable until Phase 4; decide how failures are surfaced.
- How the build generates the plugin's `server.js` entry so that `plugin.ts` and the server modules are all imported and their top-level code runs.
- Whether to remove the `session` scope from `state.update` and `sessionId` from `call`, and how long instance state persists after a widget is removed.
- Which CRDT library for pages (Yjs vs Automerge), and whether Phase 6 needs it or can use last-write-wins.
- Where alerts are delivered: browser notifications, a self-hosted push service such as ntfy, or the future mobile app.
