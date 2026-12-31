<script lang="ts">
  import { ContextMenu, DropdownMenu } from 'bits-ui';
  import type { LayoutProps } from 'sv-router';
  import Confirm from '../../components/Confirm.svelte';
  import Icon from '../../components/Icon.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { cove, follow, request } from '../../data/cove.svelte.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import {
    countRecords,
    deleteRecords,
    describeUses,
    screen,
    selected,
  } from '../../data/collectionScreen.svelte.ts';
  import { router } from '../../router.ts';

  const { children, route }: LayoutProps = $props();

  $effect(() => follow({ topic: 'collections' }));

  let search = $state('');
  let renaming = $state<string>();
  let deleting = $state<string>();

  const current = $derived(
    cove.collections?.find(({ id }) => route.pathname === `/collections/${id}`),
  );

  const shown = $derived(
    (cove.collections ?? []).filter(({ label }) =>
      label.toLowerCase().includes(search.trim().toLowerCase()),
    ),
  );
  const asked = $derived(cove.collections?.find(({ id }) => id === deleting));
  const effects = $derived([
    'Its records are removed for good.',
    ...describeUses(asked?.uses ?? []),
    'Widgets in documents may use it too.',
  ]);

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

  const open = (id: string) => router.navigate('/collections/:id', { params: { id } });

  async function attempt(work: () => Promise<unknown>) {
    try {
      await work();
    } catch (reason) {
      showError((reason as Error).message);
    }
  }

  // The first of "Untitled", "Untitled 2" and so on that is free
  function freeLabel() {
    const taken = new Set(cove.collections?.map(({ label }) => label));
    let label = 'Untitled';
    for (let number = 2; taken.has(label); number++) label = `Untitled ${number}`;
    return label;
  }

  const create = () =>
    attempt(async () => {
      const id = await request('collection.create', { label: freeLabel() });
      search = '';
      await open(id);
    });

  function rename(id: string, label: string) {
    // Esc already ended it, and removing the input leaves it too
    if (renaming !== id) return;
    renaming = undefined;
    const before = cove.collections?.find(collection => collection.id === id)?.label;
    if (label.trim() && label !== before) {
      void attempt(() => request('collection.update', { id, label }));
    }
  }

  // Its first cell that takes typing is opened
  const addRecord = ({ id, fields }: NonNullable<typeof current>) =>
    attempt(async () => {
      const [record] = await request('records.save', { collection: id, records: [{}] });
      const field = fields.find(({ kind }) => kind !== 'boolean');
      if (field) screen.editing = { record: record!, field: field.id };
    });

  async function remove(id: string) {
    await request('collection.delete', { id });
    deleting = undefined;
    if (route.pathname === `/collections/${id}`) await router.navigate('/collections');
  }

  // Or the closing menu would take the focus from the name's input
  function keepFocus(event: Event) {
    if (renaming) event.preventDefault();
  }
</script>

<!-- The same entries for the button and for a right click -->
{#snippet menu(Item: typeof ContextMenu.Item, id: string)}
  <Item onSelect={() => (renaming = id)}><Icon name="pencil" size={16} /> Rename</Item>
  <Item class="danger" onSelect={() => (deleting = id)}>
    <Icon name="trash" size={16} /> Delete
  </Item>
{/snippet}

<div class="collections">
  <nav aria-label="Collections">
    <input type="search" placeholder="Search" aria-label="Search collections" bind:value={search} />
    <ul bind:this={list}>
      {#each shown as { id, label } (id)}
        <li>
          {#if renaming === id}
            <input
              value={label}
              aria-label="Name"
              onblur={event => rename(id, event.currentTarget.value)}
              onkeydown={event => {
                if (event.key === 'Enter') rename(id, event.currentTarget.value);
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
                      href="/collections/{id}"
                      aria-current={route.pathname === `/collections/${id}` ? 'page' : undefined}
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
    <button type="button" onclick={create}><Icon name="plus" size={16} /> New collection</button>
    {#if current}
      <div class="collection-actions">
        <div class="pair">
          <button type="button" onclick={() => addRecord(current)}>
            <Icon name="plus" size={16} /> New record
          </button>
          <button type="button" onclick={() => (screen.editingFields = true)}>
            <Icon name="columns-3-cog" size={16} /> Edit fields
          </button>
        </div>
        {#if screen.deletable.length}
          <button
            type="button"
            class="danger"
            onclick={() => deleteRecords(current.id, screen.deletable)}
          >
            <Icon name="trash" size={16} /> Delete {countRecords(screen.deletable)}
          </button>
        {/if}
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
      </div>
    {/if}
  </nav>
  <div class="content">{@render children()}</div>
</div>

{#if asked}
  {#key asked.id}
    <Confirm
      floating
      question={`Delete "${asked.label}"?`}
      {effects}
      onkeep={() => (deleting = undefined)}
      ondelete={() => remove(asked.id)}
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
    width: 12.5rem;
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

  /* Both names fit beside each other in the narrow column only without icons */
  @media (min-width: 48.01rem) {
    .pair :global(svg) {
      display: none;
    }
  }

  ul {
    flex: 0 1 auto;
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

  /* The lower half is for actions, however short the list is */
  .collection-actions {
    flex: none;
    display: flex;
    flex-direction: column;
    height: 50%;
    overflow-y: auto;
    margin-top: auto;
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

    /* As high as what is in it, so the table starts right below */
    .collection-actions {
      height: auto;
      overflow: visible;
    }
  }
</style>
