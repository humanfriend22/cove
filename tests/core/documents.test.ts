import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import {
  createDocument,
  createFolder,
  deleteDocument,
  deleteFolder,
  listDocuments,
  listFolders,
  moveFolder,
  openDocuments,
  readDocument,
  renameFolder,
  saveDocument,
  updateDocument,
} from '#core/documents.ts';
import { STALE_DOCUMENT } from '#protocol/browser.ts';

let dir: string;
const root = (...parts: string[]) => join(dir, 'documents', ...parts);
const read = (...parts: string[]) => JSON.parse(readFileSync(root(...parts), 'utf8'));
const text = { type: 'doc', content: [{ type: 'paragraph' }] };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cove-documents-'));
  openDocuments(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('a new document is a file named after its title', () => {
  const first = createDocument(null);
  createDocument(null);
  expect(read('Untitled.json')).toMatchObject({ id: first, version: 1 });
  expect(existsSync(root('Untitled 2.json'))).toBe(true);
  expect(first).toMatch(/^d_[0-9a-f]{8}$/);
});

test('saving raises the version and keeps the options', () => {
  const id = createDocument(null);
  expect(readDocument(id)).toMatchObject({
    mode: 'docs',
    columns: 16,
    font: null,
    breakText: true,
  });
  updateDocument(id, { columns: 20, font: 'lora', mode: 'markdown' });
  expect(saveDocument(id, { version: 1, content: text })).toBe(2);
  expect(read('Untitled.json')).toMatchObject({
    content: text,
    columns: 20,
    font: 'lora',
    mode: 'markdown',
  });
  expect(() => updateDocument(id, { columns: 0 })).toThrow();
  expect(() => updateDocument(id, { mode: 'other' as 'docs' })).toThrow();
});

test('an old version is refused', () => {
  const id = createDocument(null);
  saveDocument(id, { version: 1, content: text });
  const before = readFileSync(root('Untitled.json'), 'utf8');
  expect(() => saveDocument(id, { version: 1, content: { type: 'doc' } })).toThrow(STALE_DOCUMENT);
  expect(readFileSync(root('Untitled.json'), 'utf8')).toBe(before);
});

test('renaming and moving keep the id and version', () => {
  const id = createDocument(null);
  createFolder(null, 'Notes');
  updateDocument(id, { title: 'Trip', folder: 'Notes', openInEdit: true });
  expect(readDocument(id)).toMatchObject({
    id,
    title: 'Trip',
    folder: 'Notes',
    version: 1,
    openInEdit: true,
  });
  expect(existsSync(root('Untitled.json'))).toBe(false);
});

test.each(['a/b', 'a\\b', '..', '.x', '  ', 'x'.repeat(201)])('the name %j is refused', name => {
  const id = createDocument(null);
  expect(() => updateDocument(id, { title: name })).toThrow();
  expect(() => createFolder(null, name)).toThrow();
});

test('names that differ only in case are refused', () => {
  createDocument(null);
  const other = createDocument(null);
  expect(() => updateDocument(other, { title: 'untitled' })).toThrow();
  createFolder(null, 'Notes');
  expect(() => createFolder(null, 'notes')).toThrow();
});

test('the case of a name can be changed', () => {
  const id = createDocument(null);
  updateDocument(id, { title: 'untitled' });
  expect(readDocument(id)?.title).toBe('untitled');
  expect(readdirSync(root())).toContain('untitled.json');
});

test('a folder that does not exist is refused', () => {
  expect(() => createDocument('../..')).toThrow();
  expect(() => createFolder('nowhere', 'Notes')).toThrow();
});

test('a copied file gets its own id', () => {
  const id = createDocument(null);
  cpSync(root('Untitled.json'), root('Untitled copy.json'));
  openDocuments(dir);
  const ids = listDocuments().map(document => document.id);
  expect(ids).toHaveLength(2);
  expect(new Set(ids)).toContain(id);
  expect(new Set(ids).size).toBe(2);
  expect(read('Untitled.json').id).toBe(id);
});

test('a broken file is skipped and left alone', () => {
  writeFileSync(root('Broken.json'), '{ no');
  openDocuments(dir);
  expect(listDocuments()).toEqual([]);
  expect(readFileSync(root('Broken.json'), 'utf8')).toBe('{ no');
});

test('deleting moves the file to .trash', () => {
  deleteDocument(createDocument(null));
  deleteDocument(createDocument(null));
  expect(listDocuments()).toEqual([]);
  expect(readdirSync(root('.trash'))).toHaveLength(2);
  openDocuments(dir);
  expect(listDocuments()).toEqual([]);
});

test('folders inside folders are listed with their paths', () => {
  createFolder(null, 'Notes');
  createFolder('Notes', 'School');
  createDocument('Notes/School');
  expect(listFolders()).toEqual(['Notes', 'Notes/School']);
  expect(listDocuments()[0]).toMatchObject({ folder: 'Notes/School', title: 'Untitled' });
});

test('a folder with documents or folders cannot be deleted', () => {
  createFolder(null, 'Notes');
  createFolder('Notes', 'School');
  expect(() => deleteFolder('Notes')).toThrow();
  const id = createDocument('Notes/School');
  expect(() => deleteFolder('Notes/School')).toThrow();
  deleteDocument(id);
  deleteFolder('Notes/School');
  deleteFolder('Notes');
  expect(listFolders()).toEqual([]);
});

test('renaming or moving a folder keeps its documents and their ids', () => {
  createFolder(null, 'Notes');
  createFolder(null, 'Old');
  createFolder('Notes', 'School');
  const id = createDocument('Notes/School');
  renameFolder('Notes', 'Writing');
  expect(readDocument(id)?.folder).toBe('Writing/School');
  moveFolder('Writing/School', 'Old');
  expect(readDocument(id)?.folder).toBe('Old/School');
  expect(listFolders()).toEqual(['Old', 'Old/School', 'Writing']);
});

test('a folder cannot be moved into itself or its own folders', () => {
  createFolder(null, 'Notes');
  createFolder('Notes', 'School');
  expect(() => moveFolder('Notes', 'Notes')).toThrow();
  expect(() => moveFolder('Notes', 'Notes/School')).toThrow();
});

test('the list is found again after a restart', () => {
  createFolder(null, 'Notes');
  const id = createDocument('Notes');
  openDocuments(dir);
  expect(listDocuments()).toMatchObject([{ id, title: 'Untitled', folder: 'Notes' }]);
});

test('a folder with other hidden files is not deleted', () => {
  createFolder(null, 'Notes');
  writeFileSync(root('Notes', '.keep'), '');
  expect(() => deleteFolder('Notes')).toThrow();
  rmSync(root('Notes', '.keep'));
  writeFileSync(root('Notes', '.DS_Store'), '');
  deleteFolder('Notes');
  expect(listFolders()).toEqual([]);
});
