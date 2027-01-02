import { MediaQuery } from 'svelte/reactivity';

// The same width is in the CSS, where @media cannot use a variable
export const NARROW_SCREEN = '(max-width: 48rem)';
export const narrowScreen = new MediaQuery(NARROW_SCREEN);

// So that a new page shows before its data
export const afterPaint = (run: () => void) => requestAnimationFrame(() => setTimeout(run));

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

// Such as "2 services"
export const countOf = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export const matches = (text: string, search: string) => text.toLowerCase().includes(search.trim().toLowerCase());

// Such as 2027-01-12T09:00 in the user's time zone, for an input with type="datetime-local"
export function toDateTimeInput(moment: string) {
  const date = new Date(moment);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export const fromDateTimeInput = (text: string) => new Date(text).toISOString();

export const formatDateTime = (moment: string) => toDateTimeInput(moment).replace('T', ' ');

// Whether something sent to core is still on its way, and why it failed
export class Task {
  isBusy = $state(false);
  error = $state<string>();

  async run(work: () => Promise<unknown>) {
    this.isBusy = true;
    this.error = undefined;
    try {
      await work();
    } catch (reason) {
      this.error = (reason as Error).message;
    }
    this.isBusy = false;
  }
}
