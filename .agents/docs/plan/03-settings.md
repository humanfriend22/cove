# Settings and shapes

## Agreed

- Cove has its own builders; no Valibot for definitions. A builder returns plain data.
- One builder system is used everywhere: collection shapes, service, widget and page settings, and action inputs.
- Any field of a record can be empty, even one a service or widget needs. Plugins never rely on a complete collection: they skip the record and warn the user.
- Collections support relations: a field that links a record to records in another collection.
- Relations are one-way. A lookup field shows a field from the linked record and is read-only; the link itself can be changed. Linked fields carry a link icon.
- Users combine sources by making their own collection that links to others. There is no row merging.
- `dedupeBy`: a collection can list the fields that decide whether two records are the same thing (such as title + start). Matching records are shown as one; nothing is deleted.
- A cell in a user's collection can link to a cell in another collection. It is read-only until unlinked, and empty with a warning if the source is gone.
- Pages and widgets can add and edit records in their collections without any service.
- A widget the user placed has its own settings. A widget inside a plugin's page gets its settings from the page's code; the user cannot change them there. Settings are not inherited.
- Six kinds of collection field to start with: `text`, `number`, `boolean`, `date` (text, `2026-12-26`), `datetime` (an exact moment) and `select`. Built in `src/sdk/builders/`.
- **Agreed and built on 2026-12-27:** the value of a `datetime` is UTC text everywhere, such as `2026-12-26T09:00:00.000Z`, never a `Date`. Cove accepts any exact moment, also with another offset, and turns it into this form. Text without a timezone is refused. One fixed format sorts correctly as text.
- `date` stays for whole days, such as a birthday or an all-day event. Making those a `datetime` would mean inventing a time and a timezone, and show the wrong day elsewhere.
- A setting that asks for a collection asks only for a shape. The user picks a collection and matches its fields to the shape's names. A service's form can also create one with all the fields, or add the fields that the picked one lacks (agreed and built on 2026-12-30). Both happen at once, before the service is saved. The new collection is named after the setting, such as "Forecast" for `forecast`. The choice and the mapping are saved together as that setting's value, for services, widgets, pages and actions alike: `{ id: 'c_85ea8981', fieldMap: { title: 'f_604d3161' } }`. `Collection.create` returns the same thing. There is no separate table for mappings.
- Values are checked, never converted, when saved: `'5'` in a number field is an error. Only a `datetime` is rewritten, into its one form.
- A shape is a plain object of fields. `RecordOf<typeof assignments>` is the type of its records.
- An `optional` setting left empty is `undefined` and is left out of the saved settings. An empty record field is `null`.

### Fields filled by a service

- Users own their data: every cell can be edited, whoever filled it. A service overwrites the fields it fills each time it syncs, so a changed Canvas title goes back at the next sync. Fields and records the user added are never touched by it.
- A column filled by a service shows an icon in its header. Hovering says which service fills it, and that changes may be overwritten. Cove reads this from the service's field mapping.

## Proposed

| Kind | Collection field | Settings and action inputs |
|---|---|---|
| text, number, boolean, date, datetime, select | yes | yes |
| secret, service(type), collection(shape) | no | yes |
| record(shape) | no | action inputs only |
| list(kind) | undecided | yes |

- Every kind takes `label`, `optional` and `default`.
- A setting is required unless marked optional.

## Later

- Standard settings defined once in the SDK (temperature units, distance units, time format, first day of the week), so every plugin uses the same key and options. Set for all of Cove, and changed for one page or one widget; the nearest value wins. They could be handled much like theme variables.

## Open

- When records are shown as one, whether an edit changes the hidden copies too.
- Markdown (proposed: `text({ format: 'markdown' })`, not a kind of its own).
- `relation`, added once collections work, since it needs to know which collection it points at. `list` and `file` fields later.
- Where a widget shows that it skipped records (proposed: a note on the card). Other warnings: `06-ui.md`, "Messages and problems".
