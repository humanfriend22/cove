import { join } from 'node:path';
import { defineConfig } from 'vite-plus';
import { COVE_BUILD_DIR } from '#core/env.ts';

export default defineConfig({
  ssr: { noExternal: ['lucide-static'] },
  build: {
    ssr: true,
    outDir: join(COVE_BUILD_DIR, 'server'),
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        cli: 'src/cli/index.ts',
        entry: 'src/runtime/entry.ts',
        sdk: 'src/sdk/server/index.ts',
      },
      output: { entryFileNames: '[name].js', chunkFileNames: '[name].js' },
    },
  },
});
