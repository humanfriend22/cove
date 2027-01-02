# Core concepts

Only what the owner has agreed to. Open items are listed at the end.

## A plugin provides

- **Services:** configured by the user, run by the plugin. A service is a set of settings and the work done with them.
- **Actions:** things the plugin can do that the user picks, in an automation or on Cove's Button widget. Put off, with automations (`10-sdk.md`, Later).
- **Widgets:** cards on a page. A widget turns data into something to look at and use.
- **Pages:** full screens.

## Services

- A plugin is installed once. The user creates as many services as needed, including several of one type (two Google accounts, many MQTT topics).
- There is no separate "connection" concept. A shared login or socket is itself a service (Google Account, MQTT Broker).
- A service can have a setting that refers to another service of a given type **in the same plugin** (Calendar refers to Account).
- In the settings form the user picks an existing service, or creates one and comes back. A service can be saved with settings missing, and then needs setup.
- Services can depend on each other to any depth, but never in a circle. Core checks that a saved id is a service of the right type.
- Before starting a service, Cove starts the ones it needs. Stopping goes the other way.
- If a service stops, everything that depends on it stops too and shows "Waiting for" the service that has the problem, not the one in between. When that is fixed or its settings change, it starts again, then the ones that depend on it.
- Deleting a service lists everything that depends on it and asks first.
- Actions belong to the plugin, not to a service type. An action declares its inputs, which can include a service setting. To use one, the user picks the plugin's action and fills in its form.
- Widgets and pages are not tied to a service. They declare the settings they need, such as a collection (mapped or newly created) and, only if required, a service.
- **Agreed on 2027-01-01:** plugins share data only through collections, never by calling each other. A widget or page for data from several services goes in a plugin for that subject, such as School or Calendar (`25-school.md`, "Sources and subjects").
- Service settings work the same for services, actions, widgets and pages. A setting names a service type and can hold one service or a list.
- What a service setting gives is always the running service. A widget gets its collections and the methods meant for the browser; another service also gets what is internal to the plugin (agreed on 2026-12-27, not built yet).
- An action is for something the user picks, so it has a label, inputs and a form. A service method is for the plugin's own code, such as a widget. When both need the same work, the method does it and the action calls the method.

## Example

```
Google plugin
  Account "Personal"  <- Calendar, Tasks
  Account "School"    <- Calendar
Both Calendar services write to one Events collection.
```

## Open

- What stops services from depending on each other in a circle. The class used to have to exist first, but a service setting now only has an id and a type.
- Whether a setting that refers to a service can be optional (proposed: no).
- Showing the user which service a record came from. The service id columns (`10-sdk.md`) hold this.
