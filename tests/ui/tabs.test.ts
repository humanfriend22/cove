import { expect, test } from 'vite-plus/test';
import { closeTab, openTab, pruneTabs } from '#ui/src/data/tabs.ts';

test('a tab is added at the end, once', () => {
  expect(openTab(['a'], 'b')).toEqual(['a', 'b']);
  expect(openTab(['a', 'b'], 'a')).toEqual(['a', 'b']);
});

test('closing goes to the right neighbour, else the left, else nothing', () => {
  expect(closeTab(['a', 'b', 'c'], 'b')).toEqual({ tabs: ['a', 'c'], next: 'c' });
  expect(closeTab(['a', 'b'], 'b')).toEqual({ tabs: ['a'], next: 'a' });
  expect(closeTab(['a'], 'a')).toEqual({ tabs: [], next: null });
  expect(closeTab(['a'], 'x')).toEqual({ tabs: ['a'], next: null });
});

test('documents that are gone lose their tabs', () => {
  expect(pruneTabs(['a', 'b'], ['b', 'c'])).toEqual(['b']);
});
