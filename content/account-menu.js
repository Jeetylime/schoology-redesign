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

  function unread(kind) {
    const el = original(kind);
    const m = /(\d+)\s+unread/i.exec((el && el.getAttribute('aria-label')) || '');
    return m ? Number(m[1]) : 0;
  }

  function profileInfo() {
    const button = original('profile');
    const img = button && button.querySelector('img');
    const name = button ? button.textContent.replace(/\s+/g, ' ').trim() : '';
    return { name, avatar: img ? img.getAttribute('src') : '' };
  }

  /* Trigger ---------------------------------------------------------------- */

  function renderTrigger() {
    if (!trigger) return;
    const { name, avatar } = profileInfo();
    const count = unread('messages') + unread('notifications');
    trigger.replaceChildren(...[
      avatar ? h('img', { class: 'sgyr-am__avatar', src: avatar, alt: '' }) : h('span', { class: 'sgyr-am__avatar sgyr-am__avatar--blank' }, glyph('user', 18)),
      count ? h('span', { class: 'sgyr-am__dot', 'aria-hidden': 'true' }) : null,
      glyph('chevron', 14)
    ].filter(Boolean));
    trigger.setAttribute('aria-label', 'Menu' + (name ? ' for ' + name : '') + (count ? ', ' + count + ' unread' : ''));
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
      h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + opts.tone }, glyph(opts.icon, 20)),
      h('span', { class: 'sgyr-am__label' }, opts.label),
      opts.count ? h('span', { class: 'sgyr-am__count' }, String(opts.count)) : null,
      opts.hint ? h('kbd', { class: 'sgyr-am__hint', 'aria-hidden': 'true' }, opts.hint) : null
    ];
    const attrs = { class: 'sgyr-am__item', 'aria-label': opts.label + (opts.count ? ', ' + opts.count + ' unread' : '') };
    return opts.href
      ? h('a', Object.assign(attrs, { href: opts.href }), content)
      : h('button', Object.assign(attrs, { type: 'button', on: { click: () => { if (!opts.keepOpen) close(false); opts.run(); } } }), content);
  }

  function openOriginal(kind) {
    const el = original(kind);
    if (!el) return;
    SGYR.appearance.setFlag('fold-open', kind);
    // Let our panel close first so Schoology's dropdown takes focus.
    requestAnimationFrame(() => el.click());
  }

  function buildPanel() {
    const { name, avatar } = profileInfo();
    const settings = SGYR.state.settings;
    const combo = settings && settings.shortcutsEnabled ? settings.shortcuts.palette : '';
    const hint = combo ? SGYR.settingsStore.shortcuts.comboText(combo) : '';
    const day = SGYR.schedule ? SGYR.schedule.dayOf(new Date()) : null;
    mainView.replaceChildren(...[
      h('div', { class: 'sgyr-am__head' },
        avatar ? h('img', { class: 'sgyr-am__head-avatar', src: avatar, alt: '' }) : null,
        h('div', { class: 'sgyr-am__head-text' },
          h('span', { class: 'sgyr-am__name' }, name || 'Your account'),
          h('span', { class: 'sgyr-am__sub' }, day ? 'Day ' + day + ' · ' + new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(new Date()) : new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(new Date())))),
      h('div', { class: 'sgyr-am__grid' },
        item({ icon: 'search', tone: 'blue', label: 'Search', hint, keepOpen: true, run: () => showView('search') }),
        item({ icon: 'bell', tone: 'amber', label: 'Notifications', count: unread('notifications'), run: () => openOriginal('notifications') }),
        item({ icon: 'mail', tone: 'teal', label: 'Messages', count: unread('messages'), run: () => openOriginal('messages') }),
        item({ icon: 'calendar', tone: 'rose', label: 'Calendar', href: '/calendar' }),
        item({ icon: 'apps', tone: 'violet', label: 'Apps', run: () => openOriginal('apps') })),
      h('div', { class: 'sgyr-am__list' },
        item({ icon: 'user', tone: 'slate', label: 'Profile & account', run: () => openOriginal('profile') }),
        item({ icon: 'sliders', tone: 'slate', label: 'Settings', keepOpen: true, run: () => showView('settings') }),
        item({ icon: 'book', tone: 'slate', label: 'Customize courses', run: () => SGYR.courseEditor && SGYR.courseEditor.open() }),
        item({ icon: 'clock', tone: 'slate', label: 'School schedule', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }))
    ].filter(Boolean));
  }

  function isOpen() {
    return !!(panel && !panel.hidden);
  }

  let currentView = 'main';

  /** Fit the panel to the visible view (animated by CSS). */
  function fitHeight() {
    const active = currentView === 'main' ? mainView : settingsView;
    if (!active) return;
    const max = window.innerHeight - panel.getBoundingClientRect().top - 16;
    const want = currentView === 'search' ? 520 : active.scrollHeight;
    panel.style.height = Math.min(want, max) + 'px';
  }

  /** The search view: a text field that filters results right below it. */
  function searchView() {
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
    return { view, field };
  }

  /** Slide between the menu and a second view (settings or search). */
  function showView(name) {
    currentView = name === 'settings' || name === 'search' ? name : 'main';
    if (currentView !== 'search' && SGYR.palette) SGYR.palette.unembed();
    let focusTarget = null;
    if (currentView === 'settings') {
      settingsView.replaceChildren(SGYR.quickSettings.render(() => showView('main')));
      focusTarget = settingsView.querySelector('input:checked, input, button');
    } else if (currentView === 'search') {
      const { view, field } = searchView();
      settingsView.replaceChildren(view);
      focusTarget = field;
    } else {
      focusTarget = mainView.querySelector('.sgyr-am__item');
    }
    panel.dataset.view = currentView === 'main' ? 'main' : 'settings';
    panel.dataset.detail = currentView;
    mainView.inert = currentView !== 'main';
    settingsView.inert = currentView === 'main';
    fitHeight();
    if (focusTarget) focusTarget.focus({ preventScroll: true });
  }

  function open(view) {
    if (!panel) return;
    buildPanel();
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    panel.classList.add('is-instant');
    showView(view);
    requestAnimationFrame(() => panel.classList.remove('is-instant'));
  }

  function close(restoreFocus) {
    if (!isOpen()) return;
    if (currentView === 'search' && SGYR.palette) SGYR.palette.unembed();
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) trigger.focus();
  }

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

    const signal = SGYR.session.signal;
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isOpen()) {
        event.stopPropagation();
        if (currentView !== 'main') showView('main');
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

  SGYR.accountMenu = Object.freeze({ start, stop, open, close, refresh: renderTrigger, canSearch: () => !!(trigger && trigger.isConnected && trigger.getClientRects().length), view: () => (isOpen() ? currentView : null) });
})();
