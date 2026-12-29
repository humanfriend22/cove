# Features

Only what the owner has agreed to. Open items are listed at the end.

## Goal

A general platform that lets plugin authors and users build the workflows they need. It is not one app that combines every other app. An author should mostly have to write the service-specific part (getting data and acting on it).

## Agreed

- **Collections:** inspired by Notion databases. The user controls how data is laid out; widgets and plugins ask for a shape.
- **Widgets:** cards the user drags around a page.
- **Themes:** plugin UI is nearly unstyled and semantic; the user's theme styles it.
- **Hosting:** Docker, self-hosted on a Raspberry Pi.
- **Automations** (put off on 2026-12-27, the design below stands)**:** defined by the user in Cove, using actions that plugins provide. Plugins do not each build their own notify option. Cove should not rebuild what Home Assistant already does.
- **Time triggers:** automations can also run on a cron schedule. Cove runs the timer itself.
- **Automation shape:** one trigger (a change in a collection, or a set time), an optional condition, and one or more actions. No delays, loops or branching.
- **One user:** whoever logs in sees everything. Another person can run their own Cove in a second container.

## Use cases to design against

- Two Canvas accounts: all assignments on one calendar, submit from Cove.
- Dog shelter (VicNet portal, needs browser automation): see, sign up for and cancel shifts.
- Infinite Campus: grades, grade calculator, bell schedule.
- Docker: manage containers; a failed container can trigger a notification.
- Home Assistant and the *arr stack: better UI over them.

## Build order

The platform is designed and built as a general one. Canvas is the first plugin and comes last, after the platform can hold it. Cove is not designed around Canvas.

## Later

- **Login is skipped for now** (agreed). Until it exists, Cove only listens on `127.0.0.1`. It has to be built before Cove listens on any other address, because whoever can open Cove sees everything.
- Several users, each with an account. This affects pages, settings, services, themes, the sidebar and `deletedBy`.
- Debounce for automations, if real use turns out to be noisy. It would be an optional setting, so existing automations would not change.

## Proposed

- Login, when it is built: one password, set the first time Cove is opened, together with a setup code that Cove prints in its log, so that whoever opens it first cannot take it over. A cookie keeps a device logged in until it logs out. Settings has "Log out all devices". Wrong passwords are slowed down.

## Open

- A "before a date field" trigger, such as one hour before a shift.
- Missed runs after downtime (proposed: skip automations, refresh data once on startup).
