<script lang="ts">
  import { Collapsible, ContextMenu, DropdownMenu } from 'bits-ui';
  import { SvelteSet } from 'svelte/reactivity';
  import type { DocumentInfo } from '#protocol/browser.ts';
  import Confirm from '../Confirm.svelte';
  import Icon from '../Icon.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import { router } from '../../router.ts';

  interface Props {
    // The open document
    current: string | undefined;
  }
  const { current }: Props = $props();

  const STORAGE_KEY = 'document-folders';
  const opened = new SvelteSet<string>(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]'));
  $effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify([...opened])));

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
      await request('folder.rename', { path: key, name });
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
      await request('folder.move', { path, parent });
      keepOpen(path, parent ? `${parent}/${nameOf(path)}` : nameOf(path));
      if (parent) opened.add(parent);
    });

  async function remove(id: string) {
    await request('document.delete', { id });
    deleting = undefined;
    if (current === id) await router.navigate('/documents');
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
  <Menu.Sub>
    <Menu.SubTrigger><Icon name="folder-input" size={16} /> Move to</Menu.SubTrigger>
    <Menu.Portal>
      <Menu.SubContent>
        {#if from !== null}
          <Menu.Item onSelect={() => move(null)}>Top</Menu.Item>
        {/if}
        {#each cove.folders as path (path)}
          {#if path !== from && path !== exclude && !path.startsWith(`${exclude}/`)}
            <Menu.Item onSelect={() => move(path)}>{path}</Menu.Item>
          {/if}
        {/each}
      </Menu.SubContent>
    </Menu.Portal>
  </Menu.Sub>
{/snippet}

{#snippet documentMenu(Menu: typeof ContextMenu, document: DocumentInfo)}
  <Menu.Item onSelect={() => (renaming = document.id)}>
    <Icon name="pencil" size={16} /> Rename
  </Menu.Item>
  {@render targets(Menu, document.folder, undefined, to => moveDocument(document.id, to))}
  <Menu.Item class="danger" onSelect={() => (deleting = document.id)}>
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
          aria-current={current === document.id ? 'page' : undefined}
        >
          <Icon name="file-text" size={16} />
          <span>{document.title}</span>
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
    <li>
      <Collapsible.Root
        bind:open={() => opened.has(path), open => (open ? opened.add(path) : opened.delete(path))}
      >
        {#if renaming === path}
          {@render nameInput(path, nameOf(path), true)}
        {:else}
          {#snippet main()}
            <Collapsible.Trigger class="folder">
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

<nav aria-label="Documents">
  <input type="search" placeholder="Search" aria-label="Search documents" bind:value={search} />
  <ul class="tree">
    {#if words}
      <!-- Folders are left out, so nothing found is hidden in a closed one -->
      {#each found as document (document.id)}{@render documentRow(document)}{/each}
    {:else}
      {@render level(null)}
    {/if}
  </ul>
  <button type="button" onclick={() => createDocument(null)}>
    <Icon name="file-plus" size={16} /> New document
  </button>
  <button type="button" onclick={() => createFolder(null)}>
    <Icon name="folder-plus" size={16} /> New folder
  </button>
</nav>

{#if asked}
  {#key asked.id}
    <Confirm
      floating
      question={`Delete "${asked.title}"?`}
      effects={['It is moved to the .trash folder in your documents.']}
      onkeep={() => (deleting = undefined)}
      ondelete={() => remove(asked.id)}
    />
  {/key}
{/if}

<style>
  nav {
    flex: none;
    display: flex;
    flex-direction: column;
    width: 15rem;
    min-height: 0;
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

  @media (max-width: 48rem) {
    nav {
      width: auto;
      max-height: 40%;
    }
  }
</style>
