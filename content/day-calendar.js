/*
 * Redesign for Schoology — the Day badge's calendar: the next few days at a
 * glance. Each day shows its school Day (or "No school"), then everything on
 * it, in time order:
 *   Google Calendar events (content/google-calendar.js), Schoology events
 *   (Upcoming list) and due work (To-Do list).
 * ‹ › move by a few days; the footer opens School schedule, the Schoology
 * calendar and the Google Calendar connection.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.dayCalendar) return;

  const { h, icon } = SGYR.dom;
  const DAY = 24 * 60 * 60 * 1000;

  let pop = null;
  let anchor = null;
  let offset = 0;        // days from today shown first
  let setup = false;     // showing the Google connection panel
  let stopOutside = null;

  const days = () => (window.innerWidth < 760 ? 3 : 5);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

  /* Data ----------------------------------------------------------------------- */

  async function sources() {
    const [gcal, feeds, upcoming, due] = await Promise.all([
      SGYR.gcal ? SGYR.gcal.cached() : null,
      SGYR.gcal ? SGYR.gcal.feeds() : [],
      SGYR.accountViews && SGYR.accountViews.upcoming ? SGYR.accountViews.upcoming().catch(() => []) : [],
      SGYR.homePage && SGYR.homePage.cachedDue ? SGYR.homePage.cachedDue().catch(() => []) : []
    ]);
    return { gcal, feeds, upcoming: upcoming || [], due: due || [] };
  }

  function itemsFor(day, data) {
    const from = day.getTime();
    const to = from + DAY;
    const out = [];
    for (const e of (data.gcal && data.gcal.events) || []) {
      if (e.allDay ? !(e.s < to && e.e > from) : !(e.s >= from && e.s < to)) continue;
      const feed = data.feeds[e.feed] || {};
      out.push({ kind: 'google', sort: e.allDay ? -1 : e.s, allDay: e.allDay, time: e.allDay ? '' : time.format(new Date(e.s)), title: e.t, sub: e.loc, color: feed.color || '#4285f4',
        href: /icloud\.com/.test(feed.url || '') ? 'https://www.icloud.com/calendar/' : 'https://calendar.google.com/calendar/r/day/' + day.getFullYear() + '/' + (day.getMonth() + 1) + '/' + day.getDate() });
    }
    for (const ev of data.upcoming) {
      const d = ev.date ? new Date(ev.date) : null;
      if (!d || Number.isNaN(d.getTime()) || startOf(d).getTime() !== from) continue;
      out.push({ kind: 'school', sort: from + 1, allDay: true, time: '', title: ev.title, href: ev.url || '/calendar' });
    }
    for (const t of data.due) {
      if (!t.due || t.due.getTime() < from || t.due.getTime() >= to) continue;
      out.push({ kind: SGYR.features && SGYR.features.isTest(t.title) ? 'test' : 'due', sort: t.due.getTime(), allDay: false, time: (SGYR.features && SGYR.features.isTest(t.title) ? 'Test ' : 'Due ') + time.format(t.due), title: t.title, sub: t.course, href: t.url });
    }
    return out.sort((a, b) => a.sort - b.sort);
  }

  function dayLabel(day) {
    const S = SGYR.schedule;
    try {
      const n = S.dayOf(day);
      if (n) {
        const kind = S.kindOf(day);
        return { text: (S.dayLabel(n) || 'School day') + (kind === 'delay' ? ' · Delay' : kind === 'half' ? ' · Half' : ''), school: true };
      }
      const wd = day.getDay();
      return { text: wd === 0 || wd === 6 ? 'Weekend' : 'No school', school: false };
    } catch (err) { return { text: '', school: false }; }
  }

  /* Render -------------------------------------------------------------------- */

  async function paint() {
    if (!pop) return;
    const data = await sources();
    if (!pop) return;
    const body = pop.querySelector('.sgyr-dc__body');
    if (setup) { body.replaceChildren(setupPanel(data.feeds)); return; }
    const today = startOf(SGYR.clock.now());
    const n = days();
    const cols = [];
    for (let i = 0; i < n; i += 1) {
      const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset + i);
      const label = dayLabel(day);
      const items = itemsFor(day, data);
      const isToday = day.getTime() === today.getTime();
      cols.push(h('section', { class: 'sgyr-dc__day' + (isToday ? ' is-today' : '') + (label.school ? '' : ' is-off'), 'aria-label': day.toDateString() },
        h('header', { class: 'sgyr-dc__day-head' },
          h('span', { class: 'sgyr-dc__dow' }, isToday ? 'Today' : day.toLocaleDateString(undefined, { weekday: 'short' })),
          h('span', { class: 'sgyr-dc__date' }, String(day.getDate())),
          label.text ? h('span', { class: 'sgyr-dc__rot' }, label.text) : null),
        h('div', { class: 'sgyr-dc__items' },
          items.length ? items.map((it) => h('a', Object.assign({ class: 'sgyr-dc__item is-' + it.kind + (it.allDay ? ' is-allday' : ''), href: it.href, title: it.title + (it.sub ? ' · ' + it.sub : ''), style: it.color ? '--dot:' + it.color : null },
            it.kind === 'google' ? { target: '_blank', rel: 'noopener' } : {}),
          it.time ? h('span', { class: 'sgyr-dc__time' }, it.time) : null,
          h('span', { class: 'sgyr-dc__title' }, it.title)))
            : h('p', { class: 'sgyr-dc__empty' }, 'Nothing'))));
    }
    const range = pop.querySelector('.sgyr-dc__range');
    const first = new Date(today.getTime() + offset * DAY);
    range.textContent = first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const notes = [];
    if (!data.feeds.length) notes.push(h('button', { type: 'button', class: 'sgyr-dc__connect', on: { click: () => { setup = true; paint(); } } }, icon('calendar', { size: 14 }), 'Connect a calendar'));
    if (data.gcal && data.gcal.errors && data.gcal.errors.length) notes.push(h('p', { class: 'sgyr-dc__warn' }, data.gcal.errors.map((e) => e.name + ': ' + e.message).join(' ')));
    body.replaceChildren(h('div', { class: 'sgyr-dc__grid', style: '--cols:' + n }, cols), ...notes);
  }

  function setupPanel(feeds) {
    const input = h('input', { type: 'url', class: 'sgyr-dc__input', placeholder: 'webcal://p…-caldav.icloud.com/published/… or Google iCal address', 'aria-label': 'Calendar link', autocomplete: 'off', spellcheck: 'false' });
    const msg = h('p', { class: 'sgyr-dc__msg', role: 'status', 'aria-live': 'polite' });
    const add = h('button', { type: 'button', class: 'sgyr-dc__btn is-primary' }, 'Connect');
    const submit = async () => {
      add.disabled = true;
      msg.textContent = 'Checking…';
      const res = await SGYR.gcal.addFeed(input.value);
      add.disabled = false;
      if (res.ok) { msg.textContent = 'Connected “' + res.name + '”.'; input.value = ''; setup = false; paint(); }
      else msg.textContent = res.message;
    };
    add.addEventListener('click', submit);
    input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); submit(); } });
    setTimeout(() => input.focus(), 0);
    return h('div', { class: 'sgyr-dc__setup' },
      h('h3', null, 'Connect a calendar'),
      feeds.length ? h('ul', { class: 'sgyr-dc__feeds' }, feeds.map((f) => h('li', null,
        h('span', { class: 'sgyr-dc__swatch', style: '--dot:' + f.color }), h('span', { class: 'sgyr-dc__feed-name' }, f.name),
        h('button', { type: 'button', class: 'sgyr-dc__btn', on: { click: async () => { await SGYR.gcal.removeFeed(f.url); paint(); } } }, 'Remove')))) : null,
      h('p', { class: 'sgyr-dc__fine' }, h('strong', null, 'iCloud: '), 'in the Calendar app (or icloud.com/calendar), click the share icon next to a calendar, turn on ', h('strong', null, 'Public Calendar'), ', copy the link and paste it here.'),
      h('p', { class: 'sgyr-dc__fine' }, h('strong', null, 'Google: '), 'open ', h('a', { href: 'https://calendar.google.com/calendar/r/settings', target: '_blank', rel: 'noopener' }, 'Google Calendar settings'), ', pick a calendar → Integrate calendar → copy “Secret address in iCal format”.'),
      h('div', { class: 'sgyr-dc__row' }, SGYR.dom.fieldForm(input), add),
      msg,
      h('p', { class: 'sgyr-dc__fine' }, 'Read-only. Links stay on this device (not in backups) and are only sent to Apple or Google. Add one link per calendar.'),
      h('button', { type: 'button', class: 'sgyr-dc__link', on: { click: () => { setup = false; paint(); } } }, '← Back to calendar'));
  }

  function build() {
    const step = (dir) => () => { offset += dir * days(); setup = false; paint(); };
    pop = SGYR.dom.owned(h('div', { class: 'sgyr-dc', role: 'dialog', 'aria-label': 'Next few days' },
      h('div', { class: 'sgyr-dc__head' },
        h('strong', { class: 'sgyr-dc__range' }),
        h('div', { class: 'sgyr-dc__nav' },
          h('button', { type: 'button', class: 'sgyr-dc__icon', 'aria-label': 'Earlier days', on: { click: step(-1) } }, '‹'),
          h('button', { type: 'button', class: 'sgyr-dc__today-btn', on: { click: () => { offset = 0; setup = false; paint(); } } }, 'Today'),
          h('button', { type: 'button', class: 'sgyr-dc__icon', 'aria-label': 'Later days', on: { click: step(1) } }, '›'))),
      h('div', { class: 'sgyr-dc__body' }),
      h('div', { class: 'sgyr-dc__foot' },
        h('button', { type: 'button', class: 'sgyr-dc__link', on: { click: () => { close(); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); } } }, icon('clock', { size: 13 }), 'School schedule'),
        h('button', { type: 'button', class: 'sgyr-dc__link', on: { click: () => { setup = true; paint(); } } }, icon('calendar', { size: 13 }), 'Calendars'),
        SGYR.features ? h('button', { type: 'button', class: 'sgyr-dc__link', on: { click: () => { close(); SGYR.features.openPlanner(); } } }, icon('grid', { size: 13 }), 'Week planner') : null,
        h('a', { class: 'sgyr-dc__link', href: '/calendar' }, 'Open Schoology calendar', icon('arrowRight', { size: 13 })))));
    pop.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
    });
    document.body.append(pop);
  }

  function place() {
    if (!pop || !anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = pop.offsetWidth;
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    pop.style.top = Math.round(r.bottom + 8) + 'px';
    pop.style.left = Math.round(left) + 'px';
  }

  function open(from) {
    if (pop) { close(); return; }
    anchor = from || null;
    offset = 0;
    setup = false;
    build();
    if (anchor) anchor.setAttribute('aria-expanded', 'true');
    paint().then(place);
    requestAnimationFrame(place);
    pop.tabIndex = -1;
    pop.focus({ preventScroll: true });
    // Fresh Google events when the copy is old (paints again when they land).
    if (SGYR.gcal) SGYR.gcal.cached().then((c) => { if (!c || Date.now() - c.at > SGYR.gcal.MAX_AGE) SGYR.gcal.refresh().then(() => paint()); });
    const onDown = (event) => { if (pop && !pop.contains(event.target) && !(anchor && anchor.contains(event.target))) close(); };
    const onResize = () => place();
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onResize);
    stopOutside = () => { document.removeEventListener('pointerdown', onDown, true); window.removeEventListener('resize', onResize); };
  }

  function close(focusBack) {
    if (stopOutside) stopOutside();
    stopOutside = null;
    if (pop) pop.remove();
    pop = null;
    if (anchor) { anchor.setAttribute('aria-expanded', 'false'); if (focusBack) anchor.focus(); }
    anchor = null;
  }

  SGYR.dayCalendar = Object.freeze({ open, close, get isOpen() { return !!pop; } });
})();
