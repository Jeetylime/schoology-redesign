/*
 * Schoology Redesign — command palette (Ctrl+K / Cmd+K).
 *
 * Accessibility
 *  - Native <dialog> opened with showModal(): the rest of the page is inert,
 *    Escape closes it, and focus returns to where it was.
 *  - The search field is a combobox controlling a listbox; the highlighted
 *    option is exposed through aria-activedescendant and aria-selected.
 *  - Result counts and the empty state are announced politely.
 *
 * Results are real destinations only: links observed in Schoology's own
 * header/menus, courses and groups discovered from Schoology pages, and
 * To-Do items present on the current page.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.palette) return;

  const { h, owned, icon } = SGYR.dom;
  const GROUP_ORDER = ['Due soon', 'Go to', 'Courses', 'Groups', 'Actions'];
  const GROUP_LIMIT = { 'Due soon': 5, 'Go to': 12, Courses: 40, Groups: 12, Actions: 8 };
  const GROUP_LIMIT_QUERY = { 'Due soon': 5, 'Go to': 6, Courses: 8, Groups: 5, Actions: 5 };

  let dialog = null;
  let input = null;
  let listbox = null;
  let emptyState = null;
  let statusEl = null;
  let helpView = null;
  let options = []; // [{ item, el }]
  let activeIndex = -1;
  let returnFocus = null;
  let mode = 'search';
  let directory = { courses: [], groups: [] };
  let statusTimer = 0;

  /* ------------------------------------------------------------------ */
  /* Items                                                               */
  /* ------------------------------------------------------------------ */

  function settings() {
    return SGYR.state.settings || SGYR.settingsStore.defaults();
  }

  function shortcutFor(actionId) {
    const s = settings();
    if (!s.shortcutsEnabled || !actionId) return '';
    return s.shortcuts[actionId] || '';
  }

  function actionItems() {
    const s = settings();
    const scheme = SGYR.appearance.effectiveScheme(s);
    const items = [
      {
        id: 'action-theme',
        group: 'Actions',
        title: scheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        icon: scheme === 'dark' ? 'sun' : 'moon',
        keywords: 'theme appearance dark light mode night',
        shortcutId: 'toggleTheme',
        run: () => SGYR.shortcuts && SGYR.shortcuts.toggleTheme()
      },
      {
        id: 'action-contrast',
        group: 'Actions',
        title: s.theme === 'contrast' ? 'Turn off high contrast' : 'Turn on high contrast',
        icon: 'contrast',
        keywords: 'accessibility contrast vision',
        run: () => SGYR.settingsStore.save(s.theme === 'contrast' ? { theme: s.baseTheme } : { theme: 'contrast', baseTheme: s.theme === 'contrast' ? s.baseTheme : s.theme })
      },
      {
        id: 'action-shortcuts',
        group: 'Actions',
        title: 'Show keyboard shortcuts',
        icon: 'keyboard',
        keywords: 'help keys hotkeys',
        shortcutId: 'help',
        keepOpen: true,
        run: () => showHelp()
      },
      {
        id: 'action-customize-courses',
        group: 'Actions',
        title: 'Customize courses',
        subtitle: 'Hide courses or fix period labels',
        icon: 'book',
        keywords: 'hide courses periods schedule edit menu',
        run: () => SGYR.courseEditor && SGYR.courseEditor.open()
      },
      {
        id: 'action-quick-settings',
        group: 'Actions',
        title: 'Display settings',
        icon: 'sliders',
        keywords: 'theme text size density motion quick settings',
        run: () => SGYR.quickSettings && SGYR.quickSettings.open()
      },
      {
        id: 'action-settings',
        group: 'Actions',
        title: 'Open Schoology Redesign settings',
        icon: 'sliders',
        keywords: 'options preferences text size font accessibility',
        run: () => {
          try {
            chrome.runtime.sendMessage({ type: 'sgyr:open-options' });
          } catch (err) {
            SGYR.log.debug('Could not open settings', err);
          }
        }
      },
      {
        id: 'action-restore',
        group: 'Actions',
        title: 'Restore original Schoology appearance',
        subtitle: 'Turn the redesign back on from the extension’s toolbar button',
        icon: 'restore',
        keywords: 'disable turn off original classic',
        run: () => SGYR.settingsStore.save({ enabled: false })
      }
    ];
    return items;
  }

  function allItems() {
    const items = [];
    const due = SGYR.homePage && SGYR.homePage.dueSoon ? SGYR.homePage.dueSoon() : [];
    for (const task of due) {
      items.push({
        id: 'due-' + task.url,
        group: 'Due soon',
        title: task.title,
        subtitle: [task.statusLabel, task.course].filter(Boolean).join(' · '),
        icon: task.state === 'overdue' ? 'alert' : 'clock',
        url: task.url,
        keywords: task.course
      });
    }
    for (const dest of SGYR.destinations.STATIC) {
      items.push({ id: 'go-' + dest.id, group: 'Go to', title: dest.title, icon: dest.icon, url: dest.url, keywords: dest.keywords, shortcutId: dest.shortcut });
    }
    for (const course of SGYR.courseNames.sortCourses(directory.courses)) {
      const shown = SGYR.courseNames.display(course.title, course.section, course.id);
      // Search matches both the simpler and the official name ("Eng", "English").
      items.push({ id: 'course-' + course.id, group: 'Courses', title: shown.name, subtitle: shown.meta, icon: 'book', url: course.url, keywords: 'course class ' + course.title + ' ' + (course.section || '') });
    }
    for (const group of directory.groups) {
      items.push({ id: 'group-' + group.id, group: 'Groups', title: group.title, icon: 'users', url: group.url, keywords: 'group' });
    }
    items.push(...actionItems());
    return items;
  }

  /* ------------------------------------------------------------------ */
  /* Matching                                                            */
  /* ------------------------------------------------------------------ */

  function isSubsequence(needle, hay) {
    let i = 0;
    for (const ch of hay) {
      if (ch === needle[i]) i += 1;
      if (i === needle.length) return true;
    }
    return false;
  }

  function score(item, query) {
    const title = item.title.toLowerCase();
    const hay = [title, item.subtitle || '', item.keywords || '', item.group].join(' ').toLowerCase();
    const tokens = query.split(/\s+/).filter(Boolean);
    if (tokens.length > 1) {
      if (!tokens.every((t) => hay.includes(t))) return 0;
      return 60 + (title.startsWith(tokens[0]) ? 10 : 0);
    }
    const q = tokens[0];
    if (title === q) return 100;
    if (title.startsWith(q)) return 90;
    if (title.split(/[\s\-–:·()/]+/).some((word) => word.startsWith(q))) return 80;
    if (title.includes(q)) return 70;
    if (hay.includes(q)) return 50;
    if (q.length >= 2 && isSubsequence(q, title)) return 30;
    return 0;
  }

  function highlight(title, query) {
    const q = query.split(/\s+/).filter(Boolean)[0] || '';
    const at = q ? title.toLowerCase().indexOf(q) : -1;
    if (at < 0) return [title];
    return [title.slice(0, at), h('mark', null, title.slice(at, at + q.length)), title.slice(at + q.length)];
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function optionEl(item, index, query) {
    const combo = shortcutFor(item.shortcutId);
    const meta = h('span', { class: 'sgyr-palette__meta' });
    if (combo) {
      meta.append(...SGYR.settingsStore.shortcuts.comboKeys(combo).map((k) => h('kbd', { class: 'sgyr-kbd' }, k)));
    } else if (item.url) {
      meta.append(icon('arrowRight', { size: 16 }));
    }
    const el = h('div', {
      role: 'option',
      id: 'sgyr-palette-option-' + index,
      class: 'sgyr-palette__option',
      'aria-selected': 'false',
      dataset: { index: String(index) }
    },
    h('span', { class: 'sgyr-palette__icon' }, icon(item.icon || 'arrowRight', { size: 18 })),
    h('span', { class: 'sgyr-palette__text' },
      h('span', { class: 'sgyr-palette__title' }, highlight(item.title, query)),
      item.subtitle ? h('span', { class: 'sgyr-palette__subtitle' }, item.subtitle) : null),
    meta);
    if (combo) el.setAttribute('aria-keyshortcuts', SGYR.settingsStore.shortcuts.comboAria(combo));
    return el;
  }

  function announce(message) {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      if (statusEl) statusEl.textContent = message;
    }, 250);
  }

  function render() {
    if (!listbox) return;
    const query = input.value.trim().toLowerCase();
    const items = allItems();
    const grouped = new Map(GROUP_ORDER.map((g) => [g, []]));
    for (const item of items) {
      const s = query ? score(item, query) : 1;
      if (s > 0) grouped.get(item.group).push({ item, s });
    }
    if (query) {
      // Always offer Schoology's own material search for the typed text.
      const raw = input.value.trim();
      grouped.get('Actions').unshift({
        s: 1000,
        item: {
          id: 'action-material-search',
          group: 'Actions',
          title: 'Search course materials for “' + raw + '”',
          subtitle: 'Opens Schoology’s search',
          icon: 'search',
          run: () => SGYR.navigation && SGYR.navigation.openNativeSearch(raw)
        }
      });
    }
    const limits = query ? GROUP_LIMIT_QUERY : GROUP_LIMIT;
    options = [];
    const groupEls = [];
    for (const group of GROUP_ORDER) {
      const entries = grouped.get(group);
      if (!entries.length) continue;
      if (query) entries.sort((a, b) => b.s - a.s);
      const labelId = 'sgyr-palette-group-' + group.toLowerCase().replace(/\s+/g, '-');
      const groupEl = h('div', { role: 'group', 'aria-labelledby': labelId, class: 'sgyr-palette__group' },
        h('div', { id: labelId, class: 'sgyr-palette__group-label' }, group));
      for (const { item } of entries.slice(0, limits[group])) {
        const el = optionEl(item, options.length, query);
        options.push({ item, el });
        groupEl.append(el);
      }
      groupEls.push(groupEl);
    }
    listbox.replaceChildren(...groupEls);
    const empty = options.length === 0;
    emptyState.hidden = !empty;
    listbox.hidden = empty;
    input.setAttribute('aria-expanded', String(!empty));
    if (empty) {
      emptyState.replaceChildren(
        h('strong', null, 'No matches for “' + input.value.trim() + '”.'),
        ' Try a course name, “grades”, “calendar” or “messages”.');
      announce('No results.');
    } else {
      announce(options.length + (options.length === 1 ? ' result.' : ' results.'));
    }
    setActive(options.length ? 0 : -1, { scroll: true });
  }

  function setActive(index, opts) {
    if (activeIndex >= 0 && options[activeIndex]) options[activeIndex].el.setAttribute('aria-selected', 'false');
    activeIndex = index;
    if (index < 0 || !options[index]) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const el = options[index].el;
    el.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', el.id);
    if (opts && opts.scroll) el.scrollIntoView({ block: 'nearest' });
  }

  function move(delta) {
    if (!options.length) return;
    let next = activeIndex + delta;
    if (next < 0) next = options.length - 1;
    if (next >= options.length) next = 0;
    setActive(next, { scroll: true });
  }

  function activate(index, newTab) {
    const entry = options[index];
    if (!entry) return;
    const { item } = entry;
    if (item.url) {
      close();
      if (newTab) window.open(item.url, '_blank', 'noopener');
      else location.assign(item.url);
      return;
    }
    if (item.run) {
      if (!item.keepOpen) close();
      SGYR.safe('palette action', item.run);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Help view                                                           */
  /* ------------------------------------------------------------------ */

  function showHelp() {
    if (!dialog) build();
    if (!dialog.open) open();
    mode = 'help';
    const s = settings();
    const sc = SGYR.settingsStore.shortcuts;
    const rows = [];
    const keyCaps = (combo) => sc.comboKeys(combo).map((k) => h('kbd', { class: 'sgyr-kbd' }, k));
    if (s.shortcutsEnabled) {
      for (const action of SGYR.settingsStore.SHORTCUT_ACTIONS) {
        const combo = s.shortcuts[action.id];
        rows.push(h('div', { class: 'sgyr-help__row' },
          h('dt', null, action.label),
          h('dd', null, combo ? keyCaps(combo) : h('span', { class: 'sgyr-muted' }, 'Not set'))));
      }
    }
    const paletteKeys = [
      ['Move between results', ['↑', '↓']],
      ['Open the highlighted result', ['Enter']],
      ['Open in a new tab', ['Shift', 'Enter']],
      ['Close', ['Esc']]
    ];
    helpView.replaceChildren(
      h('div', { class: 'sgyr-help__header' },
        h('h3', { id: 'sgyr-help-title', class: 'sgyr-help__title' }, 'Keyboard shortcuts'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => showSearch(true) } }, 'Back to search')),
      s.shortcutsEnabled
        ? h('dl', { class: 'sgyr-help__list', 'aria-labelledby': 'sgyr-help-title' }, rows)
        : h('p', { class: 'sgyr-muted' }, 'Keyboard shortcuts are turned off. Turn them on in Schoology Redesign settings.'),
      h('h4', { class: 'sgyr-help__subtitle' }, 'In this palette'),
      h('dl', { class: 'sgyr-help__list' }, paletteKeys.map(([label, keys]) => h('div', { class: 'sgyr-help__row' },
        h('dt', null, label), h('dd', null, keys.map((k) => h('kbd', { class: 'sgyr-kbd' }, k)))))),
      h('p', { class: 'sgyr-muted sgyr-help__note' }, 'Change or turn off shortcuts in Schoology Redesign settings.'));
    helpView.hidden = false;
    listbox.hidden = true;
    emptyState.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    announce('Keyboard shortcuts shown.');
    const back = helpView.querySelector('button');
    if (back) back.focus();
  }

  function showSearch(focusInput) {
    mode = 'search';
    helpView.hidden = true;
    render();
    if (focusInput) input.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Dialog                                                              */
  /* ------------------------------------------------------------------ */

  function build() {
    input = h('input', {
      type: 'text',
      id: 'sgyr-palette-input',
      class: 'sgyr-palette__input',
      role: 'combobox',
      'aria-expanded': 'true',
      'aria-controls': 'sgyr-palette-list',
      'aria-autocomplete': 'list',
      'aria-label': 'Search courses, pages and actions',
      'aria-describedby': 'sgyr-palette-hint',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      placeholder: 'Search courses, pages and actions…'
    });
    listbox = h('div', { id: 'sgyr-palette-list', role: 'listbox', 'aria-label': 'Results', class: 'sgyr-palette__list' });
    emptyState = h('p', { class: 'sgyr-palette__empty', hidden: true });
    statusEl = h('p', { class: 'sgyr-visually-hidden', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    helpView = h('section', { class: 'sgyr-help', 'aria-labelledby': 'sgyr-help-title', hidden: true });

    const closeButton = h('button', {
      type: 'button',
      class: 'sgyr-icon-button sgyr-palette__close',
      'aria-label': 'Close',
      on: { click: () => close() }
    }, icon('close', { size: 18 }));

    const hint = h('div', { id: 'sgyr-palette-hint', class: 'sgyr-palette__footer' },
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, '↑'), h('kbd', { class: 'sgyr-kbd' }, '↓'), ' move'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Enter'), ' open'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Shift'), h('kbd', { class: 'sgyr-kbd' }, 'Enter'), ' new tab'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Esc'), ' close'));

    dialog = owned(h('dialog', { id: 'sgyr-palette', class: 'sgyr-palette', 'aria-labelledby': 'sgyr-palette-title' },
      h('h2', { id: 'sgyr-palette-title', class: 'sgyr-visually-hidden' }, 'Search and go to'),
      h('div', { class: 'sgyr-palette__search' },
        icon('search', { size: 20, className: 'sgyr-palette__search-icon' }),
        input,
        closeButton),
      h('div', { class: 'sgyr-palette__body' }, listbox, emptyState, helpView),
      hint,
      statusEl));

    const signal = SGYR.session.signal;
    input.addEventListener('input', () => {
      if (mode !== 'search') showSearch(false);
      else render();
    }, { signal });
    input.addEventListener('keydown', onInputKeydown, { signal });
    listbox.addEventListener('click', (event) => {
      const option = event.target.closest('[role="option"]');
      if (option) activate(Number(option.dataset.index), event.shiftKey || event.metaKey || event.ctrlKey);
    }, { signal });
    listbox.addEventListener('pointermove', (event) => {
      const option = event.target.closest('[role="option"]');
      if (option && Number(option.dataset.index) !== activeIndex) setActive(Number(option.dataset.index));
    }, { signal });
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close();
    }, { signal });
    // Clicking the backdrop (the dialog element itself, outside its box) closes.
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) close();
    }, { signal });

    document.body.appendChild(dialog);
    SGYR.destinations.load().then((dir) => {
      directory = dir;
      if (dialog && dialog.open && mode === 'search') render();
    });
    SGYR.destinations.onUpdate((dir) => {
      directory = dir;
      if (dialog && dialog.open && mode === 'search') render();
    });
  }

  function onInputKeydown(event) {
    if (event.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'PageDown':
        event.preventDefault();
        move(5);
        break;
      case 'PageUp':
        event.preventDefault();
        move(-5);
        break;
      case 'Enter':
        if (mode !== 'search') return;
        event.preventDefault();
        activate(activeIndex, event.shiftKey || event.metaKey || event.ctrlKey);
        break;
      default:
        break;
    }
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) {
      input.focus();
      input.select();
      return;
    }
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.navigation) SGYR.navigation.close();
    input.value = '';
    mode = 'search';
    helpView.hidden = true;
    dialog.showModal();
    render();
    input.focus();
    SGYR.destinations.ensureFresh();
  }

  function close() {
    if (!dialog || !dialog.open) return;
    dialog.close();
    clearTimeout(statusTimer);
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function toggle() {
    if (dialog && dialog.open) close();
    else open();
  }

  function openHelp() {
    open();
    showHelp();
  }

  function stop() {
    if (dialog && dialog.open) dialog.close();
    clearTimeout(statusTimer);
    dialog = null;
    input = null;
    listbox = null;
    emptyState = null;
    statusEl = null;
    helpView = null;
    options = [];
    activeIndex = -1;
    returnFocus = null;
  }

  SGYR.palette = Object.freeze({ open, close, toggle, openHelp, stop, get isOpen() { return !!(dialog && dialog.open); } });
})();
