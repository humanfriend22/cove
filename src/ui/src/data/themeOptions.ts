// What the options in Settings write into the user's CSS

type Properties = Record<string, string>;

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

export function contrastOf(one: string, other: string) {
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
    make: (color: string): Properties => ({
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
    make: (color: string): Properties => ({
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
    make: (color: string): Properties => ({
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

// A new background takes readable text with it. The colours are those the page has now
export function pickColor(name: ColorName, color: string, now: Colors): Properties {
  const properties = COLORS[name].make(color);
  if (name !== 'background' || contrastOf(now.text, color) >= MIN_CONTRAST) return properties;
  return { ...properties, ...COLORS.text.make(isLight(color) ? '#3f3f46' : '#c9c9cf') };
}

// Goes back to the theme's. The text goes with the background, since it was chosen for it
export function dropColor(name: ColorName, own: Properties): Record<string, string | null> {
  const dropped: ColorName[] = name === 'background' ? ['background', 'text'] : [name];
  const kept = COLOR_NAMES.filter(
    other => !dropped.includes(other) && COLORS[other].property in own,
  );
  // Two of them can share a property
  const needed = new Set(kept.flatMap(other => Object.keys(COLORS[other].make(DARK))));
  const names = dropped.flatMap(other => Object.keys(COLORS[other].make(DARK)));
  return Object.fromEntries(names.filter(each => !needed.has(each)).map(each => [each, null]));
}

export const CORNERS = [
  { value: '0px', label: 'Square' },
  { value: '4px', label: 'Small' },
  { value: '8px', label: 'Medium' },
  { value: '12px', label: 'Large' },
];
