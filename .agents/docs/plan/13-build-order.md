# Build order

Agreed. Every step ends with something that runs. Open proposals are settled, and untested points tried, just before or during the step that needs them.

Steps 0 to 3 are done, and part of step 4. For steps 5 and 6 core is done, and the UI is being built again since the first one was deleted on 2026-12-26: parts 1 to 3 and 5 below are done, and part 4 (List and Table were dropped on 2026-12-29, Text comes with part 7). "Done" in the list for step 5 below refers to the deleted one (`00-discussion.md`, "Where to pick up").

| Step | Build | Result | Settle or try first |
|---|---|---|---|
| 0 | folders, packages, CLI, Dockerfile | `cove serve` starts, also in Docker | `14-project.md` |
| 1 | `db.ts`, `collection.ts`, builders | a script saves and reads records | the field kinds (`03-settings.md`), the remaining proposals in `04-storage.md` |
| 2 | `plugin.ts`, `service.ts`, the SDK's service side | a test plugin whose timer adds records | none left |
| 3 | the web server with the stream, one fixed page, `useWidget` | records appear live in the browser | JavaScript size of Svelte and Bits UI, where popups go (`06-ui.md`) |
| 4 | plugin build: `manifest.json`, compiled widgets | a real widget from `plugins/` | whether the build can load every widget file (`06-ui.md`) |
| 5 | Cove's own UI: sidebar, Settings, Collections (order below) | a service is added by clicking | none left |
| - | a short trial on the Pi | speed and memory measured early | the wait for each save with `synchronous = FULL` |
| 6 | dashboard grid, edit mode, and the Text widget | the user arranges a dashboard | GridStack in Safari and with touch (`06-ui.md`) |
| later | actions, automations and the Button widget (put off on 2026-12-27) | "when a record is added, do something" | missed runs (`01-features.md`), where alerts are delivered |
| 8 | themes, offline, store, updates | | update rules (`05-updates.md`) |
| 9 | Docker on the Pi | | backups |
| 10 | Canvas | | |

The SDK's new form (`10-sdk.md`) replaces service classes and `useWidget`. Agreed on 2026-12-27, and built the same day, between parts 1 and 2 of the UI, since part 2 shows the first widget. That step has `defineService`, settings as props, plain methods, and `datetime` as UTC text (`03-settings.md`). Files and streams wait for the first plugin that needs them.

**School and Calendar** have their own steps, in `28-school-build.md`. Steps 1 to 6 and 8, the `list` setting, adding records from a page, the texts and events of Canvas, School with its page and widget, and Calendar with its page and widgets, were done on 2027-01-01. Left are Google Sheets and Infinite Campus (step 7).

## Cove's own UI

Agreed on 2026-12-27. The UI parts of steps 5, 6 and 8 are built in this order, with the design in `../design/DESIGN.md`. A shared part, such as the right sidebar, is made when a screen first needs it. Messages and the phone layout are built with each screen.

| Part | Build | Result | Settle or try first |
|---|---|---|---|
| 1 (done) | the frame: base CSS, icons, router, sidebar with the live list of pages | `/` opens the first page, which is still empty | icons with `<use>` |
| 2 (done) | a dashboard, only viewing: grid, title bar, live data | the demo widget works | none |
| 3 (done) | Settings: Services, then Pages. Brings the right sidebar, the form, the confirmation and the menu on a page's icon | a service and a page are added by clicking | service status in core (`15-status.md`) and the `Plugin` and `Service` classes (`12-core.md`), both done |
| 4 (done) | edit mode, and Cove's own widgets | the user arranges a dashboard | Text waits for part 7 (agreed). List and Table were dropped (agreed on 2026-12-29). `18-edit-mode.md` |
| 5 (done) | Collections | records and fields are edited | none left: record counts and field reordering were dropped for now |
| 6 (done) | Plugins and Theme | a plugin is installed by clicking | releasing plugins is left (`07-distribution.md`) |
| 7 (removed) | Documents | built, then removed on 2026-12-30 | `21-documents.md` |

The web server was first written again around one WebSocket, up to subscribing to pages and services (`11-protocol.md`). That is done, and so are parts 1 and 2 and the new form of the SDK, and part 3, edit mode of part 4, and part 5. Next is not chosen.

Until part 3, the page to look at is the one the demo makes.

Cove gets no login of its own. Access from other devices and through a proxy works since 2027-01-01 (`27-access.md`). What is left there, mainly saying why Cove cannot connect, is built before step 9.

The trial on the Pi comes after part 3 of the UI.

Steps 1 to 3 run one thin line through the whole system (plugin, database, browser), so a design problem shows up before anything is built on top.

## The deleted UI

It was built in this order in step 5:

1. **done:** `cove serve` starts installed plugins (left over from step 4)
2. **done:** the frame: the sidebar and an empty Settings page
3. **done:** Settings: the list of services, and adding, changing and deleting one through a form. The sidebar has icons (`06-ui.md`)
4. **done:** Collections: the list, a table with cells edited one at a time, creating one, editing its fields, deleted records
5. **done:** toasts, so a refused save shows why
