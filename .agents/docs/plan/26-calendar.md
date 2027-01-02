# Calendar plugin

A plugin that shows records with a date from any collection, on a page and in two widgets. Designed and built on 2027-01-01 (`28-school-build.md`, step 8, which also says what turned out different). It has no service: others fill the collections, such as Canvas and later Google Calendar (`25-school.md`, "Sources and subjects").

The UI is in `../design`: `screens` and `html` have `calendar*`, and `prototypes/calendar.html` can be clicked. Where a picture and this text differ, this text wins.

## Agreed

- Calendar is a plugin of its own, and Canvas is one of the things that feed it.
- "Next 7 days" is a widget of Calendar, not of Canvas or School.
- The filter can show only one account, as in Google Calendar (the owner's, 2027-01-01). Agreed on 2027-01-01: each account has its own collections, since two accounts in one could not be told apart. That differs from the example in `02-concepts.md`.
- Events of several days: how they look is a setting of the page and the Month widget, "One bar across the days", "On each day" or "Only on the first day". It starts at one bar (the owner's, 2027-01-01).
- The class below an assignment is left out for now (the owner's, 2027-01-01). The line below a name has the time and the collection.
- The owner approved the UI as a whole on 2027-01-01, and that it stays flexible: it must not be only for school.

## The UI in detail

Chosen by Claude. The owner saw it and did not confirm these one by one.

### Telling things apart

- A source with a field matched to Done shows checkboxes. Anything else gets a 2px bar in `--primary`. So there are no colours to choose, and themes keep working.
- Done is struck through and muted. Missing is in `--destructive`.

### Page

- **Left:** a bar 3.5rem high with the month or the week, Today, back and forward, Month or Week, and a filter button. The filter turns whole sources on and off.
- **Month:** as many items per day as fit, then "2 more". Times are left out, since they squeezed the names. They are on the right.
- **Week:** seven columns with everything in order. There are no hours, since most items are due dates and the grid would be nearly empty.
- **Right,** 23rem wide: the chosen day. Clicking an item opens it in the same column, with the day as the way back and Done at the top right. The calendar never moves.
- Weeks start on Sunday.
- **Phone:** a small month with up to three dots per day (bar colour for events, light for open tasks, grey for done), and the chosen day below it. There is no week, and neither is there on a tablet.

### Widgets

| Widget | Setting | Wide | Narrow |
|---|---|---|---|
| Days | number of days, 7 at first | a column per day | a list by day, without empty days |
| Month | events of several days | names in each day | dots |

- The cards are called "Next days" and "Month", since a widget cannot set its own title. The number of days or the month is at the right of the title bar.
- More than 7 days is always a list. Otherwise it changes at 46rem for Days and 40rem for Month, with container queries.

### Choosing what to show

- Both widgets have a list "Show" in their settings, with a collection in each row and "Add a collection" below. A row opens to match its fields, as elsewhere in Cove. Rows start closed, since Cove matches the fields by itself.
- The page has the same list in its settings.

| Field | |
|---|---|
| Title | needed |
| Date, or Day for what takes the whole day | one of them is needed |
| End, Done, Missing, Text, Link | optional |
| Finished, Score, Excused | optional. With any of them it is done, and cannot be unticked |

## What it needed in Cove

- **A setting that holds a list:** `list` (`03-settings.md`).
- **Matching fields by other names,** such as Due for Date: `matches` (`03-settings.md`).

## Open

1. **Adding events from Cove.** The design only shows them. Adding needs a button and a form, and what is added would not reach Google Calendar unless that plugin sends it back.
2. **The class below an assignment.** Left out for now, see "Agreed". The pictures show "Film as Literature" there, but the record only has the class's id, and Calendar knows nothing of classes. It needs a relation with a lookup (`03-settings.md`), or a text field to match.
3. **All-day events.** They should be a `date` and others a `datetime` (`03-settings.md`), but a field is matched to one kind. Agreed on 2027-01-01: a second optional field, "Day", and then no start. It is not a rare case: 128 of the 136 events in Digital Electronics are all day.
4. Settled: the text, which the right column shows, is the optional field Text.
5. The first day of the week as a standard setting (`03-settings.md`, "Later").
6. Settled: events of several days, see "Agreed".
7. **Calendar does not see what School uses.** Partly settled on 2027-01-01: what is in a course that is disabled in School is gone from Canvas's collections, so it is not here either (`24-canvas.md`). A Canvas course without a class still shows. Leaving Infinite Campus out of Calendar avoids duplicates, until a class has its assignments only there.
8. **The same event from two sources,** such as an email about a Canvas quiz. Built, and not confirmed by the owner: the same link on the same day is shown once, with "also in Gmail". A link alone is not enough, since a teacher may use one for all homework. Proposed, and not built: the same day and a similar title only asks "Same event?", and is never hidden on a guess. How dates get out of emails is not designed.
