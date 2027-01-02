import { ASSETS_ADDRESS } from '#protocol/address.ts';

// Goes up when the page has new styles, for what reads them
export const styles = $state({ version: 0 });

// With the chosen theme and the user's CSS. index.html loads it before the page shows
const findThemeLink = () => document.querySelector<HTMLLinkElement>('#chosen-theme');

// False with ?safe-theme in the address
export const hasTheme = () => findThemeLink() !== null;

const previewed = new Set<string>();

function endPreview() {
  for (const name of previewed) document.documentElement.style.removeProperty(name);
  previewed.clear();
}

// Shows a change before it is saved. It stays until the stylesheet has it
export function previewVariables(properties: Record<string, string>) {
  for (const [name, value] of Object.entries(properties)) {
    document.documentElement.style.setProperty(name, value);
    previewed.add(name);
  }
}

function reloadStylesheet(old: HTMLLinkElement, file: string, onreload?: () => void) {
  const link = old.cloneNode() as HTMLLinkElement;
  link.href = `${ASSETS_ADDRESS}/${file}?${Date.now()}`;
  old.removeAttribute('id');
  const finish = () => {
    // Not before, or the page would show without these styles for a moment
    old.remove();
    onreload?.();
  };
  link.addEventListener('load', finish);
  link.addEventListener('error', finish);
  old.after(link);
}

export function reloadPluginStyles() {
  const old = document.querySelector<HTMLLinkElement>('#plugin-styles');
  if (old) reloadStylesheet(old, 'plugins.css');
}

export function reloadTheme() {
  const old = findThemeLink();
  if (!old) return endPreview();
  reloadStylesheet(old, 'theme.css', () => {
    endPreview();
    styles.version++;
  });
}
