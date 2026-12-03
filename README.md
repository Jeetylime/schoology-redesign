# Schoology Redesign

A Chrome extension (Manifest V3) that turns Schoology into a calm, modern,
accessible student app — without changing how Schoology works underneath.

- **Home dashboard** that answers "what's due?" first: Overdue, Due today,
  Due tomorrow, This week and Coming up, an **Up next** callout, and summary
  tiles. Built only from Schoology's own To-Do list (work whose real due
  date is still ahead isn't counted as overdue, even when Schoology's list
  says so).
- **Command palette** (`Ctrl K` / `⌘K`, or Schoology's own Search button): jump
  to any course, page or action, find any To-Do assignment by name from any
  page, or hand off to Schoology's material search.
- **Simpler course names and real periods**: "Eng 11 Hon · 5(A-E)" shows as
  "English 11 · Period 4 · Honors". Schoology's section numbers are one higher
  than the real 8-period day (slot 2 = Period 1 … slot 9 = Period 8), and
  slot 1 is Lunch & Learn, the 30-minute block between Periods 4 and 5.
  Courses are listed in period order (display only; links and Schoology's
  data are unchanged).
- **Full-width course pages** (on by default; Display settings or options):
  course, assignment and material pages fill the whole window. Long text
  still follows the reading-width setting.
- **Customize courses**: *Edit* in the Courses menu (also in Display
  settings and the command palette) lets you hide courses from the Courses
  menu, Your courses and the narrow-screen Menu (search still finds them),
  and type your own period label for any course (a number such as `1`
  shows as "Period 1").
- **One icon per course, everywhere**: every course gets its own subject
  icon and colour (no two courses share one) in the Courses menu, course
  pages (a large tile instead of the photo), My Courses, the Grade Report,
  the Course Dashboard, the calendar (events take their course's colour),
  the command palette and the Menu.
- **Simple names everywhere**: course names are simplified in the activity
  feed, To-Do panel, Assignments tab, message subjects ("[AP Cybersecurity:
  7(A-E)] …" → "… · Cybersecurity") and browser tab titles. My Courses,
  the Grade Report and the Course Dashboard follow your period order and
  leave out courses you've hidden; the Grade Report shows each course's
  grade without expanding it.
- **Day badge and Now / Next**: the header shows today's rotation day
  ("Day 2"). It goes up by one each school day and pauses on weekends and
  days you mark as no school (*School schedule*: click the badge, or find
  it in Display settings or the command palette). Rustin High School's bell
  times are built in (Lunch & Learn = Golden Knight Block), editable, with
  the 2-Hour Delay and Half-Day Dismissal schedules one click away for the
  days they apply. Home shows the class you're in now, what's next and
  minutes left. Courses that don't meet today are dimmed in the Courses menu and
  Your courses.
- **Search course materials**: the command palette finds files, links,
  pages, assignments and folders by name across your courses (indexed as
  you open Materials pages, plus a light daily background read of each
  course's top-level materials).
- **Recently opened**: the palette lists the last assignments, pages and
  folders you opened.
- **Light, dark and high-contrast themes**, designed rather than inverted —
  including Schoology's Assignments tab, Resources, Account Settings,
  message replies, folder views, the calendar and grade tables.
- **Reading settings**: text size, line and letter spacing, readable and
  dyslexia-friendly fonts, maximum line length, density.
- **Responsive**: reflows down to 320 px wide; a clearly labelled **Menu**
  replaces the text navigation on small screens.
- **Keyboard-first**: visible focus everywhere, configurable shortcuts that
  never fire while you type, Space/Enter support added where Schoology lacked it.
- **Private**: no network requests to anyone but Schoology, no analytics,
  one permission (`storage`).

Target site: `https://schoology.wcasd.net` (also matches `*.schoology.com`).

## Install (Developer mode)

1. Download or clone this folder.
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose this folder (the one containing
   `manifest.json`).
5. Open or reload Schoology.

To update after pulling changes: click the **↻ reload** icon on the
extension's card in `chrome://extensions`, then reload your Schoology tabs.

## Using it

| Where | What you get |
| --- | --- |
| Home → Recent Activity | Greeting, summary tiles, **What's due** (grouped, with icon + text status), **Up next**, then the activity feed. Schoology's original To-Do panel is hidden to avoid duplicates — **Show Schoology's original To-Do panel** brings it back. |
| Header Courses / Groups menus | Compact, themed list with a subject icon for each course (science, math, computing, English, history, lunch, study hall, …) instead of the course pictures. Icons are chosen from the course name; unknown subjects get a book (courses) or people (groups) icon. |
| Home → right column | Upcoming events, Recently completed (Schoology's own), **Your courses**. |
| Course pages | Clean sidebar with the current section marked, an **Apps (n)** disclosure, readable materials list. |
| Assignment pages | Due-date card with a status badge ("Due tomorrow at 6:59 PM", "Due date passed 3 days ago"), readable description, primary **Submit Assignment**. |
| Grades | Clean report; expand/collapse rows work with Enter *and* Space and announce expanded/collapsed. Values are never changed. |
| Calendar, Messages, My Courses | Restyled for clarity; today's date is announced; message delete buttons name the message. |

### Keyboard shortcuts (defaults — all changeable or removable in Settings)

| Action | Windows / ChromeOS | macOS |
| --- | --- | --- |
| Command palette | `Ctrl K` | `⌘K` |
| Home | `Alt Shift 1` | `⌥⇧1` |
| My Courses | `Alt Shift 2` | `⌥⇧2` |
| Grade Report | `Alt Shift 3` | `⌥⇧3` |
| Calendar | `Alt Shift 4` | `⌥⇧4` |
| Messages | `Alt Shift 5` | `⌥⇧5` |
| Light/dark theme | `Alt Shift D` | `⌥⇧D` |
| Show shortcuts | `Alt Shift /` | `⌥⇧/` |

In the palette: `↑ ↓` move, `Enter` opens, `Shift Enter` opens in a new tab,
`Esc` closes. Shortcuts are ignored while typing in a text field; the palette
shortcut is also ignored inside rich-text editors (where `Ctrl K` inserts a link).

### Settings

- **Display settings button** (round sliders button, bottom-right of every
  Schoology page, or *Display settings* in the command palette): theme, text
  size, density, reduced motion, enhanced focus, shortcuts, turn off.
- **Toolbar popup**: on/off, theme, text size, density, reduced motion,
  enhanced focus, shortcuts.
- **Options page** (popup → *All settings*, or right-click the toolbar icon →
  *Options*): everything above plus line/letter spacing, fonts, reading width,
  responsive navigation, high contrast, shortcut editor, restore original,
  reset to defaults, developer logging.

All settings save instantly to `chrome.storage.local` and apply to open
Schoology tabs without reloading.

### Restoring the original Schoology

Any of these removes every trace of the redesign from the page immediately:
the popup's **Redesign** switch, **Restore original** in Settings, the palette
action *Restore original Schoology appearance*, or disabling/removing the
extension in `chrome://extensions`.

## Fonts

The *Readable* (Atkinson Hyperlegible) and *Dyslexia-friendly* (OpenDyslexic)
options use the font if it is installed on the device, otherwise files placed
in `assets/fonts/`, otherwise a similar system font. Font files are **not**
bundled; see [`assets/fonts/README.md`](assets/fonts/README.md) for the exact
file names to add.

## Privacy and safety

- Permissions: `storage` only. No `tabs`, no host access beyond the content
  script matches, no remote code.
- Data stored locally: your settings, discovered course and group names/links,
  two UI preferences. Nothing is sent anywhere.
- The only background request is a same-origin `GET /courses` (your own My
  Courses page), at most once per page and only when the stored course list is
  empty or older than a day, to fill the command palette. The response is
  parsed with `DOMParser`; no scripts run.
- **Never runs on** tests, quizzes, exams or other assessment pages (URL and
  DOM checks), sign-in/sign-out/SSO pages, or inside any iframe (LTI tools,
  embedded content).
- Never modifies forms, hidden fields, CSRF tokens, grades, submissions or
  React-managed nodes. Extension-created elements carry `data-sgyr-owned`;
  every attribute it changes is recorded and restored on teardown.

## Project structure

See [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) for the full design
(tokens, lifecycle, page detection, risks). In short:

```
manifest.json
background/service-worker.js     install defaults, open settings
shared/                          settings schema + storage, icons, settings UI
selectors/schoology.js           every Schoology selector the JS uses
content/                         core, page detection, observer, a11y,
                                 navigation, palette, shortcuts, bootstrap
content/pages/                   home, courses, assignments, grades, calendar, messages
styles/                          tokens, themes, base, layout, components,
                                 pages/*, accessibility (all scoped to html.sgyr)
popup/, options/                 settings UI
assets/icons/, assets/fonts/
dev/                             development tools (not used by the extension)
```

## Development

**Version numbers.** `manifest.json`'s `version` is `1.0.N`, where N is the
commit number, and `version_name` (shown in `chrome://extensions`) adds the
date, e.g. `1.0.16 · 2026-12-03`. A pre-commit hook in `.githooks/` sets it
automatically; enable it once per clone with
`git config core.hooksPath .githooks` (or run `python3 dev/set-version.py`
by hand).

No build step: edit files and reload the extension.

- `python3 dev/build-test-bundle.py` — builds `dev/out/sgyr-test-bundle.js`,
  a single file containing every content-script stylesheet and script plus a
  `chrome.storage` stand-in, for trying changes on a live Schoology page
  without reinstalling (paste/evaluate it in DevTools).
- `python3 dev/build-page-preview.py` — self-contained previews of the popup
  and options pages in `dev/out/`.
- `python3 dev/make-icons.py` — regenerates the toolbar icons.
- `python3 dev/build-subject-icons.py` — regenerates `styles/subject-icons.css`
  (course/group subject icons and colours). Keyword → subject rules live in
  `content/header-menus.js`.
- Turn on **Developer logging** in Settings to see page detection and any
  Schoology elements that were missing (the matching enhancement is skipped
  and the original interface stays).

When Schoology changes its markup, update `selectors/schoology.js` (and the
dependency list at the top of the affected stylesheet).

## Testing status

See [`docs/TESTING.md`](docs/TESTING.md) for the manual checklist and exactly
what was and was not verified.

## Known limitations

- Schoology's other header menus (Grades, Apps, Search, Messages,
  Notifications, profile) and the Assignments-tab micro-frontend use
  hard-coded light colours; in dark themes they are shown as contained light
  panels. The Courses and Groups menus are fully redesigned.
- Header labels keep a fixed size: Schoology's header picks which items fit
  using viewport breakpoints, so the extension's text-size setting would make
  labels overlap. Browser zoom still scales the header correctly.
- Teacher-authored rich text keeps its own fonts and sizes (except when a
  readability font is chosen). In dark/high-contrast themes its custom colours
  are neutralised so text stays readable.
- Duplicate IDs in Schoology's Immersive Reader widget are third-party markup
  and are left as they are.
- Unread-message styling and rubric/feedback views could not be inspected
  (none present on the test account) and use only the generic styling.
