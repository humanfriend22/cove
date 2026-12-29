import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { COVE_DIST } from '#core/env.ts';
import { pluginsFolder, readPluginStyles } from '#core/plugins.ts';
import { renderIcon } from './icons.ts';

export const assets = new Hono();

assets.get(
  '/client/*',
  serveStatic({
    root: COVE_DIST,
    rewriteRequestPath: path => path.replace('/assets', ''),
  }),
);

assets.get('/icons/:name', c => {
  const icon = renderIcon(c.req.param('name'));
  return icon ? c.body(icon, 200, { 'Content-Type': 'image/svg+xml' }) : c.notFound();
});

// In a layer after Cove's own, so a plugin can override Cove, and a theme outside of any layer both
assets.get('/plugins.css', c =>
  c.body(
    readPluginStyles()
      .map(file => `@import url('/assets/plugins/${file}') layer(plugins);`)
      .join('\n'),
    200,
    { 'Content-Type': 'text/css' },
  ),
);

// Made for each request, because the folder is not known yet when this file is imported
assets.get('/plugins/:id/ui/*', (c, next) =>
  serveStatic({
    root: pluginsFolder,
    rewriteRequestPath: path => path.replace('/assets/plugins', ''),
  })(c, next),
);
