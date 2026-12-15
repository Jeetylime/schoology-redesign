# Redesign for Schoology — Architecture

How the extension is put together, as of 1.0.43. It started as a plan written
after inspecting the live site (`schoology.wcasd.net`) page by page — Home
(all three tabs), My Courses, a course's Materials / Updates / Grades pages, a
materials folder, an assignment page, the Grade Report, Calendar and Messages
— and has been kept up to date since. Section 7 covers the account menu,
pop-outs and everything stored locally.

## 1. File structure

```
schoology-redesign/
├── manifest.json
├── README.md
├── docs/ARCHITECTURE.md, docs/TESTING.md
├── background/service-worker.js      install defaults, "open settings" message
├── shared/                           used by content scripts AND popup/options/SW
│   ├── settings.js                   schema, defaults, validation, storage, shortcut helpers,
│   │                                 built-in schools (bell presets), backup export / import
│   └── icons.js                      inline SVG icon set (no icon fonts, no remote assets)
├── selectors/schoology.js            every Schoology selector the JS uses, grouped by page
├── content/
│   ├── core.js                       namespace, logger, DOM builder, ownership + attribute patch
│   │                                 registry, read health (SGYR.reads)
│   ├── page-detect.js                URL + DOM page detection, evaluation/auth exclusion
│   ├── settings.js                   applies settings to <html> (data attributes + CSS vars)
│   ├── observer.js                   debounced, targeted MutationObserver registry + URL-change watcher
│   ├── accessibility.js              viewport meta, live region, name repair, toggle keyboard support
│   ├── destinations.js               static destinations + discovered courses/groups cache
│   ├── navigation.js                 header enhancements + collapsible narrow-screen navigation
│   ├── header-menus.js               styles Schoology's own header dropdowns (fallback for the menus below)
│   ├── nav-menus.js                  compact Courses / Groups / Grades menus (replace Schoology's panels)
│   ├── course-names.js               simple course names, periods, subjects, hidden courses
│   ├── account-views.js              menu data (feeds, Grade Report, profile links) and slide-in views
│   ├── account-menu.js               the avatar menu: tiles, list, views, unread chips, layout
│   ├── island.js                     pop-outs beside the avatar
│   ├── dev-tools.js                  hidden Developer view (pop-out tester, health)
│   ├── tour.js                       welcome tour, including the school picker
│   ├── command-palette.js            Ctrl/Cmd+K search, embedded in the menu
│   ├── quick-settings.js             Redesign settings view, profile menu editor, backup
│   ├── course-editor.js              Customize courses dialog
│   ├── schedule.js, schedule-ui.js   Day rotation and bell times; School schedule dialog, .ics export
│   ├── shortcuts.js                  configurable keyboard shortcuts
│   ├── library.js                    course materials index and recent pages for search
│   ├── today.js                      Today widget dashboard (overlay, widgets, edit mode)
│   ├── pages/                        one module per page family (home, courses, assignments, grades, calendar, messages)
│   ├── bootstrap.js                  lifecycle: start / stop / restart on navigation & settings change
│   └── content.js                    entry point
├── styles/                           every rule scoped under html.sgyr
│   ├── fonts.css, tokens.css, themes.css, color-themes.css, base.css, layout.css, components.css
│   ├── subject-icons.css, header-menus.css, account-menu.css, quick-settings.css
│   ├── pages/{home,courses,assignments,grades,calendar,messages}.css
│   └── accessibility.css             loaded last so a11y rules win
├── popup/, options/                  settings UI (same tokens)
├── assets/icons/, assets/fonts/
├── shared/settings-ui.js, .css       form binding + controls shared by popup and options
└── dev/                              build-test-bundle.py, build-page-preview.py, make-icons.py,
                                      build-subject-icons.py, build-color-themes.py, set-version.py
```

Deviation from the suggested layout: `shared/` exists because the settings
schema and icon set are needed by four different contexts (content script,
popup, options page, service worker). Duplicating them would let defaults drift.

## 2. Design system

All tokens live in `styles/tokens.css` (light) and `styles/themes.css` (dark,
high contrast light/dark, `prefers-contrast`, `forced-colors`). Components only
consume tokens.

| Group | Tokens |
| --- | --- |
| Surfaces | `--sgyr-bg` `--sgyr-surface` `--sgyr-surface-2` `--sgyr-surface-3` `--sgyr-overlay` |
| Text | `--sgyr-text` `--sgyr-text-2` `--sgyr-text-muted` `--sgyr-text-on-accent` `--sgyr-link` |
| Lines | `--sgyr-border` `--sgyr-border-strong` `--sgyr-divider` |
| Accent | `--sgyr-accent` `--sgyr-accent-hover` `--sgyr-accent-soft` `--sgyr-accent-2` |
| Status | `--sgyr-{success,warning,danger,info}` + `-soft` backgrounds + `-border` |
| Type | `--sgyr-font-body`, sizes `xs…3xl` (16 px base × `--sgyr-text-scale`), weights, line heights, letter spacing |
| Space | `--sgyr-space-1…12` (4 px grid) × `--sgyr-density` |
| Shape | `--sgyr-radius-sm/md/lg/pill` |
| Elevation | `--sgyr-shadow-sm/md/lg` |
| Motion | `--sgyr-dur-fast/base/slow`, `--sgyr-ease` |
| Focus | `--sgyr-focus-color/width/offset/halo` |
| Layout | `--sgyr-layout-max`, `--sgyr-sidebar-w`, `--sgyr-aside-w`, `--sgyr-header-h`, `--sgyr-reading-width` |

Visual direction: neutral cool-grey canvas, white surfaces with 1 px borders
and very soft shadows, one indigo-blue accent, status colours used sparingly
and always paired with an icon and a text label. Dark theme is designed
(layered greys, desaturated accent, borders instead of shadows), not inverted.

## 3. Homepage concept

```
┌ header (restyled native React header) ──────────────────────────────┐
│ Tuesday, December 1                                                  │
│ Good afternoon, Alex                          [ Jump to…  Ctrl K ]   │
│ 2 overdue · 3 due tomorrow · 1 later this week                       │
├──────────────────────────────────────────────┬──────────────────────┤
│ [Overdue 2] [Today 0] [Tomorrow 3] [Week 1]  │ Upcoming events      │
│ Due soonest ▸ card                            │ (native, restyled)   │
│ What's due                                    │ Recently completed   │
│   Overdue      ▸ task rows                    │ (native, restyled)   │
│   Due tomorrow ▸ task rows                    │ Your courses         │
│   …                                           │ (discovered links)   │
│ Recent activity | Course dashboard | Assign.  │                      │
│ feed (native, restyled)                       │                      │
└──────────────────────────────────────────────┴──────────────────────┘
```

Data comes only from the native `#todo` panel. Due times are parsed from
Schoology's own displayed text ("Due Wednesday, December 2, 2026 at 6:59 pm",
or the overdue tooltip "This was due on …"). Live testing showed that the
`data-start` attribute is **not** the due time (it is offset by ~19 hours), so
it is only a last-resort fallback. Schoology's Overdue classification always
wins, and its own wording ("18 days overdue", "Due earlier today") is shown
for overdue items. Buckets are computed in the browser's local time.
The native To-Do panel is visually hidden once the dashboard renders (with a
"Show Schoology's original To-Do list" toggle) to avoid duplication.

## 4. Technical architecture

* **Activation.** One root class, `html.sgyr`, gates every CSS rule. At
  `document_start` the bootstrap adds `sgyr-pending` (hides nothing visible
  for more than the few ms `chrome.storage.local.get` takes; hard 400 ms
  fail-open timeout), reads settings, then either adds `sgyr` or removes
  everything. Theme/reading settings are data attributes + CSS custom
  properties on `<html>`.
* **Ownership.** Every element the extension creates has `data-sgyr-owned`.
  Every attribute the extension changes on a Schoology element goes through
  `SGYR.dom.patchAttr`, which records the original value. Teardown removes
  owned nodes, restores patched attributes, removes root classes/attributes,
  disconnects observers and aborts all listeners (one `AbortController` per
  session). Disabling in the popup is live; disabling the extension in
  `chrome://extensions` is detected (`chrome.runtime.id` disappears) and
  triggers the same teardown.
* **Never touched:** React-managed nodes are not cloned, moved or replaced;
  forms, hidden inputs, CSRF tokens and grade values are never modified;
  iframes are never entered (`all_frames: false`).
* **Observation.** `SGYR.observer.watch(el, options, cb)` debounces records
  (setTimeout + rAF), drops records caused by owned nodes (no loops), and is
  only attached to specific containers (`#header`, `#right-column`, the
  current page's content root). URL changes are caught with the Navigation
  API, `popstate` and `hashchange`.
* **Idempotency.** Modules render into stable owned containers with
  `replaceChildren`; page elements that received listeners are tracked in
  `WeakSet`s.

## 5. Page detection

`SGYR.page.detect()` classifies by URL first (`/home`, `/home/{tab}`,
`/courses`, `/course/:id/{materials,updates,student_grades,…}`,
`/assignment/:id`, `/grades/grades`, `/calendar`, `/messages`, `/group(s)`,
`/resources`, `/search`, `/user/:id`, …) and then verifies the DOM: the
page must contain `#header` and `main#wrapper`; otherwise nothing is applied.

Excluded entirely (no CSS, no palette, no shortcuts):
* URLs containing assessment / quiz / test / exam / lockdown / proctor
  segments, `/assignment/:id/assessment…`, `/course/:id/assessments…`;
* pages whose `<body>` class names mention assessment/quiz, or that contain
  known assessment-player containers (Learnosity);
* authentication paths (`/login`, `/logout`, `/register`, `/saml`, `/sso`,
  `/oauth`);
* every iframe.

## 6. Biggest risks

1. **CSS specificity wars** with Drupal ID selectors and React inline
   styles — mitigated by `html.sgyr` + ID prefixes and targeted `!important`.
2. **Hashed React class names** in the header — styled only through IDs,
   ARIA attributes and structure (`nav[aria-label="Header Navigation"]`,
   `[aria-haspopup]`, `[role="menu"]`).
3. **Dark theme vs. hard-coded colours** in Schoology CSS and teacher rich
   text — handled per container, with rich-text colour neutralisation only
   in dark/high-contrast themes.
4. **Unverified evaluation pages** — no test/quiz was available to inspect,
   so exclusion is deliberately broad and fails safe.
5. **Clock / timezone mismatch** between Schoology's server and the browser —
   due dates come from Schoology's displayed text, Schoology's Overdue list is
   trusted as-is, and the original due wording is kept as the time's tooltip.
6. **No automated test runner** for a site behind SSO — validation is done by
   injecting a built bundle into the live page (see `dev/` and TESTING.md).
7. **Schoology changing a page the extension reads in the background** (the
   Grade Report, feeds, My Courses, materials) — every read records whether
   the page still had the expected shape (`SGYR.reads`); views say "Schoology
   changed its … page" instead of showing an empty list, and the Developer
   view's Health section shows which read stopped working.

## 7. Account menu, pop-outs and stored data

* **Account menu** (`account-menu.js`). The avatar replaces Schoology's
  header icons with one panel: a main view (Today strip, search field, four
  tiles, a list) and slide-in views (search, notifications, messages,
  profile, due, grades, Redesign settings, Developer). Tiles and list are
  keys into a catalog (`notifications`, `grades`, `course:ID`,
  `link:label|url|icon`, …) saved in `sgyrTiles` / `sgyrMenuList`; a change
  saved anywhere (another tab, a restored backup) is picked up through
  `chrome.storage.onChanged`.
* **Views and data** (`account-views.js`). Feeds are the same-origin JSON
  Schoology's own header uses; the Grade Report is read as HTML with
  `DOMParser`. Views paint the last saved copy at once (`sgyrFeedCache`,
  `sgyrGradeCache`) and replace it when the fresh read lands. Opening the
  menu starts the Grade Report read when Grades is in the menu.
* **Pop-outs** (`island.js`). One chip at a time beside the avatar, ordered by
  priority; settings decide All / Important / Off. Show-once memory lives in
  `sgyrIsland`. After an update, "Updated to 1.0.N" opens the options page's
  What's new section (rendered from `CHANGELOG.md`).
* **School** (`shared/settings.js`, `schedule.js`, `tour.js`).
  `settings.schoolSchedule.school` is a built-in school id or `other`;
  built-in schools carry their regular, 2-hour delay and half-day bell
  presets and a school-year calendar (`calendars`: first and last day, days
  off with reasons, half days). `calendarDay()` answers for a date; the
  rotation skips its days off and `kindOf()` uses its half days. Your own
  marks win: `noSchool` adds days off, `schoolOn` turns a built-in day off
  into a school day (make-up days), and `special` can set any day to
  delay / half / regular. The welcome tour's second step picks the school
  and confirms today's Day number.
* **Backups** (`exportBackup` / `importBackup` in `shared/settings.js`). A
  JSON file with the settings object plus `sgyrTiles` and `sgyrMenuList`;
  caches and Schoology data are never included. Imports are validated and
  normalised like any other settings write, and keep the on/off switch as it
  is.
* **Links from the options page.** Editors that need the live page open
  `/home#sgyr-open=schedule|courses|menu` on the Schoology site you last used
  (`sgyrOrigin`); the hash is removed straight away.

### Performance profile

`settings.performance` is `auto`, `full` or `lite`; `settingsStore.isLite()`
resolves Auto with `deviceIsLowEnd()` (ChromeOS, ≤ 4 cores, ≤ 4 GB memory,
Data Saver). `content/settings.js` sets `html[data-sgyr-perf]`;
`styles/performance.css` (loaded last) removes blur, large shadows and
animation; scripts check `SGYR.lite()` to skip the materials crawl and the
Grade Report prefetch, slow their timers, and keep built menus for a
minute.

**CSS performance rule:** every selector should end in a class, id or tag.
Rules ending in a bare attribute (`[data-x]`), `*`, a pseudo-element on its
own (`::selection`) or a multi-item `:is()` are tested against every
element on the page — Schoology pages have ~9,000, mostly icon-sprite SVG
parts — and made each full restyle ~270 ms slower before 1.0.53.

### Stored keys (`chrome.storage.local`)

| Key | What |
| --- | --- |
| `sgyrSettings` | All settings (schema in `shared/settings.js`) |
| `sgyrTiles`, `sgyrMenuList` | Account menu layout and custom links |
| `sgyrDirectory`, `sgyrMaterials`, `sgyrRecent` | Courses, materials index and recent pages for search |
| `sgyrDueCache` | The To-Do list from the last Home visit |
| `sgyrFeedCache`, `sgyrGradeCache`, `sgyrGradeTrend` | Last notifications / messages / next event, last Grade Report read, grade trend arrows |
| `sgyrIsland`, `sgyrGradeSnap`, `sgyrDueSeen`, `sgyrLastVersion` | Pop-out memory |
| `sgyrTour`, `sgyrFirstName`, `sgyrUi`, `sgyrOrigin`, `sgyrReads` | Tour seen, cached first name, Home UI state, Schoology site address, read health |
