import { SvelteSet } from 'svelte/reactivity';
import type { PluginInfo } from '#protocol/browser.ts';
import { cove, request } from './cove.svelte.ts';
import { showError } from './notices.svelte.ts';

export const findPlugin = (id: string) => cove.plugins?.installed.find(plugin => plugin.id === id);
export const findInStore = (id: string) => cove.plugins?.available.find(plugin => plugin.id === id);
export const listUpdates = () => cove.plugins?.installed.filter(({ update }) => update) ?? [];

export const countOf = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

// One that was only built again for this Cove has the same version
export const describeUpdate = ({ version, update }: PluginInfo) =>
  update === version ? 'Update' : `Update to ${update}`;

// Kept here, since the same one can be started from several places
export const installing = new SvelteSet<string>();

// Also updates one. Says whether it worked
export async function install(id: string) {
  if (installing.has(id)) return false;
  installing.add(id);
  try {
    await request('plugin.install', { id });
    return true;
  } catch (reason) {
    showError((reason as Error).message);
    return false;
  } finally {
    installing.delete(id);
  }
}

export async function setEnabled(id: string, isEnabled: boolean) {
  try {
    await request('plugin.enable', { id, isEnabled });
  } catch (reason) {
    showError((reason as Error).message);
  }
}

interface PluginProblem {
  text: string;
  action?: { label: string; run: () => unknown };
}

// Why a plugin's widgets cannot be shown, and what the user can do about it
export function describePluginProblem(id: string): PluginProblem | undefined {
  if (!cove.plugins) return;
  const isBusy = installing.has(id);
  const plugin = findPlugin(id);
  if (!plugin) {
    const found = findInStore(id);
    return {
      text: `${found?.label ?? id} isn't installed. Your settings are kept`,
      ...(found &&
        !found.needsCove && {
          action: { label: isBusy ? 'Installing...' : 'Install', run: () => install(id) },
        }),
    };
  }
  const { label, isEnabled, isCompatible, update } = plugin;
  if (!isEnabled) {
    return {
      text: `${label} is turned off. Your settings are kept`,
      action: { label: 'Turn on', run: () => setEnabled(id, true) },
    };
  }
  if (!isCompatible) {
    return {
      text: `${label} needs an update. Your settings are kept`,
      ...(update && {
        action: { label: isBusy ? 'Updating...' : 'Update', run: () => install(id) },
      }),
    };
  }
}
