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

## Status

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
- [ ] Pages load without a flash of the old design; no console errors tagged `[Schoology Redesign]`.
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

**Safety**
- [ ] Open a test/quiz: the page looks exactly like original Schoology and `Ctrl/⌘ K` does nothing.
