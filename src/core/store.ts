// The plugins that can be installed, from plugins.json, which Cove's repo publishes
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { COVE_MINOR_VERSION, COVE_PLUGINS_INDEX } from './env.ts';
import { Plugin, type Manifest } from './plugin.ts';
import { CoveError, createChangeEvent, isPluginVersion } from './utils.ts';

const runCommand = promisify(execFile);

const CHECK_INTERVAL_MS = 24 * 60 * 60_000;
const INDEX_LIMIT_MS = 15_000;
const DOWNLOAD_LIMIT_MS = 120_000;

export interface StoreEntry extends Pick<Manifest, 'version' | 'cove' | 'label' | 'description'> {
  // Of its .tar.gz. In an index that is a file, it can be a path from there
  url: string;
  sha256: string;
}

const INDEX = COVE_PLUGINS_INDEX.startsWith('https://')
  ? new URL(COVE_PLUGINS_INDEX)
  : pathToFileURL(COVE_PLUGINS_INDEX);

// When the list was read again
const [onStoreChange, announceStoreChange] = createChangeEvent();
export { onStoreChange };

async function downloadFile(address: URL, limit: number): Promise<Buffer> {
  if (address.protocol === 'file:' && INDEX.protocol === 'file:') return readFile(address);
  if (address.protocol !== 'https:') throw new Error(`Not a safe address: ${address.href}`);
  const response = await fetch(address, { signal: AbortSignal.timeout(limit) });
  if (!response.ok) throw new Error(`${address.href} answered ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

function isEntry([id, entry]: [string, unknown]) {
  // It becomes the name of a folder
  if (!/^[a-z0-9][a-z0-9-]*$/.test(id) || typeof entry !== 'object' || !entry) return false;
  const { version, cove, label, description, url, sha256 } = entry as Record<string, unknown>;
  const texts = [version, cove, label, description, url, sha256];
  return texts.every(value => typeof value === 'string') && isPluginVersion(version as string);
}

const isNewer = (version: string, than: string) => version.localeCompare(than, 'en', { numeric: true }) > 0;

// A version of a plugin that can be installed
export class Release {
  static #all = new Map<string, Release>();
  // Why the list could not be read
  static problem: string | null = null;

  // The plugin's
  readonly id: string;
  readonly entry: StoreEntry;

  static checkDaily() {
    void Release.check();
    setInterval(() => Release.check(), CHECK_INTERVAL_MS).unref();
  }

  // Keeps the last list when it cannot be read
  static async check() {
    try {
      const text = await downloadFile(INDEX, INDEX_LIMIT_MS);
      const entries = Object.entries(JSON.parse(text.toString()) as Record<string, StoreEntry>);
      Release.#all = new Map(entries.filter(isEntry).map(([id, entry]) => [id, new Release(id, entry)]));
      Release.problem = null;
    } catch (error) {
      // In development there may be none
      const isMissing = INDEX.protocol === 'file:' && (error as { code?: string }).code === 'ENOENT';
      if (isMissing) Release.#all = new Map();
      else console.warn('The list of plugins could not be read:', error);
      Release.problem = isMissing ? null : 'The list of plugins could not be loaded';
    }
    announceStoreChange();
  }

  static get(id: string) {
    return Release.#all.get(id);
  }

  static list() {
    return [...Release.#all.values()];
  }

  // What the plugin can be updated to. One for another Cove is built again, also without a new version
  static findUpdateFor({ id, manifest, isCompatible }: Plugin) {
    const release = Release.get(id);
    if (!release?.isCompatible) return;
    if (!isCompatible || isNewer(release.entry.version, manifest.version)) return release;
  }

  private constructor(id: string, entry: StoreEntry) {
    this.id = id;
    this.entry = entry;
  }

  get isCompatible() {
    return this.entry.cove === COVE_MINOR_VERSION;
  }

  // Also updates the plugin, when another version of it is installed
  async install() {
    const { label, cove } = this.entry;
    if (!this.isCompatible) throw new CoveError(`${label} needs Cove ${cove}`);
    await Plugin.install(this.id, folder => this.#unpack(folder));
  }

  async #unpack(folder: string) {
    const archive = await this.#download();
    const file = join(folder, '.archive.tar.gz');
    await writeFile(file, archive);
    await runCommand('tar', ['-xzf', file, '-C', folder]);
    await rm(file);

    const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8')) as Manifest;
    const { version, cove } = this.entry;
    const isRight = manifest.id === this.id && manifest.version === version && manifest.cove === cove;
    if (!isRight || !existsSync(join(folder, 'index.js'))) {
      throw new CoveError('The plugin is not what the list says it is');
    }
    return manifest;
  }

  async #download() {
    const { url, sha256 } = this.entry;
    const archive = await downloadFile(new URL(url, INDEX), DOWNLOAD_LIMIT_MS).catch((error: unknown) => {
      console.error(error);
      throw new CoveError('The plugin could not be downloaded');
    });
    if (createHash('sha256').update(archive).digest('hex') !== sha256.toLowerCase()) {
      throw new CoveError('What was downloaded is not the plugin that is in the list');
    }
    return archive;
  }
}
