// Sets Cove's version: mise run bump 0.1.0
import { glob, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { COVE_ROOT } from '#core/env.ts';
import { COVE_MAJOR_VERSION, isPluginVersion } from '#core/version.ts';

async function setVersion(file: string, next: (old: string) => string) {
  const json = JSON.parse(await readFile(file, 'utf8')) as { version: string };
  json.version = next(json.version);
  await writeFile(file, `${JSON.stringify(json, null, 2)}\n`);
  console.log(`${file}: ${json.version}`);
}

const version = process.argv[2];
if (!version || !isPluginVersion(version)) {
  throw new Error('Give a version of three numbers, such as 0.1.0');
}
await setVersion(join(COVE_ROOT, 'package.json'), () => version);

// A plugin is released once per version, so it needs a new one to be built for the new Cove
if (!version.startsWith(`${COVE_MAJOR_VERSION}.`)) {
  for await (const file of glob('plugins/*/package.json', { cwd: COVE_ROOT })) {
    await setVersion(join(COVE_ROOT, file), old => {
      const [major, minor, patch] = old.split('.').map(Number);
      return `${major}.${minor}.${patch! + 1}`;
    });
  }
}
