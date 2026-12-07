/*
 * Schoology Redesign — grades (/grades/grades and /course/:id/student_grades).
 *
 * Grade values are never calculated or changed. On the Grade Report each
 * course's own "Course Grade" text is repeated on its collapsed row so it
 * can be seen without expanding. When PowerSchool (ps.wcasd.net) sync data
 * is present, both Schoology and PowerSchool grades are shown in two rows.
 * Other script work is keyboard and screen-reader support for Schoology's
 * expand/collapse rows.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;

  const UI_KEY = 'sgyrUi';
  const stops = [];
  const reportStops = [];
  const labelStops = [];
  const patched = new Set();
  const filteredEls = new Set();
  let reportEntries = [];
  let courseNodes = [];
  let isReport = false;
  let psData = null;
  let psUnsub = null;
  let refreshSyncControl = null;

  function setExpanded(el, value) {
    patchAttr(el, 'aria-expanded', value ? 'true' : 'false');
    patched.add(el);
  }

  function labelCourse(courseEl) {
    const link = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > div > a[role="button"]');
    if (link) labelStops.push(SGYR.courseNames.label(link));
  }

  function cleanGradeText(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return /^course grade:?$/i.test(t) ? '' : t;
  }

  function numPercent(text) {
    const m = /(\d{1,3}(?:\.\d{1,2})?)\s*%/.exec(String(text || '')) || /(\d{1,3}(?:\.\d{1,2})?)/.exec(String(text || ''));
    if (!m) return null;
    const n = Number(m[1]);
    return Number.isFinite(n) ? n : null;
  }

  function diffBadge(sgyText, psEntry) {
    if (!psEntry || psEntry.percent === null) return null;
    const sgyNum = numPercent(sgyText);
    if (sgyNum === null) return null;
    const delta = Math.round((psEntry.percent - sgyNum) * 10) / 10;
    if (Math.abs(delta) < 0.5) return null;
    return h('span', {
      class: 'sgyr-ps-diff ' + (delta > 0 ? 'is-up' : 'is-down'),
      title: 'PowerSchool is ' + (delta > 0 ? '+' : '') + delta + '% compared to Schoology'
    }, (delta > 0 ? '+' : '') + delta + '%');
  }

  function psScoreNode(match, fallbackLabel) {
    if (!match || !match.current) {
      return h('span', { class: 'sgyr-ps-val is-empty' }, fallbackLabel || '—');
    }
    const cur = match.current;
    const tip = SGYR.powerschool ? SGYR.powerschool.summaryTitle(match) : '';
    return cur.url
      ? h('a', { class: 'sgyr-ps-val sgyr-ps-link', href: cur.url, target: '_blank', rel: 'noopener', title: tip }, cur.display, icon('external', { size: 12 }))
      : h('span', { class: 'sgyr-ps-val', title: tip }, cur.display);
  }

  /** Grade Report rows: period order, hidden courses, icon, grade preview. */
  function decorateReportCourse(courseEl) {
    const item = courseEl.closest('li.s-grades-course-item');
    const link = courseEl.querySelector(':scope > div > a[role="button"]');
    if (!item || !link) return;
    const full = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const course = SGYR.courseNames.findCourse(full);
    const at = full.lastIndexOf(': ');
    const looksLikeSection = at > 0 && /(\d+\s*\(|period|sec|day|sem|q\d|mp\d)/i.test(full.slice(at + 2));
    const title = course ? course.title : (looksLikeSection ? full.slice(0, at) : full);
    const section = course ? course.section : (looksLikeSection ? full.slice(at + 2) : '');
    const id = course ? String(course.id) : '';
    const shown = SGYR.courseNames.display(title, section, id);
    item.style.setProperty('order', String(Math.round(shown.sort * 10)));
    if (shown.hidden) patchAttr(item, 'data-sgyr-hidden', '');
    patchAttr(link, 'data-sgyr-subject', SGYR.courseNames.subjectForId(id, title));
    // Course grade on the collapsed row (Schoology's own text, e.g. "87.09%").
    const gradeCell = courseEl.querySelector('tr.course-row td.grade-column');
    const grade = cleanGradeText(gradeCell ? gradeCell.textContent : '');
    if (grade && SGYR.island) SGYR.island.gradeSeen(id || title, SGYR.courseNames.simplify(title).name, grade);
    if (grade && !link.querySelector('.sgyr-grade-pill')) {
      link.append(owned(h('span', { class: 'sgyr-grade-pill' }, h('span', { class: 'sgyr-visually-hidden' }, 'Course grade: '), grade)));
    }
    reportEntries.push({ courseEl, link, id, title, section, grade });
    reportStops.push(() => {
      item.style.removeProperty('order');
      if (item.getAttribute('style') === '') item.removeAttribute('style');
      restoreAttr(item, 'data-sgyr-hidden');
      restoreAttr(link, 'data-sgyr-subject');
      restoreAttr(link, 'data-sgyr-has-ps');
    });
  }

  function clearPowerSchoolNodes() {
    for (const el of document.querySelectorAll('.sgyr-ps-compare, .sgyr-ps-card')) el.remove();
    for (const entry of reportEntries) restoreAttr(entry.link, 'data-sgyr-has-ps');
  }

  function paintReportPowerSchool() {
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length) return;
    for (const entry of reportEntries) {
      const { courseEl, link, id, title, section, grade } = entry;
      const headWrap = link.parentElement;
      if (!headWrap || !courseEl.isConnected) continue;
      const match = PS.matchCourse({ id, title, section }, psData);
      const term = (match && match.current && match.current.term) || psData.activeTerm;
      const compare = owned(h('div', { class: 'sgyr-ps-compare' },
        h('div', { class: 'sgyr-ps-row sgyr-ps-row--sgy' },
          h('span', { class: 'sgyr-ps-label' }, 'Schoology'),
          h('span', { class: 'sgyr-ps-val' + (grade ? '' : ' is-empty') }, grade || '—')),
        h('div', { class: 'sgyr-ps-row sgyr-ps-row--ps' },
          h('span', { class: 'sgyr-ps-label' }, 'PowerSchool'),
          term ? h('span', { class: 'sgyr-ps-term' }, term) : null,
          diffBadge(grade, match && match.current),
          psScoreNode(match, match ? '—' : 'No match'))));
      headWrap.after(compare);
      patchAttr(link, 'data-sgyr-has-ps', 'on');
    }
  }

  function paintCoursePowerSchool() {
    const PS = SGYR.powerschool;
    const courseEl = courseNodes[0];
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length || !courseEl) return;
    const page = SGYR.state.page || {};
    const id = page.id ? String(page.id) : '';
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const dirCourse = id && dir && dir.courses ? dir.courses.find((c) => String(c.id) === id) : null;
    const heading = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > .gradebook-course-title');
    const rawHeading = heading ? (heading.getAttribute('aria-label') || heading.textContent || '').trim() : '';
    const target = dirCourse || { id, title: rawHeading, section: '' };
    const match = PS.matchCourse(target, psData);
    if (!match) return;

    const sumWrap = courseEl.querySelector('.summary-course .course-grade-wrapper span:last-child, tr.course-row td.grade-column');
    const sgyGrade = cleanGradeText(sumWrap ? sumWrap.textContent : '');
    const term = (match.current && match.current.term) || psData.activeTerm;
    const termChips = (match.termOrder || []).map((t) => {
      const e = match.terms[t];
      return e ? h('span', { class: 'sgyr-ps-term-chip' + (t === term ? ' is-current' : '') },
        h('span', { class: 'sgyr-ps-term-code' }, t),
        h('span', { class: 'sgyr-ps-term-val' }, e.display)) : null;
    }).filter(Boolean);

    const card = owned(h('div', { class: 'sgyr-ps-card', role: 'region', 'aria-label': 'Course grade summary' },
      h('div', { class: 'sgyr-ps-row sgyr-ps-row--sgy' },
        h('span', { class: 'sgyr-ps-label' }, 'Schoology'),
        h('span', { class: 'sgyr-ps-val' + (sgyGrade ? '' : ' is-empty') }, sgyGrade || '—')),
      h('div', { class: 'sgyr-ps-row sgyr-ps-row--ps' },
        h('span', { class: 'sgyr-ps-label' }, 'PowerSchool'),
        term ? h('span', { class: 'sgyr-ps-term' }, term) : null,
        diffBadge(sgyGrade, match.current),
        psScoreNode(match, '—')),
      termChips.length ? h('div', { class: 'sgyr-ps-terms' }, ...termChips) : null));

    const summary = courseEl.querySelector('.summary-course');
    const titleBar = courseEl.querySelector('.gradebook-course-title');
    if (summary) summary.before(card);
    else if (titleBar) titleBar.after(card);
    else courseEl.prepend(card);
  }

  function paintPowerSchool() {
    clearPowerSchoolNodes();
    if (refreshSyncControl) refreshSyncControl();
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData) return;
    if (isReport) paintReportPowerSchool();
    else paintCoursePowerSchool();
  }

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
      on: { click: () => setBlur(!blurred, true) }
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

    const PS = SGYR.powerschool;
    let psGroup = null;
    if (PS) {
      const syncLabel = h('span', null, 'Sync PowerSchool');
      const syncBtn = h('button', {
        type: 'button',
        class: 'sgyr-button sgyr-button--ghost sgyr-ps-sync-btn'
      }, icon('restore', { size: 14 }), syncLabel);
      const signInLink = h('a', {
        class: 'sgyr-button sgyr-button--ghost sgyr-ps-signin',
        href: PS.HOME_URL,
        target: '_blank',
        rel: 'noopener',
        hidden: true
      }, 'Sign in to PowerSchool', icon('external', { size: 13 }));

      refreshSyncControl = () => {
        if (!psGroup) return;
        psGroup.hidden = !PS.enabled();
        signInLink.hidden = true;
        if (psData && psData.syncedAt) {
          const term = psData.activeTerm ? psData.activeTerm + ' · ' : '';
          syncLabel.textContent = 'PowerSchool · ' + term + PS.ageText(psData.syncedAt);
          syncBtn.title = 'Click to refresh grades from ps.wcasd.net';
        } else {
          syncLabel.textContent = 'Sync PowerSchool';
          syncBtn.title = 'Fetch grades from ps.wcasd.net';
        }
      };

      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        syncLabel.textContent = 'Syncing…';
        signInLink.hidden = true;
        const res = await PS.requestSync();
        syncBtn.disabled = false;
        if (res.ok) {
          psData = res.data;
          paintPowerSchool();
        } else if (res.reason === 'signed-out') {
          syncLabel.textContent = 'PowerSchool signed out';
          signInLink.hidden = false;
        } else {
          syncLabel.textContent = 'Retry PowerSchool';
        }
      }, { signal: SGYR.session.signal });

      psGroup = h('div', { class: 'sgyr-ps-sync-group', hidden: !PS.enabled() }, syncBtn, signInLink);
      refreshSyncControl();
    }

    const bar = owned(h('div', { class: 'sgyr-grades-bar' }, filterWrap, psGroup, blurBtn));
    anchor.before(bar);
  }

  function start() {
    const courses = SGYR.sel.qa('grades.gradebookCourse');
    if (!courses.length) {
      SGYR.sel.report('grades.gradebookCourse', SGYR.sel.get('grades.gradebookCourse'));
      return;
    }
    courseNodes = courses;
    reportEntries = [];
    isReport = !!document.querySelector('ul.s-grades-course-list');
    SGYR.safe('grades toolbar', () => setupGradesBar(courses, isReport));
    if (isReport) {
      const decorate = () => {
        reportEntries = [];
        courses.forEach((c) => SGYR.safe('grades report row', () => decorateReportCourse(c)));
        paintPowerSchool();
      };
      if (SGYR.destinations.snapshot()) decorate();
      else SGYR.destinations.load().then(decorate, decorate);
    }
    for (const courseEl of courses) {
      SGYR.safe('grades label', () => labelCourse(courseEl));
      SGYR.safe('grades sync', () => syncCourse(courseEl));
    }
    if (SGYR.powerschool) {
      psUnsub = SGYR.powerschool.onChange((next) => {
        psData = next;
        paintPowerSchool();
      });
      SGYR.powerschool.load().then((loaded) => {
        psData = loaded;
        paintPowerSchool();
      }).catch(() => {});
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

  function onSettings(next, prev) {
    if (!prev || next.powerschoolSync !== prev.powerschoolSync) {
      if (next.powerschoolSync === false) {
        clearPowerSchoolNodes();
        if (refreshSyncControl) refreshSyncControl();
      } else if (SGYR.powerschool) {
        SGYR.powerschool.load().then((loaded) => {
          psData = loaded;
          paintPowerSchool();
        }).catch(() => {});
      }
    }
  }

  function stop() {
    SGYR.appearance.setFlag('grades-blur', null);
    if (psUnsub) { psUnsub(); psUnsub = null; }
    clearPowerSchoolNodes();
    refreshSyncControl = null;
    reportEntries = [];
    courseNodes = [];
    psData = null;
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
    stop,
    onSettings
  });
})();
