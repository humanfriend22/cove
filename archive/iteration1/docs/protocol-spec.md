# Cove protocol and data spec (v2)

Dec 20, 2026. Replaces the protocol and collections code now in `archive/src/`. Design context stays in `docs/handoff.md`; where the two disagree, this file wins for the protocol and data layers.

## Status

| Piece                                                                             | State                                                                       |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `src/sdk/protocol.ts` (catalogs and derived message types)                        | written                                                                     |
| `src/sdk/index.ts`: `request`, the message listener, `Collection`, `collection()` | written, checked against a fake core                                        |
| `Collection.delete()`, `Collection.all()`, `where` and `order` in `query`         | specified here, not written (`collection.delete` is already in the catalog) |
| `definePlugin`, `call` functions, lifecycle hooks                                 | not written                                                                 |
| `Peer` (layer 1), host (layer 2), store and core handlers (layer 4), secrets port | not written                                                                 |
| Tests in `tests/`                                                                 | not written                                                                 |

Where this file describes something in the "not written" rows, it is the plan, not the code.

## Why a rewrite

- `plugin.ts` and `sdk.ts` each re-implement the same RPC machinery (pending map, id correlation, timeouts, ok/fail, handler lookup).
- The notification list (`PLUGIN_NOTIFICATIONS`) is hand-maintained beside the message types, so the two can drift.
- Collections were tangled with cross-plugin grants and a field-to-column `mapping` indirection (about 350 lines) for something no plugin uses yet. The per-collection table model stays; the grants and mapping go.
- Five parallel tables keyed on field kind (`FieldType`, `VALUE_TYPES`, `COLUMN_TYPES`, `FieldValue`, `buildSQLValue`).
- "End-to-end types" were casts in the SDK (`as ShapeRow<Shape>`, `as never`). Core validated again by hand.

## Goals

- One RPC implementation, used by both ends, with no knowledge of Cove.
- A small data model a plugin author can hold in their head.
- Types flow from one declaration: the plugin declares a shape; the SDK types and core validation both derive from it.
- Transport is swappable (fork IPC now; worker thread, stdio, WebSocket later) without touching plugin code.

## Non-goals

- Non-TypeScript plugins, so no protobuf. The wire format is JSON behind a codec seam, so a different codec can be added later.
- Permissions or sandboxing (plugins are audited, as in handoff).
- Cross-plugin data sharing (grants, field mapping). Deferred; see Open questions.
- A published library. Keep layer 1 free of Cove imports so it can be extracted later, but do not publish.

## Layers

| #   | Layer        | Knows about Cove? | Lives in              |
| --- | ------------ | ----------------- | --------------------- |
| 1   | `Peer`       | no                | `src/rpc/`            |
| 2   | Process host | no                | `src/core/host.ts`    |
| 3   | Catalog      | yes               | `src/sdk/protocol.ts` |
| 4   | Store        | yes               | `src/core/store.ts`   |

Layers import downward only. `src/rpc/` must import nothing from the rest of the project (enforce with the existing `no-restricted-imports` lint override, retargeted).

## Layer 1: Peer

A symmetric, typed, bidirectional RPC endpoint.

```ts
interface Channel {
  send(frame: Frame): void;
  onFrame(handler: (frame: Frame) => void): void;
  onClose(handler: (reason?: Error) => void): void;
  close(): void;
}

// A catalog maps a method name to [payload, response]; a note catalog maps a name to a payload.
// This is the form `src/sdk/protocol.ts` already uses.
type Catalog = Record<string, [unknown, unknown]>;
type NoteCatalog = Record<string, unknown>;

interface Contract {
  requests: Catalog;
  notes: NoteCatalog;
}

class Peer<Local extends Contract, Remote extends Contract> {
  constructor(channel: Channel, handlers: Handlers<Local>, options?: { timeout?: number });
  request<K extends keyof Remote['requests']>(method: K, params, opts?: { timeout?: number }): Promise<Result>;
  notify<K extends keyof Remote['notes']>(method: K, params): void;
  on<K extends keyof Local['notes']>(method: K, handler): () => void;
  close(reason?: Error): void; // rejects all pending
}
```

Frames (the kind is explicit on the wire, so there is no list of notification names). These are derived from the catalogs in `src/sdk/protocol.ts`, so `method` and `payload` always match:

```ts
type Frame =
  | { kind: 'request'; id: number; method: string; payload: unknown }
  | { kind: 'response'; id: number; ok: true; value: unknown }
  | { kind: 'response'; id: number; ok: false; error: { code: string; message: string } }
  | { kind: 'notification'; method: string; payload: unknown };
```

Rules:

- Handler lookup uses `Object.hasOwn` (the plugin controls `method`; `"toString"` must not resolve).
- A reply goes to the channel that asked, even if the peer has since been replaced.
- Unknown method: `code: "unsupported"`. Handler throw: `code: "handler_error"`; a handler may throw `RpcError(code, message)` to choose the code.
- Timeout rejects with `code: "timeout"` and drops the pending entry. A late response is ignored.
- Channel close rejects every pending request with `code: "closed"`.
- Ids: a numeric counter per peer is enough. A response carries only the id; the caller knows the method from its pending request.
- Params and results must be JSON values. The Peer does not validate them; the catalog layer does where it matters (see Store).

Adapters, in `src/rpc/channels/`:

- `ipc.ts`: wraps a `ChildProcess` (core side) and `process` (plugin side). Checks `connected` before sending.
- `memory.ts`: a linked pair, for tests. This is what makes the Peer testable with no processes.

## Layer 2: Process host

Everything `Plugin` does today except RPC: spawn, supervise, restart. Port the behaviour of `archive/src/core/plugin.ts` unchanged:

- `fork(entry, [], { cwd, execArgv: ["--max-old-space-size=256"], env: { NODE_ENV } })`
- states `stopped | starting | running | crashed`
- `lifecycle.start` with a 10 s timeout; failure kills the child and schedules a restart
- restart delays `[10s, 30s, 60s]`; counter resets after 5 min stable
- stop: `lifecycle.stop` (2 s), then SIGTERM, then SIGKILL after 2 s
- exit code 0 or SIGTERM is `stopped`, anything else `crashed`
- a new `Peer` per spawn; the host exposes the current one
- fork with piped stdio (`silent: true`, or `stdio: ["ignore", "pipe", "pipe", "ipc"]`) and keep the last N lines of each plugin's stdout and stderr in a ring buffer; this replaces a `log` message

`Host` extends `EventEmitter` for `status` changes and for re-emitting plugin notes. It does not define any message names.

## Layer 3: Catalog

Rules for how core messages reach plugin authors:

- The SDK answers every core request itself. Methods named `internal.*` are never forwarded to the author.
- `lifecycle.start`, `lifecycle.stop` and `settings.update` are forwarded to the author as observable events (`on(...)`: many handlers, return value ignored). They run before the SDK replies and are awaited, so a throwing `onStart` fails the start. Settings are validated by core against the declared schema first, so the author cannot reject one.
- `call` is the only request the author answers, through registered functions.
- There is no `log` message: the host captures each plugin's stdout and stderr. `status` is what the plugin reports about its own work (separate from the host's process status), `notify` is for user notifications.

One file, `src/sdk/protocol.ts`, imported by core and SDK. It holds four catalogs (`PluginToCore`, `CoreToPlugin`, `PluginToCoreNotifications`, `CoreToPluginNotifications`) and derives the message types from them: `PluginToCoreMessage` and `CoreToPluginMessage` are each the union of that direction's requests, notifications and the shared response frame. The SDK has no knowledge of which methods exist beyond these types.

**Core to plugin**

| Method               | Kind | Payload                                 | Response                                                            |
| -------------------- | ---- | --------------------------------------- | ------------------------------------------------------------------- |
| `lifecycle.start`    | req  | `{ settings }`                          | `unknown` for now; the plugin definition once `definePlugin` exists |
| `lifecycle.stop`     | req  | `{}`                                    | `null`                                                              |
| `internal.health`    | req  | `{}`                                    | `{ ok; detail? }`                                                   |
| `settings.update`    | req  | `{ settings }`                          | `null`                                                              |
| `call`               | req  | `{ fn; args; instanceId?; sessionId? }` | `JSON`                                                              |
| `internal.render`    | req  | `{ widget; instanceId; settings }`      | `{ html; state }`                                                   |
| `collection.changed` | note | `{ key; ids }`                          | n/a                                                                 |

There is no plugin-to-plugin messaging in v1: plugins react only to collection changes. The generic event bus (`emit` and `event`) from the archive is removed and can return with the inbox and triggers. `collection.changed` is a note, not a request; nothing awaits it. (`grants` is no longer in `lifecycle.start`; it belongs to the deferred external-collection work.)

**Plugin to core**

| Method                 | Kind | Payload                                                          | Response                                                               |
| ---------------------- | ---- | ---------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `collection.open`      | req  | `{ key; shape }`                                                 | `null`; rejects with `shape_conflict`, `cap_exceeded` or `invalid_key` |
| `collection.delete`    | req  | `{ key }`                                                        | `null`                                                                 |
| `collection.subscribe` | req  | `{ key }`                                                        | `null`                                                                 |
| `data.get`             | req  | `{ collection; id }`                                             | `Record \| null`                                                       |
| `data.query`           | req  | `{ collection; limit?; after? }` (`where?` and `order?` planned) | `{ records; next? }`                                                   |
| `data.write`           | req  | `{ collection; put?; delete? }`                                  | `{ changed: string[] }`                                                |
| `secret.get`           | req  | `{ name }`                                                       | `string \| null`                                                       |
| `secret.set`           | req  | `{ name; value }`                                                | `null`                                                                 |
| `secret.remove`        | req  | `{ name }`                                                       | `null`                                                                 |
| `state.update`         | note | `{ scope; key; value; instanceId?; sessionId? }`                 |                                                                        |
| `client.message`       | note | `{ name; data }`                                                 |                                                                        |
| `notify`               | note | `{ title; body?; level? }`                                       |                                                                        |
| `status`               | note | `{ level: "ok" \| "warning" \| "error"; message? }`              | latest one wins                                                        |

`data.get` is added so `get` is not a `query` with `limit: 1` hack. `query` pages with an opaque `after` cursor (the last `id`), so no unbounded result can come back.

The plugin definition (widgets, pages, secrets, settings) still crosses the boundary in the `lifecycle.start` response. Add a version field: `protocol: 2`. Core refuses a plugin that reports a different major version.

## Layer 4: Store (data model)

### Decision: one SQLite table per collection

Each collection is its own real table with a typed column per field, created and extended at runtime. A small registry table records every collection and its shape.

```sql
CREATE TABLE collections (
  id      TEXT PRIMARY KEY,           -- "<pluginId>__<key>", or a random id for a user-created one
  name    TEXT NOT NULL,
  owner   TEXT,                       -- plugin id, "cove" for core-owned, NULL for user-owned
  shape   TEXT NOT NULL,              -- JSON: the collection's fields
  UNIQUE (owner, name)
) STRICT;

-- one per collection, named "c_<id>"; for a shape { city: text, rain: boolean }:
CREATE TABLE "c_weather__forecast" (
  id   TEXT PRIMARY KEY,
  city TEXT,
  rain INTEGER
) STRICT;
```

Why: SQLite enforces column types, `where` and `order` are plain SQL on real columns, and indexes are ordinary `CREATE INDEX`. The cost is runtime DDL: identifiers must be validated, columns can be added but never dropped or retyped, and the shape check lives in core. The archive's other complexity (cross-plugin grants and the field-to-column `mapping`) is deferred and stays out.

### Shape

Shapes are serializable descriptors, because they cross the process boundary. On the wire the key is `shape`; in the SDK the TypeScript type is `CollectionSchema`.

```ts
type Field =
  | { type: 'text' }
  | { type: 'number' }
  | { type: 'date' } // ISO string
  | { type: 'boolean' }
  | { type: 'select'; options: readonly string[] };

type CollectionSchema = Record<string, Field>;
```

There is no `relation` kind. A reference to a record in another collection is a plain `text` field holding that record's id. Linking a field to a collection (a record picker, search, showing the target's title) is a UI setting, not part of the schema, so core never checks that the referenced record exists.

One registry in core replaces the five parallel tables of the archive:

```ts
const FIELDS = {
  text: { column: 'TEXT', check: v.string() },
  number: { column: 'REAL', check: v.number() },
  date: { column: 'TEXT', check: v.pipe(v.string(), v.isoDate()) },
  boolean: { column: 'INTEGER', check: v.boolean() }, // stored as 0 or 1, read back as a boolean
  select: { column: 'TEXT', check: f => v.picklist(f.options) },
} as const;
```

- Core builds a Valibot object schema from the shape once per collection and caches it. Every write validates every listed field. `null` is always allowed (unset).
- SDK types come from the same descriptors. `FieldValue<F>` gives one field's value type (a conditional: `number`, `boolean`, the options union for `select`, else `string`). `CollectionRecord<S>` is `{ id } & { [K in keyof S]: FieldValue<S[K]> | null }`, and `CollectionInput<S>` is the same without `id`, every field optional. Both live in `src/sdk/index.ts`.
- The SDK does no casting of results beyond `Collection.get` and `Collection.query`, which cast to `CollectionRecord<S>`. That is the trust boundary: core validated on write, so what it returns matches the shape.
- Reads do not re-validate. A column added later reads as `null` for old rows, which is already in the type.

### Operations

- **Names.** A collection id is `<pluginId>__<key>`; neither part may contain `__`. Its table is `c_<id>`, which keeps collection tables apart from structure tables such as `secrets`. Every identifier (ids, keys, field names) must match `^[a-z][a-z0-9_]*$`, and a field cannot be called `id`. Reject at registration, and double-quote identifiers in SQL. Values are always bound parameters, never concatenated.
- **`collection.open`** with a shape: create the registry row and `CREATE TABLE IF NOT EXISTS`, or, if the collection exists, compare. Every stored field must appear in the new shape with the same `type`; a missing field or a changed type rejects with `shape_conflict`. Fields that are new get `ALTER TABLE ... ADD COLUMN` (nullable). Then update the registry's `shape`.
- **`write`**: one transaction (`BEGIN` / `COMMIT`, `ROLLBACK` on error). `put` rows are upserts by `id`: `INSERT ... ON CONFLICT (id) DO UPDATE SET <listed columns> WHERE <any listed column> IS NOT excluded.<column>`. Listed fields replace, unlisted are kept, `null` unsets. An update that sets identical values changes nothing and is not reported. `delete` is ids. Returns the ids that really changed.
- **`query`**: `where` (planned) is equality on columns, ANDed, with `null` as `IS NULL`; `order` (planned) is `ORDER BY <column> ASC|DESC`, default `id`; `limit` default 1000, max 1000 (`query` takes only `limit` today). Paging uses `after` (the last `id`).
- **Access in v1**: a plugin reaches only collections where `owner === pluginId`. The caller's id comes from the host, never from a message.
- **Indexes**: none beyond the primary key until a measured query is slow; then a plain `CREATE INDEX`.

### Core-owned collections

The class that stores a collection (`StoredCollection`: id, table name, shape, cached validator and prepared statements, `get`, `query`, `write`) knows nothing about plugins. The `<pluginId>__<key>` id and the own-namespace rule live in the handler layer above it. So core can open a collection directly for its own data, such as a users list or the inbox, and gets validation, `query` and change events for free.

- **System marker:** a core-owned collection has `owner: "cove"`, a reserved value. `cove` is not a valid plugin id, and `null` still means user-owned. Ids are prefixed `cove_` by convention, but the prefix is cosmetic: the `owner` column is what counts.
- **Generic endpoints** (any UI list, query or view over collections) refuse `owner = "cove"` collections by default. The prefix is never the guard.
- **Structure tables are written as plain SQL, not as collections:** `collections` (the registry), and later `collection_grants` (primary key `(plugin_id, collection_key)`, foreign key to `collections`, checked on every data call), settings and widget placement. They are what the collection system is built on and need keys and constraints of their own. There is no generic `Table` class; each is a few lines of SQL in its own small module.
- **Secrets stay a separate small class** for now: encrypted, never listable or queryable, three methods. Moving them onto collections would need an encrypted field type; revisit only if that is wanted for another reason. Core sends a `secret.changed { name }` notification (name only, never the value) when the user changes one in the UI, so a plugin can re-read it; the writer is not notified.
- **Limits to remember:** a collection table has no unique constraints, foreign keys or multi-collection transactions beyond what core adds by hand, and shapes only grow. A core-owned collection that needs more enforces it in code, and core needs real migrations before it changes its own shapes.

### Change events

After a successful `write`, core sends a `collection.changed` notification with `{ key, ids }` to every subscriber except the writer. Same semantics as today (a plugin is never told about its own writes). A plugin subscribes per collection with `collection.subscribe`; there is no subscription list in `PluginDefinition` for collections.

### Secrets

Unchanged: per plugin, encrypted, same three methods. Port `archive/src/core/secrets.ts` as is. It is not part of the complexity problem.

## The `collection` function

One function does everything. There is no `collections` block in `definePlugin`, no `cove.collections` namespace and no separate create, open or declare call.

```ts
import { collection } from 'cove';

// Create-or-open. Row types are inferred from the shape value.
const users = collection('users', { name: { type: 'text' }, age: { type: 'number' } });

// A collection made at runtime is reopened the same way: pass its shape again.
const events = collection(`events_${type}`, eventShape);
```

Signature:

```ts
function collection<const S extends CollectionSchema>(key: string, schema: S): Collection<S>;
```

**There are no untyped collections.** A shape is always required. Core needs it as a runtime value to create and validate, and the plugin's types come from the same value, so the two can never disagree. There is no open-only form and no type parameter to assert a shape. A plugin that wants to reopen a collection made earlier (for example one per calendar event type) passes the shape again; create-or-open makes that a no-op when it already matches.

### The returned object: a `Collection` class

`collection()` is a thin factory that returns an instance of the exported `Collection<S>` class. The constructor is internal; authors never write `new`. Methods live on the prototype (one copy shared by every collection), state lives in `#private` fields (the open promise, the subscribed flag, the change handlers).

Returned **synchronously** and does **no I/O**, like a Firestore `collection()` reference, so it can be created at the top level of the module or inside any function, in any order relative to `definePlugin`. The first method call (or `on("change")`) sends `collection.open` and waits for its reply; later calls reuse that result. Consequences:

- A failure (`shape_conflict`, `cap_exceeded`, `invalid_key`, a timeout) rejects the call that triggered the open, with the error's `code`, the same way Firestore errors surface on the operation and not on `collection()`. A failed open is not remembered, so the next call tries again.
- A collection that is never used is never registered.
- Core handles `collection.open` at any time after the process starts, including before `lifecycle.start`. `PluginDefinition` no longer carries `collections`.
- Prototype methods lose `this` when detached (`const { add } = users` breaks). Document it; do not bind in the constructor, which would undo the point of using a class.

```ts
class Collection<S extends CollectionSchema> {
  readonly key: string;
  readonly schema: S;
  add(record: CollectionInput<S>): Promise<string>; // -> new id (UUID)
  set(id: string, record: CollectionInput<S>): Promise<void>; // partial: listed fields change, null unsets; creates if id is new
  remove(id: string): Promise<void>;
  get(id: string): Promise<CollectionRecord<S> | null>;
  query(options?: { limit?: number }): Promise<CollectionRecord<S>[]>; // default and max 1000
  on(event: 'change', handler: (ids: string[]) => unknown): () => void; // returns unsubscribe

  // specified, not written yet:
  delete(): Promise<void>; // deletes the collection and all its records; the object stays usable
  all(): AsyncIterable<CollectionRecord<S>>; // every record, pages internally
  // query also gains `where` and `order`
}
```

- `on("change", ...)` sends `collection.subscribe` the first time it is called on a collection. The returned unsubscribe function removes the local handler only; core keeps sending until the process stops, and the SDK drops events with no handler. Add `collection.unsubscribe` later if the traffic matters. A plugin is never told about its own writes.
- `delete()` (not written yet) sends `collection.delete`. The object keeps working: the next call opens the collection again, empty, from the same shape (and re-subscribes if it has `on("change")` handlers). Own collections only. On plugin uninstall, keep the data and mark the collections orphaned; it is the user's data.
- Records carry `id` and every field (`null` when unset, never `undefined`). Timestamps are deferred (see below). A failed validation rejects with `code: "validation"` naming the field.
- `set` on an unknown id creates the record, so sync plugins use deterministic ids (`canvas:12345`) as their external key. `add` generates a UUID.
- `query` returns a plain array; the `{ records, next }` paging on the wire is hidden by the SDK.

### Opening

`#ensureReady()` is the one private method every operation calls first. It sends `collection.open` once, keeps the promise, and returns it on later calls. If the open fails it clears the promise so the next call retries. `delete()` clears that promise too, so the next call after a delete recreates the collection.

- `on("change")` also goes through it. Subscribing is done by `#subscribeIfListening()`, which runs after every successful open and from `on`: it sends `collection.subscribe` once (a `#subscribed` flag prevents repeats) and only if there are handlers. A failure is logged to stderr (the host captures it), the flag is reset, and the next open or `on` call tries again.
- Because every operation awaits its own open, core does not need to process messages in a special order.
- **Deferred:** external collections (grants, field mapping) will need a way to say "not connected yet". The likely shape is `collection.open` rejecting with `not_granted` plus a notification when the user connects one. Nothing for it is in v1.

### Rules

- **Create-or-open, idempotent.** The same shape opens the existing collection. Adding fields is allowed. Removing a field or changing its kind rejects `collection.open` with `shape_conflict`.
- **Own namespace only.** Id is `<pluginId>__<key>`; the key is validated with the name regex. No call can reach another plugin's collections or a user-owned one.
- **Cap:** at most 100 collections per plugin (one constant) so a loop bug cannot create thousands.
- **One object per key.** Calling `collection(key, shape)` again in the same process returns the same object when the shape is identical, and throws when it differs, so the types can never disagree with what was registered.

## Plugin author API (SDK)

Planned surface: `definePlugin`, `collection`, `cove.secrets`, `cove.notify/status/settings`, `cove.ui.send`. `collection` is a named export (`import { collection } from "cove"`); fields are plain `{ type: "text" }` objects, with no builders. `access` is gone in v1 (see Open questions).

Today `src/sdk/index.ts` has a minimal `request` (one pending map, one `process.on("message")` listener) and `Collection`. When `Peer` exists, `request` and the listener are replaced by it.

## Testing

Tests and fixtures live in top-level `tests/` (never `src/`). Import test APIs from `vite-plus/test`.

1. `rpc.test.ts`: over the `memory` channel. Request/response, timeout, close rejects pending, unsupported, `hasOwn` guard, notes, late response ignored.
2. `host.test.ts`: real fork against `tests/fixtures/*`. Start, crash and restart schedule (use fake timers), stable reset, stop escalation. Port from `archive/tests/`.
3. `store.test.ts`: in-memory DB. Validation per kind, partial merge, null unset, unchanged write reports nothing, paging, owner isolation, bad field names.
4. `e2e.test.ts`: one fixture plugin, a collection round trip, change event to a second plugin, writer not notified.

## Build order

Function by function, each with its test before the next:

1. `Frame` types and `Peer` over `memory` channel (`src/rpc/`).
2. `ipc` channel adapter.
3. `Host` (port `plugin.ts` supervision; swap its RPC for `Peer`).
4. Catalog contracts and the `PluginDefinition` type.
5. `FIELDS` registry, schema builder, SQL schema, `registerCollection`.
6. `get`, `query`, `write`, then change events.
7. Secrets port.
8. SDK on top of `Peer`; fixture plugins.

## Deferred collection metadata

Not needed for v1 data, add when screens need it: `title` (the field that names a record), field and collection `label`s, `required`, a numeric shape `version`, field kinds `url` and `multiselect`, `createdAt` and `updatedAt` on records (two extra columns on every collection table), and UI-side relation settings (record pickers, search, reverse lookup). None of these change the protocol.

**Field `default`** (deferred): `{ type: "number", default: 0 }`. Today every field of a record read back is `T | null`, because a field can be unset three ways: left out of `add()`, written as `null`, or added to the shape after the record was created (`ALTER TABLE ADD COLUMN` leaves old rows `NULL`). A `default` would fill all three (`ADD COLUMN ... DEFAULT` covers old rows), and the field's type would drop the `| null`. `required` depends on it, because adding a required field to a collection that already has rows needs a default. Add it when a real field must never be `null`.

## Open questions

1. **Cross-plugin sharing.** Dropped in v1. When it returns, prefer "plugin B reads plugin A's collection by id, shapes must be compatible" over a column mapping. Decide when a real second plugin needs it.
2. **Shape evolution.** Adding a field is an `ALTER TABLE ADD COLUMN`; removal and retype reject with `shape_conflict`. Renaming has no story yet. Idea: a `was: "oldName"` hint on the field descriptor so core can run `ALTER TABLE ... RENAME COLUMN` once.
3. **Indexes.** Start with none beyond the primary key. Add a plain `CREATE INDEX` when a query is measured slow, not before.
4. **`collection.changed` as a note.** If a plugin must confirm a change was handled, it goes back to a request.

## Carry over from the archive

- Supervision constants and kill sequence (`plugin.ts`).
- `secrets.ts`, `events.ts`, and their tests, mostly as is.
- Nothing from `shape.ts`: the field types and `FieldValue` now live in `src/sdk/index.ts`.
- Behaviour tests from `archive/tests/collections*.test.ts`, rewritten against the new store (the assertions about change events, access and "unchanged write reports nothing" are still valid).

Do not carry over: `collections.ts`, `handlers.ts` plumbing, `PLUGIN_NOTIFICATIONS`, the grants and mapping tables.
