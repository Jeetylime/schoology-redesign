/*
 * Schoology Redesign — school day rotation and bell times.
 *
 * Settings (settings.schoolSchedule, shared/settings.js):
 *   anchorDate / anchorDay  a known school day and its rotation day
 *                           (e.g. 2026-12-03 was Day 2)
 *   cycle                   days in the rotation (5)
 *   noSchool                weekday dates with no school (YYYY-MM-DD);
 *                           the rotation pauses on them, as on weekends
 *   bells                   [{ id: '1'…'8' | 'LL', start: 'HH:MM', end }]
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

  /** 'regular' | 'delay' | 'half' for a date. */
  function kindOf(date) {
    return config().special[ymd(date)] || 'regular';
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
    return dow !== 0 && dow !== 6 && !c.noSchool.includes(ymd(date));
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
    const when = at || new Date();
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
    const when = at || new Date();
    const t = when.getHours() * 60 + when.getMinutes() + when.getSeconds() / 60;
    const a = minutes(slot.start);
    const b = minutes(slot.end);
    return Math.max(0, Math.min(1, (t - a) / (b - a)));
  }

  function minutesUntil(hhmm, at) {
    const when = at || new Date();
    return minutes(hhmm) - (when.getHours() * 60 + when.getMinutes());
  }

  /* Setters ------------------------------------------------------------ */

  /** "Today is Day n": re-anchors the rotation on today (a school day). */
  function setToday(day, at) {
    const when = at || new Date();
    const c = config();
    const noSchool = c.noSchool.filter((d) => d !== ymd(when));
    return SGYR.settingsStore.save({ schoolSchedule: { anchorDate: ymd(when), anchorDay: day, noSchool } });
  }

  /** Mark or clear a weekday as no school (the rotation pauses). */
  function setNoSchool(date, off) {
    const c = config();
    const key = ymd(date);
    const list = new Set(c.noSchool);
    if (off) list.add(key);
    else list.delete(key);
    return SGYR.settingsStore.save({ schoolSchedule: { noSchool: [...list] } });
  }

  function setBells(bells) {
    return SGYR.settingsStore.save({ schoolSchedule: { bells } });
  }

  /** Put a date on the delay / half-day schedule, or back to regular. */
  function setKind(date, kind) {
    const special = Object.assign({}, config().special);
    if (kind === 'delay' || kind === 'half') special[ymd(date)] = kind;
    else delete special[ymd(date)];
    return SGYR.settingsStore.save({ schoolSchedule: { special } });
  }

  SGYR.schedule = Object.freeze({
    PERIOD_LABEL, KIND_LABEL, kindOf, bellsFor, setKind, ymd, fromYmd, isSchoolDay, dayOf, nextSchoolDay, letterOf, meetsOn, classesOn,
    status, timeLabel, minutesUntil, progress, setToday, setNoSchool, setBells, config
  });
})();
