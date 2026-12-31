// Fonts that are part of Cove, besides the system's. None yet
const FONTS: Record<string, { label: string; family: string }> = {};

const SYSTEM = "system-ui, -apple-system, 'Segoe UI', sans-serif";

export const FONT_CHOICES = Object.entries(FONTS).map(([value, { label }]) => ({ value, label }));

// A document's font in CSS. Cove's own when it has none, or when this version does not have it
export function useFont(name: string | null) {
  const font = name === null ? undefined : FONTS[name];
  return font ? `${font.family}, var(--font)` : 'var(--font)';
}

// Fonts for all of Cove, by what they are in CSS
export const COVE_FONTS = [
  { value: SYSTEM, label: 'System' },
  ...Object.values(FONTS).map(({ label, family }) => ({ value: `${family}, ${SYSTEM}`, label })),
];
