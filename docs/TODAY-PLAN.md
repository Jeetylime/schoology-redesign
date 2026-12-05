# Plan: "Today" — a widget dashboard

Status: **built in 1.0.49.** Decisions taken: Today stays an overlay even
when it replaces Home; grades are blurred until Show; the 15 widgets below.
Extra-large is 4×1 (two rows tall on narrow screens).

## The idea

A new full-screen **Today** view built from Apple-style widgets: rounded
tiles in small, medium and large sizes that you can add, remove, resize and
rearrange. It's separate from the Home page, and one setting decides how it
appears:

- **Separate** (default): opens from the menu, a header button, `Alt+Shift+T`
  or search ("today"). It slides over the page and closes with Esc.
- **Replace Home**: `/home` shows Today instead of the Home dashboard, with a
  "Classic Home" link to get back.

## How it opens

| Where | What |
| --- | --- |
| Top bar | A "Today" pill next to the Day badge |
| Account menu | A tile / list entry (catalog key `today`) |
| Keyboard | `Alt+Shift+T`, editable like other shortcuts |
| Search | "Today", "Dashboard" |
| Home | When "Replace Home" is on |

It's an overlay page (`#sgyr-today`), outside Schoology's markup like the
menus: a frosted backdrop over the page, a 12-column grid centred at up to
1200 px, and a header with the date, Day N, a greeting and Edit.

## Widgets

Sizes follow iOS: **S** 1×1, **M** 2×1, **L** 2×2, and **XL** 4×2 where it
helps. Every widget is a card with a title, a coloured glyph, rich content and
a tap target.

| Widget | Sizes | Shows | Data (already read) |
| --- | --- | --- | --- |
| **Now / Next** | S M L | Current class with a progress ring and minutes left, next class; L adds the day timeline | schedule |
| **Due tonight** | S M L | A count ring, then items with times; tap to open | To-Do cache |
| **Missing work** | S M | A count and the items | Grade Report `Missing` (new parse) |
| **Up next** | M | The single most urgent item with a countdown | To-Do cache |
| **Week ahead** | L XL | Mon–Fri columns: Day, classes, what's due, days off | schedule + To-Do + calendar |
| **Grades** | S M L | Averages or per-course grades with trend arrows, blurred until Show | Grade Report |
| **Recent grades** | M L | Newly graded items (names; scores blurred) | Grade Report diff (new) |
| **Calendar** | M L | Next events | upcoming feed |
| **Notifications** | M L | Latest notifications | notifications feed |
| **Messages** | S M | Unread count, latest threads | messages feed |
| **Courses** | M L | Today's courses as tappable icon tiles | course directory + schedule |
| **School calendar** | S M | Next break or half day ("Winter break in 13 days") | built-in calendar |
| **Countdown** | S | Days to a date you pick (exam, break) | local |
| **Quick links** | S M | Your custom links, with icons | menu custom links |
| **Recent pages** | M | Recently opened pages and materials | recent list |

Defaults (first open): Now / Next (L), Due tonight (M), Week ahead (XL),
Grades (M), Calendar (M), School calendar (S), Messages (S).

## Editing (jiggle mode)

- **Edit** in the header (or a long press on a widget) makes widgets wiggle
  gently.
- **Remove** with a ✕ badge, **resize** from a size menu (S / M / L), and
  **move** by dragging, or by keyboard (pick up with Space, arrow keys, drop
  with Space).
- **＋ Add widget** opens a gallery sheet with a live preview of each widget
  and its sizes.
- **Done** saves. **Reset** returns to the defaults.
- The layout lives in kv `sgyrToday` as `[{ id, type, size, order, options }]`
  and is included in backups.

## Look

- Cards: 22 px radius, `surface-raised` with frosted glass, a soft
  shadow, 16 px gaps. Each widget has a tint taken from its glyph tone
  (`--tone`).
- Big numbers in large type with tabular figures; secondary text
  muted.
- Rings and bars like Apple's Activity and Battery widgets (pure SVG).
- Motion: widgets fade and rise in a staggered order on open; spring
  animations when rearranging; nothing moves with Reduce motion on.
- Light, dark and high contrast; every accent colour; responsive down to
  phone width (one column, sizes collapse to full width).

## Settings

In Redesign settings and All settings, a new **Today** section:

- Show Today as: **Separate** · **Replace Home**
- Open Today when Schoology opens: on / off (only when Separate)
- Show the Today button in the top bar: on / off

Plus **Edit widgets…** and **Reset layout**.

## Build steps

1. **Data layer** (`content/today-data.js`): one place widgets read from
   (schedule, To-Do, feeds, Grade Report, calendar), using the saved copies
   so widgets paint instantly. Add the Grade Report upgrade: Missing items
   and recent-grade changes.
2. **Shell** (`content/today.js`, `styles/today.css`): overlay, header, grid,
   open/close, focus handling, shortcut, menu entry, top-bar button.
3. **Widget framework**: a registry `{ type, title, sizes, render(size, data),
   href }`, size classes, a shared card component, and skeleton states.
4. **First widgets**: Now / Next, Due tonight, Week ahead, Grades,
   Calendar, School calendar, Messages.
5. **Edit mode**: wiggle, remove, resize, add gallery, drag and keyboard
   moves, persistence, reset.
6. **Remaining widgets**: Missing work, Recent grades, Up next, Courses,
   Notifications, Countdown, Quick links, Recent pages.
7. **Replace Home mode** and the settings, the tour step and backups.
8. **Polish and test**: live test of every widget size in light, dark and
   high contrast, narrow windows, keyboard-only use, reduced motion; docs.

Rough size: 2–3 sessions of work. Steps 1–4 give a usable Today view;
5–8 make it customisable and finished.

## Questions to settle before building

- Should Today replace Home as a **full page**, or stay an **overlay** even
  when it replaces Home (overlay is simpler and keeps Schoology's Home one
  click away)?
- Grades widget privacy: blurred by default like the menu, or a setting?
- Any widgets missing from the list you'd use daily?
