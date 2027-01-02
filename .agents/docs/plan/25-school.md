# School plugin

A plugin with the page and widget for classes, assignments, modules and grades, whatever service they come from. Designed on 2027-01-01. Built the same day (`28-school-build.md`, steps 4 and 6). Submitting is not.

**Why:** the owner uses Canvas for only two of four classes, and does not want a page for each service. The goal is to see which assignments there are and when they are due, and to open modules easily, without clutter.

| Class | Assignments | Handed in | Modules | Grades |
|---|---|---|---|---|
| Film as Literature | some on Canvas | Canvas | Canvas | Canvas |
| Digital Electronics | Canvas, with important dates in the course calendar | Canvas | Canvas | Canvas |
| Macroeconomics, Statistics | a Google Sheet for one, a Google Doc for the other | on paper, or on College Board | none | Infinite Campus |

Google and Infinite Campus come later. The page should not need to change for them.

The UI is in `../design`: `screens` and `html` have `school*`, and `prototypes/school.html` can be clicked. Where a picture and this text differ, this text wins.

## Agreed

### Sources and subjects

```
Canvas ----------+
Google Sheet ----+--> Assignments --+--> School
Google Doc ------+                  +--> Calendar

Canvas ----------+--> Events ----------> Calendar, School
Google Calendar -+

Infinite Campus ----> Classes ---------> School
```

- The names in the middle are kinds of data, not one shared collection: each source fills its own (see "Where a class gets its data").
- These are roles, not two types of plugin. To Cove they are all plugins, and one can do both, as Weather does.
- **Plugins share data only through collections.** Canvas does not know School exists, or the other way round. The user connects them by choosing the same collection on both sides.
- **Where a widget goes:** one that only makes sense with one service stays in that service's plugin, such as the forecast. One that makes sense whatever the source goes in a plugin named after the subject, such as School or Calendar.
- Make a subject plugin only when a second source is real.
- The Canvas plugin therefore loses its page. What its page did is now School's.

| Where shared widgets could go | Why or why not |
|---|---|
| In the Canvas plugin | who only uses Google Docs would have to install Canvas |
| In Cove itself | Cove would have to know what an assignment is, and there is no core plugin (`06-ui.md`, "Built-in parts") |
| A widget builder | a big project that still could not make a module viewer |
| An API between plugins | each plugin would depend on the code of another |
| **A plugin for the subject** (chosen) | works with any source, and can be left out |

### Where a class gets its data

Agreed on 2027-01-01, after the owner asked how to mix sources, such as homework in a Google Sheet with grades in Infinite Campus.

Two things are chosen, in two places:

| Question | Answered by | How often |
|---|---|---|
| Which fields? | the field mapping of a source, in the School service's settings | once per source |
| Which records? | the course picked for a class, in Edit classes | once per class |

- **A School service holds the sources and the Classes collection,** and School's page and widget choose that service. Otherwise both would be mapped twice, since settings are not inherited. It copies nothing. There can be several, such as one for courses outside school.
- **A source** is a name, a collection of courses and, if it has them, collections of assignments, modules, module items and events. Only the courses are required. Every source has courses: a Google Sheet for one class is one course.
- **A class** is the user's own record. For each of Assignments, Grades, Modules and Calendar it points at one course of one source, or at nothing.
- A source is only offered where it has something: one without assignments is not listed under Assignments, and one without a grade field is not listed under Grades.
- **New courses are not offered.** The user adds the classes they want, and nothing has to be ignored. Offering them was built and taken out again on 2027-01-01 (`28-school-build.md`, step 4).
- **No query builder.** The query is always the same, "records whose `course` is the picked one", so picking the course is enough. A source that mixes several classes, such as a sheet with a Class column, is split into courses by its own plugin.

| Class | Assignments from | Grades from |
|---|---|---|
| Digital Electronics | Canvas, Digital Electronics | Canvas, Digital Electronics |
| AP Statistics | the Stats sheet | Infinite Campus, AP Statistics |

- Infinite Campus's own copy of Digital Electronics is never picked, so it is never shown twice.
- **Grades** shows the grade of the picked course, and the scores from that source's assignments. Without its assignments there is only the overall grade.
- **Assignments are not matched between sources.** When assignments and grades come from different sources, scores are only in Grades, and such homework is marked done by hand. Infinite Campus may also grade differently, such as one combined grade for a week, so often nothing matches one to one.

### The page

The owner approved the whole on 2027-01-01. What the owner asked for by name:

- **Tabs** Assignments, Modules, Calendar and Grades. Grades are easy to reach, but not in sight the rest of the time.
- **The classes are a strip of icons** that opens to show names, like the sidebar. Its expand button is at the top, and its icons line up with those of the sidebar.
- **Done assignments** move to a folded Done list.
- **Calendar** is a plain list of what the teacher posts on the class's calendar, in case the user's own calendar is not right. School never draws a real calendar: that is the Calendar plugin's, and plugins cannot share code.
- **The right side** has a header, the text, and a row at the bottom, with a line between each.
- **Previous** is at the bottom left and **Next** at the bottom right.
- **Done** is at the top right, where **Submit** can take its place later.
- **Edit classes** takes little space: it happens in the strip, not on a screen of its own.

### Text

- **Save the text in the record** instead of fetching it when something is opened. School cannot call a method of the Canvas plugin, so otherwise it has no text at all. It also works when Canvas is down, and search could look inside it. Canvas already sends the text of assignments with the list. The owner chose fetching on 2026-12-31, since the browser would load all text at once. Measured on 2027-01-01, that is little: 49 KB for two classes (below).

## The UI in detail

Chosen by Claude where the list above does not say it. The owner saw it all and said the whole is good, but did not confirm these one by one.

### Columns

| Column | Width | Notes |
|---|---|---|
| Class strip | 56px, 13.5rem when open | buttons 40px high with 4px between and 8px around, as in the sidebar |
| List | 24rem | header 6.75rem high |
| Right side | the rest | text at most 46rem wide. Its header has the same height, so the lines meet |

- Opening something never moves a column.
- Below 64rem the strip stays closed and the list is 20rem. Below 44rem it is the phone version. These are container queries.

### Class strip

- In order: the expand button, All classes, then each class.
- **Edit classes** is at the bottom while the strip is open. Each class then has a checkbox to enable it, and clicking it opens its form on the right. The button becomes "Done editing". What was open on the right stays until a class is clicked.
- **A class is enabled or disabled,** and not shown or hidden (the owner's, 2027-01-01). A disabled class does not matter to the user, so it is nowhere: not under All classes, and not in Calendar. Its form has the same checkbox, and says what it does.
- School's service marks a course as `disabled` when every class that uses it is. Canvas then stops syncing it and takes its records out, and brings them back when it is enabled (`24-canvas.md`). A course without a class stays as it is, and a source without that field is only left out of School. How this works was chosen by Claude.

### List

- **Header:** the class's name and a search button, then the tabs. Modules and Calendar are only there when the class has something in them, and never under All classes. Going to a class without that tab shows Assignments instead. Tabs are as wide as their text, since four of equal width do not fit.
- **Assignments** are in groups: Missing, Past due, Today, Tomorrow, This week, Next week, Later, No due date. Empty groups are left out. Weeks start on Sunday.
- **Missing** has only what the source itself calls missing, and is red. What is past its date and not done is in **Past due**, which is not red. Agreed on 2027-01-01, after the owner's account had 4 under Missing, of which Canvas called one missing. Two of the others were parts of a final exam without a score yet. A source that cannot say "missing", such as a sheet, only has Past due.
- **A row** is one line: checkbox, name, date, and under All classes the icon of its class. In Today and Tomorrow the date is replaced by the time. 11:59 PM is not shown, since nearly everything is due then.
- **The checkbox** marks it as done by hand, for work handed in on paper. It is on and cannot be changed when the source says it was handed in or graded. Checking a row does not change what is open on the right.
- **Calendar** is the same list as Assignments with other records: the same groups and rows, without checkboxes. What has passed is in a folded list, Past. An event of several days has passed once its last day is over, and an end at midnight is the end of the day before. Clicking one shows it on the right.
- **Modules:** only the one with the item that was last open starts open. A closed one says how many items are new. A locked one shows a lock and the date it opens. Inside: an icon for the type, the title, and a due date, "Missing", "New" or a check.
- **Grades:** under All classes, each class with its grade, then the latest scores. In a class, its grade in large and its scores.
- **Search** replaces the class's name and the tabs, and looks through the titles of assignments and module items, in this class or in all. Escape closes it.

### Form for a class

On the right side, agreed on 2027-01-01. The pictures do not have it.

- Name, a choice of 12 icons, and for each of Assignments, Grades, Modules and Calendar a course or "None". The courses are grouped by source.
- For a class that exists, each change is saved at once. A new one starts with "Start from", which picks a course and fills in everything from it, so only a class with mixed sources needs more.
- A course that is gone shows "No longer exists", and the class keeps pointing at it, in case it comes back.
- "Remove class" asks first. Assignments and grades stay.
- Without any class, the page opens on editing and says "Add the classes you want to see."

### Right side

- **Never empty.** Until the user picks something it shows the first assignment in the list, or in Modules the item that was last open. The browser remembers that for each class, so it needs no field.
- **Header:** class or module, title, then due date, points, score and "Missing". At the right Open in Canvas, or the name of the site for a link, and Done. A file has Download later (see Open).
- **Text:** a frame in it, such as a Google Doc, becomes a link to what it shows.
- **Previous and Next** follow the list on the left. In Modules they go on into the next module. They show the title, are always there, and are grey at either end. The left and right arrow keys do the same, except while typing.
- **Submit** is only for Canvas assignments, and the others keep Done. The form for choosing a file or typing an answer is not designed.

### Phone

- The strip is a row of icons below the top bar. The list is below it.
- Opening something fills the screen, with Back at the top, the buttons below the title, and Previous and Next after the text. Nothing stays at the bottom of the screen.

### Widget: Assignments

- Rows as in the list, without groups, in this order: missing first, then by date. The title bar says "1 missing" in red.
- Each row is `var(--row)` high. A checkbox works in the widget too.
- Clicking a row cannot open School's page, since a widget does not know that page's address. Leave it out for now.

## Collections

Proposed. School asks for these, and the user can match the fields of any collection to them.

| Collection | Fields |
|---|---|
| Classes, filled only by the user | `name`, `icon`, `disabled`, `assignmentsFrom`, `gradesFrom`, `modulesFrom`, `calendarFrom` |
| Courses, one collection per source | `name`, `score`, `grade`, and from School `disabled` |
| Assignments | `course`, `name`, `due`, `points`, `url`, `text`, `submittedAt`, `score`, `grade`, `late`, `missing`, `excused`, and from the user `done` |
| Modules (optional) | `course`, `name`, `position`, `unlockAt` |
| Module items (optional) | `module`, `assignment`, `title`, `type`, `position`, `indent`, `url`, `text`, `addedAt` |
| Events (optional) | `course`, `title`, `start`, `end`, `day`, `text`, `url` |

- The collections below Classes are once per source. `course` in them is the id of a record in that source's courses.
- The four `...From` fields hold the id of the courses collection and of the record, such as `c_85ea8981:7`, since a record's id is only unique within its collection.
- `done` is a field in the source's own assignments, so ticking it changes the original record.
- Most are what the Canvas plugin has (`24-canvas.md`). New are `icon`, `done`, `text`, `addedAt` and Events.
- An assignment counts as done with `done`, `submittedAt`, a score or `excused`.
- The service that fills a source never writes `disabled` or `done`, so a sync leaves them alone.
- An event that takes the whole day has `day`, and no `start`. Agreed on 2027-01-01.
- `addedAt` is for "New", which an item is for 3 days. The first sync of a course marks nothing as new. Agreed on 2027-01-01. A record keeps no date itself. Canvas gives none for a module item, so the service would write the time it first saw it.

## Proposed

- Canvas saves every active course, except what is in those that are disabled. Built.
- The Infinite Campus plugin fills one `grade` with the current semester's, beside a field for each semester, so the mapping does not change in January.

- Clean the HTML with DOMPurify in School, since any plugin could have written it. Built.
- Canvas saves the events of class calendars to a collection of their own, not the one Google Calendar uses. The filter in Calendar can then turn them off by themselves.

### Measured

With the owner's account on 2027-01-01, for AP Environmental Science and Digital Electronics:

| | AP Environmental Science | Digital Electronics |
|---|---|---|
| Assignments | 7, 1.8 KB of text | 47, 35.9 KB |
| Pages | 0 | 6, 9.3 KB |
| Discussions, not graded | 0 | 3, 0.6 KB |
| Calendar events | 0 | 136, none with text |
| Modules | 7, with 39 items | 6, with 51 items |

- The 136 events are everything the teacher does, and 48 of them are workdays. So they were taken out of the list of assignments, where they were first. Showing only titles with words such as "quiz" or "checkpoint" worked for this class, but was dropped: the lists of words need upkeep, and a test with another name would be hidden.
- All text together is 49 KB, or 12 KB compressed. Reading everything took 17 requests and 8.0 s, one at a time.
- **Both classes have the list of pages turned off,** so the text of each page needs a request of its own.
- The token can read the course calendar.
- Film as Literature was not among the account's active classes. The Canvas plugin makes the same call, so it would not find it either.

## Open

1. **Several School services on one page.** The owner suggested a switcher. Proposed by Claude: the page takes one service, and who wants two schools adds the page twice, so the sidebar is the switcher. Courses that should be in the same list of due dates go in one service, as another source.
2. **A class with assignments in two places,** such as Film as Literature, with only some on Canvas. A class takes them from one source for now.
3. **Files:** whether a saved download link keeps working, and where its size is kept. Agreed on 2027-01-01: until that is known, a file shows "Open in Canvas" and not Download.
4. **The limit of 200 records** (`24-canvas.md`): solved on 2027-01-01. Two classes have 54 assignments and 90 module items, but one class alone has 136 events, so Events reaches it first.
5. **Cove's icon search** is part of Cove's own UI. Whether plugins get it through the SDK. Until then the form has 12 icons to choose from.
6. **Setting up:** whoever only uses Canvas now installs two plugins and chooses up to five collections in each.
7. What the page shows before there are any classes, and the form for a class. Solved on 2027-01-01: "Form for a class".
8. **Adding a record from a page.** "Add class" needs it. Solved on 2027-01-01: `add` in `10-sdk.md`, "Widgets".
