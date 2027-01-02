# Protocol

Derived from the Canvas sketch in `10-sdk.md`. Authors never see it; only the SDK does.

## Agreed

### Core and a plugin's process

```
core -> plugin
  service.start    { service, type, settings, collections }  run the service's start()
  service.stop     { service }
  service.call     { service, method, args }          for a widget; waits for the result
  action.run       { job, action, inputs }            waits for the result
  data.changed     { service, collection, records }   for on('change')
  ping                                                are you there?

plugin -> core
  data.save        { service, collection, records }
  data.delete      { service, collection, ids }
  data.get         { service, collection, id }
  data.query       { service, collection, after? }
  service.state    { service, state }     see 15-status.md
  log              { service, level, text }
```

- `service` is the id of one service the user created. One process runs all of a plugin's services, so data messages say which one they are from; core uses it to pick the `externalId` column.
- `collection` is the path of the service's setting, such as `assignments`, or `sources.0.courses` inside a list, and records use the plugin's own field names. Core looks up the collection the user picked and translates to field ids and back, so plugins never see Cove's collection and field ids.
- Sent over Node's built-in channel (`child_process.fork`), with `serialization: 'advanced'` so that bytes can be sent as they are. Each request has a number, and its reply carries the same one.
- `service.state` is sent only when something changes: once when a check fails, once when it works again. If a service has several timers, the error stays until the one that failed works again. The runner sends it, from the errors authors throw and from `warn()`. The status is `needsSetup` for a `SettingError`. An ordinary error in a `change` handler is only logged, since no later run would clear it. During a retry, core keeps showing the old problem until the start succeeds.
- No message is needed for `every` (the timer is in the plugin's process) or for an action calling a service (same process). The browser talks to core, never to a plugin's process.

### Stopping

- There is no suspended state. Stopping a service cancels its timers, calls what the author gave to `onStop`, removes its handlers and drops what `start()` returned. Saving its settings runs `start()` again.
- `SettingError` stops only that service and the ones that depend on it (`02-concepts.md`). A plugin's process runs as long as the plugin is enabled, even with no services, so it can always run an action. It ends when the plugin is disabled or updated, or Cove shuts down.
- A process that crashes is started again with all its services after 1 s, then 10 s, 1 min, and then every 5 min, without giving up. After 10 minutes without a crash the wait is 1 s again. Its services show "Crashed".
- Core asks each process "are you there?" every 10 s. One that leaves three in a row unanswered is killed 10 s after the third, and counts as crashed. Counting questions instead of time means a computer waking from sleep does not look like silence. Waiting for a website is not frozen. Three is a guess: check it on the Pi.
- An ordinary error stops nothing; the service tries again at the next interval.
- If `start()` fails with an ordinary error, the runner cleans up and `service.start` fails. Core sends it again after the same waits as for a crash. After a `SettingError` it waits for the user instead.
- The runner waits 30 s for `start()`, then treats it as failed, and 5 s for what was given to `onStop`, then logs it and drops the service anyway. Other services of the plugin keep running. JavaScript cannot cancel the unfinished work, so it may go on until the process ends. Both limits are guesses: check them on the Pi.

### Jobs

Put off with actions and automations. Calls to a service's methods are not jobs.

- Running an action always starts a job; there is no separate mode for quick actions. The caller chooses whether to `await` it. Jobs run at the same time, also of the same action.
- Cove has no time limit for an action. An author sets one on the slow part, such as `AbortSignal.timeout(5000)` on a `fetch`.
- Core keeps jobs in memory, so restarting Cove clears them. A finished job is removed; a failed one stays until the user dismisses it. If a plugin's process ends, its jobs fail with "The plugin stopped" and are not run again.

```ts
interface Job {
  id: string;                       // random, made by the page that started it
  plugin: string;
  action: string;
  targets: Record<string, string>;  // ids of the records and services among the inputs
  startedAt: Date;
  error: string | null;             // null while running
}
```

- Other inputs are passed to the plugin and not kept, since every open page receives the list of jobs.

### Core and the browser

Agreed on 2026-12-27. Built so far: subscribing to every topic, saving records, calling a service's method, and what Settings: Services needs (Proposed, below), in `src/api/socket.ts`, `src/api/client.ts` and `src/ui/src/data/connection.svelte.ts`. It replaces ordinary requests with Server-Sent Events. That code is in `archive/api-http/`.

- One WebSocket carries all data: requests, answers and live updates. HTTP is only for files.
- It uses the same `Channel` class as core and a plugin's process (`src/protocol/channel.ts`): `{ id, method, input }`, answered by `{ id, output }` or `{ id, error }`. No library is needed for this, only `ws`, which `@hono/node-server` needs for WebSockets.
- The browser asks for each thing it needs with `subscribe`, and stops with `unsubscribe`. The server does not work out what a page needs.
- Methods in `src/api/` stay thin, and the real work stays in `src/core/`. Other programs could then get a small HTTP API of their own, calling the same functions. That is only built if it is needed: Cove calling other apps is the job of a plugin's service.
- `csrf()` does not cover WebSockets, so the server checks `Origin` when one opens. It must match `Host`. Otherwise another website open in the same browser could read Cove's data. Any address works, without a setting (`27-access.md`).
- An error that is not a `CoveError` reaches the browser as "Something went wrong", and the real one is logged.
- The browser reconnects by itself, then subscribes to everything again. This is our own code, so it is tested by stopping and starting Cove while a page is open.
- In development, every message is logged in one place.
- The browser can subscribe to five topics. Each sends its current data at once, then every change as the same kind of message, so a first load, a change and a reconnect need the same code. Only `app` and a collection send partial changes.
- **`app` holds what rarely changes** (agreed and built on 2026-12-30). `app.data` is a `Partial<AppState>`: everything at first, then only the parts that changed, each whole. There is no general diff protocol. Services stay apart, because their state changes at any time.
- Every open page follows `app` and `services` until it is closed or reloaded, and the others only while a screen needs them. `app` and `services` are subscribed to first, in that order, also after a reconnect: a card would otherwise say that its service was deleted.

| Topic | Sends |
|---|---|
| `{ topic: 'app' }` | the list of pages, the plugins (installed, available, and why the list could not be read), and the theme |
| `{ topic: 'services' }` | the services with their status |
| `{ topic: 'collections' }` | the collections with their fields and what uses them, without records. Not sent again when only a service's state changes |
| `{ topic: 'page', id }` | the page's widgets |
| `{ topic: 'collection', id }` | its fields and all its records (`collection.data`), then only the records that changed (`collection.changed`). `collection.data` is sent again when a field changes, and has `data: null` when the collection does not exist |

- Socket.IO was considered and left out. `Channel` already has requests and answers, and after a reconnect the browser has to subscribe to everything again either way. What Cove writes itself is reconnecting and noticing a dead connection.

```
HTTP
  GET   /*                               the UI's index.html, for every address not listed here. The UI does the routing
  GET   /cove/assets/cove/*              Svelte, the SDK's client side, Cove's UI
  GET   /cove/assets/icons/:name         an icon as SVG
  GET   /cove/assets/plugins/:id/ui/*    a plugin's widgets and styles
  GET   /cove/assets/plugins.css         imports every plugin's styles
  GET   /cove/assets/theme.css           the chosen theme, which imports user.css, the user's own CSS
  GET   /cove/api/socket                 the WebSocket
  POST  /cove/api/files                  uploads a picture, and GET /cove/api/files/:name reads it
```

- **Agreed on 2026-12-31:** everything of Cove itself is under `/cove`, also its screens, such as `/cove/settings` and `/cove/collections`. So `/cove` is the only address that a page of the user cannot have. Anything else under `/cove/api` and `/cove/assets` is answered with 404 and not with the UI. The start of these addresses is in `src/protocol/address.ts`.

- Requests use internal ids, so an open page keeps working when its address changes. How an address is made: `06-ui.md`, "Page addresses".
- **An `update` has only the properties that change. A `save` has all of them, and overwrites what has the `id`, or makes a new one without it** (agreed on 2026-12-30). `create` is only for what starts with defaults, such as a collection. `plugin.enable` keeps its name.
  - `records.save` is an exception: it has only the changed fields, so that it does not undo what a service just wrote to another one.
  - So are the secrets in `service.save`: a saved one never reaches the browser, so only changed ones are sent.
- What is done to records is `records.query`, `save`, `delete` and `restore`, with the collection's id as `collection`.
- `records.save` has records with their `id` and only the changed fields, by field id. A record without an `id` is new. Core saves them as `'user'`. A refused value is answered with an error; otherwise the answer is the records' ids.
- The other methods for collections, and batches of 200: `19-collections.md`.
- Records use field ids, not a plugin's names, because widgets share one copy of a collection and may map it differently. A `datetime` is text everywhere (`03-settings.md`). Deleted records are included, with `deletedBy` set, so the browser can remove them.
- Widgets only use the props they are given (`10-sdk.md`), so the connection can change later without changing plugins.

## Proposed

- Jobs become a topic too, once there are actions.
- Built this way on 2026-12-27: calling a service's method is `service.call { service, method, args }`, from the browser to core and from core to the plugin's process. The process refuses a name that is not in `methods`. An author's error message reaches the user as it is. When the service is not running, or stops during the call, the error says what is wrong with it. Arguments and results are JSON only so far.
- Built on 2026-12-28 for Settings: `service.types` lists the services each plugin has, `service.read` gives what the form of one service needs, and `service.save` and `service.delete` change them. A saved secret is never sent to the browser, only that there is one. In `service.save`, a secret that was left out stays as it is, and `null` removes it. Added on 2027-01-01 for Settings: Secrets: `ServiceInfo.secrets` has the name and label of each saved secret, and `service.changeSecret` replaces or removes one.
- Built on 2026-12-28 for Settings: `page.save`, `page.order` and `page.delete`. `page.order` has the ids of every page in the sidebar, in order.
- `ServiceInfo` has `isRunning` and `data`, which is what is saved for each setting with a collection in it, so that a widget's `docker.running` and `docker.data` need no request of their own.
- A `File` argument is uploaded over HTTP first, to a temporary file, and the call has its id. The method gets a `File` that reads from disk, and Core deletes it when the method ends. Home Assistant does nearly the same. Node's `File` from disk is not tested yet.
- A returned stream gets its own WebSocket, which closes when the widget goes away, the service stops or the connection drops. It does not reconnect by itself. Cove must pause the plugin's stream when the browser is too slow.
- The socket is at `/cove/api/socket`.
- Changes that are not saved yet are sent when the tab is hidden. A WebSocket has nothing like `keepalive`, so a change made just before closing the tab may be lost (not tested).
- Built in this order: files; the socket with one method; subscribing to pages and services, then to a page and a collection; then each method when a screen first needs it.

## Later

- An optional `fetch` on a service, for URLs (`10-sdk.md`, Later).
