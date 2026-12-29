# Collections

Cove's core data model is `collections`, inspired by Notion's databases. The core function that Notion and Cove aim to implement is consolidating various sources of similar data into one structure that can then be used in a customizable view.

Say we wanted a calendar that displayed all of our events from various emails, .ics sources, and Google Calendar. First, each of these sources would arrive in their various raw formats which need to be mapped to one core object. For example, our `events` collection could have these fields: `name, start, end, location, recurring, notes`. Of course, there may be more that are relevant to the user such as `member` for a corporate manager or `priority` for someone that wanted to sort their events. The plugin responsible for fetching these events from Google Calendar, for example, would need to map its data to these fields in the `events` collection. However, the plugin cannot guarentee the shape of the `events` collection or that its data will even be stored in that collection itself. Therefore, we need the user to connect a collection to the plugin that defines what fields it wants in a `shape`. For example, perhaps the plugin didn't support the `location` field, it's shape simply wouldn't have it. Then, when the user tries adding that plugin, they will be prompted to map each requested field of the plugin to an exisiting collection in their own instance of Cove. While it results in more initial setup, it ensures the user is in control of how their data is represented and sorted, allowing them more freedom to use plugins how they want. It also allows plugin authors to develop against a specific shape and not worrying about uncertainties in the target collection. If at any point the user changes a collection's fields such that a plugin breaks, the user will be notified and will be asked to confirm before they save their changes. Then the next time the plugin tries to access that collection, they will receive an error along the lines of `collection_unmapped` indicating that there is no error on their part but that the user has not properly mapped the plugin to their desired collection. Thus, instead of a wrong configuration polluting the user's data, it simply blocks the flow of data in from plugins and data sources, an expected behavior. Each plugin is meant to represent one source of data such as Canvas, Home Assistant, or even generic protocols like MQTT, though such protocols may be implemented within Cove directly. Therefore, plugins need to be designed such that multiple instances of their sources can be used, for example, multiple classes from Canvas each going to a different collection, or even multiple Canvas accounts consolidating into a single `assignments` collection.

Internally, each collection is a table stored via `sqlite` with fields being columns and records being rows.

A plugin can access a collection in 3 ways:

1. `INTERNAL_RW`: any plugin can create an internal collection for data persistence for any reason. These are never able to be used as a part of Cove but can be viewed by the user when viewing all internal collections, including Cove's.
2. `EXTERNAL_R`: a plugin may use some data as a input to write to another collection such as an `events` collection that determines what goes into the `todo` collection for the day.
3. `EXTERNAL_RW`: this is how a plugin creates data for the user by writing to a collection the user has mapped.

While the user owns all external collections, they can choose to create a collection with the exact schema the plugin requires when initializing the data source.

# UI

Cove's UI aims to be customizable like Notion, with themes affecting every pixel on the page with the consistency of Home Assistant, by organizing the UI into 3 layers that are then configurable with a drag-and-drop feel.

## Pages

The first data layer Cove renders is a Page, which is essentially a blank canvas except for a sidebar (also configurable) for navigating to other pages and managing Cove's settings. Cove has native pages like `Settings` & `Collections`. Pages have essentially two modes:

1. `custom`: the page's owner defines the UI manually through its corresponding Svelte files and the user has no control over what is rendered except for any configuration options the page itself exposes.
2. `user`: the user can create their own pages and use `widgets` which can be rearranged, resized and configured however they desire. Of course, custom pages can also offer similar functionality while restricting some parts of the page, such as reserving a certain part for a title.

## Widgets

Widgets are defined by plugins and are intended to be small cards on a page that can be dragged around in a grid-like layout. This is a bit different from Notion's markdown like drag and drop which allows anything to be placed anywhere. Cove's customizability goes only as far as its widgets and pages do.

For example, a kanban board may take 3 collections as inputs and allow the drag and drop of items from collection to collection like a Trello board. However, widget to widget dragging is not intended.

## Components

These are the smallest unit of UI in Cove and are not visible to the user. They are internal pieces that Cove exposes for plugins to use. If every plugin used the same `button` component from Cove, then changing the theme in Cove would affect every button in the UI. This also means that plugin authors focus on the buisness logic of their integration rather than the intricate details of the UI because their markup may be styled however the user desires using Themes.

## Themes

Themes are applied to every page, widget, and component. Plugins should be written to support all kinds of themes such as simply using the `Button` component from Cove and not worrying about its font-size or width as those are up to the user. This means that the user controls the exact look and overall layout of Cove while plugins control the layout within the widgets themselves (and pages if they are plugin-provided).
