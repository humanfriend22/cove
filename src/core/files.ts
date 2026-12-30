// What the user uploads: data/files/<random name>.<type>
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { COVE_DATA_DIR } from './env.ts';

export const FILES_DIR = join(COVE_DATA_DIR, 'files');

export async function saveFile(extension: string, content: Uint8Array) {
  mkdirSync(FILES_DIR, { recursive: true });
  const name = `${randomBytes(16).toString('hex')}.${extension}`;
  await writeFile(join(FILES_DIR, name), content, { flag: 'wx' });
  return name;
}
