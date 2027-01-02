import { isDay, type Day } from './days.ts';

// What is open
export interface Place {
  // Without one, the month
  view?: 'week' | undefined;
  // Without one, today
  day?: Day | undefined;
  // A day of the month on the left, when the open day is in another one
  at?: Day | undefined;
  // The key of what is open on the right
  item?: string | undefined;
}

// It is after the # of the address, so that Back, reloading and opening a new tab work
export function linkTo(place: Place) {
  const entries = Object.entries(place).filter(([, value]) => value !== undefined);
  return `#${new URLSearchParams(entries).toString()}`;
}

export function parsePlace(hash: string): Place {
  const values = new URLSearchParams(hash.slice(1));
  const readDay = (name: string) => {
    const text = values.get(name);
    return text && isDay(text) ? text : undefined;
  };
  return {
    view: values.get('view') === 'week' ? 'week' : undefined,
    day: readDay('day'),
    at: readDay('at'),
    item: values.get('item') ?? undefined,
  };
}

// An address from a source could also be javascript:
export const webAddress = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : undefined);

// Such as "youtube.com"
export const hostOf = (url: string) => (URL.parse(url)?.hostname ?? url).replace(/^www\./, '');
