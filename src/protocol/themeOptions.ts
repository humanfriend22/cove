// The options in Settings, for its form, and for core, which makes CSS from them

type Variables = Record<string, string>;

const DARK = '#101014';
const LIGHT = '#ffffff';
const MIN_CONTRAST = 4.5;

function luminanceOf(hex: string) {
  const [red, green, blue] = [1, 3, 5].map(start => {
    const part = parseInt(hex.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrastOf(one: string, other: string) {
  const [low, high] = [luminanceOf(one), luminanceOf(other)].toSorted((a, b) => a - b);
  return (high! + 0.05) / (low! + 0.05);
}

const isLight = (color: string) => contrastOf(color, DARK) > contrastOf(color, LIGHT);

const SELECTED = 'color-mix(in srgb, var(--primary) 18%, var(--background))';
const lifted = (amount: number) => `color-mix(in srgb, var(--background), CanvasText ${amount}%)`;

// Each colour with those that must go with it, or a new one would leave parts unreadable
export const COLORS = {
  accent: {
    label: 'Accent',
    property: '--primary',
    make: (color: string): Variables => ({
      '--primary': color,
      '--primary-foreground': isLight(color) ? DARK : LIGHT,
      '--ring': 'var(--primary)',
      '--accent': SELECTED,
      '--accent-foreground': 'var(--primary)',
    }),
  },
  background: {
    label: 'Background',
    property: '--background',
    make: (color: string): Variables => ({
      'color-scheme': isLight(color) ? 'light' : 'dark',
      '--background': color,
      '--card': lifted(4),
      '--popover': lifted(8),
      '--popover-foreground': 'var(--heading)',
      '--secondary': lifted(7),
      '--secondary-foreground': 'var(--heading)',
      '--muted': lifted(7),
      '--border': lifted(13),
      '--input': lifted(26),
      '--accent': SELECTED,
    }),
  },
  text: {
    label: 'Text',
    property: '--foreground',
    make: (color: string): Variables => ({
      '--foreground': color,
      '--card-foreground': 'var(--foreground)',
      '--heading': 'color-mix(in srgb, var(--foreground), CanvasText 72%)',
      '--muted-foreground': 'color-mix(in srgb, var(--foreground) 72%, var(--background))',
    }),
  },
};

export type ColorName = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[];
export type Colors = Record<ColorName, string>;

// What the user chose. One that is left out comes from the theme
export type ThemeOptions = { [name in 'font' | 'corners' | ColorName]?: string | undefined };

export function makeVariables(options: ThemeOptions): Variables {
  const variables: Variables = {};
  if (options.font) variables['--font'] = options.font;
  if (options.corners) variables['--radius'] = options.corners;
  for (const name of COLOR_NAMES) {
    const color = options[name];
    if (color) Object.assign(variables, COLORS[name].make(color));
  }
  return variables;
}

// A new background takes readable text with it. The colours are those the page has now
export function pickColor(name: ColorName, color: string, now: Colors): ThemeOptions {
  if (name !== 'background' || contrastOf(now.text, color) >= MIN_CONTRAST) return { [name]: color };
  return { background: color, text: isLight(color) ? '#3f3f46' : '#c9c9cf' };
}

// Goes back to the theme's. The text goes with the background, since it may have been chosen for it
export const dropColor = (name: ColorName): ThemeOptions =>
  name === 'background' ? { background: undefined, text: undefined } : { [name]: undefined };

// None is part of Cove yet, besides the system's
export const FONTS = [{ value: "system-ui, -apple-system, 'Segoe UI', sans-serif", label: 'System' }];

export const CORNERS = [
  { value: '0px', label: 'Square' },
  { value: '4px', label: 'Small' },
  { value: '8px', label: 'Medium' },
  { value: '12px', label: 'Large' },
];
