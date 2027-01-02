import { randomBytes } from 'node:crypto';

// Its message is written for the user. Any other error is a bug or a failure outside Cove
export class CoveError extends Error {
  override name = 'CoveError';
}

export function assertLabel(label: string) {
  if (!label.trim()) throw new CoveError('A name is needed');
}

// Such as s_1a2b3c4d, for a service
export const createId = (prefix: string) => `${prefix}_${randomBytes(4).toString('hex')}`;

export const isPluginVersion = (version: string) => /^\d+\.\d+\.\d+$/.test(version);

const RETRY_WAITS_MS = [1_000, 10_000, 60_000, 300_000];
export const resolveRetryWaitDuration = (failures: number) =>
  RETRY_WAITS_MS[Math.min(failures, RETRY_WAITS_MS.length - 1)]!;

// Returns a function that adds a listener, which returns one that removes it, and a function that calls them all
export function createChangeEvent<T = void>() {
  const listeners = new Set<(change: T) => void>();
  const onChange = (listener: (change: T) => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  const announceChange = (change: T) => {
    for (const listener of listeners) listener(change);
  };
  return [onChange, announceChange] as const;
}
