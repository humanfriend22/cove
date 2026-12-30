// Cove's own widgets. Their plugin is null, and the browser has a component for each
import { boolean, select, text } from '#sdk/builders/index.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';

export const DOCUMENT_WIDGET = 'document';
export const RECENT_DOCUMENTS_WIDGET = 'recent-documents';
export const PICTURE_WIDGET = 'picture';

export const FILL = 'Fill the space';
const WHOLE = 'Whole picture';

export const OWN_WIDGETS: (WidgetDefinition & { id: string })[] = [
  {
    id: DOCUMENT_WIDGET,
    label: 'Document',
    // Half of a page, or a document that is scaled to it is too small to read
    size: { default: ['36rem', '30rem'], min: ['12rem', '9rem'] },
    settings: {
      document: { kind: 'document', label: 'Document' },
      scale: boolean({ label: 'Scale to fit', default: true }),
    },
  },
  {
    id: RECENT_DOCUMENTS_WIDGET,
    label: 'Recent documents',
    size: { default: ['24rem', '20rem'], min: ['12rem', '9rem'] },
    settings: {
      folder: { kind: 'folder', label: 'Folder', optional: true },
    },
  },
  {
    id: PICTURE_WIDGET,
    label: 'Picture',
    title: false,
    size: { default: ['24rem', '18rem'], min: ['3rem', '3rem'] },
    settings: {
      picture: { kind: 'picture', label: 'Picture' },
      fit: select([WHOLE, FILL], { label: 'Fit', default: WHOLE }),
      description: text({ label: 'Description', optional: true }),
    },
  },
];
