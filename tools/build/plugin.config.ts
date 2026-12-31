import { glob, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { defineConfig, runnerImport, type Plugin as VitePlugin } from 'vite-plus';
import { CoveError } from '#core/errors.ts';
import type { Manifest } from '#core/manifest.ts';
import { COVE_BUILD_DIR, COVE_MINOR_VERSION } from '#core/env.ts';
import { COVE_MAJOR_VERSION, isPluginVersion } from '#core/version.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';
import type { Plugin } from '#sdk/server/define.ts';
import { refuseUnsharedPlugin, SHARED } from './shared.ts';
import { sveltePlugin } from './svelte.ts';

// Runs in the plugin's folder: mise run build:plugin <id>
const folder = process.cwd();
const id = basename(folder);
const outDir = join(COVE_BUILD_DIR, 'plugins', id);

const EMPTY = '/@cove/empty';

const buildIgnoredPackagePlugin = (find: RegExp): VitePlugin => ({
  name: 'cove:empty-bits-ui',
  config: () => ({ resolve: { alias: [{ find, replacement: EMPTY }] } }),
  resolveId: id => (id === EMPTY ? id : undefined),
  load: id => (id === EMPTY ? 'export {};' : undefined),
});

async function load<T>(file: string) {
  const { module } = await runnerImport<T>(join(folder, file), {
    configFile: false,
    logLevel: 'warn',
    plugins: [buildIgnoredPackagePlugin(/^bits-ui($|\/.*)/), sveltePlugin({ emitCss: false })],
  });
  return module;
}

// Cove would only ever find the first one
function refuseSameIds(kind: string, items: { id: string }[]) {
  const ids = items.map(({ id }) => id);
  const twice = ids.find((id, index) => ids.indexOf(id) !== index);
  if (twice) throw new CoveError(`Two ${kind} have the same id, '${twice}'`);
}

async function loadWidget(file: string) {
  const { widget } = await load<{ widget?: WidgetDefinition }>(file);
  if (!widget) throw new CoveError(`${file} must export a widget, made with defineWidget`);
  return { file, definition: { id: basename(file, '.svelte'), ...widget } };
}

async function loadManifest(widgets: Manifest['widgets']): Promise<Manifest> {
  const { version } = await load<{ version: string }>('package.json');
  if (!isPluginVersion(version)) {
    throw new CoveError(`The version must be three numbers, such as 1.2.0, and not '${version}'`);
  }
  const { label, description, services } = (await load<{ default: Plugin }>('index.ts')).default;
  refuseSameIds('services', services);
  refuseSameIds('widgets', widgets);
  return {
    id,
    version,
    cove: COVE_MINOR_VERSION,
    label,
    description,
    services: services.map(({ id, label, settings }) => ({ id, label, settings })),
    widgets,
  };
}

export default defineConfig(async () => {
  const files = await Array.fromAsync(glob('widgets/*.svelte'));
  const widgets = await Promise.all(files.map(loadWidget));
  const manifest = await loadManifest(widgets.map(({ definition }) => definition));

  return {
    plugins: [refuseUnsharedPlugin, sveltePlugin()],
    builder: {
      async buildApp(builder) {
        await builder.build(builder.environments.server!);
        if (widgets.length) await builder.build(builder.environments.client!);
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
            input: Object.fromEntries(widgets.map(({ file, definition }) => [definition.id, file])),
            output: { entryFileNames: '[name].js', assetFileNames: '[name][extname]' },
          },
        },
      },
    },
  };
});
