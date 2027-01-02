# Cove

Self-hosted, plugin-powered personal dashboard. This is the third attempt. The main design is written down, and Cove is now being built step by step: see `.agents/docs/plan/13-build-order.md`, and "Where to pick up" in `.agents/docs/plan/00-discussion.md`.

## Read `.agents/` first

**`.agents/` is where agents find their information about Cove.** Look there before planning, answering design questions or changing code, and put new design docs and notes there.

**Everything that was in `docs/` has moved to `.agents/docs/`, and the root `CONTEXT.md` to `.agents/CONTEXT.md`.** If a skill, tool or older note says `docs/...` or `CONTEXT.md`, use the path under `.agents/`. For example, decision records go in `.agents/docs/adr/`, not `docs/adr/`.

- `.agents/CONTEXT.md`: Cove's terms, and which words to avoid.
- `.agents/docs/plan/`: the current design. Start with `README.md`, then `00-discussion.md`.
- `.agents/docs/design/`: the UI design. Start with `README.md`, then `DESIGN.md`. Where it differs from `plan/06-ui.md`, it wins.

The root `docs/` is reserved for the code of Cove's future documentation site. Do not look for design docs there or add any.

## How to work here

- The owner writes the code by hand. Do not write or edit source files unless asked, and then only a small, named task, never a whole step. Syntax help and review are welcome.
- Discuss a design before writing it down. Mark it **agreed** only when the owner has said so; otherwise **proposed**.
- **The data in `data/` does not matter yet.** When `src/core/schema.ts` changes, do not write a migration for it: delete `data/`, which has the migrations in `data/migrations`, then run `vp exec drizzle-kit generate --name init`. Stop and ask if `data/` has more in it than the databases, such as plugins.
- **Do not touch git:** no `init`, commits, branches or any other git command. To keep an old version, move or copy it into a new folder.

## Earlier attempts

- `archive/iteration1/` and `archive/iteration2/` hold earlier attempts (code and design docs). **Disregard them when making decisions.** Only planning agents may read them, for background. Nothing in them is settled, and code is not copied from them.

## Tooling

See `.agents/docs/plan/09-stack.md` for the stack.

- `mise.toml` is the only place for scripts: do not add them to `package.json` or shell files. The one exception is `tools/build/plugin.sh`, which the task `build:plugin` runs. `mise tasks` lists them. `vp install` installs, `mise run dev` runs Cove and the UI's dev server at http://localhost:5173, and restarts Cove when its code or a plugin changes, `mise run start` builds everything and runs Cove, `mise run build:ui` builds Cove's browser files, `mise run build:server` builds its server into `build/server`, which the Docker image runs, `mise run build:plugins` builds every plugin (`mise run build:plugin <id>` builds only that one), `mise run release:plugins` also writes `build/pages/plugins.json`, the list of plugins to install in development (only in GitHub Actions does it release anything), `mise run check` checks formatting, lint and types, including `.svelte` files (plain `vp check` fails, see `.agents/docs/plan/09-stack.md`), `vp test run` runs the tests, though `tests/` is deleted for now. `package.json` has no scripts. `vp help` lists commands of Vite+; docs are in `node_modules/vite-plus/docs`.
- **Docker is back** (noted on 2027-01-01): `Dockerfile`, `docker-compose.yml`, and `.github/workflows/image.yml`, which pushes the image and is started by hand. See "Docker" in `.agents/docs/plan/14-project.md`. It can be opened at any address, also through a proxy that keeps `Host` (`27-access.md`).
- Import `defineConfig` from `vite-plus` and test APIs from `vite-plus/test`.
- Tests and fixtures go in `tests/`, never in `src/`.

## Comments

- Don't add comments that only restate the code. Comment only what the code cannot say, such as why something is done.
- A comment that fits on one line uses `//`, not `/* */` or `/** */`.
