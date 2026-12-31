import { join } from 'node:path';
import { defineConfig, type ProxyOptions } from 'vite-plus';
import { COVE_BUILD_DIR } from '#core/env.ts';
import { ASSETS_ADDRESS } from '#protocol/address.ts';
import { buildImportMapPlugin, SHARED } from '../../tools/build/shared.ts';
import { sveltePlugin } from '../../tools/build/svelte.ts';

const BASE = `${ASSETS_ADDRESS}/cove/`;

// When Cove stops, Vite would leave streams open or answer 500, and the browser would never reconnect.
// Closing the connection is what the browser sees without Vite
const proxy: ProxyOptions = {
  target: process.env.COVE_URL ?? 'http://localhost:3000',
  ws: true,
  configure(server) {
    server.on('proxyRes', (answer, _request, response) => {
      answer.on('close', () => answer.complete || response.destroy());
    });
    server.on('error', (_error, _request, response) => response.destroy());
  },
};

export default defineConfig(({ command }) => ({
  plugins: [sveltePlugin(), buildImportMapPlugin(BASE)],
  base: command === 'build' ? BASE : '/',
  server: { proxy: { '^/cove/(api|assets)/': proxy } },
  optimizeDeps: { include: SHARED.filter(name => !name.startsWith('@cove/')) },
  build: {
    outDir: join(COVE_BUILD_DIR, 'cove'),
    emptyOutDir: true,
    assetsDir: '',
    modulePreload: false,
    rolldownOptions: {
      // Keeps every export, since a plugin built later may need any of them
      preserveEntrySignatures: 'strict',
      input: { index: 'index.html', ...Object.fromEntries(SHARED.map(name => [name, name])) },
    },
  },
}));
