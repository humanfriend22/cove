import type { Context } from 'hono';
import { streamSSE } from 'hono/streaming';
import { Collection, onCollectionsChange } from '#core/collection.ts';
import type { ClientToCore, CoreToClient } from '#core/protocol.ts';

export const readInput = <M extends keyof ClientToCore>(c: Context, _method: M) =>
  c.req.json<Parameters<ClientToCore[M]>[0]>();

type Send = <E extends keyof CoreToClient>(event: E, data: Parameters<CoreToClient[E]>[0]) => void;

// `begin` sends the current data and returns the functions that stop its listeners
export const openStream = (c: Context, begin: (send: Send) => (() => void)[]) =>
  streamSSE(c, async stream => {
    const closed = new Promise<void>(resolve => stream.onAbort(resolve));
    const stopListening = begin((event, data) => void stream.writeSSE({ event, data: JSON.stringify(data) }));
    await closed;
    for (const stop of stopListening) stop();
  });

// Sends everything again when its fields change
export function sendCollection(send: Send, collection: Collection) {
  const { id } = collection;
  const sendAll = () => send('collection.data', { id, fields: collection.fields, records: collection.query() });
  sendAll();
  return [
    collection.onChange('user', records => send('collection.changed', { id, records })),
    // After a deletion there is nothing left to read
    onCollectionsChange(changed => {
      if (changed === id && Collection.open(id)) sendAll();
    }),
  ];
}
