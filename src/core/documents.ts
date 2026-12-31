// Documents are files: data/documents/<folders>/<title>.json
import { randomBytes } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DOCUMENT_MODES,
  type DocumentData,
  type DocumentInfo,
  type DocumentOptions,
  STALE_DOCUMENT,
} from '#protocol/browser.ts';
import { CoveError } from './errors.ts';

type Content = DocumentData['content'];

// An option that was never changed is not in the file
interface DocumentFile extends Partial<DocumentOptions> {
  id: string;
  version: number;
  content: Content;
}

const DEFAULTS: DocumentOptions = {
  mode: 'docs',
  openInEdit: false,
  columns: 16,
  font: null,
  breakText: true,
};
const MOST_COLUMNS = 48;

const TRASH = '.trash';
const MAX_NAME_BYTES = 200;

let root = '';
const documents = new Map<string, DocumentInfo>();
const folders = new Set<string>();
const listeners = new Set<(changed: DocumentInfo | null) => void>();

// The listener gets the document that is new or changed, or null when it can be anything
export function onDocumentsChange(listener: (changed: DocumentInfo | null) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

function announce(changed: DocumentInfo | null = null) {
  for (const listener of listeners) listener(changed);
}

const withOptionalFolder = (folder: string | null, name: string) => (folder ? `${folder}/${name}` : name);
const folderOf = (path: string) => (path.includes('/') ? dirname(path) : null);
const fileOf = ({ folder, title }: Pick<DocumentInfo, 'folder' | 'title'>) =>
  join(root, withOptionalFolder(folder, `${title}.json`));
const newId = () => 'd_' + randomBytes(4).toString('hex');

function read(path: string): DocumentFile | undefined {
  try {
    const file = JSON.parse(readFileSync(path, 'utf8')) as DocumentFile;
    if (typeof file.id === 'string' && typeof file.version === 'number' && file.content) return file;
    console.warn(`Not a document, so it is left alone: ${path}`);
  } catch (error) {
    console.warn(`Could not read ${path}: ${(error as Error).message}`);
  }
  return undefined;
}

// Written beside the old file and renamed over it, so a crash cannot leave half a document
function write(path: string, file: DocumentFile) {
  const beside = join(dirname(path), `.${file.id}.tmp`);
  writeFileSync(beside, JSON.stringify(file, null, 2));
  renameSync(beside, path);
}

function scan() {
  documents.clear();
  folders.clear();
  const found: { folder: string | null; title: string }[] = [];
  function walk(folder: string | null) {
    for (const entry of readdirSync(join(root, folder ?? ''), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (entry.isDirectory()) {
        const path = withOptionalFolder(folder, entry.name);
        folders.add(path);
        walk(path);
      } else if (entry.isFile() && entry.name.endsWith('.json')) {
        found.push({ folder, title: entry.name.slice(0, -'.json'.length) });
      }
    }
  }
  walk(null);

  // Shortest first, so "Trip" keeps its id and a copy such as "Trip copy" gets a new one
  found.sort((a, b) => fileOf(a).length - fileOf(b).length || fileOf(a).localeCompare(fileOf(b)));
  for (const { folder, title } of found) {
    const path = fileOf({ folder, title });
    const file = read(path);
    if (!file) continue;
    if (documents.has(file.id)) {
      file.id = newId();
      write(path, file);
    }
    documents.set(file.id, { id: file.id, title, folder, updatedAt: statSync(path).mtimeMs });
  }
}

export function openDocuments(dataDir: string) {
  root = join(dataDir, 'documents');
  mkdirSync(root, { recursive: true });
  scan();
}

export const listFolders = () => [...folders].sort((a, b) => a.localeCompare(b));

export const listDocuments = () => [...documents.values()].sort((a, b) => b.updatedAt - a.updatedAt);

function find(id: string) {
  let info = documents.get(id);
  // Moved by hand since it was last seen
  if (info && !existsSync(fileOf(info))) {
    scan();
    announce();
    info = documents.get(id);
  }
  const file = info && read(fileOf(info));
  return info && file ? { info, file, path: fileOf(info) } : undefined;
}

function get(id: string) {
  const found = find(id);
  if (!found) throw new CoveError('This document does not exist any more');
  return found;
}

export function readDocument(id: string): DocumentData | null {
  const found = find(id);
  if (!found) return null;
  const { version, content, ...options } = found.file;
  return { ...DEFAULTS, ...options, ...found.info, version, content };
}

function cleanName(name: string) {
  const clean = name.trim();
  if (!clean) throw new CoveError('A name is needed');
  if (/[/\\\0]/.test(clean) || clean.startsWith('.')) {
    throw new CoveError('A name cannot have / or \\ in it, or start with a dot');
  }
  if (Buffer.byteLength(clean) > MAX_NAME_BYTES) throw new CoveError('This name is too long');
  return clean;
}

// Only folders that were found are accepted, so a path cannot leave the documents
function checkFolder(folder: string | null) {
  if (folder !== null && !folders.has(folder)) {
    throw new CoveError('This folder does not exist any more');
  }
}

// Case is ignored because macOS does. "own" is what is being renamed, which may only change case
function isTaken(folder: string | null, fileName: string, own?: string) {
  return readdirSync(join(root, folder ?? '')).some(
    other => other.toLowerCase() === fileName.toLowerCase() && join(root, folder ?? '', other) !== own,
  );
}

function checkFree(folder: string | null, fileName: string, name: string, own?: string) {
  if (isTaken(folder, fileName, own)) {
    throw new CoveError(`There is already something called ${name} there`);
  }
}

export function createDocument(folder: string | null) {
  checkFolder(folder);
  let title = 'Untitled';
  for (let number = 2; isTaken(folder, `${title}.json`); number++) title = `Untitled ${number}`;
  const id = newId();
  const path = fileOf({ folder, title });
  const content = {
    type: 'doc',
    content: [{ type: 'line' }],
  };
  write(path, { id, version: 1, content });
  const info = { id, title, folder, updatedAt: statSync(path).mtimeMs };
  documents.set(id, info);
  announce(info);
  return id;
}

export function saveDocument(id: string, { version, content }: { version: number; content: Content }) {
  const { info, file, path } = get(id);
  if (file.version !== version) throw new CoveError(STALE_DOCUMENT);
  write(path, { ...file, version: version + 1, content });
  info.updatedAt = statSync(path).mtimeMs;
  announce(info);
  return version + 1;
}

export function updateDocument(
  id: string,
  {
    title: newTitle,
    folder: newFolder,
    ...options
  }: {
    title?: string;
    folder?: string | null;
  } & Partial<DocumentOptions>,
) {
  const { info, file, path } = get(id);
  const title = newTitle === undefined ? info.title : cleanName(newTitle);
  const folder = newFolder === undefined ? info.folder : newFolder;
  checkFolder(folder);
  const next = fileOf({ folder, title });
  if (next !== path) checkFree(folder, `${title}.json`, title, path);

  const { columns, mode } = options;
  if (mode !== undefined && !DOCUMENT_MODES.includes(mode)) {
    throw new CoveError('A document has no such mode');
  }
  if (columns !== undefined && !(Number.isInteger(columns) && columns >= 1 && columns <= MOST_COLUMNS)) {
    throw new CoveError(`A document can be 1 to ${MOST_COLUMNS} columns wide`);
  }
  if (Object.keys(options).length) write(path, { ...file, ...options });
  if (next !== path) renameSync(path, next);
  const changed = { id, title, folder, updatedAt: statSync(next).mtimeMs };
  documents.set(id, changed);
  announce(changed);
}

export function deleteDocument(id: string) {
  const { info, path } = get(id);
  mkdirSync(join(root, TRASH), { recursive: true });
  renameSync(path, join(root, TRASH, `${info.title}.${id}.json`));
  documents.delete(id);
  announce();
}

export function createFolder(parent: string | null, name: string) {
  checkFolder(parent);
  const clean = cleanName(name);
  checkFree(parent, clean, clean);
  mkdirSync(join(root, parent ?? '', clean));
  folders.add(withOptionalFolder(parent, clean));
  announce();
}

function relocate(path: string, parent: string | null, name: string) {
  const from = join(root, path);
  const to = join(root, parent ?? '', name);
  if (from === to) return;
  checkFree(parent, name, name, from);
  renameSync(from, to);
  scan();
  announce();
}

export function updateFolder(
  path: string,
  { name, parent = folderOf(path) }: { name?: string; parent?: string | null },
) {
  checkFolder(path);
  checkFolder(parent);
  if (parent === path || parent?.startsWith(`${path}/`)) {
    throw new CoveError('A folder cannot be moved into itself');
  }
  relocate(path, parent, name === undefined ? path.split('/').at(-1)! : cleanName(name));
}

export function deleteFolder(path: string) {
  checkFolder(path);
  const full = join(root, path);
  // macOS adds this to any folder it has shown
  if (readdirSync(full).some(name => name !== '.DS_Store')) {
    throw new CoveError('Only an empty folder can be deleted');
  }
  rmSync(join(full, '.DS_Store'), { force: true });
  rmdirSync(full);
  folders.delete(path);
  announce();
}
