/*
 * Redesign for Schoology — configurable keyboard shortcuts.
 *
 *  - Every shortcut needs Ctrl, Alt or Command (no single-character keys,
 *    WCAG 2.1.4); all are remappable and can be turned off together or one by
 *    one in All settings → Shortcuts.
 *  - Shortcuts never fire while typing in a text field, except the command
 *    palette, which also stays out of rich-text editors (where Ctrl/Cmd+K
 *    usually means "insert link").
 *  - Only matched keystrokes are prevented; everything else reaches the page.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.shortcuts) return;

  const { h, owned } = SGYR.dom;

  const MINIMAL_CHORDS = Object.freeze([
    { key: 'h', label: 'Home', url: '/home' },
    { key: 'c', label: 'Courses', url: '/courses' },
    { key: 'g', label: 'Grades', url: '/grades/grades' },
    { key: 'l', label: 'Calendar', url: '/calendar' },
    { key: 'm', label: 'Messages', url: '/messages' },
    { key: 'r', label: 'Resources', url: '/resources' },
    { key: 'u', label: 'Groups', url: '/groups' },
    { key: 's', label: 'Settings', run: () => SGYR.quickSettings && SGYR.quickSettings.open() }
  ]);

  const LIST_SELECTORS = Object.freeze({
    home: '.sgyr-task__title, .sgyr-course-links a[href]',
    course: '#folder-contents-table a[href], #course-profile-materials .item-title a[href]',
    material: '#folder-contents-table a[href], #course-profile-materials .item-title a[href]',
    'course-list': 'ul.courses-listing a[href^="/course/"]',
    grades: '.gradebook-course > div > a[role="button"]',
    messages: 'form#privatemsg-list td.privatemsg-list-subject a[href]'
  });

  let chordTimer = 0;
  let chordHud = null;

  function isEditable(target) {
    if (!target || !(target instanceof Element)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const type = (target.getAttribute('type') || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type);
    }
    return false;
  }

  function isRichEditor(target) {
    return !!(target && target instanceof Element && (target.isContentEditable || target.closest('[contenteditable="true"], .mce-content-body, .tox-edit-area')));
  }

  function isVisible(el) {
    if (!el || !el.isConnected || el.hidden) return false;
    if (el.offsetParent !== null) return true;
    return el.getClientRects().length > 0;
  }

  function hasOpenOverlay() {
    if (SGYR.palette && SGYR.palette.isOpen) return true;
    if (SGYR.notes && SGYR.notes.isOpen) return true;
    if (document.querySelector('dialog[open]')) return true;
    if (SGYR.accountMenu && SGYR.accountMenu.view()) return true;
    if (document.documentElement.getAttribute('data-sgyr-nav-open') === 'true') return true;
    if (isVisible(document.getElementById('sgyr-nm'))) return true;
    const headerMenu = document.querySelector('#header [role="menu"], #header [role="dialog"]');
    return isVisible(headerMenu);
  }

  function clearChord() {
    clearTimeout(chordTimer);
    chordTimer = 0;
    if (chordHud) {
      chordHud.remove();
      chordHud = null;
    }
  }

  function courseForPeriod(periodKey) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    if (!dir || !dir.courses) return null;
    if (SGYR.schedule) {
      const day = SGYR.schedule.dayOf(new Date());
      if (day) {
        const classes = SGYR.schedule.classesOn(day);
        if (classes && classes.has(periodKey)) return classes.get(periodKey);
      }
    }
    const visible = dir.courses.filter((c) => !SGYR.courseNames.isHidden(c.id));
    for (const c of visible) {
      const meetings = SGYR.courseNames.meetings(c.section, c.id);
      if (meetings && meetings.some((m) => String(m.period) === periodKey)) return c;
    }
    for (const c of visible) {
      const shown = SGYR.courseNames.display(c.title, c.section, c.id);
      if (shown.meta && shown.meta.includes('Period ' + periodKey)) return c;
    }
    return null;
  }

  function findAdjacentMaterialLink(dir) {
    const nav = document.querySelector('#center-top .course-material-navigator');
    if (!nav) return null;
    const links = Array.from(nav.querySelectorAll('a[href]')).filter(isVisible);
    if (!links.length) return null;
    const isPrev = dir < 0;
    const match = links.find((a) => {
      const cls = a.className || '';
      const rel = (a.getAttribute('rel') || '').toLowerCase();
      const label = [a.textContent, a.getAttribute('aria-label'), a.getAttribute('title')].filter(Boolean).join(' ').toLowerCase();
      return isPrev
        ? (rel === 'prev' || /\bprev\b/i.test(cls) || /prev/i.test(label))
        : (rel === 'next' || /\bnext\b/i.test(cls) || /next/i.test(label));
    });
    if (match) return match;
    if (links.length >= 2) return isPrev ? links[0] : links[links.length - 1];
    return null;
  }

  function armChord() {
    clearChord();
    chordHud = owned(h('div', { class: 'sgyr-chord-hud', role: 'status', 'aria-live': 'polite' },
      h('span', { class: 'sgyr-chord-hud__lead' }, h('kbd', { class: 'sgyr-kbd' }, 'g'), ' then'),
      MINIMAL_CHORDS.map((c) => h('span', { class: 'sgyr-chord-hud__item' },
        h('kbd', { class: 'sgyr-kbd' }, c.key), ' ', c.label)),
      h('span', { class: 'sgyr-chord-hud__item' },
        h('kbd', { class: 'sgyr-kbd' }, '1–8'), ' Periods')));
    document.body.appendChild(chordHud);
    chordTimer = setTimeout(clearChord, 900);
  }

  function moveFocusInList(delta) {
    const pageType = SGYR.state.page && SGYR.state.page.type;
    const selector = LIST_SELECTORS[pageType] || '#main-inner a[href]';
    let items = Array.from(document.querySelectorAll(selector)).filter(isVisible);
    if (!items.length && selector !== '#main-inner a[href]') {
      items = Array.from(document.querySelectorAll('#main-inner a[href]')).filter(isVisible);
    }
    if (!items.length) return;
    const current = document.activeElement;
    const idx = items.indexOf(current);
    const nextIdx = idx === -1
      ? (delta > 0 ? 0 : items.length - 1)
      : Math.max(0, Math.min(items.length - 1, idx + delta));
    const target = items[nextIdx];
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  }

  function handleMinimalKey(event, target) {
    if (!SGYR.minimal()) return false;
    if (event.ctrlKey || event.metaKey || event.altKey) {
      clearChord();
      return false;
    }
    if (isEditable(target) || hasOpenOverlay()) {
      clearChord();
      return false;
    }

    if (chordTimer) {
      const key = event.shiftKey ? '' : event.key.toLowerCase();
      clearChord();
      if (/^[1-8]$/.test(key)) {
        event.preventDefault();
        const course = courseForPeriod(key);
        if (course && SGYR.safeUrl(course.url)) location.assign(SGYR.safeUrl(course.url));
        else SGYR.a11y.announce('No Period ' + key + ' course found.');
        return true;
      }
      const match = MINIMAL_CHORDS.find((c) => c.key === key);
      if (event.key === 'Escape' || !match) return event.key === 'Escape';
      event.preventDefault();
      if (SGYR.safeUrl(match.url)) location.assign(SGYR.safeUrl(match.url));
      else if (match.run) SGYR.safe('chord ' + match.key, match.run);
      return true;
    }

    if (event.key === '/') {
      event.preventDefault();
      SGYR.palette.open(true);
      return true;
    }
    if (event.key === '?') {
      event.preventDefault();
      SGYR.palette.openHelp();
      return true;
    }
    if (event.shiftKey) return false;
    if (event.key === '[' || event.key === ']') {
      const link = findAdjacentMaterialLink(event.key === '[' ? -1 : 1);
      if (link) {
        event.preventDefault();
        link.click();
        return true;
      }
      return false;
    }
    const k = event.key.toLowerCase();
    if (k === 'f') {
      const filterInput = Array.from(document.querySelectorAll('.sgyr-filter-input')).find(isVisible);
      if (filterInput) {
        event.preventDefault();
        filterInput.focus();
        filterInput.select();
        return true;
      }
      return false;
    }
    if (k === 'j') {
      event.preventDefault();
      moveFocusInList(1);
      return true;
    }
    if (k === 'k') {
      event.preventDefault();
      moveFocusInList(-1);
      return true;
    }
    if (k === 'g') {
      event.preventDefault();
      armChord();
      return true;
    }
    return false;
  }

  /**
   * Outside Minimal: j / k move through the page's main list (Home's due
   * list, Materials, messages…) and x checks off the focused To-Do item.
   */
  function handleListKey(event, target) {
    if (SGYR.minimal() || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    if (isEditable(target) || hasOpenOverlay()) return false;
    const k = event.key.toLowerCase();
    if (k === 'j' || k === 'k') {
      event.preventDefault();
      moveFocusInList(k === 'j' ? 1 : -1);
      return true;
    }
    if (k === 'x') {
      const task = document.activeElement && document.activeElement.closest && document.activeElement.closest('.sgyr-task');
      const check = task && task.querySelector('.sgyr-task__check');
      if (check) { event.preventDefault(); check.click(); return true; }
    }
    return false;
  }

  async function toggleTheme() {
    const s = SGYR.state.settings || (await SGYR.settingsStore.load());
    const next = SGYR.appearance.effectiveScheme(s) === 'dark' ? 'light' : 'dark';
    await SGYR.settingsStore.save({ theme: next, baseTheme: next });
    SGYR.a11y.announce(next === 'dark' ? 'Dark theme on.' : 'Light theme on.');
  }

  function run(actionId) {
    const action = SGYR.settingsStore.SHORTCUT_ACTIONS.find((a) => a.id === actionId);
    if (!action) return;
    if (action.id === 'palette') return SGYR.palette.toggle();
    if (action.id === 'help') return SGYR.palette.openHelp();
    if (action.id === 'toggleTheme') return toggleTheme();
    if (action.id === 'today') return SGYR.todayEnabled() ? (SGYR.today && SGYR.today.toggle()) : undefined;
    if (action.id === 'notes') return SGYR.notes && SGYR.notes.toggle();
    if (action.id === 'planner') return SGYR.features && SGYR.features.openPlanner();
    if (action.id === 'focus') return SGYR.features && SGYR.features.toggleFocus();
    if (SGYR.safeUrl(action.url)) location.assign(SGYR.safeUrl(action.url));
    return undefined;
  }

  function onKeydown(event) {
    const settings = SGYR.state.settings;
    if (!settings || !settings.shortcutsEnabled || !SGYR.state.active) return;
    if (event.defaultPrevented || event.isComposing || event.repeat) return;
    const target = event.composedPath ? event.composedPath()[0] : event.target;
    const combo = SGYR.settingsStore.shortcuts.eventToCombo(event);
    const entry = combo ? Object.entries(settings.shortcuts).find(([, value]) => value === combo) : null;
    if (!entry) {
      if (!handleMinimalKey(event, target)) handleListKey(event, target);
      return;
    }
    clearChord();
    const [actionId] = entry;
    if (actionId === 'palette') {
      if (isRichEditor(target)) return;
    } else if (isEditable(target)) {
      return;
    }
    // While the palette is open only the palette shortcut (to close it) applies.
    if (SGYR.palette.isOpen && actionId !== 'palette' && actionId !== 'help') return;
    event.preventDefault();
    SGYR.safe('shortcut ' + actionId, () => run(actionId));
  }

  function start() {
    clearChord();
    window.addEventListener('keydown', onKeydown, { capture: true, signal: SGYR.session.signal });
    window.addEventListener('blur', clearChord, { signal: SGYR.session.signal });
    SGYR.session.onCleanup(clearChord);
  }

  SGYR.shortcuts = Object.freeze({ start, run, toggleTheme, isEditable, MINIMAL_CHORDS });
})();
