<div align="center">

<img src="assets/icons/icon-128.png" width="96" height="96" alt="Redesign for Schoology icon">

# Redesign for Schoology

**A modern, accessible student interface for Schoology — built as a Chrome extension.**

![Version](https://img.shields.io/badge/version-1.0.131-3451d1)
![Manifest](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Permissions](https://img.shields.io/badge/permissions-minimal-2ea44f)
![Tracking](https://img.shields.io/badge/tracking-none-2ea44f)
![Build](https://img.shields.io/badge/build%20step-none-555)
![License](https://img.shields.io/badge/license-proprietary-lightgrey)

[Features](#features) · [Install](#install) · [Using it](#using-it) · [Privacy](#privacy-and-safety) · [Development](#development) · [Changelog](CHANGELOG.md)

</div>

---

Redesign for Schoology restyles and extends Schoology in the browser. It puts what
a student needs first — what's due, what class is next, where everything is —
in a calm, consistent design with light, dark and high-contrast themes.

It changes **how Schoology looks and how you get around**, never what
Schoology does: grades, submissions and forms are untouched, and the original
interface is one click away.

> **Works on** any `*.schoology.com` site and `schoology.wcasd.net`.
> The welcome tour asks for your school. Bayard Rustin High School is built in
> (bell times, delay and half-day schedules, 5-day rotation, and the WCASD
> 2026–27 calendar of days off and half days). Any other school picks its Day
> rotation (or none) and enters its own bell times and days off; everything
> that doesn't depend on bell times works straight away.

## Features

### Your day, first
- **Home dashboard** — greeting, today's rotation day, and **What's due**
  grouped into Overdue, Due today, Due tomorrow, This week and Coming up, with
  an **Up next** callout and summary tiles.
- **Now / Next** — the class you're in, minutes left with a progress bar, what's
  after it, and a timeline of today's periods.
- **Day badge** — "Day 2" in the header. The rotation advances each school day
  and pauses on weekends, the district calendar's days off and any you add;
  half days switch to half-day bell times by themselves.
- **School schedule** — fix today's day, mark days off, switch to the 2-Hour
  Delay or Half-Day bell schedule, edit bell times, and **export your classes
  to a calendar** (`.ics` for Apple / Google Calendar).

### Today
A dashboard of widgets under the top bar — your current class with its
assignments and materials, what's on now, what's due tonight, the week
ahead, missing work, grades, recent grades, messages, the school calendar
and more. Open it from the **Today** button in the top bar, the avatar menu
or `⌥⇧T`; press **Edit** to add, resize and arrange widgets. It can also be
your **Home page** instead of Schoology's (Classic Home is one click away).

### Top bar
A frosted bar with the section you're in highlighted. **Courses**, **Groups**
and **Grades** open compact menus in the same style as the avatar menu:
Courses shows today's classes first in period order with Now / Next marked,
plus a filter; Groups shows your groups with their logos.

### One menu for everything
Your avatar opens a single themed menu that replaces Schoology's row of header
icons:
- **Search field** — type to slide into search: courses, pages, actions,
  To-Do assignments and course materials, ranked as you type.
- **Pinned tiles** — Notifications, Messages, Calendar (with your next event)
  and Apps by default. Right-click or long-press a tile to pin Grades, Groups,
  Resources, Courses or any course instead.
- **Profile menu editor** (Settings → Profile menu) — choose the four tiles
  and the list below them: menus, pages, quick actions, courses, or your own
  links with an icon from the built-in library.
- **Today strip, Due and Grades** — the current class and what's due at a
  glance; Grades lists each course's grade, blurred until you choose Show.
- **Notifications and Messages** slide in inside the menu, with Schoology's own
  dropdowns one click away. They, and Grades, open instantly from the last
  copy and refresh in place.
- **Profile & account** (click your name) — profile, school, account
  settings, subscriptions and a confirmed **Sign out**.
- **Redesign settings** slide in the same way; a sun/moon button flips light and
  dark.
- **Unread chips** on the avatar show notification and message counts at a
  glance.

### Pop-outs
Short, glanceable heads-ups slide out beside the avatar, one at a time:
class ending in 5 minutes (then what's next), the day's greeting or a delay-day
warning, work due tonight, new assignments, posted grades (course only — never
the score), setting changes, copied links, and "Updated to 1.0.N" after an
update (opens What's new). Choose **All**, **Important** or **Off**.

### Courses, made legible
- **Simple names and real periods** — "Eng 11 Hon · 5(A-E)" becomes
  "English 11 · Period 4 · Honors", everywhere: menus, feeds, To-Do, Grade
  Report, messages and tab titles.
- **A unique subject icon and colour per course** in menus, course pages,
  My Courses, the Grade Report, the calendar and search.
- **Customize courses** — hide courses or set your own period labels.
- Courses that don't meet today are dimmed; lists follow period order.

### Planning and focus
- **Tests stand out** everywhere with a red Test tag, plus a "Test tomorrow"
  pop-out the afternoon before.
- **Snooze and time estimates** on What's due. The header totals the work due
  by tomorrow.
- **Week planner** (`⌥⇧W`): the next five school days with their Day, classes,
  due work, tests and events.
- **Tomorrow preview, overdue and Friday recap** pop-outs, a **class timer in
  the tab title**, and a **break countdown**.
- **Course pages:** Due in this class, the teacher's contact and attendance
  (PowerSchool), that class's notes, and "New" on materials added since your
  last visit.
- **Grades:** attendance, history sparklines, goals, "New since you looked",
  all teacher comments, and print / PDF.
- **Calendar:** course filters, workload heat, event hover cards and an
  Agenda view.
- **Focus mode** (`⌥⇧F`), j / k list navigation, **Add to menu** on any
  material, and **Add to calendar** (`.ics`) on assignments.
- **Toolbar button:** a due-today badge, a Today card that works without
  Schoology open, and an optional daily desktop reminder.

### Comfortable to read and use
- **Light, dark and high-contrast themes**, designed rather than inverted, plus
  **14 accent colours** and **6 backgrounds** (contrast-checked).
- **Reading settings** — text size, line and letter spacing, readable and
  dyslexia-friendly fonts, reading width, density, full-width course pages.
- **Keyboard-first** — visible focus everywhere and configurable shortcuts that
  never fire while you type.
- **Responsive** down to 320 px, and **reduced motion** respected throughout.
- **Performance profile** — on school Chromebooks and other low-powered
  devices, **Lite** (picked automatically) turns off blur, shadows and
  animation and does less work in the background.
- **Community schools** — anyone can set up their school (bell times, Day
  rotation, days off) and press **Submit my school** to open a pre-filled
  GitHub issue. Reviewed schools ship in the next update and show under
  Community schools when picking a school. See
  [docs/COMMUNITY-SCHOOLS.md](docs/COMMUNITY-SCHOOLS.md).
- **Welcome tour** on first run, including picking your school, its Day
  rotation and (on WCASD) optional PowerSchool sync; replay it any time by
  searching "tour".
- **Optional PowerSchool sync (WCASD, `ps.wcasd.net`)** — opt-in local sync from
  your signed-in PowerSchool session for official term grades, full assignment
  lists, Missing/Late/category filter chips, an inline What-if grade simulator,
  and 4+ point grade-drop warning pop-outs (with Schoology's gradebook kept
  behind a toggle).
- **Backups** — save your whole setup (settings, shortcuts, course names,
  school schedule, profile menu and custom links) to a file and restore it.

## Install

The extension is installed unpacked (it isn't on the Chrome Web Store).

1. Clone or download this repository.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the folder containing `manifest.json`.
4. Open or reload Schoology.

**Updating:** pull the latest changes, click **↻** on the extension's card in
`chrome://extensions`, then reload your Schoology tabs.

## Using it

| Where | What you get |
| --- | --- |
| **Header** | Logo, Courses / Groups / Resources / Grades, the **Day badge**, and your **avatar menu** (with unread chips and pop-outs). |
| **Home** | Greeting, Now / Next, summary tiles, What's due, Upcoming events and Your courses. |
| **Course pages** | Large subject tile, clean sidebar, collapsible Apps, readable materials. |
| **Assignments** | Due-date card with a plain-language status and a clear **Submit** button. |
| **Grade Report** | Period order, subject icons and each course's grade without expanding it. |
| **Calendar** | Events coloured by course; each school day shows its rotation Day, half days are tagged and days off shaded with the reason; week and day views scroll to your first event. |
| **Messages** | Simplified subjects, sender and date on one line, labelled delete buttons. |

### Keyboard shortcuts

Defaults — change or remove them under **All settings**.

| Action | Windows / ChromeOS | macOS |
| --- | --- | --- |
| Search | `Ctrl K` | `⌘K` |
| Home | `Alt Shift 1` | `⌥⇧1` |
| My Courses | `Alt Shift 2` | `⌥⇧2` |
| Grade Report | `Alt Shift 3` | `⌥⇧3` |
| Calendar | `Alt Shift 4` | `⌥⇧4` |
| Messages | `Alt Shift 5` | `⌥⇧5` |
| Light / dark theme | `Alt Shift D` | `⌥⇧D` |
| Show shortcuts | `Alt Shift /` | `⌥⇧/` |

In search: `↑ ↓` move, `Enter` opens, `Shift Enter` opens in a new tab,
`⌘C` / `Ctrl C` copies the highlighted result's link, `Esc` goes back.

### Settings

- **Avatar menu → Settings** — Appearance (theme, accent, background), Reading,
  Layout (density, full-width pages, hide Grades / Resources, pop-outs),
  Profile menu, Accessibility and Backup.
- **Toolbar popup** — on/off and the most-used options.
- **All settings** (a pop-up on Schoology: Settings → All settings, the
  palette, or the toolbar button) — every setting, with search, and a live
  preview of your profile menu and a course page. Includes your school, the
  shortcut editor, the profile menu editor, backup and restore, reset,
  What's new, and buttons for School schedule and Customize courses.

Settings save instantly to `chrome.storage.local` and apply to open tabs
without reloading.

### Restoring the original Schoology

The popup's **Redesign** switch, **Turn off redesign** in settings, or disabling
the extension removes every change from the page immediately.

## Privacy and safety

See [PRIVACY.md](PRIVACY.md) for the full privacy policy.

- **Permissions:** `storage`, `notifications` (desktop notifications, off
  until you turn them on), `scripting` and `declarativeNetRequestWithHostAccess`
  (PowerSchool sync only). Sites: Schoology only. PowerSchool
  (`ps.wcasd.net`) and Google / iCloud calendars are *optional*: Chrome asks
  when you turn those features on, and turning PowerSchool off gives the
  access back. `alarms` is asked for only by desktop reminders. No remote
  code, no analytics, no tracking.
- **Talks only to the sites you use.** Requests go to the Schoology site
  you're on, the same ones its own pages make: your course list, the To-Do /
  upcoming lists, the header's notifications and messages feeds, and a light
  daily read of each course's top-level materials (capped) for search. The
  one write is **Mark read** on a message, which you click, using the inbox's
  own form. With the optional features on: your signed-in PowerSchool pages
  (read-only) and the calendar links you add. Responses are parsed with
  `DOMParser`; no scripts run.
- **Stored locally only:** settings, course names and links, the materials index,
  recent pages and saved copies of them (for instant loading), pop-out memory,
  and the last notifications, messages and grades read (so the menu opens
  instantly). Nothing leaves your device; backups are files you save yourself
  and contain only your setup.
- **Never runs on** tests, quizzes or other assessment pages, sign-in / SSO
  pages, or inside iframes (LTI tools, embedded content).
- **Never modifies** forms, hidden fields, CSRF tokens, grades, submissions or
  React-managed nodes. Extension elements carry `data-sgyr-owned`, and every
  attribute it changes is recorded and restored on teardown.

## Development

No build step — edit files and reload the extension.

```
manifest.json
background/service-worker.js     install defaults, open settings
shared/                          settings schema + storage, icons, settings UI
selectors/schoology.js           every Schoology selector the scripts use
content/                         core, page detection, observer, a11y, search,
                                 account menu + views, pop-outs (island.js),
                                 schedule, tour, dev tools, bootstrap
content/pages/                   home, courses, assignments, grades, calendar, messages
styles/                          tokens, themes, layout, components, pages/*
                                 (all scoped to html.sgyr)
popup/                           toolbar popup (quick settings)
dev/                             tooling (not shipped)
```

| Script | Purpose |
| --- | --- |
| `python3 dev/build-test-bundle.py` | One-file bundle of every content script and stylesheet for trying changes on a live page. |
| `python3 dev/build-subject-icons.py` | Regenerates `styles/subject-icons.css`. |
| `python3 dev/build-color-themes.py` | Regenerates `styles/color-themes.css` with contrast checks. |
| `python3 dev/build-page-preview.py` | Self-contained preview of the toolbar popup. |
| `python3 dev/make-icons.py` | Regenerates the toolbar icons. |

**Versioning.** `version` is `1.0.N`, where *N* is the commit count, and
`version_name` adds the date (e.g. `1.0.43 · 2026-12-04`). A pre-commit hook
sets both and the version badge above; enable it once per clone:

```bash
git config core.hooksPath .githooks
```

**Developer view.** For testing pop-outs, unread counts and the tour, open the
avatar menu and click your photo five times (or press `` ⌥⇧` ``). Its
**Health** section shows whether each Schoology page or feed the redesign
reads still looks as expected — the first place to look when Schoology
changes something.

When Schoology changes its markup, update `selectors/schoology.js`. See
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the design and
[`docs/TESTING.md`](docs/TESTING.md) for the test checklist.

## Known limitations

- Header labels keep a fixed size (Schoology chooses which items fit by
  viewport width); browser zoom still scales them.
- Teacher-authored rich text keeps its own fonts; in dark themes its custom
  colours are neutralised so it stays readable.
- Reading notifications and messages inside the menu doesn't mark them read in
  Schoology; **Open in Schoology** does.
- Weather delays and closings aren't known ahead of time: mark them in School
  schedule on the day. The built-in district calendar covers 2026–27; a new
  one is needed each school year.
- Only one school has built-in bell times and a calendar so far; other
  schools enter theirs by hand, and their delay / half days keep the regular
  times.
- PowerSchool sync supports WCASD's PowerSchool (`ps.wcasd.net`) only.
- Districts whose Schoology isn't on `*.schoology.com` (other than WCASD)
  aren't covered yet.

## License

Proprietary — all rights reserved. See [LICENSE](LICENSE).

Not affiliated with or endorsed by PowerSchool or Schoology. "Schoology" is a
trademark of its owner.
