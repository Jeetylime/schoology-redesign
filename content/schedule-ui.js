/*
 * Schoology Redesign — Day badge and "School schedule" dialog.
 *
 *  - Day badge: "Day 2" (or "No school") in the header bar, right of the
 *    main links. It lives in an extension-owned overlay positioned over the
 *    React header (Schoology's header markup is not touched). Hidden at
 *    phone widths, where home shows the day instead.
 *  - Dialog (badge, Display settings, command palette): fix today's day,
 *    mark today or any date as no school, and enter bell times for
 *    Periods 1–8 and Lunch & Learn. Everything saves as you go.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.scheduleUI) return;

  const { h, owned, icon } = SGYR.dom;
  const SLOTS = ['1', '2', '3', '4', 'LL', '5', '6', '7', '8'];

  let badgeWrap = null;
  let badge = null;
  let dialog = null;
  let body = null;
  let status = null;
  let returnFocus = null;
  let resizeObserver = null;

  /* Badge ------------------------------------------------------------- */

  function badgeText() {
    const now = new Date();
    const day = SGYR.schedule.dayOf(now);
    if (!day) return 'No school';
    const kind = SGYR.schedule.kindOf(now);
    return 'Day ' + day + (kind === 'delay' ? ' · Delay' : kind === 'half' ? ' · Half day' : '');
  }

  function placeBadge() {
    if (!badgeWrap) return;
    const nav = document.querySelector('#header nav[aria-label="Header Navigation"] > ul');
    if (!nav) return;
    const rect = nav.getBoundingClientRect();
    const header = document.getElementById('header');
    const top = header ? header.getBoundingClientRect().top + window.scrollY : 0;
    const left = Math.round(rect.right + 12);
    badgeWrap.style.left = left + 'px';
    // The search fills the space up to the account menu.
    const am = document.getElementById('sgyr-am');
    const right = am && am.getClientRects().length ? am.getBoundingClientRect().left : window.innerWidth - 96;
    badgeWrap.style.setProperty('--sgyr-hsearch-room', Math.max(0, right - left - 24) + 'px');
    badgeWrap.style.top = Math.round(top + (header ? header.offsetHeight : 64) / 2) + 'px';
  }

  function renderBadge() {
    if (!badge) return;
    const text = badgeText();
    badge.replaceChildren(icon('calendar', { size: 15 }), h('span', null, text));
    badge.setAttribute('aria-label', 'Today: ' + text + '. School schedule');
    badge.dataset.off = String(text === 'No school');
  }

  function startBadge() {
    badge = h('button', {
      type: 'button',
      class: 'sgyr-day-badge',
      'aria-haspopup': 'dialog',
      title: 'School schedule',
      on: { click: () => open() }
    });
    badgeWrap = owned(h('div', { id: 'sgyr-day', class: 'sgyr-day' }, badge, SGYR.palette.headerField()));
    const header = document.getElementById('header');
    if (!header) return;
    header.before(badgeWrap);
    renderBadge();
    placeBadge();
    resizeObserver = new ResizeObserver(placeBadge);
    resizeObserver.observe(header);
    window.addEventListener('resize', placeBadge, { signal: SGYR.session.signal });
    // The date can change while a tab stays open.
    const timer = setInterval(renderBadge, 60 * 1000);
    SGYR.session.onCleanup(() => clearInterval(timer));
  }

  /* Dialog ------------------------------------------------------------ */

  function announce(message) {
    if (status) status.textContent = message;
  }

  function longDate(d) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(d);
  }

  function todaySection() {
    const S = SGYR.schedule;
    const now = new Date();
    const cfg = S.config();
    const weekday = now.getDay() !== 0 && now.getDay() !== 6;
    const day = S.dayOf(now);
    const next = S.nextSchoolDay(now);
    const select = h('select', { id: 'sgyr-sched-day', class: 'sgyr-sched__select', disabled: !day },
      Array.from({ length: cfg.cycle }, (_, i) => h('option', { value: String(i + 1) }, 'Day ' + (i + 1))));
    if (day) select.value = String(day);
    select.addEventListener('change', async () => {
      await S.setToday(Number(select.value));
      announce('Today is now Day ' + select.value + '. Later days count on from it.');
    }, { signal: SGYR.session.signal });

    const off = h('input', { type: 'checkbox', role: 'switch', id: 'sgyr-sched-off' });
    off.checked = weekday && !day;
    off.disabled = !weekday;
    off.addEventListener('change', async () => {
      await S.setNoSchool(now, off.checked);
      announce(off.checked ? 'Marked today as no school. The day count pauses.' : 'Today is a school day again.');
    }, { signal: SGYR.session.signal });

    const kind = h('select', { id: 'sgyr-sched-kind', class: 'sgyr-sched__select', disabled: !day },
      ['regular', 'delay', 'half'].map((k) => h('option', { value: k }, S.KIND_LABEL[k])));
    kind.value = S.kindOf(now);
    kind.addEventListener('change', async () => {
      await S.setKind(now, kind.value);
      announce('Today uses the ' + S.KIND_LABEL[kind.value] + ' schedule.');
    }, { signal: SGYR.session.signal });

    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-today' },
      h('h3', { id: 'sgyr-sched-today', class: 'sgyr-sched__heading' }, longDate(now)),
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-day' }, 'Today is'),
        select),
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-kind' }, 'Bell schedule'),
        kind),
      h('label', { class: 'sgyr-sched__switch', for: 'sgyr-sched-off' },
        h('span', null, weekday ? 'No school today' : 'Weekend — no school'), off),
      next ? h('p', { class: 'sgyr-sched__hint' }, 'Next school day: ' + longDate(next.date) + ' · Day ' + next.day) : null);
  }

  function daysOffSection() {
    const S = SGYR.schedule;
    const cfg = S.config();
    const today = S.ymd(new Date());
    const upcoming = cfg.noSchool.filter((d) => d >= today);
    const date = h('input', { type: 'date', id: 'sgyr-sched-add', class: 'sgyr-sched__input', min: today });
    const add = h('button', {
      type: 'button',
      class: 'sgyr-button',
      on: { click: async () => {
        if (!date.value) { date.focus(); return; }
        await S.setNoSchool(S.fromYmd(date.value), true);
        announce('Added ' + longDate(S.fromYmd(date.value)) + ' as no school.');
      } }
    }, 'Add');
    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-off-title' },
      h('h3', { id: 'sgyr-sched-off-title', class: 'sgyr-sched__heading' }, 'Days off'),
      h('p', { class: 'sgyr-sched__hint' }, 'The day count pauses on weekends and these dates.'),
      upcoming.length
        ? h('ul', { class: 'sgyr-sched__offlist' }, upcoming.map((d) => h('li', null,
          h('span', null, longDate(S.fromYmd(d))),
          h('button', {
            type: 'button',
            class: 'sgyr-icon-button',
            'aria-label': 'Remove ' + longDate(S.fromYmd(d)),
            on: { click: async () => { await S.setNoSchool(S.fromYmd(d), false); announce('Removed.'); } }
          }, icon('close', { size: 14 })))))
        : null,
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-add', class: 'sgyr-visually-hidden' }, 'Date with no school'),
        date, add));
  }

  function bellsSection() {
    const S = SGYR.schedule;
    const cfg = S.config();
    const byId = new Map(cfg.bells.map((b) => [b.id, b]));
    const inputs = [];
    const save = async () => {
      const bells = [];
      for (const { id, start, end } of inputs) {
        if (start.value && end.value && end.value > start.value) bells.push({ id, start: start.value, end: end.value });
      }
      await S.setBells(bells);
      announce('Bell times saved.');
    };
    const rows = SLOTS.map((id) => {
      const known = byId.get(id);
      const label = S.PERIOD_LABEL(id);
      const start = h('input', { type: 'time', class: 'sgyr-sched__input', 'aria-label': label + ' starts' });
      const end = h('input', { type: 'time', class: 'sgyr-sched__input', 'aria-label': label + ' ends' });
      if (known) { start.value = known.start; end.value = known.end; }
      for (const el of [start, end]) el.addEventListener('change', save, { signal: SGYR.session.signal });
      inputs.push({ id, start, end });
      return h('tr', null, h('th', { scope: 'row' }, label), h('td', null, start), h('td', null, end));
    });
    const reset = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--ghost',
      on: { click: async () => { await S.setBells([]); announce('Bell times reset to the school schedule.'); } }
    }, 'Reset to school times');
    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-bells' },
      h('h3', { id: 'sgyr-sched-bells', class: 'sgyr-sched__heading' }, 'Bell times (regular day)'),
      h('p', { class: 'sgyr-sched__hint' }, 'Rustin High School times, editable. Lunch & Learn is the Golden Knight Block. 2-Hour Delay and Half-Day times are built in: pick them under Bell schedule on those days.'),
      h('table', { class: 'sgyr-sched__bells' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sgyr-visually-hidden' }, 'Period')), h('th', { scope: 'col' }, 'Starts'), h('th', { scope: 'col' }, 'Ends'))),
        h('tbody', null, rows)),
      h('div', { class: 'sgyr-sched__row' }, reset));
  }

  function render() {
    if (!body) return;
    const focused = document.activeElement && body.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused ? (focused.id || focused.getAttribute('aria-label')) : '';
    body.replaceChildren(todaySection(), daysOffSection(), bellsSection());
    if (focusKey) {
      const again = body.querySelector('#' + CSS.escape(focusKey)) || body.querySelector('[aria-label="' + CSS.escape(focusKey) + '"]');
      if (again) again.focus();
    }
  }

  function build() {
    body = h('div', { class: 'sgyr-sched__body' });
    status = h('p', { class: 'sgyr-visually-hidden', role: 'status', 'aria-live': 'polite' });
    dialog = owned(h('dialog', { id: 'sgyr-sched', class: 'sgyr-ce sgyr-sched', 'aria-labelledby': 'sgyr-sched-title' },
      h('div', { class: 'sgyr-ce__head' },
        h('h2', { id: 'sgyr-sched-title', class: 'sgyr-ce__title' }, 'School schedule'),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: () => close() } }, icon('close', { size: 18 }))),
      body,
      h('div', { class: 'sgyr-ce__foot' },
        h('span'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: () => close() } }, 'Done')),
      status));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); }, { signal: SGYR.session.signal });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }, { signal: SGYR.session.signal });
    document.body.appendChild(dialog);
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    if (SGYR.quickSettings) SGYR.quickSettings.close();
    render();
    dialog.showModal();
    const first = dialog.querySelector('select:not([disabled]), input');
    if (first) first.focus();
  }

  function close() {
    if (!dialog || !dialog.open) return;
    dialog.close();
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  /** Settings changed (from here or elsewhere). */
  function refresh() {
    renderBadge();
    if (dialog && dialog.open) render();
  }

  function start() {
    SGYR.safe('day badge', startBadge);
  }

  function stop() {
    if (dialog && dialog.open) dialog.close();
    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = null;
    dialog = null;
    body = null;
    status = null;
    badge = null;
    badgeWrap = null;
    returnFocus = null;
  }

  SGYR.scheduleUI = Object.freeze({ start, stop, open, close, refresh });
})();
