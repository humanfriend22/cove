// The Collections screen: what is open on it, and what its list and table both do
import { SvelteSet } from 'svelte/reactivity';
import type { CollectionInfo, FieldInfo } from '#protocol/browser.ts';
import { request } from './connection.svelte.ts';
import { notices, showError, showNotice } from './notices.svelte.ts';

export const screen = $state({
  showDeleted: false,
  // The cell that is being typed into
  // pick opens a date's calendar too, which moving on with Tab must not
  editing: undefined as { record: number; field: string; pick?: boolean } | undefined,
  // Whether the fields' drawer is open
  editingFields: false,
  // The selected records that are not deleted
  deletable: [] as number[],
});

export const selected = new SvelteSet<number>();

export function resetScreen() {
  screen.showDeleted = false;
  screen.editing = undefined;
  screen.editingFields = false;
  selected.clear();
}

// Those that Undo brings back: all deleted since its notice appeared
let deleted: number[] = [];

export async function deleteRecords(id: string, records: number[]) {
  try {
    await request('collection.deleteRecords', { id, records });
  } catch (error) {
    return showError((error as Error).message);
  }
  for (const record of records) selected.delete(record);
  deleted = notices.current?.action?.label === 'Undo' ? [...deleted, ...records] : records;
  const undone = deleted;
  showNotice({
    text: undone.length === 1 ? 'Record deleted' : `${undone.length} records deleted`,
    action: { label: 'Undo', run: () => restoreRecords(id, undone) },
  });
}

export async function restoreRecords(id: string, records: number[]) {
  try {
    await request('collection.restoreRecords', { id, records });
  } catch (error) {
    showError((error as Error).message);
  }
}

export const countRecords = (records: number[]) =>
  records.length === 1 ? 'record' : `${records.length} records`;

export const KINDS: Record<FieldInfo['kind'], string> = {
  text: 'Text',
  number: 'Number',
  boolean: 'Yes or no',
  date: 'Date',
  datetime: 'Date and time',
  select: 'Choice',
};

// What a field or a collection is used by, one sentence each
export const describeUses = (uses: CollectionInfo['uses']) =>
  uses.map(({ by, label }) => `${by === 'service' ? 'The service' : 'The card'} ${label} uses it.`);
