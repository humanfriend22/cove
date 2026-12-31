import { defineConfig } from 'vite-plus';

const ignorePatterns = ['archive/**', '.agents/**', 'build/**', 'data/**'];

export default defineConfig({
  fmt: {
    singleQuote: true,
    arrowParens: 'avoid',
    printWidth: 120,
    svelte: true,
    ignorePatterns,
  },
  lint: {
    jsPlugins: [{ name: 'vite-plus', specifier: 'vite-plus/oxlint-plugin' }],
    rules: { 'vite-plus/prefer-vite-plus-imports': 'error' },
    options: { typeAware: true, typeCheck: true },
    ignorePatterns,
    overrides: [
      {
        files: ['plugins/**'],
        rules: {
          'no-restricted-imports': [
            'error',
            {
              patterns: [
                {
                  // Without this, a plugin could build with its own copy of core, which only fails once it runs
                  group: ['../../**'],
                  message: 'Cannot import workspace code outside @cove/sdk',
                },
              ],
            },
          ],
        },
      },
    ],
  },
  test: { dir: 'tests' },
});
