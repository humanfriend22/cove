import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { COVE_BUILD_DIR } from '#core/env.ts';
import { renderIcon } from './icons.ts';
import { Plugin } from '#core/plugin.ts';
import { makeThemeSheet, readTheme } from '#core/theme.ts';
import { ASSETS_ADDRESS } from '#protocol/address.ts';

export const assets = new Hono();

assets.get(
  '/cove/*',
  serveStatic({ root: COVE_BUILD_DIR, rewriteRequestPath: path => path.replace(ASSETS_ADDRESS, '') }),
);

assets.get('/icons/:name', c => {
  const icon = renderIcon(c.req.param('name'));
  return icon ? c.body(icon, 200, { 'Content-Type': 'image/svg+xml' }) : c.notFound();
});

assets.get('/plugins.css', c => {
  const imports = Plugin.list()
    // A plugin without styles has no such file
    .filter(({ folder }) => existsSync(join(folder, 'ui/style.css')))
    .map(
      ({ id, manifest }) =>
        `@import url('${ASSETS_ADDRESS}/plugins/${id}/ui/style.css?v=${manifest.version}-${manifest.cove}') layer(plugins);`,
    );
  return c.body(imports.join('\n'), 200, { 'Content-Type': 'text/css' });
});

assets.get('/theme.css', c => c.body(makeThemeSheet(), 200, { 'Content-Type': 'text/css' }));
assets.get('/user.css', c => c.body(readTheme().css, 200, { 'Content-Type': 'text/css' }));

// Made for each request, because the folder is not known yet when this file is imported
assets.get('/plugins/:id/ui/*', (c, next) =>
  serveStatic({
    root: Plugin.root,
    rewriteRequestPath: path => path.replace(`${ASSETS_ADDRESS}/plugins`, ''),
  })(c, next),
);

assets.all('/*', c => c.notFound());
