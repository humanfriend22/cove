export type Tab = 'modules' | 'calendar' | 'grades';
const TABS: readonly string[] = ['modules', 'calendar', 'grades'] satisfies Tab[];

// What is open
export interface Place {
  // The id of a class. Without one, all classes
  class?: number | undefined;
  // Without one, the assignments
  tab?: Tab | undefined;
  // The key of what is open on the right
  item?: string | undefined;
  edit?: number | 'new' | undefined;
}

// It is after the # of the address, so that Back, reloading and opening a new tab work
export function linkTo(place: Place) {
  const entries = Object.entries(place).filter(([, value]) => value !== undefined);
  return `#${new URLSearchParams(entries.map(([name, value]) => [name, String(value)])).toString()}`;
}

export function parsePlace(hash: string): Place {
  const values = new URLSearchParams(hash.slice(1));
  const readId = (name: string) => Number(values.get(name)) || undefined;
  const tab = values.get('tab') ?? '';
  return {
    class: readId('class'),
    tab: TABS.includes(tab) ? (tab as Tab) : undefined,
    item: values.get('item') ?? undefined,
    edit: values.get('edit') === 'new' ? 'new' : readId('edit'),
  };
}

// An address from a source could also be javascript:
export const webAddress = (url: string | null) => (url && /^https?:\/\//i.test(url) ? url : undefined);

// Such as "youtube.com"
export const hostOf = (url: string) => (URL.parse(url)?.hostname ?? url).replace(/^www\./, '');
