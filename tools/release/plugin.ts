// Releases every built plugin whose version has no release yet, and writes plugins.json, which lists them all
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { COVE_BUILD_DIR, COVE_MINOR_VERSION } from '#core/env.ts';
import type { Manifest } from '#core/manifest.ts';
import type { StoreEntry } from '#core/store.ts';

const { GITHUB_ACTIONS, GITHUB_REPOSITORY, GITHUB_SHA } = process.env;
// Then nothing is released, and the archives stay beside plugins.json
const isLocal = !GITHUB_ACTIONS;

const PLUGINS_FOLDER = join(COVE_BUILD_DIR, 'plugins');
const PAGES_FOLDER = join(COVE_BUILD_DIR, 'pages');
const ARCHIVES_FOLDER = isLocal ? PAGES_FOLDER : mkdtempSync(join(tmpdir(), 'cove-release-'));
mkdirSync(PAGES_FOLDER, { recursive: true });

const runCommand = (command: string, args: string[]) => execFileSync(command, args, { encoding: 'utf8' });

const readReleasedTags = () =>
  runCommand('gh', [
    'api',
    `repos/${GITHUB_REPOSITORY}/releases`,
    '--paginate',
    '--jq',
    '.[] | select(.draft | not) | .tag_name',
  ]).split('\n');
const releasedTags = isLocal ? [] : readReleasedTags();

function publishPlugin(id: string): StoreEntry {
  const folder = join(PLUGINS_FOLDER, id);
  const built = JSON.parse(readFileSync(join(folder, 'manifest.json'), 'utf8')) as Manifest;
  const tag = `plugin-${id}-v${built.version}`;
  const fileName = `${id}-${built.version}.tar.gz`;
  const archive = join(ARCHIVES_FOLDER, fileName);

  if (releasedTags.includes(tag)) {
    runCommand('gh', ['release', 'download', tag, '--pattern', fileName, '--dir', ARCHIVES_FOLDER]);
    console.log(`${tag} was released before`);
  } else {
    runCommand('tar', ['-czf', archive, '-C', folder, '.']);
    if (!isLocal) {
      const title = `${built.label} ${built.version}`;
      // Not "latest", which is for Cove's own releases
      const options = ['--title', title, '--notes', '', '--target', GITHUB_SHA!, '--latest=false'];
      runCommand('gh', ['release', 'create', tag, archive, ...options]);
      console.log(`${tag} is released`);
    }
  }

  // From the archive and not the build, which may differ from what was released
  const released = JSON.parse(runCommand('tar', ['-xzOf', archive, './manifest.json'])) as Manifest;
  if (released.cove !== COVE_MINOR_VERSION) {
    throw new Error(
      `${tag} was built for Cove ${released.cove}, and this is ${COVE_MINOR_VERSION}: raise the plugin's version`,
    );
  }
  return {
    version: released.version,
    cove: released.cove,
    label: released.label,
    description: released.description,
    url: isLocal ? fileName : `https://github.com/${GITHUB_REPOSITORY}/releases/download/${tag}/${fileName}`,
    sha256: createHash('sha256').update(readFileSync(archive)).digest('hex'),
  };
}

const index = Object.fromEntries(readdirSync(PLUGINS_FOLDER).map(id => [id, publishPlugin(id)]));
writeFileSync(join(PAGES_FOLDER, 'plugins.json'), JSON.stringify(index, null, 2));
