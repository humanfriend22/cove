import { randomBytes } from 'node:crypto';

export const dedupe = <T>(arr: T[]) => Array.from(new Set(arr));

// The prefix says what it is of, such as "s" for a service
export const createId = (prefix: string) => `${prefix}_${randomBytes(4).toString('hex')}`;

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
