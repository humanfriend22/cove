import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { ASSETS_ADDRESS } from '#protocol/address.ts';
import { DEFAULT_THEME, THEMES, type ThemeInfo } from '#protocol/browser.ts';
import { makeVariables } from '#protocol/themeOptions.ts';
import { db } from './db.ts';
import { COVE_ROOT } from './env.ts';
import { config } from './schema.ts';
import { CoveError, createChangeEvent } from './utils.ts';

const THEME_KEY = 'theme';
const THEMES_FOLDER = join(COVE_ROOT, 'themes');

const [onThemeChange, announceThemeChange] = createChangeEvent();
export { onThemeChange };

export function readTheme(): ThemeInfo {
  const row = db.select().from(config).where(eq(config.key, THEME_KEY)).get();
  const { name = DEFAULT_THEME, options = {}, css = '' } = (row?.value ?? {}) as Partial<ThemeInfo>;
  // Another version of Cove may have had other themes
  return { name: Object.hasOwn(THEMES, name) ? name : DEFAULT_THEME, options, css };
}

export function updateTheme(changes: Partial<ThemeInfo>) {
  const { name, options, css } = { ...readTheme(), ...changes };
  if (!Object.hasOwn(THEMES, name)) throw new CoveError('This theme does not exist');
  const value = { name, options, css };
  db.insert(config).values({ key: THEME_KEY, value }).onConflictDoUpdate({ target: config.key, set: { value } }).run();
  announceThemeChange();
}

// The user's CSS is a file of its own, so a missing bracket or an @import in it stays in its layer
export function makeThemeSheet() {
  const { name, options, css } = readTheme();
  const version = createHash('sha256').update(css).digest('hex').slice(0, 12);
  const imports = css.trim() ? `@import url('${ASSETS_ADDRESS}/user.css?${version}') layer(user);\n` : '';
  // The default is Cove's own theme.css, which is always there
  const theme = name === DEFAULT_THEME ? '' : readFileSync(join(THEMES_FOLDER, `${name}.css`), 'utf8');
  const variables = Object.entries(makeVariables(options)).map(([property, value]) => `${property}: ${value};`);
  return `${imports}@layer chosen {\n${theme}\n:root {\n${variables.join('\n')}\n}\n}\n`;
}
