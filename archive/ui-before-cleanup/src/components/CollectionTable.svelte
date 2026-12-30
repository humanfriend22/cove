<script lang="ts">
  import { ContextMenu } from 'bits-ui';
  import type { CollectionInfo, FieldInfo } from '#protocol/browser.ts';
  import { findCollection } from '../data/collections.ts';
  import { request } from '../data/connection.svelte.ts';
  import { showError } from '../data/notices.svelte.ts';
  import { countRecords, deleteRecords, restoreRecords } from '../data/records.ts';
  import { screen, selected } from '../data/screen.svelte.ts';
  import CellEditor from './CellEditor.svelte';
  import Icon from './Icon.svelte';

  const { collection }: { collection: CollectionInfo } = $props();

  // In pixels
  const WIDTHS: Record<FieldInfo['kind'], number> = {
    text: 320,
    boolean: 96,
    number: 112,
    date: 128,
    datetime: 168,
    select: 144,
  };
  // The column of checkboxes, and the least an empty column takes
  const SELECT_WIDTH = 44;
  const GHOST_WIDTH = 160;
  // How close to the bottom, in pixels, older records are asked for
  const NEAR = 600;

  const data = $derived.by(() => {
    const live = findCollection(collection.id, screen.showDeleted);
    return { live, isLoading: live.isLoading, fields: live.fields, records: live.read() };
  });

  const total = $derived(data.fields.reduce((sum, { kind }) => sum + WIDTHS[kind], SELECT_WIDTH));
  // Empty columns fill what is left, sharing it equally so that none is cut off
  let boxWidth = $state(0);
  const ghosts = $derived(
    boxWidth > total ? Math.max(1, Math.floor((boxWidth - total) / GHOST_WIDTH)) : 0,
  );

  const fillersOf = (field: string) =>
    collection.uses
      .filter(({ by, fields }) => by === 'service' && fields.includes(field))
      .map(({ label }) => label)
      .join(', ');

  /// Older records

  let box = $state<HTMLElement>();

  function loadIfNear() {
    if (box && box.scrollHeight - box.scrollTop - box.clientHeight < NEAR)
      void data.live.loadMore();
  }

  // Deleted records can leave too few to scroll
  $effect(() => {
    if (data.records.length) loadIfNear();
  });

  /// Editing

  function open(record: number, field: string) {
    screen.editing = { record, field, pick: true };
  }

  // The next cell that takes typing, going on into the rows above and below
  function close(record: number, field: string, step?: 1 | -1) {
    // Another cell may have been opened already, by clicking it
    if (screen.editing?.record !== record || screen.editing.field !== field) return;
    screen.editing = undefined;
    if (!step) return;
    const cells = data.records
      .filter(({ deletedBy }) => deletedBy === null)
      .flatMap(({ id }) =>
        data.fields
          .filter(({ kind }) => kind !== 'boolean')
          .map(field => ({ record: id, field: field.id })),
      );
    const at = cells.findIndex(cell => cell.record === record && cell.field === field);
    screen.editing = cells[at + step];
  }

  /// Selecting

  // Those that are on the screen: deleted ones go when they are hidden
  const chosen = $derived(data.records.filter(({ id }) => selected.has(id)));

  function select(record: number, isSelected: boolean) {
    if (isSelected) selected.add(record);
    else selected.delete(record);
  }

  // Only the records that are loaded
  function selectAll(isSelected: boolean) {
    for (const { id } of data.records) select(id, isSelected);
  }

  // The list's actions delete these
  $effect(() => {
    screen.deletable = chosen.filter(({ deletedBy }) => deletedBy === null).map(({ id }) => id);
  });

  /// The menu of a row, one for the whole table

  let menuRow = $state<number>();
  // All that are selected, when the menu is opened on one of them
  const targets = $derived(
    menuRow !== undefined && selected.has(menuRow)
      ? chosen
      : data.records.filter(({ id }) => id === menuRow),
  );
  const live = $derived(targets.filter(({ deletedBy }) => deletedBy === null).map(({ id }) => id));
  const gone = $derived(targets.filter(({ deletedBy }) => deletedBy !== null).map(({ id }) => id));
  // The one cell under the pointer, unless it is deleted or has no field
  let menuField = $state<string>();
  const cell = $derived.by(() => {
    const field = data.fields.find(({ id }) => id === menuField);
    if (field && menuRow !== undefined && live.includes(menuRow)) return { record: menuRow, field };
  });

  // Or the closing menu would take the focus from the cell's input
  function keepFocus(event: Event) {
    if (screen.editing) event.preventDefault();
  }

  // Notes the cell before the menu opens. A holding finger opens it too
  function aim(event: Event) {
    const target = event.target as Element;
    // Typing keeps the browser's own menu, for pasting
    if (target.closest('input[type]:not([type=checkbox])')) return event.stopPropagation();
    menuRow = Number(target.closest('tr')?.dataset.record);
    menuField = target.closest('td')?.dataset.field;
  }

  const isDate = (kind: FieldInfo['kind']) => kind === 'date' || kind === 'datetime';

  function format(value: unknown, kind: FieldInfo['kind']) {
    if (value === null || value === undefined) return '';
    // In the user's own time zone. This locale writes it as 2027-01-12 09:00
    if (kind !== 'datetime') return String(value);
    return new Date(value as string).toLocaleString('sv-SE', {
      dateStyle: 'short',
      timeStyle: 'short',
    });
  }
</script>

{#if !data.isLoading}
  <div class="box" bind:this={box} bind:clientWidth={boxWidth} onscroll={loadIfNear}>
    <table aria-label={collection.label} style:min-width="{total}px">
      <colgroup>
        <col style:width="{SELECT_WIDTH}px" />
        {#each data.fields as { id, kind } (id)}
          <col style:width="{WIDTHS[kind]}px" />
        {/each}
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
              onchange={event => selectAll(event.currentTarget.checked)}
            />
          </th>
          {#each data.fields as field (field.id)}
            {const fillers = $derived(fillersOf(field.id))}
            <th class={{ number: field.kind === 'number' }}>
              {field.label}
              {#if fillers}
                <span
                  class="plug"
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
            <tbody {...props} oncontextmenucapture={aim} onpointerdowncapture={aim}>
              {#each data.records as record (record.id)}
                {const isDeleted = $derived(record.deletedBy !== null)}
                <tr
                  class={{ deleted: isDeleted, selected: selected.has(record.id) }}
                  data-record={record.id}
                >
                  <td class="select">
                    <input
                      type="checkbox"
                      aria-label="Select record"
                      checked={selected.has(record.id)}
                      onchange={event => select(record.id, event.currentTarget.checked)}
                    />
                  </td>
                  {#each data.fields as field (field.id)}
                    {const isOpen = $derived(
                      screen.editing?.record === record.id && screen.editing.field === field.id,
                    )}
                    <td
                      data-field={field.id}
                      class={{ number: field.kind === 'number', open: isOpen }}
                      ondblclick={() =>
                        !isDeleted && field.kind !== 'boolean' && open(record.id, field.id)
                      }
                    >
                      {#if field.kind === 'boolean'}
                        <input
                          type="checkbox"
                          checked={record[field.id] === true}
                          disabled={isDeleted}
                          aria-label={field.label}
                          onchange={event =>
                            data.live.change(record.id, field.id, event.currentTarget.checked)
                          }
                        />
                      {:else if isOpen && !isDeleted}
                        <CellEditor
                          {field}
                          pick={screen.editing?.pick}
                          value={record[field.id]}
                          onsave={value => data.live.change(record.id, field.id, value)}
                          onclose={step => close(record.id, field.id, step)}
                        />
                      {:else}
                        {format(record[field.id], field.kind)}
                        {#if !isDeleted}
                          <button
                            type="button"
                            class="pencil"
                            aria-label="Edit {field.label}"
                            onclick={() => open(record.id, field.id)}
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
                <ContextMenu.Item onSelect={() => open(cell.record, cell.field.id)}>
                  <Icon name={isDate(cell.field.kind) ? 'calendar' : 'pencil'} size={16} /> Edit
                </ContextMenu.Item>
              {/if}
              <ContextMenu.Item onSelect={() => data.live.change(cell.record, cell.field.id, null)}>
                <Icon name="ban" size={16} /> Null
              </ContextMenu.Item>
            {/if}
            {#if live.length}
              <ContextMenu.Item class="danger" onSelect={() => deleteRecords(collection.id, live)}>
                <Icon name="trash" size={16} /> Delete {countRecords(live)}
              </ContextMenu.Item>
            {/if}
            {#if gone.length}
              <ContextMenu.Item onSelect={() => restoreRecords(collection.id, gone)}>
                <Icon name="undo-2" size={16} /> Restore {countRecords(gone)}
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
  @layer cove {
    /* Ends where its rows end, and scrolls when they do not fit */
    .box {
      min-height: 0;
      overflow: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--card);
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
      height: 2.75rem;
      overflow: hidden;
      padding: 0 0.875rem;
      border-bottom: 1px solid var(--border);
      text-align: left;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    th + th,
    td + td {
      border-left: 1px solid var(--border);
    }

    th {
      position: sticky;
      z-index: 1;
      top: 0;
      background: var(--card);
      color: var(--muted-foreground);
      font-weight: 500;
    }

    .plug {
      display: inline-flex;
      margin-left: 0.375rem;
      vertical-align: middle;
    }

    .open {
      overflow: visible;
      padding: 0 0.25rem;
    }

    tbody tr:last-child td {
      border-bottom: 0;
    }

    .number {
      text-align: right;
    }

    .deleted td {
      color: var(--muted-foreground);
    }

    .pencil {
      position: absolute;
      top: 50%;
      right: 0.25rem;
      translate: 0 -50%;
      width: 2rem;
      height: 2rem;
      padding: 0;
      background: var(--card);
    }

    .pencil {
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

    /* Stays in view when the table scrolls sideways */
    .select {
      position: sticky;
      left: 0;
      padding: 0;
      background: var(--card);
      text-align: center;
    }

    th.select {
      z-index: 2;
    }

    td input[type='checkbox'],
    th input {
      vertical-align: middle;
    }

    .selected td:not(.ghost) {
      background: var(--accent);
    }

    /* Columns that are not there, drawn greyed out. Declared last, to win over th */
    .ghost {
      padding: 0;
      background: var(--background);
    }

    p {
      padding: 0.75rem 0.875rem;
      color: var(--muted-foreground);
    }
  }
</style>
