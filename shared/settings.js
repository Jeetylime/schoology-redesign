/*
 * Redesign for Schoology — shared settings schema, validation, storage and
 * keyboard-shortcut helpers.
 *
 * Loaded by: content scripts, popup, options page and the service worker
 * (via importScripts). It must not touch the DOM.
 */
(() => {
  'use strict';

  const root = globalThis;
  const SGYR = (root.SGYR = root.SGYR || {});
  if (SGYR.settingsStore) return;

  const STORAGE_KEY = 'sgyrSettings';
  const SCHEMA_VERSION = 1;

  /* ------------------------------------------------------------------ */
  /* Keyboard shortcut actions                                           */
  /* ------------------------------------------------------------------ */

  // "Mod" means Command on macOS and Control everywhere else.
  // Defaults avoid browser-reserved combinations and single-key shortcuts.
  const SHORTCUT_ACTIONS = Object.freeze([
    { id: 'palette', label: 'Open the command palette', defaultCombo: 'Mod+KeyK' },
    { id: 'home', label: 'Go to Home', defaultCombo: 'Alt+Shift+Digit1', url: '/home' },
    { id: 'courses', label: 'Go to My Courses', defaultCombo: 'Alt+Shift+Digit2', url: '/courses' },
    { id: 'grades', label: 'Go to Grade Report', defaultCombo: 'Alt+Shift+Digit3', url: '/grades/grades' },
    { id: 'calendar', label: 'Go to Calendar', defaultCombo: 'Alt+Shift+Digit4', url: '/calendar' },
    { id: 'messages', label: 'Go to Messages', defaultCombo: 'Alt+Shift+Digit5', url: '/messages' },
    { id: 'toggleTheme', label: 'Switch between light and dark theme', defaultCombo: 'Alt+Shift+KeyD' },
    { id: 'help', label: 'Show keyboard shortcuts', defaultCombo: 'Alt+Shift+Slash' },
    { id: 'today', label: 'Open Today', defaultCombo: 'Alt+Shift+KeyT' },
    { id: 'notes', label: 'Open Quick Notes', defaultCombo: 'Alt+Shift+KeyN' },
    { id: 'planner', label: 'Open the week planner', defaultCombo: 'Alt+Shift+KeyW' },
    { id: 'focus', label: 'Turn focus mode on or off', defaultCombo: 'Alt+Shift+KeyF' }
  ]);

  /* ------------------------------------------------------------------ */
  /* Settings schema                                                     */
  /* ------------------------------------------------------------------ */

  const TEXT_SCALE_STEPS = Object.freeze([1, 1.125, 1.25, 1.375, 1.5, 1.625, 1.75]);

  const SCHEMA = Object.freeze({
    enabled: { type: 'boolean', default: true },
    theme: { type: 'enum', values: ['system', 'light', 'dark', 'contrast'], default: 'system' },
    // Theme to return to when high contrast is switched off.
    baseTheme: { type: 'enum', values: ['system', 'light', 'dark'], default: 'system' },
    // Colour themes (styles/color-themes.css). High contrast ignores them.
    accentColor: { type: 'enum', values: ['indigo',  'blue',  'sky',  'teal',  'green',  'lime',  'amber',  'orange',  'red',  'rose',  'pink',  'purple',  'violet',  'slate'], default: 'indigo' },
    // Combined colour + subtle UI personality themes (styles/design-themes.css).
    designTheme: { type: 'enum', values: ['default', 'glass', 'editorial', 'terminal', 'brutalist', 'blossom', 'cyber', 'nordic'], default: 'default' },
    surfaceStyle: { type: 'enum', values: ['default', 'neutral', 'warm', 'slate', 'midnight', 'black'], default: 'default' },
    // Minimal mode's accent (macOS system colors); design themes, accent
    // colors and backgrounds above apply only outside Minimal.
    macAccent: { type: 'enum', values: ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'graphite'], default: 'blue' },
    textScale: { type: 'number', min: 1, max: 1.75, default: 1 },
    lineHeight: { type: 'enum', values: ['standard', 'relaxed', 'loose'], default: 'standard' },
    letterSpacing: { type: 'enum', values: ['normal', 'wide', 'wider'], default: 'normal' },
    font: { type: 'enum', values: ['standard', 'readable', 'dyslexic'], default: 'standard' },
    readingWidth: { type: 'enum', values: ['narrow', 'standard', 'wide', 'full'], default: 'standard' },
    density: { type: 'enum', values: ['comfortable', 'standard', 'compact'], default: 'standard' },
    // Course, assignment and material pages use the whole window width.
    wideCourses: { type: 'boolean', default: true },
    // Show the last saved view of a course page while it loads
    // (content/instant-pages.js).
    instantPages: { type: 'boolean', default: true },
    // Optional read-only local sync of official grades from ps.wcasd.net.
    powerschoolSync: { type: 'boolean', default: false },
    // Hide header links that are also in the account menu.
    hideHeaderGrades: { type: 'boolean', default: false },
    hideHeaderResources: { type: 'boolean', default: false },
    // Pop-outs beside the account menu (content/island.js).
    popouts: { type: 'enum', values: ['all', 'important', 'off'], default: 'all' },
    // Feature pack (content/features.js): class timer in the tab title, the
    // toolbar badge, and optional desktop reminders (the popup asks for the
    // alarms / notifications permissions when these are turned on).
    tabTimer: { type: 'boolean', default: true },
    // A pop-out when Recent Activity has posts you haven't seen on Home.
    feedAlerts: { type: 'boolean', default: true },
    toolbarBadge: { type: 'boolean', default: true },
    reminders: { type: 'boolean', default: false },
    reminderTime: { type: 'enum', values: ['15:00', '16:00', '17:00', '18:00', '19:00', '20:00', '21:00'], default: '20:00' },
    // Desktop notifications (content/desktop-notify.js → service worker).
    // Turned on from the toolbar popup, which asks for the permission.
    desktopNotify: { type: 'boolean', default: false },
    notifyAlerts: { type: 'boolean', default: true },
    notifyPosts: { type: 'boolean', default: true },
    notifyMessages: { type: 'boolean', default: true },
    notifyPopouts: { type: 'boolean', default: true },
    // Today widget dashboard (content/today.js): completely off, its own
    // view, or shown in place of Home; top-bar button; open on start.
    todayMode: { type: 'enum', values: ['off', 'separate', 'home'], default: 'separate' },
    // Performance profile: 'auto' picks 'lite' on low-powered devices (school
    // Chromebooks); 'lite' drops blur, shadows and decorative animation and
    // does less background work (see isLite / deviceIsLowEnd).
    // 'lite' is shown as "Balanced"; 'minimal' is a small, Mac-style
    // workspace: a menu bar that controls Schoology, light/dark and a few
    // system accent colors, no Today/pop-outs/tour. Minimal is not "lite":
    // it keeps full effects (frosted menu bar and menus).
    performance: { type: 'enum', values: ['auto', 'full', 'lite', 'minimal'], default: 'auto' },
    todayButton: { type: 'boolean', default: true },
    notesButton: { type: 'boolean', default: true },
    todayOnOpen: { type: 'boolean', default: false },
    responsiveNav: { type: 'boolean', default: true },
    reduceMotion: { type: 'boolean', default: false },
    enhancedFocus: { type: 'boolean', default: false },
    shortcutsEnabled: { type: 'boolean', default: true },
    shortcuts: { type: 'shortcuts' },
    // Per-course display preferences, keyed by Schoology course (section) id:
    // { hidden: true } hides it from the Courses menu and course lists;
    // { period: "…" } replaces the automatic period label.
    courseOverrides: { type: 'courseMap' },
    // School day rotation (Day 1–5) and bell times, for the Day badge and
    // the Now / Next strip. anchorDate was Day anchorDay; the day goes up by
    // one each school day (weekdays not listed in noSchool).
    schoolSchedule: { type: 'schedule' },
    debug: { type: 'boolean', default: false }
  });

  // Human-readable labels shared by the popup and the options page.
  const LABELS = Object.freeze({
    theme: { system: 'System', light: 'Light', dark: 'Dark', contrast: 'High contrast' },
    accentColor: { indigo: 'Indigo', blue: 'Blue', sky: 'Sky', teal: 'Teal', green: 'Green', lime: 'Lime', amber: 'Amber', orange: 'Orange', red: 'Red', rose: 'Rose', pink: 'Pink', purple: 'Purple', violet: 'Violet', slate: 'Slate' },
    designTheme: { default: 'Classic', glass: 'Frosted Glass', editorial: 'Warm Editorial', terminal: 'Developer Mono', brutalist: 'Neo-Brutalist', blossom: 'Soft Blossom', cyber: 'Midnight Neon', nordic: 'Nordic Calm' },
    surfaceStyle: { default: 'Default', neutral: 'Neutral gray', warm: 'Warm', slate: 'Slate blue', midnight: 'Midnight (dark)', black: 'True black (dark)' },
    lineHeight: { standard: 'Standard', relaxed: 'Relaxed', loose: 'Loose' },
    letterSpacing: { normal: 'Normal', wide: 'Wide', wider: 'Widest (WCAG text spacing)' },
    font: { standard: 'Standard', readable: 'Readable (Atkinson Hyperlegible)', dyslexic: 'Dyslexia-friendly (OpenDyslexic)' },
    readingWidth: { narrow: 'Narrow (about 60 characters)', standard: 'Standard (about 72 characters)', wide: 'Wide (about 90 characters)', full: 'Full width' },
    density: { comfortable: 'Comfortable', standard: 'Standard', compact: 'Compact' }
  });

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function nearestStep(n) {
    let best = TEXT_SCALE_STEPS[0];
    for (const step of TEXT_SCALE_STEPS) {
      if (Math.abs(step - n) < Math.abs(best - n)) best = step;
    }
    return best;
  }

  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const [key, def] of Object.entries(SCHEMA)) {
      const value = src[key];
      switch (def.type) {
        case 'boolean':
          out[key] = typeof value === 'boolean' ? value : def.default;
          break;
        case 'enum':
          out[key] = def.values.includes(value) ? value : def.default;
          break;
        case 'number':
          out[key] = typeof value === 'number' && Number.isFinite(value)
            ? nearestStep(clamp(value, def.min, def.max))
            : def.default;
          break;
        case 'shortcuts':
          out[key] = normalizeShortcuts(value);
          break;
        case 'courseMap':
          out[key] = normalizeCourseMap(value);
          break;
        case 'schedule':
          out[key] = normalizeSchedule(value);
          break;
        default:
          break;
      }
    }
    out.version = SCHEMA_VERSION;
    return out;
  }

  function normalizeCourseMap(value) {
    const out = {};
    if (!value || typeof value !== 'object') return out;
    for (const [id, pref] of Object.entries(value)) {
      if (!/^\d{1,20}$/.test(id) || !pref || typeof pref !== 'object') continue;
      const entry = {};
      if (pref.hidden === true) entry.hidden = true;
      if (typeof pref.period === 'string' && pref.period.trim()) entry.period = pref.period.trim().slice(0, 60);
      if (typeof pref.short === 'string' && pref.short.trim()) entry.short = pref.short.trim().slice(0, 24);
      if (Object.keys(entry).length) out[id] = entry;
    }
    return out;
  }

  // Rustin High School bell schedule (rhs.wcasd.net/our-school/bell-schedule,
  // December 2026). "LL" is the Golden Knight Block (Lunch & Learn) between
  // Periods 4 and 5. Regular times are the editable default; the delay and
  // half-day presets apply to the days you mark them for.
  const b = (id, start, end) => Object.freeze({ id, start, end });
  const BELL_PRESETS = Object.freeze({
    regular: Object.freeze([
      b('1', '07:30', '08:17'), b('2', '08:21', '09:03'), b('3', '09:07', '09:49'), b('4', '09:53', '10:35'),
      b('LL', '10:39', '11:09'),
      b('5', '11:13', '11:55'), b('6', '11:59', '12:41'), b('7', '12:45', '13:27'), b('8', '13:31', '14:15')
    ]),
    delay: Object.freeze([
      b('1', '09:30', '10:05'), b('2', '10:09', '10:41'), b('3', '10:45', '11:17'), b('4', '11:21', '11:52'),
      b('5', '11:56', '12:27'), b('6', '12:31', '13:02'), b('7', '13:06', '13:37'), b('8', '13:41', '14:15')
    ]),
    half: Object.freeze([
      b('1', '07:30', '07:56'), b('2', '08:00', '08:22'), b('3', '08:26', '08:48'), b('4', '08:52', '09:14'),
      b('5', '09:18', '09:40'), b('6', '09:44', '10:06'), b('7', '10:10', '10:32'), b('8', '10:36', '11:02')
    ])
  });
  // 'regular' is stored only to override a built-in half or delay day.
  const SPECIAL_KINDS = ['delay', 'half', 'regular'];

  // School-year calendars for built-in schools: days with no school for
  // students and half-day dismissals. Weekends are never listed. Between
  // `first` and `last` these are exact; before `first` (from July) and after
  // `last` (through August) it's summer. Source: WCASD district calendar
  // 2026–27 (wcasd.net/our-district/district-calendars). Elementary- and
  // middle-school-only days are left out.
  const RUSTIN_2026_27 = Object.freeze({
    year: '2026–27',
    first: '2026-08-31',
    last: '2027-06-11',
    off: Object.freeze({
      '2026-08-24': 'Teacher inservice', '2026-08-25': 'Teacher inservice', '2026-08-26': 'Teacher inservice', '2026-08-27': 'Teacher inservice',
      '2026-09-07': 'Closed', '2026-09-21': 'Closed', '2026-10-12': 'Inservice', '2026-11-03': 'Inservice',
      '2026-11-25': 'Conferences', '2026-11-26': 'Thanksgiving break', '2026-11-27': 'Thanksgiving break',
      '2026-12-24': 'Winter break', '2026-12-25': 'Winter break', '2026-12-28': 'Winter break', '2026-12-29': 'Winter break',
      '2026-12-30': 'Winter break', '2026-12-31': 'Winter break', '2027-01-01': 'Winter break',
      '2027-01-18': 'Closed', '2027-02-15': 'Closed', '2027-03-09': 'Closed',
      '2027-03-25': 'Spring break', '2027-03-26': 'Spring break', '2027-03-29': 'Spring break',
      '2027-04-19': 'Inservice', '2027-05-18': 'Inservice', '2027-05-31': 'Memorial Day', '2027-06-18': 'Closed'
    }),
    half: Object.freeze(['2026-09-04', '2026-12-23', '2027-01-15', '2027-02-12', '2027-03-24', '2027-06-09', '2027-06-10', '2027-06-11'])
  });

  // Schools with built-in bell schedules, offered by the welcome tour and
  // All settings: Rustin, plus community schools that other students
  // submitted (shared/community-schools.js, generated from schools/*.json
  // and shipped with each update). 'other' keeps whatever times you set
  // yourself and has no built-in delay / half-day presets.
  const deepFreeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(deepFreeze); Object.freeze(o); } return o; };
  const SCHOOL_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+){0,8}$/;
  function communityEntry(c) {
    if (!c || !SCHOOL_ID_RE.test(c.id) || c.id === 'rustin' || c.id === 'other' || !c.bells || !Array.isArray(c.bells.regular)) return null;
    const presets = { regular: c.bells.regular };
    if (Array.isArray(c.bells.delay)) presets.delay = c.bells.delay;
    if (Array.isArray(c.bells.half)) presets.half = c.bells.half;
    return deepFreeze({
      id: c.id, name: String(c.name || ''), district: String(c.district || ''), place: String(c.place || ''),
      website: c.website || '', community: true, cycle: Number.isInteger(c.cycle) ? c.cycle : 1,
      anchor: c.anchor || null, presets, calendars: Array.isArray(c.calendars) ? c.calendars : []
    });
  }
  const SCHOOLS = Object.freeze(Object.assign({
    rustin: Object.freeze({ id: 'rustin', name: 'Bayard Rustin High School', district: 'West Chester Area SD', place: 'West Chester, PA', cycle: 5, anchor: Object.freeze({ date: '2026-12-03', day: 2 }), presets: BELL_PRESETS, calendars: Object.freeze([RUSTIN_2026_27]) })
  }, Object.fromEntries((Array.isArray(SGYR.communitySchools) ? SGYR.communitySchools : []).map(communityEntry).filter(Boolean).map((c) => [c.id, c]))));
  const SCHOOL_IDS = [...Object.keys(SCHOOLS), 'other'];

  /**
   * What a built-in school calendar says about a date ('YYYY-MM-DD'):
   * { off: true, reason } | { kind: 'half' | 'delay' } | null (nothing known).
   */
  function calendarDay(school, key) {
    const known = SCHOOLS[school || 'rustin'];
    if (!known || !known.calendars) return null;
    for (const cal of known.calendars) {
      const summerStart = cal.first.slice(0, 4) + '-07-01';
      const summerEnd = cal.last.slice(0, 4) + '-08-31';
      if (key < summerStart || key > summerEnd) continue;
      if (key < cal.first || key > cal.last) return { off: true, reason: 'Summer break' };
      if (cal.off[key]) return { off: true, reason: cal.off[key] };
      if (cal.half.includes(key)) return { kind: 'half' };
      return null;
    }
    return null;
  }

  /**
   * Does a built-in calendar cover this date (its school year plus summer)?
   * true when the school has no calendar at all (nothing to go beyond).
   */
  function calendarCovers(school, key) {
    const known = SCHOOLS[school || 'rustin'];
    if (!known || !known.calendars || !known.calendars.length) return true;
    return known.calendars.some((cal) => key >= cal.first.slice(0, 4) + '-07-01' && key <= cal.last.slice(0, 4) + '-08-31');
  }

  /** Bell presets for a school id: { regular, delay, half } or null. */
  function presetsFor(school) {
    const known = SCHOOLS[school || 'rustin'];
    return known ? known.presets : null;
  }

  const SCHEDULE_DEFAULT = Object.freeze({ school: '', schoolOn: [], anchorDate: '2026-12-03', anchorDay: 2, cycle: 5, noSchool: [], special: {}, bells: BELL_PRESETS.regular });
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

  function normalizeSchedule(value) {
    const v = value && typeof value === 'object' ? value : {};
    const out = {
      // '' = not chosen yet (treated as the first built-in school until the
      // first visit picks one from the Schoology site: content/schedule.js).
      // A school that's no longer listed (a community school removed in an
      // update) keeps your times as "not listed".
      school: SCHOOL_IDS.includes(v.school) ? v.school : (typeof v.school === 'string' && SCHOOL_ID_RE.test(v.school) ? 'other' : ''),
      anchorDate: DATE_RE.test(v.anchorDate) ? v.anchorDate : SCHEDULE_DEFAULT.anchorDate,
      anchorDay: Number.isInteger(v.anchorDay) && v.anchorDay >= 1 && v.anchorDay <= 10 ? v.anchorDay : SCHEDULE_DEFAULT.anchorDay,
      // 1 = no rotation (the same classes every day).
      cycle: Number.isInteger(v.cycle) && v.cycle >= 1 && v.cycle <= 10 ? v.cycle : SCHEDULE_DEFAULT.cycle,
      noSchool: Array.isArray(v.noSchool) ? [...new Set(v.noSchool.filter((d) => DATE_RE.test(d)))].sort().slice(-400) : [],
      // Built-in days off you've marked as school after all (make-up days).
      schoolOn: Array.isArray(v.schoolOn) ? [...new Set(v.schoolOn.filter((d) => DATE_RE.test(d)))].sort().slice(-200) : [],
      special: {},
      bells: []
    };
    // Days on the 2-hour delay or half-day schedule: { 'YYYY-MM-DD': 'delay' | 'half' }.
    if (v.special && typeof v.special === 'object') {
      for (const [date, kind] of Object.entries(v.special).sort().slice(-200)) {
        if (DATE_RE.test(date) && SPECIAL_KINDS.includes(kind)) out.special[date] = kind;
      }
    }
    if (Array.isArray(v.bells)) {
      for (const b of v.bells.slice(0, 20)) {
        if (!b || typeof b !== 'object') continue;
        const id = typeof b.id === 'string' ? b.id.slice(0, 8) : '';
        if (!/^(\d{1,2}|LL)$/.test(id) || !TIME_RE.test(b.start) || !TIME_RE.test(b.end) || b.end <= b.start) continue;
        out.bells.push({ id, start: b.start, end: b.end });
      }
      out.bells.sort((a, b) => a.start.localeCompare(b.start));
    }
    // No bell times saved (or all cleared): a built-in school's regular
    // schedule. Other schools stay empty until you enter your own times.
    if (!out.bells.length && out.school !== 'other') out.bells = SCHOOLS[out.school || 'rustin'].presets.regular.map((x) => Object.assign({}, x));
    if (out.anchorDay > out.cycle) out.anchorDay = 1;
    return out;
  }

  function defaults() {
    return normalize({});
  }

  /* ------------------------------------------------------------------ */
  /* Shortcut combos                                                     */
  /* ------------------------------------------------------------------ */

  const MODIFIER_ORDER = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Meta'];
  const CODE_PATTERN = /^(Key[A-Z]|Digit[0-9]|Slash|Period|Comma|Semicolon|Quote|BracketLeft|BracketRight|Backslash|Minus|Equal|Backquote)$/;

  const CODE_LABELS = {
    Slash: '/', Period: '.', Comma: ',', Semicolon: ';', Quote: "'",
    BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-',
    Equal: '=', Backquote: '`'
  };

  const CODE_SPOKEN = {
    Slash: 'Slash', Period: 'Period', Comma: 'Comma', Semicolon: 'Semicolon',
    Quote: 'Quote', BracketLeft: 'Left bracket', BracketRight: 'Right bracket',
    Backslash: 'Backslash', Minus: 'Minus', Equal: 'Equals', Backquote: 'Backtick'
  };

  // Browser/editor shortcuts the extension must never take over.
  const RESERVED = new Set([
    'Mod+KeyT', 'Mod+KeyW', 'Mod+KeyN', 'Mod+KeyL', 'Mod+KeyR', 'Mod+KeyQ',
    'Mod+KeyD', 'Mod+KeyF', 'Mod+KeyG', 'Mod+KeyP', 'Mod+KeyS', 'Mod+KeyH',
    'Mod+KeyJ', 'Mod+KeyO', 'Mod+KeyU', 'Mod+KeyE', 'Mod+KeyC', 'Mod+KeyV',
    'Mod+KeyX', 'Mod+KeyA', 'Mod+KeyZ', 'Mod+KeyY', 'Mod+KeyB', 'Mod+KeyI',
    'Mod+KeyM', 'Mod+Equal', 'Mod+Minus', 'Mod+Digit0',
    'Mod+Shift+KeyT', 'Mod+Shift+KeyN', 'Mod+Shift+KeyW', 'Mod+Shift+KeyI',
    'Mod+Shift+KeyJ', 'Mod+Shift+KeyC', 'Mod+Shift+KeyB', 'Mod+Shift+KeyZ',
    'Mod+Shift+KeyO', 'Mod+Shift+KeyM', 'Mod+Shift+KeyQ', 'Mod+Shift+KeyR',
    'Mod+Shift+KeyA', 'Mod+Shift+KeyD', 'Mod+Shift+KeyF',
    'Alt+KeyF', 'Alt+KeyE', 'Alt+KeyD'
  ]);
  for (let i = 1; i <= 9; i += 1) RESERVED.add('Mod+Digit' + i);

  // Shortcuts used by operating systems (ChromeOS, Windows) — allowed but warned.
  const OS_WARN = new Set([
    'Alt+Shift+KeyM', 'Alt+Shift+KeyN', 'Alt+Shift+KeyS', 'Alt+Shift+KeyL',
    'Alt+Shift+KeyT', 'Alt+Shift+KeyB', 'Alt+Shift+KeyI', 'Alt+Shift+KeyA'
  ]);

  function isMac() {
    try {
      const nav = root.navigator;
      if (!nav) return false;
      if (nav.userAgentData && nav.userAgentData.platform) {
        return /mac/i.test(nav.userAgentData.platform);
      }
      return /Mac|iPhone|iPad/.test(nav.platform || nav.userAgent || '');
    } catch (err) {
      return false;
    }
  }

  function parseCombo(combo) {
    if (typeof combo !== 'string' || !combo) return null;
    const parts = combo.split('+');
    const code = parts.pop();
    const mods = new Set(parts);
    for (const m of mods) if (!MODIFIER_ORDER.includes(m)) return null;
    if (!CODE_PATTERN.test(code)) return null;
    return { mods, code };
  }

  function canonicalCombo(combo) {
    const parsed = parseCombo(combo);
    if (!parsed) return '';
    const mods = MODIFIER_ORDER.filter((m) => parsed.mods.has(m));
    return [...mods, parsed.code].join('+');
  }

  function isValidCombo(combo) {
    const parsed = parseCombo(combo);
    if (!parsed) return false;
    // Require a non-Shift modifier: no single-character shortcuts (WCAG 2.1.4).
    return parsed.mods.has('Mod') || parsed.mods.has('Ctrl') || parsed.mods.has('Alt') || parsed.mods.has('Meta');
  }

  /** Returns { level: 'error'|'warning'|'', message } for a combo. */
  function comboProblem(combo) {
    const c = canonicalCombo(combo);
    if (!c || !isValidCombo(c)) {
      return { level: 'error', message: 'Use at least one of Ctrl, Alt or ' + (isMac() ? 'Command' : 'Windows') + ' together with a letter, number or punctuation key.' };
    }
    // Ctrl is checked like Command/Mod: on macOS Ctrl+letter often means
    // something in text editing or the OS, and on other systems it is Mod.
    if (RESERVED.has(c) || RESERVED.has(canonicalCombo(c.replace(/(^|\+)Ctrl(\+|$)/, '$1Mod$2')))) {
      return { level: 'error', message: 'That shortcut belongs to the browser or text editing. Choose a different one.' };
    }
    if (OS_WARN.has(c)) {
      return { level: 'warning', message: 'Some operating systems (for example ChromeOS) already use this shortcut.' };
    }
    return { level: '', message: '' };
  }

  function normalizeShortcuts(value) {
    const src = value && typeof value === 'object' ? value : {};
    const out = {};
    const used = new Set();
    for (const action of SHORTCUT_ACTIONS) {
      let combo = src[action.id];
      if (combo === '') {
        out[action.id] = '';
        continue;
      }
      combo = typeof combo === 'string' ? canonicalCombo(combo) : '';
      if (!combo || comboProblem(combo).level === 'error') combo = action.defaultCombo;
      if (used.has(combo)) combo = '';
      if (combo) used.add(combo);
      out[action.id] = combo;
    }
    return out;
  }

  function eventToCombo(event) {
    if (!event || !event.code) return '';
    if (/^(Shift|Control|Alt|Meta|OS)(Left|Right)?$/.test(event.code)) return '';
    const mods = [];
    const mac = isMac();
    if (mac) {
      if (event.metaKey) mods.push('Mod');
      if (event.ctrlKey) mods.push('Ctrl');
    } else {
      if (event.ctrlKey) mods.push('Mod');
      if (event.metaKey) mods.push('Meta');
    }
    if (event.altKey) mods.push('Alt');
    if (event.shiftKey) mods.push('Shift');
    return canonicalCombo([...mods, event.code].join('+'));
  }

  function codeLabel(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    return CODE_LABELS[code] || code;
  }

  /** Visual key caps, e.g. ['⌘', 'K'] or ['Ctrl', 'K']. */
  function comboKeys(combo) {
    const parsed = parseCombo(combo);
    if (!parsed) return [];
    const mac = isMac();
    const names = mac
      ? { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Meta: '⌘' }
      : { Mod: 'Ctrl', Ctrl: 'Ctrl', Alt: 'Alt', Shift: 'Shift', Meta: 'Win' };
    const keys = MODIFIER_ORDER.filter((m) => parsed.mods.has(m)).map((m) => names[m]);
    keys.push(codeLabel(parsed.code));
    return keys;
  }

  function comboText(combo) {
    const keys = comboKeys(combo);
    return isMac() ? keys.join('') : keys.join('+');
  }

  /** Words a screen reader can say, e.g. "Command K". */
  function comboSpoken(combo) {
    const parsed = parseCombo(combo);
    if (!parsed) return '';
    const mac = isMac();
    const names = mac
      ? { Mod: 'Command', Ctrl: 'Control', Alt: 'Option', Shift: 'Shift', Meta: 'Command' }
      : { Mod: 'Control', Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift', Meta: 'Windows' };
    const words = MODIFIER_ORDER.filter((m) => parsed.mods.has(m)).map((m) => names[m]);
    const code = parsed.code;
    words.push(/^Key|^Digit/.test(code) ? codeLabel(code) : (CODE_SPOKEN[code] || code));
    return words.join(' ');
  }

  /** Value for the aria-keyshortcuts attribute, e.g. "Control+K". */
  function comboAria(combo) {
    const parsed = parseCombo(combo);
    if (!parsed) return '';
    const mac = isMac();
    const names = { Mod: mac ? 'Meta' : 'Control', Ctrl: 'Control', Alt: 'Alt', Shift: 'Shift', Meta: 'Meta' };
    const keys = MODIFIER_ORDER.filter((m) => parsed.mods.has(m)).map((m) => names[m]);
    keys.push(codeLabel(parsed.code));
    return keys.join('+');
  }

  /* ------------------------------------------------------------------ */
  /* Storage                                                             */
  /* ------------------------------------------------------------------ */

  function area() {
    const storage = root.chrome && root.chrome.storage;
    return storage ? storage.local : null;
  }

  async function load() {
    const local = area();
    if (!local) return defaults();
    try {
      const result = await local.get(STORAGE_KEY);
      return normalize(result ? result[STORAGE_KEY] : undefined);
    } catch (err) {
      return defaults();
    }
  }

  // Saves run one at a time: each reads the latest stored value, so quick
  // successive edits (e.g. two course switches) never overwrite each other.
  let queue = Promise.resolve();

  function save(partial) {
    const run = queue.then(() => saveNow(partial));
    queue = run.catch(() => {});
    return run;
  }

  async function saveNow(partial) {
    const local = area();
    const current = await load();
    const patch = partial && typeof partial === 'object' ? partial : {};
    const merged = Object.assign({}, current, patch);
    if (patch.shortcuts) merged.shortcuts = Object.assign({}, current.shortcuts, patch.shortcuts);
    if (patch.schoolSchedule) merged.schoolSchedule = Object.assign({}, current.schoolSchedule, patch.schoolSchedule);
    // courseOverrides patches are per course; null removes a course's entry.
    if (patch.courseOverrides) {
      const map = Object.assign({}, current.courseOverrides);
      for (const [id, pref] of Object.entries(patch.courseOverrides)) {
        if (pref === null) delete map[id];
        else map[id] = Object.assign({}, map[id], pref);
      }
      merged.courseOverrides = map;
    }
    const next = normalize(merged);
    if (local) await local.set({ [STORAGE_KEY]: next });
    return next;
  }

  function reset() {
    const run = queue.then(resetNow);
    queue = run.catch(() => {});
    return run;
  }

  async function resetNow() {
    const local = area();
    const current = await load();
    // Resetting keeps the redesign switched on/off as the user left it, and
    // keeps your own data — hidden courses, period labels and the school
    // schedule — which are edited elsewhere and aren't "settings" to reset.
    const next = normalize({ enabled: current.enabled, courseOverrides: current.courseOverrides, schoolSchedule: current.schoolSchedule });
    if (local) await local.set({ [STORAGE_KEY]: next });
    return next;
  }

  function onChange(callback) {
    const events = root.chrome && root.chrome.storage && root.chrome.storage.onChanged;
    if (!events) return () => {};
    const listener = (changes, areaName) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      callback(normalize(changes[STORAGE_KEY].newValue), normalize(changes[STORAGE_KEY].oldValue));
    };
    events.addListener(listener);
    return () => {
      try { events.removeListener(listener); } catch (err) { /* context gone */ }
    };
  }

  /** Small key/value helper for non-settings data (UI state, discovered courses). */
  const kvCache = new Map();
  // JSON of the value this context last wrote per key: a set() with the same
  // value is skipped. Every storage write is copied to every open Schoology
  // tab (storage.onChanged), so repeat writes of big caches cost everywhere.
  const kvWritten = new Map();
  const kvReads = new Map();
  const MISSING = Symbol('missing');
  let kvWatching = false;

  function ensureKvWatch() {
    if (kvWatching) return;
    const events = root.chrome && root.chrome.storage && root.chrome.storage.onChanged;
    if (!events) return;
    kvWatching = true;
    try {
      events.addListener((changes, areaName) => {
        if (areaName !== 'local') return;
        for (const [key, change] of Object.entries(changes)) {
          // Saved pages (instant course pages) are large and read only once.
          if (key === STORAGE_KEY || key.startsWith('sgyrSnap')) continue;
          if ('newValue' in change) kvCache.set(key, change.newValue);
          else kvCache.set(key, MISSING);
          // Our own write echoes back here; anything else (another tab) means
          // the next set() must write even if it matches what we wrote last.
          if (kvWritten.has(key)) {
            let json = null;
            try { json = 'newValue' in change ? JSON.stringify(change.newValue) : null; } catch (err) { json = null; }
            if (json !== kvWritten.get(key)) kvWritten.delete(key);
          }
        }
      });
    } catch (err) { /* context gone */ }
  }

  const kv = {
    /** Read keys into memory in one storage call. Keys already in memory are kept (they may be newer). */
    async prefetch(keys) {
      const local = area();
      if (!local || !Array.isArray(keys) || !keys.length) return;
      ensureKvWatch();
      const wanted = keys.filter((key) => !kvCache.has(key));
      if (!wanted.length) return;
      try {
        const result = await local.get(wanted);
        for (const key of wanted) {
          if (kvCache.has(key)) continue;
          kvCache.set(key, result && key in result ? result[key] : MISSING);
        }
      } catch (err) { /* ignore */ }
    },
    /** True when get(key) will answer from memory, without a storage read. */
    has(key) {
      return kvCache.has(key);
    },
    async get(key, fallback) {
      ensureKvWatch();
      if (kvCache.has(key)) {
        const hit = kvCache.get(key);
        return hit === MISSING ? fallback : hit;
      }
      const local = area();
      if (!local) return fallback;
      // Concurrent first reads of one key share one storage call.
      let read = kvReads.get(key);
      if (!read) {
        read = local.get(key).then((result) => {
          if (!kvCache.has(key)) kvCache.set(key, result && key in result ? result[key] : MISSING);
        }).catch(() => {}).finally(() => kvReads.delete(key));
        kvReads.set(key, read);
      }
      await read;
      const hit = kvCache.has(key) ? kvCache.get(key) : MISSING;
      return hit === MISSING ? fallback : hit;
    },
    async set(key, value) {
      ensureKvWatch();
      kvCache.set(key, value);
      let json = null;
      try { json = JSON.stringify(value); } catch (err) { json = null; }
      if (json !== null && kvWritten.get(key) === json) return;
      const local = area();
      if (!local) return;
      if (json !== null) kvWritten.set(key, json);
      try { await local.set({ [key]: value }); } catch (err) { kvWritten.delete(key); }
    },
    async remove(key) {
      ensureKvWatch();
      kvCache.set(key, MISSING);
      kvWritten.delete(key);
      const local = area();
      if (!local) return;
      try { await local.remove(key); } catch (err) { /* ignore */ }
    }
  };

  /* ------------------------------------------------------------------ */
  /* Performance profile                                                 */
  /* ------------------------------------------------------------------ */

  /**
   * A low-powered device: ChromeOS (school Chromebooks), or one that reports
   * 4 or fewer CPU cores or 4 GB or less of memory. Data-saver also counts.
   */
  function deviceIsLowEnd() {
    const nav = root.navigator || {};
    const chromeOS = /\bCrOS\b/.test(nav.userAgent || '');
    const saver = !!(nav.connection && nav.connection.saveData);
    // Brave reports made-up core and memory counts (fingerprinting
    // protection: an 8-core, 8 GB Mac shows 4 and 4), so they say nothing
    // about the device there; only ChromeOS and Data Saver count.
    if (nav.brave && typeof nav.brave.isBrave === 'function') return chromeOS || saver;
    const cores = nav.hardwareConcurrency || 8;
    const memory = nav.deviceMemory || 8;
    return chromeOS || cores <= 4 || memory <= 4 || saver;
  }

  /** Is the lite profile in effect for these settings on this device? */
  function isLite(settings) {
    const mode = (settings && settings.performance) || 'auto';
    return mode === 'lite' || (mode === 'auto' && deviceIsLowEnd());
  }

  /** The Minimal profile: only when chosen, never by Auto. */
  function isMinimal(settings) {
    return !!(settings && settings.performance === 'minimal');
  }

  /** Today dashboard enabled (not Off, and not Minimal mode). */
  function isTodayEnabled(settings) {
    return !isMinimal(settings) && (!settings || settings.todayMode !== 'off');
  }

  /* ------------------------------------------------------------------ */
  /* Backups                                                             */
  /* ------------------------------------------------------------------ */

  // Your own setup, not caches: settings (theme, reading, shortcuts, course
  // overrides, school schedule) plus the account menu layout and custom links.
  const BACKUP_KEYS = Object.freeze(['sgyrTiles', 'sgyrMenuList', 'sgyrToday', 'sgyrNotes']);
  const BACKUP_APP = 'schoology-redesign';

  function sanitizeNotes(raw) {
    if (!raw || typeof raw !== 'object' || !raw.entries || typeof raw.entries !== 'object') return null;
    const entries = {};
    let count = 0;
    for (const [k, v] of Object.entries(raw.entries)) {
      if (count >= 500) break;
      if (typeof k !== 'string' || !k || k.length > 160 || !v || typeof v !== 'object') continue;
      const scope = ['global', 'course', 'assignment', 'material'].includes(v.scope) ? v.scope : 'global';
      const todos = Array.isArray(v.todos)
        ? v.todos.filter((t) => t && typeof t.text === 'string' && t.text.trim())
            .slice(0, 100)
            .map((t, i) => ({
              id: typeof t.id === 'string' && t.id ? t.id.slice(0, 40) : 't' + i,
              text: t.text.slice(0, 500),
              done: !!t.done
            }))
        : [];
      const text = typeof v.text === 'string' ? v.text.slice(0, 20000) : '';
      const pinned = typeof v.pinned === 'string' ? v.pinned.slice(0, 300) : '';
      if (!text.trim() && !pinned.trim() && !todos.length) continue;
      entries[k] = {
        key: k,
        scope,
        title: typeof v.title === 'string' ? v.title.slice(0, 200) : k,
        courseId: typeof v.courseId === 'string' ? v.courseId.slice(0, 40) : '',
        courseName: typeof v.courseName === 'string' ? v.courseName.slice(0, 200) : '',
        url: typeof v.url === 'string' && /^\/(?![\/\\])/.test(v.url) ? v.url.slice(0, 400) : '',
        text,
        todos,
        pinned,
        updatedAt: typeof v.updatedAt === 'number' && Number.isFinite(v.updatedAt) ? v.updatedAt : Date.now()
      };
      count++;
    }
    return { version: 1, entries };
  }

  async function exportBackup() {
    const local = area();
    const data = {};
    if (local) {
      const result = await local.get(BACKUP_KEYS);
      for (const key of BACKUP_KEYS) if (result && key in result) data[key] = result[key];
    }
    let ext = '';
    try { ext = root.chrome.runtime.getManifest().version; } catch (err) { /* not in the extension */ }
    return { app: BACKUP_APP, kind: 'backup', format: 1, exportedAt: new Date().toISOString(), extensionVersion: ext, settings: await load(), data };
  }

  const keyList = (value, max) => (Array.isArray(value) ? value.filter((k) => typeof k === 'string' && k.length <= 400).slice(0, max) : null);

  /**
   * Restore a backup made by exportBackup(). Throws a readable Error when the
   * file isn't one. Returns { settings, tiles, list } as stored.
   */
  async function importBackup(raw) {
    let obj = raw;
    if (typeof raw === 'string') {
      try { obj = JSON.parse(raw); } catch (err) { throw new Error('That file isn’t a Redesign for Schoology backup.'); }
    }
    if (!obj || obj.app !== BACKUP_APP || obj.kind !== 'backup' || !obj.settings || typeof obj.settings !== 'object') {
      throw new Error('That file isn’t a Redesign for Schoology backup.');
    }
    if (obj.format > 1) throw new Error('This backup is from a newer version. Update the extension first.');
    const local = area();
    const current = await load();
    // Keep the redesign switched on/off as it is now.
    const settings = normalize(Object.assign({}, obj.settings, { enabled: current.enabled }));
    const data = obj.data && typeof obj.data === 'object' ? obj.data : {};
    const tiles = keyList(data.sgyrTiles, 4);
    const list = keyList(data.sgyrMenuList, 20);
    const today = Array.isArray(data.sgyrToday) ? data.sgyrToday.filter((w) => w && typeof w.type === 'string' && typeof w.size === 'string').slice(0, 40) : null;
    const notes = sanitizeNotes(data.sgyrNotes);
    const write = { [STORAGE_KEY]: settings };
    if (tiles && tiles.length === 4) write.sgyrTiles = tiles;
    if (list) write.sgyrMenuList = list;
    if (today) write.sgyrToday = today;
    if (notes) write.sgyrNotes = notes;
    if (local) {
      queue = queue.then(() => local.set(write)).catch(() => {});
      await queue;
      for (const key of BACKUP_KEYS) if (key in write) kvCache.set(key, write[key]);
    }
    return { settings, tiles: write.sgyrTiles || null, list: write.sgyrMenuList || null };
  }

  /** "schoology-redesign-backup-2026-12-04.json" */
  function backupFileName() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return 'schoology-redesign-backup-' + d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + '.json';
  }

  // Optional host permissions (manifest optional_host_permissions), asked for
  // only when you turn on the feature that needs them.
  const SITE_ACCESS = Object.freeze({
    powerschool: Object.freeze(['https://ps.wcasd.net/*']),
    calendar: Object.freeze(['https://calendar.google.com/*', 'https://*.icloud.com/*'])
  });

  SGYR.settingsStore = Object.freeze({
    STORAGE_KEY,
    SITE_ACCESS,
    SCHEMA,
    LABELS,
    TEXT_SCALE_STEPS,
    SHORTCUT_ACTIONS,
    defaults,
    normalize,
    load,
    save,
    reset,
    onChange,
    kv,
    BELL_PRESETS,
    SCHOOLS,
    presetsFor,
    calendarDay,
    calendarCovers,
    deviceIsLowEnd,
    isLite,
    isMinimal,
    isTodayEnabled,
    exportBackup,
    importBackup,
    backupFileName,
    shortcuts: Object.freeze({
      isMac,
      parseCombo,
      canonicalCombo,
      isValidCombo,
      comboProblem,
      eventToCombo,
      comboKeys,
      comboText,
      comboSpoken,
      comboAria
    })
  });
})();
