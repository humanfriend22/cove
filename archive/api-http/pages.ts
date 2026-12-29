import { Hono } from 'hono';
import { Collection, onCollectionsChange } from '#core/collection.ts';
import { CoveError } from '#core/errors.ts';
import {
  deletePage,
  findCollectionIds,
  onPagesChange,
  openCollections,
  orderPages,
  readPage,
  readWidgets,
  saveLayout,
  savePage,
} from '#core/pages.ts';
import type { ClientToCore } from '#core/protocol.ts';
import { openStream, readInput, sendCollection } from './request.ts';

export const pages = new Hono();

pages.get('/:id/stream', c => {
  const page = readPage(c.req.param('id'));
  if (!page) return c.notFound();
  // Collections of cards that are not saved yet, while the page is being edited
  const extra = c.req.queries('collection') ?? [];
  return openStream(c, send => {
    let stopListening: (() => void)[] = [];
    const stop = () => {
      for (const stop of stopListening) stop();
    };
    function sendAll() {
      stop();
      const widgets = readWidgets(page!.id);
      const ids = [...findCollectionIds(widgets), ...extra];
      const collections = openCollections(ids);
      send('page.data', { widgets, missing: ids.filter(id => !collections.some(collection => collection.id === id)) });
      stopListening = collections.flatMap(collection => sendCollection(send, collection));
    }
    sendAll();
    return [
      stop,
      onPagesChange(changed => {
        if (changed === page.id) sendAll();
      }),
      // A deleted collection has to become missing
      onCollectionsChange(changed => {
        if (findCollectionIds(readWidgets(page.id)).includes(changed) && !Collection.open(changed)) sendAll();
      }),
    ];
  });
});

pages.post('/', async c =>
  c.json({ path: savePage(await readInput(c, 'page.save')) } satisfies ReturnType<ClientToCore['page.save']>),
);

pages.post('/order', async c => {
  orderPages((await readInput(c, 'pages.order')).ids);
  return c.body(null, 204);
});

pages.post('/:id', async c => {
  const page = readPage(c.req.param('id'));
  if (!page) return c.notFound();
  const path = savePage(await readInput(c, 'page.save'), page.id);
  return c.json({ path } satisfies ReturnType<ClientToCore['page.save']>);
});

pages.delete('/:id', c => {
  deletePage(c.req.param('id'));
  return c.body(null, 204);
});

pages.post('/:id/layout', async c => {
  const page = readPage(c.req.param('id'));
  if (!page) throw new CoveError('This page does not exist any more');
  saveLayout(page.id, (await readInput(c, 'page.layout')).widgets);
  return c.body(null, 204);
});
