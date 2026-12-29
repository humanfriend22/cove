import { Hono } from 'hono';
import { Collection, onCollectionsChange, readCollections } from '#core/collection.ts';
import { CoveError } from '#core/errors.ts';
import { readCollectionUses, restartServicesUsing } from '#core/plugins.ts';
import type { ClientToCore } from '#core/protocol.ts';
import { parseDates } from '#core/values.ts';
import { openStream, readInput, sendCollection } from './request.ts';

export const collections = new Hono();

collections.get('/:id/stream', c => {
  const collection = Collection.open(c.req.param('id'));
  if (!collection) return c.notFound();
  return openStream(c, send => sendCollection(send, collection));
});

collections.get('/stream', c =>
  openStream(c, send => {
    const sendCollections = () =>
      send('collections.data', {
        collections: readCollections().map(({ id, label, fields }) => ({
          id,
          label,
          fields,
          uses: readCollectionUses(id),
        })),
      });
    sendCollections();
    return [onCollectionsChange(sendCollections)];
  }),
);

collections.post('/', async c => {
  const { label } = await readInput(c, 'collection.create');
  const { id } = Collection.create(label, { name: { kind: 'text', label: 'Name' } });
  return c.json({ id } satisfies ReturnType<ClientToCore['collection.create']>);
});

function openCollection(id: string) {
  const collection = Collection.open(id);
  if (!collection) throw new CoveError('This collection does not exist any more');
  return collection;
}

collections.delete('/:id', c => {
  const { id } = openCollection(c.req.param('id'));
  Collection.delete(id);
  restartServicesUsing(id);
  return c.body(null, 204);
});

collections.post('/:id/rename', async c => {
  openCollection(c.req.param('id')).rename((await readInput(c, 'collection.rename')).label);
  return c.body(null, 204);
});

collections.post('/:id/fields', async c => {
  const { label, kind, choices } = await readInput(c, 'field.save');
  openCollection(c.req.param('id')).addField(label, { kind, ...(choices && { choices }) });
  return c.json({ lost: 0 } satisfies ReturnType<ClientToCore['field.save']>);
});

collections.post('/:id/fields/:field', async c => {
  const { timezone, ...changes } = await readInput(c, 'field.save');
  const collection = openCollection(c.req.param('id'));
  const id = c.req.param('field');
  const before = collection.fields.find(field => field.id === id)?.kind;
  if (!before) throw new CoveError('This field does not exist any more');
  const lost = collection.updateField(id, changes, timezone);
  if (changes.kind !== before) restartServicesUsing(collection.id);
  return c.json({ lost } satisfies ReturnType<ClientToCore['field.save']>);
});

collections.delete('/:id/fields/:field', c => {
  const collection = openCollection(c.req.param('id'));
  collection.removeField(c.req.param('field'));
  restartServicesUsing(collection.id);
  return c.body(null, 204);
});

collections.get('/:id/deleted', c => c.json(openCollection(c.req.param('id')).queryDeleted()));

collections.post('/:id/delete', async c => {
  openCollection(c.req.param('id')).delete((await readInput(c, 'collection.delete')).ids, 'user');
  return c.body(null, 204);
});

collections.post('/:id/restore', async c => {
  openCollection(c.req.param('id')).restore((await readInput(c, 'collection.restore')).ids);
  return c.body(null, 204);
});

collections.post('/:id/save', async c => {
  const collection = openCollection(c.req.param('id'));
  const { records } = await readInput(c, 'collection.save');
  collection.save(
    records.map(record => parseDates(collection.fields, record)),
    'user',
  );
  return c.body(null, 204);
});
