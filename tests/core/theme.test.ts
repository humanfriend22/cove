import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vite-plus/test';
import { openDatabase } from '#core/db.ts';
import { makeThemeSheet, onThemeChange, readTheme, saveTheme } from '#core/theme.ts';
import { THEMES } from '#protocol/browser.ts';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cove-theme-'));
  openDatabase(dir);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

test('starts with the dark theme and no CSS', () => {
  expect(readTheme()).toEqual({ name: 'dark', css: '' });
  expect(makeThemeSheet()).toBe('');
});

test('the theme and the CSS are saved apart, and announced', () => {
  let times = 0;
  const stop = onThemeChange(() => times++);
  saveTheme({ name: 'ink' });
  saveTheme({ css: 'a { color: red }' });
  stop();
  saveTheme({ name: 'light' });
  expect(readTheme()).toEqual({ name: 'light', css: 'a { color: red }' });
  expect(times).toBe(2);
});

test('every theme has a file, and only those can be chosen', () => {
  for (const name of Object.keys(THEMES)) {
    saveTheme({ name });
    if (name !== 'dark') expect(makeThemeSheet()).toMatch(/^@layer chosen \{\n[^]*--background/);
  }
  expect(() => saveTheme({ name: '../secret' })).toThrow('does not exist');
});

test('the sheet has a new address for the CSS after each change', () => {
  saveTheme({ css: 'a {}' });
  const first = makeThemeSheet();
  saveTheme({ css: 'b {}' });
  expect(first).toMatch(/^@import url\('\/assets\/user\.css\?\w{12}'\) layer\(user\);/);
  expect(makeThemeSheet()).not.toBe(first);
});
