import { existsSync, readdirSync } from 'node:fs';
import { glob, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  createBuilder,
  defineConfig,
  runnerImport,
  type Plugin as VitePlugin,
  type UserConfig,
} from 'vite-plus';
import { CoveError } from '#core/errors.ts';
import type { Manifest } from '#core/manifest.ts';
import { COVE_BUILD_DIR, COVE_ROOT } from '#core/env.ts';
import type { WidgetDefinition } from '#sdk/client/define.ts';
import type { Plugin } from '#sdk/server/define.ts';
import { refuseUnshared, SHARED } from './shared.ts';
import { sveltePlugin } from './svelte.ts';

// Run with: mise run build:plugins for all of them, or mise run build:plugin followed by the plugins to build
const PLUGINS = join(COVE_ROOT, 'plugins');

const EMPTY = '/@cove/empty';

// Node cannot load its .svelte files, and reading a definition needs none of its components
const emptyBitsUi: VitePlugin = {
  name: 'cove:empty-bits-ui',
  // An alias, because packages are otherwise left to Node without asking a plugin
  config: () => ({ resolve: { alias: [{ find: /^bits-ui($|\/.*)/, replacement: EMPTY }] } }),
  resolveId: id => (id === EMPTY ? id : undefined),
  load: id => (id === EMPTY ? 'export {};' : undefined),
};

const loadPlugin = sveltePlugin({ emitCss: false });
async function load<T>(folder: string, file: string) {
  return (
    await runnerImport<T>(file, {
      configFile: false,
      logLevel: 'warn',
      root: folder,
      plugins: [emptyBitsUi, loadPlugin],
    })
  ).module;
}

// Cove would only ever find the first one
function refuseSameIds(items: { id: string; name: string }[]) {
  const names = new Map<string, string>();
  for (const { id, name } of items) {
    const other = names.get(id);
    if (other) throw new CoveError(`${other} and ${name} have the same id, '${id}'`);
    names.set(id, name);
  }
}

async function loadWidgets(folder: string) {
  const paths = await Array.fromAsync(glob(join(folder, 'widgets/*.svelte')));
  const widgets = await Promise.all(
    paths.map(async file => {
      const { widget } = await load<{ widget?: WidgetDefinition }>(folder, file);
      const name = basename(file, '.svelte');
      if (!widget)
        throw new CoveError(`widgets/${name}.svelte must export a widget, made with defineWidget`);
      return {
        file,
        definition: { id: name, ...widget },
      };
    }),
  );

  refuseSameIds(widgets.map(({ file, definition }) => ({ id: definition.id, name: file })));
  return widgets;
}

function writeManifest(
  id: string,
  folder: string,
  widgets: Awaited<ReturnType<typeof loadWidgets>>,
): VitePlugin {
  return {
    name: 'cove:manifest',
    applyToEnvironment: environment => environment.name === 'server',
    async generateBundle() {
      const { default: plugin } = await load<{ default: Plugin }>(folder, join(folder, 'index.ts'));
      refuseSameIds(plugin.services.map(({ id, label }) => ({ id, name: `Service ${label}` })));
      const { version } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8')) as {
        version: string;
      };
      const manifest: Manifest = {
        id,
        version,
        label: plugin.label,
        description: plugin.description,
        services: plugin.services.map(({ id, label, settings }) => ({ id, label, settings })),
        widgets: widgets.map(({ definition }) => definition),
      };
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: JSON.stringify(manifest),
      });
    },
  };
}

async function pluginConfig(id: string): Promise<UserConfig> {
  const folder = join(PLUGINS, id);
  const outDir = join(COVE_BUILD_DIR, 'plugins', id);
  const widgets = await loadWidgets(folder);

  return {
    root: folder,
    plugins: [refuseUnshared, sveltePlugin(), writeManifest(id, folder, widgets)],
    builder: {
      async buildApp(builder) {
        // First, because it empties the plugin's folder in dist
        await builder.build(builder.environments.server!);
        if (widgets.length) await builder.build(builder.environments.client!);
      },
    },
    environments: {
      server: {
        resolve: { noExternal: true },
        build: {
          outDir,
          emptyOutDir: true,
          rolldownOptions: {
            input: join(folder, 'index.ts'),
            // With its own copy of SettingError, a plugin's errors would not be recognised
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
}

// Names come after a `--` in the script, because Vite would take one as the project folder otherwise
const separator = process.argv.indexOf('--');
const named = separator < 0 ? [] : process.argv.slice(separator + 1);
const ids = named.length
  ? named
  : readdirSync(PLUGINS, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name);

export default defineConfig({
  builder: {
    async buildApp(root) {
      for (const id of ids) {
        if (!existsSync(join(PLUGINS, id, 'index.ts')))
          throw new CoveError(`No plugin at plugins/${id}`);
        const builder = await createBuilder({ ...(await pluginConfig(id)), configFile: false });
        await builder.buildApp();
      }
      // If nothing here counts as built, Vite goes on to build the root, which has no index.html
      root.environments.client!.isBuilt = true;
    },
  },
});
