import { defineSvelteNodeView } from 'prosekit/svelte';
import GridBlock from '../components/documents/GridBlock.svelte';

export const defineGridView = () =>
  defineSvelteNodeView({
    name: 'grid',
    component: GridBlock,
    // Everything in it belongs to Cove or to a widget, never to the editor
    stopEvent: () => true,
    ignoreMutation: () => true,
  });
