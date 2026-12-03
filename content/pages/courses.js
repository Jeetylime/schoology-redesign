/*
 * Schoology Redesign — courses: My Courses (/courses), course shell
 * (/course/:id/*) and the Course Dashboard home tab.
 *
 * Most of the redesign here is CSS (styles/pages/courses.css). Script work:
 *  - The course sidebar's long list of LTI apps becomes a disclosure
 *    ("Apps (14)"), collapsed by default and remembered. The list itself is
 *    untouched; only an attribute on #menu-s-apps toggles its visibility.
 *  - App logos repeat the app name already shown next to them, so their alt
 *    text is emptied (decorative) to stop screen readers reading every name
 *    twice. Restored on teardown.
 * Course discovery for the palette/menu is done by content/destinations.js.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;

  const UI_KEY = 'sgyrUi';
  let appsToggle = null;
  let appsRoot = null;
  const stops = [];

  function setAppsExpanded(expanded, persist) {
    if (!appsRoot || !appsToggle) return;
    patchAttr(appsRoot, 'data-sgyr-collapsed', expanded ? 'false' : 'true');
    appsToggle.setAttribute('aria-expanded', String(expanded));
    if (persist) {
      SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { courseAppsExpanded: expanded })));
    }
  }

  async function enhanceApps() {
    appsRoot = SGYR.sel.q('courses.appsList', document, { optional: true });
    if (!appsRoot) return;
    const list = appsRoot.querySelector('#menu-s-apps-list') || appsRoot;
    const links = list.querySelectorAll('a.app-link');
    if (!links.length) return;

    for (const link of links) {
      const img = link.querySelector('.app-logo img[alt]');
      const title = link.querySelector('.app-title');
      if (img && title && img.getAttribute('alt').trim() === SGYR.dom.text(title)) {
        patchAttr(img, 'alt', '');
        stops.push(() => restoreAttr(img, 'alt'));
      }
    }

    if (!list.id) return;
    appsToggle = owned(h('button', {
      type: 'button',
      class: 'sgyr-apps-toggle',
      'aria-expanded': 'false',
      'aria-controls': list.id,
      'aria-label': 'Apps (' + links.length + ')',
      on: { click: () => setAppsExpanded(appsToggle.getAttribute('aria-expanded') !== 'true', true) }
    }, h('span', null, 'Apps'), h('span', { class: 'sgyr-apps-toggle__count' }, String(links.length)), icon('chevronDown', { size: 16 })));
    appsRoot.prepend(appsToggle);
    // Collapsed straight away (the list is held back by CSS until now), then
    // the remembered preference.
    setAppsExpanded(false, false);
    const ui = await SGYR.settingsStore.kv.get(UI_KEY, {});
    if (ui && ui.courseAppsExpanded) setAppsExpanded(true, false);
  }

  function labelTitles(page) {
    for (const el of document.querySelectorAll('#center-top h1 a[href^="/course/"], #center-top nav[aria-label="Breadcrumb"] a[href^="/course/"]')) {
      stops.push(SGYR.courseNames.label(el));
    }
    // Course Grades / Mastery pages: the heading is plain text (no link).
    const heading = document.querySelector('#center-top h1.page-title');
    if (page.type === 'course' && heading && !heading.children.length) {
      stops.push(SGYR.courseNames.label(heading, page.id));
    }
  }

  /**
   * "Quarter 1 - 26-27, Quarter 2 - 26-27, …" → "Quarters 1–4 · 2026–27".
   * Returns null when the text isn't in that shape (left unchanged).
   */
  function simplifyPeriods(text) {
    const groups = new Map();
    for (const part of String(text).split(/\s*,\s*/)) {
      const m = /^(.*?)\s*(\d+)\s*-\s*(\d{2})\s*-\s*(\d{2})$/.exec(part.trim());
      if (!m || !m[1]) return null;
      const key = m[1] + '|' + m[3] + '|' + m[4];
      if (!groups.has(key)) groups.set(key, { name: m[1], years: '20' + m[3] + '–' + m[4], nums: [] });
      groups.get(key).nums.push(Number(m[2]));
    }
    if (!groups.size) return null;
    const out = [];
    for (const g of groups.values()) {
      const nums = [...new Set(g.nums)].sort((a, b) => a - b);
      const run = nums.length > 2 && nums.every((n, i) => !i || n === nums[i - 1] + 1);
      const list = run ? nums[0] + '–' + nums[nums.length - 1] : nums.length === 2 ? nums.join(' & ') : nums.join(', ');
      out.push((nums.length > 1 ? g.name + 's ' : g.name + ' ') + list + ' · ' + g.years);
    }
    return out.join('; ');
  }

  // Information box: shorter grading-periods line (display only, via the
  // same data-sgyr-label attributes as course titles; see styles/base.css).
  function labelGradingPeriods() {
    for (const dt of document.querySelectorAll('#sidebar-left .left-block-wrapper dt')) {
      if (!/grading periods/i.test(dt.textContent)) continue;
      const dd = dt.nextElementSibling;
      if (!dd || dd.tagName !== 'DD' || dd.children.length || dd.hasAttribute('data-sgyr-label')) continue;
      const original = dd.textContent.trim();
      const short = simplifyPeriods(original);
      if (!short || short === original) continue;
      patchAttr(dd, 'data-sgyr-label', '');
      patchAttr(dd, 'data-sgyr-name', short);
      patchAttr(dd, 'title', original);
      stops.push(() => ['data-sgyr-label', 'data-sgyr-name', 'title'].forEach((a) => restoreAttr(dd, a)));
    }
  }

  // Folder descriptions that contain only &nbsp; still render as an empty
  // line under the folder name; mark them so CSS can drop them. Inline
  // folder expansion adds rows later, so this re-runs on changes.
  function markEmptyDescriptions(root) {
    for (const el of root.querySelectorAll('.s-js-folder-description:not([data-sgyr-empty])')) {
      if (el.textContent.trim() || el.querySelector('img, iframe, video, a')) continue;
      patchAttr(el, 'data-sgyr-empty', '');
      stops.push(() => restoreAttr(el, 'data-sgyr-empty'));
    }
  }

  function watchMaterials() {
    const table = document.getElementById('folder-contents-table');
    if (!table) return;
    markEmptyDescriptions(table);
    stops.push(SGYR.observer.watch(table, { childList: true, subtree: true }, () => markEmptyDescriptions(table), { debounce: 100 }));
  }

  /**
   * Replace the course photo with a large tile of the course's subject icon
   * (same unique icon as in the Courses menu). Only attributes are added to
   * Schoology's .profile-picture; CSS hides the photo and draws the tile.
   */
  function subjectTile(page) {
    const pic = document.querySelector('#sidebar-left #content-left-top .profile-picture');
    if (!pic || pic.hasAttribute('data-sgyr-tile')) return;
    let id = page.type === 'course' ? String(page.id || '') : '';
    if (!id) {
      const link = document.querySelector('#center-top a[href^="/course/"], #sidebar-left a[href^="/course/"]');
      id = (/\/course\/(\d+)/.exec((link && link.getAttribute('href')) || '') || [])[1] || '';
    }
    const img = pic.querySelector('img');
    const alt = (img && img.getAttribute('alt')) || '';
    const title = alt.replace(/^Profile picture for\s*/i, '').replace(/\s*:\s*[^:]*$/, '');
    let subject = SGYR.courseNames.subjectOf(title);
    const dir = SGYR.destinations.snapshot();
    if (dir && dir.courses.length) {
      const map = SGYR.courseNames.assignSubjects(dir.courses);
      if (id && map.has(id)) subject = map.get(id);
    }
    patchAttr(pic, 'data-sgyr-tile', '');
    patchAttr(pic, 'data-sgyr-subject', subject);
    stops.push(() => ['data-sgyr-tile', 'data-sgyr-subject'].forEach((a) => restoreAttr(pic, a)));
  }

  /**
   * My Courses (/courses): simpler names, the course's icon, period labels
   * instead of section codes ("4(A-E)" → "Period 3"), period order, and
   * courses hidden in Customize courses left out. Attributes and inline
   * order only; restored on stop.
   */
  function decorateCourseList() {
    const list = document.querySelector('ul.courses-listing');
    if (!list) return;
    for (const item of list.querySelectorAll(':scope > li.course-item')) {
      const titleEl = item.querySelector('.course-title');
      const title = titleEl ? titleEl.textContent.trim() : '';
      const links = Array.from(item.querySelectorAll('.section-item a[href^="/course/"]'));
      let sort = 99;
      let hiddenCount = 0;
      let firstId = '';
      for (const link of links) {
        const id = (/\/course\/(\d+)/.exec(link.getAttribute('href')) || [])[1] || '';
        firstId = firstId || id;
        const section = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
        const shown = SGYR.courseNames.display(title, section, id);
        sort = Math.min(sort, shown.sort);
        if (shown.hidden) {
          hiddenCount += 1;
          patchAttr(link.closest('.section-item'), 'data-sgyr-hidden', '');
        }
        const when = SGYR.courseNames.schedule(section, id).label;
        if (when && when !== section) {
          patchAttr(link, 'data-sgyr-label', '');
          patchAttr(link, 'data-sgyr-name', when);
          patchAttr(link, 'title', section);
        }
      }
      if (titleEl) {
        // Name + Honors/AP only; each section row below shows its period.
        const simple = SGYR.courseNames.simplify(title);
        const tags = [simple.ap ? 'Advanced Placement' : '', simple.honors ? 'Honors' : ''].filter(Boolean).join(' · ');
        if (simple.name !== title || tags) {
          patchAttr(titleEl, 'data-sgyr-label', '');
          patchAttr(titleEl, 'data-sgyr-name', simple.name);
          if (tags) patchAttr(titleEl, 'data-sgyr-meta', tags);
          stops.push(() => ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta'].forEach((a) => restoreAttr(titleEl, a)));
        }
      }
      const subject = SGYR.courseNames.subjectForId(firstId, title);
      patchAttr(item, 'data-sgyr-subject', subject);
      const info = item.querySelector('.course-info');
      if (info && !info.querySelector('.sgyr-subject-chip')) {
        info.prepend(owned(h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': subject, 'aria-hidden': 'true' })));
      }
      if (links.length && hiddenCount === links.length) patchAttr(item, 'data-sgyr-hidden', '');
      item.style.setProperty('order', String(Math.round(sort * 10)));
      stops.push(() => {
        item.style.removeProperty('order');
        if (item.getAttribute('style') === '') item.removeAttribute('style');
        ['data-sgyr-subject', 'data-sgyr-hidden'].forEach((a) => restoreAttr(item, a));
        for (const link of links) {
          ['data-sgyr-label', 'data-sgyr-name', 'title'].forEach((a) => restoreAttr(link, a));
          const sec = link.closest('.section-item');
          if (sec) restoreAttr(sec, 'data-sgyr-hidden');
        }
      });
    }
  }

  function start(page) {
    if (page.type === 'course-list') {
      const run = () => SGYR.safe('my courses', () => decorateCourseList());
      if (SGYR.destinations.snapshot()) run();
      else SGYR.destinations.load().then(run, run);
    }
    if (page.type === 'course' || page.type === 'assignment' || page.type === 'material') {
      SGYR.safe('course apps', () => enhanceApps());
      SGYR.safe('folder descriptions', () => watchMaterials());
      const relabel = () => {
        SGYR.safe('course titles', () => labelTitles(page));
        SGYR.safe('grading periods', () => labelGradingPeriods());
        SGYR.safe('subject tile', () => subjectTile(page));
        // Releases the elements CSS holds back to avoid a visible swap.
        SGYR.appearance.setFlag('labels', 'done');
      };
      if (SGYR.destinations.snapshot()) relabel();
      else SGYR.destinations.load().then(relabel, relabel);
    }
  }

  function stop() {
    SGYR.appearance.setFlag('labels', null);
    while (stops.length) stops.pop()();
    if (appsToggle) appsToggle.remove();
    if (appsRoot) restoreAttr(appsRoot, 'data-sgyr-collapsed');
    appsToggle = null;
    appsRoot = null;
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'courses',
    // Assignment and material pages live inside the course shell too.
    match: (p) => ['course', 'course-list', 'assignment', 'material'].includes(p.type),
    start,
    stop
  });
})();
