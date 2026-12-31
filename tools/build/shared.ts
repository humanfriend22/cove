import type { Plugin } from 'vite-plus';

// What Cove provides in the browser, so that widgets and the UI use the same copy
export const SHARED = [
  '@cove/sdk/client',
  'bits-ui',
  '@internationalized/date',
  // svelte
  'svelte',
  'svelte/animate',
  'svelte/attachments',
  'svelte/easing',
  'svelte/events',
  'svelte/legacy',
  'svelte/motion',
  'svelte/reactivity',
  'svelte/reactivity/window',
  'svelte/store',
  'svelte/transition',
  // svelte compiler
  'svelte/internal/client',
  'svelte/internal/disclose-version',
  'svelte/internal/init-operations',
  'svelte/internal/flags/async',
  'svelte/internal/flags/legacy',
  'svelte/internal/flags/tracing',
];

// Or a plugin would get a copy of its own
export const refuseUnsharedPlugin: Plugin = {
  name: 'cove:refuse-unshared',
  enforce: 'pre',
  applyToEnvironment: environment => environment.name === 'client',
  resolveId(name, importer) {
    const isPartOfShared = SHARED.some(shared => name.startsWith(`${shared}/`));
    if (isPartOfShared && !SHARED.includes(name)) {
      this.error(`${importer} imports ${name}, which Cove does not provide`);
    }
  },
};

// Tells plugin widgets where the UI's copies of the shared packages are, or the browser would load a second Svelte
export const buildImportMapPlugin = (base: string): Plugin => ({
  name: 'cove:import-map',
  transformIndexHtml: {
    order: 'post',
    async handler(_html, { server, bundle }) {
      const chunks = Object.values(bundle ?? {}).filter(file => file.type === 'chunk');
      async function findAddress(name: string) {
        if (!server) return base + chunks.find(chunk => chunk.isEntry && chunk.name === name)!.fileName;
        // The shared packages are all outside src/ui, and Vite serves such files from /@fs
        const file = await server.environments.client.pluginContainer.resolveId(name);
        return `/@fs${file!.id}`;
      }
      const imports = Object.fromEntries(await Promise.all(SHARED.map(async name => [name, await findAddress(name)])));
      return [
        {
          tag: 'script',
          attrs: { type: 'importmap' },
          children: JSON.stringify({ imports }),
          injectTo: 'head-prepend',
        },
      ];
    },
  },
});
