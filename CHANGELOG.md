# Changelog

All notable changes to Schoology Redesign. Versions are `1.0.N`, where *N* is
the commit number (set automatically by the pre-commit hook).

## 2026-12-03 — 1.0.15 to 1.0.34

### Added
- **Account menu** — your avatar opens one themed menu replacing Schoology's
  header icons: search field, pinned tiles, Profile & account, Settings,
  Customize courses and School schedule.
- **In-menu views** that slide in place: Search, Notifications, Messages,
  Profile & account, Redesign settings and a hidden Developer view.
- **Pinned tiles** — right-click or long-press to show Grades, Groups,
  Resources, Courses or any course; the Calendar tile shows your next event.
- **Unread chips** on the avatar for notifications and messages.
- **Pop-outs** beside the avatar: class ending, day greeting / delay days,
  due tonight, new assignments, grades posted, setting changes, copied links;
  All / Important / Off setting.
- **Day rotation** (Day 1–5) with a header badge, days off, 2-Hour Delay and
  Half-Day schedules, and Rustin High School bell times by default.
- **Now / Next** cards and a day timeline on home.
- **Course materials search** and recently opened pages in search.
- **Colour themes** — 14 accents and 6 backgrounds, contrast-checked.
- **Calendar export** of your classes (`.ics`).
- **Welcome tour** on first run.
- Light / dark toggle in the menu; version numbers tied to commits.

### Changed
- Display settings became **Redesign settings**, inside the account menu
  (the floating button is gone).
- Off-day courses are dimmed with a grey icon tile instead of a "Today" tag.

### Fixed
- Overdue counting for work whose real due date is still ahead.
- Icon flash on load; the menu anchors to the window's right edge.
- Many layout, contrast and focus fixes from two full smoke tests.

## 2026-12-02

### Added
- Simpler course names with real period labels and "Advanced Placement" under
  the name; hide courses and edit period labels (**Customize courses**).
- A unique subject icon and colour per course, and a large icon tile on course
  pages.
- Full-width course pages; themed Notifications, Messages, Apps, profile and
  Grades dropdowns.

### Fixed
- Broken menus, layout glitches and dark-mode contrast; materials alignment.

## 2026-12-01 — first release

- Chrome extension (Manifest V3): home dashboard, search palette, header
  Courses / Groups menus with subject icons, light / dark / high-contrast
  themes, reading settings, keyboard shortcuts and quick display settings.
