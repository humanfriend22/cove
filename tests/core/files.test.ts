import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test, vi } from 'vite-plus/test';
import { MAX_PICTURE_MB } from '#protocol/files.ts';

const dir = mkdtempSync(join(tmpdir(), 'cove-'));
vi.stubEnv('COVE_DATA_DIR', dir);
// Later, because the folder is read when it is imported
const { files } = await import('#api/files.ts');
afterAll(() => rmSync(dir, { recursive: true }));

const upload = (
  body: string | Uint8Array<ArrayBuffer>,
  type = 'image/png',
  headers: Record<string, string> = {},
) =>
  files.request('/', {
    method: 'POST',
    body,
    headers: {
      Host: 'localhost:3000',
      Origin: 'http://localhost:3000',
      'Content-Type': type,
      ...headers,
    },
  });

test('a picture comes back as it was sent', async () => {
  const content = new Uint8Array([1, 2, 3]);
  const sent = await upload(content);
  expect(sent.status).toBe(201);
  const name = await sent.text();
  expect(name).toMatch(/^[0-9a-f]{32}\.png$/);

  const read = await files.request(`/${name}`);
  expect(read.status).toBe(200);
  expect(read.headers.get('Content-Type')).toBe('image/png');
  expect(read.headers.get('X-Content-Type-Options')).toBe('nosniff');
  expect(new Uint8Array(await read.arrayBuffer())).toEqual(content);
});

test('nothing is saved that is not a picture, is empty or too large, or comes from a website', async () => {
  const before = readdirSync(join(dir, 'files'));
  expect((await upload('<svg/>', 'image/svg+xml')).status).toBe(415);
  expect((await upload('x', 'constructor')).status).toBe(415);
  expect((await upload('')).status).toBe(400);
  expect((await upload(new Uint8Array(MAX_PICTURE_MB * 1024 * 1024 + 1))).status).toBe(413);
  expect((await upload('x', 'image/png', { Origin: 'https://example.com' })).status).toBe(403);
  const pointedHere = { Origin: 'http://example.com', Host: 'example.com' };
  expect((await upload('x', 'image/png', pointedHere)).status).toBe(403);
  expect(readdirSync(join(dir, 'files'))).toEqual(before);
});

test('only files of the folder are sent', async () => {
  for (const path of ['/..%2Fcove.db', '/%2e%2e/cove.db', '/cove.db', '/ab.png', '/']) {
    expect((await files.request(path)).status).toBe(404);
  }
});
