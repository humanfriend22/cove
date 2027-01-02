# Plugin SDK

Shaped by sketching a Canvas plugin as pretend code. The code here shows the design; it is not source to copy.

## Agreed

The design with `defineService`, and settings as props, is from 2026-12-27. Built: `defineService`, methods, `internal`, settings as props, `useStatus` and `definePage`. Not built yet: `usePlace` (put off), `useStream`, and files, bytes and streams in methods.

There are four defines: `definePlugin`, `defineService`, `defineWidget` and `definePage`. Actions and automations are put off (see Later).

### Plugin folder

```
plugins/docker/        the folder name is the plugin's id
  package.json         version and npm dependencies
  index.ts             entry point
  shapes.ts
  docker.ts            a service
  widgets/*.svelte
  pages/*.svelte
```

```ts
export default definePlugin({
  label: 'Docker',
  description: 'Containers on this machine',
  services: [docker],
})
```

- `index.ts` lists the services. It runs in Node, so it does not import widgets or pages: the build picks up every `.svelte` file in `widgets/` and `pages/`. Smaller Svelte pieces go in another folder.

### Services

```ts
export const docker = defineService({
  id: 'docker',
  label: 'Docker',
  settings: {
    socket: text({ label: 'Docker socket', default: '/var/run/docker.sock' }),
    containers: collection(container, { label: 'Save containers to' }),
  },

  start({ settings, data, every, warn, onStop }) {
    const engine = new Docker({ socketPath: settings.socket })

    async function sync() { await data.containers.save(...) }
    every({ seconds: 10 }, sync)

    return {
      methods: {
        async restart(id: string) { ... },
        async logs(id: string) { return stream },
      },
      internal: { engine },
    }
  },
})
```

- Cove runs `start` once each time a service starts, also after its settings change, and keeps what it returned. It may be async. Two services of one type each have their own run, with their own variables.
- What a service remembers is an ordinary variable inside `start`. It is lost when the service stops, so anything that must last goes in a collection.
- `methods` and `internal` can both be left out. They decide who can use a function:

| Where | Who can use it |
|---|---|
| not returned | only this service |
| `internal` | also other services of the plugin |
| `methods` | also widgets and pages |

- `internal` is for what the browser must not get, such as an access token, and for what cannot be sent, such as an open connection. It can hold anything.
- Another service gets both in one object, such as `settings.account.fetch()` and `settings.account.engine`, so a name cannot be in both.
- `every` runs its function right away, then on the interval. The interval is a `Temporal` duration in days, hours, minutes and seconds. Cove cancels it when the service stops.
- `onStop` adds a function that closes something, such as a connection. Cove calls those added so far even if `start` failed halfway, all at once, and waits up to 5 s for them.
- `save` creates or updates records, and only changes the fields it is given.

### What a method can carry

| | Argument | Result |
|---|---|---|
| JSON values and bytes (`Uint8Array`) | yes | yes |
| `File` | yes | no |
| a live stream: `ReadableStream`, or `{ readable, writable }` for both ways | no | yes |

- Methods are async. Each piece in a stream is bytes or a JSON value, so a terminal can send both typing and its new size.
- Cove sees from the value how to send it. The author declares nothing.
- No `Date`: a `datetime` is UTC text everywhere (`03-settings.md`).

### Record ids

- `id` is always Cove's id, everywhere.
- `externalId` is the service's own id for a record (Canvas's 512). It exists only inside that service, and is null if the service does not know the record. Widgets and pages use only `id`.
- **Changed on 2026-12-30:** each *type* of service has one hidden column for this in a collection, named after its plugin and type, such as `weather.weather`. Before, each service had its own, so a service that was deleted and added again knew none of its records and saved all of them twice.
- One record can still be known to services of different types.
- Two services of one type in the same collection share their ids, and neither is told of the other's changes. An author who wants to support that puts the account in the id, such as `berlin 2026-12-30`.
- Cove adds the column the first time a service of that type is linked to the collection (`linkServiceType` in `collection.ts`), and never removes it.
- `deletedBy` has the same name in it, so a record that was deleted by a service comes back when one of its type saves it again.
- `save` depends on what it is given:

| Given | Does |
|---|---|
| `externalId` | updates the record the service knows by that id, or creates it |
| `id` | updates that exact record |
| both | updates that record and stores the service's id on it |

### Widgets

```svelte
<script module lang="ts">
  export const widget = defineWidget({
    label: 'Containers',
    size: { default: ['24rem', '20rem'], min: ['14rem', '10rem'] },
    settings: {
      docker: service<typeof docker>('docker'),
      showStopped: boolean({ label: 'Show stopped', default: true }),
    },
  })
</script>

<script lang="ts">
  const { docker, showStopped }: Props<typeof widget> = $props()
</script>

{#each docker.data.containers as c (c.id)}
  {#if showStopped || c.state === 'running'}
    <p>{c.name} <button onclick={() => docker.restart(c.id)}>Restart</button></p>
  {/if}
{/each}
```

- `.svelte` files import `defineWidget`, `definePage` and `Props` from the SDK's client side.
- The definition is in `<script module>`, which runs once, so Cove can read it before any copy of the widget exists. It says what the widget needs. The ordinary `<script>` runs for each copy, and gets it.
- Each setting arrives as a prop, ready to use. There is no `useWidget` or `usePage`.

| Setting | In a service's `start` | In a widget or page |
|---|---|---|
| `text()`, `number()` and other plain ones | `settings.x` | the value |
| `secret()` | `settings.x` | not allowed |
| `collection()` | `data.x`, with `save`, `query`, `on` and so on | a live array of records |
| `service()` | `settings.x`, with its `methods` and `internal` | its `methods`, and `.data` with its collections |

- A service brings its own collections, so a widget asks for a service when it needs to do something with it, and for a collection when it only shows records. Asking for both let the user pick two that do not belong together.
- A widget's id is its file name, so `widgets/upcoming.svelte` is `upcoming`. It is permanent, because pages the user builds store it. After renaming the file, `defineWidget({ id: 'upcoming', ... })` keeps the old id. The build refuses two widgets with the same id.
- **Agreed on 2026-12-27:** Cove draws the title bar, with the author's `label` unless the user set their own. `useStatus` puts a short text at its right end:

  ```ts
  useStatus(() => stopped > 0 && { text: `${stopped} stopped`, level: 'error' })
  ```

  It takes a function, so the status follows the data by itself, and nothing has to be cleared. `false` or `null` shows nothing. `level` is `success`, `warning` or `error`, and can be left out. Cove picks the colour, so it means the same in every plugin. A status is only text, never a button.
- **Agreed on 2026-12-28:** a card's size depends on the window, so Cove tells a widget how much space it has, in CSS:
  - `var(--row)` is a row height with which whole rows fill the card, at least 2.75rem. A list with `li { height: var(--row) }` never ends in half a row. Text needs one line, cut off with `text-overflow: ellipsis`. With `scroll-snap-align: start`, a longer list also stops on whole rows.
  - `var(--inset)` is the space to leave at the left and right of what is in the card, as its title bar does: 1rem. With `padding: 0 var(--inset)` it then lines up with the title. A widget that fills the card to its edges does not need it.
  - `100cqw` and `100cqh` are the space below the title bar, for a chart for example. In the automatic Phone layout a card is as high as its content, so there `--row` is 2.75rem and `cqh` must not be used.
- **Agreed on 2026-12-28:** a widget never sees cells. Sizes are in rem, and breakpoints are ordinary container queries on the space inside the card:

  ```css
  @container (width < 20rem) {
    .details { display: none; }
  }
  ```

  `size.min` counts for a page of normal width (75rem on a computer). In a smaller window the real space can be less, so text should be cut off and lists should scroll. `title: false` leaves out the title bar, for small widgets.
- **A live array can also add and remove records** (built on 2027-01-01). Assigning to a field of a record saves it, as before:

  | | |
  |---|---|
  | `await records.add({ name: 'Statistics' })` | adds a record, and answers with its id. Once it is done, the record is in the array. A field that the user did not match is left out |
  | `await records.remove(id)` | marks the record as deleted. The user can restore it in Collections |
  | `records.id`, `records.label` | the collection's id and name |
  | `records.fields` | the names of the fields that the user matched, such as `['name', 'score']` |

  Both fail when Cove refuses, such as for a value of the wrong kind, with a message that can be shown to the user. `filter()` and the like give an ordinary array without these. The type is `LiveRecords`, from the SDK's client side.
- A widget gets the whole collection and filters it with ordinary JavaScript. With more than 200 records it gets the newest 200 first, and the others a moment later. The browser holds one copy per collection, shared by every widget that uses it.

### Live streams in a widget

**Put off on 2026-12-30** until a plugin needs it, together with streams as method results.

```ts
const logs = useStream(
  () => selected && docker.logs(selected),
  (text) => { log += text },
)
```

- The first function opens the stream, by calling a method. It runs again when something it uses changes, such as `selected`, and the old stream is closed first. When it returns nothing, there is no stream.
- The second function runs for each piece that arrives, bytes or a JSON value.
- It returns `open`, `error`, `reopen()`, and for a two-way stream `send(piece)`. An error is also shown as a toast.
- The stream closes when the widget goes away. Cove does not reconnect by itself: a new shell is a different shell, and logs would repeat their last lines.
- Not tried in code yet. Test its types, and that a stream stops properly all the way to the plugin's process, before building it.

### When a service is down

- Records stay visible, since they are saved in Cove.
- Cove shows the service's tag (`15-status.md`) in the card's title bar. Clicking it opens that service.
- Calling a method fails at once with a clear message, such as "Docker needs setup".
- If the service stops during a call, the call fails the same way, and streams close with an error. Cove never repeats a call, since it may already have done its work.
- An error from a method that the widget does not catch is shown as a toast, so `onclick={() => docker.restart(c.id)}` is complete. With `try` and `catch` there is no toast.
- `docker.running` says whether the service runs, to disable a button. `data` and `running` cannot be names of methods.

### Pages

```svelte
<script module lang="ts">
  export const page = definePage({
    label: 'Docker',
    description: 'Your containers and how they are doing',
    settings: { docker: service<typeof docker>('docker') },
  })
</script>

<script lang="ts">
  import Containers from '../widgets/containers.svelte'
  const { docker }: Props<typeof page> = $props()
</script>

<h1>Docker</h1>
<Containers {docker} showStopped={false} />
```

- The author arranges a plugin page with ordinary HTML and CSS, and uses widgets in it like components. They are the same widgets; "locked" only means the user cannot move them, since the page's code places them.
- The page passes on what it got, such as `{docker}` or a filtered list of records. It must pass every setting: a `default` is filled in by Cove, so it only works on a dashboard. TypeScript reports a missing one.
- A piece that needs no card or settings is a plain Svelte component in `components/`, given props. Widgets and pages can share it.
- Inside a plugin page, a widget is an ordinary Svelte component and none of Cove's concern. The author draws any card or title around it. Cove shows the page once all of its collections have loaded, so its widgets always have data. The user cannot change the settings of one widget. A plugin that wants such a choice can keep it in a field on the record.
- The browser draws the whole page, since its layout is in the plugin's Svelte file.
- **Agreed on 2026-12-30:** `definePage` takes `id`, `label`, `description`, `icon` and `settings`. `id` and `icon` can be left out. `id` works as a widget's does. `label` and `icon` fill in the form of a new page, and `description` is shown where a page is added. `settings` are of the same kinds as a widget's. How the rest works: `22-pages.md`.

### Where a widget is

**Put off on 2026-12-30** until a widget needs it: `usePlace()`, which would return `'dashboard' | 'plugin'`.

- In a plugin page `useStatus` does nothing, `--row` is 2.75rem and `--inset` is 0. For `100cqw` and `100cqh`, the author puts the widget in a box with `container-type: size`.
- Cove adds no box to a page, so a widget's `@container` queries only apply there when the author gives it one, with `container-type: inline-size`.
- Narrow or wide is a matter for container queries.

### Changes

- `data.x.id` is the id of the collection (added on 2027-01-01), for a service that has to know which one a saved reference such as `c_85ea8981:7` means.
- `data.x.on('change', ...)` tells a service about changes to a collection. The record's `externalId` is null when the service does not know it. A service is not told about its own writes.
- Which direction data syncs is up to the plugin. Cove has no setting for it.
- Cove does not replay changes missed while a service was off. A service that needs them compares its data in `every`, which also runs at startup and retries failed sends.

### Deleting

- Deleting is a Cove feature, not a plugin convention: `delete` marks the record as deleted, and `get` and `query` leave it out. Its row and service ids stay.
- A `deletedBy` column is null for a normal record. Otherwise it holds `user` or the id of the service that deleted it. Deleting through a widget or page counts as the user.
- The user can restore any record. A `save` restores a record only if the same service deleted it; otherwise the record stays deleted. So one service's routine sync cannot undo another's deletion, or the user's.
- Cove never deletes records because they are missing from a sync. The plugin compares and calls `delete`, since only the author knows whether missing means deleted.

### Documents

Put off: documents were removed from Cove on 2026-12-30 (`21-documents.md`). What was agreed before that: It is for services such as a backup to Google Drive or a sync with Obsidian.

```ts
settings: { notes: documents({ label: 'Documents to back up' }) },

async start({ data }) {
  for (const { id } of await data.notes.list()) {
    const { title, folder, text, version } = await data.notes.read(id)
  }
  data.notes.on('change', ...)
}
```

- `documents()` is a setting for services only. A widget that needs a document calls a method of its service. The user picks a folder, or all documents, and the service reaches nothing outside it.
- It is built in two steps:
  1. `list`, `read` and `on('change')`, which is enough for a backup.
  2. `write`, `create`, `move` and `delete`, together with the open editor following changes (`21-documents.md`, "Plugins").
- `id` stays the same when a document is renamed or moved. Deleting moves it to `.trash`, as in Cove's own UI.
- `write` takes the `version` that was read, and is refused when the document changed since.
- The text is Markdown, and Cove converts it: `21-documents.md`, "Plugins".
- **Syncing is the plugin's job:** what to sync, when and in which direction, who wins a conflict, matching documents to its own files, and remembering what it saw last time. Cove has no storage for that. The plugin can write its own file.

### Errors

- A service reports a failure by throwing. Authors do not have to catch anything: an error in `every` or a `change` handler never crashes the plugin.
- An ordinary error may fix itself (Canvas is down). Cove logs it, shows "Failing" and the message on the service, and runs again at the next interval.
- `SettingError` means only the user can fix it (expired token, wrong address). Cove stops the service until its settings are saved, and shows a badge on Settings and the message beside the service. This is the same "needs setup" state as in `05-updates.md`.
- `SettingError` can also name the setting to mark in the form, and a longer text on how to fix it. If another service called the method that threw it, Cove still blames the right one.
- `warn('...')` shows a warning on a service that still works, and `warn(null)` clears it. All of this: `15-status.md`.
- Records already saved stay, so widgets keep showing them.

## Proposed

- A `change` handler gets one list of the changed records, each with `deleted: true` or `false`. Built this way in `service.ts`.
- `every` waits its interval after a run ends, so runs never overlap. Built this way in `service.ts`.
- A limit on how many records are sent to the browser, such as the newest 5,000, with a note on the widget when it is reached.
- `query({ deleted: true })` returns deleted records, for services that pass deletions on.
- `record.linked` is true if any service knows the record. A plugin cannot see this itself.
- Each record has an `updatedAt`, so a service can tell which side is newer.
- Every plugin has an `index.js` and a process for now, also one with only widgets.

- Details of `documents()`: it is reached through `data`, like a collection. `list` gives `{ id, title, folder, updatedAt }` without the text. A `change` handler gets a list of those, each with `gone`: `null`, `'deleted'` or `'moved'`. It does not get the service's own writes. `'moved'` means it left the chosen folder but still exists. The plugin cannot see that itself, and decides what to do about it.

## Later

- **Actions and automations** (put off on 2026-12-27). `definePlugin` gets an optional `actions` list, and nothing else changes. An action has a label, inputs and `run`, takes a service as an input and calls its methods, so real work should be in `methods` and not in a widget. It stays outside `defineService`, because some actions need no service or several. Two ideas from then: the form fills in the service by itself when only one knows the chosen record, and an action fails with a clear message when its service is not running.
- An optional `fetch(request)` on a service, for things that need a URL: images, video, downloads, webhooks and coming back from a sign-in.

- Queries for large collections, beside the whole-collection way: `data.readings.query({ last: 500 })`. The server can run a query again after any change to the collection. The cost is keeping several copies of a record in step in the browser, a typed query language, results that change with time, and less data offline.

## Open

- Emptying the trash of deleted records.
