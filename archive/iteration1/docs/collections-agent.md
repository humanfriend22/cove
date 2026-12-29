# Collections: decisions so far

Summary of the design discussed with Claude. The user's own write-up is `docs/collections.md`. Where the two differ, this file records what was decided later.

## Terms

- **Collection**: a table of records. Fields are columns, records are rows.
- **Plugin**: a package and one process. It can export Integrations, pages, widgets and components.
- **Integration**: what a plugin exports to put data into collections (for example Canvas). It has settings, secrets, lifecycle and `call` functions. The user can add the same integration more than once (two Canvas accounts, Docker on two hosts). Each one added is an instance, with its own settings, secrets and bindings. A plugin's instances run in its one process and can share code and talk to each other.
- **Widget**: what a plugin exports to show data on a page. It has its own settings, some of which point at collections or at an instance of an integration. A widget consumes data and does not introduce new data by itself.
- **Binding**: a link from a setting to a user collection, with a field mapping.
- **Id**: the id a plugin uses for a record, usually the one the outside service gave it (a Docker container id, a Google task id). A record's `id`.
- **Cove id**: the Cove-generated UUID of a row in a user-owned collection. A record's `coveId`. Plugins rarely need it.

## Collections

- Each collection has a **generated id** and an editable **label**. The SQL table is named from the id.
- Each field has a **stable name** (the SQL column, never changed) and an editable **label**. Renaming a label never breaks a mapping.
- A collection's **namespace** is `(plugin, instance, key)`. Different plugins and instances can use the same key without clashing. User-created collections have no plugin or instance.
- Field types today: `text`, `number`, `date`, `boolean`, `select`. Any field can be `null`. Omitted fields on a new record are `null`.
- Every record has an `id`, the plugin's own. Rows in user-owned collections also have a Cove-generated UUID, the `coveId`; in an internal collection the plugin's id is the only id. Each instance that is bound to a collection also gets a hidden column in that collection's table, `cove_<instance>_id`. The `cove_` prefix is reserved, so a field cannot use it. Hidden columns are never part of the shape and are never sent to plugins, except an instance's own.

## Two kinds of collection

|                 | Internal                                       | User-owned                                       |
| --------------- | ---------------------------------------------- | ------------------------------------------------ |
| Created by      | a plugin or one of its instances, as needed    | the user                                         |
| Used by         | its creator's backend code only                | any Integration, widget or page through bindings |
| Shape edited by | its creator, by changing the shape it declares | the user, in the UI                              |
| Visible to      | the user, on the global collections page       | the user                                         |

A plugin-level internal collection has no instance in its namespace, so all of that plugin's instances can share it. An instance-level one is private to that instance.

Bindings can only point at user-owned collections. To combine data from several Integrations, the user maps each of them onto one collection.

**Internal collections are strictly internal.** Only the creating plugin's backend code can read or write them. Widgets, pages, other plugins and bindings cannot. The user can still see them on the global collections page.

**Which kind to use:**

- **Internal:** plumbing the user should not build on, such as caches, sync cursors and state.
- **User-owned (through a `collection` setting):** data meant to be shown or combined, such as stats, containers or events. At install the user can create a matching collection in one click, so the Integration works immediately, and a widget or a second Integration (Podman next to Docker) binds to the same collection later.
- **No collection at all:** data a widget can fetch on demand through its plugin backend, such as a weather API call.

Data stored internally that later needs sharing would have to be converted: each row's id moves into the hidden column and the row gets a Cove UUID. Plugins never see Cove ids for these, so core could do it as a one-time migration. Not planned.

## Changing a shape

The same rules apply to both kinds, whoever makes the change. Nothing is deleted: a column that a change would drop, retype or null is **archived**.

- **Adding a field** adds a column. Existing records read `null` for it.
- **Removing a field** archives its column.
- **Changing a field's type** archives the old column and adds a new column of the new type, filled with converted values.
- **Removing a `select` option** archives the old column and adds a new one that keeps the values still valid and sets the others to `null`.

The declared shape is the source of truth, as in Notion. It replaces the earlier `shape_conflict` error.

**Conversion rule.** Core converts values in SQL with a function it registers on the database, `cove_cast(value, field)`, where `field` is the new field definition as JSON. A retype is one statement: `UPDATE t SET new_col = cove_cast(old_col, '<new field json>')`. The function lives in `src/core/db.ts` (`cast`) and is registered in `initializeDatabase`. It is a plain function, not a Valibot schema: each rule is one small check, and a failed conversion is just `null`, with no error to report. A benchmark showed the plain version about 6 to 8 times faster than a Valibot version with identical results, but speed was not the reason to prefer it. It is shorter and simpler.

The stored value is always `string | number | null`, because STRICT columns only hold TEXT (text, date, select), REAL (number) and INTEGER (boolean, as `1` or `0`). `null` always stays `null`.

| To        | Rule                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------ |
| `text`    | the text form (`5` becomes `"5"`)                                                                      |
| `number`  | a finite number; a blank string, `"abc"` or `"Infinity"` becomes `null`                                |
| `boolean` | a number: `0` is `0`, any other is `1`; a string: `"1"` or `"true"` is `1`, `"0"` or `"false"` is `0`; any other string is `null` |
| `date`    | a valid ISO date or timestamp (`isISODate`, using `Temporal`), otherwise `null`                        |
| `select`  | the text of the value if it is one of the options, otherwise `null`                                    |

Known limits, to fix when core step 2 passes the old field to `cast` as well:

- Boolean to text gives `"1"` and `"0"`, not `"true"` and `"false"`, because `cast` only sees the stored `1` and cannot tell a boolean from a number.
- String matching for booleans is case sensitive: `"TRUE"` becomes `null`.

## Archived fields

An archived column is renamed to `cove_archive_<id>`, where `<id>` is the id of its row in the `archived_fields` table. The `cove_` prefix means it is ignored by reads, writes and field lists, like the other hidden columns. It keeps its original type and all its values.

`archived_fields` is a plain core table, one row per archived column:

- the row's `id` (the column is `cove_archive_<id>`), the collection and the field's original name
- the old field definition and the new one (none if dropped); together they say why it was archived
- the plugin version that did it (none for a change the user made), and when

Archived columns are read-only. They are visible only to the user (an "archived fields" screen, later) and to an integration's `migrate` hook through `ctx.raw`. They stay until `dropArchived` or the user deletes them. Nothing purges them automatically.

## Opening a collection

`collection(key, shape)` does no I/O and returns the collection, typed from the shape. Its methods do not work until the author calls `await open()`.

`open()` applies the declared shape (see Changing a shape) and returns nothing. It is idempotent, and a failed open can be retried. Calling a method before `open()` has completed rejects with `not_opened`, and a read-only `opened` property reports the state. The same process cannot open one key with two different shapes, which also protects collections shared by a plugin's integrations.

## Updating plugins

An update replaces the plugin's files. Data does not live there: it is in core, found by name. These names are permanent identities: the plugin id, the integration key, setting names, collection keys and field names.

- **Collections** migrate on their own when `open()` applies the new shape. Dropped and retyped columns are archived.
- **Settings** are checked against the new schema. A new required setting makes the instance "needs setup". A removed setting is dropped.
- **An instance whose integration the plugin no longer exports** shows as missing. It is not deleted.

Most releases need nothing else. For data changes the shape cannot express (a renamed field, a split field), an integration can define `migrate(ctx)`:

- It runs once per instance, after an update and before `start`, when the stored version differs from the code's. A new instance does not run it.
- `ctx.previousVersion` says where the instance is coming from. The author branches on it. A jump from version 1 to 3 needs nothing special: the author handles any previous version.
- Inside `migrate` the author calls `open()` to apply the new shape, which archives the old columns. `ctx.raw(key)` then gives an untyped handle whose records include the archived columns (`Record<string, unknown>`). Archived columns are read-only: the author reads them, writes the data into the new fields through the normal handle, and calls `dropArchived` when finished. `ctx.raw` exists only inside `migrate`.
- If `migrate` throws, the instance gets an error status and does not start. Other instances are unaffected. It retries on the next restart, so migrations should be safe to run twice.
- Downgrades are not supported.

## Bindings

An Integration or widget declares a `collection` setting: the fields it wants (name and type) and which are required.

1. The user picks a collection.
2. Each requested field is shown with a dropdown of the compatible fields in that collection. A value can be hardcoded instead of mapped.
3. That is all a binding is: a field-to-field mapping. There are no permissions. Anyone with a binding to a collection can read, write and delete its records.

**Type rules:** a field maps only to a field of the same type. For `select`, the target may have more options. A value outside the Integration's options reads as `null`. An Integration can write only values that are valid in the target, so an option it uses that the target lacks is rejected.

**Unmapped fields:** an optional field reads `null`. A write to it is dropped silently, with no error: the other fields in the same write are saved. An error would force every Integration to check which optional fields are mapped before each write, and reads already behave the same way. A required field leaves the binding incomplete, so the instance is not ready.

**Broken mappings.** Before the user saves a change that would break one, Cove lists what breaks and asks them to confirm. When an instance starts, core re-checks its mappings. The setting shows an error, and the instance gets `collection_unmapped` instead of writing bad data.

**The author's view.** Settings are validated by core and the author cannot reject them. A `collection` setting arrives as a `Collection` handle already tied to its binding. An optional `collection` setting the user did not set up is `null`, and a required one never gets this far because the instance does not start. The author uses their own field names and never sees the mapping.

## Writing rules

- A write sets the listed fields. Unlisted fields are kept. `null` clears a field. A new record's unlisted fields are `null`.
- A write that changes nothing is not reported. This stops sync loops: a value echoed back by an external service changes nothing, so it goes no further.
- A change is reported to every subscriber except the one that wrote it.
- Deletes are permanent, so an Integration should delete only records it knows: a sweep like "delete everything not in the external service" must be limited to records this instance has an id for.

## Record ids

Plugins use their **own ids** and never build or store Cove ids. A Home Assistant plugin writes `light.kitchen` and reads `light.kitchen`.

```ts
await lights.set('light.kitchen', { on: true }); // finds the row by my id, or creates the row
await lights.get('light.kitchen');
await lights.remove('light.kitchen');
```

How core stores the plugin's id depends on the kind of collection. The plugin's code is the same either way.

- **Internal collection** (private to the plugin or instance): the plugin's id is the row's `id`. Nothing else writes there, so nothing can collide, and no hidden columns are added. There is no `coveId`. A plugin-level collection shared by several instances must keep its ids unique across them, so an instance-level collection is the safe choice.
- **User-owned collection** (bound by Integrations): the row keeps a Cove UUID (`coveId`), and core stores the plugin's id in the instance's hidden `cove_<instance>_id` column. A row this instance has no id for (made by the user or another Integration) has `NULL` there, and is not visible to this instance. Several Integrations can use the same ids (Docker and Podman both having `abc123`) without clashing.

- `set(id, values)`, `get(id)` and `remove(id)` address rows by the plugin's id. `set` creates the row if there is none for that id.
- `add(values)` is `set` with an id core generates (a UUID). It returns the id, and in a user-owned collection core stores it in the instance's hidden column, so the instance can see the row. Use it for data the service has no id for (a log, a locally made item).
- Records from `query` carry `id`, plus `coveId` in a user-owned collection. In a user-owned collection `query` returns only rows this instance has an id for.
- Another instance's hidden columns are never visible.

## Shared and distinct data

Core does not treat these differently.

- **Distinct:** assignments from Canvas and from other Integrations are separate records in `assignments`. Each Integration calls `set(itsOwnId, ...)`, which creates its own row.
- **Shared:** one task mirrored between Google Tasks and Todoist as a single row needs row links, which are deferred. For now a mirroring Integration keeps its own map of its id to the Cove id in an internal collection.

## Deleting

- Deleting a **collection** (a plugin's `delete()`, a deleted instance or plugin, or the user) moves it to `archived_collections`. Core and plugins no longer see it. Only the user can delete it permanently. A binding to it becomes unmapped.
- Deleting a **record** is permanent.
- Data an instance wrote into user collections stays when the instance is deleted.

## Who reaches collections

| Actor                     | Reaches                                                           | Through          |
| ------------------------- | ----------------------------------------------------------------- | ---------------- |
| Integration instance      | its internal collections, and user collections it has bindings to | its mappings     |
| Widget                    | user collections it has bindings to                               | its mappings     |
| User (browser, later MCP) | any user-owned collection                                         | directly, no map |

There are no permissions beyond having a binding. An MCP client acts as the user and sees what the user sees.

## Widgets

A widget is exported by a plugin and placed on a page by the user. Its behavior comes from its settings, and each setting has a kind:

- **`collection`**: a binding to a user collection, with a field mapping (see Bindings). A widget can have several, such as a kanban with three collections. A widget can also read the bound collection's real shape, for things like a group-by dropdown.
- **`integration`**: a pointer to one instance of a named integration, for example `{ type: 'integration', integration: 'canvas' }`. When the user adds the widget, they pick which instance (which Canvas account).
- **Plain settings**: text, number, select and so on, such as a title or a refresh interval.

A widget's meta lists the integrations it was made for. The gallery uses this to filter and group widgets.

```
Canvas status widget
  assignments: collection   (a user collection, mapped)
  canvas:      integration  (which Canvas instance)
  title:       text
```

**Reading and calling.** The widget reads its stored data from its `collection` settings. For live or on-demand data (a grade right now, a refresh button) it calls the integration's `call` functions through its `integration` setting, and core routes the call to that instance. Core routes a call only when the widget's own settings point at that instance, so a widget cannot call an instance it is not connected to.

**Which to use.** Prefer `collection` for stored data, because the widget then works with anything that writes to that collection (a graph bound to `container-stats` works with Docker today and Podman tomorrow). Use `integration` only for live data and actions. A widget that fetches everything through its plugin backend, such as a weather API, needs no collection at all.

Widgets act as the user: valid options are enforced on every write, and they do not introduce data by themselves.

## Secrets

Secrets are stored apart from the data, in `secrets.db`, a separate file from `cove.db`. Values are encrypted. Two kinds:

- **Setting secret** (user-owned): a setting of type `secret` (an API key, a password). The user enters it in the instance's settings form. The plugin reads it from `ctx.settings` at `start` and cannot change it. The UI is write-only: it shows "set" and a replace button.
- **Internal secret** (plugin-owned): created by the plugin at runtime, for example a refreshed OAuth token. The plugin uses `ctx.secrets.get(name)`, `ctx.secrets.set(name, value)` and `ctx.secrets.delete(name)`. It never appears in a form or the UI, and no widget or binding can reach it. Setting and internal names live apart, so they cannot collide.

How it is stored:

- Keyed by instance id, kind and name. The `integrations` row in `cove.db` holds no secret, only whether each setting secret is set.
- Wiping secrets means deleting `secrets.db`. Instances missing a required setting secret become "needs setup". Core does not know about internal secrets, so a plugin that finds one gone handles it itself.
- The master key comes from `COVE_SECRET_KEY` if set, otherwise from `secrets.key` next to the databases (generated on first run, mode 0600). It is never stored inside `secrets.db`. Losing the key makes stored secrets unreadable.
- A secret goes from core to the plugin process only. Widgets and pages never receive one.
- `ctx.settings` is read at `start`. If the user changes a setting secret while the instance runs, the plugin keeps the old value until it is restarted. An Integration that cannot pick up the change can tell the user to restart the plugin. Core does not restart it.
- Core never logs setting values.
- Deleting an instance removes its row first and its secrets second. A leftover secret is harmless, and a startup sweep removes orphans.

## UI

- A drag-and-drop of data happens inside one widget (a card between columns, an event to another day). A drop is an ordinary write, so core enforces valid options. There is no widget-to-widget drag.
- A widget chooses its collection inputs: several collections, or one collection with a `select` field to group by. It can read the bound collection's real shape.
- Moving a record between collections is a write to the target followed by a delete from the source. There is no cross-collection transaction.
- Dragging widgets around a page changes layout only, not data.
- Manual ordering inside a list needs a position field and `order` in `query`. Deferred.
- Agent-rendered UI is the plugin's job. The plugin defines its own declarative format.

## Status

Updated 2026-12-23. There are no tests for now: the old ones are in `archive/tests/` and will be rewritten once the design settles. `vp check` is the only gate.

**Plugin SDK (`src/sdk/`): done, except what is under Deferred.**

- `index.ts` re-exports the plugin-facing API. `plugin.ts` has `definePlugin`, `Context`, `Integration` and the setting types (`ctx.settings` is typed from the declared settings). `collection.ts` has `Collection`. `secrets.ts` has `ctx.secrets`. `transport.ts` has `request`, `notify` and the message listener. `types.ts` has the data types core also imports. `errors.ts` has `CoveError` and its codes. `protocol.ts` has the messages.
- `Collection`: `open()` (idempotent, retryable, subscribes), `opened`, `not_opened`, `add`, `set`, `get`, `remove`, `query`, `on('change')`. Records are `{ id, coveId? }`.
- Instance ids ride on the message, not the payload. One process runs many instances, and handles are scoped by instance.
- `definePlugin` announces integrations with `plugin.ready` and exits if that fails. It dispatches `lifecycle.start`, `lifecycle.migrate`, `lifecycle.stop` and `call` by instance id. A failed `start` or `migrate` drops that instance's handles.
- A collection setting arrives from core as a boolean (set up or not). The SDK turns `true` into a handle and `false` into `null`.

**Core (`src/core/`).** `collections.ts` is the storage layer: `openCollection` returns a `Collection` (`write`, `delete`, `get`, `query`); `bindInstance` and `unbindInstance` manage hidden columns. It throws `CoveError`. `db.ts` has `initializeDatabase`, `transaction`, `quote`, `random` and the `Row` type. `db.ts` also has `cast` and `isISODate` (see Changing a shape). Still to do, in this order:

1. ~~`openCollection` takes a scope `(plugin, instance)`, returns a generated id, and gets a `findCollection` companion.~~ Done: the id is the table name (`c_` plus 16 hex characters), the registry is `collections(id, plugin, instance, key, label, shape)`, and uniqueness is a unique index on `(plugin, COALESCE(instance, ''), key)`.
2. ~~`openCollection` migrates instead of throwing `shape_conflict`.~~ Done: `migrateTable` compares the stored and new shapes, dropped columns are archived, retyped columns and `select` columns that lost an option are archived and refilled with `cove_cast`, and it all runs in the same transaction as the shape update. It needs a database from `initializeDatabase`. `version` in `archived_fields` stays NULL, since nothing supplies a plugin version yet.
3. ~~Registry changes: `collections`, `archived_collections` and `archived_fields`, with `(plugin, instance, key)` unique.~~ Done: the tables exist. `plugin` and `instance` are NULL for user-created collections. Nothing writes the two archive tables yet.
4. ~~A hidden `cove_<instance>_id` column.~~ Done in storage: `bindInstance` and `unbindInstance` add and drop it, and a `Collection` constructed with an `instance` addresses rows by it. The `cove_` prefix is rejected in shapes. Nothing calls bind or unbind yet, and change ids are the writer's own, so events for user collections still need translating for each subscriber.
5. ~~The `integrations` table and instance lifecycle.~~ Done: `plugin.ts` runs one process (handshake on `plugin.ready`, requests both ways, restarts) and only accepts an `instanceId` it was handed. `integrations.ts` has `createInstance`, `startInstance`, `stopInstance` and `runPlugin`. Instance status is kept in memory. Secret and collection settings cannot be set up until steps 6 and 7, `version` stays NULL, and no `data.*`, `collection.*` or `secret.*` request is handled yet.
6. Bindings and mapping translation, including `collection_unmapped`.
7. `secrets.db` with the master key, and the `secret.*` messages.
8. Plugin updates: `migrate`, "needs setup" and "missing" statuses.
9. The transport that ties the protocol to all of the above.

## Deferred

- Field `default`, so fields stop being `T | null`.
- Record trash and undo.
- Restoring archived collections.
- An archived-fields screen, and any automatic purge of archived columns.
- Versioned migration steps run in order by core, and `renamedFrom` on fields. Add them if authors keep losing data to renames.
- Views (filter, sort, group) and `query` with `where` and `order`.
- More field kinds (`url`, `multiselect`, files, timestamps, relations).
- Cross-collection `transfer`.
- Permissions: read-only bindings, field locks, row ownership. Removed for now because anyone with a binding can edit.
- `ctx.raw(key)` in `migrate`: read-only access to a collection including archived columns. Add it with the core migration work.
- Status messages: a protocol message a plugin sends to report its instance's state (for example "re-authorize" after a lost token).
- Row links: `link(coveId, id)` and `query({ linked })`, for sharing one row between several Integrations.
- Indexes. First candidate: a unique index on each `cove_<instance>_id`. It makes lookups fast and prevents duplicate ids. Dropping such a column needs its index dropped first.
- Building `SELECT` from the shape's columns instead of `SELECT *`.
- MCP transport.
- Inbound events: webhook endpoints per instance, websockets and MQTT. v1 integrations poll or open their own outbound connections.

## Open questions

- **Scheduling.** Does core run polling for an integration, or does each integration run its own timers? Leaning to the integration, since the plugin is a long-running process.
- **An Integrations section.** The doc covers integrations only through settings, bindings, lifecycle and updates. A definition section (settings kinds, secrets, `call` functions, status) is still to write.
- **Addressing a row by Cove id.** A plain string is the plugin's id. A `{ coveId }` form (`get({ coveId })`) would address a row by Cove id, for editing rows another integration made. Not decided.
