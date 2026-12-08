/*
 * Schoology Redesign — calendar (/calendar, /user-calendar).
 *
 * The calendar is FullCalendar (v1) rendered by Schoology; its header
 * buttons already have a roving tabindex. Script work:
 *  - Today's grid cell (td.fc-today, role=gridcell) is given
 *    aria-current="date" so assistive tech announces it, and the attribute is
 *    re-applied whenever FullCalendar re-renders (month/week/day changes).
 *  - School days get their rotation Day ("Day 3"), half / delay days a tag,
 *    and days off are shaded with the reason ("Winter break"), in the
 *    month grid and the week / day column headers (SGYR.schedule).
 *    FullCalendar v1 puts no dates in its markup, so they're worked out from
 *    the title ("December 2026") and the cells' day numbers / headers
 *    ("Tue 12/1"). Labels are rebuilt on every re-render.
 * Visual design is in styles/pages/calendar.css.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, patchAttr, restoreAttr } = SGYR.dom;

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

  /* School days: rotation Day, half days and days off ------------------- */

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const marked = new Set(); // cells / headers given data-sgyr-cal
  const SUFFIX = / · (Day \d+|No school|Half day|2-Hour Delay)[^]*$/;

  function title(root) {
    const el = root.querySelector('.fc-header-title h2, .fc-header h2');
    return el ? el.textContent.trim() : '';
  }

  /**
   * The view on screen. FullCalendar hides the others with an inline
   * display: none, so that is checked first; offsetParent (which forces a
   * layout of the whole page, ~100 ms here) only if that doesn't settle it.
   */
  function shownView(root, selector) {
    const views = Array.from(root.querySelectorAll(selector));
    const shown = views.filter((v) => !v.hidden && v.style.display !== 'none');
    if (shown.length <= 1) return shown[0] || null;
    return shown.find((v) => v.offsetParent) || null;
  }

  /** Visible month grid cells with their dates. */
  function monthCells(root) {
    const view = shownView(root, '.fc-view-month');
    if (!view) return [];
    const m = /([A-Za-z]+)\s+(\d{4})/.exec(title(root));
    if (!m) return [];
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const year = Number(m[2]);
    if (month < 0) return [];
    const cells = Array.from(view.querySelectorAll('td.fc-widget-content[class*="fc-day"]'));
    return cells.map((td, i) => {
      const n = parseInt((td.querySelector('.fc-day-number') || {}).textContent, 10);
      if (!n) return null;
      // Days from the months either side sit before the 1st or after the last.
      const offset = td.classList.contains('fc-other-month') ? (i < 7 ? -1 : 1) : 0;
      return { el: td, date: new Date(year, month + offset, n, 12) };
    }).filter(Boolean);
  }

  /** Visible week / day column headers ("Tue 12/1") with their dates. */
  function columnHeads(root) {
    const view = shownView(root, '.fc-view-agendaWeek, .fc-view-agendaDay');
    if (!view) return [];
    // "Nov 29 — Dec 5 2026", "Dec 27 2026 — Jan 2 2027", "Friday, Dec 4, 2026":
    // the first year named is the first column's; the others follow on.
    const year = /\d{4}/.exec(title(root));
    if (!year) return [];
    const ths = Array.from(view.querySelectorAll('thead th.fc-widget-header[class*="fc-col"]'));
    const m = ths.length && /(\d{1,2})\/(\d{1,2})/.exec(ths[0].textContent);
    if (!m) return [];
    const first = new Date(Number(year[0]), Number(m[1]) - 1, Number(m[2]), 12);
    return ths.map((th, i) => ({ el: th, date: new Date(first.getFullYear(), first.getMonth(), first.getDate() + i, 12) }));
  }

  function labelFor(info) {
    if (!info || info.kind === 'weekend') return null;
    if (info.kind === 'off') {
      const reason = info.reason === 'Marked by you' ? 'No school' : info.reason;
      return { state: 'off', text: reason === 'Summer break' ? '' : reason, spoken: reason === 'No school' ? 'No school' : 'No school, ' + reason };
    }
    const extra = info.type === 'half' ? 'Half day' : info.type === 'delay' ? '2-Hour Delay' : '';
    return { state: info.type === 'regular' ? 'school' : info.type, text: 'Day ' + info.day, extra, spoken: 'Day ' + info.day + (extra ? ', ' + extra : '') };
  }

  function clearMarks(root) {
    for (const el of root.querySelectorAll('.sgyr-cal-day')) el.remove();
    for (const el of marked) {
      if (!el.isConnected) continue;
      restoreAttr(el, 'data-sgyr-cal');
      const label = el.getAttribute('aria-label');
      if (label && SUFFIX.test(label)) el.setAttribute('aria-label', label.replace(SUFFIX, ''));
    }
    marked.clear();
  }

  let markedSig = '';
  let labelled = []; // elements holding a day label (checked by the skip above)

  function markDays(root) {
    const S = SGYR.schedule;
    if (!S) return;
    const targets = monthCells(root).map((x) => Object.assign(x, { where: 'cell' }))
      .concat(columnHeads(root).map((x) => Object.assign(x, { where: 'head' })));
    // FullCalendar re-renders events often without touching the grid: when
    // the same view still shows every label, there is nothing to redo.
    const sig = title(root) + '|' + targets.length;
    if (sig === markedSig && labelled.length && labelled.every((el) => el.isConnected && el.querySelector(':scope .sgyr-cal-day'))) return;
    markedSig = sig;
    clearMarks(root);
    labelled = [];
    for (const { el, date, where } of targets) {
      const label = labelFor(S.describeDate(date));
      if (!label) continue;
      patchAttr(el, 'data-sgyr-cal', label.state);
      marked.add(el);
      const tag = owned(h('span', { class: 'sgyr-cal-day sgyr-cal-day--' + label.state, title: label.spoken, 'aria-hidden': 'true' },
        label.text ? h('span', { class: 'sgyr-cal-day__main' }, label.text) : null,
        label.extra ? h('span', { class: 'sgyr-cal-day__extra' }, label.extra) : null));
      if (where === 'cell') {
        // Inside the date row, so the row's height (which FullCalendar
        // measured before placing events) doesn't change.
        const number = el.querySelector('.fc-day-number');
        if (!number) continue;
        number.append(tag);
        labelled.push(el);
      } else {
        el.append(tag);
        labelled.push(el);
        // Shade the whole column of a day off (background only).
        const col = Array.from(el.classList).find((c) => /^fc-col\d+$/.test(c));
        const body = col && label.state === 'off' ? el.closest('.fc-view') : null;
        const cell = body && body.querySelector('.fc-agenda-days tbody td.' + col);
        if (cell) { patchAttr(cell, 'data-sgyr-cal', 'off'); marked.add(cell); }
      }
      // Screen readers hear the cell's aria-label, not its contents.
      const aria = el.getAttribute('aria-label');
      if (aria && !SUFFIX.test(aria)) el.setAttribute('aria-label', aria + ' · ' + label.spoken);
    }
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

  let attachedRoot = null;

  function attach(root) {
    attachedRoot = root;
    buildSubjects();
    markToday(root);
    colourEvents(root);
    revealEarliest(root);
    if (!SGYR.minimal()) SGYR.safe('calendar days', () => markDays(root));
    stopWatch = SGYR.observer.watch(root, { childList: true, subtree: true, characterData: true }, () => {
      markToday(root);
      colourEvents(root);
      revealEarliest(root);
      if (!SGYR.minimal()) SGYR.safe('calendar days', () => markDays(root));
    }, { debounce: 60 });
  }

  /** School schedule changed (days off, Day number): relabel. */
  function refresh() {
    markedSig = ''; // the schedule changed: relabel even an unchanged view
    if (attachedRoot && attachedRoot.isConnected) SGYR.safe('calendar days', () => markDays(attachedRoot));
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    if (attachedRoot) clearMarks(attachedRoot);
    attachedRoot = null;
    markedSig = '';
    labelled = [];
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = null;
    for (const ev of tagged) if (ev.isConnected) restoreAttr(ev, 'data-sgyr-subject');
    tagged.clear();
  }

  SGYR.calendarPage = Object.freeze({ refresh });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'calendar',
    match: (p) => p.type === 'calendar',
    start,
    stop
  });
})();
