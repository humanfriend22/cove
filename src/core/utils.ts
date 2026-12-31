import { randomBytes } from 'node:crypto';

// Its message is written for the user. Any other error is a bug or a failure outside Cove
export class CoveError extends Error {
  override name = 'CoveError';
}

export function assertLabel(label: string) {
  if (!label.trim()) throw new CoveError('A name is needed');
}

// The prefix says what it is of, such as "s" for a service
export const createId = (prefix: string) => `${prefix}_${randomBytes(4).toString('hex')}`;

// Three numbers, such as 1.4.0
export const isPluginVersion = (version: string) => /^\d+\.\d+\.\d+$/.test(version);

const RETRY_WAITS_MS = [1_000, 10_000, 60_000, 300_000];
export const resolveRetryWaitDuration = (failures: number) =>
  RETRY_WAITS_MS[Math.min(failures, RETRY_WAITS_MS.length - 1)]!;

// The names of a definition's settings that are of one kind
export const findSettingNames = (
  definition: { settings: Record<string, { kind: string }> } | undefined,
  kind: string,
): string[] =>
  Object.entries(definition?.settings ?? {})
    .filter(([, setting]) => setting.kind === kind)
    .map(([name]) => name);

/**
 * @returns a function that adds a listener, which returns one that removes it again,
 * and a function that calls every listener
 */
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
