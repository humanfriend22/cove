// The document the sidebar goes back to. None after the user went to the list of files
const STORAGE_KEY = 'last-document';
export const lastDocument = $state({ id: localStorage.getItem(STORAGE_KEY) });

export function setLastDocument(id: string | null) {
  lastDocument.id = id;
  if (id) localStorage.setItem(STORAGE_KEY, id);
  else localStorage.removeItem(STORAGE_KEY);
}
