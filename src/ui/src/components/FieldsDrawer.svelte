<script lang="ts">
  import { Dialog } from 'bits-ui';
  import { untrack } from 'svelte';
  import type { CollectionInfo, FieldInfo } from '#protocol/browser.ts';
  import { findCollection } from '../data/collections.ts';
  import { request } from '../data/cove.svelte.ts';
  import { showNotice } from '../data/notices.svelte.ts';
  import { describeUses, screen } from '../data/collectionScreen.svelte.ts';
  import { countOf, Task } from '../data/utils.svelte.ts';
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
  const KINDS: { value: FieldInfo['kind']; label: string }[] = [
    { value: 'text', label: 'Text' },
    { value: 'number', label: 'Number' },
    { value: 'boolean', label: 'Yes or no' },
    { value: 'date', label: 'Date' },
    { value: 'datetime', label: 'Datetime' },
    { value: 'select', label: 'Choice' },
  ];

  let keys = 0;
  const buildRow = (saved: FieldInfo | undefined): Row => ({
    key: keys++,
    saved,
    name: saved?.label ?? '',
    kind: saved?.kind ?? 'text',
    choices: saved?.choices?.join('\n') ?? '',
    isRemoved: false,
  });

  // What was typed. Nothing changes until Save
  let rows = $state(untrack(() => collection.fields.map(buildRow)));
  const task = new Task();

  const parseChoices = ({ choices }: Row) => [
    ...new Set(
      choices
        .split('\n')
        .map(line => line.trim())
        .filter(Boolean),
    ),
  ];

  const isKept = (row: Row) => !row.isRemoved && (row.saved || row.name.trim());
  const keptCount = $derived(rows.filter(isKept).length);

  // A field whose name was cleared is left as it was
  const isChanged = (row: Row) =>
    row.saved !== undefined &&
    row.name.trim() !== '' &&
    (row.name.trim() !== row.saved.label ||
      row.kind !== row.saved.kind ||
      (row.kind === 'select' && parseChoices(row).join('\n') !== row.saved.choices?.join('\n')));

  // Values can only be lost when the type changes, or a choice goes away
  const canLoseValues = $derived(
    rows.some(row => {
      const { saved } = row;
      if (!saved || row.isRemoved || !isChanged(row)) return false;
      const choices = parseChoices(row);
      return row.kind !== saved.kind || (saved.choices ?? []).some(choice => !choices.includes(choice));
    }),
  );

  const describeRowUses = ({ saved }: Row) =>
    describeUses(collection.uses.filter(({ fields }) => saved && fields.includes(saved.id)));

  // A new Choice field starts with the values the records have, or they would be emptied
  function changeKind(row: Row, kind: FieldInfo['kind']) {
    row.kind = kind;
    const { saved } = row;
    if (kind !== 'select' || row.choices || !saved) return;
    const values = findCollection(collection.id, screen.showDeleted)
      .read()
      .map(record => record[saved.id])
      .filter(value => value !== null && value !== undefined && value !== '');
    row.choices = [...new Set(values.map(String))].slice(0, MOST_CHOICES).join('\n');
  }

  function removeField(row: Row) {
    if (row.saved) row.isRemoved = true;
    else rows = rows.filter(other => other !== row);
  }

  const closeDrawer = () => (screen.editingFields = false);

  // Each row is brought up to date as it is saved, so that trying again after an error is safe.
  // Removals come last, or the only field could go before its replacement is there
  async function saveFields(event: SubmitEvent) {
    event.preventDefault();
    const { id } = collection;
    let lost = 0;
    await task.run(async () => {
      for (const row of rows.filter(row => !row.isRemoved)) {
        const label = row.name.trim();
        if (!label || (row.saved && !isChanged(row))) continue;
        const { kind } = row;
        const choices = kind === 'select' ? parseChoices(row) : undefined;
        const values = { id, label, kind, ...(choices && { choices }) };
        const answer = await request('collection.saveField', {
          ...values,
          field: row.saved?.id,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        lost += answer.lost;
        row.saved = { id: answer.field, label, kind, ...(choices && { choices }) };
      }
      for (const row of rows.filter(row => row.isRemoved)) {
        await request('collection.removeField', { id, field: row.saved!.id });
        rows = rows.filter(other => other.key !== row.key);
      }
      closeDrawer();
    });
    if (lost) showNotice({ text: `${countOf(lost, 'value')} did not fit and now show as empty` });
  }
</script>

<!-- Clicking outside, or Esc, is the same as Cancel -->
<Dialog.Root open onOpenChange={open => open || closeDrawer()}>
  <Dialog.Portal>
    <Dialog.Overlay class="drawer-overlay" />
    <Dialog.Content class="drawer" preventScroll={false}>
      <RightSidebar title="Edit fields">
        <form onsubmit={saveFields}>
          {#each rows as row (row.key)}
            {const label = $derived(row.name.trim() || row.saved?.label || 'new field')}
            {#if row.isRemoved}
              <div class="removed muted small">
                <p><s>{row.saved!.label}</s> will be deleted. Its values stay in the database.</p>
                {#each describeRowUses(row) as use (use)}<p>{use}</p>{/each}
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
                      options={KINDS}
                      onchange={kind => kind && changeKind(row, kind as FieldInfo['kind'])}
                    />
                  </div>
                  <button
                    type="button"
                    class="danger"
                    aria-label="Delete {label}"
                    disabled={keptCount === 1 && !!isKept(row)}
                    onclick={() => removeField(row)}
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

          <button type="button" onclick={() => rows.push(buildRow(undefined))}>
            <Icon name="plus" size={16} /> Add field
          </button>

          {#if task.error}<p class="error" role="alert">{task.error}</p>{/if}
          {#if canLoseValues}<p class="warning">Values that do not fit will be emptied.</p>{/if}
          <div class="actions stretch">
            <button type="button" onclick={closeDrawer}>Cancel</button>
            <button type="submit" disabled={task.isBusy}>Save</button>
          </div>
        </form>
      </RightSidebar>
    </Dialog.Content>
  </Dialog.Portal>
</Dialog.Root>

<style>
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
  }

  /* The sidebar is wider here, for three controls in a line */
  :global(.drawer > .panel) {
    width: 26rem;
  }

  form,
  fieldset {
    display: flex;
    flex-direction: column;
  }

  fieldset {
    min-width: 0;
  }

  .line {
    display: flex;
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

  textarea {
    width: 100%;
  }
</style>
