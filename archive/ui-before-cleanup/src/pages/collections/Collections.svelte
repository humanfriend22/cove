<script lang="ts">
  import { ContextMenu, DropdownMenu } from 'bits-ui';
  import type { LayoutProps } from 'sv-router';
  import ConfirmCard from '../../components/ConfirmCard.svelte';
  import Icon from '../../components/Icon.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { cove, follow, request } from '../../data/connection.svelte.ts';
  import { showError } from '../../data/notices.svelte.ts';
  import { countRecords, deleteRecords } from '../../data/records.ts';
  import { screen, selected } from '../../data/screen.svelte.ts';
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
    ...(asked?.uses.map(
      ({ by, label }) => `${by === 'service' ? 'The service' : 'The card'} ${label} uses it.`,
    ) ?? []),
  ]);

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
      void attempt(() => request('collection.rename', { id, label }));
    }
  }

  // Its first cell that takes typing is opened
  const addRecord = ({ id, fields }: NonNullable<typeof current>) =>
    attempt(async () => {
      const [record] = await request('collection.save', { id, records: [{}] });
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

<div class="collections">
  <nav aria-label="Collections">
    <input type="search" placeholder="Search" aria-label="Search collections" bind:value={search} />
    <ul>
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
                  <div {...props} class="row">
                    <a
                      href="/collections/{id}"
                      aria-current={route.pathname === `/collections/${id}` ? 'page' : undefined}
                    >
                      {label}
                    </a>
                    <DropdownMenu.Root>
                      <DropdownMenu.Trigger class="more" aria-label="Options for {label}">
                        <Icon name="ellipsis" size={16} />
                      </DropdownMenu.Trigger>
                      <DropdownMenu.Portal>
                        <DropdownMenu.Content align="start" onCloseAutoFocus={keepFocus}>
                          <DropdownMenu.Item onSelect={() => (renaming = id)}>
                            <Icon name="pencil" size={16} /> Rename
                          </DropdownMenu.Item>
                          <DropdownMenu.Item class="danger" onSelect={() => (deleting = id)}>
                            <Icon name="trash" size={16} /> Delete
                          </DropdownMenu.Item>
                        </DropdownMenu.Content>
                      </DropdownMenu.Portal>
                    </DropdownMenu.Root>
                  </div>
                {/snippet}
              </ContextMenu.Trigger>
              <ContextMenu.Portal>
                <ContextMenu.Content aria-label={label} onCloseAutoFocus={keepFocus}>
                  <ContextMenu.Item onSelect={() => (renaming = id)}>
                    <Icon name="pencil" size={16} /> Rename
                  </ContextMenu.Item>
                  <ContextMenu.Item class="danger" onSelect={() => (deleting = id)}>
                    <Icon name="trash" size={16} /> Delete
                  </ContextMenu.Item>
                </ContextMenu.Content>
              </ContextMenu.Portal>
            </ContextMenu.Root>
          {/if}
        </li>
      {/each}
    </ul>
    <button type="button" onclick={create}><Icon name="plus" size={16} /> New collection</button>
    {#if current}
      <div class="actions">
        <h2>Actions</h2>
        <button type="button" onclick={() => addRecord(current)}>
          <Icon name="plus" size={16} /> New record
        </button>
        <button type="button" onclick={() => (screen.editingFields = true)}>
          <Icon name="columns-3-cog" size={16} /> Edit fields
        </button>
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
    <ConfirmCard
      question={`Delete "${asked.label}"?`}
      {effects}
      onkeep={() => (deleting = undefined)}
      ondelete={() => remove(asked.id)}
    />
  {/key}
{/if}

<style>
  @layer cove {
    .collections {
      display: flex;
      height: 100dvh;
    }

    nav {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      width: 12.5rem;
      min-height: 0;
      padding: 0.75rem;
      border-right: 1px solid var(--border);
    }

    ul {
      flex: 0 1 auto;
      display: flex;
      flex-direction: column;
      gap: 0.125rem;
      min-height: 0;
      overflow-y: auto;
      padding: 0;
      list-style: none;
    }

    li input {
      width: 100%;
    }

    .row {
      display: flex;
      align-items: center;
      border-radius: var(--radius);
      -webkit-touch-callout: none;
    }

    .row:hover {
      background: var(--secondary);
    }

    .row:has([aria-current]) {
      background: var(--accent);
      color: var(--accent-foreground);
    }

    a {
      flex: 1;
      overflow: hidden;
      padding: 0.5rem 0.75rem;
      color: inherit;
      text-decoration: none;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    a:focus-visible {
      outline-offset: -2px;
    }

    .row :global(.more) {
      flex: none;
      display: grid;
      place-items: center;
      width: 2rem;
      padding: 0;
      border: 0;
      color: inherit;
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

    /* The lower half is for actions, however short the list is */
    .actions {
      flex: none;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      height: 50%;
      overflow-y: auto;
      margin-top: auto;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border);
    }

    h2 {
      margin: 0;
      color: var(--muted-foreground);
      font-size: 0.8125rem;
      font-weight: 500;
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
        border-right: 0;
        border-bottom: 1px solid var(--border);
      }
    }
  }
</style>
