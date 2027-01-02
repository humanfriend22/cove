import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import nodes from 'lucide-static/icon-nodes.json' with { type: 'json' };
import { COVE_BUILD_DIR } from '#core/env.ts';
import { Plugin } from '#core/plugin.ts';
import { makeThemeSheet, readTheme } from '#core/theme.ts';
import { ASSETS_ADDRESS } from '#protocol/address.ts';

type IconNode = [tag: string, attributes: Record<string, string | number>][];
const icons = nodes as unknown as Record<string, IconNode>;

function renderIcon(name: string) {
  // The name comes from the address, and could be one that every object has, such as constructor
  if (!Object.hasOwn(icons, name)) return;

  const body = icons[name]!.map(([tag, attributes]) => {
    const list = Object.entries(attributes).map(([key, value]) => `${key}="${value}"`);
    return `<${tag} ${list.join(' ')}/>`;
  }).join('');

  // The id lets the UI show it with <use>, so it takes the colour of the text
  return `<svg id="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}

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
