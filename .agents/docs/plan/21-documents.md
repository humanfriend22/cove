# Documents

Discussed on 2026-12-29. **Agreed** is what the owner said or approved. **Proposed** is Claude's, not yet confirmed.

This replaces the document page type in `06-ui.md` ("Pages") and, where they differ, section 7 of `../design/DESIGN.md`.

## Why

Cove should replace Notion in most ways: write anything, and put anything, widgets included, wherever wanted.

## Agreed

### Pages

- **Every page the user builds is a dashboard.** There is no document page type, so no type is stored to tell pages apart.
- Plugin pages stay: they are the plugin's own UI, and are built at the end.
- **Documents are not stored in SQLite.** They are files in `data/documents/`, and folders there are real folders.
- A document is its own thing, like a collection. It is not a page.

### Documents screen

- A Documents icon in the sidebar, above Collections.
- A big editor, with the open documents as tabs.
- Documents are in folders, such as Notes, and folders can be inside folders. They are listed on the left, as on the Collections screen.
- Tabs inside one document, as in Google Docs, may come later.

### The editor

- Built on ProseKit (chosen by the owner on 2026-12-29).
- **Proposed:** Cove's own look for it, with Cove's theme and icons.
- The editor lives only on the Documents screen, which is built into Cove like Collections. It is not a widget.
- A document is a stack of blocks. Markdown is how you type it (`#`, `-`, `>`); the file holds the editor's JSON.
- It does: text, headings, lists, checklist, quote, divider, tables, code, math, Mermaid, embeds, pictures, video and audio.
- The Edit/Done button from the design stays on the Documents screen.
- A floating toolbar on the right side of the screen, fixed for now.
- Switching tabs does not lose undo history. It is kept in `localStorage`.
- Extra blocks (math, Mermaid, embeds, code colouring) come later, as extensions.

### Width

- A document is a number of columns wide, set per document, 16 at first.
- A grid cell is always square. A wider document has more columns.
- A widget whose `size.min` needs more columns than the document has is not allowed, and the user is told to widen the document.

### Grid blocks

- A **grid block** is a block of a document with a grid like a dashboard's: widgets are added, moved and resized in it.
- Adding a widget, with the toolbar's "Add widget" button, makes a grid block around it. More widgets go in the same block, or elsewhere. Removing the last widget removes the block.
- While editing, hovering a grid block shows a small lock button beside it.
  - **Unlocked:** its widgets are frozen, as in dashboard edit mode. They are dragged around directly, and clicking one highlights it and opens the same floating panel for its settings.
  - **Locked:** its widgets only work. Every click, double click and right click is the widget's own.
- There is no `/` list for now. It can be added later.
- Cove adds no right-click menu to widgets for now; a widget may have its own.
- Any widget can go in it, except a Document widget, so a document never contains itself. A widget need not be as wide as the document.
- A grid block sits against the left or right edge, or takes the full width, where it is simply a dashboard. It is resized in height, and in width from one side only.
- Text wraps on the free side. It is never on both sides of a grid block.
- Dragging a widget onto text splits the paragraph at the pointer and puts a grid block between. A setting chooses this ("break text") or snapping to the start or end of a block.
- A widget moved away does not join the split paragraph again. A setting can join two text blocks automatically when the last character of the first and the first of the second share the same formatting.
- A grid block holds its widgets itself, with their type, settings and place, in the document's content.
- The last line of text beside a widget ends level with the widget's bottom edge. Columns may be scaled to keep cells square.

### On dashboards

- A built-in **Document** widget shows one document, read only. A page can have several.
- It can **scale** the document to its width, keeping the layout (the default), or lay it out at its own width, where some widgets and images may not fit and so do not load.
- A built-in **Recent documents** widget lists the newest, from all folders or one.
- A widget that is alone on a page can be set to **fill the page**. Dashboard cards keep the grid's shape, so this is needed for a full-screen document.
- **Pin to sidebar** on a document makes an ordinary page with one Document widget set to fill it.

## How it works (proposed)

### Storage

```
data/documents/
  Shopping.json
  Notes/
    Trip.json
```

- The file name is the title, and the folder is the document's folder. There are no `folders` or `documents` tables.
- A file holds `{ id, version, openInEdit, columns, content }`. `content` is the editor's JSON, and a document is complete in one file.
- A grid block is a node: `{ type: 'grid', side, w, h, locked, widgets: [{ id, plugin, type, settings, x, y, w, h }] }`. The separate `widgets` map that core writes now goes away.
- Pins and Document widgets refer to a document by `id`, so renaming or moving its file breaks nothing.
- There is no index file, which could disagree with the folders. Core reads the folders when it starts and keeps the list of ids and titles in memory.
- The time of the last change is the file's own.
- A file is written beside the old one and then renamed over it, so a crash cannot leave half a document.
- Titles cannot have `/`, and two documents in one folder cannot share a title.
- The `widgets` table stays for dashboards only. **Agreed:** core does not search documents for what uses a service or a collection, for now. The confirmation before deleting one says that a widget in a document may depend on it.
- "Fill the page" is stored in the widget's `Place` in `pages.layouts`.

### Saving

- It saves while you type. The browser sends the content, and core writes the file.
- Undo and copy-paste cover widgets and their settings, since they are in the content.
- A save made from an old `version` is refused, so a second tab cannot silently overwrite the first.

### Screen and addresses

- `/documents` and `/documents/<id>`. `documents` becomes a reserved page address.
- Which tabs are open is remembered in the browser.
- A document has its own title. Renaming it does not rename a pinned page.
- "Open ready to edit" is per document. A new, empty one opens in editing.
- **Agreed:** as on dashboards, the original layout is used where there is room, whatever the device, and otherwise widgets stack. For each grid block: with room for it and 6 columns of text, text wraps beside it; with room for it alone, it keeps its layout with no text beside; with less, its widgets stack. Cells are not shrunk on the Documents screen, and the stored layout never changes.
- A stacked grid block acts locked and has no lock button.
- Deleting a document names the widgets that show it, and asks first. Those widgets then say it does not exist.
- The Document widget replaces Cove's planned Text widget.

### Line alignment

- A grid cell is two lines of text high (a 1.5rem line, so 3rem, close to a dashboard's 3.125rem). 16 columns are 48rem.
- Every block, its margins included, takes a whole number of lines. Pictures are rounded up to whole lines.
- The text is offset by the gap around a widget, so the last line meets the widget's edge.

### Smaller questions

- The lock is kept with the grid block (`locked`), and a new block is unlocked. Outside editing, and in a Document widget, every block acts locked.
- A finger cannot hover, so on touch screens the lock button always shows while editing, over the grid block's top right corner. A widget is dragged after a long press, so a swipe still scrolls.
- On a phone the toolbar is at the bottom, above the keyboard.
- The "break text" setting is for all of Cove, and breaking is the default. Headings, lists, tables and code always snap.
- "Join text blocks" is off at first, and only runs where a grid block has left a gap.

### The editor's code

- It is loaded only when a document is shown, so other dashboards stay light.
- AI writing is left out: it needs a model provider.
- Mermaid, when added, runs with `securityLevel: 'strict'`, so a pasted diagram cannot run script in Cove.
- Undo is kept by saving the editor's steps in `localStorage` and replaying them into a new editor.
- Dragging a widget is Cove's own over the whole document, since GridStack cannot carry one out of its grid into text. `GridStackEngine` still works out collisions.

### Uploads

Pictures, video and audio are saved in `data/files/` and sent over an HTTP route. Without this they would be inside the text as base64.

## Not doing

- Two people typing in one document at once.
- AI writing (proposed).

## Build order

Agreed on 2026-12-29:

1. A throwaway try-out: a grid block in ProseKit with text wrapping beside it, GridStack inside it, and line alignment. Also how large the editor's files are.
2. The text editor on the Documents screen.
3. Grid blocks, with dragging and splitting.
4. The Document widget, fill the page, pin to sidebar.

**Proposed:** the Recent documents widget with step 4, then uploads of pictures, video and audio.

Plugin pages come after these.

## State on 2026-12-29

The Documents screen is partly built. **No editor yet:** a document shows its content as JSON.

| Built | Where |
|---|---|
| documents and nested folders as files, with tests | `src/core/documents.ts`, `tests/core/documents.test.ts` |
| the `documents` topic and the `document.*` and `folder.*` requests | `src/protocol/browser.ts`, `src/api/client.ts` |
| the screen, the folder tree, tabs, title, Edit/Done | `src/ui/src/pages/documents/`, `src/ui/src/components/documents/` |
| autosave, with tests, waiting for an editor to call `saver.change` | `src/ui/src/data/autosave.ts` |

Still to do for the Documents screen: the editor, saved undo, and a floating toolbar fixed on the right side of the screen. Blocks: text, headings, lists, checklist, quote, divider, code, table, bold, italic, underline, strike, inline code, link.

In a browser, only making a document and a folder and opening a tab were tried, with no errors. Renaming, moving, deleting and narrow windows were not.
