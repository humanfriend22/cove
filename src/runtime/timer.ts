import { setTimeout } from 'node:timers/promises';
import type { Interval } from '#sdk/server/service.ts';

const MAX_DURATION_MS = 2 ** 31;

function toMilliseconds(interval: Interval) {
  const ms = Temporal.Duration.from(interval).total('milliseconds');
  // Node runs a timer longer than this right away
  if (ms <= 0 || ms >= MAX_DURATION_MS)
    throw new Error('An interval must be more than 0 and less than 25 days');
  return ms;
}

interface Timer {
  interval: Interval;
  run: () => unknown;
  stopped: AbortSignal;
  worked: (timer: symbol) => void;
  failed: (timer: symbol, error: unknown) => void;
}

export function startTimer({ interval, run, stopped, worked, failed }: Timer) {
  const delay = toMilliseconds(interval);
  const timer = Symbol('timer');

  const loop = async () => {
    while (!stopped.aborted) {
      try {
        await run();
        worked(timer);
      } catch (error) {
        failed(timer, error);
      }
      // Rejects when the service stops, which ends the wait early
      await setTimeout(delay, undefined, { signal: stopped }).catch(() => {});
    }
  };
  void loop();
}
