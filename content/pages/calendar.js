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

  function attach(root) {
    markToday(root);
    stopWatch = SGYR.observer.watch(root, { childList: true, subtree: true }, () => markToday(root), { debounce: 150 });
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = null;
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'calendar',
    match: (p) => p.type === 'calendar',
    start,
    stop
  });
})();
