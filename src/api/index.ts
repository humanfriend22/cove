import { once } from 'node:events';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { COVE_BUILD_DIR, COVE_HOST } from '#core/env.ts';
import { API_ADDRESS, ASSETS_ADDRESS } from '#protocol/address.ts';
import { FILES_ADDRESS } from '#protocol/files.ts';
import { assets } from './assets.ts';
import { files } from './files.ts';
import { etag } from 'hono/etag';
import { socket } from './socket.ts';
import { WebSocketServer } from 'ws';

const app = new Hono();

app.use(async (c, next) => {
  await next();
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-cache');
});
app.use(etag());

app.route(ASSETS_ADDRESS, assets);
app.route(`${API_ADDRESS}/socket`, socket);
app.route(FILES_ADDRESS, files);
app.all(`${API_ADDRESS}/*`, c => c.notFound());

app.get('*', serveStatic({ root: COVE_BUILD_DIR, path: 'cove/index.html' }), c =>
  c.text('The browser files are missing. Make them with: mise run build:ui', 404),
);

export async function start(port: number) {
  const websocket = { server: new WebSocketServer({ noServer: true }) as never };
  const server = serve({ fetch: app.fetch, port, hostname: COVE_HOST, websocket });
  await once(server, 'listening');
  return server;
}
