/*
 * Schoology Redesign — header Courses / Groups menus.
 *
 * Schoology renders these menus (React) as large picture cards. The redesign
 * (styles/header-menus.css) turns them into a compact list with a themed
 * subject icon per course. This script only adds two data attributes:
 *   [role="menu"][data-sgyr-menu="courses"|"groups"]  — which menu it is
 *   a[data-sgyr-subject="science"|…]                  — icon/colour to use
 * Nodes are never moved, replaced or cloned. React does not manage these
 * attributes, and stop() removes them.
 *
 * A plain MutationObserver (not the debounced registry) is used so tagging
 * happens before the menu paints: the menus mount when opened.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.headerMenus) return;

  // First match wins; tested against the lower-cased course/group name.
  const SUBJECTS = [
    ['lunch', /\blunch\b/],
    ['library', /librar/],
    ['study', /study hall|homeroom|advisory|\bstudy\b/],
    ['graduation', /class of \d{4}|graduat|senior/],
    ['planning', /post.?secondary|planning|career|college|counsel/],
    ['business', /\bdeca\b|business|marketing|financ|account|econ/],
    ['computing', /comput|cyber|programming|coding|java|python|robot|tech/],
    ['math', /calc|algebra|geometr|math|statistic|trig/],
    ['science', /chem|bio|physic|science|forensic|anatomy|earth|environment|astronom/],
    ['history', /histor|government|civics|social|geograph|psych|socio|world cult/],
    ['language', /spanish|french|german|latin|chinese|mandarin|japanese|italian|\basl\b|language/],
    ['english', /\beng\b|english|literature|writing|reading|journal|composition/],
    ['music', /music|band|choir|chorus|orchestra/],
    ['art', /\bart\b|arts\b|design|photo|ceramic|drawing|painting/],
    ['sports', /sport|fitness|physical ed|\bp\.?e\.?\b|health|athlet|gym/]
  ];

  let observer = null;
  let header = null;

  function nameOf(link) {
    // Card title is the first text leaf; fall back to the aria-label.
    const leaf = Array.from(link.querySelectorAll('div')).find((d) => !d.children.length && d.textContent.trim());
    if (leaf) return leaf.textContent.trim();
    const label = link.getAttribute('aria-label') || '';
    return label.replace(/^Navigate to (course|group)\s*/i, '');
  }

  function subjectFor(link, kind) {
    const name = nameOf(link).toLowerCase();
    for (const [id, re] of SUBJECTS) if (re.test(name)) return id;
    return kind === 'groups' ? 'group' : 'course';
  }

  /**
   * Simpler display name / period for a course card. The text is shown by CSS
   * from these attributes; Schoology's own text and the link's aria-label
   * (full official name) are untouched.
   */
  function labelCourse(link) {
    const leaves = Array.from(link.querySelectorAll(':scope > div:last-child > div > div'));
    if (leaves.length < 2 || !SGYR.courseNames) return;
    const idMatch = /\/course\/(\d+)/.exec(link.getAttribute('href') || '');
    const shown = SGYR.courseNames.display(leaves[0].textContent.trim(), leaves[1].textContent.trim(), idMatch ? idMatch[1] : '');
    setAttr(leaves[0], 'data-sgyr-name', shown.name);
    setAttr(leaves[1], 'data-sgyr-name', shown.meta || leaves[1].textContent.trim());
    // Hidden courses (Customize courses) and order by real period.
    if (shown.hidden) setAttr(link, 'data-sgyr-hidden', '');
    else if (link.hasAttribute('data-sgyr-hidden')) link.removeAttribute('data-sgyr-hidden');
    const cell = link.closest('article') && link.closest('article').parentElement;
    if (cell) {
      const order = String(Math.round(shown.sort * 10));
      if (cell.style.getPropertyValue('order') !== order) cell.style.setProperty('order', order);
      orderedCells.add(cell);
    }
  }

  const orderedCells = new Set();

  /** "Edit" button in the Courses menu title row (extension-owned). */
  function addEditButton(menu) {
    const titleRow = menu.querySelector(':scope > div > div > div:first-child');
    if (!titleRow || titleRow.querySelector('.sgyr-courses-edit')) return;
    const hiddenCount = Object.values((SGYR.state.settings && SGYR.state.settings.courseOverrides) || {}).filter((p) => p.hidden).length;
    const button = SGYR.dom.owned(SGYR.dom.h('button', {
      type: 'button',
      class: 'sgyr-courses-edit',
      on: { click: (event) => { event.stopPropagation(); if (SGYR.courseEditor) SGYR.courseEditor.open(); } }
    }, SGYR.dom.icon('sliders', { size: 16 }), hiddenCount ? 'Edit (' + hiddenCount + ' hidden)' : 'Edit'));
    titleRow.appendChild(button);
  }

  function setAttr(el, name, value) {
    if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  /** Which non-course header dropdown this is (for per-panel styling). */
  function panelKind(menu) {
    const tab = menu.querySelector('[role="tablist"] > [role="tab"]');
    if (tab && /^\s*Notifications\b/i.test(tab.textContent)) return 'notifications';
    if (menu.querySelector(':scope > div > h3') && menu.querySelector(':scope > ol')) return 'messages';
    if (menu.querySelector(':scope > li > a > span > img')) return 'apps';
    if (menu.querySelector('a[href*="/logout"], a[href^="/user/"]')) return 'account';
    return 'menu';
  }

  function tag() {
    if (!header) return;
    for (const menu of header.querySelectorAll(SGYR.sel.get('global.headerMenus'))) {
      // Only Schoology's Courses / Groups menus render cards (article > a).
      // Other menus (e.g. Notifications) also link to courses and must be left alone.
      const kind = menu.querySelector('article > a[href^="/course/"]') ? 'courses'
        : menu.querySelector('article > a[href^="/group/"]') ? 'groups' : '';
      if (!kind) {
        if (menu.hasAttribute('data-sgyr-menu')) menu.removeAttribute('data-sgyr-menu');
        // Every other header dropdown gets the themed panel shell
        // (styles/header-menus.css, [data-sgyr-panel]).
        setAttr(menu, 'data-sgyr-panel', panelKind(menu));
        continue;
      }
      setAttr(menu, 'data-sgyr-menu', kind);
      for (const link of menu.querySelectorAll(SGYR.sel.get('global.headerMenuCardLinks'))) {
        setAttr(link, 'data-sgyr-subject', subjectFor(link, kind));
        if (kind === 'courses') labelCourse(link);
      }
      if (kind === 'courses') addEditButton(menu);
    }
  }

  /** Re-apply after course preferences change (hide / period labels). */
  function refresh() {
    if (!header) return;
    header.querySelectorAll('.sgyr-courses-edit').forEach((b) => b.remove());
    tag();
  }

  function start() {
    header = SGYR.sel.q('global.header', document, { optional: true });
    if (!header) return;
    tag();
    // childList only: our own attribute writes never re-trigger it.
    observer = new MutationObserver(tag);
    observer.observe(header, { childList: true, subtree: true });
    SGYR.session.onCleanup(stop);
  }

  function stop() {
    if (observer) observer.disconnect();
    observer = null;
    if (header) {
      header.querySelectorAll('[data-sgyr-menu], [data-sgyr-panel], [data-sgyr-subject], [data-sgyr-name], [data-sgyr-hidden]').forEach((el) => {
        el.removeAttribute('data-sgyr-menu');
        el.removeAttribute('data-sgyr-panel');
        el.removeAttribute('data-sgyr-subject');
        el.removeAttribute('data-sgyr-name');
        el.removeAttribute('data-sgyr-hidden');
      });
    }
    for (const cell of orderedCells) {
      cell.style.removeProperty('order');
      if (cell.getAttribute('style') === '') cell.removeAttribute('style');
    }
    orderedCells.clear();
    header = null;
  }

  SGYR.headerMenus = Object.freeze({ start, stop, refresh, subjectFor });
})();
