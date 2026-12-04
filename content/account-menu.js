/*
 * Schoology Redesign — one fold-out menu for the header's right side.
 *
 * Schoology's own Search, Apps, Calendar, Messages, Notifications and
 * profile buttons stay in the (React) header but are hidden by CSS
 * (html[data-sgyr-fold]); nothing is moved or removed. An extension-owned
 * trigger (your avatar, with a dot when something is unread) opens a panel
 * with custom two-tone icons:
 *   Search            → command palette
 *   Notifications     → Schoology's Notifications dropdown (unread count)
 *   Messages          → Schoology's Messages dropdown (unread count)
 *   Calendar          → /calendar
 *   Apps              → Schoology's Apps dropdown
 *   Profile & account → Schoology's profile menu (Profile, Settings, Log out)
 *   Display settings, School schedule
 * Schoology's dropdowns open in place of the panel, anchored under the
 * trigger (styles/account-menu.css). Disclosure pattern: Escape and
 * clicking elsewhere close it, focus returns to the trigger.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.accountMenu) return;

  const { h, owned, icon } = SGYR.dom;

  // Custom two-tone icons (24×24): a soft filled shape (currentColor at low
  // opacity) under a 1.8px stroke.
  const ICONS = {
    search: ['M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13z', 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.4 15.4 20 20M8 10.5a2.5 2.5 0 0 1 2.5-2.5'],
    bell: ['M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15z', 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0'],
    mail: ['M3.5 6.5h17v11a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z', 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v11A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5v-11A1.5 1.5 0 0 1 5 5zM4 7l8 6 8-6'],
    calendar: ['M3.5 9.5h17v9A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5z', 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v12A1.5 1.5 0 0 1 19 20H5a1.5 1.5 0 0 1-1.5-1.5v-12A1.5 1.5 0 0 1 5 5zM3.5 9.5h17M8 3v4M16 3v4M8 13.5h.01M12 13.5h.01M16 13.5h.01M8 16.5h.01M12 16.5h.01'],
    apps: ['M4 4h6v6H4zM14 14h6v6h-6z', 'M5 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM15 4h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM5 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1zM15 14h4a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1z'],
    user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0'],
    sliders: ['M14 4.5h3v4h-3zM7 15.5h3v4H7z', 'M4 6.5h10M17 6.5h3M14 4.5h3v4h-3zM4 17.5h3M10 17.5h10M7 15.5h3v4H7z'],
    clock: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2'],
    book: ['M5 4.5h10.5a2 2 0 0 1 2 2V19H7a2 2 0 0 1-2-2z', 'M5 17V6.5a2 2 0 0 1 2-2h12V17H7a2 2 0 0 0-2 2 2 2 0 0 0 2 2h12M9 8.5h6'],
    chart: ['M4 20V10h4v10zM10 20V4h4v16zM16 20v-7h4v7z', 'M4 20h16M5 20V11h3v9M10.5 20V5h3v15M16 20v-7h3v7'],
    users: ['M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.5a6.5 6.5 0 0 1 3.5 5.5'],
    folder: ['M3.5 7.5h17V18a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z', 'M3.5 6.5A1.5 1.5 0 0 1 5 5h4.5l2 2.5H19a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18z'],
    grid: ['M4 4h7v7H4z', 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
    sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4'],
    moon: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z', 'M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
    due: ['M5 5h14v14H5z', 'M6.5 4h11A1.5 1.5 0 0 1 19 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5v-13A1.5 1.5 0 0 1 6.5 4zM9 3v3M15 3v3M8.5 12.5l2.5 2.5 4.5-5'],
    chevron: [null, 'M6 9l6 6 6-6']
  };

  function glyph(name, size) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(size || 20));
    svg.setAttribute('height', String(size || 20));
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    svg.classList.add('sgyr-am__glyph');
    const [fill, stroke] = ICONS[name];
    if (fill) {
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', fill);
      p.setAttribute('fill', 'currentColor');
      p.setAttribute('opacity', '0.18');
      svg.appendChild(p);
    }
    const s = document.createElementNS(ns, 'path');
    s.setAttribute('d', stroke);
    s.setAttribute('fill', 'none');
    s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '1.8');
    s.setAttribute('stroke-linecap', 'round');
    s.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(s);
    return svg;
  }

  let wrap = null;
  let trigger = null;
  let panel = null;
  let mainView = null;
  let settingsView = null;
  let timer = 0;
  let resizeObserver = null;

  /* Schoology's original controls ---------------------------------------- */

  function rightList() {
    const lists = document.querySelectorAll('#header nav[aria-label="Header Navigation"] > ul');
    return lists.length > 1 ? lists[lists.length - 1] : null;
  }

  function original(kind) {
    const list = rightList();
    if (!list) return null;
    const buttons = Array.from(list.querySelectorAll('button, a'));
    const label = (el) => (el.getAttribute('aria-label') || '').toLowerCase();
    switch (kind) {
      case 'messages': return buttons.find((b) => /message/.test(label(b))) || null;
      case 'notifications': return buttons.find((b) => /notification/.test(label(b))) || null;
      case 'calendar': return buttons.find((b) => /calendar/.test(label(b))) || null;
      case 'search': return buttons.find((b) => /^search/.test(label(b))) || null;
      case 'apps': {
        const li = list.children[1];
        return li ? li.querySelector('button') : null;
      }
      case 'profile': {
        const li = list.lastElementChild;
        return li ? li.querySelector('button') : null;
      }
      default: return null;
    }
  }

  // Fake unread counts added by the Developer view; never saved.
  const devExtra = { notifications: 0, messages: 0 };

  function unread(kind) {
    const el = original(kind);
    const m = /(\d+)\s+unread/i.exec((el && el.getAttribute('aria-label')) || '');
    return (m ? Number(m[1]) : 0) + (devExtra[kind] || 0);
  }

  /* Dev panel ---------------------------------------------------------------- */

  function devBump(kind, n) {
    devExtra[kind] = n === 0 ? 0 : Math.max(0, devExtra[kind] + n);
    renderTrigger();
    if (isOpen() && currentView === 'main') buildPanel();
  }

  // Hidden way into the Developer view: 5 quick clicks (or Alt-click) on the name.
  let secretClicks = [];
  function secretTap(event) {
    const t = Date.now();
    secretClicks = secretClicks.filter((x) => t - x < 2500).concat(t);
    if (event.altKey || secretClicks.length >= 5) {
      secretClicks = [];
      showView('dev');
    }
  }

  function profileInfo() {
    const button = original('profile');
    const img = button && button.querySelector('img');
    const name = button ? button.textContent.replace(/\s+/g, ' ').trim() : '';
    return { name, avatar: img ? img.getAttribute('src') : '' };
  }

  /* Trigger ---------------------------------------------------------------- */

  // Unread kinds shown as chips in the trigger pill: icon tells which.
  const BADGES = [
    { kind: 'notifications', icon: 'bell', tone: 'amber', one: 'new notification', many: 'new notifications' },
    { kind: 'messages', icon: 'mail', tone: 'teal', one: 'new message', many: 'new messages' }
  ];
  const lastCount = {};
  const fresh = {}; // kind -> timestamp until which the label stays expanded

  function badge(spec, count) {
    const isNew = fresh[spec.kind] > Date.now();
    return h('span', { class: 'sgyr-am__badge sgyr-am__badge--' + spec.tone + (isNew ? ' is-new' : ''), 'data-kind': spec.kind, 'aria-hidden': 'true' },
      glyph(spec.icon, 13),
      h('span', { class: 'sgyr-am__badge-count' }, count > 99 ? '99+' : String(count)),
      h('span', { class: 'sgyr-am__badge-label' }, count === 1 ? spec.one : spec.many));
  }

  /** 0–1 through the current class, or null when not in one. */
  function periodProgress() {
    const S = SGYR.schedule;
    if (!S) return null;
    try {
      const st = S.status();
      return st.state === 'class' && st.now ? S.progress(st.now) : null;
    } catch (err) {
      return null;
    }
  }

  function renderTrigger() {
    if (!trigger) return;
    const { name, avatar } = profileInfo();
    const parts = [];
    const now = Date.now();
    for (const spec of BADGES) {
      const count = unread(spec.kind);
      // A count that went up gets a pop and its label for a few seconds.
      if (lastCount[spec.kind] !== undefined && count > lastCount[spec.kind]) {
        fresh[spec.kind] = now + 5000;
        setTimeout(renderTrigger, 5100);
      }
      lastCount[spec.kind] = count;
      if (count) parts.push({ spec, count });
    }
    const ring = periodProgress();
    trigger.replaceChildren(...[
      h('span', { class: 'sgyr-am__ring' + (ring === null ? '' : ' is-live'), style: ring === null ? '' : '--sgyr-ring: ' + ring.toFixed(3), title: ring === null ? '' : Math.round(ring * 100) + '% through this period' },
        avatar ? h('img', { class: 'sgyr-am__avatar', src: avatar, alt: '' }) : h('span', { class: 'sgyr-am__avatar sgyr-am__avatar--blank' }, glyph('user', 18))),
      parts.length ? h('span', { class: 'sgyr-am__badges' }, parts.map((p) => badge(p.spec, p.count))) : null,
      glyph('chevron', 14)
    ].filter(Boolean));
    const said = parts.map((p) => p.count + ' ' + (p.count === 1 ? p.spec.one : p.spec.many)).join(', ');
    trigger.setAttribute('aria-label', 'Menu' + (name ? ' for ' + name : '') + (said ? ', ' + said : ''));
    trigger.title = said ? said.charAt(0).toUpperCase() + said.slice(1) : '';
  }

  function place() {
    if (!wrap) return;
    const header = document.getElementById('header');
    const nav = document.querySelector('#header nav[aria-label="Header Navigation"]');
    if (!header || !nav) return;
    // Against the window's right edge (the header content is centred on
    // wide screens, which left the button mid-screen).
    wrap.style.top = Math.round(header.getBoundingClientRect().top + window.scrollY + header.offsetHeight / 2) + 'px';
    wrap.style.right = (window.innerWidth < 768 ? 12 : 20) + 'px';
  }

  /* Panel ------------------------------------------------------------------ */

  function item(opts) {
    const content = [
      opts.subject
        ? h('span', { class: 'sgyr-am__icon sgyr-subject-chip', 'data-sgyr-subject': opts.subject, 'aria-hidden': 'true' })
        : h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + opts.tone }, glyph(opts.icon, 20)),
      h('span', { class: 'sgyr-am__label' }, opts.label, opts.sub ? h('span', { class: 'sgyr-am__sub-label' }, opts.sub) : null),
      opts.count ? h('span', { class: 'sgyr-am__count' }, String(opts.count)) : null,
      opts.hint ? h('kbd', { class: 'sgyr-am__hint', 'aria-hidden': 'true' }, opts.hint) : null
    ];
    const attrs = { class: 'sgyr-am__item', 'aria-label': opts.label + (opts.sub ? ', ' + opts.sub : '') + (opts.count ? ', ' + opts.count + ' unread' : '') };
    if (opts.title) attrs.title = opts.title;
    if (opts.tile) attrs['data-tile'] = opts.tile;
    return opts.href
      ? h('a', Object.assign(attrs, { href: opts.href }), content)
      : h('button', Object.assign(attrs, { type: 'button', on: { click: () => { if (!opts.keepOpen) close(false); opts.run(); } } }), content);
  }

  function openOriginal(kind) {
    const el = original(kind);
    if (!el) return;
    SGYR.appearance.setFlag('fold-open', kind);
    const LABEL = { notifications: 'notifications', messages: 'Messages', apps: 'Apps' };
    if (LABEL[kind] && SGYR.island) SGYR.island.opening(LABEL[kind]);
    // Let our panel close first so Schoology's dropdown takes focus.
    requestAnimationFrame(() => el.click());
  }

  /* Tiles ------------------------------------------------------------------ */

  // Four pinned tiles (kv 'sgyrTiles'); right-click or long-press to swap.
  const TILE_KEY = 'sgyrTiles';
  const DEFAULT_TILES = ['notifications', 'messages', 'calendar', 'apps'];
  let tiles = DEFAULT_TILES.slice();
  let nextEvent = null;

  const TILES = {
    notifications: () => ({ icon: 'bell', tone: 'amber', label: 'Notifications', count: unread('notifications'), keepOpen: true, run: () => showView('notifications') }),
    messages: () => ({ icon: 'mail', tone: 'teal', label: 'Messages', count: unread('messages'), keepOpen: true, run: () => showView('messages') }),
    calendar: () => ({ icon: 'calendar', tone: 'rose', label: 'Calendar', href: '/calendar', sub: nextEvent ? nextEvent.date : '', title: nextEvent ? 'Next: ' + nextEvent.title + ' · ' + nextEvent.date : '' }),
    apps: () => ({ icon: 'apps', tone: 'violet', label: 'Apps', run: () => openOriginal('apps') }),
    grades: () => ({ icon: 'chart', tone: 'blue', label: 'Grades', keepOpen: true, run: () => showView('grades') }),
    due: () => ({ icon: 'due', tone: dueInfo ? dueInfo.tone : 'amber', label: 'Due', sub: dueInfo ? dueInfo.label : '', count: dueInfo ? dueInfo.count : 0, keepOpen: true, run: () => showView('due') }),
    groups: () => ({ icon: 'users', tone: 'teal', label: 'Groups', href: '/groups/my' }),
    resources: () => ({ icon: 'folder', tone: 'amber', label: 'Resources', href: '/resources' }),
    courses: () => ({ icon: 'book', tone: 'violet', label: 'Courses', href: '/courses' })
  };
  const TILE_NAMES = { notifications: 'Notifications', messages: 'Messages', calendar: 'Calendar', apps: 'Apps', due: 'Due', grades: 'Grades', groups: 'Groups', resources: 'Resources', courses: 'Courses' };
  let dueInfo = null;

  function courseTile(id) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const course = dir && dir.courses.find((c) => String(c.id) === id);
    if (!course) return null;
    const name = SGYR.courseNames.simplify(course.title).name;
    return { subject: SGYR.courseNames.subjectForId(id, course.title), tone: 'slate', label: name, href: '/course/' + id + '/materials', title: name };
  }

  function tileOpts(key) {
    if (key.startsWith('course:')) return courseTile(key.slice(7));
    return TILES[key] ? TILES[key]() : null;
  }

  async function loadTiles() {
    const saved = await SGYR.settingsStore.kv.get(TILE_KEY, null).catch(() => null);
    if (Array.isArray(saved) && saved.length === 4) tiles = saved;
  }

  function setTile(index, key) {
    const next = tiles.slice();
    const already = next.indexOf(key);
    if (already >= 0) next[already] = next[index]; // swap places
    next[index] = key;
    tiles = next;
    SGYR.settingsStore.kv.set(TILE_KEY, tiles).catch(() => {});
    buildPanel();
    fitHeight();
    refreshExtras();
  }

  /** Small picker over the grid: choose what a tile shows. */
  function openPicker(index, anchor) {
    closePicker();
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const courses = (dir ? dir.courses : []).filter((c) => !SGYR.courseNames.isHidden(c.id));
    const choice = (key, label) => h('button', {
      type: 'button',
      class: 'sgyr-am__pick' + (tiles[index] === key ? ' is-on' : ''),
      role: 'menuitemradio',
      'aria-checked': String(tiles[index] === key),
      on: { click: () => { closePicker(); setTile(index, key); } }
    }, label);
    const picker = h('div', { class: 'sgyr-am__picker', role: 'menu', 'aria-label': 'Choose a tile' },
      h('div', { class: 'sgyr-am__pick-h' }, 'Show in this tile'),
      h('div', { class: 'sgyr-am__pick-grid' }, Object.keys(TILE_NAMES).map((k) => choice(k, TILE_NAMES[k]))),
      courses.length ? h('div', { class: 'sgyr-am__pick-h' }, 'A course') : null,
      courses.length ? h('div', { class: 'sgyr-am__pick-list' }, courses.map((c) => choice('course:' + c.id, SGYR.courseNames.simplify(c.title).name))) : null,
      h('button', { type: 'button', class: 'sgyr-am__pick-reset', on: { click: () => { closePicker(); tiles = DEFAULT_TILES.slice(); SGYR.settingsStore.kv.set(TILE_KEY, tiles).catch(() => {}); buildPanel(); fitHeight(); } } }, 'Reset tiles'));
    mainView.append(picker);
    const a = anchor.getBoundingClientRect();
    const m = mainView.getBoundingClientRect();
    const top = Math.round(a.bottom - m.top + 6);
    picker.style.top = top + 'px';
    // Fit inside the panel (it clips): scroll within what's left below.
    picker.style.maxHeight = Math.max(160, mainView.clientHeight - top - 10) + 'px';
    const first = picker.querySelector('.is-on') || picker.querySelector('button');
    if (first) first.focus();
    picker.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.stopPropagation(); closePicker(); anchor.focus(); }
    });
  }

  function closePicker() {
    const old = mainView && mainView.querySelector('.sgyr-am__picker');
    if (old) old.remove();
  }

  function bindTile(el, index) {
    el.addEventListener('contextmenu', (event) => { event.preventDefault(); openPicker(index, el); });
    let pressTimer = 0;
    el.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return;
      pressTimer = setTimeout(() => { el.dataset.longpress = '1'; openPicker(index, el); }, 550);
    });
    for (const type of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(type, () => clearTimeout(pressTimer));
    el.addEventListener('click', (event) => {
      if (el.dataset.longpress) { event.preventDefault(); event.stopImmediatePropagation(); delete el.dataset.longpress; }
    }, true);
  }

  /* Head extras -------------------------------------------------------------- */

  const isDark = () => document.documentElement.getAttribute('data-sgyr-scheme') === 'dark';

  function paintThemeToggle(button) {
    const dark = isDark();
    button.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
    button.title = dark ? 'Light theme' : 'Dark theme';
    button.replaceChildren(glyph(dark ? 'sun' : 'moon', 18));
  }

  function themeToggle() {
    const button = h('button', {
      type: 'button',
      class: 'sgyr-am__theme',
      on: { click: (event) => {
        event.stopPropagation();
        // Read the theme now, not when the menu was drawn (views slide in
        // and out without redrawing the main one).
        SGYR.settingsStore.save({ theme: isDark() ? 'light' : 'dark' })
          .then(() => setTimeout(() => paintThemeToggle(button), 80));
      } }
    });
    paintThemeToggle(button);
    return button;
  }

  function searchField() {
    const s = SGYR.state.settings;
    const combo = s && s.shortcutsEnabled ? s.shortcuts.palette : '';
    const hint = combo ? SGYR.settingsStore.shortcuts.comboText(combo) : '';
    const field = h('input', {
      type: 'search',
      class: 'sgyr-am__search-input',
      placeholder: 'Search courses, pages…',
      'aria-label': 'Search courses, pages and actions',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    // Typing here slides over to the search view, carrying the text.
    field.addEventListener('input', () => showView('search', field.value));
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === 'ArrowDown') { event.preventDefault(); showView('search', field.value); }
    });
    return h('label', { class: 'sgyr-am__search' }, glyph('search', 18), field, hint ? h('kbd', { class: 'sgyr-am__hint', 'aria-hidden': 'true' }, hint) : null);
  }

  /** Grades / Resources hidden from the header: rows in the list (unless pinned). */
  function headerExtras() {
    const s = SGYR.state.settings || {};
    const rows = [];
    if (s.hideHeaderGrades && !tiles.includes('grades')) rows.push(item({ icon: 'chart', tone: 'slate', label: 'Grades', keepOpen: true, run: () => showView('grades') }));
    if (s.hideHeaderResources && !tiles.includes('resources')) rows.push(item({ icon: 'folder', tone: 'slate', label: 'Resources', href: '/resources' }));
    return rows;
  }

  /* Today strip -------------------------------------------------------------- */

  function todayStrip() {
    const S = SGYR.schedule;
    if (!S) return null;
    let st;
    try { st = S.status(); } catch (err) { return null; }
    const name = (slot) => (slot && slot.course ? SGYR.courseNames.simplify(slot.course.title).name : '');
    let main = '';
    let side = '';
    let progress = null;
    if (st.state === 'class' && st.now) {
      const left = Math.max(0, S.minutesUntil(st.now.end));
      main = st.now.label + ' · ' + left + ' min left';
      progress = S.progress(st.now);
      side = st.next ? 'Next: ' + (name(st.next) || st.next.label) : 'Last class';
    } else if ((st.state === 'before' || st.state === 'passing') && st.next) {
      main = (name(st.next) || st.next.label) + ' at ' + S.timeLabel(st.next.start);
      side = 'in ' + Math.max(0, S.minutesUntil(st.next.start)) + ' min';
    } else if (st.state === 'setup') {
      main = 'Set your bell times';
    } else {
      const nd = st.nextDay;
      main = st.state === 'off' ? 'No school today' : 'Done for today';
      side = nd ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(nd.date) + ' · Day ' + nd.day : '';
    }
    return h('button', {
      type: 'button',
      class: 'sgyr-am__today' + (progress !== null ? ' is-class' : ''),
      'aria-label': main + (side ? '. ' + side : '') + '. Open school schedule',
      on: { click: () => { close(false); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); } }
    },
      h('span', { class: 'sgyr-am__today-main' }, main),
      side ? h('span', { class: 'sgyr-am__today-side' }, side) : null,
      progress !== null ? h('span', { class: 'sgyr-am__today-bar', style: '--p: ' + progress.toFixed(3), 'aria-hidden': 'true' }) : null);
  }

  function buildPanel() {
    const { name, avatar } = profileInfo();
    const now = new Date();
    const day = SGYR.schedule ? SGYR.schedule.dayOf(now) : null;
    const grid = h('div', { class: 'sgyr-am__grid' });
    tiles.forEach((key, i) => {
      const opts = tileOpts(key) || TILES[DEFAULT_TILES[i]]();
      const el = item(Object.assign({ tile: key }, opts));
      el.title = (opts.title ? opts.title + '\n' : '') + 'Right-click to change';
      bindTile(el, i);
      grid.append(el);
    });
    mainView.replaceChildren(...[
      h('div', { class: 'sgyr-am__head' },
        avatar ? h('img', { class: 'sgyr-am__head-avatar', src: avatar, alt: '' }) : null,
        h('div', { class: 'sgyr-am__head-text', on: { click: secretTap } },
          h('span', { class: 'sgyr-am__name' }, name || 'Your account'),
          h('span', { class: 'sgyr-am__sub' }, day ? 'Day ' + day + ' · ' + new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(now) : new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(now))),
        themeToggle()),
      todayStrip(),
      searchField(),
      grid,
      h('div', { class: 'sgyr-am__list' },
        ...headerExtras(),
        item({ icon: 'user', tone: 'slate', label: 'Profile & account', keepOpen: true, run: () => showView('profile') }),
        item({ icon: 'sliders', tone: 'slate', label: 'Settings', keepOpen: true, run: () => showView('settings') }),
        item({ icon: 'book', tone: 'slate', label: 'Customize courses', run: () => SGYR.courseEditor && SGYR.courseEditor.open() }),
        item({ icon: 'clock', tone: 'slate', label: 'School schedule', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }))
    ].filter(Boolean));
    // Stagger the rows in (styles: .sgyr-am__view--main > * { --i }).
    Array.from(mainView.children).forEach((el, i) => el.style.setProperty('--i', String(i)));
    Array.from(grid.children).forEach((el, i) => el.style.setProperty('--i', String(2 + i * 0.5)));
  }

  /** Data the main view shows that comes from the network or storage. */
  function refreshExtras() {
    const tasks = [];
    if (SGYR.accountViews && tiles.includes('due')) {
      tasks.push(SGYR.accountViews.dueSummary().then((d) => { dueInfo = d; }).catch(() => {}));
    }
    if (SGYR.accountViews && tiles.includes('calendar')) {
      tasks.push(SGYR.accountViews.nextEvent().then((ev) => { nextEvent = ev; }));
    }
    Promise.all(tasks).then(() => {
      if (!isOpen() || currentView !== 'main' || mainView.querySelector('.sgyr-am__picker')) return;
      const input = mainView.querySelector('.sgyr-am__search-input');
      if (input && input.value) return;
      const active = document.activeElement;
      const hadSearch = active === input;
      const focusedTile = active && active.dataset ? active.dataset.tile : '';
      buildPanel();
      mainView.classList.add('is-settled');
      fitHeight();
      const again = hadSearch ? mainView.querySelector('.sgyr-am__search-input')
        : focusedTile ? mainView.querySelector('[data-tile="' + CSS.escape(focusedTile) + '"]') : null;
      if (again) again.focus({ preventScroll: true });
    });
  }

  let closingTimer = 0;

  function isOpen() {
    return !!(panel && !panel.hidden && !panel.classList.contains('is-closing'));
  }

  let currentView = 'main';

  /** Fit the panel to the visible view (animated by CSS). */
  function fitHeight() {
    const active = currentView === 'main' ? mainView : settingsView;
    if (!active) return;
    const max = window.innerHeight - panel.getBoundingClientRect().top - 16;
    const want = currentView === 'search' ? 520 : active.scrollHeight;
    if (currentView === 'main') closePicker();
    panel.style.height = Math.min(want, max) + 'px';
  }

  /** The search view: a text field that filters results right below it. */
  function searchView(initial) {
    const field = h('input', {
      type: 'search',
      class: 'sgyr-am-search__input',
      'aria-label': 'Search courses, pages and actions',
      placeholder: 'Search courses, pages, materials…',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false'
    });
    const results = h('div', { class: 'sgyr-am-search__results' });
    const view = h('div', { class: 'sgyr-am-search', role: 'search' },
      h('div', { class: 'sgyr-qs__head sgyr-am-search__head' },
        h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: () => showView('main') } }, icon('arrowLeft', { size: 18 })),
        h('label', { class: 'sgyr-am-search__box' }, icon('search', { size: 16 }), field)),
      results);
    if (SGYR.palette) SGYR.palette.embed(results, field);
    if (initial) {
      field.value = initial;
      field.dispatchEvent(new Event('input'));
    }
    return { view, field };
  }

  /** Slide between the menu and a second view (settings or search). */
  const DETAIL_VIEWS = ['settings', 'search', 'dev', 'notifications', 'messages', 'profile', 'due', 'grades'];

  function showView(name, initial) {
    currentView = DETAIL_VIEWS.includes(name) ? name : 'main';
    closePicker();
    const back = () => showView('main');
    const V = SGYR.accountViews;
    if (currentView !== 'search' && SGYR.palette) SGYR.palette.unembed();
    let focusTarget = null;
    if (currentView === 'settings') {
      settingsView.replaceChildren(SGYR.quickSettings.render(() => showView('main')));
      focusTarget = settingsView.querySelector('input:checked, input, button');
    } else if (currentView === 'dev' && SGYR.devTools) {
      settingsView.replaceChildren(SGYR.devTools.render(() => showView('main')));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'notifications') {
      settingsView.replaceChildren(V.notificationsView({ onBack: back, openOriginal: (k) => { close(false); openOriginal(k); } }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'messages') {
      settingsView.replaceChildren(V.messagesView({ onBack: back, openOriginal: (k) => { close(false); openOriginal(k); } }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'due') {
      settingsView.replaceChildren(V.dueView({ onBack: back }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'grades') {
      settingsView.replaceChildren(V.gradesView({ onBack: back }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'profile') {
      settingsView.replaceChildren(V.profileView({ onBack: back, profile: profileInfo(), button: original('profile') }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (currentView === 'search') {
      const { view, field } = searchView(initial);
      settingsView.replaceChildren(view);
      focusTarget = field;
    } else {
      focusTarget = mainView.querySelector('.sgyr-am__search-input');
      const toggle = mainView.querySelector('.sgyr-am__theme');
      if (toggle) paintThemeToggle(toggle);
      // Text typed before sliding into search shouldn't linger here.
      if (focusTarget) focusTarget.value = '';
    }
    panel.dataset.view = currentView === 'main' ? 'main' : 'settings';
    panel.dataset.detail = currentView;
    mainView.inert = currentView !== 'main';
    settingsView.inert = currentView === 'main';
    fitHeight();
    // Feeds load after the view is shown: refit when the content changes.
    if (currentView !== 'main' && currentView !== 'search') watchHeight();
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  let heightObserver = null;
  function watchHeight() {
    if (heightObserver) heightObserver.disconnect();
    heightObserver = new MutationObserver(() => { if (isOpen()) fitHeight(); });
    heightObserver.observe(settingsView, { childList: true, subtree: true });
  }

  function open(view) {
    if (!panel) return;
    clearTimeout(closingTimer);
    panel.classList.remove('is-closing');
    buildPanel();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    panel.classList.add('is-instant');
    mainView.classList.remove('is-settled');
    showView(view);
    requestAnimationFrame(() => panel.classList.remove('is-instant'));
    refreshExtras();
    // Keep the Today strip current while the menu stays open.
    clearInterval(todayTimer);
    todayTimer = setInterval(() => {
      if (!isOpen() || currentView !== 'main') return;
      const old = mainView.querySelector('.sgyr-am__today');
      const fresh = todayStrip();
      if (old && fresh) old.replaceWith(fresh);
    }, 30000);
  }

  function close(restoreFocus) {
    if (!isOpen()) return;
    if (currentView === 'search' && SGYR.palette) SGYR.palette.unembed();
    closePicker();
    if (heightObserver) heightObserver.disconnect();
    clearInterval(todayTimer);
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
    // Play the closing animation, then hide (instantly with reduced motion).
    const reduce = document.documentElement.getAttribute('data-sgyr-motion') === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { panel.hidden = true; return; }
    panel.classList.add('is-closing');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => {
      if (!panel) return;
      panel.classList.remove('is-closing');
      panel.hidden = true;
    }, 170);
  }

  let todayTimer = 0;

  /* Lifecycle --------------------------------------------------------------- */

  function start() {
    const header = document.getElementById('header');
    if (!header || !rightList()) return;
    trigger = h('button', {
      type: 'button',
      class: 'sgyr-am__trigger',
      'aria-expanded': 'false',
      'aria-controls': 'sgyr-am-panel',
      on: { click: () => (isOpen() ? close(true) : open()) }
    });
    mainView = h('div', { class: 'sgyr-am__view sgyr-am__view--main' });
    settingsView = h('div', { class: 'sgyr-am__view sgyr-am__view--settings' });
    panel = h('div', { id: 'sgyr-am-panel', class: 'sgyr-am__panel', hidden: true, 'data-view': 'main' },
      h('div', { class: 'sgyr-am__track' }, mainView, settingsView));
    wrap = owned(h('div', { id: 'sgyr-am', class: 'sgyr-am' }, trigger, panel));
    header.before(wrap);
    SGYR.appearance.setFlag('fold', 'on');
    renderTrigger();
    place();
    loadTiles();

    const signal = SGYR.session.signal;
    document.addEventListener('keydown', (event) => {
      if (event.altKey && event.shiftKey && event.code === 'Backquote') {
        event.preventDefault();
        if (isOpen() && currentView === 'dev') close(true);
        else open('dev');
        return;
      }
      if (event.key === 'Escape' && isOpen()) {
        event.stopPropagation();
        if (mainView.querySelector('.sgyr-am__picker')) closePicker();
        else if (currentView !== 'main') showView('main');
        else close(true);
      }
    }, { capture: true, signal });
    document.addEventListener('pointerdown', (event) => {
      if (isOpen() && !wrap.contains(event.target)) close(false);
    }, { capture: true, signal });
    window.addEventListener('resize', place, { signal });
    resizeObserver = new ResizeObserver(place);
    resizeObserver.observe(header);
    // Unread counts and the avatar come from Schoology's header, which can
    // render or update after us.
    timer = setInterval(renderTrigger, 15000);
    SGYR.observer.waitFor('#header nav[aria-label="Header Navigation"] > ul:last-child img', { timeout: 8000 }).then(() => { renderTrigger(); place(); });
  }

  function stop() {
    clearInterval(timer);
    clearInterval(todayTimer);
    clearTimeout(closingTimer);
    if (SGYR.devTools) SGYR.devTools.stop();
    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = null;
    SGYR.appearance.setFlag('fold', null);
    SGYR.appearance.setFlag('fold-open', null);
    wrap = null;
    trigger = null;
    panel = null;
    mainView = null;
    settingsView = null;
  }

  SGYR.accountMenu = Object.freeze({ start, stop, open, close, refresh: renderTrigger, devBump, canSearch: () => !!(trigger && trigger.isConnected && trigger.getClientRects().length), view: () => (isOpen() ? currentView : null) });
})();
