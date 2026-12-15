/*
 * Redesign for Schoology — school day rotation and bell times.
 *
 * Settings (settings.schoolSchedule, shared/settings.js):
 *   anchorDate / anchorDay  a known school day and its rotation day
 *                           (e.g. 2026-12-03 was Day 2)
 *   cycle                   days in the rotation (5)
 *   school                  built-in school id ('' = the first one) or 'other'
 *   noSchool                weekday dates with no school (YYYY-MM-DD);
 *                           the rotation pauses on them, as on weekends
 *   schoolOn                built-in days off you marked as school (make-up days)
 *   special                 { date: 'delay' | 'half' | 'regular' } your overrides
 *   bells                   [{ id: '1'…'8' | 'LL', start: 'HH:MM', end }]
 *
 * Built-in schools also carry the district calendar (shared/settings.js
 * calendarDay): its days off pause the rotation and its half days use the
 * half-day bells, unless you've overridden that date.
 *
 * Rotation days map to the section-code letters: Day 1 = A … Day 5 = E.
 * Pure functions plus small setters; no DOM. Used by the Day badge, the
 * Now / Next strip on home and the Courses menu.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.schedule) return;

  const LETTERS = 'ABCDEFGHIJ';
  const PERIOD_LABEL = (id) => (id === 'LL' ? 'Lunch & Learn' : 'Period ' + id);
  const KIND_LABEL = { regular: 'Regular day', delay: '2-Hour Delay', half: 'Half-Day Dismissal' };

  /** What the built-in school calendar says about a date, or null. */
  function builtIn(date, cfg) {
    const c = cfg || config();
    return SGYR.settingsStore.calendarDay(c.school, ymd(date));
  }

  /** 'regular' | 'delay' | 'half' for a date: your setting, else the school calendar. */
  function kindOf(date, cfg) {
    const c = cfg || config();
    const mine = c.special[ymd(date)];
    if (mine) return mine;
    const known = builtIn(date, c);
    return (known && known.kind) || 'regular';
  }

  /** Why a weekday has no school: 'Winter break', 'Marked by you', … or ''. */
  function offReason(date, cfg) {
    const c = cfg || config();
    const key = ymd(date);
    if (c.noSchool.includes(key)) return 'Marked by you';
    if (c.schoolOn.includes(key)) return '';
    const known = builtIn(date, c);
    return known && known.off ? known.reason : '';
  }

  /** Bell times that apply on a date: your regular times, or a preset. */
  function bellsFor(date) {
    const kind = kindOf(date);
    const c = config();
    // Delay / half-day times come from your school's presets; a school
    // without them ("Other") keeps your regular times.
    const presets = SGYR.settingsStore.presetsFor(c.school);
    if (kind === 'regular' || !presets || !presets[kind]) return c.bells;
    return presets[kind];
  }

  function config() {
    const s = SGYR.state.settings;
    return (s && s.schoolSchedule) || SGYR.settingsStore.defaults().schoolSchedule;
  }

  function ymd(date) {
    const d = new Date(date);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function fromYmd(text) {
    const [y, m, d] = text.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }

  function addDays(date, n) {
    const d = new Date(date);
    d.setDate(d.getDate() + n);
    return d;
  }

  function isSchoolDay(date, cfg) {
    const c = cfg || config();
    const dow = new Date(date).getDay();
    if (dow === 0 || dow === 6) return false;
    const key = ymd(date);
    if (c.noSchool.includes(key)) return false;
    if (c.schoolOn.includes(key)) return true;
    const known = builtIn(date, c);
    return !(known && known.off);
  }

  /** Rotation day for a school date (1…cycle), or null on a day off. */
  function dayOf(date, cfg) {
    const c = cfg || config();
    const target = fromYmd(ymd(date));
    if (!isSchoolDay(target, c)) return null;
    // If the anchor date itself turned out to be a day off, its day number
    // carries to the next school day (the rotation pauses).
    let anchor = fromYmd(c.anchorDate);
    for (let i = 0; i < 60 && !isSchoolDay(anchor, c); i += 1) anchor = addDays(anchor, 1);
    let steps = 0;
    if (target >= anchor) {
      for (let d = addDays(anchor, 1); d <= target; d = addDays(d, 1)) if (isSchoolDay(d, c)) steps += 1;
    } else {
      for (let d = target; d < anchor; d = addDays(d, 1)) if (isSchoolDay(d, c)) steps -= 1;
    }
    return ((((c.anchorDay - 1 + steps) % c.cycle) + c.cycle) % c.cycle) + 1;
  }

  /** The next school day after date (within 60 days) and its rotation day. */
  function nextSchoolDay(date, cfg) {
    const c = cfg || config();
    for (let i = 1; i <= 60; i += 1) {
      const d = addDays(fromYmd(ymd(date)), i);
      if (isSchoolDay(d, c)) return { date: d, day: dayOf(d, c) };
    }
    return null;
  }

  /** Does this school use a Day rotation? (cycle 1 = the same classes every day) */
  function rotates(cfg) {
    return (cfg || config()).cycle > 1;
  }

  /** "Day 3", or '' when there's no rotation. */
  function dayLabel(day) {
    return day && rotates() ? 'Day ' + day : '';
  }

  function letterOf(day) {
    return LETTERS[day - 1] || '';
  }

  /** Does a course meet on this rotation day? true / false / null (unknown). */
  function meetsOn(day, section, id) {
    if (!day) return false;
    const m = SGYR.courseNames.meetings(section, id);
    if (!m) return null;
    const letter = letterOf(day);
    return m.some((entry) => entry.days.includes(letter));
  }

  /** The course in each period on a rotation day: Map(periodId → course). */
  function classesOn(day) {
    const map = new Map();
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    if (!dir || !day) return map;
    const letter = letterOf(day);
    // Visible courses win over hidden copies of the same class.
    const courses = dir.courses.slice().sort((a, b) => Number(SGYR.courseNames.isHidden(a.id)) - Number(SGYR.courseNames.isHidden(b.id)));
    for (const course of courses) {
      for (const m of SGYR.courseNames.meetings(course.section, course.id) || []) {
        if (!m.days.includes(letter)) continue;
        const key = String(m.period);
        if (!map.has(key)) map.set(key, course);
      }
    }
    return map;
  }

  function minutes(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  }

  function timeLabel(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    const d = new Date(2000, 0, 1, h, m);
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
  }

  /**
   * Today's state for the Now / Next strip:
   *  { state: 'setup' | 'off' | 'before' | 'class' | 'passing' | 'after',
   *    day, now?, next?, nextDay? }  (now/next: { id, label, course, start, end })
   */
  function status(at) {
    const when = at || (SGYR.clock ? SGYR.clock.now() : new Date());
    const c = config();
    const day = dayOf(when, c);
    if (!day) return { state: 'off', day: null, nextDay: nextSchoolDay(when, c) };
    const bells = bellsFor(when);
    const kind = kindOf(when);
    if (!bells.length) return { state: 'setup', day, kind };
    const classes = classesOn(day);
    const slots = bells.map((b) => ({
      id: b.id,
      label: PERIOD_LABEL(b.id),
      course: classes.get(b.id) || null,
      start: b.start,
      end: b.end
    }));
    const t = when.getHours() * 60 + when.getMinutes();
    const current = slots.find((s) => minutes(s.start) <= t && t < minutes(s.end)) || null;
    const upcoming = slots.find((s) => minutes(s.start) > t) || null;
    // Each slot's place in the day, for the timeline.
    for (const slot of slots) {
      slot.state = minutes(slot.end) <= t ? 'past' : minutes(slot.start) <= t ? 'now' : 'future';
    }
    const after = (slot) => (slot ? slots[slots.indexOf(slot) + 1] || null : null);
    if (current) return { state: 'class', day, kind, slots, now: current, next: upcoming };
    if (upcoming && t < minutes(slots[0].start)) return { state: 'before', day, kind, slots, next: upcoming, then: after(upcoming) };
    if (upcoming) return { state: 'passing', day, kind, slots, next: upcoming, then: after(upcoming) };
    return { state: 'after', day, kind, slots, nextDay: nextSchoolDay(when, c) };
  }

  /** 0–1: how far through a slot we are. */
  function progress(slot, at) {
    const when = at || (SGYR.clock ? SGYR.clock.now() : new Date());
    const t = when.getHours() * 60 + when.getMinutes() + when.getSeconds() / 60;
    const a = minutes(slot.start);
    const b = minutes(slot.end);
    return Math.max(0, Math.min(1, (t - a) / (b - a)));
  }

  function minutesUntil(hhmm, at) {
    const when = at || (SGYR.clock ? SGYR.clock.now() : new Date());
    return minutes(hhmm) - (when.getHours() * 60 + when.getMinutes());
  }

  /* Setters ------------------------------------------------------------ */

  /** "Today is Day n": re-anchors the rotation on today (a school day). */
  function setToday(day, at) {
    const when = at || (SGYR.clock ? SGYR.clock.now() : new Date());
    const c = config();
    const key = ymd(when);
    const noSchool = c.noSchool.filter((d) => d !== key);
    // Saying what Day it is on a built-in day off makes it a school day.
    const known = builtIn(when, c);
    const schoolOn = known && known.off && !c.schoolOn.includes(key) ? c.schoolOn.concat(key) : c.schoolOn;
    return SGYR.settingsStore.save({ schoolSchedule: { anchorDate: key, anchorDay: day, noSchool, schoolOn } });
  }

  /**
   * Mark or clear a weekday as no school (the rotation pauses). Against a
   * built-in day off, "school after all" is remembered in schoolOn.
   */
  function setNoSchool(date, off) {
    const c = config();
    const key = ymd(date);
    const noSchool = new Set(c.noSchool);
    const schoolOn = new Set(c.schoolOn);
    const known = builtIn(date, c);
    const builtInOff = !!(known && known.off);
    if (off) {
      schoolOn.delete(key);
      if (!builtInOff) noSchool.add(key);
    } else {
      noSchool.delete(key);
      if (builtInOff) schoolOn.add(key);
    }
    return SGYR.settingsStore.save({ schoolSchedule: { noSchool: [...noSchool], schoolOn: [...schoolOn] } });
  }

  /**
   * Choose a school: a built-in one brings its own rotation and bell times;
   * "other" keeps times you entered yourself but drops the built-in ones.
   */
  function setSchool(id) {
    const known = SGYR.settingsStore.SCHOOLS[id];
    if (known) {
      const patch = { school: known.id, cycle: known.cycle, bells: [] };
      if (known.anchor) Object.assign(patch, { anchorDate: known.anchor.date, anchorDay: known.anchor.day });
      return SGYR.settingsStore.save({ schoolSchedule: patch });
    }
    const c = config();
    const builtIn = SGYR.settingsStore.BELL_PRESETS.regular;
    const same = c.bells.length === builtIn.length && c.bells.every((b, i) => b.id === builtIn[i].id && b.start === builtIn[i].start && b.end === builtIn[i].end);
    return SGYR.settingsStore.save({ schoolSchedule: same ? { school: 'other', bells: [] } : { school: 'other' } });
  }

  /** Days in the rotation (1 = none); today keeps its Day number when it can. */
  function setCycle(cycle) {
    const c = config();
    const patch = { cycle };
    // Only re-anchor between two real rotations: switching to None (or back)
    // leaves the saved Day alone, so turning it back on picks up where it was.
    const today = c.cycle > 1 && cycle > 1 ? dayOf(SGYR.clock.now(), c) : null;
    if (today) Object.assign(patch, { anchorDate: ymd(SGYR.clock.now()), anchorDay: today <= cycle ? today : 1 });
    return SGYR.settingsStore.save({ schoolSchedule: patch });
  }

  function setBells(bells) {
    return SGYR.settingsStore.save({ schoolSchedule: { bells } });
  }

  /** Put a date on the delay / half-day schedule, or back to regular. */
  function setKind(date, kind) {
    const c = config();
    const special = Object.assign({}, c.special);
    const key = ymd(date);
    const known = builtIn(date, c);
    const calendarKind = (known && known.kind) || 'regular';
    // Only differences from the school calendar are stored.
    if (kind === calendarKind || !['delay', 'half', 'regular'].includes(kind)) delete special[key];
    else special[key] = kind;
    return SGYR.settingsStore.save({ schoolSchedule: { special } });
  }

  /**
   * The next few days off and half days from the school calendar, with
   * consecutive days off grouped: [{ from, to, label, kind: 'off'|'half' }].
   */
  function upcomingBuiltIn(limit, at) {
    const c = config();
    const max = limit || 4;
    const out = [];
    let d = fromYmd(ymd(at || (SGYR.clock ? SGYR.clock.now() : new Date())));
    for (let i = 0; i < 240 && out.length < max; i += 1, d = addDays(d, 1)) {
      const dow = d.getDay();
      if (dow === 0 || dow === 6) continue;
      const known = builtIn(d, c);
      if (!known) continue;
      const kind = known.off ? 'off' : 'half';
      const label = known.off ? known.reason : 'Half day';
      const last = out[out.length - 1];
      // A break that spans a weekend is one entry.
      if (last && kind === 'off' && last.kind === 'off' && last.label === label && (d - last.to) / 864e5 <= 3) last.to = d;
      else out.push({ from: d, to: d, label, kind });
      // Summer is the last thing worth listing.
      if (label === 'Summer break') break;
    }
    return out;
  }

  /**
   * How a date looks on a calendar: { kind: 'school', day, type } with type
   * 'regular' | 'half' | 'delay'; { kind: 'off', reason }; { kind: 'weekend' };
   * or null when it's outside the school calendar's year (Day numbers
   * there would only be guesses).
   */
  function describeDate(date) {
    const c = config();
    const key = ymd(date);
    if (!SGYR.settingsStore.calendarCovers(c.school, key)) return null;
    const dow = fromYmd(key).getDay();
    if (dow === 0 || dow === 6) return { kind: 'weekend' };
    const day = dayOf(date, c);
    if (!day) return { kind: 'off', reason: offReason(date, c) || 'No school' };
    return { kind: 'school', day, type: kindOf(date, c) };
  }

  /**
   * Every day off and half day in the built-in school year(s), grouped like
   * upcomingBuiltIn: [{ from, to, label, kind }]. Empty without a calendar.
   */
  function allBuiltIn() {
    const c = config();
    const school = SGYR.settingsStore.SCHOOLS[c.school || 'rustin'];
    if (!school || !school.calendars) return [];
    const out = [];
    for (const cal of school.calendars) {
      const end = fromYmd(cal.last);
      for (let d = fromYmd(cal.first); d <= end; d = addDays(d, 1)) {
        const dow = d.getDay();
        if (dow === 0 || dow === 6) continue;
        const known = builtIn(d, c);
        if (!known) continue;
        const kind = known.off ? 'off' : 'half';
        const label = known.off ? known.reason : 'Half day';
        const last = out[out.length - 1];
        if (last && last.kind === kind && last.label === label && (d - last.to) / 864e5 <= 3) last.to = d;
        else out.push({ from: d, to: d, label, kind });
      }
    }
    return out;
  }

  /** The built-in calendar's name, e.g. "Bayard Rustin High School 2026–27", or ''. */
  function calendarName() {
    const c = config();
    const school = SGYR.settingsStore.SCHOOLS[c.school || 'rustin'];
    if (!school || !school.calendars || !school.calendars.length) return '';
    return school.name + ' ' + school.calendars.map((cal) => cal.year).join(', ');
  }

  /**
   * First visit: choose the school from the Schoology site. WCASD's own site
   * keeps the built-in Rustin schedule (what an unset school always meant);
   * any other school starts with no bell times or rotation of its own, until
   * the welcome tour or Edit schedule sets them.
   */
  function firstSchool(host) {
    return host === 'schoology.wcasd.net' ? { school: 'rustin' } : { school: 'other', cycle: 1, bells: [] };
  }

  function pickSchoolOnce() {
    if (config().school) return;
    SGYR.settingsStore.save({ schoolSchedule: firstSchool(location.hostname) }).catch(() => {});
  }

  SGYR.schedule = Object.freeze({
    PERIOD_LABEL, KIND_LABEL, kindOf, bellsFor, setKind, ymd, fromYmd, isSchoolDay, dayOf, nextSchoolDay, rotates, dayLabel, letterOf, meetsOn, classesOn,
    status, timeLabel, minutesUntil, progress, setToday, setNoSchool, setBells, setCycle, setSchool, firstSchool, pickSchoolOnce, config, offReason, upcomingBuiltIn, calendarName, describeDate, allBuiltIn
  });
})();
