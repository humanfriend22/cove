import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { COVE_DATA_DIR } from '#core/env.ts';
import { MAX_PICTURE_MB, PICTURE_TYPES } from '#protocol/widgets.ts';
import { onlyFromCove } from './origin.ts';

const FILES_DIR = join(COVE_DATA_DIR, 'files');

async function saveFile(extension: string, content: Uint8Array) {
  mkdirSync(FILES_DIR, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${extension}`;
  await writeFile(join(FILES_DIR, name), content, { flag: 'wx' });
  return name;
}

export const files = new Hono();

files.post(
  '/',
  onlyFromCove,
  bodyLimit({
    maxSize: MAX_PICTURE_MB * 1024 * 1024,
    onError: c => c.text(`A picture can be at most ${MAX_PICTURE_MB} MB`, 413),
  }),
  async c => {
    const type = c.req.header('Content-Type') ?? '';
    const extension = Object.hasOwn(PICTURE_TYPES, type) && PICTURE_TYPES[type];
    if (!extension) return c.text('Only PNG, JPEG, GIF, WebP and AVIF pictures can be used', 415);
    const content = new Uint8Array(await c.req.arrayBuffer());
    if (!content.length) return c.text('This file is empty', 400);
    return c.text(await saveFile(extension, content), 201);
  },
);

files.get(
  '/:name{[0-9a-f]+\\.[a-z]+}',
  async (c, next) => {
    await next();
    if (!c.res.ok) return;
    // A file never changes, since each upload gets a new name
    c.header('Cache-Control', 'private, max-age=31536000, immutable');
    c.header('X-Content-Type-Options', 'nosniff');
  },
  // Made for each request, because the folder only exists after the first upload
  (c, next) =>
    serveStatic({
      root: FILES_DIR,
      rewriteRequestPath: path => path.slice(path.lastIndexOf('/')),
    })(c, next),
);

files.all('/*', c => c.notFound());
