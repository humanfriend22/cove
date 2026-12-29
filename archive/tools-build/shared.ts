import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite-plus';

// Not for a widget: the server, the compiler, an entry that only throws, and custom renderers,
// which would change a setting for every widget on the page
const NOT_FOR_WIDGETS =
  /^\.\/(server|compiler|internal|internal\/server|renderer|internal\/flags\/custom-renderer)$/;

// Read from the package, because the compiler adds imports whose names can change with an update
function readSvelteEntries() {
  const file = fileURLToPath(import.meta.resolve('svelte/package.json'));
  const { exports } = JSON.parse(readFileSync(file, 'utf8')) as {
    exports: Record<string, string | { default?: string }>;
  };
  return (
    Object.entries(exports)
      // Entries without a default have only types
      .filter(
        ([path, target]) =>
          typeof target === 'object' && target.default && !NOT_FOR_WIDGETS.test(path),
      )
      .map(([path]) => `svelte${path.slice(1)}`)
  );
}

// What Cove provides to widgets. Every widget on a page must get the same copy
export const SHARED = [
  '@cove/sdk/client',
  '@internationalized/date',
  'bits-ui',
  ...readSvelteEntries(),
];

const PACKAGES = ['@cove/sdk/client', '@internationalized/date', 'bits-ui', 'svelte'];

// Without this, a plugin would get its own copy of whatever Cove does not provide
export const refuseUnshared: Plugin = {
  name: 'cove:refuse-unshared',
  enforce: 'pre',
  applyToEnvironment: environment => environment.name === 'client',
  resolveId(name, importer) {
    if (
      SHARED.includes(name) ||
      !PACKAGES.some(shared => name === shared || name.startsWith(`${shared}/`))
    )
      return;
    this.error(`${importer} imports ${name}, which Cove does not provide`);
  },
};

// Tells plugin widgets where the UI's copies of the shared packages are, or the browser would load a second Svelte
export const importMap = (base: string): Plugin => ({
  name: 'cove:import-map',
  transformIndexHtml: {
    order: 'post',
    async handler(_html, { server, bundle }) {
      const chunks = Object.values(bundle ?? {}).filter(file => file.type === 'chunk');
      const address = async (name: string) => {
        if (!server)
          return base + chunks.find(chunk => chunk.isEntry && chunk.name === name)!.fileName;
        // The shared packages are all outside src/ui, and Vite serves such files from /@fs
        const file = await server.environments.client.pluginContainer.resolveId(name);
        return `/@fs${file!.id}`;
      };
      const imports = Object.fromEntries(
        await Promise.all(SHARED.map(async name => [name, await address(name)])),
      );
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
