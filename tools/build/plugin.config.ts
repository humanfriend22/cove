import { glob, readFile, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { defineConfig, runnerImport } from 'vite-plus';
import { COVE_BUILD_DIR, COVE_MINOR_VERSION } from '#core/env.ts';
import type { Manifest } from '#core/plugin.ts';
import { isPluginVersion } from '#core/utils.ts';
import type { PageDefinition, WidgetDefinition } from '#sdk/client/define.ts';
import type { Plugin } from '#sdk/server/service.ts';
import { refuseUnsharedPlugin, SHARED } from './shared.ts';
import { sveltePlugin } from './svelte.ts';

// Runs in the plugin's folder: mise run build:plugin <id>
const pluginId = basename(process.cwd());
const outDir = join(COVE_BUILD_DIR, 'plugins', pluginId);

// Runs one of the plugin's files in Node
async function loadModule<T>(file: string) {
  const { module } = await runnerImport<T>(resolve(file), {
    configFile: false,
    logLevel: 'warn',
    // Node cannot load Bits UI, and a widget's definition needs nothing from it
    resolve: { alias: [{ find: /^bits-ui($|\/.*)/, replacement: join(import.meta.dirname, 'empty.ts') }] },
    plugins: [sveltePlugin({ emitCss: false })],
  });
  return module;
}

interface Definitions {
  widget: WidgetDefinition;
  page: PageDefinition;
}

// What each .svelte file in the widgets or pages folder defines
async function loadDefinitions<K extends keyof Definitions>(kind: K) {
  const files = await Array.fromAsync(glob(`${kind}s/*.svelte`));
  return Promise.all(
    files.map(async file => {
      const definition = (await loadModule<Partial<Definitions>>(file))[kind];
      if (!definition) {
        const define = { widget: 'defineWidget', page: 'definePage' }[kind];
        throw new Error(`${file} must export a ${kind}, made with ${define}`);
      }
      return { file, definition: { id: basename(file, '.svelte'), ...definition } };
    }),
  );
}

// Cove would only ever find the first one
function refuseSameIds(kind: string, items: { id: string }[]) {
  const ids = items.map(({ id }) => id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice) throw new Error(`Two ${kind} have the same id, '${twice}'`);
}

async function buildManifest({ widgets, pages }: Pick<Manifest, 'widgets' | 'pages'>): Promise<Manifest> {
  const { version } = JSON.parse(await readFile('package.json', 'utf8')) as { version: string };
  if (!isPluginVersion(version)) {
    throw new Error(`The version must be three numbers, such as 1.2.0, and not '${version}'`);
  }
  const { label, description, services } = (await loadModule<{ default: Plugin }>('index.ts')).default;
  refuseSameIds('services', services);
  refuseSameIds('widgets', widgets);
  refuseSameIds('pages', pages);
  return {
    id: pluginId,
    version,
    cove: COVE_MINOR_VERSION,
    label,
    description,
    services: services.map(({ id, label, settings }) => ({ id, label, settings })),
    widgets,
    pages,
  };
}

export default defineConfig(async () => {
  const widgets = await loadDefinitions('widget');
  const pages = await loadDefinitions('page');
  const manifest = await buildManifest({
    widgets: widgets.map(({ definition }) => definition),
    pages: pages.map(({ definition }) => definition),
  });
  const input = Object.fromEntries([
    ...widgets.map(({ file, definition }) => [`widgets/${definition.id}`, file]),
    ...pages.map(({ file, definition }) => [`pages/${definition.id}`, file]),
  ]);

  return {
    plugins: [refuseUnsharedPlugin, sveltePlugin()],
    builder: {
      async buildApp(builder) {
        // First, since it empties the folder that the widgets and pages go into
        await builder.build(builder.environments.server!);
        if (widgets.length || pages.length) await builder.build(builder.environments.client!);
        await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest));
      },
    },
    environments: {
      server: {
        resolve: { noExternal: true },
        build: {
          outDir,
          emptyOutDir: true,
          rolldownOptions: {
            input: 'index.ts',
            external: ['@cove/sdk/server'],
            output: { entryFileNames: 'index.js' },
          },
        },
      },
      client: {
        build: {
          outDir: join(outDir, 'ui'),
          emptyOutDir: true,
          modulePreload: false,
          cssCodeSplit: false,
          rolldownOptions: {
            preserveEntrySignatures: 'strict',
            external: SHARED,
            input,
            output: { entryFileNames: '[name].js', assetFileNames: '[name][extname]' },
          },
        },
      },
    },
  };
});
