<script lang="ts">
  import { ContextMenu } from 'bits-ui';
  import { onMount } from 'svelte';
  import type { CollectionInfo, FieldInfo } from '#protocol/browser.ts';
  import { afterPaint } from '../data/after-paint.ts';
  import { findCollection } from '../data/collections.ts';
  import { formatDateTime } from '../data/dates.ts';
  import { countRecords, deleteRecords, restoreRecords, screen, selected } from '../data/collectionScreen.svelte.ts';
  import CellEditor from './CellEditor.svelte';
  import Icon from './Icon.svelte';

  const { collection }: { collection: CollectionInfo } = $props();

  // In pixels. A date and its edit button fit in a column
  const COLUMN_WIDTH = 144;
  // The column of checkboxes
  const SELECT_WIDTH = 44;
  // How close to the bottom, in pixels, older records are asked for
  const LOAD_DISTANCE = 600;

  const data = $derived.by(() => {
    const live = findCollection(collection.id, screen.showDeleted);
    return { live, isLoading: live.isLoading, fields: live.fields, records: live.read() };
  });

  const total = $derived(SELECT_WIDTH + data.fields.length * COLUMN_WIDTH);
  // Empty columns fill what is left, sharing it equally so that none is cut off
  let boxWidth = $state(0);
  const ghosts = $derived(boxWidth > total ? Math.max(1, Math.floor((boxWidth - total) / COLUMN_WIDTH)) : 0);

  const describeFillers = (field: string) =>
    collection.uses
      .filter(({ by, fields }) => by === 'service' && fields.includes(field))
      .map(({ label }) => label)
      .join(', ');

  /// Drawing

  // A screenful first, and all of them after that has been painted
  let limit = $state(40);
  onMount(() => {
    afterPaint(() => (limit = Infinity));
  });

  /// Older records

  let box = $state<HTMLElement>();

  function loadIfNear() {
    // Not before all rows are drawn, or the bottom would seem near
    if (limit === Infinity && box && box.scrollHeight - box.scrollTop - box.clientHeight < LOAD_DISTANCE)
      void data.live.loadMore();
  }

  // Deleted records can leave too few to scroll
  $effect(() => {
    if (data.records.length) loadIfNear();
  });

  /// Editing

  function openCell(record: number, field: string) {
    screen.editing = { record, field, pick: true };
  }

  // The next cell that takes typing, going on into the rows above and below
  function closeCell(record: number, field: string, step?: 1 | -1) {
    // Another cell may have been opened already, by clicking it
    if (screen.editing?.record !== record || screen.editing.field !== field) return;
    screen.editing = undefined;
    if (!step) return;
    const cells = data.records
      .filter(({ deletedBy }) => deletedBy === null)
      .flatMap(({ id }) =>
        data.fields.filter(({ kind }) => kind !== 'boolean').map(field => ({ record: id, field: field.id })),
      );
    const at = cells.findIndex(cell => cell.record === record && cell.field === field);
    screen.editing = cells[at + step];
  }

  /// Selecting

  // Those that are on the screen: deleted ones go when they are hidden
  const chosen = $derived(data.records.filter(({ id }) => selected.has(id)));

  function selectRecord(record: number, isSelected: boolean) {
    if (isSelected) selected.add(record);
    else selected.delete(record);
  }

  // Only the records that are loaded
  function selectAllRecords(isSelected: boolean) {
    for (const { id } of data.records) selectRecord(id, isSelected);
  }

  // The list's actions delete these
  $effect(() => {
    screen.deletable = chosen.filter(({ deletedBy }) => deletedBy === null).map(({ id }) => id);
  });

  /// The menu of a row, one for the whole table

  let menuRecord = $state<number>();
  // All that are selected, when the menu is opened on one of them
  const targets = $derived(
    menuRecord !== undefined && selected.has(menuRecord) ? chosen : data.records.filter(({ id }) => id === menuRecord),
  );
  const liveIds = $derived(targets.filter(({ deletedBy }) => deletedBy === null).map(({ id }) => id));
  const deletedIds = $derived(targets.filter(({ deletedBy }) => deletedBy !== null).map(({ id }) => id));
  // The one cell under the pointer, unless it is deleted or has no field
  let menuField = $state<string>();
  const cell = $derived.by(() => {
    const field = data.fields.find(({ id }) => id === menuField);
    if (field && menuRecord !== undefined && liveIds.includes(menuRecord)) return { record: menuRecord, field };
  });

  // Or the closing menu would take the focus from the cell's input
  function keepFocus(event: Event) {
    if (screen.editing) event.preventDefault();
  }

  // Before the menu opens. A holding finger opens it too
  function rememberMenuCell(event: Event) {
    const target = event.target as Element;
    // Typing keeps the browser's own menu, for pasting
    if (target.closest('input[type]:not([type=checkbox])')) return event.stopPropagation();
    menuRecord = Number(target.closest('tr')?.dataset.record);
    menuField = target.closest('td')?.dataset.field;
  }

  const isDate = (kind: FieldInfo['kind']) => kind === 'date' || kind === 'datetime';

  function formatValue(value: unknown, kind: FieldInfo['kind']) {
    if (value === null || value === undefined) return '';
    return kind === 'datetime' ? formatDateTime(value as string) : String(value);
  }
</script>

{#if !data.isLoading}
  <div class="table-box" bind:this={box} bind:clientWidth={boxWidth} onscroll={loadIfNear}>
    <table aria-label={collection.label} style:min-width="{total}px">
      <colgroup>
        <col style:width="{SELECT_WIDTH}px" />
        {#each data.fields as { id } (id)}<col style:width="{COLUMN_WIDTH}px" />{/each}
        {#each { length: ghosts }}<col />{/each}
      </colgroup>
      <thead>
        <tr>
          <th class="select">
            <input
              type="checkbox"
              aria-label="Select all"
              checked={data.records.length > 0 && chosen.length === data.records.length}
              indeterminate={chosen.length > 0 && chosen.length < data.records.length}
              onchange={event => selectAllRecords(event.currentTarget.checked)}
            />
          </th>
          {#each data.fields as field (field.id)}
            {const fillers = $derived(describeFillers(field.id))}
            <th>
              {field.label}
              {#if fillers}
                <span
                  class="muted"
                  role="img"
                  title="Filled by {fillers}. Changes may be overwritten"
                  aria-label="Filled by {fillers}"
                >
                  <Icon name="plug" size={14} />
                </span>
              {/if}
            </th>
          {/each}
          {#each { length: ghosts }}<th class="ghost" aria-hidden="true"></th>{/each}
        </tr>
      </thead>
      <ContextMenu.Root>
        <ContextMenu.Trigger>
          {#snippet child({ props })}
            <tbody {...props} oncontextmenucapture={rememberMenuCell} onpointerdowncapture={rememberMenuCell}>
              {#each data.records.slice(0, limit) as record (record.id)}
                {const isDeleted = $derived(record.deletedBy !== null)}
                <tr class={{ deleted: isDeleted, selected: selected.has(record.id) }} data-record={record.id}>
                  <td class="select">
                    <input
                      type="checkbox"
                      aria-label="Select record"
                      checked={selected.has(record.id)}
                      onchange={event => selectRecord(record.id, event.currentTarget.checked)}
                    />
                  </td>
                  {#each data.fields as field (field.id)}
                    {const isOpen = $derived(screen.editing?.record === record.id && screen.editing.field === field.id)}
                    <td
                      data-field={field.id}
                      class={{ open: isOpen }}
                      ondblclick={() => !isDeleted && field.kind !== 'boolean' && openCell(record.id, field.id)}
                    >
                      {#if field.kind === 'boolean'}
                        <input
                          type="checkbox"
                          checked={record[field.id] === true}
                          disabled={isDeleted}
                          aria-label={field.label}
                          onchange={event => data.live.change(record.id, field.id, event.currentTarget.checked)}
                        />
                      {:else if isOpen && !isDeleted}
                        <CellEditor
                          {field}
                          pick={screen.editing?.pick}
                          value={record[field.id]}
                          onsave={value => data.live.change(record.id, field.id, value)}
                          onclose={step => closeCell(record.id, field.id, step)}
                        />
                      {:else}
                        {formatValue(record[field.id], field.kind)}
                        {#if !isDeleted}
                          <button
                            type="button"
                            class="pencil"
                            aria-label="Edit {field.label}"
                            onclick={() => openCell(record.id, field.id)}
                          >
                            <Icon name={isDate(field.kind) ? 'calendar' : 'pencil'} size={14} />
                          </button>
                        {/if}
                      {/if}
                    </td>
                  {/each}
                  {#each { length: ghosts }}<td class="ghost" aria-hidden="true"></td>{/each}
                </tr>
              {/each}
            </tbody>
          {/snippet}
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content aria-label="Record" onCloseAutoFocus={keepFocus}>
            {#if cell}
              {#if cell.field.kind !== 'boolean'}
                <ContextMenu.Item onSelect={() => openCell(cell.record, cell.field.id)}>
                  <Icon name={isDate(cell.field.kind) ? 'calendar' : 'pencil'} size={16} /> Edit
                </ContextMenu.Item>
              {/if}
              <ContextMenu.Item onSelect={() => data.live.change(cell.record, cell.field.id, null)}>
                <Icon name="ban" size={16} /> Null
              </ContextMenu.Item>
            {/if}
            {#if liveIds.length}
              <ContextMenu.Item class="danger" onSelect={() => deleteRecords(collection.id, liveIds)}>
                <Icon name="trash" size={16} /> Delete {countRecords(liveIds)}
              </ContextMenu.Item>
            {/if}
            {#if deletedIds.length}
              <ContextMenu.Item onSelect={() => restoreRecords(collection.id, deletedIds)}>
                <Icon name="undo-2" size={16} /> Restore {countRecords(deletedIds)}
              </ContextMenu.Item>
            {/if}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
    </table>
    {#if !data.records.length}<p>No records yet</p>{/if}
  </div>
{/if}

<style>
  /* Ends where its rows end, and scrolls when they do not fit */
  .table-box {
    isolation: isolate;
    min-height: 0;
    overflow: auto;
  }

  table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    table-layout: fixed;
  }

  th,
  td {
    position: relative;
    overflow: hidden;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* Above an open cell */
  th {
    position: sticky;
    z-index: 2;
    top: 0;
  }

  th > span {
    display: inline-flex;
    vertical-align: middle;
  }

  .open {
    overflow: visible;
  }

  .pencil {
    position: absolute;
    top: 50%;
    right: 0.25rem;
    translate: 0 -50%;
    opacity: 0;
  }

  td:hover > .pencil,
  .pencil:focus-visible {
    opacity: 1;
  }

  /* Holding a row opens Cove's menu, not the phone's */
  tbody {
    -webkit-touch-callout: none;
  }

  .select {
    text-align: center;
  }

  td input[type='checkbox'],
  th input {
    vertical-align: middle;
  }
</style>
