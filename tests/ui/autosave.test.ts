import { afterEach, beforeEach, expect, test, vi } from 'vite-plus/test';
import { STALE_DOCUMENT } from '#protocol/browser.ts';
import { Autosaver, type SaveState } from '#ui/src/data/autosave.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const content = (name: string) => ({ name });

function setup() {
  const states: SaveState[] = [];
  const calls: { version: number; content: unknown }[] = [];
  const answers: { resolve: () => void; reject: (error: Error) => void }[] = [];
  const saver = new Autosaver({
    version: 1,
    save: (version, content) => {
      calls.push({ version, content });
      return new Promise((resolve, reject) =>
        answers.push({ resolve: () => resolve(version + 1), reject }),
      );
    },
    onState: state => states.push(state),
  });
  return { saver, states, calls, answers };
}

test('only the last change is saved, after a pause', async () => {
  const { saver, calls, answers, states } = setup();
  saver.change(() => content('a'));
  await vi.advanceTimersByTimeAsync(700);
  saver.change(() => content('b'));
  await vi.advanceTimersByTimeAsync(700);
  expect(calls).toEqual([]);
  await vi.advanceTimersByTimeAsync(100);
  expect(calls).toEqual([{ version: 1, content: content('b') }]);
  answers[0]!.resolve();
  await vi.advanceTimersByTimeAsync(0);
  expect(states.at(-1)).toBe('saved');
});

test('a change during a save follows it, with the new version', async () => {
  const { saver, calls, answers } = setup();
  saver.change(() => content('a'));
  await vi.advanceTimersByTimeAsync(800);
  saver.change(() => content('b'));
  await vi.advanceTimersByTimeAsync(2000);
  expect(calls).toHaveLength(1);
  answers[0]!.resolve();
  await vi.advanceTimersByTimeAsync(800);
  expect(calls[1]).toEqual({ version: 2, content: content('b') });
});

test('a failed save is tried again by flush', async () => {
  const { saver, calls, answers, states } = setup();
  saver.change(() => content('a'));
  await vi.advanceTimersByTimeAsync(800);
  answers[0]!.reject(new Error('Cove is not connected yet'));
  await vi.advanceTimersByTimeAsync(0);
  expect(states.at(-1)).toBe('failed');
  void saver.flush();
  await vi.advanceTimersByTimeAsync(0);
  expect(calls[1]).toEqual({ version: 1, content: content('a') });
});

test('after a stale save nothing more is saved', async () => {
  const { saver, calls, answers, states } = setup();
  saver.change(() => content('a'));
  await vi.advanceTimersByTimeAsync(800);
  answers[0]!.reject(new Error(STALE_DOCUMENT));
  await vi.advanceTimersByTimeAsync(0);
  saver.change(() => content('b'));
  void saver.flush();
  await vi.advanceTimersByTimeAsync(2000);
  expect(calls).toHaveLength(1);
  expect(states.at(-1)).toBe('stale');
});

test('flush saves at once, and waits for everything', async () => {
  const { saver, calls, answers } = setup();
  await saver.flush();
  expect(calls).toHaveLength(0);
  saver.change(() => content('a'));
  const done = saver.flush();
  expect(calls).toHaveLength(1);
  saver.change(() => content('b'));
  answers[0]!.resolve();
  await vi.advanceTimersByTimeAsync(0);
  answers[1]!.resolve();
  await done;
  expect(calls[1]).toEqual({ version: 2, content: content('b') });
});
