# New feature opportunities

A second feature pass, at 1.0.118, after the bug-fix run. It covers every part of the extension, the Schoology pages it touches (and the ones it
doesn't), and the PowerSchool data it already downloads. Each idea names its
data source; almost all of it is already being read. **Effort:** S = an hour
or two, M = an afternoon, L = a day or more.

## Shipped since the first pass (1.0.44)

Next class on course pages (R3) · district days off (R5) · Day numbers on the
calendar (D1) · quarter grades (G1) and the What-if simulator (G3) via
PowerSchool · mark as done locally (P1) · due countdown on assignment pages
(P4, partly) · missing work in Grades · summary card, meters and trends on
the Grade Report · instant pages · few-days calendar with Google / iCloud.

## Status (1.0.119)

**Built:** everything below except the two "Needs a decision" items about
drafts and the "Not recommended" list. Desktop reminders shipped as an opt-in
in the toolbar menu, using optional permissions. A4 ("What do I need?") and G4
(category breakdown) were already in Grade Insights.

## What this pass found

- **PowerSchool gives more than grades.** The home page the sync already reads
  has absences and tardies per course and each teacher's name and email,
  and the extension discards all of it.
- **Grades has no memory.** Each sync overwrites the last, so trends compare
  only against the previous term, never last week.
- **Tests are only flagged inside Today widgets.** What's due, the due chip,
  search and the calendar treat a test like any other assignment.
- **Course pages don't know what's due in them.** The To-Do data is loaded
  everywhere except where it's most useful.
- **Nothing works with Schoology closed.** There's no toolbar badge, and the
  popup has only settings.
- **The calendar can't be filtered** and has no list view, so busy weeks are hard
  to read.

## Recommended first

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| A1 | **Tests stand out everywhere** | A Test badge in What's due, the due chip, search and calendar events, and a "Test tomorrow" pop-out the evening before. | To-Do titles / types (the `isTest` rule from Today) | S |
| A2 | **Due in this class** | A card on each course page: that course's overdue, due-soon and upcoming work, with Missing from PowerSchool. | To-Do cache + PowerSchool flags | S |
| A3 | **Grade history** | Store a dated grade at each sync. Show a sparkline per course on Grades and "↓ 3% this week" trends instead of only term-to-term. | PowerSchool sync, kept as a dated series | M |
| A4 | **What do I need?** | In a course's expanded grades: pick a target (A / 90%) and see the score needed on the next assignment, using the What-if engine. | What-if math + category weights | M |
| A5 | **Toolbar badge + Today popup** | A number on the toolbar icon for work due today (red if missing). The popup shows now / next class and tonight's work, with no Schoology tab open. | Saved schedule + To-Do cache, via the service worker | M |
| A6 | **Week planner** | Mon–Fri on one screen: each day's rotation Day, classes, what's due, tests and events. It opens from the Day badge pop-over. | Schedule + To-Do + events | L |

## Grades

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| G1 | **Attendance** | Absences and tardies per course in the Grades rows, plus a total on the summary card. | PowerSchool home page (already fetched) | S |
| G2 | **Teacher contact** | Teacher name and an email button on Grades rows and course pages. | PowerSchool home page (already fetched) | S |
| G3 | **New since you looked** | A dot on courses with newly graded work and a "Recently graded" strip at the top of Grades. Scores stay hidden while Hide grades is on. | PowerSchool assignment lists, compared with the last visit | M |
| G4 | **Category breakdown** | A small bar per category (Tests 40% · 86%) in each expanded course, showing where points are lost. | PowerSchool categories + weights | S |
| G5 | **Grade goals** | Set a target letter per course. The meter shows a goal tick, and the summary counts "3 of 7 on target". | Local setting | S |
| G6 | **Teacher comments feed** | Every comment on your work, newest first, linked to the assignment. | Grade Report comment column | M |
| G7 | **Printable report** | A clean one-page print or PDF of the summary and course grades. | Current page | S |

## Due work and planning

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| P1 | **Workload heat on the calendar** | Month cells tinted by how much is due that day, with tests weighted heavier. | To-Do + events | S |
| P2 | **Snooze** | "Remind me tomorrow" on a due item: it hides from counts until then, stored locally. | Local list (like mark as done) | S |
| P3 | **Time estimates** | Optional minutes per assignment. What's due shows "≈ 1 h 20 m tonight". | Local per-assignment note | M |
| P4 | **Overdue pop-out** | Once a day, with the Important / Off setting respected. | To-Do list | S |
| P5 | **Submission status on assignment pages** | A Missing, Late or Collected tag with the score (hidden while Hide grades is on), next to the due card. | PowerSchool assignment flags | M |
| P6 | **Add one item to my calendar** | Save a single assignment or test as an `.ics` file from its page or the due list. | Assignment title + due date | S |

## School day

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| D1 | **Tomorrow preview** | After the last bell, a pop-out: "Tomorrow: Day 4 · Chemistry first · 2 due · 1 test". | Schedule + To-Do | S |
| D2 | **Class timer in the tab** | During class, the tab title shows "12m · Chemistry", visible from any other tab. It can be turned off. | Schedule | S |
| D3 | **Break countdown** | "Winter break in 6 school days" on the Home day strip and in the Day pop-over. | District calendar | S |
| D4 | **Share a school schedule** | Export and import just the bells, rotation and days off as a file, so another school can be set up without code. | Schedule + backup format | M |

## Calendar

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| C1 | **Filter by course** | Subject-icon chips above the grid toggle each course's events on and off. | Event `data-sgyr-subject` | S |
| C2 | **Agenda view** | A fourth view: the next 14 days as a list grouped by day, with Day numbers. | FullCalendar events + schedule | M |
| C3 | **Event hover card** | Course, due time, status (done locally / missing) and an Open button, with no click-through needed. | Event + To-Do + PowerSchool flags | S |

## Courses, materials and messages

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| M1 | **Pin a material** | An "Add to menu" button on material and folder pages creates a custom link with a fitting icon. | Current page + custom links | S |
| M2 | **New since last visit** | A "New" dot on materials and folders added since you last opened the course. | Materials index (already read daily) | M |
| M3 | **Course notes** | Quick Notes tagged to a course appear in a card on that course's page. | Quick Notes | M |
| M4 | **Notification filters** | Chips in the Notifications view: All · Grades · Materials · Discussions · Events. | Notifications feed type | S |
| M5 | **Message search** | A filter box in the Messages view and on /messages, matching sender, subject and preview. | Loaded list (client-side) | S |

## Everywhere

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| E1 | **More command-palette actions** | "Open next class", "Grades for …", "What's due tomorrow", "Toggle Hide grades", "Open course notes". | Existing data | S |
| E2 | **j / k through lists** | Keyboard moves through the feed, What's due and Messages; Enter opens and x marks done. | DOM | S |
| E3 | **Focus mode** | One key hides the side columns, feed and pop-outs, leaving only the material or assignment. | Layout | S |
| E4 | **Weekly recap** | A Friday-afternoon card: work done, grade changes, what's coming next week. | To-Do + grade history (A3) | M |

## Needs a decision

- **Desktop reminders** (an 8 PM "due tonight" alert with Schoology closed)
  need the optional `alarms` and `notifications` permissions. They would only be
  requested when turned on.
- **Restoring drafts** (saving a message or post you're typing): saving is
  harmless, but putting the text back means writing into Schoology's forms,
  which breaks the "never modifies forms" promise.

## Not recommended

- **Writing to Schoology** (submitting, replying, marking read via private
  endpoints): the extension being read-only is a big part of why it's safe.
- **A weighted GPA calculator**: Honors / AP weighting differs by district,
  and a wrong GPA is worse than the plain estimate already shown.

## Suggested order

1. **A1, A2, G1, G2, D1**: small, visible, and the data is already loaded.
2. **A3** with **G3**: one storage change powers history, trends and "new
   since you looked".
3. **A4, G4, C1, P1**: make Grades and Calendar more useful.
4. **A5**, then **A6**: the bigger outside-the-tab and planning features.
