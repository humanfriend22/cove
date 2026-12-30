import { expect, test } from 'vite-plus/test';
import { type Box, findPlace } from '#ui/src/data/place.ts';

const screen = { width: 1000, height: 800 };
const box = (left: number, top: number, width = 100, height = 100): Box => ({
  left,
  top,
  width,
  height,
});

const isClear = (a: Box, b: Box) =>
  a.left >= b.left + b.width ||
  b.left >= a.left + a.width ||
  a.top >= b.top + b.height ||
  b.top >= a.top + a.height;

test('a window goes where it is wanted when that is free, and stays on the screen', () => {
  expect(findPlace(box(300, 300), [], screen)).toEqual({ left: 300, top: 300 });
  expect(findPlace(box(990, -50), [], screen)).toEqual({ left: 900, top: 0 });
  expect(findPlace(box(0, 790), [], screen, 40)).toEqual({ left: 0, top: 760 });
});

test('over another window it goes to the nearest side', () => {
  expect(findPlace(box(220, 310), [box(300, 300)], screen)).toEqual({ left: 192, top: 310 });
  expect(findPlace(box(310, 380), [box(300, 300)], screen)).toEqual({ left: 310, top: 408 });
});

test('two windows never overlap, wherever one is dragged', () => {
  const others = [box(850, 200, 50, 400), box(400, 100, 350, 200), box(300, 650, 384, 120)];
  for (let left = -100; left < 1100; left += 37) {
    for (let top = -100; top < 900; top += 37) {
      const place = { ...box(left, top), ...findPlace(box(left, top), others, screen) };
      expect(others.every(other => isClear(place, other))).toBe(true);
    }
  }
});
