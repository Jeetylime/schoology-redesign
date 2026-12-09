/*
 * Schoology Redesign — top bar layout (Full and Balanced; Minimal has its
 * own menu bar).
 *
 * Schoology's bar left everything at the far left (logo, Courses, Groups,
 * Day) and the avatar against the window edge, with nothing in between. This
 * gathers the redesign's controls into one group on the right, lined up with
 * the page content:
 *   [ Day 1 · Period 3 · 12 min left ]  [ 🔍 Search  ⌘K ]  [ avatar ]
 * The Day badge (schedule-ui.js) and the avatar menu (account-menu.js) are
 * moved into the group; Search opens the command palette.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.topbar) return;

  const { h, icon } = SGYR.dom;

  let wrap = null;
  let search = null;
  let raf = 0;
  let ro = null;
  let lastTop = '';
  let lastRight = '';

  function keyLabel() {
    const s = SGYR.state.settings || {};
    const combo = s.shortcutsEnabled && s.shortcuts && s.shortcuts.palette;
    return combo ? SGYR.settingsStore.shortcuts.comboKeys(combo).join('') : '';
  }

  function nav() {
    return document.querySelector('#header nav[aria-label="Header Navigation"]');
  }

  /** Vertically centred in the bar; right edge on the content's edge. */
  function place() {
    const header = document.getElementById('header');
    const n = nav();
    if (!wrap || !header || !n) return;
    const r = n.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(n).paddingRight) || 0;
    const top = Math.round(header.getBoundingClientRect().top + window.scrollY + header.offsetHeight / 2) + 'px';
    const right = Math.max(12, Math.round(window.innerWidth - r.right + pad)) + 'px';
    if (top !== lastTop) { wrap.style.top = top; lastTop = top; }
    if (right !== lastRight) { wrap.style.right = right; lastRight = right; }
  }

  function schedulePlace() {
    if (raf) return;
    raf = requestAnimationFrame(() => { raf = 0; place(); });
  }

  /** Move the Day badge and the avatar menu into the group. */
  function adopt() {
    if (!wrap) return;
    const day = document.getElementById('sgyr-day');
    const am = document.getElementById('sgyr-am');
    if (day && day.parentElement !== wrap) wrap.insertBefore(day, search);
    if (am && am.parentElement !== wrap) wrap.append(am);
  }

  function start() {
    if (wrap || SGYR.minimal()) return;
    const header = document.getElementById('header');
    if (!header || !nav()) return;
    const key = keyLabel();
    search = h('button', {
      type: 'button',
      class: 'sgyr-tb-search',
      'aria-label': 'Search Schoology' + (key ? ' (' + key + ')' : ''),
      on: { click: () => SGYR.palette && SGYR.palette.open(true) }
    }, icon('search', { size: 15 }), h('span', { class: 'sgyr-tb-search__text' }, 'Search'), key ? h('kbd', { class: 'sgyr-tb-search__key' }, key) : null);
    wrap = SGYR.dom.owned(h('div', { id: 'sgyr-tb', class: 'sgyr-tb' }, search));
    header.before(wrap);
    adopt();
    document.documentElement.setAttribute('data-sgyr-topbar', 'on');
    // Placed in the next frame (no layout reads during start-up).
    schedulePlace();
    ro = new ResizeObserver(schedulePlace);
    ro.observe(header);
    window.addEventListener('resize', schedulePlace, { signal: SGYR.session.signal });
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    if (ro) ro.disconnect();
    ro = null;
    document.documentElement.removeAttribute('data-sgyr-topbar');
    if (wrap) wrap.remove();
    wrap = null;
    search = null;
    lastTop = '';
    lastRight = '';
  }

  SGYR.topbar = Object.freeze({ start, stop, place: schedulePlace });
})();
