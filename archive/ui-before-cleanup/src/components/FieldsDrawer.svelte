<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { untrack } from 'svelte';
  import type { CollectionInfo, FieldInfo } from '#protocol/browser.ts';
  import { findCollection } from '../data/collections.ts';
  import { request } from '../data/connection.svelte.ts';
  import { KINDS } from '../data/fields.ts';
  import { showNotice } from '../data/notices.svelte.ts';
  import { screen } from '../data/screen.svelte.ts';
  import Icon from './Icon.svelte';
  import RightSidebar from './RightSidebar.svelte';
  import Select from './Select.svelte';

  const { collection }: { collection: CollectionInfo } = $props();

  interface Row {
    key: number;
    // Undefined until the field is made
    saved: FieldInfo | undefined;
    name: string;
    kind: FieldInfo['kind'];
    choices: string;
    isRemoved: boolean;
  }

  const MOST_CHOICES = 20;
  const kinds = Object.keys(KINDS) as FieldInfo['kind'][];
  const options = kinds.map(value => ({ value, label: KINDS[value] }));

  let keys = 0;
  const toRow = (saved: FieldInfo | undefined): Row => ({
    key: keys++,
    saved,
    name: saved?.label ?? '',
    kind: saved?.kind ?? 'text',
    choices: saved?.choices?.join('\n') ?? '',
    isRemoved: false,
  });

  // What was typed. Nothing changes until Save
  let rows = $state(untrack(() => collection.fields.map(toRow)));
  let isSaving = $state(false);
  let error = $state<string>();

  const listOf = ({ choices }: Row) => [
    ...new Set(
      choices
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean),
    ),
  ];

  // Without a name a new field is not made
  const stays = (row: Row) => !row.isRemoved && (row.saved || row.name.trim());
  const staying = $derived(rows.filter(stays).length);

  // A field whose name was cleared is left as it was
  const isChanged = (row: Row) =>
    row.saved !== undefined &&
    row.name.trim() !== '' &&
    (row.name.trim() !== row.saved.label ||
      row.kind !== row.saved.kind ||
      (row.kind === 'select' && listOf(row).join('\n') !== row.saved.choices?.join('\n')));

  // Values can only be lost when the type changes, or a choice goes away
  const canLose = $derived(
    rows.some(row => {
      const { saved } = row;
      if (!saved || row.isRemoved || !isChanged(row)) return false;
      const list = listOf(row);
      return (
        row.kind !== saved.kind || (saved.choices ?? []).some(choice => !list.includes(choice))
      );
    }),
  );

  const usesOf = ({ saved }: Row) =>
    collection.uses
      .filter(({ fields }) => saved && fields.includes(saved.id))
      .map(({ by, label }) => `${by === 'service' ? 'The service' : 'The card'} ${label} uses it.`);

  // A new Choice field starts with what the records already say, so that they are not emptied
  function setKind(row: Row, kind: FieldInfo['kind']) {
    row.kind = kind;
    const { saved } = row;
    if (kind !== 'select' || row.choices || !saved) return;
    const values = findCollection(collection.id, screen.showDeleted)
      .read()
      .map(record => record[saved.id])
      .filter(value => value !== null && value !== undefined && value !== '');
    row.choices = [...new Set(values.map(String))].slice(0, MOST_CHOICES).join('\n');
  }

  function remove(row: Row) {
    if (row.saved) row.isRemoved = true;
    else rows = rows.filter(other => other !== row);
  }

  const close = () => (screen.editingFields = false);

  // Each row is brought up to date as it is saved, so that trying again after an error is safe.
  // Removals come last, or the only field could go before its replacement is there
  async function save(event: SubmitEvent) {
    event.preventDefault();
    isSaving = true;
    error = undefined;
    const { id } = collection;
    let lost = 0;
    try {
      for (const row of rows.filter(row => !row.isRemoved)) {
        const label = row.name.trim();
        if (!label || (row.saved && !isChanged(row))) continue;
        const { kind } = row;
        const choices = kind === 'select' ? listOf(row) : undefined;
        const values = { id, label, kind, ...(choices && { choices }) };
        let field = row.saved?.id;
        if (field === undefined) field = await request('collection.addField', values);
        else {
          lost += await request('collection.updateField', {
            ...values,
            field,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
        }
        row.saved = { id: field, label, kind, ...(choices && { choices }) };
      }
      for (const row of rows.filter(row => row.isRemoved)) {
        await request('collection.removeField', { id, field: row.saved!.id });
        rows = rows.filter(other => other.key !== row.key);
      }
      close();
    } catch (reason) {
      error = (reason as Error).message;
    }
    if (lost) {
      const what = lost === 1 ? '1 value' : `${lost} values`;
      showNotice({ text: `${what} did not fit and now show as empty` });
    }
    isSaving = false;
  }
</script>

<!-- Clicking outside, or Esc, is the same as Cancel -->
<Dialog.Root open onOpenChange={open => open || close()}>
  <Dialog.Portal>
    <Dialog.Overlay class="drawer-overlay" />
    <Dialog.Content class="drawer" preventScroll={false}>
      <RightSidebar title="Edit fields">
        <form onsubmit={save}>
          {#each rows as row (row.key)}
            {const label = $derived(row.name.trim() || row.saved?.label || 'new field')}
            {#if row.isRemoved}
              <div class="removed">
                <p><s>{row.saved!.label}</s> will be deleted. Its values stay in the database.</p>
                {#each usesOf(row) as use (use)}<p>{use}</p>{/each}
                <button type="button" onclick={() => (row.isRemoved = false)}>
                  <Icon name="undo-2" size={16} /> Undo
                </button>
              </div>
            {:else}
              <fieldset aria-label={label}>
                <div class="line">
                  <input
                    aria-label="Name"
                    placeholder={row.saved?.label ?? 'Name'}
                    bind:value={row.name}
                    {@attach node => {
                      if (!untrack(() => row.saved)) node.focus();
                    }}
                  />
                  <div class="kind">
                    <Select
                      label="Type of {label}"
                      value={row.kind}
                      {options}
                      onchange={kind => kind && setKind(row, kind as FieldInfo['kind'])}
                    />
                  </div>
                  <button
                    type="button"
                    class="icon danger"
                    aria-label="Delete {label}"
                    disabled={staying === 1 && !!stays(row)}
                    onclick={() => remove(row)}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
                {#if row.kind === 'select'}
                  <textarea
                    aria-label="Choices of {label}"
                    placeholder="Choices, one on each line"
                    rows="4"
                    bind:value={row.choices}
                  ></textarea>
                {/if}
              </fieldset>
            {/if}
          {/each}

          <button type="button" onclick={() => rows.push(toRow(undefined))}>
            <Icon name="plus" size={16} /> Add field
          </button>

          {#if error}<p class="error" role="alert">{error}</p>{/if}
          {#if canLose}<p class="warning">Values that do not fit will be emptied.</p>{/if}
          <div class="buttons">
            <button type="button" onclick={close}>Cancel</button>
            <button type="submit" disabled={isSaving}>Save</button>
          </div>
        </form>
      </RightSidebar>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
  @layer cove {
    /* Not dimmed. It only keeps the click that cancels from doing anything else */
    :global(.drawer-overlay) {
      position: fixed;
      z-index: 2;
      inset: 0;
    }

    :global(.drawer) {
      position: fixed;
      z-index: 2;
      top: 0;
      right: 0;
      bottom: 0;
      display: flex;
      box-shadow: -8px 0 24px rgb(0 0 0 / 50%);
      animation: drawer-in 180ms ease-out;
    }

    /* The sidebar is wider here, for three controls in a line */
    :global(.drawer > aside) {
      width: 26rem;
    }

    @keyframes -global-drawer-in {
      from {
        translate: 100% 0;
      }
    }

    form {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1rem;
    }

    fieldset {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }

    .line {
      display: flex;
      gap: 0.5rem;
    }

    .line input {
      flex: 1;
      min-width: 0;
    }

    .kind {
      display: flex;
      flex: none;
      width: 9rem;
    }

    .kind :global([data-select-trigger]) {
      width: 100%;
    }

    .icon {
      flex: none;
      width: 2.25rem;
      padding: 0;
    }

    textarea {
      width: 100%;
    }

    .removed {
      color: var(--muted-foreground);
      font-size: 0.8125rem;
    }

    .removed button {
      margin-top: 0.375rem;
    }

    .error {
      color: var(--destructive);
    }

    .warning {
      color: var(--warning);
    }

    .buttons {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }

    .buttons button {
      flex: 1;
    }
  }
</style>
