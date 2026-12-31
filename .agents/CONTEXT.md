# Cove

A self-hosted personal dashboard whose features come from plugins.

## Language

**Service**:
Something the user configures and a plugin runs, such as one Canvas account. A setting that asks for a service gives the running service itself, with its collections.
_Avoid_: Connection, integration, instance

**Service method**:
Something a service can do when a widget, a page or another service asks.
_Avoid_: Action, endpoint

**Internal**:
What a service shares with other services of its plugin, but never with the browser.
_Avoid_: Private (which nobody else can use)

**Widget**:
A piece of UI that turns data into something to look at and use, on a dashboard or inside a page.
_Avoid_: Card (the space it fills on a dashboard)

**Document** (removed on 2026-12-30):
Something the user writes: one continuous text with tables and widgets between its lines, kept as a file. It is not a page.

**Action** (put off):
Something a plugin can do that the user picks and fills in, in an automation or on a button.
_Avoid_: Method, command

**Automation** (put off):
A rule the user makes in Cove: when something happens, and an optional condition holds, run one or more actions.
_Avoid_: Trigger (only its "when" part), workflow

## Relationships

- A **Widget** calls **Service methods**, never **Actions**
- An **Automation** runs one or more **Actions**
- An **Action** may take one or more **Services** and call their **Service methods**
