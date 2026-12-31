# Collections

From 2026-12-28. Part 5 of Cove's own UI (`13-build-order.md`). The screen is drawn in `../design/DESIGN.md`, section 8, and described in `06-ui.md`, "Collections screen". Where this differs from them, this wins.

## Agreed

- Collections is built before the trial on the Pi.
- A record's id is `INTEGER PRIMARY KEY AUTOINCREMENT`, a number that is unique within its collection. Other ids (`c_`, `f_`, `s_`, `p_`, `w_`) and `externalId` stay as they are.
- A query returns at most 200 records, newest first (highest id first), for the table, widgets and services alike.
- Deleted records are only returned when asked for (`withDeleted`). This replaces `queryDeleted()`.
- The table loads more rows as it is scrolled. Only the table scrolls, never the page.
- New records are at the top, since they are the newest.
- No record counts beside the collections, and no reordering of fields, for now.
- Deleting a collection removes its records for good. Deleting a field hides it, and its column stays.
- A new collection starts with one text field, "Name".

### Approaches

| For | Considered | Chosen because |
|---|---|---|
| order | UUIDv7 (Node's is random within a millisecond), an `updatedAt` column (rows move when edited), a `createdAt` clock that never goes back, the hidden `rowid` | an integer id is in exact order without a clock, and `VACUUM` keeps it |
| loading | drawing rows lazily with every record sent, or sending batches | the owner: adding pages later would be a hassle |

Measured on the owner's Mac, median of 5 runs, not on the Pi:

| Key | 100k inserts in one transaction | one save | file with 100.5k rows |
|---|---|---|---|
| UUIDv7 text | 428 ms | 0.055 ms | 10.6 MB |
| integer `AUTOINCREMENT` | 202 ms | 0.120 ms | 1.9 MB |

## Built on 2026-12-28

Record ids, batches and the messages, without any screen. Claude wrote it when asked. The names of the messages were Claude's choice.

- `query(by, { after, withDeleted })` returns `{ records, hasMore }`: at most 200, with ids below `after`, highest first. A service's `query({ after })` returns only the records.
- The `collection` topic takes `withDeleted` and sends the first batch with `hasMore`. `records.query` returns a batch: the first one, or the one after `after`.
- `records.save` also takes records without an id, and answers with the ids.
- `collection.create`, `update`, `delete`, `saveField` and `removeField`, and `records.delete` and `restore`. Since 2026-12-30 `create` also takes a shape, and answers with `{ id, fieldMap }`.
- Services that use a collection restart after a field is changed or removed, and after it is deleted.
- In the browser, a changed record older than what is loaded is ignored.
- When a field changes, `collection.data` is sent again with only the first batch, so a screen that had loaded more has to ask again.
- `collection.data` says whether it is with deleted records, so both can be followed at once.

Part 1 of the screen, also written by Claude: the list, new, rename and delete, and a table only to look at, which loads older records as it is scrolled. Tried in headless Chrome with a mouse and keys, not in Safari, with touch or at a phone's width. On a phone the list is above the table for now, not behind the title.

Parts 2 to 4, also written by Claude: cells are edited, "New record", "Edit fields", deleting with Undo, "Show deleted", and columns of fixed widths. Claude's choices, not confirmed:

- Every column has the same width, which fits a date and its edit button, and everything in it is at the left. Longer values are cut off, and a datetime's input is wider than its column while it is open (the owner's, 2026-12-30). The table takes the whole width, and the space after the last column shows greyed-out columns. Dragging them was built and dropped (agreed on 2026-12-28).
- A new field is called after its type, such as "Number", and renamed afterwards.
- A field's type change that loses values is not warned about beforehand, and cannot be undone yet.
- Messages ("Record deleted", a refused save) are at the bottom centre. A refused save stays until closed.
- A button looks the same everywhere: its size and its `danger` and `filled` forms are in `theme.css`.

- A record is deleted or restored from its row's menu: right-click, or a finger held on it. There is no column of buttons (agreed on 2026-12-28).

- Each row has a checkbox at the left, and one in the header selects the loaded rows. A row's menu acts on all that are selected (checkboxes asked for on 2026-12-28; the rest is Claude's choice). They scroll sideways with the row, and are not pinned (the owner's, 2026-12-30).
- The greyed-out columns share what is left, so none is cut off.

- One "Edit fields" action opens a drawer from the right with all the fields, where they are renamed, retyped, added and deleted. Clicking a column's header does nothing. Nothing changes until Save; Cancel, Esc and clicking outside drop it. A field without a name is not saved (agreed on 2026-12-28).
- The actions are at the top of the list's column, above a line, then the search box and the list, which scrolls by itself (the owner's, 2026-12-30). "Delete records" is always there and is off while nothing is selected, so nothing moves (Claude's choice).

## Proposed

### Screen

Agreed on 2026-12-28, and different from `DESIGN.md`, section 8:

- A collection is renamed or deleted from its row in the list: right-click, or its three-dot button.
- The actions (new record, new field, "Show deleted") are in the list's column, not in a bar under the table, so the table has the full height.

- "New collection" makes one at once, called "Untitled" ("Untitled 2" and so on), and selects it. It is renamed from its menu.
- Deleting asks in a card at the bottom centre of the screen, with Keep and Delete. It is not a dialog: nothing behind it is blocked or dimmed. Messages should never block the UI.
- "Show deleted" is always there, without a number, since the browser no longer has every deleted record. Deleted records show in their place among the others, muted, not at the top.

### Order

1. The list, creating, renaming and deleting, and the table, only to look at
2. Editing cells, "New record"
3. "Edit fields"
4. Deleting records, Undo, "Show deleted"

The change of record ids and the batches in core come first.

## Open

- Later, not now: `save` skips the update when nothing differs, so a sync of the same records writes nothing.
- How a widget asks for more than 200 records, and what the SDK calls it. Until then, something like the demo's "3 left" counts only what is loaded.
