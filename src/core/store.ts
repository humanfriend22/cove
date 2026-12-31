// The plugins that can be installed, from plugins.json, which Cove's repo publishes
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { COVE_PLUGINS_INDEX } from './env.ts';
import { CoveError } from './errors.ts';
import type { Manifest } from './manifest.ts';
import { Plugin } from './plugin.ts';
import { COVE_MAJOR_VERSION, isPluginVersion } from './version.ts';

const run = promisify(execFile);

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

let entries = new Map<string, StoreEntry>();
let problem: string | null = null;

const listeners = new Set<() => void>();
export function onStoreChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

async function read(address: URL, limit: number): Promise<Buffer> {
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

// Keeps the last list when it cannot be read
export async function checkStore() {
  try {
    const text = await read(INDEX, INDEX_LIMIT_MS);
    const all = Object.entries(JSON.parse(text.toString()) as Record<string, StoreEntry>);
    entries = new Map(all.filter(isEntry));
    problem = null;
  } catch (error) {
    // In development there may be none
    const isMissing = INDEX.protocol === 'file:' && (error as { code?: string }).code === 'ENOENT';
    if (isMissing) entries = new Map();
    else console.warn('The list of plugins could not be read:', error);
    problem = isMissing ? null : 'The list of plugins could not be loaded';
  }
  for (const listener of listeners) listener();
}

export function checkStoreDaily() {
  void checkStore();
  setInterval(checkStore, CHECK_INTERVAL_MS).unref();
}

export const readStore = () => ({ entries, problem });

const isNewer = (version: string, than: string) => version.localeCompare(than, 'en', { numeric: true }) > 0;

// The version it can be updated to. One for another Cove is built again, also without a new version
export function findUpdate({ id, manifest, isCompatible }: Plugin) {
  const entry = entries.get(id);
  if (entry?.cove !== COVE_MAJOR_VERSION) return null;
  return !isCompatible || isNewer(entry.version, manifest.version) ? entry.version : null;
}

async function unpack(id: string, { url, sha256, version }: StoreEntry, folder: string) {
  const archive = await read(new URL(url, INDEX), DOWNLOAD_LIMIT_MS).catch((error: unknown) => {
    console.error(error);
    throw new CoveError('The plugin could not be downloaded');
  });
  if (createHash('sha256').update(archive).digest('hex') !== sha256.toLowerCase()) {
    throw new CoveError('What was downloaded is not the plugin that is in the list');
  }
  const file = join(folder, '.archive.tar.gz');
  await writeFile(file, archive);
  await run('tar', ['-xzf', file, '-C', folder]);
  await rm(file);

  const manifest = JSON.parse(await readFile(join(folder, 'manifest.json'), 'utf8')) as Manifest;
  const isRight = manifest.id === id && manifest.version === version && manifest.cove === COVE_MAJOR_VERSION;
  if (!isRight || !existsSync(join(folder, 'index.js'))) {
    throw new CoveError('The plugin is not what the list says it is');
  }
  return manifest;
}

// Also updates one
export async function installFromStore(id: string) {
  const entry = entries.get(id);
  if (!entry) throw new CoveError('This plugin is not in the list any more');
  if (entry.cove !== COVE_MAJOR_VERSION) throw new CoveError(`${entry.label} needs Cove ${entry.cove}`);
  await Plugin.install(id, folder => unpack(id, entry, folder));
}
