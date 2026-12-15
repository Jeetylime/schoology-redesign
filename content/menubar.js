/*
 * Redesign for Schoology — Minimal mode's menu bar (macOS style).
 *
 * In Minimal, Schoology's top bar is replaced by one thin bar that controls
 * all of Schoology:
 *   Left   Schoology · Go · Courses · Groups · View · Tools · Help menus.
 *   Right  Day · Search · Notifications · Messages · clock · your avatar
 *          (each opens a small panel: the feeds, today's schedule, account).
 * Behaves like a Mac menu bar: click a title to open, move across titles to
 * switch while one is open, submenus open on hover or →, arrow keys / Enter
 * / Escape / first letter work everywhere, and shortcuts are shown on the
 * right of each item.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.menubar) return;

  const { h, icon } = SGYR.dom;

  const ACCENTS = [
    ['blue', 'Blue', '#007aff'], ['purple', 'Purple', '#af52de'], ['pink', 'Pink', '#ff2d55'], ['red', 'Red', '#ff3b30'],
    ['orange', 'Orange', '#ff9500'], ['yellow', 'Yellow', '#ffcc00'], ['green', 'Green', '#28cd41'], ['graphite', 'Graphite', '#8e8e93']
  ];

  let bar = null;
  let layer = null;         // menus and panels live here, outside the bar, so
                            // their frosted glass blurs the page (not the bar)
  let titles = [];          // top-level menu buttons
  let openIndex = -1;       // which title is open
  let layers = [];          // open menu elements, [0] = top menu, then submenus
  let panel = null;         // open status panel { id, el }
  let clockTimer = 0;
  let countTimer = 0;
  let hoverTimer = 0;
  let stopFns = [];

  const settings = () => SGYR.state.settings || {};
  const save = (patch) => SGYR.settingsStore.save(patch);
  const go = (url) => { closeAll(); location.assign(url); };

  /* Shortcut labels ------------------------------------------------------------ */

  function combo(id) {
    const s = settings();
    if (!s.shortcutsEnabled || !s.shortcuts || !s.shortcuts[id]) return '';
    return SGYR.settingsStore.shortcuts.comboKeys(s.shortcuts[id]).join('');
  }

  function chord(key) {
    return settings().shortcutsEnabled ? 'G ' + key.toUpperCase() : '';
  }

  /* Menu contents --------------------------------------------------------------- */

  const sep = { separator: true };

  function appMenu() {
    return [
      { label: 'About Redesign for Schoology', run: () => SGYR.allSettings && SGYR.allSettings.open('whats-new') },
      sep,
      { label: 'Settings…', icon: 'sliders', run: () => SGYR.allSettings && SGYR.allSettings.open() },
      { label: 'Profile Menu…', run: () => SGYR.allSettings && SGYR.allSettings.open('menu') },
      sep,
      { label: 'Switch to Full Mode', run: () => save({ performance: 'full' }) },
      { label: 'Turn Off Redesign', run: () => save({ enabled: false }) },
      sep,
      { label: 'Account & Sign Out…', run: () => openPanel('account') }
    ];
  }

  function goMenu() {
    return [
      { label: 'Home', icon: 'home', href: '/home', shortcut: combo('home') || chord('h') },
      { label: 'My Courses', icon: 'book', href: '/courses', shortcut: combo('courses') || chord('c') },
      { label: 'Groups', icon: 'users', href: '/groups', shortcut: chord('u') },
      { label: 'Grade Report', icon: 'chart', href: '/grades/grades', shortcut: combo('grades') || chord('g') },
      { label: 'Calendar', icon: 'calendar', href: '/calendar', shortcut: combo('calendar') || chord('l') },
      { label: 'Messages', icon: 'mail', href: '/messages', shortcut: combo('messages') || chord('m') },
      { label: 'Notifications', icon: 'inbox', href: '/home/notifications' },
      { label: 'Resources', icon: 'folder', href: '/resources', shortcut: chord('r') },
      { label: 'More', submenu: () => [
        { label: 'Recent Activity', href: '/home/recent-activity' },
        { label: 'Course Dashboard', href: '/home/course-dashboard' },
        { label: 'Assignments', href: '/home/assignments' },
        { label: 'Mastery', href: '/mastery' },
        { label: 'Account Settings', href: '/settings/account' }
      ] },
      sep,
      { label: 'Back', run: () => { closeAll(); history.back(); }, shortcut: '⌘[' },
      { label: 'Forward', run: () => { closeAll(); history.forward(); }, shortcut: '⌘]' },
      sep,
      { label: 'Search Schoology…', icon: 'search', run: () => SGYR.palette && SGYR.palette.open(), shortcut: combo('palette') }
    ];
  }

  function courses() {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const list = (dir && dir.courses ? dir.courses : []).filter((c) => !SGYR.courseNames.isHidden(c.id));
    const shown = list.map((c) => {
      const when = SGYR.courseNames.schedule(c.section || '', c.id);
      return { c, name: SGYR.courseNames.simplify(c.title).name, when: when.label, sort: when.sort };
    });
    shown.sort((a, b) => (a.sort || 99) - (b.sort || 99));
    return shown;
  }

  function coursesMenu() {
    const items = courses().map(({ c, name, when }) => ({
      label: name,
      subject: SGYR.courseNames.subjectForId(c.id, c.title),
      // Just the period ("Period 1"), not the whole rotation note.
      right: when && when !== c.section ? when.split(' · ')[0] : '',
      href: '/course/' + c.id + '/materials',
      submenu: () => [
        { label: 'Materials', icon: 'folder', href: '/course/' + c.id + '/materials' },
        { label: 'Updates', icon: 'inbox', href: '/course/' + c.id + '/updates' },
        { label: 'Grades', icon: 'chart', href: '/course/' + c.id + '/student_grades' },
        { label: 'Mastery', icon: 'award', href: '/course/' + c.id + '/student_mastery' }
      ]
    }));
    return (items.length ? items : [{ label: 'No courses yet', disabled: true }]).concat([
      sep,
      { label: 'All Courses', href: '/courses' },
      { label: 'Customize Courses…', run: () => SGYR.courseEditor && SGYR.courseEditor.open() }
    ]);
  }

  function groupsMenu() {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const groups = dir && dir.groups ? dir.groups : [];
    const items = groups.slice(0, 20).map((g) => ({ label: g.title || g.name || 'Group', subject: SGYR.groupIcons ? SGYR.groupIcons.get(g.id, g.title || g.name) : null, icon: 'users', href: g.url || ('/group/' + g.id) }));
    return (items.length ? items : [{ label: 'No groups yet', disabled: true }]).concat([sep, { label: 'All Groups', href: '/groups' }]);
  }

  function viewMenu() {
    const s = settings();
    const steps = SGYR.settingsStore.TEXT_SCALE_STEPS;
    const at = Math.max(0, steps.indexOf(s.textScale));
    return [
      { label: 'Appearance', submenu: () => [
        { label: 'Auto', radio: true, checked: s.theme === 'system', run: () => save({ theme: 'system', baseTheme: 'system' }) },
        { label: 'Light', radio: true, checked: s.theme === 'light', run: () => save({ theme: 'light', baseTheme: 'light' }) },
        { label: 'Dark', radio: true, checked: s.theme === 'dark', run: () => save({ theme: 'dark', baseTheme: 'dark' }) },
        sep,
        { label: 'High Contrast', checked: s.theme === 'contrast', run: () => save(s.theme === 'contrast' ? { theme: s.baseTheme || 'system' } : { theme: 'contrast', baseTheme: s.theme }) }
      ] },
      { label: 'Accent Color', submenu: () => ACCENTS.map(([id, label, color]) => ({ label, dot: color, radio: true, checked: s.macAccent === id, run: () => save({ macAccent: id }) })) },
      { label: 'Toggle Light/Dark', shortcut: combo('toggleTheme'), run: () => SGYR.shortcuts && SGYR.shortcuts.toggleTheme() },
      sep,
      { label: 'Bigger Text', disabled: at >= steps.length - 1, shortcut: '', run: () => save({ textScale: steps[Math.min(steps.length - 1, at + 1)] }) },
      { label: 'Smaller Text', disabled: at <= 0, run: () => save({ textScale: steps[Math.max(0, at - 1)] }) },
      { label: 'Actual Size', disabled: s.textScale === 1, run: () => save({ textScale: 1 }) },
      sep,
      { label: 'Compact Spacing', checked: s.density === 'compact', run: () => save({ density: s.density === 'compact' ? 'standard' : 'compact' }) },
      { label: 'Full-Width Course Pages', checked: !!s.wideCourses, run: () => save({ wideCourses: !s.wideCourses }) },
      { label: 'Instant Pages', checked: !!s.instantPages, run: () => save({ instantPages: !s.instantPages }) },
      { label: 'Class Timer in Tab', checked: s.tabTimer !== false, run: () => save({ tabTimer: s.tabTimer === false }) },
      { label: 'New Post Alerts', checked: s.feedAlerts !== false, run: () => save({ feedAlerts: s.feedAlerts === false }) },
      sep,
      { label: 'Focus Mode', checked: !!(SGYR.features && SGYR.features.isFocus()), shortcut: combo('focus'), run: () => SGYR.features && SGYR.features.toggleFocus() }
    ];
  }

  function toolsMenu() {
    return [
      { label: 'Search…', icon: 'search', run: () => SGYR.palette && SGYR.palette.open(), shortcut: combo('palette') },
      { label: 'Quick Notes', icon: 'note', run: () => SGYR.notes && SGYR.notes.toggle(), shortcut: combo('notes') },
      sep,
      { label: 'Priorities…', icon: 'target', run: () => SGYR.features && SGYR.features.openStudyHall() },
      { label: 'Week Planner…', icon: 'grid', run: () => SGYR.features && SGYR.features.openPlanner(), shortcut: combo('planner') },
      { label: 'School Schedule…', icon: 'clock', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() },
      { label: 'Customize Courses…', icon: 'book', run: () => SGYR.courseEditor && SGYR.courseEditor.open() },
      sep,
      { label: 'Settings…', icon: 'sliders', run: () => SGYR.allSettings && SGYR.allSettings.open() }
    ];
  }

  function helpMenu() {
    return [
      { label: 'Keyboard Shortcuts', icon: 'keyboard', run: () => SGYR.palette && SGYR.palette.openHelp(), shortcut: combo('help') },
      { label: 'What’s New', icon: 'sparkle', run: () => SGYR.allSettings && SGYR.allSettings.open('whats-new') },
      sep,
      { label: 'Schoology Help Center', icon: 'external', href: 'https://uc.powerschool-docs.com/en/schoology/latest/', external: true }
    ];
  }

  const MENUS = [
    { label: 'Schoology', bold: true, items: appMenu },
    { label: 'Go', items: goMenu },
    { label: 'Courses', items: coursesMenu },
    { label: 'Groups', items: groupsMenu },
    { label: 'View', items: viewMenu },
    { label: 'Tools', items: toolsMenu },
    { label: 'Help', items: helpMenu }
  ];

  /* Menu engine ------------------------------------------------------------------ */

  function itemEl(item, depth) {
    if (item.separator) return h('div', { class: 'sgyr-mb__sep', role: 'separator' });
    const role = item.radio ? 'menuitemradio' : item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem';
    const attrs = {
      class: 'sgyr-mb__item' + (item.disabled ? ' is-disabled' : '') + (item.submenu ? ' has-sub' : ''),
      role,
      tabindex: '-1',
      'aria-disabled': item.disabled ? 'true' : null
    };
    if (item.checked !== undefined) attrs['aria-checked'] = String(!!item.checked);
    if (item.submenu) { attrs['aria-haspopup'] = 'menu'; attrs['aria-expanded'] = 'false'; }
    const lead = item.dot
      ? h('span', { class: 'sgyr-mb__dot', style: '--dot:' + item.dot })
      : item.subject
        ? h('span', { class: 'sgyr-subject-chip sgyr-mb__chip', 'data-sgyr-subject': item.subject, 'aria-hidden': 'true' })
        : item.icon ? icon(item.icon, { size: 14 }) : h('span', { class: 'sgyr-mb__noicon' });
    const children = [
      h('span', { class: 'sgyr-mb__check', 'aria-hidden': 'true' }, item.checked ? '✓' : ''),
      lead,
      h('span', { class: 'sgyr-mb__label' }, item.label),
      item.right ? h('span', { class: 'sgyr-mb__right' }, item.right) : null,
      item.shortcut ? h('span', { class: 'sgyr-mb__key' }, item.shortcut) : null,
      item.submenu ? h('span', { class: 'sgyr-mb__arrow', 'aria-hidden': 'true' }, '›') : null
    ];
    const el = item.href && !item.disabled
      ? h('a', Object.assign(attrs, { href: item.href }, item.external ? { target: '_blank', rel: 'noopener' } : {}), children)
      : h('div', attrs, children);
    el._item = item;
    el._depth = depth;
    el.addEventListener('pointerenter', () => {
      focusItem(el);
      clearTimeout(hoverTimer);
      // Hovering opens a submenu (and closes other ones) after a short pause.
      hoverTimer = setTimeout(() => {
        closeLayersAbove(depth);
        if (item.submenu && !item.disabled) openSub(el);
      }, item.submenu ? 120 : 200);
    });
    el.addEventListener('click', (event) => {
      if (item.disabled) { event.preventDefault(); return; }
      if (item.submenu && !item.href) { event.preventDefault(); openSub(el, true); return; }
      activate(el, event);
    });
    return el;
  }

  function menuEl(items, depth, label) {
    const el = h('div', { class: 'sgyr-mb__menu', role: 'menu', 'aria-label': label || 'Menu', 'data-depth': String(depth) },
      items.map((it) => itemEl(it, depth)));
    el.addEventListener('keydown', onMenuKey);
    return el;
  }

  function activate(el, event) {
    const item = el._item;
    if (!item || item.disabled) return;
    if (item.href) {
      // Let the link do it (keeps ⌘-click / middle-click new tabs).
      if (event && (event.metaKey || event.ctrlKey || event.shiftKey || event.button === 1 || item.external)) { closeAll(); return; }
      if (event) event.preventDefault();
      go(item.href);
      return;
    }
    closeAll(true);
    if (item.run) SGYR.safe('menu ' + item.label, item.run);
  }

  function focusItem(el) {
    if (!el || el.classList.contains('is-disabled')) return;
    const menu = el.parentElement;
    for (const x of menu.querySelectorAll('.sgyr-mb__item.is-hot')) x.classList.remove('is-hot');
    el.classList.add('is-hot');
    el.focus({ preventScroll: true });
  }

  function items(menu) {
    return Array.from(menu.querySelectorAll(':scope > .sgyr-mb__item:not(.is-disabled)'));
  }

  function place(menu, anchorRect, side) {
    menu.style.visibility = 'hidden';
    layer.append(menu);
    const r = menu.getBoundingClientRect();
    let left;
    let top;
    if (side === 'right') {
      left = anchorRect.right - 4;
      top = anchorRect.top - 5;
      if (left + r.width > innerWidth - 4) left = anchorRect.left - r.width + 4;
    } else {
      left = side === 'end' ? anchorRect.right - r.width : anchorRect.left;
      top = anchorRect.bottom + 1;
    }
    left = Math.max(4, Math.min(left, innerWidth - r.width - 4));
    top = Math.max(4, Math.min(top, innerHeight - r.height - 4));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    menu.style.visibility = '';
  }

  function closeLayersAbove(depth) {
    while (layers.length > depth + 1) {
      const m = layers.pop();
      if (m._owner) { m._owner.setAttribute('aria-expanded', 'false'); m._owner.classList.remove('is-open'); }
      m.remove();
    }
  }

  function openSub(itemElm, focusFirst) {
    const depth = itemElm._depth;
    if (layers[depth + 1] && layers[depth + 1]._owner === itemElm) { if (focusFirst) focusItem(items(layers[depth + 1])[0]); return; }
    closeLayersAbove(depth);
    const sub = menuEl(itemElm._item.submenu(), depth + 1, itemElm._item.label);
    sub._owner = itemElm;
    itemElm.setAttribute('aria-expanded', 'true');
    itemElm.classList.add('is-open');
    place(sub, itemElm.getBoundingClientRect(), 'right');
    layers.push(sub);
    if (focusFirst) focusItem(items(sub)[0]);
  }

  function openMenu(index, focusFirst) {
    closePanel();
    closeLayersAbove(-1);
    openIndex = index;
    titles.forEach((t, i) => { t.classList.toggle('is-open', i === index); t.setAttribute('aria-expanded', String(i === index)); });
    if (index < 0) return;
    const spec = MENUS[index];
    const menu = menuEl(SGYR.safe('menu ' + spec.label, spec.items) || [], 0, spec.label);
    place(menu, titles[index].getBoundingClientRect(), 'below');
    layers.push(menu);
    if (focusFirst) focusItem(items(menu)[0]);
    else { menu.tabIndex = -1; menu.focus({ preventScroll: true }); }
  }

  function closeAll(keepFocus) {
    const wasOpen = openIndex;
    closeLayersAbove(-1);
    openIndex = -1;
    titles.forEach((t) => { t.classList.remove('is-open'); t.setAttribute('aria-expanded', 'false'); });
    closePanel();
    if (!keepFocus && wasOpen >= 0 && bar && bar.contains(document.activeElement)) document.activeElement.blur();
  }

  function onMenuKey(event) {
    const menu = event.currentTarget;
    const depth = Number(menu.dataset.depth);
    const list = items(menu);
    const hot = menu.querySelector('.sgyr-mb__item.is-hot');
    const at = list.indexOf(hot);
    const key = event.key;
    let handled = true;
    if (key === 'ArrowDown') focusItem(list[(at + 1) % list.length] || list[0]);
    else if (key === 'ArrowUp') focusItem(list[(at - 1 + list.length) % list.length] || list[list.length - 1]);
    else if (key === 'Home') focusItem(list[0]);
    else if (key === 'End') focusItem(list[list.length - 1]);
    else if (key === 'ArrowRight') {
      if (hot && hot._item.submenu) openSub(hot, true);
      else openMenu((openIndex + 1) % MENUS.length, true);
    } else if (key === 'ArrowLeft') {
      if (depth > 0) { const owner = menu._owner; closeLayersAbove(depth - 1); focusItem(owner); }
      else openMenu((openIndex - 1 + MENUS.length) % MENUS.length, true);
    } else if (key === 'Enter' || key === ' ') {
      if (hot) { if (hot._item.submenu && !hot._item.href) openSub(hot, true); else activate(hot, null); }
    } else if (key === 'Escape') {
      if (depth > 0) { const owner = menu._owner; closeLayersAbove(depth - 1); focusItem(owner); }
      else { const t = titles[openIndex]; closeAll(true); if (t) t.focus(); }
    } else if (key === 'Tab') {
      closeAll();
      handled = false;
    } else if (key.length === 1 && /\S/.test(key)) {
      // First letter jumps to the next item starting with it.
      const k = key.toLowerCase();
      const order = list.slice(at + 1).concat(list.slice(0, at + 1));
      const hit = order.find((el) => (el.textContent || '').trim().replace(/^[✓•]/, '').trim().toLowerCase().startsWith(k));
      if (hit) focusItem(hit);
    } else handled = false;
    if (handled) { event.preventDefault(); event.stopPropagation(); }
  }

  /* Status panels ------------------------------------------------------------------ */

  function openPanel(id, anchor, viaKeyboard) {
    if (panel && panel.id === id) { closePanel(); return; }
    closeLayersAbove(-1);
    openIndex = -1;
    titles.forEach((t) => { t.classList.remove('is-open'); t.setAttribute('aria-expanded', 'false'); });
    closePanel();
    const AV = SGYR.accountViews;
    const AM = SGYR.accountMenu;
    const done = () => closeAll();
    const openOriginal = (k) => go(k === 'messages' ? '/messages' : '/home/notifications');
    let content = null;
    if (id === 'notifications' && AV) content = AV.notificationsView({ onBack: done, openOriginal, headerCount: AM && AM.rawUnread });
    else if (id === 'messages' && AV) content = AV.messagesView({ onBack: done, openOriginal, headerCount: AM && AM.rawUnread });
    else if (id === 'account' && AV && AM) content = AV.profileView({ onBack: done, profile: AM.profile(), button: AM.originalButton ? AM.originalButton('profile') : null });
    else if (id === 'today') content = todayPanel();
    if (!content) return;
    const el = h('div', { class: 'sgyr-mb__panel sgyr-mb__panel--' + id, role: 'dialog', 'aria-label': id }, content);
    el.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); const back = statusEls[id]; closePanel(); if (back) back.focus(); }
    });
    const btn = anchor || statusEls[id];
    if (btn) { btn.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); }
    place(el, (btn || bar).getBoundingClientRect(), 'end');
    panel = { id, el, btn };
    // Keyboard: focus the first control. Mouse: focus the panel itself, so
    // no focus ring shows on a link the pointer never touched.
    const first = el.querySelector('a[href], button:not(.sgyr-qs__back)');
    if (viaKeyboard && first) first.focus({ preventScroll: true });
    else { el.tabIndex = -1; el.focus({ preventScroll: true }); }
  }

  function closePanel() {
    if (!panel) return;
    if (panel.btn) { panel.btn.classList.remove('is-open'); panel.btn.setAttribute('aria-expanded', 'false'); }
    panel.el.remove();
    panel = null;
  }

  function todayPanel() {
    const now = new Date();
    const S = SGYR.schedule;
    const date = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const rows = [];
    try {
      const st = S.status(now);
      if (st.state === 'class') {
        rows.push(line('Now', st.now.label + (st.now.course ? ' · ' + courseName(st.now.course) : ''), 'until ' + S.timeLabel(st.now.end)));
        if (st.next) rows.push(line('Next', st.next.label + (st.next.course ? ' · ' + courseName(st.next.course) : ''), S.timeLabel(st.next.start)));
      } else if (st.next) {
        rows.push(line('Next', st.next.label + (st.next.course ? ' · ' + courseName(st.next.course) : ''), S.timeLabel(st.next.start)));
      } else if (st.state === 'off') {
        rows.push(line('No school', st.nextDay ? 'Next: ' + new Date(st.nextDay).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '', ''));
      } else {
        rows.push(line('School’s out', 'All classes are over.', ''));
      }
    } catch (err) { /* no schedule */ }
    const events = h('div', { class: 'sgyr-mb__events' }, h('p', { class: 'sgyr-mb__muted' }, 'Loading events…'));
    if (SGYR.accountViews && SGYR.accountViews.upcoming) {
      SGYR.accountViews.upcoming().then((list) => {
        const top = (list || []).slice(0, 5);
        events.replaceChildren(...(top.length ? top.map((e) => h('a', { class: 'sgyr-mb__event', href: e.url || '/calendar' }, h('span', { class: 'sgyr-mb__event-date' }, shortDate(e.date)), h('span', null, e.title))) : [h('p', { class: 'sgyr-mb__muted' }, 'No upcoming events.')]));
      }).catch(() => events.replaceChildren(h('p', { class: 'sgyr-mb__muted' }, 'Couldn’t load events.')));
    }
    return h('div', { class: 'sgyr-mb__today' },
      h('p', { class: 'sgyr-mb__today-date' }, date),
      h('p', { class: 'sgyr-mb__today-day' }, dayText()),
      h('div', { class: 'sgyr-mb__today-rows' }, rows),
      h('p', { class: 'sgyr-mb__section' }, 'Upcoming'),
      events,
      h('a', { class: 'sgyr-mb__panel-link', href: '/calendar' }, 'Open Calendar'));
  }

  /** "Monday, January 11, 2027" → "Jan 11". */
  function shortDate(text) {
    const m = /([A-Za-z]+)\s+(\d+)/.exec(text || '');
    return m ? m[1].slice(0, 3) + ' ' + m[2] : text;
  }

  function line(label, text, time) {
    return h('div', { class: 'sgyr-mb__line' }, h('span', { class: 'sgyr-mb__line-label' }, label), h('span', { class: 'sgyr-mb__line-text' }, text), h('span', { class: 'sgyr-mb__line-time' }, time));
  }

  function courseName(course) {
    if (typeof course === 'string') return SGYR.courseNames.simplify(course).name;
    return SGYR.courseNames.simplify(course.title || course.name || '').name;
  }

  function dayText() {
    try {
      const now = new Date();
      const day = SGYR.schedule.dayOf(now);
      if (!day) return 'No school today';
      const kind = SGYR.schedule.kindOf(now);
      return (SGYR.schedule.dayLabel(day) || 'School today') + (kind === 'delay' ? ' · Delay' : kind === 'half' ? ' · Half day' : '');
    } catch (err) { return ''; }
  }

  /* Bar ----------------------------------------------------------------------------- */

  const statusEls = {};

  function statusButton(id, label, content) {
    const b = h('button', { type: 'button', class: 'sgyr-mb__status', 'data-status': id, 'aria-label': label, 'aria-haspopup': 'dialog', 'aria-expanded': 'false' }, content);
    b.addEventListener('pointerdown', (event) => { if (event.button === 0 && event.pointerType === 'mouse') { event.preventDefault(); openPanel(id, b); } });
    b.addEventListener('click', (event) => { if (event.detail === 0) openPanel(id, b, true); });
    statusEls[id] = b;
    return b;
  }

  function counts() {
    const AM = SGYR.accountMenu;
    for (const kind of ['notifications', 'messages']) {
      const b = statusEls[kind];
      if (!b) continue;
      const n = AM && AM.unreadCount ? AM.unreadCount(kind) : 0;
      const badge = b.querySelector('.sgyr-mb__count');
      const text = n > 99 ? '99+' : n ? String(n) : '';
      if (badge.textContent !== text) badge.textContent = text;
      b.setAttribute('aria-label', (kind === 'notifications' ? 'Notifications' : 'Messages') + (n ? ', ' + n + ' unread' : ''));
    }
  }

  function tick() {
    if (!bar) return;
    const now = new Date();
    const clock = bar.querySelector('.sgyr-mb__clock');
    const text = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '  ' + now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    if (clock.textContent !== text) clock.textContent = text;
    const day = bar.querySelector('.sgyr-mb__day');
    const d = dayText();
    if (day.textContent !== d) day.textContent = d;
    day.hidden = !d;
  }

  function build() {
    titles = MENUS.map((spec, i) => {
      const t = h('button', { type: 'button', class: 'sgyr-mb__title' + (spec.bold ? ' is-app' : ''), role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, spec.label);
      t.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || event.pointerType !== 'mouse') return;
        event.preventDefault();
        if (openIndex === i) closeAll(); else openMenu(i, false);
      });
      t.addEventListener('click', (event) => { if (event.detail === 0) openMenu(openIndex === i ? -1 : i, true); });
      // While any menu is open, moving across the titles switches menus.
      t.addEventListener('pointerenter', () => { if (openIndex >= 0 && openIndex !== i) openMenu(i, false); });
      t.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openMenu(i, true); }
        else if (event.key === 'ArrowRight') { event.preventDefault(); titles[(i + 1) % titles.length].focus(); }
        else if (event.key === 'ArrowLeft') { event.preventDefault(); titles[(i - 1 + titles.length) % titles.length].focus(); }
      });
      return t;
    });

    const AM = SGYR.accountMenu;
    const who = AM && AM.profile ? AM.profile() : { name: '', avatar: '' };
    const avatar = who.avatar ? h('img', { class: 'sgyr-mb__avatar', src: who.avatar, alt: '' }) : h('span', { class: 'sgyr-mb__avatar is-blank' }, (who.name || '?').charAt(0));

    bar = SGYR.dom.owned(h('div', { id: 'sgyr-mb', class: 'sgyr-mb' },
      h('div', { class: 'sgyr-mb__left', role: 'menubar', 'aria-label': 'Schoology' },
        h('a', { class: 'sgyr-mb__logo', href: '/home', 'aria-label': 'Home' }, h('span', { class: 'sgyr-mb__logo-mark', 'aria-hidden': 'true' }, icon('check', { size: 11 }))),
        titles),
      h('div', { class: 'sgyr-mb__right' },
        h('span', { class: 'sgyr-mb__day', hidden: true }),
        h('button', { type: 'button', class: 'sgyr-mb__status', 'aria-label': 'Search Schoology', on: { click: () => SGYR.palette && SGYR.palette.open() } }, icon('search', { size: 14 })),
        statusButton('notifications', 'Notifications', [icon('inbox', { size: 14 }), h('span', { class: 'sgyr-mb__count' })]),
        statusButton('messages', 'Messages', [icon('mail', { size: 14 }), h('span', { class: 'sgyr-mb__count' })]),
        statusButton('today', 'Today and upcoming events', h('span', { class: 'sgyr-mb__clock' })),
        statusButton('account', 'Account', avatar))));
    layer = SGYR.dom.owned(h('div', { id: 'sgyr-mb-layer', class: 'sgyr-mb-layer' }));
    document.body.prepend(bar);
    bar.after(layer);
  }

  function onDocPointer(event) {
    if (!bar) return;
    if (bar.contains(event.target) || (layer && layer.contains(event.target))) return;
    if (openIndex >= 0 || panel) closeAll(true);
  }

  function start() {
    if (bar || !SGYR.minimal()) return;
    build();
    tick();
    counts();
    clockTimer = setInterval(() => { if (!document.hidden) tick(); }, 15000);
    countTimer = setInterval(() => { if (!document.hidden) counts(); }, 4000);
    const signal = SGYR.session.signal;
    document.addEventListener('pointerdown', onDocPointer, { capture: true, signal });
    window.addEventListener('blur', () => closeAll(true), { signal });
    window.addEventListener('resize', () => closeAll(true), { signal });
    if (SGYR.accountViews && SGYR.accountViews.onCounts) stopFns.push(SGYR.accountViews.onCounts(counts));
  }

  function stop() {
    clearInterval(clockTimer);
    clearInterval(countTimer);
    clearTimeout(hoverTimer);
    while (stopFns.length) SGYR.safe('menubar stop', stopFns.pop());
    closeAll(true);
    if (bar) bar.remove();
    if (layer) layer.remove();
    bar = null;
    layer = null;
    titles = [];
  }

  /** Re-read counts and the clock now (settings change, after an action). */
  function refresh() {
    if (!bar) return;
    tick();
    counts();
  }

  SGYR.menubar = Object.freeze({ start, stop, refresh, openPanel: (id) => { if (bar) openPanel(id, null, true); }, ACCENTS, get element() { return bar; } });
})();
