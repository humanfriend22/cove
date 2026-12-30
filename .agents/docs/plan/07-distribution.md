# Building and distributing plugins

## Agreed

- Plugins are contributed to the owner's repo. CI builds each one and publishes a release; Cove downloads the built files. Cove never runs the Svelte compiler.
- The build writes the widget and page definitions from the `.svelte` files into `manifest.json`, like a codegen step. Core reads only the manifest and never runs widget code. Authors do not edit that part by hand.

- A plugin is installed when its folder is in `data/plugins/`. At startup Cove adds a row for a new one to the `plugins` table, which only remembers the version and whether it is enabled. The store will download into that folder.
- In development, `COVE_PLUGINS_DIR=build/plugins` makes Cove use the locally built plugins, so nothing has to be copied. `mise run server` sets it.

Agreed on 2026-12-30:

- `index.json` lists every plugin with a link to download it. Each built plugin is one archive in a GitHub Release. Committing the built files and linking to each was considered.
- The index is on GitHub Pages, and not in the repo, so CI commits nothing (the owner chose Pages, since it is simple). A release that holds only the index was considered. Not built: `COVE_PLUGINS_INDEX` still has the address in the repo.
- A plugin is tied to a version of Cove, and not to versions of Svelte and Bits UI. Cove's version decides those.

### Installing, updating and removing

Agreed on 2026-12-30. Core and the Plugins screen were built the same day by Claude. Releasing is not built.

- **A plugin runs only when the first two numbers of its Cove are the same as this one's**, such as 0.3. Svelte, Bits UI and the SDK may only change when those do. `src/core/version.ts` has them, from the root's `package.json`, and a plugin's build writes them in its manifest as `cove`.
  - After Cove goes from 0.3 to 0.4, plugins stay stopped until the user updates them, with "Update all".
  - A plugin for a newer Cove is listed and cannot be installed.
- An entry in `plugins/index.json`, by the plugin's id, has `version`, `cove`, `label`, `description`, `url` and `sha256`. CI will write it. `COVE_PLUGINS_INDEX` is its address: the one in the repo on GitHub when `NODE_ENV` is `production`, and otherwise the local file, which may be missing. In a local one, `url` can be a path.
- Cove reads the index when it starts and once a day, and when the Plugins screen asks for it.
- Installing downloads the archive, checks its hash, unpacks it with the system's `tar` beside the plugin's folder, and checks its manifest. Only then is the old version stopped and its folder replaced. If something fails before that, the old one goes on. What Cove did not finish is put right when it starts.
- Changes to one plugin wait for each other.
- Removing deletes its services. Collections, and its widgets on pages, stay. `widgets.plugin` and `pages.plugin` are therefore not references in the database.
- `COVE_PLUGINS_DIR` is `data/plugins`, and the tasks in `mise.toml` set it to the local builds. A plugin removed there comes back with the next build.
- Not now: default plugins on the first start, going back to an older version, showing what an update breaks.

Files: `src/core/store.ts` (the index and downloads), `src/core/plugin.ts` (the rest), `tests/core/plugins.test.ts`. The browser gets the `plugins` topic and `plugin.check`, `install`, `enable` and `remove`.

The screen is `src/ui/src/pages/settings/Plugins.svelte`, with `AddPlugin`, `NewPlugin` and `EditPlugin` for its panel, and `src/ui/src/data/plugins.svelte.ts`. Claude's choices, not confirmed by the owner:

- A plugin in the list to install opens first, and has an Install button there, since it is someone else's code.
- "Update all" shows when there are two or more updates.
- A card whose plugin is missing, turned off or needs an update says so, with the button that fixes it.
- An installed or updated plugin works in open pages without a reload. Its files have the version in their address for that. If a plugin is only built again, with the same version, an open page keeps the old files until it is reloaded.

Tried with a script in Chrome and a local index: installing, also from a card, updating one and all, turning off and on, removing, and a phone's width. **Not tried:** an index and archives over https, Safari, a real phone.

## Proposed

- Default plugins are downloaded on first start like any other plugin, not built into the Docker image, and can be uninstalled. Without internet on first start, Cove works but has no widgets until it can download them.
- Review of the pull request is the audit. CI publishes `<id>-<version>.tar.gz` with its SHA-256 and updates `index.json`; Cove checks the hash before unpacking.
- Contents: `manifest.json` (id, version, the version of Cove it is for, and the definitions), `index.js`, `ui/*.js`, `styles.css`.
- Server dependencies are bundled, so there is no install step on the Pi. No native addons.
