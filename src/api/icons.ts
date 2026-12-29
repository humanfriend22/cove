import nodes from 'lucide-static/icon-nodes.json' with { type: 'json' };

type IconNode = [tag: string, attributes: Record<string, string | number>][];
const icons = nodes as unknown as Record<string, IconNode>;

export function renderIcon(name: string) {
  // The name comes from the address, and could be one that every object has, such as constructor
  if (!Object.hasOwn(icons, name)) return;

  const body = icons[name]!.map(([tag, attributes]) => {
    const list = Object.entries(attributes).map(([key, value]) => `${key}="${value}"`);
    return `<${tag} ${list.join(' ')}/>`;
  }).join('');

  // The id lets the UI show it with <use>, so it takes the colour of the text
  return `<svg id="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
}
