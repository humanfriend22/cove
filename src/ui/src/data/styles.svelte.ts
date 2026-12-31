import { ASSETS_ADDRESS } from '#protocol/address.ts';

// The stylesheet with the chosen theme and the user's CSS. index.html loads it before the page shows

// Goes up when the page has new styles, for what reads them
export const styles = $state({ version: 0 });

const findLink = () => document.querySelector<HTMLLinkElement>('#chosen-theme');

// False with ?safe-theme in the address
export const hasTheme = () => findLink() !== null;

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

// After a plugin was installed or updated
export function reloadPluginStyles() {
  const old = document.querySelector<HTMLLinkElement>('#plugin-styles');
  if (!old) return;
  const link = old.cloneNode() as HTMLLinkElement;
  link.href = `${ASSETS_ADDRESS}/plugins.css?${Date.now()}`;
  old.removeAttribute('id');
  // Not before, or its widgets would show without styles for a moment
  link.addEventListener('load', () => old.remove());
  link.addEventListener('error', () => old.remove());
  old.after(link);
}

export function reloadStyles() {
  const old = findLink();
  if (!old) return endPreview();
  const link = old.cloneNode() as HTMLLinkElement;
  link.href = `${ASSETS_ADDRESS}/theme.css?${Date.now()}`;
  old.removeAttribute('id');
  const finish = () => {
    // Not before, or the page would show without a theme for a moment
    old.remove();
    endPreview();
    styles.version++;
  };
  link.addEventListener('load', finish);
  link.addEventListener('error', finish);
  old.after(link);
}
