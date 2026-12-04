# New feature opportunities

A review of every part of the extension (as of 1.0.44) against what
Schoology already gives us, to find where new features would help most.
Each idea names the data it would use — almost all of it is already being
read today. **Effort:** S = an hour or two, M = an afternoon, L = a day or
more. Ideas already in [IMPROVEMENTS.md](IMPROVEMENTS.md) are referenced, not
repeated.

## What the review found

- **The Grade Report is the richest source we barely use.** The extension
  already downloads it for the Grades view but keeps only each course's total.
  The same page has quarter grades with their weights (e.g. Q1 97.71%,
  Q2 90%, 25% each), category grades and weights, and every graded item —
  262 on this account — with score, due date, teacher comment (169 with text)
  and markers such as **Missing** (7) and **Collected**.
- **Page modules are mostly visual.** Assignment pages add a due card;
  Calendar adds colours; course pages add an icon and labels. None of them
  use the schedule, To-Do or grade data the rest of the extension has.
- **The Day rotation can drift.** It pauses only on days off you mark
  yourself; one forgotten holiday shifts every Day number after it.
- **Nothing works outside an open Schoology tab** — no badge, no reminder.

## Recommended first (best value for the effort)

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| R1 | **Missing work** | A "Missing" group at the top of What's due and the Due view, a count on the Due tile, and a once-a-day pop-out ("2 missing assignments"). | Grade Report `Missing` markers | M |
| R2 | **Grade posted — with the item** | Today's pop-out only says a course changed. Name the assignment ("Unit 3 Assessment · Cybersecurity"), score still hidden until Show. A "Recent grades" list in the Grades view. | Grade Report items, compared with the last read | M |
| R3 | **Next class on course pages** | Under the course title: "Next class: Monday · Period 3 · Day 4 · 9:07 AM", or "In class now · 12 min left". | Schedule + course periods | S |
| R4 | **Tests stand out** | Items that look like tests (Assessment, Quiz, Test, Exam in the title or type) get a Test badge in What's due and search, and a "Test tomorrow" pop-out the evening before. | To-Do list | S |
| R5 | **District days off built in** — **done 1.0.45** | Ship the school year's no-school, delay and half days for each built-in school, so the Day number never drifts. You can still add your own. | WCASD 2026–27 calendar | M |
| R6 | **Grades detail (IMPROVEMENTS 4.2)** | Tap a course in the Grades view: quarter grades, categories with weights, recent items and teacher comments, all blurred until Show. | Grade Report | L |

## Grades

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| G1 | **Quarter grade** | Show the current quarter next to the course total in the Grades view and on Home ("Q2 90% · Year 93.85%"). | Grade Report period rows | S |
| G2 | **Teacher comments** | One list of every comment on your work, newest first, linked to the assignment. Unread ones get a dot. | Grade Report comment column | M |
| G3 | **What-if calculator** | On a course's grades page: change a score or add an upcoming assignment and see the new course and quarter grade, using the real category weights. Nothing is saved to Schoology. | Grade Report weights + items | L |
| G4 | **Grade history** | A small sparkline per course from the totals we already store for trend arrows, so you see the direction over weeks, not just since the last change. | `sgyrGradeTrend`, extended to keep dated values | M |

## Due work and planning

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| P1 | **Mark as done (locally)** | Check off To-Do items you've handed in on paper or elsewhere; they fade and drop out of counts. Only stored on your device — Schoology isn't changed. | To-Do list + local list | S |
| P2 | **Due in this class** | On a course page, a small card of that course's upcoming and overdue work. | To-Do cache filtered by course | S |
| P3 | **Week planner** | A Mon–Fri view: each day's rotation Day and classes, what's due, and events, in one screen. Opens from the menu (a new tile option). | Schedule + To-Do + upcoming events | L |
| P4 | **Assignment page status (IMPROVEMENTS 4.3)** | "Due in 3 h 12 min" countdown, plus Missing / Collected / graded score taken from the Grade Report (the page loads its own submission box too late to read). | Grade Report + due date | M |
| P5 | **Overdue pop-out (IMPROVEMENTS 4.4)** | Once a day, respecting Important / Off. | To-Do list | S |

## School day

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| D1 | **Day numbers on the calendar** — **done 1.0.46** | Month and week views label each school day "Day 3", grey out days off and tag delay / half days. | Schedule | S |
| D2 | **Share a school schedule** | Export / import just the school schedule (bells, rotation, days off) as a file, so a friend at another school can set up in one step — and new schools can be added without code. | Schedule + backup format | M |
| D3 | **Tomorrow preview** | After the last bell, a pop-out: "Tomorrow is Day 4 · first class Chemistry · 2 things due". | Schedule + To-Do | S |

## Menu, search and toolbar

| # | Feature | What it does | Data | Effort |
| --- | --- | --- | --- | --- |
| M1 | **Toolbar "Today" card** | The extension popup shows the current or next class and what's due tonight, from the saved copies — no Schoology tab needed. | Saved schedule + To-Do cache | M |
| M2 | **Toolbar badge** | A number on the toolbar icon for work due today (or missing), updated whenever Schoology is visited. No new permission. | To-Do cache, via the service worker | S |
| M3 | **Pin a material** | An "Add to menu" button on material and folder pages creates a custom link with a fitting icon. | Current page + custom links | S |
| M4 | **Search grades and events** | Typing a course in search also offers "Grade: 93.85%" (blurred until revealed) and upcoming events. | Grade Report + upcoming events | M |
| M5 | **Notification filters** | Chips in the Notifications view: All · Grades · Materials · Discussions. | Notifications feed `type` | S |

## Reminders outside Schoology (needs a decision)

| # | Feature | What it does | Trade-off | Effort |
| --- | --- | --- | --- | --- |
| N1 | **Desktop reminders** | An optional "Remind me" at a time you pick (e.g. 8 PM) for work due tonight, even with Schoology closed. | Needs the `alarms` and `notifications` permissions, asked for only when you turn it on (optional permissions). The README's "storage only" promise would become "storage, plus reminders if you enable them". | M |

## Not recommended

- **Writing to Schoology** (marking notifications read through private
  endpoints, replying to messages, submitting): the extension is read-only by
  design, and that's a big part of why it's safe to use.
- **GPA calculator**: weighting rules for Honors / AP differ by district and
  change; a wrong GPA is worse than none. A plain "average of course
  percentages" could be added inside G1 if wanted.
- **Study timers, to-do apps, notes**: plenty of good tools exist; they'd
  add weight without using anything Schoology-specific.

## Suggested order

1. **R3, R4, D1, M2** — small, visible, and use data already loaded.
2. **R1, R2** — the biggest everyday win, both from one Grade Report parser
   upgrade (do them together).
3. ~~**R5**~~ — done in 1.0.45.
4. **R6, G1, G2** — grow the Grades view on the same parser.
5. **P1, P2, M1**, then the larger **P3** and **G3**.
6. **N1** only if you want reminders outside Schoology.
