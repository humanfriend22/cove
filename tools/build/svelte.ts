import { svelte, type Options } from '@sveltejs/vite-plugin-svelte';
import { normalizePath } from 'vite-plus';
import { COVE_ROOT } from '#core/env.ts';

const isPackage = (filename: string) => normalizePath(filename).split('/').includes('node_modules');

// Without runes, Svelte compiles a component that uses none of them in its old mode.
// Without rootDir, two plugins with a widget file of the same name could get the same class names, so their styles clash
export const sveltePlugin = (options: Partial<Options> = {}) =>
  svelte({
    configFile: false,
    compilerOptions: {
      runes: ({ filename }) => (isPackage(filename) ? undefined : true),
      rootDir: COVE_ROOT,
    },
    ...options,
  });
