import { request } from './connection.svelte.ts';
import { notices, showError, showNotice } from './notices.svelte.ts';
import { selected } from './screen.svelte.ts';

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
