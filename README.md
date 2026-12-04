<div align="center">

<img src="assets/icons/icon-128.png" width="96" height="96" alt="Schoology Redesign icon">

# Schoology Redesign

**A modern, accessible student interface for Schoology — built as a Chrome extension.**

![Version](https://img.shields.io/badge/version-1.0-3451d1)
![Manifest](https://img.shields.io/badge/Chrome-Manifest%20V3-4285F4?logo=googlechrome&logoColor=white)
![Permissions](https://img.shields.io/badge/permissions-storage%20only-2ea44f)
![Tracking](https://img.shields.io/badge/tracking-none-2ea44f)
![Build](https://img.shields.io/badge/build%20step-none-555)
![License](https://img.shields.io/badge/license-proprietary-lightgrey)

[Features](#features) · [Install](#install) · [Using it](#using-it) · [Privacy](#privacy-and-safety) · [Development](#development) · [Changelog](CHANGELOG.md)

</div>

---

Schoology Redesign restyles and extends Schoology in the browser. It puts what
a student needs first — what's due, what class is next, where everything is —
in a calm, consistent design with light, dark and high-contrast themes.

It changes **how Schoology looks and how you get around**, never what
Schoology does: grades, submissions and forms are untouched, and the original
interface is one click away.

> **Target site:** `https://schoology.wcasd.net` (also matches `*.schoology.com`).
> Bell times and the 5-day rotation default to Bayard Rustin High School and
> are editable.

## Features

### Your day, first
- **Home dashboard** — greeting, today's rotation day, and **What's due**
  grouped into Overdue, Due today, Due tomorrow, This week and Coming up, with
  an **Up next** callout and summary tiles.
- **Now / Next** — the class you're in, minutes left with a progress bar, what's
  after it, and a timeline of today's periods.
- **Day badge** — "Day 2" in the header. The rotation advances each school day
  and pauses on weekends and days marked as no school.
- **School schedule** — fix today's day, mark days off, switch to the 2-Hour
  Delay or Half-Day bell schedule, edit bell times, and **export your classes
  to a calendar** (`.ics` for Apple / Google Calendar).

### One menu for everything
Your avatar opens a single themed menu that replaces Schoology's row of header
icons:
- **Search field** — type to slide into search: courses, pages, actions,
  To-Do assignments and course materials, ranked as you type.
- **Pinned tiles** — Notifications, Messages, Calendar (with your next event)
  and Apps by default. Right-click or long-press a tile to pin Grades, Groups,
  Resources, Courses or any course instead.
- **Notifications and Messages** slide in inside the menu, with Schoology's own
  dropdowns one click away.
- **Profile & account** — profile, school, account settings, subscriptions and
  a confirmed **Sign out**.
- **Redesign settings** slide in the same way; a sun/moon button flips light and
  dark.
- **Unread chips** on the avatar show notification and message counts at a
  glance.

### Pop-outs
Short, glanceable heads-ups slide out beside the avatar, one at a time:
class ending in 5 minutes (then what's next), the day's greeting or a delay-day
warning, work due tonight, new assignments, posted grades (course only — never
the score), setting changes and copied links. Choose **All**, **Important** or
**Off**.

### Courses, made legible
- **Simple names and real periods** — "Eng 11 Hon · 5(A-E)" becomes
  "English 11 · Period 4 · Honors", everywhere: menus, feeds, To-Do, Grade
  Report, messages and tab titles.
- **A unique subject icon and colour per course** in menus, course pages,
  My Courses, the Grade Report, the calendar and search.
- **Customize courses** — hide courses or set your own period labels.
- Courses that don't meet today are dimmed; lists follow period order.

### Comfortable to read and use
- **Light, dark and high-contrast themes**, designed rather than inverted, plus
  **14 accent colours** and **6 backgrounds** (contrast-checked).
- **Reading settings** — text size, line and letter spacing, readable and
  dyslexia-friendly fonts, reading width, density, full-width course pages.
- **Keyboard-first** — visible focus everywhere and configurable shortcuts that
  never fire while you type.
- **Responsive** down to 320 px, and **reduced motion** respected throughout.
- **Welcome tour** on first run; replay it any time by searching "tour".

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
| **Calendar** | Events coloured by course; week and day views scroll to your first event. |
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
  Layout (density, full-width pages, pop-outs) and Accessibility.
- **Toolbar popup** — on/off and the most-used options.
- **Options page** (*All settings*) — everything, including the shortcut editor,
  high contrast, restore original and reset to defaults.

Settings save instantly to `chrome.storage.local` and apply to open tabs
without reloading.

### Restoring the original Schoology

The popup's **Redesign** switch, **Turn off redesign** in settings, or disabling
the extension removes every change from the page immediately.

## Privacy and safety

- **One permission:** `storage`. No host permissions beyond the content-script
  matches, no remote code, no analytics.
- **Talks only to Schoology.** All requests are same-origin `GET`s to the
  Schoology site you're on, the same ones its own pages make: your course list,
  the To-Do / upcoming lists, the header's notifications and messages feeds,
  and a light daily read of each course's top-level materials (capped) for
  search. Responses are parsed with `DOMParser`; no scripts run.
- **Stored locally only:** settings, course names and links, the materials index,
  recent pages and pop-out memory. Nothing leaves your device.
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
popup/, options/                 settings UI
dev/                             tooling (not shipped)
```

| Script | Purpose |
| --- | --- |
| `python3 dev/build-test-bundle.py` | One-file bundle of every content script and stylesheet for trying changes on a live page. |
| `python3 dev/build-subject-icons.py` | Regenerates `styles/subject-icons.css`. |
| `python3 dev/build-color-themes.py` | Regenerates `styles/color-themes.css` with contrast checks. |
| `python3 dev/build-page-preview.py` | Self-contained previews of the popup and options pages. |
| `python3 dev/make-icons.py` | Regenerates the toolbar icons. |

**Versioning.** `version` is `1.0.N`, where *N* is the commit count, and
`version_name` adds the date (e.g. `1.0.34 · 2026-12-03`). A pre-commit hook
sets both; enable it once per clone:

```bash
git config core.hooksPath .githooks
```

**Developer view.** For testing pop-outs, unread counts and the tour, open the
avatar menu and click your photo five times (or press `` ⌥⇧` ``).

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
- Calendar exports include days off and delay days only if they're marked in
  School schedule.

## License

Proprietary — all rights reserved. See [LICENSE](LICENSE).

Not affiliated with or endorsed by PowerSchool or Schoology. "Schoology" is a
trademark of its owner.
