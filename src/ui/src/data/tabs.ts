// The documents that are open as tabs, by id
export const openTab = (tabs: string[], id: string) => (tabs.includes(id) ? tabs : [...tabs, id]);

export function closeTab(tabs: string[], id: string) {
  const index = tabs.indexOf(id);
  if (index < 0) return { tabs, next: null };
  const rest = tabs.toSpliced(index, 1);
  return { tabs: rest, next: rest[index] ?? rest.at(-1) ?? null };
}

export const pruneTabs = (tabs: string[], existing: string[]) =>
  tabs.filter(id => existing.includes(id));
