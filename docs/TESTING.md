# Testing report and manual checklist

## How the extension was tested

Chrome's *Load unpacked* dialog could not be driven from the development
environment, so the extension was exercised by injecting
`dev/out/sgyr-test-bundle.js` (every content-script stylesheet and script in
manifest order, plus an in-page `chrome.storage` stand-in) into the real,
signed-in `schoology.wcasd.net` pages in Chrome. Narrow viewports were tested
with a same-origin `<iframe>` of the page at 400 px and 320 px. The popup and
options pages were tested as self-contained previews
(`dev/build-page-preview.py`) served from localhost.

Differences from the installed extension: CSS was injected after the page
rendered (the extension injects at `document_start`), the page's own scripts
could see the injected code (the extension runs in an isolated world), and
storage lived in `sessionStorage` instead of `chrome.storage.local`.

### Live-test loop (1.0.15 onward)

The account menu era was tested the same way, made repeatable: on a signed-in
`/home` tab, replace the page with a file input and a full-window same-origin
`<iframe>`, upload `dev/out/sgyr-test-bundle.js`, then load pages into the
iframe and inject the bundle on each load. The bundle's storage stand-in lives
in the iframe's `sessionStorage` (`__sgyrTestStorage`): pass `{}` to start as
a fresh install, or keep it between loads to test anything that depends on a
saved copy (Grades cache, feeds, update pop-out). Changing only the `#hash` of
the iframe's URL doesn't reload it — add a dummy query (`/home?t=1#…`). The
options page is tested from `dev/out/options-preview.html` served with
`python3 -m http.server` from the repository root.

## Status

### Tested and working (live Schoology, 1.0.43)

- Welcome tour on a fresh install: starts by itself; step 2 is *Pick your
  school* with Rustin selected and "Today is Day N"; choosing "not listed"
  saves `school: other` and shows the Day-badge hint; choosing Rustin again
  restores its bell times; changing the Day saves today's rotation; arrow
  keys move between the choices without changing the step.
- Update pop-out: shows once after the stored version differs ("Updated to
  1.0.43 · See what's new") and asks the service worker to open
  `options.html#whats-new`; nothing on a first install.
- Saved copies: Notifications 348 → 35 ms, Messages 140 → 38 ms, Grades
  ~2.5 s → 53 ms on a repeat visit; the Grade Report prefetch and the view
  share one request.
- Changed-page messages: a feed without its `data` list and a Grade Report
  without its course list both show "Schoology changed its … page" and are
  marked red in the Developer view's Health; "Check reads now" turns them
  green again against the real pages.
- Backups in Redesign settings: Save downloads
  `schoology-redesign-backup-YYYY-MM-DD.json`; Restore asks first, then
  restores tiles, list (with a custom link) and settings; a non-backup file
  is refused with a message.
- Options page (preview): Pop-outs, School select (and its hint), the three
  *Open on Schoology* links (`/home#sgyr-open=…`), Save / Restore backup and
  What's new from `CHANGELOG.md`.
- `#sgyr-open=courses|schedule|menu` opens Customize courses, School schedule
  and the Profile menu editor, then removes the hash.
- No console errors from the extension.

### Earlier status (1.0.1–1.0.14)

### Tested and working (live Schoology)

- Home: greeting h1, summary tiles, What's due groups, Up next, badges with
  icon + text; due times parsed from Schoology's text (verified against the
  native list: "18 days overdue", "Due tomorrow at 6:59 PM"); duplicate
  Overdue/Upcoming entries merged; original To-Do hidden with a working
  "show original" toggle; Your courses card; feed restyle; light and dark.
- Home tabs: Course Dashboard (cards, single h1 — the hidden h1 is demoted to
  level 2) and Assignments micro-frontend (contained light panel in dark).
- Command palette: opens with real `⌘K`, autofocus, fuzzy matching with
  highlight, arrow keys, `aria-activedescendant`, result count announced,
  Escape closes and returns focus, Due soon / Go to / Courses / Actions groups.
- Course discovery: 16 courses found from My Courses; header-menu harvesting.
- Course pages: sidebar, current section, Apps disclosure (aria-expanded,
  aria-controls, decorative logo alt), materials list, inline folder expand.
- Assignment page: due card + badge, Submit button, grade-info icon intact.
- Grade Report: layout, values unchanged; Space added and Enter left native
  (verified Schoology already handles Enter, so it toggles exactly once);
  aria-expanded stays in sync.
- Calendar: restyle, re-render after month navigation, `aria-current="date"`
  re-applied after re-render.
- Messages: list layout, "Delete message: <subject>" names.
- My Courses: card grid (after fixing a float/flex bug), segmented Current/Archived.
- Header in dark (icon inversion), header menus readable in dark.
- Courses / Groups menus: compact list with subject icons in light and dark,
  keyboard focus ring on rows, attributes removed when turned off. (Dark
  preview was checked with the previously installed build's old menu rule
  neutralised; reload the extension to get the new build.)
- 320 px: no horizontal scrolling (fixed Schoology's 980 px header and
  footer), Menu button (icon + accessible name), Schoology's own "More" menu
  kept so Search/Apps stay reachable; Menu opens/closes with Enter/Escape,
  focus returns to the button, Tab enters the panel.
- High contrast (dark) + 175 % text + widest spacing + loose line height:
  content reflows without horizontal scrolling.
- Turning the redesign off removes everything (class, 15 data attributes,
  inline style, all owned nodes, patched heading role, injected viewport meta;
  body text back to 12 px) and turning it on restores it, both without reload.
- Options page: theme/text-size changes, shortcut recorder (rejects
  browser-reserved and duplicate combinations, saves valid ones, keeps focus).
- Popup: renders and binds settings.
- No console errors from the extension on any tested page.
- Unit checks: 39 page-detection cases incl. every evaluation/sign-in
  exclusion and false-positive guards; shortcut validation/normalisation;
  all 575 content-script selectors scoped under `html.sgyr`.

### Implemented but not tested

- Loading as an installed extension (manifest and file references were
  validated statically), the service worker, `chrome.storage.local`
  persistence across browser restarts, the popup's "All settings" button.
- `document_start` behaviour: the `sgyr-pending` anti-flash class and first
  paint with the redesign.
- Detecting the extension being disabled/reloaded (orphaned-script teardown).
- Real browser zoom at 200 % / 400 % (simulated with 320 px viewport and the
  175 % text setting), real screen readers (VoiceOver, NVDA, ChromeVox),
  Windows forced colours, OS reduced-motion and increased-contrast settings,
  axe DevTools scan.
- Readable / dyslexia fonts with the font files present.
- Groups, Resources, Search, user profile, account settings, discussion and
  page materials, Drupal popups (e.g. the submission dialog was not opened),
  Week/Day calendar views.

### Not implemented

- Recolouring the internals of Schoology's React header menus and the
  Assignments micro-frontend in dark themes (shown as light panels instead).
- Repairing duplicate IDs inside the third-party Immersive Reader widget.

### Blocked by missing page information

- Test/quiz/assessment pages: none available; exclusion relies on URL
  patterns (unit-tested) and DOM markers (not observed live).
- Unread messages, rubrics and teacher feedback views: none present on the
  test account, so they only receive generic styling.

## Manual checklist (run after installing)

Install via *Load unpacked*, then on Schoology:

**Foundation**
- [ ] Pages load without a flash of the old design; no console errors tagged `[Redesign for Schoology]`.
- [ ] Popup: switch the redesign off → original Schoology instantly; on → redesign returns.
- [ ] Popup theme System/Light/Dark/High contrast applies instantly; persists after closing Chrome.
- [ ] Options page opens from the popup; every control saves and applies live.
- [ ] Disable the extension in `chrome://extensions` → the open tab returns to original within ~3 s.

**Home**
- [ ] What's due matches Schoology's To-Do (use *Show Schoology's original To-Do panel* to compare).
- [ ] Every status shows an icon and text; tiles jump to their group.
- [ ] Recently Completed "load" button still works.

**Navigation and palette**
- [ ] `Ctrl/⌘ K` opens the palette from any page; typing a course name finds it; Enter navigates; Shift+Enter opens a new tab; Esc returns focus.
- [ ] Shortcuts do nothing while typing in a comment box.
- [ ] At a narrow window (or 400 % zoom): Menu button appears, opens with Enter, closes with Esc; Schoology's "More" menu still gives Search and Apps.

**Courses, assignments, grades**
- [ ] Course sidebar links, Apps disclosure, folder expanders, Prev/Next work.
- [ ] Assignment Submit opens Schoology's submission dialog normally (do not need to submit).
- [ ] Grade rows expand/collapse with mouse, Enter and Space; grades match the original.

**Accessibility**
- [ ] Tab through Home: focus is always visible and in a logical order.
- [ ] Screen reader: palette results and counts are announced; Menu reports expanded/collapsed.
- [ ] Browser zoom 200 % and 400 %: no horizontal scrolling on Home, a course, an assignment.
- [ ] Reduced motion (OS or setting): no transitions.
- [ ] Windows High Contrast: focus rings, selected palette item and current nav item are visible.
- [ ] Run axe DevTools on Home, a course page and an assignment (treat as a hint, not proof).

**Account menu, school and backups**
- [ ] Fresh install (remove and re-add the extension): the tour starts; pick your school; Day number is right.
- [ ] Avatar menu: tiles, list, Due and Grades views; grades stay blurred until Show.
- [ ] Redesign settings → Backup: save a file, change something, restore it.
- [ ] All settings → *Open on Schoology* buttons open the right editor.
- [ ] After reloading the extension with a new version: one "Updated to …" pop-out, which opens What's new.

**Safety**
- [ ] Open a test/quiz: the page looks exactly like original Schoology and `Ctrl/⌘ K` does nothing.
