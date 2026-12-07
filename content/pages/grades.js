/*
 * Schoology Redesign — grades (/grades/grades and /course/:id/student_grades).
 *
 * Grade values are never calculated or changed. On the Grade Report each
 * course's own "Course Grade" text is repeated on its collapsed row so it
 * can be seen without expanding. Other script work is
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
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;

  const UI_KEY = 'sgyrUi';
  const stops = [];
  const patched = new Set();
  const filteredEls = new Set();

  function setExpanded(el, value) {
    patchAttr(el, 'aria-expanded', value ? 'true' : 'false');
    patched.add(el);
  }

  function labelCourse(courseEl) {
    const link = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > div > a[role="button"]');
    if (link) labelStops.push(SGYR.courseNames.label(link));
  }

  /** Grade Report rows: period order, hidden courses, icon, grade preview. */
  function decorateReportCourse(courseEl) {
    const item = courseEl.closest('li.s-grades-course-item');
    const link = courseEl.querySelector(':scope > div > a[role="button"]');
    if (!item || !link) return;
    const full = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const course = SGYR.courseNames.findCourse(full);
    const at = full.lastIndexOf(': ');
    const title = course ? course.title : (at > 0 ? full.slice(0, at) : full);
    const section = course ? course.section : (at > 0 ? full.slice(at + 2) : '');
    const id = course ? String(course.id) : '';
    const shown = SGYR.courseNames.display(title, section, id);
    item.style.setProperty('order', String(Math.round(shown.sort * 10)));
    if (shown.hidden) patchAttr(item, 'data-sgyr-hidden', '');
    patchAttr(link, 'data-sgyr-subject', SGYR.courseNames.subjectForId(id, title));
    // Course grade on the collapsed row (Schoology's own text, e.g. "87.09%").
    const gradeCell = courseEl.querySelector('tr.course-row td.grade-column');
    const grade = gradeCell ? gradeCell.textContent.replace(/\s+/g, ' ').trim() : '';
    if (grade && SGYR.island) SGYR.island.gradeSeen(id || title, SGYR.courseNames.simplify(title).name, grade);
    if (grade && !link.querySelector('.sgyr-grade-pill')) {
      link.append(owned(h('span', { class: 'sgyr-grade-pill' }, h('span', { class: 'sgyr-visually-hidden' }, 'Course grade: '), grade)));
    }
    reportStops.push(() => {
      item.style.removeProperty('order');
      if (item.getAttribute('style') === '') item.removeAttribute('style');
      restoreAttr(item, 'data-sgyr-hidden');
      restoreAttr(link, 'data-sgyr-subject');
    });
  }

  const reportStops = [];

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
    // The course heading is a link-button: Enter works natively, Space would
    // scroll the page instead.
    if (courseToggle) SGYR.a11y.makeKeyboardButton(courseToggle, { enter: false, space: true });
    if (courseToggle && table) setExpanded(courseToggle, !table.hidden && table.style.display !== 'none' && table.offsetParent !== null);
  }

  function setFiltered(el, hide) {
    if (hide) {
      patchAttr(el, 'data-sgyr-filtered', 'true');
      filteredEls.add(el);
    } else {
      restoreAttr(el, 'data-sgyr-filtered');
      filteredEls.delete(el);
    }
  }

  function setupGradesBar(courses, report) {
    const anchor = report ? document.querySelector('ul.s-grades-course-list') : courses[0];
    if (!anchor || !anchor.parentNode || document.querySelector('.sgyr-grades-bar')) return;

    const input = h('input', {
      type: 'search',
      class: 'sgyr-filter-input',
      placeholder: report ? 'Filter courses or assignments…' : 'Filter assignments…',
      'aria-label': report ? 'Filter courses or assignments' : 'Filter assignments',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    const countEl = h('span', { class: 'sgyr-filter-count', hidden: true });
    const clearBtn = h('button', {
      type: 'button',
      class: 'sgyr-filter-clear',
      'aria-label': 'Clear filter',
      hidden: true,
      on: { click: () => { input.value = ''; applyFilter(); input.focus(); } }
    }, icon('close', { size: 14 }));

    const filterWrap = h('label', { class: 'sgyr-filter-wrap' },
      icon('search', { size: 15 }),
      input,
      countEl,
      clearBtn);

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      clearBtn.hidden = !q;
      if (!q) {
        countEl.hidden = true;
        for (const el of Array.from(filteredEls)) setFiltered(el, false);
        return;
      }
      let shown = 0;
      let total = 0;
      if (report) {
        const listItems = Array.from(document.querySelectorAll('ul.s-grades-course-list > li.s-grades-course-item'));
        total = listItems.length;
        for (const li of listItems) {
          const titleEl = li.querySelector('.gradebook-course > div > a[role="button"]');
          const titleText = (titleEl ? (titleEl.getAttribute('data-sgyr-name') || titleEl.textContent) : '').toLowerCase();
          const courseMatch = titleText.includes(q);
          const rows = Array.from(li.querySelectorAll('tr.item-row'));
          const matchingRows = rows.filter((r) => SGYR.dom.text(r).toLowerCase().includes(q));
          const visible = courseMatch || matchingRows.length > 0;
          setFiltered(li, !visible);
          if (visible) shown += 1;
          for (const r of rows) {
            setFiltered(r, matchingRows.length > 0 ? !matchingRows.includes(r) : false);
          }
        }
      } else {
        const rows = Array.from(document.querySelectorAll('.gradebook-course tr.item-row'));
        total = rows.length;
        for (const r of rows) {
          const match = SGYR.dom.text(r).toLowerCase().includes(q);
          setFiltered(r, !match);
          if (match) shown += 1;
        }
      }
      countEl.textContent = shown + ' of ' + total;
      countEl.hidden = false;
    }

    input.addEventListener('input', applyFilter, { signal: SGYR.session.signal });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && input.value) {
        event.stopPropagation();
        input.value = '';
        applyFilter();
      }
    }, { signal: SGYR.session.signal });

    let blurred = false;
    const blurBtn = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--ghost sgyr-grades-blur-btn',
      'aria-pressed': 'false',
      on: { click: () => {
        setBlur(!blurred, true);
      } }
    }, icon('eye', { size: 15 }), h('span', null, 'Hide grades'));

    function setBlur(next, persist) {
      blurred = !!next;
      SGYR.appearance.setFlag('grades-blur', blurred ? 'on' : null);
      blurBtn.setAttribute('aria-pressed', String(blurred));
      blurBtn.classList.toggle('is-active', blurred);
      const span = blurBtn.querySelector('span');
      if (span) span.textContent = blurred ? 'Show grades' : 'Hide grades';
      if (persist) {
        SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { gradesBlurred: blurred }))).catch(() => {});
      }
    }

    SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => {
      if (ui && ui.gradesBlurred && blurBtn.isConnected) setBlur(true, false);
    }).catch(() => {});

    const bar = owned(h('div', { class: 'sgyr-grades-bar' }, filterWrap, blurBtn));
    anchor.before(bar);
  }

  function start() {
    const courses = SGYR.sel.qa('grades.gradebookCourse');
    if (!courses.length) {
      SGYR.sel.report('grades.gradebookCourse', SGYR.sel.get('grades.gradebookCourse'));
      return;
    }
    const report = !!document.querySelector('ul.s-grades-course-list');
    SGYR.safe('grades toolbar', () => setupGradesBar(courses, report));
    if (report) {
      const decorate = () => courses.forEach((c) => SGYR.safe('grades report row', () => decorateReportCourse(c)));
      if (SGYR.destinations.snapshot()) decorate();
      else SGYR.destinations.load().then(decorate, decorate);
    }
    for (const courseEl of courses) {
      SGYR.safe('grades label', () => labelCourse(courseEl));
      SGYR.safe('grades sync', () => syncCourse(courseEl));
    }
    // Single observer for all courses on the page instead of one per course.
    const watchRoot = document.querySelector('ul.s-grades-course-list') || (courses[0] && courses[0].parentElement);
    if (watchRoot) {
      stops.push(SGYR.observer.watch(watchRoot, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true }, (records) => {
        const affected = new Set();
        for (const r of records) {
          const c = r.target instanceof Element ? r.target.closest('.gradebook-course') : null;
          if (c) affected.add(c);
        }
        for (const c of affected) SGYR.safe('grades sync', () => syncCourse(c));
      }, { debounce: 60 }));
    }
  }

  function stop() {
    SGYR.appearance.setFlag('grades-blur', null);
    for (const el of Array.from(filteredEls)) restoreAttr(el, 'data-sgyr-filtered');
    filteredEls.clear();
    while (stops.length) stops.pop()();
    while (labelStops.length) labelStops.pop()();
    while (reportStops.length) reportStops.pop()();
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
