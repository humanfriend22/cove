# Cove UI design

The agreed UI for Cove, designed on 2026-12-26. Start with [DESIGN.md](DESIGN.md).

The School and Calendar plugins were added on 2027-01-01. Their files start with `school` and `calendar`, and their specs are [25-school.md](../plan/25-school.md) and [26-calendar.md](../plan/26-calendar.md), not `DESIGN.md`. They use the variable names and sizes of `src/ui/src/theme.css`.

| Path | What it is | Use it for |
|---|---|---|
| `DESIGN.md` | the full spec: every screen, size, behaviour and decision | the source of truth |
| `tokens/` | theme files with the CSS variables. `cove-dark.css` is the default | copy into the base CSS |
| `screens/desktop`, `screens/phone` | a picture of every state (1440x900; phone 390x844 at double size) | see what it should look like |
| `html/desktop`, `html/phone` | the same states as plain HTML and CSS, same file names | read exact sizes, spacing and structure |
| `prototypes/` | clickable versions with sample data | try the behaviour |
| `later/automations/` | put off by the owner | do not build now |
| `history/` | the three first directions and early layouts | background only, do not build |

## Opening them

- `html/` files open directly in a browser.
- `prototypes/` need a web server, because they load themselves again: run `python3 -m http.server 8000` in this folder, then open `http://localhost:8000/prototypes/dashboard.html`.

## For Claude Code

- Read `DESIGN.md` first, then only the files for the screen you are working on. The "Files" line under each screen names them.
- **Where this differs from `../plan/06-ui.md`, this is newer and wins.** Section 2 of `DESIGN.md` lists every difference. For everything below the UI (core, API, SDK), `../plan/` still holds.
- Build it with Svelte 5 and Bits UI, as the plan says. Do not copy the prototypes' code: they run on a small React-based runtime (`support.js`) that has nothing to do with Cove. Copy the look from `html/` and the behaviour from `DESIGN.md`.
- `prototypes/settings.html` and `prototypes/phone.html` still contain the unused automations code. Ignore it.
- Inside `prototypes/`, colour variables have short names (`--bg`, `--strong`). `html/` and `tokens/` use the real names. Go by those.
- All names and numbers on the screens are sample data.
