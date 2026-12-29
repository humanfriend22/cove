# Storage

## Agreed

- One table per collection, one column per field.
- A column is never deleted automatically. On a type change, add a new column, convert every row into it with the cast function and point the field at it. The old column stays.
- SQLite through `node:sqlite`, used with Drizzle (`12-core.md`).
- `synchronous = FULL`: anything saved survives a power cut. The wait is once per transaction. Measure it on the Pi after step 3.
- Each field has three separate things: a `label` the user can change any time, a permanent `id` (`f_3a`) that mappings, links and automations point at, and the `column` holding its values now. The first column is named after the id; a type change adds `f_3a_2`. The collection's `fields` lists old columns with their type, so a change can be undone.
- Collection tables are STRICT: SQLite rejects a value of the wrong type, such as text in a number column.
- WAL mode: Cove can read while something is being saved. The database cannot be on a network drive.
- Records saved together, such as one sync, are one transaction.

### Changing a field's type

Built in `values.ts`. A value that does not fit becomes empty and is counted; it is still in the old column.

| From | To | Result |
|---|---|---|
| `'2.5'` | number | `2.5` |
| `'true'` or `1` | boolean | `true` |
| `2026-12-26` | datetime | midnight in the user's timezone |
| datetime | date | the day in the user's timezone |
| text that is one of the choices | select | that choice |

## Proposed

- Only core opens the database.
- Linked cells are kept in a separate table (collection, record, field, target).

## What the SQLite documentation says

- Suits local storage with few concurrent writers: many readers, one writer at a time. https://sqlite.org/whentouse.html
- WAL: readers and the writer do not block each other; not usable over a network filesystem. https://sqlite.org/wal.html
- ADD COLUMN takes the same time however much data there is; DROP COLUMN rewrites the data. Other table changes need a 12-step rebuild. https://sqlite.org/lang_altertable.html
- An index on a JSON expression is used only if the query writes the expression exactly the same way. https://sqlite.org/expridx.html
- Many small queries are fine, since there is no network round trip. https://sqlite.org/np1queryprob.html
- Values under about 100 KB read faster inside the database than as files (2011 measurement). https://sqlite.org/intern-v-extern-blob.html

## Measured (M1 Pro, unindexed filter)

| Rows | JSON field | Real column |
|---|---|---|
| 1,000 | 0.39 ms | 0.09 ms |
| 10,000 | 4.65 ms | 1.26 ms |
| 100,000 | 50 ms | 15 ms |

Not measured on a Raspberry Pi.
