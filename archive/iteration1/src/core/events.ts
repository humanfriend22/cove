import type { DatabaseSync } from 'node:sqlite';
import { COLLECTION_CHANGED } from '../sdk/protocol.ts';
import { resolveCollection } from './collections.ts';
import type { Plugin } from './plugin.ts';

/**
 * @brief Build the function that tells plugins when a collection they use has changed
 *
 * A plugin is told only if it subscribed with `onChange`, can use that collection, and did not
 * write the change itself. Delivery stops for a plugin that gets too many events in a short
 * time, which breaks loops where two plugins keep reacting to each other.
 *
 * @param db Open database
 * @param plugins Running plugins by id; read on every change, so later additions count
 * @param options.maxPerWindow Events one plugin may get per event name in the window
 * @param options.windowMs Length of the window in milliseconds
 * @return Function taking the collection id, the writing plugin's id and the changed row ids
 */
export function createCollectionEvents(
  db: DatabaseSync,
  plugins: Map<string, Plugin>,
  { maxPerWindow = 50, windowMs = 10_000 } = {},
) {
  const recent = new Map<string, number[]>();
  const dropping = new Set<string>();

  function allow(id: string): boolean {
    const now = Date.now();
    const times = (recent.get(id) ?? []).filter(time => now - time < windowMs);
    recent.set(id, times);
    if (times.length >= maxPerWindow) {
      if (!dropping.has(id)) console.error(`[core] too many collection events for ${id}, dropping`);
      dropping.add(id);
      return false;
    }
    dropping.delete(id);
    times.push(now);
    return true;
  }

  function canUse(pluginId: string, key: string, collectionId: string): boolean {
    try {
      return resolveCollection(db, pluginId, key).id === collectionId;
    } catch {
      return false;
    }
  }

  return function collectionChanged(collectionId: string, writerId: string, ids: string[]): void {
    for (const [pluginId, plugin] of plugins) {
      if (pluginId === writerId || plugin.status !== 'running') continue;

      for (const name of plugin.definition?.subscriptions ?? []) {
        const key = COLLECTION_CHANGED.exec(name)?.[1];
        if (!key || !canUse(pluginId, key, collectionId) || !allow(`${pluginId}:${name}`)) continue;
        plugin
          .request('event', { name, data: { ids } })
          .catch(error => console.error(`[core] event "${name}" to "${pluginId}" failed:`, error));
      }
    }
  };
}
