// Cove's own widgets. Their plugin is null, and the browser has a component for each
import { select, text } from '#sdk/builders/index.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';

export const PICTURE_WIDGET = 'picture';

export const FILL = 'Fill the space';
const WHOLE = 'Whole picture';

export const OWN_WIDGETS: (WidgetDefinition & { id: string })[] = [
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
