import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { DEFAULT_THEME, THEMES, type ThemeInfo } from '#protocol/browser.ts';
import { db } from './db.ts';
import { COVE_ROOT } from './env.ts';
import { CoveError } from './errors.ts';
import { config } from './schema.ts';

const KEY = 'theme';
const FOLDER = join(COVE_ROOT, 'src/ui/src/themes');

const listeners = new Set<() => void>();

// Returns a function that stops it
export function onThemeChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function readTheme(): ThemeInfo {
  const row = db.select().from(config).where(eq(config.key, KEY)).get();
  const { name = DEFAULT_THEME, css = '' } = (row?.value ?? {}) as Partial<ThemeInfo>;
  // Another version of Cove may have had other themes
  return { name: Object.hasOwn(THEMES, name) ? name : DEFAULT_THEME, css };
}

export function updateTheme(changes: Partial<ThemeInfo>) {
  const { name, css } = { ...readTheme(), ...changes };
  if (!Object.hasOwn(THEMES, name)) throw new CoveError('This theme does not exist');
  const value = { name, css };
  db.insert(config)
    .values({ key: KEY, value })
    .onConflictDoUpdate({ target: config.key, set: { value } })
    .run();
  for (const listener of listeners) listener();
}

// The user's CSS is a file of its own, so a missing bracket or an @import in it stays in its layer
export function makeThemeSheet() {
  const { name, css } = readTheme();
  const version = createHash('sha256').update(css).digest('hex').slice(0, 12);
  const imports = css.trim() ? `@import url('/assets/user.css?${version}') layer(user);\n` : '';
  // The default is Cove's own theme.css, which is always there
  if (name === DEFAULT_THEME) return imports;
  return `${imports}@layer chosen {\n${readFileSync(join(FOLDER, `${name}.css`), 'utf8')}}\n`;
}
