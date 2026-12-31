import { svelte, type Options } from '@sveltejs/vite-plugin-svelte';
import { COVE_ROOT } from '#core/env.ts';

export const sveltePlugin = (options: Partial<Options> = {}) =>
  svelte({
    configFile: false,
    compilerOptions: {
      // Without this, Svelte compiles a component that uses no runes in its old mode. Packages may still need that mode
      runes: ({ filename }) => (filename.includes('/node_modules/') ? undefined : true),
      // Without this, widgets of two plugins with the same file name could get the same class names, so their styles clash
      rootDir: COVE_ROOT,
    },
    ...options,
  });
