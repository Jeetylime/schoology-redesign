# Recommended improvements

A master list as of 1.0.42 (2026-12-04), grouped by theme and roughly ordered
by value within each group. Items marked **done 1.0.43** shipped in 1.0.43
(see the CHANGELOG): 1.1, 1.2, 1.5, 2.1, 2.2, 4.1, 4.5 (the school picker,
in the welcome tour), 6.1 and 6.3. **Effort:** S = an hour or two, M = an afternoon,
L = a day or more.

## 1. Reliability — keep it from silently breaking

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 1.1 | **Selector health check** in the Developer view: list every selector in `selectors/schoology.js` plus the Grade Report / feed parsers, and show which ones matched on this page. | If Schoology changes its markup, features fail quietly (empty Grades view, missing header items). This turns "it looks broken" into "this selector stopped matching". | M · **done 1.0.43** |
| 1.2 | **Friendly fallbacks everywhere a parser can come back empty**: when Grades, Due or the course list parse to zero rows but the request succeeded, say "Schoology changed this page — open the original" instead of "No grades yet". | Today an empty parse looks the same as having no data. | S · **done 1.0.43** |
| 1.3 | **Unit tests for the pure logic** with Node's built-in test runner (no dependencies): day rotation (weekends, days off, delays), bell schedules, course-name simplifying, due-date parsing, the `.ics` builder. | These are the parts most likely to be wrong on an unusual day, and they're easy to test without a browser. | M |
| 1.4 | **Scripted live test**: turn the iframe loader we use by hand into `dev/live-test.js` (paste into the console), with an option to keep storage between reloads. | Removes the setup steps from every test, and the storage-reset gotcha that caused a false failure while testing the Grades cache. | S |
| 1.5 | **Stale-while-revalidate for the other feeds**: notifications, messages, the Due tile and the next event get the same instant-paint-then-refresh treatment as Grades. | Same win as Grades: the menu feels instant after the first load. | S · **done 1.0.43** |

## 2. Settings and data

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 2.1 | **Options page parity**: All settings is missing the Pop-outs setting, the Profile menu editor, Customize courses and School schedule (they live only in the avatar menu). | The options page claims to have "everything". | M · **done 1.0.43** |
| 2.2 | **Export / import settings** as a JSON file: settings, menu layout and custom links, course overrides, school schedule. | Unpacked extensions lose storage if removed and re-added; a backup protects all the customizing. | S · **done 1.0.43** |
| 2.3 | **Sync across devices** with `chrome.storage.sync` for settings and layout (not caches). | Same setup on a school Chromebook and a home computer. Needs care with sync's size limits. | M |
| 2.4 | **Reset per feature** in Developer view: clear the grades cache, the trend history, the materials index or pop-out memory individually. | Easier testing and an escape hatch if one cache goes bad. | S |

## 3. Performance

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 3.1 | **Measure and trim CSS**: 18 stylesheets (~9,000 lines; `account-menu.css` alone is ~1,500) are injected on every page at `document_start`. Find unused rules with Chrome's Coverage tab. | Less to parse on every page load. | M |
| 3.2 | **Build the menu panel lazily**: create it on first open instead of at start, and only rebuild on open when the layout changed. | Faster page start; less work per open. | S |
| 3.3 | **Spread the materials index** over idle time (`requestIdleCallback`) instead of a burst of up to 60 requests. | Keeps the first minute after loading Schoology smooth. | S |

## 4. Features

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 4.1 | **Update notice**: after the extension is reloaded with a new version, a pop-out says "Updated to 1.0.N — what's new" linking to a short in-menu changelog. | Unpacked installs never tell you what changed. | S · **done 1.0.43** |
| 4.2 | **Grades detail**: tap a course in the Grades view to see its most recent graded items and category weights, still blurred until Show. | The view currently stops at the course total. | L |
| 4.3 | **Assignment countdown**: on assignment pages, "Due in 3 h 12 min" with the submission state (submitted / not yet) next to Submit. | The most-checked fact on that page. | M |
| 4.4 | **Pop-out for overdue work** once per day (respecting Important / Off). | Overdue items currently only show on home. | S |
| 4.5 | **School picker on first run**: choose the school's bell schedule instead of defaulting to Rustin, or import a schedule shared as a file. | Makes it usable beyond one school without editing bell times by hand. | M · **done 1.0.43** |
| 4.6 | **Mark notifications read** from the menu by opening the item through Schoology's own link in the background. | Known limitation: reading in the menu doesn't clear them. Only if it can be done without calling private write endpoints. | M |

## 5. Accessibility

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 5.1 | **Screen-reader pass on the account menu**: announce view changes ("Grades, 13 courses"), check focus moves into each slide-in view and returns on Back. | The menu grew a lot since the last full accessibility check. | M |
| 5.2 | **Automated contrast and ARIA audit** (axe in the live-test script) across light, dark, high contrast and every accent. | Catches regressions as themes and views are added. | S |
| 5.3 | **Keyboard path for tile customizing**: right-click / long-press has no keyboard equivalent (Shift+F10 or a menu key on the focused tile). | Settings → Profile menu covers it, but not from the tile itself. | S |

## 6. Docs and code health

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 6.1 | **Bring docs up to date**: CHANGELOG stops at 1.0.34; `ARCHITECTURE.md` is still the Phase 0 plan (no account menu, pop-outs, tour or menu editor); `TESTING.md` predates the menu. | The repo looks official; the docs should match it. | M · **done 1.0.43** |
| 6.2 | **Split `account-menu.js`** (~850 lines): move the catalog / layout / picker into `account-layout.js`. | Easier to change tiles without touching the panel code. | S |
| 6.3 | **README version badge** reads a fixed "1.0"; point it at the latest GitHub release or update it in `set-version.py`. | Small, but visible. | S · **done 1.0.43** |

## 7. Shipping

| # | Improvement | Why | Effort |
| --- | --- | --- | --- |
| 7.1 | **Package script** (`dev/package.py`) that zips only what ships (no `dev/`, `docs/`) and attaches it to a GitHub release. | One-step install file for anyone else. | S |
| 7.2 | **Chrome Web Store, unlisted** listing. | Automatic updates — the biggest gap of an unpacked install. Needs a privacy policy page and a developer account. | L |
| 7.3 | **Edge** works as-is; document it in the README. | Free extra reach. | S |

## Suggested order

1. ~~Quick wins: 1.2, 1.5, 2.2, 4.1, 6.3~~ — done in 1.0.43.
2. Protection: ~~1.1~~ (done), **1.3, 1.4** — so Schoology changes don't break things quietly.
3. Completeness: ~~2.1, 6.1~~ (done), **5.1**.
4. Bigger features: ~~4.5~~ (done), **4.3, 4.2**, then **7.1 → 7.2** when ready to share.
