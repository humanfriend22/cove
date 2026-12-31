# Documents

**Removed from Cove on 2026-12-30**, by the owner's decision: the screen, the editor, the Document and Recent documents widgets, pinning, and everything for them in core and the protocol. The code is in the owner's backup branch. This file is kept for when documents come back. Nothing in it is built now, except two parts that work without documents: the Picture widget ("Uploads") and "fill the page".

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
- **On a computer, the files are in a list on the left of the open document** (the owner's, corrected on 2026-12-30): search and the tree of folders. The open documents are tabs above the document.
- **On a phone these are two pages, as in Google Docs.** For a short time a computer had them too, which the owner had not asked for.
  - `/documents` is the files, with when each document changed.
  - `/documents/<id>` is one document. An arrow at the top left goes back to the files. There are no tabs.
- Documents are in folders, such as Notes, and folders can be inside folders.
- Tabs inside one document, as in Google Docs, may come later.

### The editor

- Built on ProseKit (chosen by the owner on 2026-12-29).
- **Proposed:** Cove's own look for it, with Cove's theme and icons.
- The editor lives only on the Documents screen, which is built into Cove like Collections. It is not a widget.
- **A document is one continuous text, as in Google Docs.** You click anywhere and type, and there are no text blocks to see, add or split. This replaced the single text block on 2026-12-29. Tables and grid blocks stand between the lines.
- **There are two modes**, chosen per document in its settings (the owner's, 2026-12-29):
  - **Docs mode**, as in Google Docs: no Markdown to see. You choose text and press bold, and typing `*` gives `*`. New documents start in it.
  - **Markdown mode**: while editing, all of it is Markdown exactly as typed. Done shows it formatted. The toolbar puts the characters around the chosen text. Headings keep their size while they are edited.
- **Both save the same Markdown** and can do the same things, so switching at any time loses nothing. Formatting that Markdown does not have, such as colours, is therefore in neither. This was the owner's choice "for now".
- This replaced showing the Markdown of only the paragraph with the cursor.
- Escape takes the cursor out of formatting: after bold and the like, or else to plain text below code, a list, a quote or a heading.
- In a table, Enter goes to the next cell and Shift+Enter makes a new line.
- A table's header is bold only because its text is, not by itself. In Markdown mode that is `**` that is seen.
- Right-clicking the text opens Cove's own menu: cut, copy, paste and the like, and add a divider.
- Text has no handles. It is moved by selecting it and dragging, or with cut and paste. A table has a small handle to drag it. Widgets are dragged directly (step 3).
- Backspace at the start of the text after a table deletes the table.
- Documents and folders are dragged into folders in the list.
- It does: text, headings, lists, checklist, quote, divider, tables, code, math, Mermaid, embeds, pictures, video and audio.
- A round button floats at the bottom right (the owner's, 2026-12-30): a pencil to edit, and a check mark to stop. It replaced the Edit/Done button beside the title. Pressing it does not move the page: the toolbar appears on top. It is a floating window, so the toolbar and panels stay clear of it. On a phone it is above the toolbar.
- A floating toolbar, on the right at first, that can be dragged. Its buttons have tooltips. The document's settings are a small popover on its gear button, as in Google Docs, and not a window.
- **Each document has its own font**, chosen in its settings. The owner asked for more fonts; one font for the whole document is Claude's choice, since Markdown cannot say it for only some words.
- Floating windows never overlap, as everywhere in Cove (`../design/DESIGN.md`, "Floating windows").
- Switching tabs does not lose undo history. It is kept in `localStorage`.
- Extra blocks (math, Mermaid, embeds, code colouring) come later, as extensions.

### Width

- A document is a number of columns wide, set per document, 16 at first.
- A grid cell is always square. A wider document has more columns.
- A widget whose `size.min` needs more columns than the document has is not allowed, and the user is told to widen the document.

### Grid blocks

- A **grid block** is a block of a document with a grid like a dashboard's: widgets are added, moved and resized in it.
- Adding a widget, with the toolbar's "Add widget" button, makes a grid block around it. More widgets go in the same block, or elsewhere. Removing the last widget removes the block.
- When a widget leaves a grid block, the block shrinks to the widgets that are left, unless the user had made it higher than its widgets.
- While editing, hovering a grid block shows a small lock button beside it.
  - **Unlocked:** its widgets are frozen, as in dashboard edit mode. They are dragged around directly, and clicking one highlights it and opens the same floating panel for its settings.
  - **Locked:** its widgets only work. Every click, double click and right click is the widget's own.
- Agreed with the plan for step 3:
  - A drop inside `**two words**` ends the marks above and starts them again below. Headings, lists, quotes, code and tables are never split.
  - There are no buttons for left, right and full. Where it is dropped chooses the side, and stretching it to the full width makes it full.
  - A block with more than one widget has a small handle below its lock, to move all of it.
  - The setting to join split text waits. Undo joins it.
- **Show border** (agreed on 2026-12-30): each widget in a document has this switch, on at first. Without its border it looks like part of the text. It is saved with the widget in the document as `borderless`, and widgets on dashboards do not have it.
- **Widgets start and end where the text does** (the owner's, 2026-12-30). There is no gap at the edge of the text, and a widget without its border has no space inside it either (`--inset` in `10-sdk.md`).
- There is no `/` list for now. It can be added later.
- Cove adds no right-click menu to widgets for now; a widget may have its own.
- Any widget can go in it, except a Document widget, so a document never contains itself. A widget need not be as wide as the document.
- A grid block sits against the left or right edge, or takes the full width, where it is simply a dashboard. It is resized in height, and in width from one side only.
- Text wraps on the free side. It is never on both sides of a grid block.
- Dragging a widget onto text splits the paragraph at the space nearest to the pointer and puts a grid block between. A setting of the document chooses this ("Drop widgets inside paragraphs") or snapping to before or after the paragraph.
- A widget moved away does not join the split paragraph again. A setting can join the two parts automatically when the last character of the first and the first of the second share the same formatting.
- A grid block holds its widgets itself, with their type, settings and place, in the document's content.
- The last line of text beside a widget ends level with the widget's bottom edge. Columns may be scaled to keep cells square.

### On dashboards

- A built-in **Document** widget shows one document, read only. A page can have several.
- It can **scale** the document to its width, keeping the layout (the default), or lay it out at its own width, where some widgets and images may not fit and so do not load.
  - Agreed on 2026-12-30:
    - It is the editor itself with typing turned off, and not a second way to draw a document.
    - Only the document's own content is fixed, checkboxes included. The widgets in it work as usual, since their data is not the document's.
    - When the document is saved elsewhere the card follows, and widgets in it that did not change keep running.
    - Its title is the document's, unless the card has a label. A long document scrolls inside the card.
    - Scaling only makes it smaller. Text that is too small to read is why a new card is half the page wide.
    - It is an ordinary widget file inside Cove, with `plugin: null`. Choosing one document as a setting is for Cove's own widgets only, not in the SDK. Services of plugins have `documents()` instead (see "Plugins").
    - It is not offered inside a document, and pasting one there is refused.
- A built-in **Recent documents** widget lists the newest, from all folders or one.
- A widget that is alone on a page can be set to **fill the page**. Dashboard cards keep the grid's shape, so this is needed for a full-screen document.
- **Pin to sidebar** on a document makes an ordinary page with one Document widget set to fill it.

### Plugins

Agreed on 2026-12-30, not built. Services can reach documents through the SDK: `10-sdk.md`, "Documents". Cove's part of it:

- **A plugin gets and gives a document as one Markdown text**, so that not every plugin has to convert it.
  - Lines are Markdown already.
  - Core converts tables both ways.
  - A grid block is a code block marked `cove-grid`, with its JSON inside. It becomes a grid block again when it is written back. If its JSON is broken, it stays a code block, so nothing is lost.
- **An open editor follows changes made elsewhere.** Now it reads the document once, so after a write by a plugin the user's next save would be refused. With nothing unsaved it takes in the new content, with `showContent` as the Document widget does. With unsaved typing it keeps today's warning. This is needed before plugins can write.

## How it works (proposed)

### Storage

```
data/documents/
  Shopping.json
  Notes/
    Trip.json
```

- The file name is the title, and the folder is the document's folder. There are no `folders` or `documents` tables.
- A file holds `{ id, version, content }`, and `mode`, `openInEdit`, `columns`, `font` and `breakText` once they were changed. `content` is the editor's JSON, in which every line of text is a `line` with its Markdown in both modes, and a document is complete in one file.
- A grid block is a node: `{ type: 'grid', side, w, h, locked, widgets: [{ id, plugin, type, label, settings, x, y, w, h }] }`.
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
- Breaking text is the default.
- "Join split text" is off at first, and only runs where a grid block has left a gap.

### The editor's code

- It is loaded only when a document is shown, so other dashboards stay light.
- AI writing is left out: it needs a model provider.
- Mermaid, when added, runs with `securityLevel: 'strict'`, so a pasted diagram cannot run script in Cove.
- Undo is kept by saving the editor's steps in `localStorage` and replaying them into a new editor.
- Dragging a widget is Cove's own over the whole document, since GridStack cannot carry one out of its grid into text, or start with a long press. `GridStackEngine` still works out collisions.

### Uploads

Pictures, video and audio are saved in `data/files/` and sent over an HTTP route. Without this they would be inside the text as base64.

**Agreed on 2026-12-30:** a picture is a widget, in a grid block or on a dashboard, and not a block of its own between the lines. Only pictures for now.

The Picture widget was built the same day by Claude, with a design the owner approved:

- The button in its settings uploads the picture at once, as it is, to `data/files/<random name>.<type>`. The widget saves only that name. `sharp` can be used later if pictures have to be changed, such as made smaller (the owner's).
- `POST /api/files` and `GET /api/files/<name>` are in `src/api/files.ts`. An upload has the same check of its origin as the WebSocket, in `src/api/origin.ts`.
- PNG, JPEG, GIF, WebP and AVIF, up to 25 MB. No SVG, since it can have code in it.
- It shows the whole picture, or fills its space and cuts off the edges.
- A file stays when its widget is removed, since undo or a copy of the widget may need it. Nothing cleans up unused files yet.
- Not built: dropping or pasting a picture, video, audio, and choosing an earlier upload again.

Tried with a script in Chrome: a dashboard, a document, a reload, a refused type, a missing file, and a phone's width. **Not tried:** Safari, a real phone.

## Not doing

- Two people typing in one document at once.
- AI writing (proposed).

## Build order

Agreed on 2026-12-29:

1. A throwaway try-out: a grid block in ProseKit with text wrapping beside it, GridStack inside it, and line alignment. Also how large the editor's files are.
2. The text editor on the Documents screen.
3. Grid blocks, with dragging and splitting.
4. The Document widget, fill the page, pin to sidebar.

The Recent documents widget was built with step 4 (2026-12-30). The Picture widget followed the same day ("Uploads").

Plugin pages come after these.

## Try-out

Step 1 of the build order, built by Claude on 2026-12-29 and deleted when step 3 was built. Kept here is what it showed.

**It works as designed:**

- A grid block is one ProseKit node with a Svelte component, floated to its side. Text, lists, quotes and code sit beside it.
- GridStack moves and resizes widgets inside it. Dropping a widget on a paragraph splits it, on anything else it snaps before or after. It can also go into another grid block, where `GridStackEngine` moves what is in the way.
- A drop is one step in the editor, so one undo puts back the text and the widget.
- A locked widget gets every click and key. It keeps its state while text around it is typed.

**What it showed:**

- `prosekit/svelte` works with Svelte 5 and runes, but one of its files (`view-renderer.svelte`) is still in Svelte's old mode, and Cove forced runes on every file. `tools/build/svelte.ts` now leaves packages in `node_modules` to choose for themselves.
- **The text needs no offset.** With a 1rem font on a 1.5rem line and a 0.375rem gap, the last line's baseline is exactly level with the widget's bottom edge, and capitals are 0.7px below its top. This also held at other pixel densities, and was at most 1.1px off with root font sizes from 15px to 17px. This is about the baseline: the line's own box ends 6px lower.
- Inline code makes its line a pixel higher, and everything below it is then off. `line-height: 1` on it fixes that.
- Borders of tables and code add to their height, so they are drawn as shadows.
- The editor's styles reach into widgets. Headings are styled as direct children only, and a block resets the font and `white-space`.
- GridStack can do the dragging itself, also out of its grid, so Cove's own dragging is not needed for a mouse. Only the pointer has to be followed, since GridStack reports nothing while the widget is outside.
- A widget that goes to another block is made again, so what was typed in it and not saved is lost.
- Backspace at the start of the text after a block selects the block, and a second one deletes it with its widgets. Undo brings it back.
- A block dropped beside another one moves down until it is below it, away from where it was dropped. This follows from never having text between two blocks.
- **Size:** ProseKit with its basic blocks is 346 kB, 110 kB with gzip, without Svelte and GridStack. That is before math, Mermaid and code colouring.

Its two open questions, splitting inside a word and empty cells left in a block, were settled on 2026-12-29 and are under "Grid blocks".

## The Document widget, 2026-12-30

Built by Claude. The owner tried it and asked for borderless widgets and even edges. "Fill the page", "pin to sidebar" and the Recent documents widget were built the same day, so step 4 is done.

- What Cove's own widgets are is in `src/protocol/widgets.ts`, since core names them too. The component is `src/ui/src/widgets/Document.svelte`, which `data/widgets.svelte.ts` loads only when one is shown.
- `showContent` in `data/editor.ts` puts in what was saved elsewhere. The card reads the document again whenever its `updatedAt` changes, so there is no topic for one document.
- A grid block does not accept the Document widget, which keeps a document out of a document. Cove's other widgets are accepted.
- `document.widgets` gives the names of the cards that show a document, for the question before deleting it.

Tried with a script in Chrome: adding, scaling on and off, a narrow card, both modes, saves from another tab, using the widgets inside, a phone's width, and deleting. **Not tried:** Safari, a real phone.

In the phone layout nothing is scaled, whatever the setting (agreed on 2026-12-30), since the text would be about 7px.

**Fill the page** is a switch in a card's settings, shown while the card is alone on the page. It is `fill` in the card's place. With another card beside it, it does nothing.

**Pin to sidebar** is in a document's menu in the list. Claude's choices:

- A document has one such page. Unpinning only takes it out of the sidebar, so pinning again brings back its name and icon.
- `PageInfo.document` says which document a page is for. It is worked out from its only widget, and not stored.
- The menu of such a page also has "Edit document", since its text is read only there.
- An address that is taken gets a number: a document called Settings is at `/settings-2`.

**Documents in the sidebar goes back to where the user was** (the owner's): the last document, or the files if they went back to those. `src/ui/src/data/lastDocument.svelte.ts` keeps it.

## The Recent documents widget, 2026-12-30

Built by Claude when asked, in `src/ui/src/widgets/RecentDocuments.svelte`. It lists titles and when each changed, newest first, and a click opens the document. It can be added to dashboards and inside documents. Claude's choices, not confirmed by the owner:

- It shows at most 20. The rest are on the Documents screen.
- A chosen folder includes the folders in it.
- A folder has no id, so its path is saved. After the folder is renamed or moved, the card says so and it has to be chosen again.
- Choosing a folder as a setting is for Cove's own widgets only, like choosing a document.

Tried with a script in Chrome: a dashboard, adding it in a document, choosing a folder, a reload, and a phone's width. **Not tried:** Safari, a real phone.

## State on 2026-12-29

Steps 1, 2 and 3 of the build order are done. The text editor was written by Claude. The owner tried it and asked for changes three times, last for one continuous text instead of text blocks. The owner then tried the widgets ("Yes this is great") and asked for the two modes, which are built and not yet tried by the owner.

| Built | Where |
|---|---|
| documents and nested folders as files, with tests | `src/core/documents.ts`, `tests/core/documents.test.ts` |
| the `documents` topic and the `document.*` and `folder.*` requests | `src/protocol/browser.ts`, `src/api/client.ts` |
| the files, and a document with its tabs, title and edit button | `src/ui/src/pages/documents/`, `src/ui/src/components/documents/` |
| autosave, with tests | `src/ui/src/data/autosave.ts` |
| the editor in Markdown mode, making one in either mode, and copying between them | `src/ui/src/data/editor.ts` |
| what both modes share: tables, widgets, undo | `src/ui/src/data/editing.ts` |
| Docs mode: its lines, code, marks and keys | `src/ui/src/data/docsEditor.ts` |
| what keys and buttons do in Docs mode, with tests | `src/ui/src/data/docsKeys.ts` |
| what is pasted into it | `src/ui/src/data/docsPaste.ts` |
| from Markdown to Docs mode and back, with tests | `src/ui/src/data/docsText.ts` |
| adding, moving and deleting tables, and adding dividers, with tests | `src/ui/src/data/blocks.ts` |
| in Markdown mode, changes to the text for marks and lists, with tests | `src/ui/src/data/source.ts` |
| what each part of the Markdown is, with tests | `src/ui/src/data/markdown.ts` |
| in Markdown mode, what keys do in code, in table headers and to leave formatting, with tests | `src/ui/src/data/typing.ts` |
| drawing that over the text in Markdown mode, unless it is edited | `src/ui/src/data/formatting.ts` |
| what grid blocks are: places, sizes, drops and changes to them, with tests | `src/ui/src/data/grid.ts` |
| dragging a widget, and what the blocks of a document share | `src/ui/src/data/gridSpace.svelte.ts` |
| a grid block, and the panel that adds and sets up widgets | `GridBlock` and `WidgetPanel` in `src/ui/src/components/documents/`, `src/ui/src/data/gridView.ts` |
| the fonts to choose from, only the system's for now | `src/ui/src/data/fonts.ts` |
| floating windows, with tests | `src/ui/src/data/floating.ts`, `place.ts` |
| the editor, toolbar, a link's address, a table's handle, menu and settings | `Editor`, `Toolbar`, `LinkForm`, `TableHandle`, `TextMenu` and `DocumentSettings` in `src/ui/src/components/documents/`, the look in `theme.css` |
| undo that is still there after a reload, with tests | `src/ui/src/data/undo.ts` |
| which addresses a link can have, with tests | `src/ui/src/data/links.ts` |

Claude's choices, not confirmed by the owner:

- Undo keeps the last 200 changes of each document, up to 1 MB. It is dropped when the document was changed elsewhere, since the steps no longer fit.
- Links open in a new tab, and while editing only with Cmd or Ctrl. Only web, mail and phone addresses are links, since another could run code.
- Checkboxes work without going into the text, also while reading, and that is saved.
- A new line in the Markdown is a new line on the page. `---` is always a divider, and HTML is shown as text. Markdown has no underline, so that is `<u>`.
- A table's cells hold lines too, so they work the same way.
- Enter after the first line of code (three backticks) adds its end too. Typing the end anyway goes to the one that is there, also right after code on the same line. The two lines with backticks are half as high, so they are only the space around the code when they are not seen.
- Text right below a list or quote is not part of it. Markdown would make it so.
- Typing in an empty header cell puts `**` around the text. Enter in the last cell goes below the table.
- Escape makes a new line only when there is no plain one below. On an empty list line it takes the marker away.
- Enter goes on with a list, and Tab moves its line deeper.
- Clicking below the text continues on the last line. A new table goes after the line with the cursor. There is always a line above and below a table, to type in.
- With all cells of a table selected it deletes the table.
- In Markdown mode, pasting takes only the text. Docs mode keeps formatting, also from Google Docs and web pages: headings, lists, tables, links, code and marks. A table from a document stays a table, and text copied from a document in the other mode is converted.
- Paste in the menu works only over https or on the computer Cove runs on, since browsers allow it nowhere else. The keys always work. Shift and a right click open the browser's own menu, with its spelling.
- While reading, a right click is the browser's own.
- A finger cannot right-click, so on a touch screen a tap on a table's handle opens the menu.
- With the handle focused, the up and down arrows move the table.
- A document with a block this version does not know is not opened, and its file is left as it is.

For Docs mode:

- `- `, `1. ` and `[] ` start a list, as in Google Docs. No other Markdown does anything. Undo gives back what was typed.
- The toolbar has a menu for the style (normal, headings 1 to 3, quote, code) and buttons for the three lists. Buttons light up for what the cursor is in.
- Cmd+K opens a small form for a link's address. An address that is typed becomes a link after a space or Enter.
- Enter on an empty item moves it out one level, and then ends the list. After a heading comes normal text. Shift and Enter stay in the item. The third Enter at the end of code leaves it.
- Backspace at the start of a line first takes away what it is: heading, list, quote or code.
- Numbers count by themselves, and a list inside a list starts at 1.
- What Cove cannot show in another way, such as `![picture](address)`, shows as it was typed and is saved unchanged.
- **Lines that were not changed are saved exactly as they were typed**, such as `* item` or `__bold__`. Changed ones are written in Cove's own way: `-`, `**`, `*`. Where `**` would not work, such as in the middle of a word next to a quote sign, it is `<b>`. Signs that would mean something get a backslash.
- Lost when saved: formatting on only the spaces around text, and spaces at the start of an item, heading or quote.
- Switching modes forgets what could be undone.

What is written is read again to check it before it is saved. Tests did this for 31,000 random documents, and 1,000 of them are made in every run of the tests.

For grid blocks:

- A document has the font of all of Cove, chosen in Settings, until it gets its own. For now the only font is the system's. More will be added later (agreed), as part of Cove's build, so nothing comes from another server.
- A document can be 12 to 32 columns wide, but not narrower than its widgets need.
- A new widget goes below the line with the cursor, on the left. In a list, quote or code it goes below all of that.
- A block that is exactly as large as its widgets stays so: it grows and shrinks with them, and they stay close together. A widget dropped past the middle of another goes below it. In a block that was made higher, they stay where they are put.
- On the right side everything is mirrored, so the corner to resize a widget is at its bottom left.
- Backspace after a block, or Delete before it, first chooses the widget and then deletes it. In a locked block it does nothing. An empty line after a block goes first.
- With a widget chosen: arrows move it, Shift and arrows resize it, Delete deletes it, Escape goes back to the text.
- A copied widget gets a new id. What is pasted is checked, since it can come from anywhere.
- There is always a line above, below and between blocks, to type on.

Known: a widget that goes to another block starts again, so what was typed in it and not saved is lost. Settings changed with undo while the widget's panel is open do not show in the panel until it is opened again.

Not built: colouring of code.

In a document of 3,500 lines, a key took about 20 ms before there were two modes, nearly all of it in ProseMirror, and in Docs mode it takes about 8 ms.

Tried with a script in Chrome, with typing and a mouse: all of the above except touch, the browser's spelling menu and the arrows on the handle. The phone layout was only looked at. **Not tried:** Safari, a real phone and its keyboard.

Grid blocks were tried in the same way with the demo plugin's widget: adding, setting up, using while locked, dragging into text and other blocks, a long press on an emulated touch screen, resizing, undo also after a reload, copying, every font, and an emulated phone. They were tried again in Docs mode, and the text in both modes.
