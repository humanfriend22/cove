import { SvelteSet } from 'svelte/reactivity';

// What is open on the Collections screen, shared by its list's actions and its table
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
