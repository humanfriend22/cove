# Building and distributing plugins

## Agreed

- Plugins are contributed to the owner's repo. CI builds each one and publishes a release; Cove downloads the built files. Cove never runs the Svelte compiler.
- The build writes the widget and page definitions from the `.svelte` files into `manifest.json`, like a codegen step. Core reads only the manifest and never runs widget code. Authors do not edit that part by hand.

- A plugin is installed when its folder is in `data/plugins/`. At startup Cove adds a row for a new one to the `plugins` table, which only remembers the version and whether it is enabled. The store will download into that folder.
- `COVE_PLUGINS_DIR` is `build/plugins` in development unless it is set, so Cove uses the locally built plugins and nothing has to be copied. It must never be `plugins/`: that has the source, without a `manifest.json`, and removing a plugin deletes its folder. With `NODE_ENV=production`, as in Docker, it is `plugins` in the data folder.

Agreed on 2026-12-30:

- `plugins.json` lists every plugin with a link to download it. Each built plugin is one archive in a GitHub Release. Committing the built files and linking to each was considered.
- The index is on GitHub Pages, and not in the repo, so CI commits nothing (the owner chose Pages, since it is simple). A release that holds only the index was considered.
- A plugin is tied to a version of Cove, and not to versions of Svelte and Bits UI. Cove's version decides those.

### Releasing

Agreed on 2026-12-30. Built the same day by Claude, and not yet run on GitHub: `.github/workflows/`, `tools/release/`, and the task `release:plugins`. The script was tried with a fake `gh`.

- A release's tag is `plugin-<id>-v<version>`, without Cove's version.
- The index is called `plugins.json`, not `index.json`, and is at `https://humanfriend22.github.io/cove/plugins.json`.
- Every plugin in `plugins/` is released. The demo, which was not, is gone, and so is the `"release": false` that kept it out.
- An entry keeps `cove`, and the rule below stays: only the same first two numbers. A `minimumCoveVersion` was considered, but an older plugin would then load after a breaking change to Svelte, Bits UI or the SDK.
- So when those two numbers change, every plugin's version has to be raised too. **Versions are only changed by hand**, since a new one should be intentional: the `bump` task was removed on 2026-12-30. Releasing stops with an error when a plugin was forgotten. A separate number for the plugin API was considered. Look again at 1.0.


Agreed on 2026-12-30. Core and the Plugins screen were built the same day by Claude.

- **A plugin runs only when the first two numbers of its Cove are the same as this one's**, such as 0.3. Svelte, Bits UI and the SDK may only change when those do. `src/core/env.ts` has them, from the root's `package.json`, and a plugin's build writes them in its manifest as `cove`.
  - After Cove goes from 0.3 to 0.4, plugins stay stopped until the user updates them, with "Update all".
  - A plugin for a newer Cove is listed and cannot be installed.
- An entry in `plugins.json`, by the plugin's id, has `version`, `cove`, `label`, `description`, `url` and `sha256`. `version` is three numbers, such as 1.2.0: a prerelease is refused by the build and left out of the list. CI writes it. `COVE_PLUGINS_INDEX` is its address: the one on GitHub Pages when `NODE_ENV` is `production`, and otherwise `build/pages/plugins.json`, which may be missing. In a local one, `url` can be a path.
- **To try the list in development (2026-12-30):** `mise run release:plugins` outside GitHub Actions releases nothing. It writes the archives and `plugins.json` to `build/pages/`. Every plugin is installed already, since `mise run dev` builds into the folder that Cove runs them from, so remove one first to install it from the list.
- Cove reads the index when it starts and once a day, and when the Plugins screen asks for it.
- Installing downloads the archive, checks its hash, unpacks it with the system's `tar` beside the plugin's folder, and checks its manifest. Only then is the old version stopped and its folder replaced. If something fails before that, the old one goes on. What Cove did not finish is put right when it starts.
- Changes to one plugin wait for each other.
- Removing deletes its services. Collections, and its widgets on pages, stay. `widgets.plugin` and `pages.plugin` are therefore not references in the database.
- In development, `COVE_PLUGINS_DIR` is the local builds, by its default in `src/core/env.ts`. A plugin removed there comes back with the next build.
- Not now: default plugins on the first start, going back to an older version, showing what an update breaks.

Files: `src/core/store.ts` (the index and downloads), `src/core/plugin.ts` (the rest). The browser gets the `plugins` topic and `plugin.check`, `install`, `enable` and `remove`.

The screen is `src/ui/src/pages/settings/Plugins.svelte`, with `AddPlugin` and `Plugin` (one that is installed or can be) for its panel, and `src/ui/src/data/plugins.svelte.ts`. Claude's choices, not confirmed by the owner:

- A plugin in the list to install opens first, and has an Install button there, since it is someone else's code.
- "Update all" shows when there are two or more updates.
- A card whose plugin is missing, turned off or needs an update says so, with the button that fixes it.
- An installed or updated plugin works in open pages without a reload. Its files have the version and the Cove it was built for in their address for that. Only when a plugin is built again with both the same, as in development, does an open page keep the old files until it is reloaded.

Tried with a script in Chrome and a local index: installing, also from a card, updating one and all, turning off and on, removing, and a phone's width. **Not tried:** an index and archives over https, Safari, a real phone.

## Proposed

- Review of the pull request is the audit. Cove checks an archive's hash before unpacking.
- `check.yml` runs on pull requests. `release.yml` runs it on a push to `main`, then releases, then deploys Pages. A release that exists is kept, and `plugins.json` is written from the released archives, so the hashes match. It fails when a plugin's release is for an older Cove and its version was not raised.

- Default plugins are downloaded on first start like any other plugin, not built into the Docker image, and can be uninstalled. Without internet on first start, Cove works but has no widgets until it can download them.
- Contents: `manifest.json` (id, version, the version of Cove it is for, and the definitions), `index.js`, `ui/*.js`, `styles.css`.
- Server dependencies are bundled, so there is no install step on the Pi. No native addons.
