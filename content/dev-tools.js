/*
 * Schoology Redesign — Developer view of the account menu.
 *
 * Hidden on purpose. Ways in:
 *   - click the photo at the top of the account menu 5 times quickly
 *   - Option/Alt-click that name
 *   - Alt+Shift+` (backquote) anywhere; Alt+Shift+D is the theme shortcut
 *
 * Lets you fire every pop-out (content/island.js), pretend it's another
 * time and run the real checks, keep chips open, ignore "show once",
 * fake unread counts, reset what the pop-outs remember, and replay or
 * re-arm the welcome tour. Nothing here is
 * saved except the resets, which clear the island's own memory.
 *
 * Health: whether each Schoology page / feed the extension reads still had
 * the expected layout last time (SGYR.reads), and the required Schoology
 * elements that were missing on this page (SGYR.diagnostics.missing).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.devTools) return;

  const { h } = SGYR.dom;
  let timer = 0;

  // run(event, button): the button is passed along because event.currentTarget
  // is gone by the time a promise resolves.
  const btn = (text, run, extra) => h('button', { type: 'button', class: 'sgyr-devv__btn' + (extra ? ' ' + extra : ''), on: { click: (event) => run(event, event.currentTarget) } }, text);
  const section = (title, ...kids) => h('section', { class: 'sgyr-devv__section' }, h('h3', { class: 'sgyr-devv__h' }, title), ...kids);
  const row = (...kids) => h('div', { class: 'sgyr-devv__row' }, ...kids);
  const pad = (n) => String(n).padStart(2, '0');
  const localInput = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const fmt = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(d);

  function switchRow(label, get, set) {
    const input = h('input', { type: 'checkbox', role: 'switch' });
    input.checked = get();
    input.addEventListener('change', () => set(input.checked));
    return h('label', { class: 'sgyr-devv__switch' }, h('span', null, label), input);
  }

  /** A school day at hh:mm (today if it's a school day, else the next one). */
  function schoolDayAt(minutes) {
    const S = SGYR.schedule;
    let d = new Date();
    if (!S.dayOf(d)) {
      const next = S.nextSchoolDay(d);
      if (next) d = next.date;
    }
    const out = new Date(d);
    out.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return out;
  }

  const mins = (hhmm) => { const [a, b] = hhmm.split(':').map(Number); return a * 60 + b; };

  const READ_LABEL = {
    grades: 'Grade Report', notifications: 'Notifications feed', messages: 'Messages feed',
    upcoming: 'Upcoming events', todo: 'To-Do list (Home)', courses: 'My Courses', materials: 'Course materials'
  };

  function ago(at) {
    const s = Math.round((Date.now() - at) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  }

  /** Read health and missing elements, filled into `box`. */
  async function renderHealth(box) {
    const all = SGYR.reads ? await SGYR.reads.all() : {};
    const names = Object.keys(READ_LABEL).concat(Object.keys(all).filter((k) => !READ_LABEL[k]));
    const rows = names.map((name) => {
      const r = all[name];
      const state = !r ? 'is-unknown' : r.ok ? 'is-ok' : 'is-bad';
      const text = !r ? 'not read yet' : (r.ok ? (r.count === null ? 'ok' : r.count + ' found') : (r.detail || 'unexpected layout')) + ' · ' + ago(r.at);
      return h('li', { class: 'sgyr-devv__health ' + state },
        h('span', { class: 'sgyr-devv__dot', 'aria-hidden': 'true' }),
        h('span', null, READ_LABEL[name] || name),
        h('span', { class: 'sgyr-devv__t' }, (r && !r.ok ? 'Changed? ' : '') + text));
    });
    const missing = (SGYR.diagnostics && SGYR.diagnostics.missing) || [];
    const here = missing.filter((m) => m.page === location.pathname);
    box.replaceChildren(
      h('ul', { class: 'sgyr-devv__log sgyr-devv__healthlist' }, rows),
      h('p', { class: 'sgyr-devv__muted' }, here.length
        ? 'Missing on this page: ' + here.map((m) => m.path).join(', ')
        : 'No required Schoology elements missing on this page.'));
  }

  /** Re-read the feeds and the Grade Report now (skips nothing it can't). */
  async function checkReads() {
    const V = SGYR.accountViews;
    if (!V) return;
    V.clearCache();
    await Promise.allSettled([V.gradeReport(), V.notifications(), V.messages(), V.nextEvent()]);
  }

  function render(onBack) {
    stopTimer();
    const I = SGYR.island;
    const D = I && I.dev;
    const S = SGYR.schedule;
    const status = h('dl', { class: 'sgyr-devv__status' });
    const log = h('ol', { class: 'sgyr-devv__log' });
    const clock = h('input', { type: 'datetime-local', class: 'sgyr-devv__input', step: '60' });
    const health = h('div', null, h('p', { class: 'sgyr-devv__muted' }, 'Loading…'));
    renderHealth(health).catch(() => {});

    function refresh() {
      if (!D) return;
      const info = D.info();
      const pairs = [
        ['Clock', fmt(info.time) + (D.offset ? ' (pretend)' : '')],
        ['Day', info.day ? 'Day ' + info.day + (info.kind !== 'regular' ? ' · ' + info.kind : '') : 'No school'],
        ['State', info.state],
        ['Period', info.period],
        ['Pop-outs', info.level + ' · ' + info.queued + ' queued · ' + info.remembered + ' remembered']
      ];
      status.replaceChildren(...pairs.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
      log.replaceChildren(...(info.log.length
        ? info.log.map((e) => h('li', null, h('span', { class: 'sgyr-devv__t' }, new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(e.at)), ' p' + e.priority + ' · ' + e.text))
        : [h('li', { class: 'sgyr-devv__muted' }, 'Nothing yet')]));
    }

    function setClock(date) {
      D.setTime(date);
      clock.value = localInput(date || new Date());
      refresh();
    }

    clock.value = localInput(D ? D.now() : new Date());
    clock.addEventListener('change', () => { if (clock.value) setClock(new Date(clock.value)); });

    // "Bell in 4 min": the next bell today (or the first of the next school day).
    function beforeBell() {
      const base = schoolDayAt(0);
      const bells = S.bellsFor(base);
      if (!bells.length) return;
      const nowMin = new Date().getHours() * 60 + new Date().getMinutes();
      const sameDay = S.ymd(base) === S.ymd(new Date());
      const slot = (sameDay && bells.find((b) => mins(b.end) - 4 > nowMin)) || bells[0];
      setClock(schoolDayAt(mins(slot.end) - 4));
    }

    const customText = h('input', { type: 'text', class: 'sgyr-devv__input', placeholder: 'Custom text', value: 'Hello from dev' });
    const customSub = h('input', { type: 'text', class: 'sgyr-devv__input', placeholder: 'Second line (optional)' });
    const customTone = h('select', { class: 'sgyr-devv__input' }, ['accent', 'blue', 'amber', 'violet', 'green', 'slate'].map((t) => h('option', { value: t }, t)));
    const customPri = h('select', { class: 'sgyr-devv__input', 'aria-label': 'Priority' }, [0, 1, 2, 3].map((p) => h('option', { value: String(p) }, 'p' + p)));

    const bump = (kind, n) => SGYR.accountMenu && SGYR.accountMenu.devBump(kind, n);
    const flash = (button, text) => { const old = button.textContent; button.textContent = text; setTimeout(() => { button.textContent = old; }, 1200); };

    const body = !D
      ? h('p', { class: 'sgyr-devv__muted' }, 'Pop-outs are not running on this page.')
      : h('div', null,
        section('Now', status),
        section('Health', health,
          row(btn('Check reads now', (e) => { const b = e.currentTarget; b.textContent = 'Checking…'; checkReads().then(() => renderHealth(health)).finally(() => { b.textContent = 'Check reads now'; }); }, 'is-primary')),
          h('p', { class: 'sgyr-devv__muted' }, 'Red means a Schoology page or feed no longer looks the way the redesign expects; that feature falls back to Schoology’s own.')),
        section('Fire a pop-out',
          h('div', { class: 'sgyr-devv__chips' }, I.DEMO_KINDS.map((k) => btn(k, () => I.demo(k)))),
          row(btn('Queue all', () => D.queueAll(), 'is-primary'), btn('Clear queue', () => D.clearQueue()))),
        section('Custom',
          customText, customSub,
          row(customTone, customPri, btn('Send', () => D.custom(customText.value, customSub.value, customTone.value, Number(customPri.value)), 'is-primary'))),
        section('Pretend it’s…',
          clock,
          h('div', { class: 'sgyr-devv__chips' },
            btn('Bell in 4 min', beforeBell),
            btn('7:25 AM', () => setClock(schoolDayAt(7 * 60 + 25))),
            btn('5:30 PM', () => setClock(schoolDayAt(17 * 60 + 30))),
            btn('Real time', () => setClock(null))),
          row(btn('Run checks', (e, b) => { D.runChecks().then(refresh); flash(b, 'Ran'); }, 'is-primary')),
          h('p', { class: 'sgyr-devv__muted' }, 'Checks: class ending (≤5 min left), day greeting, due tonight (after 5 PM). Turn on “Ignore show-once” to repeat them.')),
        section('Behaviour',
          switchRow('Hold chips open', () => D.hold, (v) => D.setHold(v)),
          switchRow('Ignore show-once', () => D.ignoreOnce, (v) => D.setIgnoreOnce(v))),
        section('Unread counts (fake)',
          row(h('span', { class: 'sgyr-devv__label' }, 'Notifications'), btn('+1', () => bump('notifications', 1)), btn('+5', () => bump('notifications', 5))),
          row(h('span', { class: 'sgyr-devv__label' }, 'Messages'), btn('+1', () => bump('messages', 1)), btn('+5', () => bump('messages', 5))),
          row(btn('Clear fakes', () => { bump('notifications', 0); bump('messages', 0); }))),
        section('Memory',
          h('div', { class: 'sgyr-devv__chips' },
            btn('Forget shown', (e, b) => D.reset('once').then(() => { refresh(); flash(b, 'Done'); })),
            btn('Forget grades', (e, b) => D.reset('grades').then(() => flash(b, 'Done'))),
            btn('Forget To-Do', (e, b) => D.reset('todo').then(() => flash(b, 'Done'))),
            btn('Forget all', (e, b) => D.reset('all').then(() => { refresh(); flash(b, 'Done'); }))),
          h('p', { class: 'sgyr-devv__muted' }, 'After forgetting grades or To-Do, the next visit only records; the one after can pop.')),
        section('Welcome tour',
          row(btn('Start tour', () => SGYR.tour && SGYR.tour.start(true), 'is-primary'),
            btn('Show on next load', (e, b) => SGYR.tour && SGYR.tour.reset().then(() => flash(b, 'Will show')))),
          h('p', { class: 'sgyr-devv__muted' }, 'It starts by itself once, on the first session after install.')),
        section('Recent pop-outs', log));

    let version = '';
    try { version = chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version; } catch (err) { /* context gone */ }

    const view = h('div', { class: 'sgyr-qs sgyr-devv', role: 'group', 'aria-labelledby': 'sgyr-devv-title' },
      h('div', { class: 'sgyr-qs__head' },
        h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: onBack } }, SGYR.dom.icon('arrowLeft', { size: 18 })),
        h('h2', { id: 'sgyr-devv-title', class: 'sgyr-qs__title' }, 'Developer'),
        h('span', { class: 'sgyr-devv__ver' }, version)),
      h('div', { class: 'sgyr-qs__body sgyr-devv__body' }, body));

    refresh();
    timer = setInterval(() => { if (!view.isConnected) stopTimer(); else refresh(); }, 1000);
    return view;
  }

  function stopTimer() {
    clearInterval(timer);
    timer = 0;
  }

  SGYR.devTools = Object.freeze({ render, stop: stopTimer });
})();
