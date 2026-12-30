# UI cleanup and theme split

**Agreed** and built on 2026-12-29, except where marked **proposed**.

## CSS

| File | Holds |
|---|---|
| `src/ui/src/base.css` | what Cove needs to work without a theme: box sizing, margin reset, GridStack's CSS, reduced motion, the iOS input size, and enough for popups and switches to be seen |
| a component's `<style>` | layout the component breaks without, such as the table's sticky columns and the grid's cell sizes. No colors, borders, radii or fonts |
| `src/ui/src/theme.css` | all the look: the variables, the elements, Bits UI's `data-*` attributes and Cove's classes |

- Essential layout cannot be overridden by a theme, so component styles are outside any layer.
- A user's CSS is loaded on top of `theme.css`, so changing one variable is enough to turn the green blue.
- Without `theme.css`, Cove is plain but works. To see that, remove its line from `index.html`.
- Load order: `@layer base, theme, plugins, user`.

## Class names

- Parts from Bits UI, such as menus, selects and switches, are styled by their `data-*` attributes, so those in plugins match too. They get a class only to tell one from the others, such as `.drawer`.
- No components are shared with plugins yet. One is shared when a second plugin needs the same thing.

A class is added only where the element and its container do not already identify it, such as `.sidebar a`. More may be added later to make themes easier. A theme and a plugin can rely on these.

| Class | For |
|---|---|
| `.muted`, `.small` | secondary and small text |
| `.success`, `.warning`, `.error` | colored text |
| `.box` | a framed message, with `.warning` or `.error` for its color |
| `.subheading` | the heading of a group in a panel or list |
| `.actions`, `.stretch` | a row of buttons, and equally wide ones |
| `.button`, `.primary` | a link that looks like a button |
| `.danger`, `.filled` | kinds of button |
| `.popup` | what floats over the page |
| `.panel` | the right sidebar |
| `.list` | a framed list of rows |

Parts of single screens have their own, such as `.sidebar`, `.card`, `.dashboard`, `.drawer` and `.table-box`.

## Folders

`components/dashboard/` holds the dashboard's components. The other components and `pages/` stay as they were.

## Themes

**Proposed:** `src/ui/src/themes/` has `light.css`, `harbour.css` and `ink.css`, made from `../design/tokens/`. A theme is tried by linking it after `theme.css` in `index.html`.

Picking a theme and the "Your CSS" box in Settings need core to store them, and stay in step 8 of `13-build-order.md`.
