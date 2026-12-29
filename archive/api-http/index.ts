import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { CoveError } from '#core/errors.ts';
import { onPagesChange, readPageList } from '#core/pages.ts';
import { COVE_DIST } from '#core/env.ts';
import { readServiceList, readWidgetTypes } from '#core/plugins.ts';
import { onServicesChange } from '#core/service.ts';
import { assets } from './assets.ts';
import { collections } from './collections.ts';
import { findIcons } from './icons.ts';
import { pages } from './pages.ts';
import { openStream } from './request.ts';
import { services } from './services.ts';

const HOST = '127.0.0.1';

const app = new Hono();

// A rebuilt widget keeps its file name, so the browser must ask again
app.use(async (c, next) => {
  await next();
  c.header('Cache-Control', 'no-cache');
});

app.route('/assets', assets);

// Stops other websites from posting forms to Cove
app.use('/api/*', csrf());

app.route('/api/pages', pages);
app.route('/api/services', services);
app.route('/api/collections', collections);

// Open on every page, whatever it shows
app.get('/api/stream', c =>
  openStream(c, send => {
    const sendServices = () => send('services.data', { services: readServiceList() });
    const sendPages = () => send('pages.data', { pages: readPageList() });
    sendServices();
    sendPages();
    return [
      onServicesChange(sendServices),
      onPagesChange(id => {
        if (id === null) sendPages();
      }),
    ];
  }),
);

app.get('/api/icons', c => c.json(findIcons(c.req.query('search') ?? '')));

app.get('/api/widgets', c => c.json(readWidgetTypes()));

// A missing file or API address must not answer with the UI
app.all('/api/*', c => c.notFound());
app.all('/assets/*', c => c.notFound());

// The same for every other address: the UI decides what to show
app.get('*', serveStatic({ root: COVE_DIST, path: 'client/index.html' }), c =>
  c.text('The browser files are missing. Make them with: vp run build', 404),
);

app.notFound(c => c.text('Not found', 404));

app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  if (error instanceof CoveError) return c.text(error.message, 400);
  console.error(error);
  return c.text('Something went wrong', 500);
});

export async function start(port: number) {
  const server = serve({ fetch: app.fetch, port, hostname: HOST });
  await once(server, 'listening');
  return server;
}
