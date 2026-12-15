/*
 * Redesign for Schoology — one fold-out menu for the header's right side.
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
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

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
    home: ['M4 11l8-7 8 7v9H4z', 'M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z'],
    link: [null, 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
    download: ['M5 18.5h14v1.5H5z', 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14'],
    globe: ['M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z'],
    star: ['M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z', 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z'],
    heart: ['M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z', 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.3 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z'],
    bookmark: ['M6.5 4h11v16l-5.5-4-5.5 4z', 'M6.5 4h11v16l-5.5-4-5.5 4z'],
    music: ['M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z', 'M9 18V6l11-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM20 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM9 9.5l11-2'],
    play: ['M4 6h16v12H4z', 'M5.5 5h13A1.5 1.5 0 0 1 20 6.5v11a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5v-11A1.5 1.5 0 0 1 5.5 5zM10 9v6l5-3z'],
    code: [null, 'M8.5 8 4.5 12l4 4M15.5 8l4 4-4 4M13.5 5.5l-3 13'],
    flask: ['M7 17l3-6h4l3 6z', 'M9.5 3.5h5M10.5 3.5v6L5 19a1.3 1.3 0 0 0 1.1 2h11.8A1.3 1.3 0 0 0 19 19l-5.5-9.5v-6'],
    calculator: ['M6 3.5h12v17H6z', 'M7.5 3.5h9A1.5 1.5 0 0 1 18 5v14a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5a1.5 1.5 0 0 1 1.5-1.5zM8.5 6.5h7v3h-7zM9 13h.01M12 13h.01M15 13h.01M9 16.5h.01M12 16.5h.01M15 16.5h.01'],
    pencil: ['M15 5l4 4L9 19H5v-4z', 'M15 5l4 4L9 19H5v-4zM13 7l4 4'],
    trophy: ['M7 4h10v5a5 5 0 0 1-10 0z', 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4M12 14v3M8.5 20.5h7M10 17h4v3.5h-4z'],
    game: ['M4 9a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z', 'M7 6h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM8 10.5v3M6.5 12h3M15.5 11h.01M17.5 13h.01'],
    coffee: ['M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z', 'M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4zM16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2.5M11 3.5v2.5M14 3.5v2.5'],
    pin: ['M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11z', 'M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
    sparkle: ['M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z'],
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
      // Narrow windows drop Search, Apps and Calendar from this list, so
      // match by label rather than position.
      case 'apps': return buttons.find((b) => /\bapps\b/.test(label(b))) || null;
      case 'profile': {
        const li = list.lastElementChild;
        return li ? li.querySelector('button') : null;
      }
      default: return null;
    }
  }

  // Fake unread counts added by the Developer view; never saved.
  const devExtra = { notifications: 0, messages: 0 };

  /** Schoology's own header count. */
  function rawUnread(kind) {
    const el = original(kind);
    const m = /(\d+)\s+unread/i.exec((el && el.getAttribute('aria-label')) || '');
    return m ? Number(m[1]) : 0;
  }

  /** The count shown: less what was dismissed or marked read here. */
  function unread(kind) {
    const raw = rawUnread(kind);
    const V = SGYR.accountViews;
    const off = V && V.unreadAdjust ? V.unreadAdjust(kind, raw) : 0;
    return Math.max(0, raw - off) + (devExtra[kind] || 0);
  }

  let stopCounts = null;
  function onCountsChange() {
    renderTrigger();
    if (isOpen() && currentView === 'main') buildPanel();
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

  // Schoology leaves the name out of its profile button on narrow windows;
  // the last one seen is kept (kv 'sgyrProfileName') to fill in.
  let savedName = '';

  function profileInfo() {
    const button = original('profile');
    const img = button && button.querySelector('img');
    const shown = button ? button.textContent.replace(/\s+/g, ' ').trim() : '';
    if (shown && shown !== savedName) {
      savedName = shown;
      SGYR.settingsStore.kv.set('sgyrProfileName', shown).catch(() => {});
    }
    return { name: shown || savedName, avatar: img ? img.getAttribute('src') : '' };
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

  let placeRaf = 0;
  let lastTop = '';
  let lastRight = '';

  function place() {
    if (!wrap) return;
    const header = document.getElementById('header');
    const nav = document.querySelector('#header nav[aria-label="Header Navigation"]');
    if (!header || !nav) return;
    // Against the window's right edge (the header content is centred on
    // wide screens, which left the button mid-screen).
    const nextTop = Math.round(header.getBoundingClientRect().top + window.scrollY + header.offsetHeight / 2) + 'px';
    const nextRight = (window.innerWidth < 768 ? 12 : 20) + 'px';
    if (nextTop !== lastTop) { wrap.style.top = nextTop; lastTop = nextTop; }
    if (nextRight !== lastRight) { wrap.style.right = nextRight; lastRight = nextRight; }
  }

  function schedulePlace() {
    if (placeRaf) return;
    placeRaf = requestAnimationFrame(() => {
      placeRaf = 0;
      place();
    });
  }

  /* Panel ------------------------------------------------------------------ */

  function item(opts) {
    const content = [
      opts.subject
        ? h('span', { class: 'sgyr-am__icon sgyr-subject-chip', 'data-sgyr-subject': opts.subject, 'aria-hidden': 'true' })
        : h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + opts.tone }, glyph(opts.icon, opts.compact ? 16 : 18)),
      h('span', { class: 'sgyr-am__label' }, h('span', { class: 'sgyr-am__label-text' }, opts.label), opts.sub ? h('span', { class: 'sgyr-am__sub-label' }, opts.sub) : null),
      opts.count ? h('span', { class: 'sgyr-am__count' }, String(opts.count)) : null,
      opts.hint ? h('kbd', { class: 'sgyr-am__hint', 'aria-hidden': 'true' }, opts.hint) : null,
      !opts.tile && opts.chevron ? h('span', { class: 'sgyr-am__trail', 'aria-hidden': 'true' }, icon('chevronRight', { size: 14 }))
        : !opts.tile && opts.newTab ? h('span', { class: 'sgyr-am__trail', 'aria-hidden': 'true' }, icon('external', { size: 13 })) : null
    ];
    const attrs = { class: 'sgyr-am__item', 'aria-label': opts.label + (opts.sub ? ', ' + opts.sub : '') + (opts.count ? ', ' + opts.count + ' unread' : '') };
    if (opts.title) attrs.title = opts.title;
    if (opts.tile) attrs['data-tile'] = opts.tile;
    else if (opts.key) attrs['data-key'] = opts.key;
    return opts.href
      ? h('a', Object.assign(attrs, { href: opts.href }, opts.newTab ? { target: '_blank', rel: 'noopener' } : {}), content)
      : h('button', Object.assign(attrs, { type: 'button', on: { click: () => { if (!opts.keepOpen) close(false); opts.run(); } } }), content);
  }

  function openOriginal(kind) {
    const el = original(kind);
    if (!el) {
      if (kind === 'apps' && SGYR.island) SGYR.island.show({ id: 'apps-missing', icon: 'alert', tone: 'slate', text: 'Apps needs a wider window', sub: 'Schoology hides it at this size', duration: 3200 }, true);
      return;
    }
    SGYR.appearance.setFlag('fold-open', kind);
    const LABEL = { notifications: 'notifications', messages: 'Messages', apps: 'Apps' };
    if (LABEL[kind] && SGYR.island) SGYR.island.opening(LABEL[kind]);
    // Let our panel close first so Schoology's dropdown takes focus.
    requestAnimationFrame(() => el.click());
  }

  /* Catalog: everything a tile or list row can be -------------------------- */

  // Four tiles (kv 'sgyrTiles') and the list below them (kv 'sgyrMenuList'),
  // edited in Redesign settings → Profile menu, or right-click a tile.
  const TILE_KEY = 'sgyrTiles';
  const LIST_KEY = 'sgyrMenuList';
  const DEFAULT_TILES = ['notifications', 'messages', 'calendar', 'apps'];
  const DEFAULT_LIST = ['settings', 'notes', 'courseEditor', 'schedule'];
  let tiles = DEFAULT_TILES.slice();
  let list = DEFAULT_LIST.slice();
  let layoutDirty = false;
  let builtAt = 0; // when the main view was last built (lite reuses it)
  let nextEvent = null;
  let dueInfo = null;

  const CATALOG = {
    // Menu
    search: { group: 'Menu', label: 'Search', opts: () => ({ icon: 'search', tone: 'blue', keepOpen: true, run: () => showView('search') }) },
    notifications: { group: 'Menu', label: 'Notifications', opts: () => ({ icon: 'bell', tone: 'amber', count: unread('notifications'), keepOpen: true, run: () => showView('notifications') }) },
    messages: { group: 'Menu', label: 'Messages', opts: () => ({ icon: 'mail', tone: 'teal', count: unread('messages'), keepOpen: true, run: () => showView('messages') }) },
    due: { group: 'Menu', label: 'Due', opts: () => ({ icon: 'due', tone: dueInfo ? dueInfo.tone : 'amber', sub: dueInfo ? dueInfo.label : '', count: dueInfo ? dueInfo.count : 0, keepOpen: true, run: () => showView('due') }) },
    grades: { group: 'Menu', label: 'Grades', opts: () => ({ icon: 'chart', tone: 'blue', keepOpen: true, run: () => showView('grades') }) },
    profile: { group: 'Menu', label: 'Profile & account', opts: () => ({ icon: 'user', tone: 'slate', keepOpen: true, run: () => showView('profile') }) },
    settings: { group: 'Menu', label: 'Settings', opts: () => ({ icon: 'sliders', tone: 'slate', keepOpen: true, run: () => showView('settings') }) },
    notes: { group: 'Menu', label: 'Quick Notes', opts: () => ({ icon: 'pencil', tone: 'amber', keepOpen: true, run: () => showView('notes') }) },
    // Pages
    home: { group: 'Pages', label: 'Home', opts: () => ({ icon: 'home', tone: 'blue', href: '/home' }) },
    calendar: { group: 'Pages', label: 'Calendar', opts: () => ({ icon: 'calendar', tone: 'rose', href: '/calendar', sub: nextEvent ? nextEvent.date : '', title: nextEvent ? 'Next: ' + nextEvent.title + ' · ' + nextEvent.date : '' }) },
    courses: { group: 'Pages', label: 'Courses', opts: () => ({ icon: 'book', tone: 'violet', href: '/courses' }) },
    groups: { group: 'Pages', label: 'Groups', opts: () => ({ icon: 'users', tone: 'teal', href: '/groups/my' }) },
    resources: { group: 'Pages', label: 'Resources', opts: () => ({ icon: 'folder', tone: 'amber', href: '/resources' }) },
    gradeReport: { group: 'Pages', label: 'Grade Report', opts: () => ({ icon: 'chart', tone: 'blue', href: '/grades/grades' }) },
    apps: { group: 'Pages', label: 'Apps', opts: () => ({ icon: 'apps', tone: 'violet', run: () => openOriginal('apps') }) },
    // Quick actions
    theme: { group: 'Quick actions', label: 'Switch light / dark', opts: () => ({ icon: isDark() ? 'sun' : 'moon', tone: 'slate', keepOpen: true, run: () => SGYR.settingsStore.save({ theme: isDark() ? 'light' : 'dark' }).then(() => setTimeout(() => { if (isOpen() && currentView === 'main') buildPanel(); }, 80)) }) },
    schedule: { group: 'Quick actions', label: 'School schedule', opts: () => ({ icon: 'clock', tone: 'slate', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }) },
    courseEditor: { group: 'Quick actions', label: 'Customize courses', opts: () => ({ icon: 'book', tone: 'slate', run: () => SGYR.courseEditor && SGYR.courseEditor.open() }) },
    exportIcs: { group: 'Quick actions', label: 'Export class schedule', opts: () => ({ icon: 'download', tone: 'slate', run: () => SGYR.scheduleUI && SGYR.scheduleUI.exportIcs('year') }) },
    today: { group: 'Menu', label: 'Today', opts: () => (SGYR.todayEnabled() ? { icon: 'apps', tone: 'violet', run: () => SGYR.today && SGYR.today.open() } : null) },
    changelog: { group: 'Quick actions', label: 'What’s new', opts: () => ({ icon: 'sparkle', tone: 'violet', run: () => SGYR.quickSettings && SGYR.quickSettings.openChangelog() }) },
    tour: { group: 'Quick actions', label: 'Take the tour', opts: () => ({ icon: 'sparkle', tone: 'slate', run: () => SGYR.tour && SGYR.tour.start(true) }) }
  };

  function courseOf(id) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    return dir ? dir.courses.find((c) => String(c.id) === id) : null;
  }

  /** "link:<label>|<url>" → { label, url } */
  // Icons a custom link can use, each with its tile colour.
  const LINK_ICONS = [
    ['link', 'slate'], ['globe', 'blue'], ['star', 'amber'], ['heart', 'rose'], ['bookmark', 'violet'],
    ['book', 'violet'], ['pencil', 'amber'], ['calculator', 'blue'], ['flask', 'green'], ['code', 'violet'],
    ['chart', 'blue'], ['calendar', 'rose'], ['mail', 'teal'], ['folder', 'amber'], ['users', 'teal'],
    ['music', 'rose'], ['play', 'rose'], ['game', 'violet'], ['trophy', 'amber'], ['coffee', 'amber'],
    ['pin', 'green'], ['home', 'blue'], ['clock', 'slate'], ['sparkle', 'violet']
  ];
  const LINK_TONE = Object.fromEntries(LINK_ICONS);

  /** "link:<label>|<url>|<icon>" → { label, url, icon } */
  /**
   * Only a path on this site ("/course/…") or an http(s) address can be a
   * link. Anything else (javascript:, data:, "//host") from a hand-edited or
   * restored layout is dropped, so it never becomes a clickable href.
   */
  function safeLinkUrl(url) {
    const u = String(url || '').trim();
    if (/^\/(?![\/\\])/.test(u)) return u;
    if (!/^https?:\/\//i.test(u)) return '';
    try {
      const parsed = new URL(u);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : '';
    } catch (err) {
      return '';
    }
  }

  function parseLink(key) {
    const [l, u, i] = key.slice(5).split('|');
    try {
      const icon = decodeURIComponent(i || 'link');
      return { label: decodeURIComponent(l || ''), url: safeLinkUrl(decodeURIComponent(u || '')), icon: LINK_TONE[icon] ? icon : 'link' };
    } catch (err) {
      return { label: '', url: '', icon: 'link' };
    }
  }

  function linkKey(label, url, icon) {
    return 'link:' + encodeURIComponent(label) + '|' + encodeURIComponent(url) + '|' + encodeURIComponent(icon || 'link');
  }

  /** Display name for any key (settings UI, picker). */
  function labelFor(key) {
    if (key.startsWith('course:')) {
      const c = courseOf(key.slice(7));
      return c ? SGYR.courseNames.simplify(c.title).name : 'Course';
    }
    if (key.startsWith('link:')) return parseLink(key).label || 'Link';
    return CATALOG[key] ? CATALOG[key].label : key;
  }

  /** item() options for a key, or null when it can't be shown. */
  function entryOpts(key) {
    if (key.startsWith('course:')) {
      const id = key.slice(7);
      const c = courseOf(id);
      if (!c) return null;
      const name = SGYR.courseNames.simplify(c.title).name;
      return { subject: SGYR.courseNames.subjectForId(id, c.title), tone: 'slate', label: name, href: '/course/' + id + '/materials', title: name };
    }
    if (key.startsWith('link:')) {
      const { label, url, icon: linkIcon } = parseLink(key);
      if (!url) return null;
      let external = false;
      try { external = new URL(url, location.href).origin !== location.origin; } catch (err) { return null; }
      return { icon: linkIcon, tone: LINK_TONE[linkIcon], label: label || url, href: url, newTab: external, title: url };
    }
    const entry = CATALOG[key];
    const o = entry ? entry.opts() : null; // null: not available (e.g. Today in Minimal)
    return o ? Object.assign({ label: entry.label }, o) : null;
  }

  /** Everything that can be added: [{ key, label, group }] (courses included). */
  function catalog() {
    const todayOn = SGYR.todayEnabled();
    const out = Object.entries(CATALOG)
      .filter(([key]) => todayOn || key !== 'today')
      // The top bar's due chip covers it (see barShowsDue).
      .filter(([key]) => key !== 'due' || !barShowsDue())
      .map(([key, e]) => ({ key, label: e.label, group: e.group }));
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    for (const c of dir ? dir.courses : []) {
      if (SGYR.courseNames.isHidden(c.id)) continue;
      out.push({ key: 'course:' + c.id, label: SGYR.courseNames.simplify(c.title).name, group: 'Courses' });
    }
    return out;
  }

  // Settings must stay reachable from the menu.
  function withSettings(nextTiles, nextList) {
    return nextTiles.includes('settings') || nextList.includes('settings') ? nextList : nextList.concat('settings');
  }

  async function loadTiles() {
    const [savedTiles, savedList] = await Promise.all([
      SGYR.settingsStore.kv.get(TILE_KEY, null).catch(() => null),
      SGYR.settingsStore.kv.get(LIST_KEY, null).catch(() => null)
    ]);
    if (Array.isArray(savedTiles) && savedTiles.length === 4) tiles = savedTiles;
    if (Array.isArray(savedList)) list = savedList.slice(0, 20);
    list = withSettings(tiles, list);
  }

  function layout() {
    return { tiles: tiles.slice(), list: list.slice(), defaults: { tiles: DEFAULT_TILES.slice(), list: DEFAULT_LIST.slice() } };
  }

  /** Save tiles and/or list; the main view redraws next time it shows. */
  function setLayout(next) {
    if (next.tiles && next.tiles.length === 4) tiles = next.tiles.slice();
    if (next.list) list = next.list.filter((k, i, a) => a.indexOf(k) === i).slice(0, 20);
    list = withSettings(tiles, list);
    SGYR.settingsStore.kv.set(TILE_KEY, tiles).catch(() => {});
    SGYR.settingsStore.kv.set(LIST_KEY, list).catch(() => {});
    layoutDirty = true;
    if (isOpen() && currentView === 'main') {
      layoutDirty = false;
      buildPanel();
      fitHeight();
      refreshExtras();
    }
  }

  /** A layout saved elsewhere (another tab, a restored backup) applies here too. */
  function onStorage(changes, areaName) {
    if (areaName !== 'local' || !(changes[TILE_KEY] || changes[LIST_KEY])) return;
    const t = changes[TILE_KEY] && changes[TILE_KEY].newValue;
    const l = changes[LIST_KEY] && changes[LIST_KEY].newValue;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if ((!Array.isArray(t) || same(t, tiles)) && (!Array.isArray(l) || same(l, list))) return;
    setLayout({ tiles: Array.isArray(t) ? t : tiles, list: Array.isArray(l) ? l : list });
  }

  function setTile(index, key) {
    const next = tiles.slice();
    const already = next.indexOf(key);
    if (already >= 0) next[already] = next[index]; // swap places
    next[index] = key;
    setLayout({ tiles: next });
  }

  /** Small picker over the grid: choose what a tile shows. */
  function openPicker(index, anchor) {
    closePicker();
    const all = catalog();
    const groups = ['Menu', 'Pages', 'Quick actions', 'Courses'];
    const choice = (key, label) => h('button', {
      type: 'button',
      class: 'sgyr-am__pick' + (tiles[index] === key ? ' is-on' : ''),
      role: 'menuitemradio',
      'aria-checked': String(tiles[index] === key),
      on: { click: () => { closePicker(); setTile(index, key); } }
    }, label);
    const picker = h('div', { class: 'sgyr-am__picker', role: 'menu', 'aria-label': 'Choose a tile' },
      groups.map((g) => {
        const items = all.filter((e) => e.group === g);
        if (!items.length) return null;
        return [h('div', { class: 'sgyr-am__pick-h' }, g), h('div', { class: g === 'Courses' ? 'sgyr-am__pick-list' : 'sgyr-am__pick-grid' }, items.map((e) => choice(e.key, e.label)))];
      }).flat().filter(Boolean),
      h('button', { type: 'button', class: 'sgyr-am__pick-reset', on: { click: () => { closePicker(); setLayout({ tiles: DEFAULT_TILES.slice() }); } } }, 'Reset tiles'),
      h('button', { type: 'button', class: 'sgyr-am__pick-reset', on: { click: () => { closePicker(); editMenu(); } } }, 'Edit profile menu…'));
    mainView.append(picker);
    const a = anchor.getBoundingClientRect();
    const m = mainView.getBoundingClientRect();
    // Below the tile, in the main view's scrolled content.
    const top = Math.round(a.bottom - m.top + 6);
    picker.style.top = top + mainView.scrollTop + 'px';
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
    el.addEventListener('keydown', (event) => {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        event.preventDefault();
        openPicker(index, el);
      }
    });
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
    button.replaceChildren(glyph(dark ? 'sun' : 'moon', 16));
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
      placeholder: 'Search or ask…',
      'aria-label': 'Search courses, pages and actions, or ask a question',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    // Typing here slides over to the search view, carrying the text.
    field.addEventListener('input', () => showView('search', field.value));
    field.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || (event.key === 'ArrowDown' && field.value)) { event.preventDefault(); showView('search', field.value); }
    });
    return h('label', { class: 'sgyr-am__search' }, glyph('search', 16), SGYR.dom.fieldForm(field), hint ? h('kbd', { class: 'sgyr-am__hint', 'aria-hidden': 'true' }, hint) : null);
  }

  /** Grades / Resources hidden from the header: rows in the list (unless pinned). */
  function headerExtras() {
    const s = SGYR.state.settings || {};
    const rows = [];
    const has = (k) => tiles.includes(k) || list.includes(k);
    if (s.hideHeaderGrades && !has('grades') && !has('gradeReport')) rows.push(item({ icon: 'chart', tone: 'slate', label: 'Grades', compact: true, chevron: true, keepOpen: true, run: () => showView('grades') }));
    if (s.hideHeaderResources && !has('resources')) rows.push(item({ icon: 'folder', tone: 'slate', label: 'Resources', compact: true, href: '/resources' }));
    return rows;
  }

  /* Today strip -------------------------------------------------------------- */

  // The top bar (content/topbar.js) shows the Day/class and what's due at a
  // glance, so the menu leaves those out while the bar shows them (the bar
  // hides its Day badge below 1024px and its due chip below 768px).
  const barOn = () => document.documentElement.getAttribute('data-sgyr-topbar') === 'on';
  const barShowsDay = () => barOn() && matchMedia('(min-width: 64em)').matches;
  const barShowsDue = () => barOn() && matchMedia('(min-width: 48em)').matches;

  function todayStrip() {
    const S = SGYR.schedule;
    if (!S || barShowsDay()) return null;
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
      side = nd ? [new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(nd.date), S.dayLabel(nd.day)].filter(Boolean).join(' · ') : '';
    }
    return h('button', {
      type: 'button',
      class: 'sgyr-am__today' + (progress !== null ? ' is-class' : ''),
      'aria-label': main + (side ? '. ' + side : '') + '. Open school schedule',
      on: { click: () => { close(false); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); } }
    },
      progress !== null ? h('span', { class: 'sgyr-am__today-dot', 'aria-hidden': 'true' }) : null,
      h('span', { class: 'sgyr-am__today-copy' },
        h('span', { class: 'sgyr-am__today-main' }, main),
        side ? h('span', { class: 'sgyr-am__today-side' }, side) : null),
      h('span', { class: 'sgyr-am__trail', 'aria-hidden': 'true' }, icon('chevronRight', { size: 14 })),
      progress !== null ? h('span', { class: 'sgyr-am__today-bar', style: '--p: ' + progress.toFixed(3), 'aria-hidden': 'true' }) : null);
  }

  function buildPanel() {
    builtAt = Date.now();
    layoutDirty = false;
    const { name, avatar } = profileInfo();
    const now = SGYR.clock.now();
    const day = SGYR.schedule ? SGYR.schedule.dayOf(now) : null;
    const shortDate = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(now);
    const fullDate = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(now);
    const grid = h('div', { class: 'sgyr-am__grid' });
    tiles.forEach((key, i) => {
      const opts = entryOpts(key) || entryOpts(DEFAULT_TILES[i]);
      const el = item(Object.assign({ tile: key }, opts));
      el.title = [opts.title, 'Right-click to change'].filter(Boolean).join('\n');
      bindTile(el, i);
      grid.append(el);
    });
    mainView.replaceChildren(...[
      h('div', { class: 'sgyr-am__head' },
        // The photo keeps the hidden way into the Developer view (5 quick clicks).
        avatar
          ? h('img', { class: 'sgyr-am__head-avatar', src: avatar, alt: '', on: { click: secretTap } })
          : h('span', { class: 'sgyr-am__head-avatar sgyr-am__head-avatar--blank', on: { click: secretTap } }, glyph('user', 18)),
        h('button', {
          type: 'button',
          class: 'sgyr-am__head-text',
          'aria-label': (name || 'Your account') + ', open profile and account',
          on: { click: (event) => (event.altKey ? showView('dev') : showView('profile')) }
        },
          h('span', { class: 'sgyr-am__name' }, name || 'Your account', h('span', { class: 'sgyr-am__name-arrow', 'aria-hidden': 'true' }, icon('chevronRight', { size: 14 }))),
          h('span', { class: 'sgyr-am__sub' }, day && SGYR.schedule.rotates() && !barShowsDay() ? 'Day ' + day + ' · ' + shortDate : fullDate)),
        h('div', { class: 'sgyr-am__head-actions' }, themeToggle())),
      todayStrip(),
      searchField(),
      h('div', { class: 'sgyr-am__section-head' },
        h('span', { class: 'sgyr-am__section-label' }, 'Quick access'),
        h('button', { type: 'button', class: 'sgyr-am__edit-btn', title: 'Customize tiles and menu list', on: { click: editMenu } }, 'Edit')),
      grid,
      h('div', { class: 'sgyr-am__list' },
        ...headerExtras(),
        ...list.filter((key) => !(key === 'due' && barShowsDue())).map((key) => {
          const opts = entryOpts(key);
          // List rows share one calm style; courses keep their subject icon.
          return opts ? item(Object.assign({}, opts, { key, compact: true, tone: 'slate', sub: '', count: opts.count || 0, chevron: !!(opts.keepOpen && key !== 'theme') })) : null;
        }).filter(Boolean))
    ].filter(Boolean));
  }

  /** Load what the tiles show from the network or storage; resolves true if it changed. */
  function loadExtras() {
    const tasks = [];
    const before = JSON.stringify([dueInfo, nextEvent]);
    if (SGYR.accountViews && tiles.includes('due')) {
      tasks.push(SGYR.accountViews.dueSummary().then((d) => { dueInfo = d; }).catch(() => {}));
    }
    if (SGYR.accountViews && tiles.includes('calendar')) {
      tasks.push(SGYR.accountViews.nextEvent().then((ev) => { nextEvent = ev; }));
    }
    return Promise.all(tasks).then(() => JSON.stringify([dueInfo, nextEvent]) !== before);
  }

  /** Data the main view shows that comes from the network or storage. */
  function refreshExtras() {
    // Grade Report is a slow page: start reading it as soon as Grades is reachable.
    if (SGYR.accountViews && (tiles.includes('grades') || list.includes('grades') || (SGYR.state.settings || {}).hideHeaderGrades)) {
      // Not in the lite profile: the Grade Report is a heavy page to parse.
      if (!SGYR.lite()) SGYR.accountViews.prefetchGrades();
    }
    loadExtras().then((changed) => {
      // Rebuild only when the loaded data changed what the tiles show.
      if (!changed) return;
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
  let fitRaf = 0;
  let lastMax = '';
  let lastHeight = '';

  /** Fit the panel to the visible view (animated by CSS). */
  function fitHeight() {
    const active = currentView === 'main' ? mainView : settingsView;
    if (!active || !panel) return;
    const max = Math.max(160, window.innerHeight - panel.getBoundingClientRect().top - 16);
    const maxVal = max + 'px';
    // The main view scrolls inside this when the window is short.
    if (maxVal !== lastMax) { panel.style.setProperty('--sgyr-am-max', maxVal); lastMax = maxVal; }
    const want = currentView === 'search' ? 520 : active.scrollHeight;
    if (currentView === 'main') closePicker();
    const heightVal = Math.min(want, max) + 'px';
    if (heightVal !== lastHeight) { panel.style.height = heightVal; lastHeight = heightVal; }
  }

  function scheduleFit() {
    if (fitRaf) return;
    fitRaf = requestAnimationFrame(() => {
      fitRaf = 0;
      if (isOpen()) fitHeight();
    });
  }

  /** Open Redesign settings directly on the Profile menu tab. */
  function editMenu() {
    if (!isOpen()) open('settings', 'menu');
    else showView('settings', 'menu');
  }

  /** The search view: a text field that filters results right below it. */
  function searchView(initial) {
    const field = h('input', {
      type: 'search',
      class: 'sgyr-am-search__input',
      'aria-label': 'Search courses, pages and actions, or ask a question',
      placeholder: 'Search or ask… try “next class” (? for ideas)',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false'
    });
    const results = h('div', { class: 'sgyr-am-search__results' });
    const view = h('div', { class: 'sgyr-am-search', role: 'search' },
      h('div', { class: 'sgyr-qs__head sgyr-am-search__head' },
        h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: () => showView('main') } }, icon('arrowLeft', { size: 18 })),
        h('label', { class: 'sgyr-am-search__box' }, icon('search', { size: 16 }), SGYR.dom.fieldForm(field))),
      results);
    if (SGYR.palette) SGYR.palette.embed(results, field);
    if (initial) {
      field.value = initial;
      field.dispatchEvent(new Event('input'));
    }
    return { view, field };
  }

  /** Slide between the menu and a second view (settings or search). */
  const DETAIL_VIEWS = ['settings', 'search', 'dev', 'notifications', 'messages', 'profile', 'due', 'grades', 'notes'];

  function showView(name, initial, deferFocus) {
    currentView = DETAIL_VIEWS.includes(name) ? name : 'main';
    closePicker();
    const back = () => showView('main');
    const V = SGYR.accountViews;
    if (currentView !== 'search' && SGYR.palette) SGYR.palette.unembed();
    let focusTarget = null;
    if (currentView === 'settings') {
      settingsView.replaceChildren(SGYR.quickSettings.render(() => showView('main'), { tab: initial, onResize: fitHeight }));
      focusTarget = settingsView.querySelector('.sgyr-qs__tab[aria-selected="true"], input:checked, input, button');
    } else if (currentView === 'dev' && SGYR.devTools) {
      settingsView.replaceChildren(SGYR.devTools.render(() => showView('main'), { onResize: fitHeight }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'notifications') {
      settingsView.replaceChildren(V.notificationsView({ onBack: back, openOriginal: (k) => { close(false); openOriginal(k); }, headerCount: rawUnread }));
      focusTarget = settingsView.querySelector('.sgyr-qs__back');
    } else if (V && currentView === 'messages') {
      settingsView.replaceChildren(V.messagesView({ onBack: back, openOriginal: (k) => { close(false); openOriginal(k); }, headerCount: rawUnread }));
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
    } else if (currentView === 'notes' && SGYR.notes && SGYR.notes.renderFlyout) {
      settingsView.replaceChildren(SGYR.notes.renderFlyout({
        onBack: back,
        onOpenDrawer: (key) => {
          close(false);
          if (key) SGYR.notes.openKey(key);
          else SGYR.notes.open();
        }
      }));
      focusTarget = settingsView.querySelector('.sgyr-notes__textarea, .sgyr-notes__search, .sgyr-qs__back');
    } else if (currentView === 'search') {
      const { view, field } = searchView(initial);
      settingsView.replaceChildren(view);
      focusTarget = field;
    } else {
      currentView = 'main';
      if (layoutDirty) { layoutDirty = false; buildPanel(); refreshExtras(); }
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
    if (!focusTarget) return;
    if (deferFocus && currentView === 'main' && focusTarget.tagName === 'INPUT') {
      // The first focus of a text field after a page loads costs the browser
      // ~30–50 ms (it sets up text input). Paint the menu first and focus the
      // field right after; nobody types within that frame.
      requestAnimationFrame(() => setTimeout(() => {
        if (!isOpen() || currentView !== 'main' || mainView.contains(document.activeElement)) return;
        // Looked up again: fresh data may have rebuilt the view meanwhile.
        const field = mainView.querySelector('.sgyr-am__search-input');
        if (field) field.focus({ preventScroll: true });
      }, 0));
      return;
    }
    focusTarget.focus({ preventScroll: true });
  }

  let heightObserver = null;
  function watchHeight() {
    if (heightObserver) heightObserver.disconnect();
    heightObserver = new MutationObserver(() => { if (isOpen()) scheduleFit(); });
    heightObserver.observe(settingsView, { childList: true, subtree: true });
  }

  function bindMainKeys(view) {
    view.addEventListener('keydown', (event) => {
      if (currentView !== 'main' || view.querySelector('.sgyr-am__picker')) return;
      const key = event.key;
      if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return;
      const target = event.target;
      const isInput = target && target.tagName === 'INPUT';
      if (isInput && (key === 'Home' || key === 'End')) return;
      if (isInput && key === 'ArrowDown' && target.value) return;
      const items = Array.from(view.querySelectorAll('button:not(:disabled), a[href], input:not(:disabled)')).filter((el) => el.getClientRects().length);
      if (!items.length) return;
      event.preventDefault();
      if (key === 'Home') { items[0].focus(); return; }
      if (key === 'End') { items[items.length - 1].focus(); return; }
      const idx = items.indexOf(target);
      const step = key === 'ArrowDown' ? 1 : -1;
      const next = idx < 0
        ? (step > 0 ? items[0] : items[items.length - 1])
        : items[(idx + step + items.length) % items.length];
      next.focus();
    });
  }

  // Pointing at a tile or row starts reading what its view shows.
  const WARM_KINDS = { notifications: 'notifications', messages: 'messages', grades: 'grades', profile: 'profile' };
  const warmKind = {};

  function bindWarm(view) {
    const onIntent = (event) => {
      const el = event.target instanceof Element ? event.target.closest('[data-tile], [data-key], .sgyr-am__head-text') : null;
      if (!el || !SGYR.accountViews) return;
      const kind = el.classList.contains('sgyr-am__head-text') ? 'profile' : WARM_KINDS[el.dataset.tile || el.dataset.key];
      if (!kind) return;
      if (!warmKind[kind]) warmKind[kind] = SGYR.throttleWarm(() => SGYR.accountViews.prefetch(kind), 20000);
      warmKind[kind]();
    };
    view.addEventListener('pointerover', onIntent);
    view.addEventListener('focusin', onIntent);
  }

  /**
   * Hover / focus on the trigger: build the menu and start the light reads
   * (unread lists, next event) so the click shows a finished panel.
   */
  const warmMenu = SGYR.throttleWarm(() => {
    if (!wrap || isOpen()) return;
    ensurePanel();
    if (!panel) return;
    const ttl = SGYR.lite() ? 60000 : 30000;
    if (!(builtAt && Date.now() - builtAt < ttl && !layoutDirty)) buildPanel();
    const AV = SGYR.accountViews;
    if (!AV) return;
    const shown = tiles.concat(list);
    if (shown.includes('notifications')) AV.prefetch('notifications');
    if (shown.includes('messages')) AV.prefetch('messages');
    // Tile data (next event, what's due): rebuilt now, hidden, so the click
    // shows the finished menu instead of drawing it twice.
    loadExtras().then((changed) => { if (changed && !isOpen()) buildPanel(); }).catch(() => {});
  }, 20000);

  function ensurePanel() {
    if (panel || !wrap) return;
    mainView = h('div', { class: 'sgyr-am__view sgyr-am__view--main' });
    bindMainKeys(mainView);
    bindWarm(mainView);
    settingsView = h('div', { class: 'sgyr-am__view sgyr-am__view--settings' });
    panel = h('div', { id: 'sgyr-am-panel', class: 'sgyr-am__panel', hidden: true, 'data-view': 'main' },
      h('div', { class: 'sgyr-am__track' }, mainView, settingsView));
    wrap.append(panel);
    // The calendar tile shows the last known next event until a fresh read.
    if (SGYR.accountViews) {
      SGYR.accountViews.savedFeed('nextEvent').then((e) => {
        if (e && !nextEvent) {
          nextEvent = e.value;
          if (isOpen() && currentView === 'main') buildPanel();
        }
      }).catch(() => {});
    }
  }

  function open(view, initial) {
    // Minimal hides this menu: the menu bar and All settings take over.
    if (SGYR.minimal && SGYR.minimal() && SGYR.menubar && SGYR.menubar.element) {
      if (view === 'settings') { if (SGYR.allSettings) SGYR.allSettings.open(initial === 'menu' ? 'menu' : undefined); }
      else if (view === 'search') { if (SGYR.palette) SGYR.palette.open(true); }
      else SGYR.menubar.openPanel(view === 'notifications' || view === 'messages' ? view : 'account');
      return;
    }
    if (!wrap) return;
    ensurePanel();
    if (!panel) return;
    if (SGYR.navMenus) SGYR.navMenus.close();
    clearTimeout(closingTimer);
    panel.classList.remove('is-closing');
    const ttl = SGYR.lite() ? 60000 : 30000;
    if (!(builtAt && Date.now() - builtAt < ttl && !layoutDirty)) buildPanel();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    panel.classList.add('is-instant');
    mainView.classList.remove('is-settled');
    showView(view, initial, true);
    requestAnimationFrame(() => panel.classList.remove('is-instant'));
    refreshExtras();
    // Keep the Today strip current while the menu stays open.
    todayTimer = stopTick(todayTimer);
    todayTimer = SGYR.ticker.every(30000, () => {
      if (!isOpen() || currentView !== 'main') return;
      const old = mainView.querySelector('.sgyr-am__today');
      const fresh = todayStrip();
      if (old && fresh) old.replaceWith(fresh);
    });
  }

  function close(restoreFocus) {
    if (!isOpen()) return;
    if (currentView === 'search' && SGYR.palette) SGYR.palette.unembed();
    closePicker();
    if (heightObserver) heightObserver.disconnect();
    cancelAnimationFrame(fitRaf);
    fitRaf = 0;
    lastMax = '';
    lastHeight = '';
    todayTimer = stopTick(todayTimer);
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
    // Play the closing animation, then hide (instantly with reduced motion).
    const reduce = SGYR.lite() || document.documentElement.getAttribute('data-sgyr-motion') === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { panel.hidden = true; return; }
    panel.classList.add('is-closing');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => {
      if (!panel) return;
      panel.classList.remove('is-closing');
      panel.hidden = true;
    }, 130);
  }

  let todayTimer = 0;

  /* Lifecycle --------------------------------------------------------------- */

  function start() {
    const header = document.getElementById('header');
    if (!header || !rightList()) return;
    // Dismissed notifications stop counting; read at idle, not at start-up.
    SGYR.session.onCleanup(SGYR.idle(() => {
      if (!stopCounts && SGYR.accountViews && SGYR.accountViews.onCounts) stopCounts = SGYR.accountViews.onCounts(onCountsChange);
    }, 2000, 'menu counts'));
    // A mouse opens the menu on press (~100 ms sooner than on release); the
    // click that follows is swallowed. Keyboard and touch use the click.
    let pressedAt = 0;
    trigger = h('button', {
      type: 'button',
      class: 'sgyr-am__trigger',
      'aria-expanded': 'false',
      'aria-controls': 'sgyr-am-panel',
      on: {
        pointerdown: (event) => {
          if (event.pointerType !== 'mouse' || event.button !== 0) return;
          pressedAt = Date.now();
          if (isOpen()) close(true);
          else open();
        },
        // Keep focus where open() put it (the search field), not on the trigger.
        mousedown: (event) => { if (pressedAt && Date.now() - pressedAt < 1000) event.preventDefault(); },
        click: (event) => {
          if (pressedAt && Date.now() - pressedAt < 1500 && event.detail > 0) { pressedAt = 0; return; }
          pressedAt = 0;
          if (isOpen()) close(true);
          else open();
        },
        pointerenter: warmMenu,
        focus: warmMenu
      }
    });
    wrap = owned(h('div', { id: 'sgyr-am', class: 'sgyr-am' }, trigger));
    header.before(wrap);
    SGYR.appearance.setFlag('fold', 'on');
    renderTrigger();
    // Reading the header's position here would force a layout of the whole
    // newly-styled page in the middle of start-up (~300 ms on Home), and the
    // page lays out again a moment later anyway. The next frame reads it
    // once, before that frame paints.
    schedulePlace();
    loadTiles();
    SGYR.settingsStore.kv.get('sgyrProfileName', '').then((n) => {
      if (n && !savedName) { savedName = n; renderTrigger(); }
    }).catch(() => {});
    try { chrome.storage.onChanged.addListener(onStorage); } catch (err) { /* context gone */ }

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
        if (mainView && mainView.querySelector('.sgyr-am__picker')) closePicker();
        else if (currentView !== 'main') showView('main');
        else close(true);
      }
    }, { capture: true, signal });
    document.addEventListener('pointerdown', (event) => {
      if (isOpen() && !wrap.contains(event.target)) close(false);
    }, { capture: true, signal });
    window.addEventListener('resize', schedulePlace, { signal });
    window.addEventListener('resize', () => { if (isOpen()) fitHeight(); }, { signal });
    resizeObserver = new ResizeObserver(schedulePlace);
    resizeObserver.observe(header);
    // Unread counts and the avatar come from Schoology's header, which can
    // render or update after us.
    timer = SGYR.ticker.every(SGYR.lite() ? 30000 : 15000, renderTrigger);
    SGYR.observer.waitFor('#header nav[aria-label="Header Navigation"] > ul:last-child img', { timeout: 8000 }).then(() => { renderTrigger(); place(); });
  }

  function stop() {
    if (stopCounts) { stopCounts(); stopCounts = null; }
    try { chrome.storage.onChanged.removeListener(onStorage); } catch (err) { /* context gone */ }
    timer = stopTick(timer);
    todayTimer = stopTick(todayTimer);
    clearTimeout(closingTimer);
    cancelAnimationFrame(placeRaf);
    placeRaf = 0;
    cancelAnimationFrame(fitRaf);
    fitRaf = 0;
    lastTop = '';
    lastRight = '';
    lastMax = '';
    lastHeight = '';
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

  function invalidate() {
    layoutDirty = true;
    builtAt = 0;
    if (isOpen() && currentView === 'main') {
      layoutDirty = false;
      buildPanel();
      fitHeight();
    }
  }

  SGYR.accountMenu = Object.freeze({ start, stop, rawUnread, unreadCount: unread, originalButton: original, entry: entryOpts, profile: () => profileInfo(), open, close, editMenu, safeLinkUrl, refresh: renderTrigger, invalidate, devBump, layout, setLayout, catalog, labelFor, linkKey, parseLink, glyph, LINK_ICONS: LINK_ICONS.map(([n]) => n), canSearch: () => !!(trigger && trigger.isConnected && trigger.getClientRects().length), view: () => (isOpen() ? currentView : null) });
})();
