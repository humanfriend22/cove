# Canvas plugin

An official plugin in `plugins/canvas`. Designed on 2026-12-31, and built the same day by Claude after the owner approved the design. Tried with a fake Canvas, and since 2027-01-01 its service also with the owner's account.

**Why:** the owner wants to see assignments with due dates and events from teachers in Cove, and to browse courses, modules and assignments much faster than on Canvas's own site, where every click loads a new page. That is now the School plugin's (`25-school.md`).

**Changed on 2027-01-01:** the plugin only fills collections. Its page is gone, since School replaces it, and it gets no widgets (`25-school.md`). Agreed, and built the same day: it also saves the events of the course calendar, and the text of pages, assignments and discussions, which replaces fetching it on opening. Both classes that were measured have the list of pages turned off, so each page needs a request of its own.

## Agreed

- **First part:** courses, modules and assignments, including grades. Only reading.
- **Everything is saved,** the text too, so browsing is instant.
- **A course can be disabled,** which the owner proposed on 2027-01-01 in place of hiding it: see "Disabled courses".
- Signing in is with an access token the user makes in Canvas. The owner's school allows it.
- HTML from Canvas is saved as it is. What shows it has to clean it (`25-school.md`).

## Calls

Checked with the owner's token on 2026-12-31, on one course.

| # | Call | How often |
|---|---|---|
| 1 | `GET /api/v1/courses?enrollment_state=active&include[]=total_scores` | once per sync |
| 2 | `GET /api/v1/courses/:id/assignments?include[]=submission` | per course that is not disabled |
| 3 | `GET /api/v1/courses/:id/modules?include[]=items` | per course that is not disabled |
| 4 | `GET /api/v1/calendar_events?type=event&all_events=true&context_codes[]=course_:id` | per course that is not disabled, when a collection for events is chosen |
| 5 | `apiUrl` of an item | per page and discussion that is not an assignment |

- All with `per_page=100`, the most Canvas gives. It may still have more, so follow the `Link` header with `rel="next"` until there is none.
- Canvas leaves `items` out of a module with more than 100. Those come from `GET /api/v1/courses/:id/modules/:id/items`, which also has pages.
- One request at a time. Canvas's documentation says a client that does this is unlikely to be throttled.
- Measured: calls 2 and 3 took 1.4 s together and cost 0.76 of a quota of 700. Five courses are 11 requests.
- Measured on 2027-01-01, with calls 4 and 5: about 21 s and 54 requests for five courses, of which 36 are call 5.

Documentation: https://developerdocs.instructure.com/services/canvas/basics. Where it is vague, Canvas's source code is public: https://github.com/instructure/canvas-lms.

## Design

Approved by the owner as a whole on 2026-12-31, except what is under "Claude's choices while building".

### Service `account`

Settings: `address` (`dublinusd.instructure.com`, with or without `https://`), `token` (a secret), and the five collections below. The one for events is optional, so that an account from before there were events keeps working. It syncs every 15 minutes.

### Collections

`course`, `module` and `assignment` in these tables hold Cove's `id` of that record, which `save` returns. Widgets cannot see `externalId`, so they could not match records by Canvas's ids.

| Collection | Fields |
|---|---|
| courses | `name`, `score`, `grade`, `disabled` |
| assignments | `course`, `name`, `due`, `points`, `url`, `isQuiz`, `submittedAt`, `score`, `grade`, `late`, `missing`, `excused`, `text`, `done` |
| modules | `course`, `name`, `position`, `unlockAt` |
| module items | `module`, `assignment`, `title`, `type`, `position`, `indent`, `url`, `apiUrl`, `completed`, `text`, `addedAt` |
| events | `course`, `title`, `start`, `end`, `day`, `text`, `url` |

- `externalId` is Canvas's id as text. Two accounts should each have their own collections.
- A course's `score` and `grade` are `computed_current_score` and `computed_current_grade` from the user's own enrollment. They are empty when the teacher hides totals or has graded nothing: 3 of the owner's 5 courses. So the UI leads with what is due, missing or late.
- `completed` is `completion_requirement.completed`, and empty for an item without a requirement.
- A module's `state` is left out: all 7 modules in the test said `completed`, while the items shown had no requirement.
- An item's `assignment` is found by `content_id`: for type `Assignment` it is the assignment's id, for `Quiz` the assignment's `quiz_id`, and for `Discussion` its `discussion_topic.id`. Otherwise it is empty.
- An item's `url` is `html_url`, but `external_url` for an `ExternalUrl`, whose `html_url` is an address of the API. A `SubHeader` has none.
- An item's `apiUrl` is Canvas's `url`, the address of what the item opens in the API. It is only filled for a page or discussion, whose text is read from it.
- `done` is set by the user, in School. The service never writes it.
- `text` is HTML as Canvas sends it, or Canvas's explanation when something is locked. An item that is an assignment has none, since the assignment has it.
- `addedAt` is when a sync first saw the item. It is empty for those of a course's first sync.
- An event that takes the whole day has a `day`, and no `start` or `end`. Any other has no `day`.
- Dates go to `save` as Canvas sends them. Core turns them into UTC text, and the UI shows them in local time: `2026-09-01T06:59:59Z` is 31 August, 11:59 PM in California.

### A sync

1. Get and save the courses. What `save` returns has `disabled`, and the service never writes that field.
2. For each course that is not disabled: save its events. Then save its assignments, modules and items in this order, since each needs ids from the one before. Then read and save the texts of its items, one at a time. An item that cannot be read keeps its old text.
3. Delete what Canvas no longer has, but only from a list that was read to its last page. `query` gives at most 200 records at a time, so finding these takes several calls. From a disabled course, everything that came from Canvas is deleted.

- A course that is no longer active is deleted. Its assignments and modules stay, and are not shown without their course.
- The first sync gets all active courses, so nothing is empty before the user has chosen.

### Disabled courses

A course that does not matter to the user should be nowhere in Cove. So its records are deleted, and not only left out by School: Calendar and any other plugin then need to know nothing of it. Built on 2027-01-01. How it works was chosen by Claude.

- `disabled` is a field of the course. School sets it when a class is disabled (`25-school.md`), and the user can tick it in Collections.
- The course's own record stays, with its grade, so that it can be enabled again.
- Cove keeps what a service deletes. When the course is enabled, the service saves the same records again, and they come back with what the user changed, such as Done.
- What the user added to a course by hand is never deleted.
- `data.courses.on('change')` does it at once. A course that is disabled while it is being synced is cleared after that.
- With 2 of the owner's 5 courses disabled, a sync takes 16 requests. Before, it was 54 for all five.

### Types of module item

- Quizzes made with New Quizzes are of type `Assignment` in Canvas, with `quiz_lti: true`. They are saved with type `Quiz`. Their `content_id` is an assignment's, unlike that of other quizzes.
- The user can edit any cell, so the service refuses an `apiUrl` that is not on the account's own address. Otherwise the token could be sent elsewhere.
- What is locked has no text. Canvas's `lock_explanation` is saved instead.
- A File has only its name and its link. Reading its size and download link went away with the page (`25-school.md`, open point 3).

### Errors

| Canvas answers | The service |
|---|---|
| 401 on call 1, such as `Expired access token.` | `SettingError` on `token`, with how to make a new one |
| 403 with `Rate Limit Exceeded` in its text, or 429 | an ordinary error, so Cove tries again at the next interval |
| anything else on call 1, or no answer | an ordinary error |
| an error on call 2, 3 or 4 of one course | `warn` with the course's name, and go on with the others. Events do not keep the rest of the course from being saved, or the other way around |
| an error on call 5 | nothing, and go on |

### Claude's choices while building

Not confirmed by the owner:

- `isQuiz` on an assignment. Only the page used it, and School does not ask for it.
- Only `https` addresses are accepted, so the token is never sent unencrypted.

### Needed a change in Cove

**Built on 2027-01-01** (`28-school-build.md`, step 2): widgets and pages now get every record. Before that:

Widgets and pages only get the newest 200 records of a collection, while `10-sdk.md` says they get all. With more than 200 module items or assignments in total, the older ones are missing from the page. Tried in a copy, and it works: `void found.loadMore();` in `checkSettings` in `src/ui/src/data/widgets.svelte.ts`, after `isLoading ||= found.isLoading;`.

## Later

- Events from teachers, which the owner asked for first along with assignments.
- Replies in a discussion, and embedded videos.
- Widgets and the layout of the page are now in `25-school.md` and `26-calendar.md`.
- Submitting from Cove (`01-features.md`). Methods cannot carry files yet.

## Not tested

- The plugin with a real Canvas. The calls were tried by hand on one course, which had only items of type Assignment and ExternalUrl.
- A disabled course with a real Canvas. It was tried with a fake one that had the owner's own data.
