# Building and distributing plugins

## Agreed

- Plugins are contributed to the owner's repo. CI builds each one and publishes a release; Cove downloads the built files. Cove never runs the Svelte compiler.
- The build writes the widget and page definitions from the `.svelte` files into `manifest.json`, like a codegen step. Core reads only the manifest and never runs widget code. Authors do not edit that part by hand.

- A plugin is installed when its folder is in `data/plugins/`. At startup Cove adds a row for a new one to the `plugins` table, which only remembers the version and whether it is enabled. The store will download into that folder.
- In development, `COVE_PLUGINS_DIR=build/plugins` makes Cove use the locally built plugins, so nothing has to be copied.

Agreed on 2026-12-30:

- `plugins/index.json` in the repo lists every plugin with a link to download it. Each built plugin is one archive in a GitHub Release. Committing the built files and linking to each was considered.
- A plugin is tied to a version of Cove, and not to versions of Svelte and Bits UI. Cove's version decides those.

## Proposed

- Default plugins are downloaded on first start like any other plugin, not built into the Docker image, and can be uninstalled. Without internet on first start, Cove works but has no widgets until it can download them.
- Review of the pull request is the audit. CI publishes `<id>-<version>.tar.gz` with its SHA-256 and updates `index.json`; Cove checks the hash before unpacking.
- Contents: `manifest.json` (id, version, the version of Cove it is for, and the definitions), `index.js`, `ui/*.js`, `styles.css`.
- Server dependencies are bundled, so there is no install step on the Pi. No native addons.
