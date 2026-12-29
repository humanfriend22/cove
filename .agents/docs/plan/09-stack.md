# Stack

| Part | Choice | Status |
|---|---|---|
| Language | TypeScript 7.1 | agreed |
| Runtime | Node 26 | in use |
| Packages | pnpm | in use |
| Toolchain | Vite+ (`vp`): format, lint, type check, test, build | in use |
| Tasks, and the version of Node | mise | in use |
| Database | SQLite via `node:sqlite` | agreed |
| Database code | Drizzle 1.0.0-rc.6, exact version pinned. The stable 0.45.4 has no `node:sqlite` support. Tested on Node 26.15.1 with a table described at runtime | agreed |
| UI | Svelte 5, one version provided by Cove, drawn in the browser | agreed |
| UI components | Bits UI, one version provided by Cove | agreed |
| Plugin processes | one Node process per plugin | agreed |
| Definitions | Cove's own builders | agreed |
| Deployment | Docker on a Raspberry Pi | agreed, but the Docker setup is deleted for now |
| Server | Hono 5 with `@hono/node-server`. Chosen over plain `node:http` for cookies and middleware | agreed |
| Browser and core | one WebSocket for all data, with `ws` (`11-protocol.md`). HTTP only for files | agreed |

## Checking Svelte files

TypeScript cannot read `.svelte` files by itself. Tested on 2026-12-24 with `svelte-check` 4.8.2 and Svelte 5.63.0:

- TypeScript 7.1.2 works with `@sveltejs/ts-content-mapper` 0.2.2 and a `contentMappers` entry in `tsconfig.json`. `svelte-check` calls its TypeScript 7 support experimental.
- TypeScript 6 gives the same results without the extra package.
- `vp check` (1.11.1) type checks each plugin's `.ts` files, using that plugin's own `tsconfig.json`. It does **not** type check `.svelte` files: it reports a pass even when they contain type errors. `svelte-check` has to run beside it.
- `vp check` rejects a `tsconfig.json` containing `contentMappers` unless `TSRS_LINT_RUN_EXTERNAL_CODE=1` is set, because a content mapper is outside code that runs during the check. Vite+ has no setting for it yet (https://github.com/voidzero-dev/vite-plus/issues/3476). Even with it, `.svelte` files are not checked; support is being built (https://github.com/oxc-project/oxc/issues/30721).
- **Agreed:** TypeScript 7.1 with one `tsconfig.json` per plugin, containing `contentMappers`. A task (`check` in `mise.toml`) sets the variable, runs `vp check`, then runs `svelte-check` once: `src/ui/tsconfig.json` includes `plugins`, so that one run covers the UI and every plugin (built, about 4 s in total). Use `mise run check`: plain `vp check` fails without the variable.
- Not tested: whether Zed's oxlint server also needs the variable to show type errors in `.ts` files.
- Editor (Zed): its Svelte extension brings its own TypeScript 6, so the project's TypeScript 7 does not get in the way. Errors and autocomplete for `actions.` work in `.svelte` files.
- Unexplained: in one setup, Zed's installed language server (0.18.6) showed records inside `{#each}` as `unknown`. Version 0.19.3 did not, on the same files. Update it if this appears.
