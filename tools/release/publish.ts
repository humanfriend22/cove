import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { COVE_BUILD_DIR, COVE_ROOT, COVE_MINOR_VERSION } from '#core/env.ts';
import type { Manifest } from '#core/manifest.ts';
import type { StoreEntry } from '#core/store.ts';

const run = promisify(execFile);
const { GITHUB_REPOSITORY, GITHUB_SHA } = process.env;
if (!GITHUB_REPOSITORY || !GITHUB_SHA) throw new Error('This only runs in GitHub Actions');

const readJson = async <T>(file: string) => JSON.parse(await readFile(file, 'utf8')) as T;

async function isReleased(tag: string) {
  try {
    await run('gh', ['release', 'view', tag]);
    return true;
  } catch (error) {
    // Anything else, such as no network, must not lead to a second release
    if ((error as { stderr?: string }).stderr?.includes('release not found')) return false;
    throw error;
  }
}

async function release(id: string): Promise<StoreEntry> {
  const built = join(COVE_BUILD_DIR, 'plugins', id);
  const { version, label } = await readJson<Manifest>(join(built, 'manifest.json'));
  const tag = `plugin-${id}-v${version}`;
  const name = `${id}-${version}.tar.gz`;
  const folder = await mkdtemp(join(tmpdir(), 'cove-release-'));
  const archive = join(folder, name);

  if (await isReleased(tag)) {
    await run('gh', ['release', 'download', tag, '--pattern', name, '--dir', folder]);
  } else {
    await run('tar', ['-czf', archive, '-C', built, '.']);
    const title = `${label} ${version}`;
    // Not "latest", which is for Cove's own releases
    const options = ['--title', title, '--notes', '', '--target', GITHUB_SHA!, '--latest=false'];
    await run('gh', ['release', 'create', tag, archive, ...options]);
  }

  // From the archive and not the build, which may differ from what was released
  const { stdout } = await run('tar', ['-xzOf', archive, './manifest.json']);
  const manifest = JSON.parse(stdout) as Manifest;
  if (manifest.cove !== COVE_MINOR_VERSION) {
    throw new Error(
      `${tag} was built for Cove ${manifest.cove}, and this is ${COVE_MINOR_VERSION}: raise the plugin's version`,
    );
  }
  return {
    version,
    cove: manifest.cove,
    label: manifest.label,
    description: manifest.description,
    url: `https://github.com/${GITHUB_REPOSITORY}/releases/download/${tag}/${name}`,
    sha256: createHash('sha256')
      .update(await readFile(archive))
      .digest('hex'),
  };
}

const plugins = join(COVE_ROOT, 'plugins');
const index: Record<string, StoreEntry> = {};
for (const entry of await readdir(plugins, { withFileTypes: true })) {
  if (!entry.isDirectory()) continue;
  const id = entry.name;
  // Such as the demo, which is only for trying Cove
  const { release: isWanted } = await readJson<{ release?: boolean }>(join(plugins, id, 'package.json'));
  if (isWanted !== false) index[id] = await release(id);
}

const pages = join(COVE_BUILD_DIR, 'pages');
await mkdir(pages, { recursive: true });
await writeFile(join(pages, 'plugins.json'), JSON.stringify(index, null, 2));
console.log(`plugins.json lists: ${Object.keys(index).join(', ') || 'nothing'}`);
