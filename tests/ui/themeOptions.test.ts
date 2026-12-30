import { expect, test } from 'vite-plus/test';
import {
  COLOR_NAMES,
  COLORS,
  contrastOf,
  dropColor,
  pickColor,
} from '../../src/ui/src/data/themeOptions.ts';

const now = { accent: '#63e2b7', background: '#101014', text: '#c9c9cf' };

test('text on the accent can always be read', () => {
  for (const color of ['#000000', '#ffffff', '#777777', '#ff0000', '#0000ff', '#63e2b7']) {
    const { '--primary-foreground': text } = pickColor('accent', color, now);
    expect(contrastOf(color, text!)).toBeGreaterThan(4.4);
  }
});

test('a background changes the text only when it could not be read', () => {
  expect(pickColor('background', '#000022', now)).not.toHaveProperty('--foreground');
  const light = pickColor('background', '#fafafa', now);
  expect(light['color-scheme']).toBe('light');
  expect(contrastOf(light['--foreground']!, '#fafafa')).toBeGreaterThan(4.5);
});

test('dropping a color keeps what another one still needs', () => {
  const own = { ...COLORS.accent.make('#ff0000'), ...COLORS.background.make('#000022') };
  expect(dropColor('accent', own)).not.toHaveProperty('--accent');
  expect(dropColor('accent', own)).toHaveProperty('--primary', null);
});

test('dropping every color leaves nothing', () => {
  let own: Record<string, string> = Object.assign(
    {},
    ...COLOR_NAMES.map(name => COLORS[name].make('#ff0000')),
  );
  for (const name of COLOR_NAMES) {
    const dropped = dropColor(name, own);
    own = Object.fromEntries(Object.entries(own).filter(([key]) => !(key in dropped)));
  }
  expect(own).toEqual({});
});
