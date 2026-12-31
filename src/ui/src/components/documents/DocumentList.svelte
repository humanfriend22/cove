<script lang="ts">
  import { Collapsible, ContextMenu, DropdownMenu } from 'bits-ui';
  import { SvelteSet } from 'svelte/reactivity';
  import type { DocumentInfo, PageInfo } from '#protocol/browser.ts';
  import Confirm from '../Confirm.svelte';
  import Icon from '../Icon.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import { describeTime } from '../../data/time.ts';
  import { router } from '../../router.ts';

  interface Props {
    // The open document
    current: string | undefined;
  }
  const { current }: Props = $props();

  const STORAGE_KEY = 'document-folders';
  const opened = new SvelteSet<string>(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
  $effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened])));

  // The folders around the open document open with it, and can then be closed
  const around = $derived(cove.documents?.find(({ id }) => id === current)?.folder);
  $effect(() => {
    void current;
    const names = around?.split('/') ?? [];
    names.forEach((_, index) => opened.add(names.slice(0, index + 1).join('/')));
  });

  let search = $state('');
  // A document's id or a folder's path
  let renaming = $state<string>();
  let deleting = $state<string>();

  const asked = $derived(cove.documents?.find(({ id }) => id === deleting));
  const words = $derived(search.trim().toLowerCase());
  const found = $derived(
    (cove.documents ?? [])
      .filter(({ title }) => title.toLowerCase().includes(words))
      .sort((a, b) => a.title.localeCompare(b.title)),
  );

  const nameOf = (path: string) => path.split('/').at(-1)!;
  const parentOf = (path: string) => path.split('/').slice(0, -1).join('/') || null;
  const foldersIn = (parent: string | null) =>
    cove.folders.filter(path => parentOf(path) === parent);

  const open = (id: string, search = '') =>
    router.navigate('/documents/:id', { params: { id }, search });

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (reason) {
      showError((reason as Error).message);
    }
  }

  const createDocument = (folder: string | null) =>
    attempt(async () => {
      const id = await request('document.create', { folder });
      if (folder) opened.add(folder);
      search = '';
      await open(id, '?edit');
    });

  const createFolder = (parent: string | null) =>
    attempt(async () => {
      const taken = new Set(foldersIn(parent).map(path => nameOf(path).toLowerCase()));
      let name = 'New folder';
      for (let number = 2; taken.has(name.toLowerCase()); number++) name = `New folder ${number}`;
      await request('folder.create', { parent, name });
      if (parent) opened.add(parent);
      renaming = parent ? `${parent}/${name}` : name;
    });

  // Keeps folders open under their new path
  function keepOpen(from: string, to: string) {
    // A copy, since the loop adds to the set
    for (const path of Array.from(opened)) {
      if (path !== from && !path.startsWith(`${from}/`)) continue;
      opened.delete(path);
      opened.add(to + path.slice(from.length));
    }
  }

  function rename(key: string, before: string, value: string, isFolder: boolean) {
    // Esc already ended it, and removing the input leaves it too
    if (renaming !== key) return;
    renaming = undefined;
    const name = value.trim();
    if (!name || name === before) return;
    void attempt(async () => {
      if (!isFolder) return request('document.update', { id: key, title: name });
      await request('folder.update', { path: key, name });
      keepOpen(key, parentOf(key) ? `${parentOf(key)}/${name}` : name);
    });
  }

  const moveDocument = (id: string, folder: string | null) =>
    attempt(async () => {
      await request('document.update', { id, folder });
      if (folder) opened.add(folder);
    });

  const moveFolder = (path: string, parent: string | null) =>
    attempt(async () => {
      await request('folder.update', { path, parent });
      keepOpen(path, parent ? `${parent}/${nameOf(path)}` : nameOf(path));
      if (parent) opened.add(parent);
    });

  // What is dragged, and the folder it would go to: null is the top, undefined nowhere
  let dragged = $state<{ from: string | null; id?: string; path?: string }>();
  let target = $state<string | null>();
  const OPEN_AFTER = 600;

  // A closed folder opens when something is held over it
  $effect(() => {
    const path = target;
    if (!path || opened.has(path)) return;
    const timer = setTimeout(() => opened.add(path), OPEN_AFTER);
    return () => clearTimeout(timer);
  });

  function startDrag(event: DragEvent, what: NonNullable<typeof dragged>) {
    // Not the link's address, which the text of a document would take
    event.dataTransfer?.clearData();
    event.dataTransfer?.setData('application/x-cove-document', '');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    dragged = what;
  }

  function endDrag() {
    dragged = target = undefined;
  }

  // Not where it is already, and a folder not into itself
  const canDrop = (to: string | null) =>
    !!dragged && dragged.from !== to && !`${to}/`.startsWith(`${dragged.path}/`);

  function dragOver(event: DragEvent, to: string | null) {
    // Or the folder around it would take it
    event.stopPropagation();
    target = canDrop(to) ? to : undefined;
    if (target !== undefined) event.preventDefault();
  }

  function drop(event: DragEvent, to: string | null) {
    event.stopPropagation();
    if (!canDrop(to)) return;
    event.preventDefault();
    if (dragged?.id) void moveDocument(dragged.id, to);
    else if (dragged?.path) void moveFolder(dragged.path, to);
    endDrag();
  }

  const pin = (id: string) => request('document.pin', { id });
  // The page stays, so that pinning again brings back its name and icon
  const unpin = ({ id, label, slug, icon }: PageInfo) =>
    request('page.save', { id, label, slug, icon, inSidebar: false });

  // The widgets that show the document that is asked about
  let shownBy = $state<string[]>([]);
  const askToDelete = (id: string) =>
    attempt(async () => {
      shownBy = await request('document.widgets', { id });
      deleting = id;
    });

  async function remove(id: string) {
    await request('document.delete', { id });
    deleting = undefined;
    if (id === current) await router.navigate('/documents');
  }

  // Or the closing menu would take the focus from the name's input
  function keepFocus(event: Event) {
    if (renaming) event.preventDefault();
  }
</script>

{#snippet targets(
  Menu: typeof ContextMenu,
  from: string | null,
  exclude: string | undefined,
  move: (to: string | null) => void,
)}
  {const folders = $derived(
    cove.folders.filter(
      path => path !== from && path !== exclude && !path.startsWith(`${exclude}/`),
    ),
  )}
  <Menu.Sub>
    <Menu.SubTrigger><Icon name="folder-input" size={16} /> Move to</Menu.SubTrigger>
    <Menu.Portal>
      <Menu.SubContent>
        {#if from !== null}
          <Menu.Item onSelect={() => move(null)}>Top</Menu.Item>
        {/if}
        {#each folders as path (path)}
          <Menu.Item onSelect={() => move(path)}>{path}</Menu.Item>
        {/each}
        {#if from === null && !folders.length}
          <Menu.Item disabled>No other locations available</Menu.Item>
        {/if}
      </Menu.SubContent>
    </Menu.Portal>
  </Menu.Sub>
{/snippet}

{#snippet documentMenu(Menu: typeof ContextMenu, document: DocumentInfo)}
  <Menu.Item onSelect={() => (renaming = document.id)}>
    <Icon name="pencil" size={16} /> Rename
  </Menu.Item>
  {const pinned = $derived(
    cove.pages.find(page => page.document === document.id && page.inSidebar),
  )}
  <Menu.Item onSelect={() => attempt(() => (pinned ? unpin(pinned) : pin(document.id)))}>
    <Icon name={pinned ? 'pin-off' : 'pin'} size={16} />
    {pinned ? 'Unpin from sidebar' : 'Pin to sidebar'}
  </Menu.Item>
  {@render targets(Menu, document.folder, undefined, to => moveDocument(document.id, to))}
  <Menu.Item class="danger" onSelect={() => askToDelete(document.id)}>
    <Icon name="trash" size={16} /> Delete
  </Menu.Item>
{/snippet}

{#snippet folderMenu(Menu: typeof ContextMenu, path: string)}
  <Menu.Item onSelect={() => createDocument(path)}>
    <Icon name="file-plus" size={16} /> New document
  </Menu.Item>
  <Menu.Item onSelect={() => createFolder(path)}>
    <Icon name="folder-plus" size={16} /> New folder
  </Menu.Item>
  <Menu.Item onSelect={() => (renaming = path)}><Icon name="pencil" size={16} /> Rename</Menu.Item>
  {@render targets(Menu, parentOf(path), path, to => moveFolder(path, to))}
  <Menu.Item class="danger" onSelect={() => attempt(() => request('folder.delete', { path }))}>
    <Icon name="trash" size={16} /> Delete
  </Menu.Item>
{/snippet}

{#snippet nameInput(key: string, name: string, isFolder: boolean)}
  <input
    value={name}
    aria-label="Name"
    onblur={event => rename(key, name, event.currentTarget.value, isFolder)}
    onkeydown={event => {
      if (event.key === 'Enter') rename(key, name, event.currentTarget.value, isFolder);
      if (event.key === 'Escape') renaming = undefined;
    }}
    {@attach node => node.select()}
  />
{/snippet}

<!-- A row's own entries, from its button and from a right click -->
{#snippet row(
  label: string,
  main: import('svelte').Snippet,
  menu: import('svelte').Snippet<[typeof ContextMenu]>,
)}
  <ContextMenu.Root>
    <ContextMenu.Trigger>
      {#snippet child({ props })}
        <div {...props} class="row">
          {@render main()}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger class="more" aria-label="Options for {label}">
              <Icon name="ellipsis" size={16} />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content align="start" onCloseAutoFocus={keepFocus}>
                {@render menu(DropdownMenu as unknown as typeof ContextMenu)}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      {/snippet}
    </ContextMenu.Trigger>
    <ContextMenu.Portal>
      <ContextMenu.Content aria-label={label} onCloseAutoFocus={keepFocus}>
        {@render menu(ContextMenu)}
      </ContextMenu.Content>
    </ContextMenu.Portal>
  </ContextMenu.Root>
{/snippet}

{#snippet documentRow(document: DocumentInfo)}
  <li>
    {#if renaming === document.id}
      {@render nameInput(document.id, document.title, false)}
    {:else}
      {#snippet main()}
        <a
          href="/documents/{document.id}"
          aria-current={document.id === current ? 'page' : undefined}
          ondragstart={event => startDrag(event, { from: document.folder, id: document.id })}
          ondragend={endDrag}
        >
          <Icon name="file-text" size={16} />
          <span>{document.title}</span>
          <small class="muted">
            {#if words && document.folder}{document.folder},{/if}
            {describeTime(document.updatedAt)}
          </small>
        </a>
      {/snippet}
      {#snippet menu(Menu: typeof ContextMenu)}
        {@render documentMenu(Menu, document)}
      {/snippet}
      {@render row(document.title, main, menu)}
    {/if}
  </li>
{/snippet}

{#snippet level(parent: string | null)}
  {#each foldersIn(parent) as path (path)}
    <li
      class={{ 'drop-target': target === path }}
      ondragover={event => dragOver(event, path)}
      ondrop={event => drop(event, path)}
    >
      <Collapsible.Root
        bind:open={() => opened.has(path), open => (open ? opened.add(path) : opened.delete(path))}
      >
        {#if renaming === path}
          {@render nameInput(path, nameOf(path), true)}
        {:else}
          {#snippet main()}
            <Collapsible.Trigger
              class="folder"
              draggable="true"
              ondragstart={event => startDrag(event, { from: parentOf(path), path })}
              ondragend={endDrag}
            >
              <Icon name={opened.has(path) ? 'chevron-down' : 'chevron-right'} size={16} />
              <span>{nameOf(path)}</span>
            </Collapsible.Trigger>
          {/snippet}
          {#snippet menu(Menu: typeof ContextMenu)}
            {@render folderMenu(Menu, path)}
          {/snippet}
          {@render row(nameOf(path), main, menu)}
        {/if}
        <Collapsible.Content>
          <ul>
            {@render level(path)}
          </ul>
        </Collapsible.Content>
      </Collapsible.Root>
    </li>
  {/each}
  {#each found.filter(({ folder }) => folder === parent) as document (document.id)}
    {@render documentRow(document)}
  {/each}
{/snippet}

<div class="files">
  <div class="files-bar">
    <button type="button" class="primary" onclick={() => createDocument(null)}>
      <Icon name="file-plus" size={16} /> New document
    </button>
    <button type="button" onclick={() => createFolder(null)}>
      <Icon name="folder-plus" size={16} /> New folder
    </button>
  </div>
  <input
    type="search"
    placeholder="Search documents"
    aria-label="Search documents"
    bind:value={search}
  />
  <ul
    class={['tree', { 'drop-target': target === null }]}
    ondragover={event => !words && dragOver(event, null)}
    ondragleave={() => (target = undefined)}
    ondrop={event => !words && drop(event, null)}
  >
    {#if words}
      <!-- Folders are left out, so nothing found is hidden in a closed one -->
      {#each found as document (document.id)}
        {@render documentRow(document)}
      {:else}
        <li class="nothing muted">No document has this in its name.</li>
      {/each}
    {:else}
      {@render level(null)}
      {#if cove.documents && !cove.documents.length && !cove.folders.length}
        <li class="nothing muted">You have no documents yet.</li>
      {/if}
    {/if}
  </ul>
</div>

{#if asked}
  {#key asked.id}
    <Confirm
      floating
      question={`Delete "${asked.title}"?`}
      effects={[
        ...shownBy.map(name => `${name} shows it`),
        'It is moved to the .trash folder in your documents.',
      ]}
      onkeep={() => (deleting = undefined)}
      ondelete={() => remove(asked.id)}
    />
  {/key}
{/if}

<style>
  .files {
    flex: 1;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    width: 100%;
    min-height: 0;
  }

  .files-bar {
    flex: none;
    display: flex;
  }

  .files-bar button {
    flex: auto;
    min-width: 0;
    white-space: nowrap;
  }

  /* There is only room for the names beside a document */
  @media (min-width: 48.01rem) {
    .files-bar :global(svg),
    small {
      display: none;
    }
  }

  /* Or a long list would squeeze it */
  input[type='search'] {
    flex: none;
  }

  ul {
    display: flex;
    flex-direction: column;
  }

  .tree {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  li input {
    width: 100%;
  }

  .row {
    display: flex;
    align-items: center;
    -webkit-touch-callout: none;
  }

  .row a,
  .row :global(.folder) {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 0.5rem;
    min-width: 0;
  }

  .row :global(svg) {
    flex: none;
  }

  small {
    flex: none;
    margin-left: auto;
  }

  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .row :global(.more) {
    flex: none;
    display: grid;
    place-items: center;
    opacity: 0;
  }

  .row:hover :global(.more),
  .row :global(.more:focus-visible),
  .row :global(.more[data-state='open']) {
    opacity: 1;
  }

  /* A finger cannot hover */
  @media (hover: none) {
    .row :global(.more) {
      opacity: 1;
    }
  }
</style>
