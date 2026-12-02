/*
 * Schoology Redesign — grades (/grades/grades and /course/:id/student_grades).
 *
 * Grade values are never read, calculated or changed. Script work is
 * keyboard and screen-reader support for Schoology's expand/collapse rows:
 *  - Row toggles (span[role=button] in grading-period and category rows)
 *    already respond to Enter; Space (expected for role=button) is added.
 *  - Each toggle gets aria-expanded, kept in sync with Schoology's own
 *    `childrenCollapsed` row class.
 *  - The per-course toggle on the Grade Report gets aria-expanded from the
 *    visibility of that course's grade table.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { patchAttr, restoreAttr } = SGYR.dom;

  const stops = [];
  const patched = new Set();

  function setExpanded(el, value) {
    patchAttr(el, 'aria-expanded', value ? 'true' : 'false');
    patched.add(el);
  }

  function labelCourse(courseEl) {
    const link = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > div > a[role="button"]');
    if (link) labelStops.push(SGYR.courseNames.label(link));
  }

  const labelStops = [];

  function syncCourse(courseEl) {
    for (const row of courseEl.querySelectorAll(SGYR.sel.get('grades.expandableRow'))) {
      const toggle = row.querySelector(SGYR.sel.get('grades.rowToggle'));
      if (!toggle) continue;
      // Verified: Schoology handles Enter on these toggles but not Space.
      SGYR.a11y.makeKeyboardButton(toggle, { enter: false, space: true });
      setExpanded(toggle, !row.classList.contains('childrenCollapsed'));
    }
    const courseToggle = courseEl.querySelector(':scope > div > a[role="button"]');
    const table = courseEl.querySelector('.gradebook-course-grades');
    if (courseToggle && table) setExpanded(courseToggle, table.getClientRects().length > 0);
  }

  function start() {
    const courses = SGYR.sel.qa('grades.gradebookCourse');
    if (!courses.length) {
      SGYR.sel.report('grades.gradebookCourse', SGYR.sel.get('grades.gradebookCourse'));
      return;
    }
    for (const courseEl of courses) {
      SGYR.safe('grades label', () => labelCourse(courseEl));
      SGYR.safe('grades sync', () => syncCourse(courseEl));
      // Schoology toggles row classes and inline display; we only watch those.
      stops.push(SGYR.observer.watch(courseEl, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true }, () => syncCourse(courseEl), { debounce: 60 }));
    }
  }

  function stop() {
    while (stops.length) stops.pop()();
    while (labelStops.length) labelStops.pop()();
    for (const el of patched) restoreAttr(el, 'aria-expanded');
    patched.clear();
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'grades',
    match: (p) => (p.type === 'grades' && p.sub === 'report') || (p.type === 'course' && p.sub === 'grades'),
    start,
    stop
  });
})();
