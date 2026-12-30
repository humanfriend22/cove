import { expect, test } from 'vite-plus/test';
import { filterItems, SLASH_ITEMS } from '#ui/src/data/slash.ts';

const labels = (query: string) => filterItems(query).map(({ label }) => label);

test('everything shows without a query', () => {
  expect(labels('')).toEqual(SLASH_ITEMS.map(({ label }) => label));
  expect(SLASH_ITEMS).toHaveLength(10);
});

test('typing filters, ignoring case', () => {
  expect(labels('tab')).toEqual(['Table']);
  expect(labels('LIST')).toEqual(['List', 'Numbered list', 'Checklist']);
  expect(labels('zzz')).toEqual([]);
});
