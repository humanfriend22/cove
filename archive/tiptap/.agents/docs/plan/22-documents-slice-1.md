# Documents, slice 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Documents screen with folders, tabs and a TipTap editor that saves to files.

**Architecture:** `core/documents.ts` owns the files in `data/documents/`. The browser gets the list over a `documents` topic and reads and saves one document with requests on the existing socket. The parts with logic (autosave, tabs, slash list) are plain TypeScript with tests, and the Svelte files only draw.

**Tech Stack:** TipTap 3.35 (MIT), Svelte 5, Bits UI, sv-router, Vite+.

**Spec:** `.agents/docs/plan/21-documents.md`

## Global Constraints

- **No git commands.** A task ends with `mise run check` and `vp test run` passing, not with a commit.
- Tests go in `tests/`, never in `src/`. Test APIs come from `vite-plus/test`.
- Comments only for what the code cannot say. One line uses `//`.
- No colours, borders, radii or fonts in a component's `<style>`: the look goes in `theme.css` (`20-ui-cleanup.md`).
- Before building a Bits UI control, check https://bits-ui.com/llms.txt. Popups have a `Portal`.
- Icons are `components/Icon.svelte` with Lucide names. No `@lucide/svelte`, no `mode-watcher`.
- TipTap is imported only under the Documents route, so other screens do not load it.
- One definition per type: the protocol's types live in `src/protocol/browser.ts`.

## Blocks in this slice

Text, headings 1 to 3, bulleted, numbered and check lists, quote, divider, code block (no colouring), table, bold, italic, underline, strike, inline code, link.

Math, Mermaid, embeds, code colouring and other extras are added later as TipTap extensions (agreed on 2026-12-29). Pictures, video and audio stay in slice 4, sections in slice 3.

## Claude's calls, for the owner to check

- A deleted document is moved to `data/documents/.trash/`, not erased. No screen shows it.
- One editor exists at a time. Undo history is kept in `localStorage` (agreed), by storing the steps and replaying them. **Redo is lost** on switching tabs.
- The 200 newest undo steps per document are kept, since `localStorage` holds only a few MB.
- On a narrow window the toolbar is along the bottom.
- The open tab is the address. There is no separate "active tab" state.
- A folder can be deleted only when it is empty.
- Files added or renamed by hand are seen after Cove restarts.

## Review Focus

1. A title or folder with `/`, `..`, a leading dot, or one that differs only in case (macOS treats those as one file): refused, and nothing outside `data/documents/` is touched.
2. A file copied in Finder, so two have one `id`: both show, and neither overwrites the other.
3. A file that is broken JSON: skipped with a warning, left as it is, and Cove still starts.
4. A document holding a block this Cove does not know: opens read-only with a message and is never saved, so nothing is dropped.
5. Typing while a save is on its way, or while Cove is unreachable: the newest text is saved in the end, and leaving the tab warns.

---

### Task 0: Make the check pass again (done on 2026-12-29)

The imports of `connection.svelte.ts` now use `cove.svelte.ts`. `mise run check` passes and 23 tests pass.

### Task 1: Documents in files

**Files:** Create `src/core/documents.ts`, `tests/core/documents.test.ts`. Modify `src/protocol/browser.ts`, `src/core/pages.ts` (add `documents` to `RESERVED`), `src/cli/index.ts` (call `openDocuments(COVE_DATA_DIR)`).

**Interfaces, in `protocol/browser.ts`:**

```ts
export interface DocumentInfo {
  id: string;
  title: string;
  // Path from the top, such as 'Notes/School'. Null when in no folder
  folder: string | null;
  updatedAt: number;
}

export interface DocumentData extends DocumentInfo {
  version: number;
  openInEdit: boolean;
  // TipTap JSON
  content: Record<string, unknown>;
}

export const STALE_DOCUMENT = 'This document was changed somewhere else';
```

**Produces, in `core/documents.ts`** (errors are `CoveError`):

```ts
openDocuments(dataDir: string): void
listFolders(): string[]                       // every folder's path, sorted
listDocuments(): DocumentInfo[]               // newest first
readDocument(id: string): DocumentData | null
createDocument(folder: string | null): string // id 'd_' + 8 hex; "Untitled", "Untitled 2", ...
saveDocument(id: string, input: { version: number; content: Record<string, unknown> }): number
updateDocument(id: string, changes: { title?: string; folder?: string | null; openInEdit?: boolean }): void
deleteDocument(id: string): void
createFolder(parent: string | null, name: string): void
renameFolder(path: string, name: string): void
moveFolder(path: string, parent: string | null): void
deleteFolder(path: string): void              // only when it has no documents and no folders
onDocumentsChange(listener: () => void): () => void
```

The file is `{ id, version, openInEdit, content, widgets }`, with `widgets: {}` in this slice. A save keeps `widgets` as it is. Only `saveDocument` raises `version`, so renaming does not make an open editor stale. Writing is to `.<id>.tmp` in the same folder, then `rename`. Names are trimmed, 1 to 200 bytes, without `/` or `\`, not starting with `.`, and unique ignoring case within their folder. A folder path is checked one name at a time, so `..` cannot get out. Scanning skips names starting with `.`. If a known file is gone on read or save, scan once again before giving up.

- [ ] Write the tests, each on a fresh temporary folder (`mkdtempSync`):

```ts
test('a new document is a file named after its title')        // documents/Untitled.json; a second is Untitled 2.json
test('saving raises the version and keeps widgets')            // returns 2 after 1
test('an old version is refused')                              // toThrow(STALE_DOCUMENT), file unchanged
test('renaming and moving keep the id and version')
test('bad names are refused')                                  // test.each: 'a/b', 'a\\b', '..', '.x', '  ', 'x'.repeat(201)
test('names that differ only in case are refused')
test('a folder that does not exist is refused')                // createDocument('../..')
test('a copied file gets its own id')                          // two ids, both files still there
test('a broken file is skipped and left alone')
test('deleting moves the file to .trash')                      // two same titles deleted in turn: both kept
test('a folder with documents or folders cannot be deleted')
test('folders inside folders are listed with their paths')
test('renaming or moving a folder keeps its documents and their ids')
test('a folder cannot be moved into itself or its own folders')
test('the list is found again after a restart')                // openDocuments twice
```

- [ ] Run `vp test run tests/core/documents.test.ts`. Expected: FAIL, module not found.
- [ ] Implement. Run again. Expected: PASS.
- [ ] `mise run check`.

### Task 2: Over the socket

**Files:** Modify `src/protocol/browser.ts`, `src/api/client.ts`, `src/ui/src/data/cove.svelte.ts`.

**Produces:**

- `Topic` gains `{ topic: 'documents' }`.
- `CoreToClient['documents.data'](input: { folders: string[]; documents: DocumentInfo[] }): void`
- `ClientToCore`: `'document.read'({ id }): DocumentData`, `'document.create'({ folder }): string`, `'document.save'({ id, version, content }): number`, `'document.update'({ id, title?, folder?, openInEdit? }): void`, `'document.delete'({ id }): void`, `'folder.create'({ parent, name }): void`, `'folder.rename'({ path, name }): void`, `'folder.move'({ path, parent }): void`, `'folder.delete'({ path }): void`
- `cove.documents: DocumentInfo[] | undefined`, `cove.folders: string[]`

- [ ] Add the types, the handlers (each one line onto `core/documents.ts`; `document.read` throws "This document does not exist any more"), the topic and the `documents.data` handler.
- [ ] `mise run check` and `vp test run`. Expected: pass.

### Task 3: Screen, list and tabs

**Files:** Create `src/ui/src/data/tabs.ts`, `tests/ui/tabs.test.ts`, `src/ui/src/pages/documents/Documents.svelte`, `.../Document.svelte`, `src/ui/src/components/documents/DocumentList.svelte`, `.../TabBar.svelte`. Modify `router.ts`, `Sidebar.svelte` (link "Documents", icon `file-text`, above Collections), `PhoneBar.svelte` (title), `theme.css`.

**Produces, in `data/tabs.ts`** (pure; the component keeps the array in `localStorage` key `document-tabs`):

```ts
openTab(tabs: string[], id: string): string[]                   // at the end, never twice
closeTab(tabs: string[], id: string): { tabs: string[]; next: string | null } // next: right neighbour, else left
pruneTabs(tabs: string[], existing: string[]): string[]
```

- [ ] Write tests for the three, including closing the last tab (`next: null`) and an unknown id (unchanged). Run, see them fail, implement, see them pass.
- [ ] Routes `/documents` and `/documents/:id`, lazy, built like `/collections`.
- [ ] `DocumentList`: search box; a tree of folders that open and close (which are open is kept in `localStorage`), then documents without a folder; "New document" and "New folder" buttons. A row's menu (button and right click, as in `Collections.svelte`): Rename, Move to (submenu of folders), Delete with `Confirm`. A folder's menu: New document here, New folder here, Rename, Move to, Delete.
- [ ] `TabBar`: Bits UI `Tabs.Root` and `Tabs.List` at the top, its value the open address. One `Tabs.Trigger` per document, with a close button beside it (not inside it). Prune only once `cove.documents` has arrived.
- [ ] `Document.svelte`: the title and Edit/Done button, and the content as JSON for now.
- [ ] `mise run check`. Then `mise run dev` and try: create, rename, move, delete, reload keeps tabs, a narrow window (list above the document).

### Task 4: Editor and saving

**Files:** Create `src/ui/src/data/autosave.ts`, `tests/ui/autosave.test.ts`, `src/ui/src/data/editor.ts`, `src/ui/src/components/documents/Editor.svelte`. Modify `Document.svelte`, `package.json`, `theme.css`.

**Produces:**

```ts
// data/autosave.ts, no Svelte and no TipTap in it
export type SaveState = 'saved' | 'waiting' | 'failed' | 'stale';
export class Autosaver {
  constructor(options: {
    version: number;
    save: (version: number, content: Record<string, unknown>) => Promise<number>;
    onState: (state: SaveState, error?: string) => void;
    delay?: number; // 800
  });
  change(content: Record<string, unknown>): void;
  flush(): Promise<void>; // now, and also after a failure
}

// data/editor.ts
export const extensions: () => Extensions;
```

- [ ] `vp add -D @tiptap/core @tiptap/pm @tiptap/starter-kit @tiptap/extension-list @tiptap/extension-table @tiptap/extensions @tiptap/suggestion @tiptap/extension-bubble-menu`
- [ ] Write the autosave tests with `vi.useFakeTimers()`: waits for the delay and saves only the last change; never two saves at once; a change during a save is saved after it with the new version; a failure reports `failed` and `flush` retries with the same content; `STALE_DOCUMENT` reports `stale` and nothing is saved again; `flush` with nothing new does not save. Fail, implement, pass.
- [ ] `extensions()`: `StarterKit` (headings 1 to 3, `link.openOnClick: false`), `TaskList`, `TaskItem` nested, `TableKit`, `Placeholder` ("Type / for blocks").
- [ ] `Editor.svelte`: makes the editor on mount with `enableContentCheck: true`, destroys it on unmount. On `contentError` it is read-only, shows "This document has something this version of Cove cannot show", and never saves. Editable follows the Edit/Done button without counting as a change. Task checkboxes also work while reading, and that is saved.
- [ ] `Document.svelte`: reads the document, one `{#key id}` per document. Flushes on leaving and on `pagehide`; `beforeunload` warns unless `saved`; flushes again when `cove.connected` returns. Shows nothing while saving. `failed` shows the message; `stale` shows it with a Reload button.
- [ ] Edit/Done: starts on from `?edit` or `openInEdit`. A new document is opened with `?edit`. "Open ready to edit" is a switch in the row menu of the title. Changing the title calls `document.update`.
- [ ] Layout from `DESIGN.md` section 7: a 45rem column, text 16px on 26px, title 28px on 36px.
- [ ] `mise run check`, `vp test run`. In the browser: type and reload; stop Cove while typing and start it again; edit in two browser tabs; hand-add an unknown node to a file and restart.

### Task 4b: Undo history that survives

**Files:** Create `src/ui/src/data/history.ts`, `tests/ui/history.test.ts`. Modify `Editor.svelte`, `package.json` (`@tiptap/pm` is already there).

The undo stack of ProseMirror cannot be saved. So the steps are saved, and replayed into a new editor, which builds the stack again. Each replayed transaction gets its old time (`setTime`), so undo groups as before.

**Produces:**

```ts
export interface History {
  // The content before the oldest step
  base: Record<string, unknown>;
  entries: { time: number; steps: unknown[] }[]; // Step.toJSON()
}
export const record: (history: History, transaction: Transaction, schema: Schema) => History; // keeps 200, moving base forward
export const restore: (history: History | null, content: Record<string, unknown>, schema: Schema) => History; // a fresh one unless replaying ends exactly at content
export const load: (id: string) => History | null; // localStorage 'document-history:<id>'
export const store: (id: string, history: History) => void; // gives up quietly when storage is full
```

- [ ] Write the tests with a `Schema` of a document, paragraphs and text: recording then replaying gives the same content; the 201st step drops the first and moves `base`; content changed somewhere else gives an empty history; a broken stored value gives `null`. Fail, implement, pass.
- [ ] `Editor.svelte`: creates the editor with `restore(load(id), content).base`, dispatches the entries without saving or recording them, then records every change. An undo is recorded like any change.
- [ ] Deleting a document removes its history.
- [ ] `mise run check`, `vp test run`. In the browser: type, switch tabs, come back, undo. Then the same with a reload in between.

Replaying an undo makes it a change of its own, so after a switch, undo may first redo what was undone before the switch. **Try this**: if it is annoying, `record` removes the entry an undo cancels instead.

### Task 5: Slash list and toolbar

**Files:** Create `src/ui/src/data/slash.ts`, `tests/ui/slash.test.ts`, `src/ui/src/components/documents/SlashMenu.svelte`, `.../Toolbar.svelte`. Modify `Editor.svelte`, `theme.css`.

**Produces, in `data/slash.ts`:**

```ts
export interface SlashItem {
  label: string;
  icon: string; // Lucide name
  run: (editor: Editor, range: Range) => void;
}
export const SLASH_ITEMS: SlashItem[];
export const filterItems: (query: string) => SlashItem[];
```

Items, in order: Heading, Small heading, Text, List, Numbered list, Checklist, Quote, Divider, Code, Table (3 by 3 with a header row).

- [ ] Test `filterItems`: `''` gives all ten in order; `'tab'` gives Table; `'LIST'` gives List, Numbered list, Checklist; `'zzz'` gives none. Fail, implement, pass.
- [ ] `SlashMenu`: opened by `@tiptap/suggestion` on `/` at the start of a line, 17.5rem wide, up to 21.25rem high, Up, Down, Enter and Esc.
- [ ] `Toolbar`: Bits UI `Toolbar`, a floating vertical rectangle on the right side of the screen, always in the same place (agreed, for now). Bold, Italic, Underline, Strike, Code, Link (an input opens beside it; empty removes the link), then heading, list, checklist, quote, code block and table, then Undo and Redo. In a table also: row below, column right, delete row, delete column, delete table. Every button has an `aria-label`, and `aria-pressed` where it toggles. While reading it is not shown. It never covers text: the column makes room.
- [ ] `mise run check`, `vp test run`. In the browser: each slash item, the shortcuts `#`, `-`, `1.`, `[]`, `>`, `---`, and a `javascript:` link (must not run).

### Task 6: What to audit, and the notes

- [ ] Run `mise run build:ui` and write down the size of the Documents files in `21-documents.md`. Check that the first load does not include TipTap.
- [ ] Add to this file a table of every visible control added, with its file, so the owner can cut from it.
- [ ] Update "What works now" and "Not built yet" in `00-discussion.md`.

## Left out on purpose

Drag handles for blocks, the phone's block bar from `DESIGN.md` section 11, pinning, the widgets (slice 2).
