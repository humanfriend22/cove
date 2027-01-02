# Building School, its sources and Calendar

> **For the agent that builds this:** do the steps in order, one at a time. After each step, run its checks, tell the owner what you tried and what you did not, and wait for a go before the next. Steps use checkboxes (`- [ ]`).

**Goal:** one page with classes, assignments and grades, where each class can take its assignments from one source and its grades from another.

**How:** a new setting, `list`, lets a School service hold several sources, each with its own collections and field mapping. A class is the user's own record that points at one course per kind of data. Nothing is copied or matched between sources.

**Read first:** `AGENTS.md`, `../../CONTEXT.md`, `25-school.md` (the design of School; "Where a class gets its data" is the core of it), `26-calendar.md`, `03-settings.md`, `24-canvas.md`, and "Pages" and "Widgets" in `10-sdk.md`.

Written on 2027-01-01 by Claude. Steps 1 to 6 and 8 are done. The Canvas plugin has no page any more.

## Rules

- **The owner asked for this code to be written by an agent** (2027-01-01). That is the exception to "the owner writes the code by hand" in `AGENTS.md`, for the steps below only.
- No git commands at all. No tests: `tests/` is deleted until the design settles, so each step has checks to do by hand. No new packages, except `dompurify` in `plugins/school` and `plugins/calendar`. `plugins/canvas` had it, and no longer needs it.
- `src/core/schema.ts` does not change, so there is no migration and `data/` stays.
- Readable code without needless abstractions. A type or shape is defined once. Comments follow `AGENTS.md`.
- Before building any control, check https://bits-ui.com/llms.txt. Plugins can import `bits-ui`; Cove provides it. Popups need its `Portal`.
- Behaviour and layout go in a component's `<style>`. In Cove's own UI, colours and spacing between things go in `src/ui/src/theme.css`. Plugins use its shared classes (`muted`, `small`, `error`, `subheading`, `list`, `box`, `button`) and its variables, never fixed colours.
- The owner may have `mise run dev` running on ports 3000 and 5173. Do not stop it, and do not use `data/` for trying things. Set `COVE_BUILD_DIR` and `COVE_DATA_DIR` to temporary folders. The port is fixed in `src/cli/index.ts`, so start Cove on another from a small script outside the repo, and point the UI's dev server at it with `COVE_URL`. Migrations are always read from `data/migrations`.
- Never ask the owner to paste a token or password into the chat. They type it into Cove's own form.
- **Done with a step** means: `mise run check` passes, `mise run build:ui` and `mise run build:plugins` pass, and the step's list under "Try" was done in Chrome.

## Confirmed by the owner before step 4

Claude chose these, and the owner agreed with all six on 2027-01-01.

1. The form for a class opens in the right column, not in the strip.
2. "Ignore" on a new course makes a hidden class for it. So nothing extra is stored, and it can be shown again in Edit classes. **Dropped the same day**, with everything else that offered new courses (step 4, "Turned out different").
3. A module item counts as new for 3 days after it was first seen. The first sync of a course marks nothing as new.
4. An all-day event has `day` filled and `start` empty (`26-calendar.md`, open point 3).
5. A file shows "Open in Canvas", not Download, until it is known whether a saved link keeps working (`25-school.md`, open point 3).
6. Each account gets its own collections.

## Likely to go wrong

Each is checked in the step named.

1. Record ids are only unique within one collection, so two sources both have a record 1. A list keyed by `id` alone breaks (step 4).
2. An unmatched field reads `undefined`, though its type says `null`. `score !== null` is then true for a source without scores (step 4).
3. A source, course or collection that is deleted while a class points at it: the class stays and shows nothing for it (step 4).
4. A list row removed from the middle moves the ones after it. Nothing may be stored by row number (steps 1 and 4).
5. A sync of a source must never clear `done` (steps 3 and 7).

---

## Step 1: the `list` setting

### 1.1 Builder and types

**Files:** `src/sdk/builders/index.ts`, `src/sdk/server/service.ts`, `src/sdk/client/define.ts`

These types were compiled with the project's TypeScript on 2027-01-01, with a service and a page using them. Use them as they are.

- [x] In `builders/index.ts`. `Setting` gets `| ListSetting`:

```ts
// What a list can hold. No secret, which is saved by the name of its setting, and no other list
export type ListItem = Field | CollectionSetting | ServiceSetting;
export type ListGroup = Record<string, ListItem>;

export interface ListSetting<
  I extends ListItem | ListGroup = ListItem | ListGroup,
  O extends boolean = boolean,
> extends ReferenceSettingOptions<O> {
  kind: 'list';
  item: I;
  // What one row is called, such as "source"
  itemLabel?: string;
}

export const list = <const I extends ListItem | ListGroup, const O extends boolean = false>(
  item: I,
  options: ReferenceSettingOptions<O> & { itemLabel?: string } = {},
): ListSetting<I, O> => ({ kind: 'list', item, ...options });

// Whether a list's rows hold a collection, and so are in data
export type HasCollection<I> = I extends { kind: string }
  ? I extends CollectionSetting ? true : false
  : true extends { [K in keyof I]: I[K] extends CollectionSetting ? true : false }[keyof I] ? true : false;
```

- [x] In `server/service.ts`, replacing `SettingsOf` and `DataOf`. A list with a collection in it is in `data`, with its plain values beside the collections. Any other list is in `settings`:

```ts
export type IsData<S> = S extends CollectionSetting ? true : S extends ListSetting<infer I> ? HasCollection<I> : false;

type EntryOf<S> = S extends CollectionSetting<infer C> ? ServiceCollection<C> : ValueOf<S>;
type RowOf<I> = I extends { kind: string }
  ? EntryOf<I>
  : { readonly [K in keyof I]: EntryOf<I[K]> | UndefinedIfOptional<I[K]> };

export type SettingsOf<S extends Settings> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? never : K]:
    | (S[K] extends ListSetting<infer I> ? readonly RowOf<I>[] : ValueOf<S[K]>)
    | UndefinedIfOptional<S[K]>;
};

export type DataOf<S extends Settings> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? K : never]:
    | (S[K] extends ListSetting<infer I> ? readonly RowOf<I>[] : EntryOf<S[K]>)
    | UndefinedIfOptional<S[K]>;
};
```

- [x] In `client/define.ts`. `LiveRecords` is filled in by step 2; define it now as `RecordOf<C>[]`:

```ts
type RowOf<I> = I extends { kind: string }
  ? PropOf<I>
  : { readonly [K in keyof I]: PropOf<I[K]> | UndefinedIfOptional<I[K]> };

type LiveDataOf<S> = {
  readonly [K in keyof S as IsData<S[K]> extends true ? K : never]: PropOf<S[K]> | UndefinedIfOptional<S[K]>;
};
// In PropOf, CollectionSetting<infer C> gives LiveRecords<C>,
// and after it: S extends ListSetting<infer I> ? readonly RowOf<I>[] : ...
```

### 1.2 One way to walk through settings

**File:** create `src/protocol/settings.ts`, which core, the plugin's process and the browser share.

What is saved for a list is an array. A row of a single setting is that setting's value; a row of a group is an object with a value per name. A **path** says where a setting is: `classes`, `sources.0.courses`, or `show.2` for a single one. Paths are only for messages and for naming a service's collections while it runs. Never save one.

- [x] Write:

```ts
// One setting that is not a list. Value is undefined when it is not filled in
export interface Leaf {
  path: string;
  setting: Exclude<Setting | PictureSetting, ListSetting>;
  value: unknown;
}

export const isGroup = (item: ListItem | ListGroup): item is ListGroup => typeof item.kind !== 'string';

// Replaces each leaf with what resolve returns, and keeps the lists and rows around them
export function mapSetting(path: string, setting: Setting | PictureSetting, value: unknown, resolve: (leaf: Leaf) => unknown): unknown;

// Every leaf of every setting, those inside lists included
export function listLeaves(definitions: Record<string, Setting | PictureSetting>, values: Record<string, unknown>): Leaf[];

// Every saved collection inside a value, at any depth. Needs no definition
export function findSavedCollections(value: unknown): SavedCollection[];

// The same question as the type HasCollection, for a setting
export function hasCollection(setting: Setting | PictureSetting): boolean;
```

`mapSetting` returns undefined for a list that is not filled in. `findSavedCollections` takes an object with an `id` and a `fieldMap` for a saved collection, as `findReferencedCollections` does now.

### 1.3 Core

**Files:** `src/core/collection.ts`, `src/core/service.ts`, `src/core/pages.ts`, `src/core/utils.ts`, `src/api/client.ts`, `src/protocol/browser.ts`

- [x] `findReferencedFields` uses `findSavedCollections`, and `findReferencedCollections` goes away. Without this, deleting a collection that is only in a list would not restart or name its users.
- [x] `Service.needs`, the check for a circle in `#write`, and `findUsesOfService` in `pages.ts` find services through `listLeaves`, so one inside a list counts. Secrets stay as they are, since a list has none. Remove `findSettingNames` if nothing uses it for anything but secrets, and inline that.
- [x] `#readConfig` goes through the leaves. For each it does what it does now per setting, with `path` as the name: `SettingError.setting`, and the key in `config.collections`, are paths. `config.settings` keeps a list as it was saved. Two checks are new, for the list itself: `<label> must be a list` when it is not an array, and `<label> is missing` when it is empty and not optional.
- [x] `ServiceInfo.collections` becomes `data: Record<string, unknown>`: the saved value of each setting for which `hasCollection` is true. `Service.collections` becomes `Service.data`. It is what the browser needs, and has no secrets.

### 1.4 The plugin's process

**File:** `src/runtime/entry.ts`

- [x] `buildContext` uses `mapSetting`. Per leaf: a collection becomes `openCollection(serviceId, path, handlers)` if `collections` includes the path, and otherwise undefined; a service becomes `shareService(...)`; anything else its value or default. The result goes in `data` when `hasCollection(setting)`, and otherwise in `settings`.
- The protocol does not change: a collection's name in `data.get`, `data.save` and `data.changed` is now its path.

### 1.5 The browser's data

**File:** `src/ui/src/data/widgets.svelte.ts`, `src/ui/src/data/settings.ts`

- [x] `checkSettings` goes through `listLeaves`, with the same messages as now. A required list without rows says `Add a <itemLabel ?? 'row'>`. For a service, it needs every collection in `findSavedCollections(service.data)`.
- [x] `findServicesOf` compares the collections from `findSavedCollections` on both sides.
- [x] `buildProps` uses `mapSetting`. `openService` has no definition, so its `data` comes from the value alone: a saved collection becomes its records, an array or object is gone through, and anything else stays.
- [x] `dropEmpty` also cleans the rows of a list, and drops a list without rows. `fillIn` does not change.

### 1.6 The form

**Files:** create `src/ui/src/components/ListSetting.svelte`; change `src/ui/src/components/SettingsForm.svelte`

The look is in `../design/screens/desktop/calendar-widget-settings.png`.

```ts
interface Props {
  setting: ListSetting;
  value: unknown[];
  plugin: string | null;
  service?: string | undefined;
  canCreate: boolean;
  // The path of the setting that has a problem, from this list on, such as "0.courses"
  invalid?: string | undefined;
  onchange: (value: unknown[]) => void;
}
```

- [x] `SettingsForm` shows it for `kind === 'list'`. Each row is a `SettingsForm` again: with the group as its definitions, or for a single setting with the one definition `{ item: setting.item }`.
- [x] A row's title is the first filled-in text of a group, or else the label of the first chosen collection, or else `<Itemlabel> <number>`.
- [x] One row is open at a time, and all start closed. "Add <itemLabel>" below the rows adds one and opens it, starting with `dropEmpty(fillIn(group, {}))`. "Remove" is at the bottom of an open row, in red, and closes it. A row with the problem starts open.
- [x] For a single collection, the select for the collection has no label of its own, since the title says it.
- [x] `SettingsForm` must also follow `collections` when only a list has a collection.

### Turned out different

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- `settings.ts` has three more functions, each used in several places: `labelOf` (the label in a message: the last name in the path when the author gave none), `findChosenServices` and `isSavedCollection`.
- A single setting's form is named after `itemLabel` instead of `item`. Otherwise a new collection would be suggested as "Item".
- An empty row of a single setting is not saved, like any empty setting. An empty row of a group is saved, so the service can say what is missing in it.
- Removing a row also takes away the red border of a problem, since the rows after it move up.
- `config.settings` has every setting as it was saved, so also a chosen collection. The plugin's code still never sees it.
- `Field` can leave out its label, and a list's rows use the `Accordion` of Bits UI.

### Try

Done in Chrome on 2027-01-01, all 7. Canvas was tried with a fake server.

Add a throwaway plugin in the temporary build folder, with a service and a page that both have `list({ name: text(), things: collection({ name: text() }), more: collection({ name: text() }, { optional: true }) }, { itemLabel: 'source' })`, and a page with `list(collection({ name: text() }))`. Do not leave it in `plugins/`.

1. Add two sources. The page shows the names and records of both. Change a record in Collections: the page follows.
2. Remove the first source: the second keeps its collections and name, also after a reload.
3. The service's `start` saves a record into the second source, and its `on('change')` runs when the user edits one.
4. Leave out "things" in one row: the service says `things is missing`, and that row is open in the form.
5. Delete a collection that is only used in a list: the confirmation names the service, and the page says "Its collection was deleted".
6. A `list(service(...))` with two services: `start` can call a method of each. Stopping one makes this service wait.
7. Weather and Canvas still work. Their forms look as before.

---

## Step 2: adding records, and more than 200

**Files:** `src/sdk/client/define.ts`, `src/ui/src/data/widgets.svelte.ts`, `src/ui/src/data/collections.ts`, `src/protocol/browser.ts`, `src/api/client.ts`, and where types ask for it in `plugins/canvas`

- [x] `CollectionData` gets `label: string`. Renaming a collection already sends it again.
- [x] Records in a widget or page become:

```ts
// Assigning to a field of a record saves it
export type LiveRecords<C extends Shape> = RecordOf<C>[] & {
  // The collection's id and name
  readonly id: string;
  readonly label: string;
  // Names of the fields that the user matched
  readonly fields: readonly (keyof C)[];
  // Its answer is the new record's id
  add(values: Partial<Omit<RecordOf<C>, 'id'>>): Promise<number>;
  // Marks it as deleted. The user can restore it in Collections
  remove(id: number): Promise<void>;
};
```

- [x] `readItems` returns the array with these added. `add` turns names into field ids with the `fieldMap`, leaves out unmatched ones, and sends `records.save`. `remove` sends `records.delete`. Core sends the change before its answer, so the record is there once `add` is done. Both let an error through, so the page can show it.
- [x] `.filter()` gives a plain array again. Where `plugins/canvas` passes a filtered one on, its type becomes `RecordOf<...>[]`.
- [x] In `checkSettings`, after `isLoading ||= found.isLoading;`: `void found.loadMore();`. It is called again after each batch, until all records are there (`24-canvas.md`, "Needs a change in Cove").
- [x] `10-sdk.md`, "Widgets": document `add`, `remove`, `id`, `label` and `fields`.

### Turned out different

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- `LiveCollection.loadMore` also redraws when its batch is not used. Otherwise a field or collection that is renamed while records are still loading left the page at 200, which was tried without the change.
- `fields` leaves out a matched field that was removed from the collection since, and `add` does not send it. Core would refuse the whole record.
- `Collection` in core keeps its `label`, which is sent with the records.
- `LiveRecords` is already exported from `@cove/sdk/client`, which step 8 asks for.

### Try

Done in Chrome on 2027-01-01, all 3. Canvas was tried with a fake server that has 250 assignments and 250 module items, and its page shows all of them.

1. A page with a button that calls `add` and one that calls `remove`: both show at once, also in a second tab. The removed one is under "Show deleted" in Collections.
2. A collection with 450 records: the page gets all 450. Rename a field of it: the page has all 450 again after a moment.
3. `add` with a wrong type rejects, and nothing is saved.

---

## Step 3: Canvas saves texts and events

Only additions. The Canvas page kept working until step 6.

**Files:** `plugins/canvas/shapes.ts`, `canvas.ts`, `account.ts`

- [x] **Shapes.** `assignment` gets `text: text({ label: 'Text' })` and `done: boolean({ label: 'Done' })`. `moduleItem` gets `text` and `addedAt: datetime({ label: 'Added' })`. New:

```ts
export const event = {
  course: number({ label: 'Course' }),
  title: text({ label: 'Title' }),
  // Empty for an event that takes the whole day, which has a day instead
  start: datetime({ label: 'Start' }),
  end: datetime({ label: 'End' }),
  day: date({ label: 'Day' }),
  text: text({ label: 'Text' }),
  url: text({ label: 'Link' }),
};
```

- [x] **The service never saves `done`.** Say so in a comment beside the field: the user sets it, in School.
- [x] **Settings:** `events: collection(event, { label: 'Save events to', optional: true })`. Optional, so that an account that exists keeps working.
- [x] **Assignments:** `toAssignment` saves `text: description ?? lock_explanation ?? null`.
- [x] **Events:** `Canvas.listEvents(course: string): Promise<CanvasEvent[]>` calls `calendar_events` with `type=event`, `all_events=true` and `context_codes[]=course_<id>`. Without `all_events`, Canvas only gives today's. Save `externalId`, `title`, `start_at`, `end_at`, `description` and `html_url`. With `all_day`, save `day: all_day_date`, and null for `start` and `end`. Delete those of this course that Canvas no longer has, as for assignments. Documentation: https://developerdocs.instructure.com/services/canvas/resources/calendar_events
- [x] **Item texts:** after the items are saved, read `apiUrl` of each of type `Page` and `Discussion`, one at a time, and save `{ id, text }` with `body`, `message` or `lock_explanation`. An item that is an assignment gets no text: School reads it from the assignment. If one cannot be read, keep its old text and go on. A `RateLimitError` ends the sync, as now.
- [x] **`addedAt`:** read the course's items before saving. If there were none, leave it out. Otherwise give it to the items whose `externalId` is new, as the time now.
- [x] A failure in events is shown with the course's name, like the others, and does not keep modules from syncing.

### Turned out different

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- Events that Canvas marks as `hidden` are left out. It does so when events of the user's own section, which are in the same list, take their place.
- Events are read before assignments and modules, so that too many requests for texts do not keep them from being saved.
- An item that the user deleted looks new, since a service does not get deleted records. It gets `addedAt` once, and not again at every sync.
- When two parts of a course fail, both messages are in the details of the warning.

### Try

Done on 2027-01-01, all 5: 1, 3 and 4 in Chrome with a fake Canvas, 2 and 5 with the owner's account in an empty Cove. An account saved by the plugin from before this step also kept working before its new fields were created.

- Digital Electronics has exactly the numbers of 2. All 36 pages and discussions of the five courses got their text.
- A whole sync of the five courses takes about 21 s, for 54 requests. 36 of these are for texts. The service already says "Working" during its first sync, while texts are still missing.

With a fake Canvas first, over `https`, since the plugin refuses `http`. Then ask the owner to add their account.

1. The form offers "Create 2 missing fields" for an account that exists, and a collection for events.
2. Digital Electronics: 47 assignments with text, 136 events, 128 of them with a day and no start (counted on 2027-01-01, so a little more is fine).
3. Tick `done` on an assignment in Collections, and wait for a sync: still ticked.
4. An item added in the fake Canvas gets `addedAt`; the ones from the first sync have none.
5. Note how long a whole sync takes, and tell the owner.

---

## Step 4: School, with assignments and grades

The layout, sizes and behaviour are in `25-school.md`, "The UI in detail". The pictures are `school*.png` in `../design/screens`, the markup in `../design/html`, and `../design/prototypes/school.html` can be clicked. Follow them, and where they differ from the text, the text wins.

### Files in `plugins/school/`

| File | What it does |
|---|---|
| `package.json` | as Canvas's, named `cove-plugin-school`, version `0.1.0` |
| `index.ts` | `definePlugin`: label "School", description "Your classes, with their assignments, modules and grades" |
| `shapes.ts` | the shapes School asks for |
| `school.ts` | the service |
| `classes.ts` | what a class points at, without any UI |
| `due.ts` | the time now, groups, dates, done and missing, without any UI |
| `place.ts` | what is open, in the address |
| `pages/school.svelte` | the three columns, and what is open |
| `components/Icon.svelte` | `<use href="/cove/assets/icons/{name}#icon">`, with `name` and `size` |
| `components/Select.svelte` | the choice of a course, with Bits UI, grouped by source |
| `components/Html.svelte` | a copy of Canvas's, whose own goes away in step 6 |
| `components/ClassStrip.svelte`, `ClassForm.svelte`, `List.svelte`, `Groups.svelte`, `Row.svelte`, `Grades.svelte`, `Search.svelte`, `Reader.svelte` | the parts of the page |

Plugins cannot share code or use Cove's own components, which is why `Icon`, `Select` and `Html` are here.

### 4.1 Shapes and service

- [x] Shapes, with the field names in `25-school.md`, "Collections", and Canvas's labels, so that Cove matches them by itself: `schoolClass` (`name`, `icon`, `hidden`, `assignmentsFrom`, `gradesFrom`, `modulesFrom`, `calendarFrom`; all text but `hidden`), `course` (`name`, `score`, `grade`), `assignment`, `module`, `moduleItem` and `event`.
- [x] The service only holds the setup:

```ts
export const school = defineService({
  id: 'school',
  label: 'School',
  settings: {
    classes: collection(schoolClass, { label: 'Classes' }),
    sources: list(
      {
        name: text({ label: 'Name' }),
        courses: collection(course, { label: 'Courses' }),
        assignments: collection(assignment, { label: 'Assignments', optional: true }),
        modules: collection(module, { label: 'Modules', optional: true }),
        items: collection(moduleItem, { label: 'Module items', optional: true }),
        events: collection(event, { label: 'Events', optional: true }),
      },
      { label: 'Sources', itemLabel: 'source' },
    ),
  },
  // The page and the widget read the collections themselves
  start() {},
});
```

- [x] The page's one setting is `school: service<typeof school>('school', { label: 'School' })`. Its label is "School" and its icon `graduation-cap`. Two schools are two pages, so there is no switcher.

### 4.2 What a class points at (`classes.ts`)

```ts
export type School = Props<{ settings: { school: ServiceSettingOf<typeof school, false> } }>['school'];
export type Source = School['data']['sources'][number];
export type Course = Source['courses'][number];
export type SchoolClass = School['data']['classes'][number];
export type Kind = 'assignments' | 'grades' | 'modules' | 'calendar';

// A record of any collection, since ids are only unique within one: "c_85ea8981:7"
export const keyOf = (records: { id: string }, record: { id: number }) => `${records.id}:${record.id}`;

// The field of a class that says where each kind comes from
export const FROM = { assignments: 'assignmentsFrom', grades: 'gradesFrom', modules: 'modulesFrom', calendar: 'calendarFrom' } as const;

export interface CourseOption { key: string; source: Source; course: Course }

export function listOptions(sources: readonly Source[], kind: Kind): CourseOption[];
export function findOption(sources: readonly Source[], key: string | null | undefined): CourseOption | undefined;
// What a new class starts with: the course's name, and the course for each kind its source has
export function startFrom(option: CourseOption): Partial<Omit<SchoolClass, 'id'>>;

export interface Task {
  key: string;
  record: RecordOf<typeof assignment>;
  schoolClass: SchoolClass;
  // For "Open in Canvas"
  sourceName: string;
  // False when the source has no field for it
  canBeTicked: boolean;
}

// The assignments of the course in assignmentsFrom
export function readTasks(schoolClass: SchoolClass, sources: readonly Source[]): Task[];
// The course in gradesFrom, and those of its assignments that have a score or grade
export function readGrades(schoolClass: SchoolClass, sources: readonly Source[]): { score: number | null; grade: string | null; scores: Task[] } | undefined;
```

- [x] `listOptions` leaves out a source that lacks that kind: `assignments` needs its assignments, `grades` needs `courses.fields` to have `score` or `grade`, `modules` needs its modules and items, and `calendar` its events. When two sources use the same courses collection, the first one counts, so that no key is there twice.
- [x] An assignment belongs to a course when its `course` is the course's `id`, within the same source.
- [x] Turn what an unmatched field gives into null here (`?? null`), so the UI only ever sees null.
- [x] A key that leads nowhere gives undefined, and the class shows nothing for that kind. Never clear the field by itself: the source may only be missing for now.

### 4.3 Dates (`due.ts`)

- [x] `isDone(record)`: `done`, `submittedAt`, a `score`, a `grade`, or `excused`. `isDoneBySource` is the same without `done`; then the checkbox is on and cannot be changed.
- [x] `isMissing(record)`: `missing`, and not done.
- [x] `groupByDue(tasks: Task[], now: Date): { label: string; tasks: Task[] }[]` with Missing, Past due, Today, Tomorrow, This week, Next week, Later, No due date. Weeks start on Sunday. Empty groups are left out. Days are the browser's. An undone one from before today that the source does not call missing goes in Past due.
- [x] `describeDue(due, now)`: the time in Today and Tomorrow, a weekday for the rest of this week, otherwise "Jan 19". 11:59 PM is not shown.

### 4.4 The page

- [x] `place.ts` keeps what is open after the `#` of the address, as `plugins/canvas/view.ts` does: `class` (a record's id), `tab`, `item` (a key) and `edit` (a class's id, or `new`). Back and reload work.
- [x] Strip, list with tabs Assignments and Grades, search, reader, Previous and Next with the arrow keys, and the phone version. Leave out the tabs Modules and Calendar until step 6.
- [x] Text goes through `Html.svelte`. A link is only shown when it starts with `http://` or `https://`.
- [x] Ticking Done sets `record.done`. Without `canBeTicked` the checkbox is off and disabled, and its title says `<source> has no field for Done`.
- [x] The browser remembers whether the strip is open, in `localStorage`, with the classes' collection in the key, since two schools can be on one device. Remembering the last open item moved to step 6, where Modules needs it.

### 4.5 Editing classes

- [x] While editing, the strip has each class with a checkbox to show it, then "Add class". Clicking a class opens `ClassForm` in the right column. The choice of icons is in the form: `cpu`, `clapperboard`, `landmark`, `chart-column`, `calculator`, `book-open`, `flask-conical`, `globe`, `languages`, `music`, `palette`, `dumbbell`. Check that each exists in Cove's icons.
- [x] `ClassForm`: for a new class first "Start from", which fills in everything below it; then Name, Icon, and Assignments, Grades, Modules and Calendar, each a `Select` with "None". An existing class saves each change at once. A new one has "Add class", which is off without a name.
- [x] A choice that leads nowhere shows "No longer exists".
- [x] "Remove class" asks in place, with Keep and Remove. It says that assignments and grades stay.
- [x] Without any class, the page opens on editing, with one line, "Add the classes you want to see.", and "Add class".

### Turned out different

Agreed with the owner on 2027-01-01, after seeing their own assignments: the group **Past due**. Before that, everything undone from before today was under Missing (`25-school.md`, "List").

Also agreed that day, after using it in step 5: **new courses are not offered.** They were at the top of the strip while editing, with Add, "Use for..." and Ignore, and a dot said that there were some. Ignoring the second Digital Electronics made a hidden class, which looked like a duplicate. "Add class" with "Start from" does the same without having to ignore anything.

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- **Icons:** the list of icons Cove has no longer has `music`, so it is `eighth-notes`, the same drawing. A class without an icon shows the first letter of its name. Clicking the chosen icon removes it.
- Classes are sorted by name.
- Below 64rem, where the strip stays closed, "Edit classes" is an icon at its end. While editing, the strip takes the place of the list, and on a phone the whole screen.
- The tabs are links, so that Back works, and not the Tabs of Bits UI.
- Previous and Next replace the address instead of adding to the history, so that Back leaves the item and not each one passed.
- When two sources use the same courses collection, only the first counts, for every kind and not only for the choices.
- An assignment that two classes use is there once under All classes.
- Something ticked while it is open stays open, though it moved to Done. Going to another class or tab ends that.
- Done is left out on the right when the source already says it is done.
- A page whose service is not set up says so, instead of failing.

### Try

Done on 2027-01-01 in Chrome, with a fake Canvas: all but 3. The owner did 3 with their own account the same day, and the numbers match Canvas. Also tried: HTML with a script in it, a link that starts with `javascript:`, adding a class while Cove is stopped (the form says why, and keeps what was typed), and a page whose service is not set up.

1. Add a School service with Canvas as its only source, and create Classes in the form. Every field is matched by itself. Add the page.
2. "Add class", and start from Digital Electronics without changing anything: its assignments and grade are there. Uncheck a class in Edit classes: it and its assignments are gone from the page, also after a reload, and checking it brings them back.
3. Compare the groups and counts with Canvas itself.
4. Tick one as done: it moves to Done, and stays there after a sync.
5. Add a second source with collections made by hand, whose record ids overlap with Canvas's. Both lists work, and nothing is mixed up. Then add one with Canvas's own collections again: nothing is there twice, and nothing breaks.
6. Delete a course's record in Collections: its class stays, shows nothing, and its form says "No longer exists". Restore it: all is back.
7. Two School services with a page each: what is open in one does not change the other.
8. At a phone's width, and with only the keyboard.

---

## Step 5: a class with mixed sources, by hand

No code. **This decides whether the model is right, so the owner does it, and you help.** In Collections:

1. "Stats courses" with Name. Add one record, "Stats sheet". It is the first record of a new collection, so its id is 1.
2. "Stats homework" with the fields Course (number), Name (text), Due (date and time), Text (text) and Done (true or false). Add a few real ones, with 1 as Course.
3. "iCampus courses" with Name, Score (%) (number) and Grade (text). Add AP Statistics, and Digital Electronics as the duplicate.
4. Add both to the School service as sources: "Stats sheet" with courses and assignments, and "Infinite Campus" with only courses.
5. Add AP Statistics from Infinite Campus, and change its Assignments to the Stats sheet. Make no class for the Digital Electronics of Infinite Campus.

**Right when:**

- AP Statistics shows the homework under Assignments and the grade under Grades.
- Infinite Campus is not offered under Assignments, and the Stats sheet is not offered under Grades.
- All classes shows each piece of homework once, and Digital Electronics is there once.

Done by the owner on 2027-01-01, in their own Cove: all three are right. So the model stays. Two things changed because of it, both in step 4, "Turned out different": the group Past due, and new courses are not offered.

- [ ] Ask the owner to use it for a few days of school before step 7. Write what they say in `25-school.md`.

---

## Step 6: the rest of School, and the end of the Canvas page

**Files:** in `plugins/school`: `components/Modules.svelte`, `components/Events.svelte`, `widgets/assignments.svelte`, and `classes.ts`; then `plugins/canvas`

- [x] `classes.ts`: `readModules(schoolClass, sources)` gives the modules by `position`, each with its items by `position`, and for an item its task when it has an `assignment`. `readEvents(schoolClass, sources)` gives the events by `day` or `start`.
- [x] **Modules** and **Calendar** tabs as in `25-school.md`, "List" and "Right side". They are only there when the class has something in them, and never under All classes. An item that is an assignment shows the assignment's text, due date and Done. Previous and Next go on into the next module.
- [x] `isNew(addedAt, now)`: less than 3 days ago.
- [x] The browser remembers the item of Modules that was last open, per class, in `localStorage` (from step 4).
- [x] **Widget** `assignments`: label "Assignments", the setting `school`, size `['24rem', '20rem']`, at least `['14rem', '9rem']`. Missing first, then by date, without groups and without done ones. Each row is `var(--row)` high, and its padding is `var(--inset)`. `useStatus` says "1 missing" in red. Clicking a name does nothing for now.
- [x] **Canvas:** once the owner says School replaces it, delete `pages/`, `components/`, `view.ts`, the methods `readAssignment` and `readItem` with what only they use, the field `hidden` with the code for hidden courses, and `dompurify`. All active courses are then synced. Ask the owner first to remove their Canvas page in Settings.

### Hidden became disabled

When the owner let the Canvas page go on 2027-01-01, they proposed "disabled" and "enabled" in place of "hidden", since a class that is hidden does not matter to them. So not all active courses are synced, as the last point above says. `hidden` is now `disabled` in both plugins, and it reaches Calendar too: `24-canvas.md`, "Disabled courses", and `25-school.md`, "Class strip".

Tried the same day in Chrome, with a fake Canvas that had the owner's own data: off and on again, also during a slow sync; ticks and records added by hand stay; two classes with one course; a class that is removed and added again; a course that cannot be read. The other courses did not change.

An account from before this has to choose its field Hidden for Disabled, in the settings of Canvas and School.

### Turned out different

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- **A frame in a text becomes a link,** such as "Open docs.google.com". Cleaning the HTML takes frames out, and 9 pages and assignments of the owner have a Google Doc or video in one. Three of them had nothing else, so they looked empty.
- More files than planned, so that nothing is there twice: `Groups.svelte` (the list of both Assignments and Calendar), `Fold.svelte` (a module, Done and Past), `TaskRow.svelte` and `ItemRow.svelte` around `Row.svelte`. On 2027-01-02 `Assignments.svelte` and `Events.svelte` went into the page, which was the only user of each, and `now.svelte.ts` into `due.ts`.
- The first time in Modules, the first item is open.
- An item of a locked module says when it opens, and has no "Open in Canvas".
- A link opens with the name of its site, such as "Open youtube.com". A file says "Files cannot be read in Cove yet."
- Search has an assignment once, under "In assignments", also when it is in a module. What it opens stays open after closing the search, and Previous and Next are then grey, since the list does not have it.
- Going to a class without the open tab shows Assignments, and the next class that has the tab shows it again.
- An event that started before today and is not over is in Today.
- The widget leaves out the icon of the class when it is narrower than 18rem. Ticking one takes it out of the widget at once. It is then in Done on the page.

### Try

Done on 2027-01-01 in Chrome, with a copy of the owner's data without its secrets, and records added for what it does not have: a discussion, a quiz, a tool, a locked module and new items. 1 to 4 are right, and the 70 events from that day on and the 66 before it are all there. All-day events were also tried with a timezone ahead of UTC. 5 waits for the Canvas page to go. Pictures in a text are on Canvas, which the test browser was not signed in to. The owner looked at them in their own Cove, and they work.

1. Modules against Canvas itself, in both measured classes: 7 with 39 items, and 6 with 51.
2. A page's text, a discussion's, a link, a file, a quiz and a locked module.
3. The 136 events: what has passed is folded, and all-day ones are on the right day.
4. The widget at its smallest size, and a tick in it shows on the page.
5. Canvas still syncs without its page.

---

## Step 7: Google Sheets and Infinite Campus

These depend on things nobody has looked at yet. **Each starts with a look, and then a short design that the owner approves, written in a file of its own.** Do not build from this plan alone.

### 7.1 Google Sheet

- [ ] **Look:** ask the owner for the teacher's sheet, and whether it opens in a private window. If it does, `https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<tab>` should give it without signing in. Try that first.
- [ ] See how it is laid out: one row per homework or one per week, whether dates have a year, and whether there are merged cells or links behind text, which CSV loses.
- [ ] If it needs signing in, stop and tell the owner. Google sign-in is a project of its own.

What School needs from it, whatever the design:

- One course per sheet, and its assignments with `course`, `name`, `due`, and if it has them `text` and `url`.
- An `externalId` that stays the same when the teacher adds a row above or moves a due date, or ticks are lost. Proposed: the sheet, the name, and a number when a name comes twice. Never the row's number.
- A due date without a time is 11:59 PM in the user's timezone, which School does not show.
- A `SettingError` when Google answers with its sign-in page instead of CSV.
- Rows that cannot be read are skipped, and `warn` says how many.

The other class uses a Google **Doc**. Look at it in the same way, after the sheet works.

### 7.2 Infinite Campus

There is no supported way for a student's own program to read grades. What exists uses the addresses behind the website or the app, which are not documented and can change. The API they do document is for schools.

- [ ] **Look, with the owner:** how they sign in (a password, or the school's Google or Microsoft account), and what the site's own requests for grades return, in the browser's developer tools. They share only the shape of the answers, without names, cookies or tokens.
- [ ] Tell the owner plainly: it may break at any update, it may be against the school's or Infinite Campus's rules, and it may need their school password in Cove's secrets. **They decide whether to build it.**
- [ ] If not, or if the sign-in cannot be done without a browser, the collection from step 5 stays, and the grade is typed by hand.

What School needs from it: courses with `name`, `score` and `grade`, where those are of the current semester, with a field for each semester beside them. If the scores are easy to read, assignments with `course`, `name`, `score`, `points` and `grade`, which School only shows under Grades. A weekly combined grade is one of those.

---

## Step 8: Calendar

The design is `26-calendar.md`, the pictures are `calendar*.png`, and `../design/prototypes/calendar.html` can be clicked.

**Settled with the owner on 2027-01-01,** before building: the class below an assignment is left out for now, and how events of several days look is a setting, which starts at one bar across the days (`26-calendar.md`, open points 2 and 6).

### 8.1 Matching fields by other names

Canvas's assignments have "Name" and "Due", and its events "Title" and "Start". Calendar asks for a title and a date, so Cove would match neither by itself.

**Files:** `src/sdk/builders/index.ts`, `src/ui/src/data/settings.ts`

- [x] `PrimitiveSettingOptions` gets `matches?: readonly string[]`, other names that a collection's field may have.
- [x] `matchFields` tries the field's name, its label, and then each of `matches`, in that order, and takes the first that exists with the right kind.

### 8.2 The plugin

**Files in `plugins/calendar/`:** `package.json` (`cove-plugin-calendar`, `0.1.0`), `index.ts` without services, `shapes.ts`, `items.ts`, `days.ts`, `pages/calendar.svelte`, `widgets/days.svelte`, `widgets/month.svelte`, and `components/` with `Icon`, `Html`, `Month`, `Week`, `Day`, `Item` and `Filter`

- [x] The shape:

```ts
export const event = {
  title: text({ label: 'Title', matches: ['name'] }),
  date: datetime({ label: 'Date', matches: ['due', 'start'] }),
  // For what takes the whole day
  day: date({ label: 'Day' }),
  end: datetime({ label: 'End' }),
  done: boolean({ label: 'Done' }),
  // With any of these three the source says that it is done
  finished: datetime({ label: 'Finished', matches: ['submitted'] }),
  score: number({ label: 'Score' }),
  excused: boolean({ label: 'Excused' }),
  missing: boolean({ label: 'Missing' }),
  text: text({ label: 'Text' }),
  link: text({ label: 'Link', matches: ['url'] }),
};
```

- [x] The setting of the page and both widgets: `show: list(collection(event), { label: 'Show', itemLabel: 'collection' })`. Days also has `days: number({ label: 'Number of days', default: 7 })`.
- [x] `items.ts`: `readItems(show: readonly LiveRecords<typeof event>[]): CalendarItem[]`. An item has a `key` (the collection and the id), its `collection`, `title`, `day` (the browser's day, as `2027-01-12`), `start` and `end` as `Date` or null, `isTask` (the collection has `done`), `isDone`, `isMissing`, `text`, `link`, and `alsoIn`. Records without a title, or without both a date and a day, are left out.
- [x] **Shown once:** two items from different collections with the same link on the same day become one, with the other collection's name in `alsoIn`. Never by the link alone: a teacher may use one link, such as College Board's, for all homework. Nothing is matched by title.
- [x] `days.ts`: the weeks of a month, a week, and the next days, all starting on Sunday where it applies. Use `Temporal.PlainDate` if every browser the owner uses has it, and otherwise `Date` at local midnight. A day read as UTC shows the day before.
- [x] The page, the two widgets and the phone version as designed. The filter lists the collections by `label`, and is remembered per page in `localStorage`, by the collections' ids.
- [x] `LiveRecords` must be exported from `@cove/sdk/client` (done in step 2).

### Turned out different

Built on 2027-01-01. Chosen by Claude while building, and not confirmed by the owner:

- **Score and Excused** are fields too. 50 of the owner's assignments have a score but were never handed in, so they were open in Calendar and done in School.
- **An end at midnight is the end of the day before.** Canvas saves several whole days from midnight to midnight, so Spring Break would have lasted a day too long and started at "12:00 AM". **School had the same mistake since step 6,** and it was fixed there as well (`readEvents`, `isPast`). School now also says until when an event goes on.
- What goes on after midnight but is shorter than a day is only on the day it starts.
- As many items per day as fit, and not at most 4. The height of a month differs, and fewer than 4 fit in a small window. On a day with more, the last line says "7 more".
- **No week on a tablet** either, when the page is narrower than 57rem: a column had room for four letters. The month has dots there, as on a phone.
- A widget cannot set its own title, so the cards are called "Next days" and "Month", with "7 days" or "January 2027" at the right of the title bar. The user can give a card another name.
- In the list of the widget, an event of several days says "until Jan 8" on each of them.
- A link opens with the name of its site, as in School. Calendar does not know what its source is called.
- The filter says "No date chosen" at a collection without a date or day.
- The setting for long events is on the page and the Month widget. The week shows one on each day with "One bar", and Next days always does. The right column has everything of its day, whatever is chosen.
- When a collection has the same link twice on one day, nothing of that link is merged.
- The view and the day are in the address. Back and forward replace it, so the browser's Back does not go through every month.
- `dompurify` is used here too, for `Html.svelte`. It was in the workspace already.
- More components than planned: `Name.svelte` and `Tick.svelte`, which the page and widgets share. `Week.svelte` is also the widget with columns.

### Try

Done on 2027-01-01 in Chrome, with a copy of the owner's data without its secrets, and records added for what it does not have. All six are right. Infinite Campus has no assignments in Cove yet, so 2 was tried with a made-up collection of emails. The dates were also tried in code for three years of months, in four timezones. Not tried: a page left open past midnight.

1. Add Canvas's assignments and events, and the Stats homework: everything is matched by itself. The filter turns each off alone.
2. Infinite Campus is not added, and nothing is there twice.
3. An all-day event is on the right day in a timezone behind UTC, and in one ahead of it.
4. A tick in Calendar shows in School, and the other way round.
5. A day with more than 4 items, a month of 6 weeks, and a change to or from summer time.
6. Both widgets at each width in `26-calendar.md`, and the page at a phone's width.

---

## Docs, after each step

- This file: tick what is done, and write down what turned out different.
- `00-discussion.md`, "Where to pick up", and `13-build-order.md`.
- After step 1: `03-settings.md`, where `list` is no longer proposed, and `12-core.md`, which names changed functions. After step 3 and 6: `24-canvas.md`. After step 4 and 6: `25-school.md`. After step 8: `26-calendar.md`.
- Mark something as agreed only when the owner said so.
