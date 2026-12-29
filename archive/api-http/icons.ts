import { icons as lucide } from '@iconify-json/lucide';

// Names that contain every word of the search
export function findIcons(search: string, limit = 60) {
  const words = search.toLowerCase().split(/[^a-z0-9]+/);
  return Object.keys(lucide.icons)
    .filter(name => words.every(word => name.includes(word)))
    .slice(0, limit);
}

export function renderIcon(name: string) {
  const { icons, aliases } = lucide;
  // Lucide keeps the old name of a renamed icon as an alias
  const icon = icons[name] ?? icons[aliases?.[name]?.parent ?? ''];
  return icon && `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${icon.body}</svg>`;
}
