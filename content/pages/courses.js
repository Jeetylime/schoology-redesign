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
    const ui = await SGYR.settingsStore.kv.get(UI_KEY, {});
    setAppsExpanded(!!(ui && ui.courseAppsExpanded), false);
  }

  function labelTitles() {
    for (const el of document.querySelectorAll('#center-top h1 a[href^="/course/"], #center-top nav[aria-label="Breadcrumb"] a[href^="/course/"]')) {
      stops.push(SGYR.courseNames.label(el));
    }
  }

  function start(page) {
    if (page.type === 'course' || page.type === 'assignment' || page.type === 'material') {
      SGYR.safe('course apps', () => enhanceApps());
      SGYR.safe('course titles', () => labelTitles());
    }
  }

  function stop() {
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
