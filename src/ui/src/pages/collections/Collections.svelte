<script lang="ts">
  import { ContextMenu, DropdownMenu } from 'bits-ui';
  import type { LayoutProps } from 'sv-router';
  import Confirm from '../../components/Confirm.svelte';
  import Icon from '../../components/Icon.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { findFreeLabel } from '../../data/collections.ts';
  import { cove, follow, request } from '../../data/cove.svelte.ts';
  import { tryOrShowError } from '../../data/notices.svelte.ts';
  import { countRecords, deleteRecords, describeUses, screen, selected } from '../../data/collectionScreen.svelte.ts';
  import { router } from '../../router.ts';

  const { children, route }: LayoutProps = $props();

  $effect(() => follow({ topic: 'collections' }));

  let search = $state('');
  let renaming = $state<string>();
  let deleting = $state<string>();

  const current = $derived(cove.collections?.find(({ id }) => route.pathname === `/cove/collections/${id}`));

  const shown = $derived(
    (cove.collections ?? []).filter(({ label }) => label.toLowerCase().includes(search.trim().toLowerCase())),
  );
  const collectionToDelete = $derived(cove.collections?.find(({ id }) => id === deleting));
  const effects = $derived(['Its records are removed for good.', ...describeUses(collectionToDelete?.uses ?? [])]);

  let list = $state<HTMLElement>();
  let isScrolled = false;
  // Only when the page loads, so the list does not move under a finger afterwards
  $effect(() => {
    if (isScrolled || !current || !list) return;
    isScrolled = true;
    list.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  });

  // Going elsewhere drops the question
  $effect(() => {
    void route.pathname;
    deleting = undefined;
  });

  const openCollection = (id: string) => router.navigate('/cove/collections/:id', { params: { id } });

  const createCollection = () =>
    tryOrShowError(async () => {
      const { id } = await request('collection.create', { label: findFreeLabel('Untitled') });
      search = '';
      await openCollection(id);
    });

  function renameCollection(id: string, label: string) {
    // Esc already ended it, and removing the input leaves it too
    if (renaming !== id) return;
    renaming = undefined;
    const before = cove.collections?.find(collection => collection.id === id)?.label;
    if (label.trim() && label !== before) {
      void tryOrShowError(() => request('collection.update', { id, label }));
    }
  }

  // Its first cell that takes typing is opened
  const addRecord = ({ id, fields }: NonNullable<typeof current>) =>
    tryOrShowError(async () => {
      const [record] = await request('records.save', { collection: id, records: [{}] });
      const field = fields.find(({ kind }) => kind !== 'boolean');
      if (field) screen.editing = { record: record!, field: field.id };
    });

  async function deleteCollection(id: string) {
    await request('collection.delete', { id });
    deleting = undefined;
    if (route.pathname === `/cove/collections/${id}`) await router.navigate('/cove/collections');
  }

  // Or the closing menu would take the focus from the name's input
  function keepFocus(event: Event) {
    if (renaming) event.preventDefault();
  }
</script>

<!-- The same entries for the button and for a right click -->
{#snippet menu(Item: typeof ContextMenu.Item, id: string)}
  <Item onSelect={() => (renaming = id)}><Icon name="pencil" size={16} /> Rename</Item>
  <Item class="danger" onSelect={() => (deleting = id)}><Icon name="trash" size={16} /> Delete</Item>
{/snippet}

<div class="collections">
  <nav aria-label="Collections">
    <div class="collection-actions">
      <button type="button" onclick={createCollection}><Icon name="plus" size={16} /> New collection</button>
      {#if current}
        <div class="pair">
          <button type="button" onclick={() => addRecord(current)}><Icon name="plus" size={16} /> New record</button>
          <button type="button" onclick={() => (screen.editingFields = true)}>
            <Icon name="columns-3-cog" size={16} /> Edit fields
          </button>
        </div>
        <button
          type="button"
          class="danger"
          disabled={!screen.deletable.length}
          onclick={() => deleteRecords(current.id, screen.deletable)}
        >
          <Icon name="trash" size={16} /> Delete {screen.deletable.length ? countRecords(screen.deletable) : 'records'}
        </button>
        <SwitchField
          label="Show deleted"
          bind:checked={
            () => screen.showDeleted,
            shown => {
              screen.showDeleted = shown;
              selected.clear();
            }
          }
        />
      {/if}
    </div>
    <input type="search" placeholder="Search" aria-label="Search collections" bind:value={search} />
    <ul bind:this={list}>
      {#each shown as { id, label } (id)}
        <li>
          {#if renaming === id}
            <input
              value={label}
              aria-label="Name"
              onblur={event => renameCollection(id, event.currentTarget.value)}
              onkeydown={event => {
                if (event.key === 'Enter') renameCollection(id, event.currentTarget.value);
                if (event.key === 'Escape') renaming = undefined;
              }}
              {@attach node => node.select()}
            />
          {:else}
            <ContextMenu.Root>
              <ContextMenu.Trigger>
                {#snippet child({ props })}
                  <div {...props}>
                    <a
                      href="/cove/collections/{id}"
                      aria-current={route.pathname === `/cove/collections/${id}` ? 'page' : undefined}
                    >
                      {label}
                    </a>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger aria-label="Options for {label}">
                        <Icon name="ellipsis" size={16} />
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content align="start" onCloseAutoFocus={keepFocus}>
                          {@render menu(DropdownMenu.Item, id)}
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                {/snippet}
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content aria-label={label} onCloseAutoFocus={keepFocus}>
                  {@render menu(ContextMenu.Item, id)}
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          {/if}
        </li>
      {/each}
    </ul>
  </nav>
  <div class="content">{@render children()}</div>
</div>

{#if collectionToDelete}
  {#key collectionToDelete.id}
    <Confirm
      floating
      question={`Delete "${collectionToDelete.label}"?`}
      {effects}
      onkeep={() => (deleting = undefined)}
      ondelete={() => deleteCollection(collectionToDelete.id)}
    />
  {/key}
{/if}

<style>
  .collections {
    display: flex;
    height: calc(100dvh - var(--bar-height));
  }

  nav {
    flex: none;
    display: flex;
    flex-direction: column;
    width: 16rem;
    min-height: 0;
  }

  /* Or a long list would squeeze it */
  input[type='search'] {
    flex: none;
  }

  .pair {
    flex: none;
    display: flex;
    gap: 0.5rem;
  }

  .pair button {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
  }

  ul {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    overflow-y: auto;
  }

  li input {
    width: 100%;
  }

  li > div {
    display: flex;
    align-items: center;
    -webkit-touch-callout: none;
  }

  a {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  li :global(button) {
    flex: none;
    display: grid;
    place-items: center;
    opacity: 0;
  }

  li > div:hover :global(button),
  li :global(button:focus-visible),
  li :global(button[data-state='open']) {
    opacity: 1;
  }

  /* A finger cannot hover */
  @media (hover: none) {
    li :global(button) {
      opacity: 1;
    }
  }

  .collection-actions {
    flex: none;
    display: flex;
    flex-direction: column;
  }

  /* The switch before its label */
  .collection-actions :global(.switch-field) {
    flex-direction: row-reverse;
    justify-content: flex-end;
  }

  .content {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
  }

  /* The list above the table, for now */
  @media (max-width: 48rem) {
    .collections {
      flex-direction: column;
    }

    nav {
      width: auto;
      max-height: 60%;
      overflow-y: auto;
    }

    /* Three rows and the gaps between them. The rest is scrolled to */
    ul {
      flex: none;
      max-height: 7rem;
    }
  }
</style>
