// The fonts that are part of Cove. fonts.css says where they are
const FONTS: Record<string, { label: string; family: string }> = {
  inter: { label: 'Inter', family: "'Inter Variable'" },
  atkinson: {
    label: 'Atkinson Hyperlegible',
    family: "'Atkinson Hyperlegible Next Variable'",
  },
  lora: { label: 'Lora', family: "'Lora Variable'" },
  'source-serif': { label: 'Source Serif', family: "'Source Serif 4 Variable'" },
  'jetbrains-mono': { label: 'JetBrains Mono', family: "'JetBrains Mono Variable'" },
};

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
