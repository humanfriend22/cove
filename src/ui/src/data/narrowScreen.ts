import { MediaQuery } from 'svelte/reactivity';

// A phone, or a window that is as narrow. The same width is in the CSS, where @media cannot use a variable
export const NARROW_SCREEN = '(max-width: 48rem)';
export const narrowScreen = new MediaQuery(NARROW_SCREEN);
