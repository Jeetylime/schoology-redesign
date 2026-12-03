/*
 * Schoology Redesign — calendar (/calendar, /user-calendar).
 *
 * The calendar is FullCalendar (v1) rendered by Schoology; its header
 * buttons already have a roving tabindex. Script work:
 *  - Today's grid cell (td.fc-today, role=gridcell) is given
 *    aria-current="date" so assistive tech announces it, and the attribute is
 *    re-applied whenever FullCalendar re-renders (month/week/day changes).
 * Visual design is in styles/pages/calendar.css.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { patchAttr, restoreAttr } = SGYR.dom;

  let current = null;
  let stopWatch = null;
  let subjects = new Map(); // "Course: Section" → subject icon id
  const tagged = new Set();

  /** Course events → the course's colour (same as its icon everywhere else). */
  function buildSubjects() {
    const dir = SGYR.destinations.snapshot();
    subjects = new Map();
    if (!dir) return;
    const ids = SGYR.courseNames.assignSubjects(dir.courses);
    for (const course of dir.courses) {
      const key = (course.title + (course.section ? ': ' + course.section : '')).toLowerCase();
      subjects.set(key, ids.get(String(course.id)));
    }
  }

  function colourEvents(root) {
    for (const ev of root.querySelectorAll('.fc-event:not([data-sgyr-subject])')) {
      const realm = ev.querySelector('.realm-title-course');
      const name = realm ? realm.textContent.replace(/\s+/g, ' ').trim().toLowerCase() : '';
      const subject = name ? subjects.get(name) || SGYR.courseNames.subjectOf(name) : 'event';
      patchAttr(ev, 'data-sgyr-subject', subject);
      tagged.add(ev);
    }
  }

  function markToday(root) {
    const today = root.querySelector('.fc-today');
    if (today === current) return;
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = today;
    if (today) patchAttr(today, 'aria-current', 'date');
  }

  function start() {
    const root = SGYR.sel.q('calendar.root', document, { optional: true });
    if (!root) {
      // The calendar renders after load on some routes.
      SGYR.observer.waitFor(SGYR.sel.get('calendar.root'), { timeout: 8000 }).then((el) => {
        if (el && SGYR.state.active) attach(el);
      });
      return;
    }
    attach(root);
  }

  /** Week/Day views open scrolled to 6 AM; earlier events were cut off. */
  const scrolled = new WeakSet();
  function revealEarliest(root) {
    for (const slots of root.querySelectorAll('.fc-agenda-slots')) {
      let scroller = slots.parentElement;
      while (scroller && scroller !== root && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      if (!scroller || scroller === root || !scroller.offsetParent || scrolled.has(scroller)) continue;
      const box = scroller.getBoundingClientRect();
      const tops = Array.from(scroller.querySelectorAll('.fc-event')).map((ev) => ev.getBoundingClientRect().top - box.top + scroller.scrollTop);
      if (!tops.length) continue;
      scrolled.add(scroller);
      const first = Math.min(...tops);
      if (first < scroller.scrollTop) scroller.scrollTop = Math.max(0, first - 12);
    }
  }

  function attach(root) {
    buildSubjects();
    markToday(root);
    colourEvents(root);
    revealEarliest(root);
    stopWatch = SGYR.observer.watch(root, { childList: true, subtree: true }, () => {
      markToday(root);
      colourEvents(root);
      revealEarliest(root);
    }, { debounce: 60 });
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = null;
    for (const ev of tagged) if (ev.isConnected) restoreAttr(ev, 'data-sgyr-subject');
    tagged.clear();
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'calendar',
    match: (p) => p.type === 'calendar',
    start,
    stop
  });
})();
