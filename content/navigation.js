/*
 * Redesign for Schoology — global navigation.
 *
 * The native React header is restyled by CSS (styles/layout.css). On narrow
 * screens its text destinations (Courses, Groups, Resources, Grades) are
 * hidden by CSS and offered instead in an extension-owned, clearly labelled
 * "Menu" disclosure that lives *outside* the React tree (inserted before
 * #header), so React never sees it. Icon controls (search, apps, messages,
 * notifications, profile) stay in the native header at every width.
 *
 * Keyboard: the Menu button toggles the panel (Enter/Space), Escape closes
 * it and returns focus to the button, Tab moves through the links in DOM
 * order, and the panel closes when focus leaves it.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.navigation) return;

  const { h, owned, icon } = SGYR.dom;
  const NARROW_QUERY = '(max-width: 47.99em)';

  let container = null;
  let toggle = null;
  let panel = null;
  let courseList = null;
  let mediaQuery = null;

  const PRIMARY = ['home', 'courses', 'groups', 'resources', 'grades', 'mastery', 'calendar', 'messages'];

  function isCurrent(url) {
    const path = location.pathname.replace(/\/+$/, '') || '/';
    const target = url.replace(/\/+$/, '');
    if (target === '/home') return path === '/home' || path.startsWith('/home/');
    return path === target || path.startsWith(target + '/');
  }

  function navLink(dest) {
    const link = h('a', { class: 'sgyr-nav-link', href: dest.url }, icon(dest.icon, { size: 20 }), h('span', null, dest.title));
    if (isCurrent(dest.url)) link.setAttribute('aria-current', 'page');
    return h('li', null, link);
  }

  function renderCourses(dir) {
    if (!courseList) return;
    const items = SGYR.courseNames.sortCourses(((dir && dir.courses) || []).filter((c) => !SGYR.courseNames.isHidden(c.id)));
    courseList.replaceChildren(...items.map((course) => {
      const shown = SGYR.courseNames.display(course.title, course.section, course.id);
      const link = h('a', { class: 'sgyr-nav-link sgyr-nav-link--course', href: course.url },
        h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': SGYR.courseNames.subjectForId(course.id, course.title), 'aria-hidden': 'true' }),
        h('span', { class: 'sgyr-nav-link__text' },
          h('span', { class: 'sgyr-nav-link__name' }, shown.name),
          shown.meta ? h('span', { class: 'sgyr-nav-link__meta' }, shown.meta) : null));
      if (location.pathname.startsWith('/course/' + course.id)) link.setAttribute('aria-current', 'page');
      return h('li', null, link);
    }));
    const heading = panel && panel.querySelector('.sgyr-nav-heading');
    if (heading) heading.hidden = !items.length;
    courseList.hidden = !items.length;
  }

  function setOpen(open, options) {
    if (!toggle || !panel) return;
    const isOpen = toggle.getAttribute('aria-expanded') === 'true';
    if (open === isOpen) return;
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
    SGYR.appearance.setFlag('nav-open', open ? 'true' : null);
    if (open) {
      SGYR.destinations.ensureFresh().then(renderCourses);
    } else if (options && options.restoreFocus) {
      toggle.focus();
    }
  }

  function build() {
    const paletteCombo = SGYR.state.settings && SGYR.state.settings.shortcutsEnabled ? SGYR.state.settings.shortcuts.palette : '';
    const searchButton = h('button', {
      type: 'button',
      class: 'sgyr-nav-search',
      on: { click: () => { setOpen(false); SGYR.palette && SGYR.palette.open(); } }
    }, icon('search', { size: 20 }), h('span', null, 'Search or jump to…'));
    if (paletteCombo) {
      searchButton.append(h('kbd', { class: 'sgyr-kbd', 'aria-hidden': 'true' }, SGYR.settingsStore.shortcuts.comboText(paletteCombo)));
      searchButton.setAttribute('aria-keyshortcuts', SGYR.settingsStore.shortcuts.comboAria(paletteCombo));
    }

    const primary = h('ul', { class: 'sgyr-nav-list' },
      SGYR.destinations.STATIC.filter((d) => PRIMARY.includes(d.id)).map(navLink));

    courseList = h('ul', { class: 'sgyr-nav-list sgyr-nav-list--courses', 'aria-labelledby': 'sgyr-nav-courses-heading', hidden: true });

    panel = h('nav', { id: 'sgyr-nav-panel', class: 'sgyr-nav-panel', 'aria-label': 'Main menu', hidden: true },
      h('div', { class: 'sgyr-nav-panel__inner' },
        searchButton,
        primary,
        h('h2', { class: 'sgyr-nav-heading', id: 'sgyr-nav-courses-heading', hidden: true }, 'Your courses'),
        courseList));

    toggle = h('button', {
      type: 'button',
      id: 'sgyr-nav-toggle',
      class: 'sgyr-nav-toggle',
      'aria-expanded': 'false',
      'aria-controls': 'sgyr-nav-panel',
      on: { click: () => setOpen(toggle.getAttribute('aria-expanded') !== 'true') }
    }, icon('menu', { size: 22 }), h('span', { class: 'sgyr-nav-toggle__label' }, 'Menu'));

    container = owned(h('div', { id: 'sgyr-nav', class: 'sgyr-nav' }, toggle, panel));

    container.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
        event.preventDefault();
        setOpen(false, { restoreFocus: true });
      }
    }, { signal: SGYR.session.signal });

    container.addEventListener('focusout', (event) => {
      if (event.relatedTarget && !container.contains(event.relatedTarget)) setOpen(false);
    }, { signal: SGYR.session.signal });

    document.addEventListener('pointerdown', (event) => {
      if (container && !container.contains(event.target)) setOpen(false);
    }, { signal: SGYR.session.signal, capture: true });

    return container;
  }

  /* ---------------------------------------------------------------- */
  /* Search: Schoology's header Search button opens the command palette */
  /* ---------------------------------------------------------------- */

  let bypassSearch = false;

  function interceptSearch() {
    // Capture phase on window runs before React's handlers on its root.
    window.addEventListener('click', (event) => {
      if (bypassSearch || !SGYR.palette) return;
      const button = event.target instanceof Element && event.target.closest(SGYR.sel.get('global.headerSearchButton'));
      if (!button) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      SGYR.palette.open();
    }, { capture: true, signal: SGYR.session.signal });
  }

  /**
   * Open Schoology's own material search with `query` filled in (used by the
   * palette's "Search course materials" action).
   */
  async function openNativeSearch(query) {
    const button = SGYR.sel.q('global.headerSearchButton', document, { optional: true });
    if (!button) return false;
    if (button.getAttribute('aria-expanded') !== 'true') {
      bypassSearch = true;
      try { button.click(); } finally { bypassSearch = false; }
    }
    const input = await SGYR.observer.waitFor(SGYR.sel.get('global.headerSearchInput'), { timeout: 3000 });
    if (!input) return false;
    input.focus();
    // Use the prototype setter and fire input, so Schoology's (React) handler
    // sees a real change and fetches suggestions.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, query);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  }

  /* ---------------------------------------------------------------- */
  /* Hover / focus link prefetching                                   */
  /* ---------------------------------------------------------------- */

  const PREFETCH_PREFIXES = ['/course/', '/assignment/', '/page/', '/discussion/', '/event/', '/link/', '/document/', '/grades', '/calendar', '/messages', '/home', '/courses', '/groups'];
  const MAX_PREFETCHES = 12;

  function startPrefetch() {
    if (navigator.connection && navigator.connection.saveData) return;
    const prefetched = new Set();
    let timer = 0;
    let activeLink = null;

    const clear = () => {
      clearTimeout(timer);
      timer = 0;
      activeLink = null;
    };

    const candidatePath = (target) => {
      const link = target instanceof Element && target.closest('a[href]');
      if (!link) return '';
      const raw = link.getAttribute('href') || '';
      if (!raw || raw.startsWith('#')) return '';
      const path = SGYR.dom.localPath(link.href);
      if (!path) return '';
      const pathname = path.split(/[?#]/)[0];
      if (pathname === location.pathname && !path.includes('?')) return '';
      if (!PREFETCH_PREFIXES.some((p) => pathname.startsWith(p))) return '';
      if (SGYR.page && (SGYR.page.isEvaluationUrl(pathname) || SGYR.page.isAuthUrl(pathname))) return '';
      return path;
    };

    const schedule = (event) => {
      const link = event.target instanceof Element && event.target.closest('a[href]');
      if (!link || link === activeLink) return;
      const path = candidatePath(link);
      if (!path || prefetched.has(path) || prefetched.size >= MAX_PREFETCHES) return;
      clear();
      activeLink = link;
      timer = setTimeout(() => {
        timer = 0;
        if (!activeLink || !activeLink.isConnected || prefetched.has(path) || prefetched.size >= MAX_PREFETCHES) return;
        prefetched.add(path);
        const el = owned(h('link', { rel: 'prefetch', href: path, as: 'document' }));
        (document.head || document.documentElement).append(el);
      }, 90);
    };

    const cancel = (event) => {
      if (activeLink && event.target instanceof Element && event.target.closest('a[href]') === activeLink) clear();
    };

    const signal = SGYR.session.signal;
    document.addEventListener('pointerenter', schedule, { capture: true, signal });
    document.addEventListener('pointerleave', cancel, { capture: true, signal });
    document.addEventListener('focusin', schedule, { signal });
    document.addEventListener('focusout', cancel, { signal });
    SGYR.session.onCleanup(clear);
  }

  function start() {
    interceptSearch();
    startPrefetch();
    const header = SGYR.sel.q('global.header');
    if (!header || !header.parentNode) return;
    const nav = build();
    header.parentNode.insertBefore(nav, header);

    mediaQuery = window.matchMedia(NARROW_QUERY);
    mediaQuery.addEventListener('change', (event) => {
      if (!event.matches) setOpen(false);
    }, { signal: SGYR.session.signal });

    SGYR.destinations.load().then(renderCourses);
    SGYR.destinations.onUpdate(renderCourses);
  }

  function stop() {
    container = null;
    toggle = null;
    panel = null;
    courseList = null;
    mediaQuery = null;
  }

  SGYR.navigation = Object.freeze({ start, stop, close: () => setOpen(false), openNativeSearch });
})();
