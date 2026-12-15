/*
 * Redesign for Schoology — top bar layout (Full and Balanced; Minimal has its
 * own menu bar).
 *
 * Schoology's bar left everything at the far left (logo, Courses, Groups,
 * Day) and the avatar against the window edge, with nothing in between. This
 * gathers the redesign's controls into one group on the right, lined up with
 * the page content:
 *   [ Due 6:59 PM · Lab +2 ] [ Day 1 · CS A · 12 min left ] [ avatar ]
 *   Due   the most urgent To-Do item (overdue in red, "All caught up" when
 *         nothing is due); opens the What's due list.
 *   Day   the Day badge (schedule-ui.js): the class on now or next.
 * The bar is for information at a glance; actions (Calendar, Grades, Quick
 * Notes, search…) live in the avatar menu, which in turn leaves out its Due
 * row and Day strip while the bar shows them. The Day badge and the avatar
 * menu (account-menu.js) are moved into the group.
 */
(() => {
  'use strict';
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.topbar) return;

  const { h, icon } = SGYR.dom;

  let wrap = null;
  let dueChip = null;
  let timer = 0;
  let raf = 0;
  let ro = null;
  let lastTop = '';
  let lastRight = '';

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
    if (day && day.parentElement !== wrap) dueChip.after(day);
    if (am && am.parentElement !== wrap) wrap.append(am);
  }

  /* Due --------------------------------------------------------------------- */

  const timeFmt = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'long' });

  function whenText(task) {
    const test = SGYR.features && SGYR.features.isTest(task.title);
    const base = whenBase(task);
    return test ? base.replace(/^Due\b/, 'Test') : base;
  }

  function whenBase(task) {
    if (task.bucket === 'overdue') return 'Overdue';
    if (!task.due) return task.bucket === 'today' ? 'Due today' : 'Due soon';
    if (task.bucket === 'today') return 'Due ' + timeFmt.format(task.due);
    if (task.bucket === 'tomorrow') return 'Due tomorrow';
    return 'Due ' + dayFmt.format(task.due);
  }

  async function paintDue() {
    if (!dueChip || !SGYR.homePage) return;
    let tasks = [];
    try {
      const live = SGYR.homePage.dueSoon ? SGYR.homePage.dueSoon(Infinity) : [];
      tasks = live.length ? live : await SGYR.homePage.cachedDue();
    } catch (err) { tasks = []; }
    if (!dueChip) return;
    const overdue = tasks.filter((t) => t.bucket === 'overdue');
    // The next thing to hand in: soonest upcoming, else the oldest overdue.
    const upcoming = tasks.filter((t) => t.bucket !== 'overdue').sort((a, b) => (a.due || Infinity) - (b.due || Infinity));
    const top = upcoming[0] || overdue[0] || null;
    const more = tasks.length - (top ? 1 : 0);
    const tone = overdue.length ? 'overdue' : !top ? 'clear' : top.bucket === 'today' ? 'today' : 'later';
    dueChip.dataset.tone = tone;
    if (top && SGYR.features && SGYR.features.isTest(top.title)) dueChip.dataset.test = 'true';
    else delete dueChip.dataset.test;
    if (!top) {
      dueChip.replaceChildren(icon('checkCircle', { size: 14 }), h('span', { class: 'sgyr-tb-chip__text' }, 'All caught up'));
      dueChip.setAttribute('aria-label', 'Nothing due. Open What’s due');
      return;
    }
    dueChip.replaceChildren(
      icon(tone === 'overdue' ? 'alert' : 'clock', { size: 14 }),
      h('span', { class: 'sgyr-tb-chip__when' }, whenText(top)),
      h('span', { class: 'sgyr-tb-chip__text' }, top.title),
      more ? h('span', { class: 'sgyr-tb-chip__more' }, '+' + more) : null);
    dueChip.setAttribute('aria-label', whenText(top) + ': ' + top.title + (top.course ? ', ' + top.course : '') + (more ? '. ' + more + ' more' : '') + (overdue.length ? '. ' + overdue.length + ' overdue' : '') + '. Open What’s due');
    dueChip.title = top.title + (top.course ? ' · ' + top.course : '');
  }

  function refresh() {
    if (document.hidden) return;
    paintDue();
  }

  function start() {
    if (wrap || SGYR.minimal()) return;
    const header = document.getElementById('header');
    if (!header || !nav()) return;
    dueChip = h('button', { type: 'button', class: 'sgyr-tb-chip sgyr-tb-due', 'data-tone': 'clear', on: { click: () => (SGYR.accountMenu ? SGYR.accountMenu.open('due') : location.assign('/home')) } });
    wrap = SGYR.dom.owned(h('div', { id: 'sgyr-tb', class: 'sgyr-tb' }, dueChip));
    header.before(wrap);
    adopt();
    document.documentElement.setAttribute('data-sgyr-topbar', 'on');
    // Placed in the next frame (no layout reads during start-up).
    schedulePlace();
    ro = new ResizeObserver(schedulePlace);
    ro.observe(header);
    window.addEventListener('resize', schedulePlace, { signal: SGYR.session.signal });
    // Glance info: now, every minute, and whenever the tab comes back.
    SGYR.session.onCleanup(SGYR.idle(refresh, 1500, 'top bar'));
    timer = SGYR.ticker.every(60 * 1000, refresh);
    SGYR.clock.onChange(refresh);
    // refresh() skips hidden tabs: a page opened in the background paints
    // its chip when it's shown (not up to a minute later on the next tick).
    document.addEventListener('visibilitychange', refresh, { signal: SGYR.session.signal });
  }

  function stop() {
    timer = stopTick(timer);
    dueChip = null;
    cancelAnimationFrame(raf);
    raf = 0;
    if (ro) ro.disconnect();
    ro = null;
    document.documentElement.removeAttribute('data-sgyr-topbar');
    if (wrap) wrap.remove();
    wrap = null;
    lastTop = '';
    lastRight = '';
  }

  SGYR.topbar = Object.freeze({ start, stop, place: schedulePlace, refresh });
})();
