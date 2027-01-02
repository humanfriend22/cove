// Everything of Cove itself is under /cove, also its screens, so that a page can have any other address.
// index.html has the second one written out
export const API_ADDRESS = '/cove/api';
export const ASSETS_ADDRESS = '/cove/assets';
export const FILES_ADDRESS = `${API_ADDRESS}/files`;

// The address of a page without one of its own. The page's form shows it too
export const toSlug = (label: string) =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replaceAll(' ', '-');
