import type { DatabaseSync } from 'node:sqlite';
import { queryCollection, writeCollection } from './collections.ts';
import type { Handlers } from './plugin.ts';
import { deleteSecret, getSecret, setSecret } from './secrets.ts';

/**
 * Answers one plugin's requests. Built once per plugin, so `pluginId` comes from core
 * and a plugin can only ever reach its own secrets and collections.
 */
export function createHandlers(
  db: DatabaseSync,
  key: Buffer,
  pluginId: string,
  onCollectionChanged?: (collectionId: string, writerId: string, ids: string[]) => void,
): Handlers {
  return {
    'collection.query': async ({ collection, where, limit }) => queryCollection(db, pluginId, collection, where, limit),
    'collection.write': async ({ collection, upsert, remove }) => {
      const { collectionId, changedIds } = writeCollection(db, pluginId, collection, upsert, remove);
      if (changedIds.length) onCollectionChanged?.(collectionId, pluginId, changedIds);
      return null;
    },
    'secret.get': async ({ name }) => getSecret(db, key, pluginId, name) ?? null,
    'secret.set': async ({ name, value }) => {
      setSecret(db, key, pluginId, name, value);
      return null;
    },
    'secret.remove': async ({ name }) => {
      deleteSecret(db, pluginId, name);
      return null;
    },
  };
}
