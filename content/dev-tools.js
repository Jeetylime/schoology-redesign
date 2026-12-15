/*
 * Redesign for Schoology — Developer view of the account menu.
 *
 * Hidden on purpose. Ways in:
 *   - click the photo at the top of the account menu 5 times quickly
 *   - Option/Alt-click that name
 *   - Alt+Shift+` (backquote) anywhere; Alt+Shift+D is the theme shortcut
 *
 * A live clock header (the time the extension thinks it is, the school day
 * and period), then four tabs:
 *   Time      pretend it's another time (SGYR.clock, content/core.js): the
 *             school-day bar, top-bar chip, tab timer, study hall and
 *             pop-outs all follow it in this tab until "Real time".
 *   Pop-outs  fire any pop-out (content/island.js), send a custom one, run
 *             the time checks, hold chips open, ignore "show once".
 *   Health    whether each Schoology page / feed the extension reads still
 *             had the expected layout (SGYR.reads) and missing elements.
 *   Data      fake unread counts, forget what pop-outs remember, the tour.
 *
 * While pretending, a small pill in the corner of every page says so.
 */
(() => {
  'use strict';
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.devTools) return;

  const { h, icon } = SGYR.dom;
  let timer = 0;
  let tab = 'time';

  const TABS = [['time', 'Time'], ['popouts', 'Pop-outs'], ['health', 'Health'], ['data', 'Data']];

  const DEMO_LABEL = {
    end: 'Class ending', day: 'Good morning', delay: 'Delay day', tonight: 'Due tonight', new: 'New assignment',
    grade: 'New grade', gradeDrop: 'Grade drop', psSignedOut: 'PS signed out', setting: 'Setting changed',
    copied: 'Link copied', opening: 'Opening…', updated: 'Updated'
  };

  const READ_LABEL = {
    grades: 'Grade Report', notifications: 'Notifications feed', messages: 'Messages feed',
    upcoming: 'Upcoming events', recentActivity: 'Recent Activity', todo: 'To-Do list (Home)', courses: 'My Courses', materials: 'Course materials'
  };

  // run(event, button): the button is passed along because event.currentTarget
  // is gone by the time a promise resolves.
  const btn = (text, run, extra, title) => h('button', { type: 'button', class: 'sgyr-devv__btn' + (extra ? ' ' + extra : ''), title: title || null, on: { click: (event) => run(event, event.currentTarget) } }, text);
  const group = (title, ...kids) => h('section', { class: 'sgyr-devv__group' }, title ? h('h3', { class: 'sgyr-devv__h' }, title) : null, ...kids);
  const row = (...kids) => h('div', { class: 'sgyr-devv__row' }, ...kids);
  const chips = (...kids) => h('div', { class: 'sgyr-devv__chips' }, ...kids);
  const note = (text) => h('p', { class: 'sgyr-devv__note' }, text);
  const pad = (n) => String(n).padStart(2, '0');
  const localInput = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const fmtDay = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(d);
  const fmtClock = (d) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit' }).format(d);
  const fmtShort = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(d);
  const mins = (hhmm) => { const [a, b] = String(hhmm).split(':').map(Number); return a * 60 + b; };
  const flash = (button, text) => { const old = button.textContent; button.textContent = text; setTimeout(() => { button.textContent = old; }, 1200); };

  function switchRow(label, hint, get, set) {
    const input = h('input', { type: 'checkbox', role: 'switch' });
    input.checked = get();
    input.addEventListener('change', () => set(input.checked));
    return h('label', { class: 'sgyr-devv__switch' }, h('span', null, h('strong', null, label), hint ? h('small', null, hint) : null), input);
  }

  function ago(at) {
    const s = Math.round((Date.now() - at) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' h ago';
    return Math.round(s / 86400) + ' d ago';
  }

  /* Time presets ------------------------------------------------------------ */

  const S = () => SGYR.schedule;
  const at = (date, minutes) => { const d = new Date(date); d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0); return d; };

  /** The school day presets aim at: today if it is one, else the next. */
  function targetDay() {
    const real = new Date();
    if (S().dayOf(real)) return real;
    const next = S().nextSchoolDay(real);
    return next ? next.date : null;
  }

  function slotsOn(date) {
    const day = S().dayOf(date);
    if (!day) return [];
    const classes = S().classesOn(day);
    return S().bellsFor(date).map((b) => ({ id: b.id, label: S().PERIOD_LABEL(b.id), course: classes.get(b.id) || null, start: b.start, end: b.end }));
  }

  const STUDY_RE = /\bstudy\s*hall\b|\bSH\d{1,2}\b|\bflex\s*(period|time)\b|\bstudy\s*period\b/i;

  /** [label, () => Date | null] for each preset that makes sense right now. */
  function presets() {
    if (!S()) return [];
    const day = targetDay();
    const slots = day ? slotsOn(day) : [];
    const out = [];
    if (slots.length) {
      const first = slots[0];
      const last = slots[slots.length - 1];
      out.push(['Before school', () => at(day, mins(first.start) - 15)]);
      out.push(['In class', () => at(day, mins(first.start) + Math.round((mins(first.end) - mins(first.start)) / 2))]);
      out.push(['Class ends in 4 min', () => at(day, mins(first.end) - 4)]);
      if (slots[1] && mins(slots[1].start) > mins(first.end)) out.push(['Passing', () => at(day, mins(first.end) + 1)]);
      const study = slots.find((s) => s.course && STUDY_RE.test(s.course.title || ''));
      if (study) out.push(['Study hall', () => at(day, mins(study.start) + 3)]);
      out.push(['After school', () => at(day, mins(last.end) + 45)]);
    }
    out.push(['7:30 PM (due tonight)', () => at(day || new Date(), 19 * 60 + 30)]);
    out.push(['Day off', () => {
      const d = new Date();
      for (let i = 0; i < 14; i++) { d.setDate(d.getDate() + (i ? 1 : 0)); if (!S().dayOf(d)) return at(d, 11 * 60); }
      return null;
    }]);
    return out;
  }

  /* Health ------------------------------------------------------------------ */

  async function renderHealth(box) {
    const all = SGYR.reads ? await SGYR.reads.all() : {};
    const names = Object.keys(READ_LABEL).concat(Object.keys(all).filter((k) => !READ_LABEL[k]));
    const rows = names.map((name) => {
      const r = all[name];
      const state = !r ? 'is-unknown' : r.ok ? 'is-ok' : 'is-bad';
      const text = !r ? 'not read yet' : (r.ok ? (r.count === null ? 'ok' : r.count + ' found') : (r.detail || 'layout changed')) + ' · ' + ago(r.at);
      return h('li', { class: 'sgyr-devv__health ' + state },
        h('span', { class: 'sgyr-devv__dot', 'aria-hidden': 'true' }),
        h('span', null, READ_LABEL[name] || name),
        h('span', { class: 'sgyr-devv__t' }, text));
    });
    const missing = (SGYR.diagnostics && SGYR.diagnostics.missing) || [];
    const here = missing.filter((m) => m.page === location.pathname);
    box.replaceChildren(
      h('ul', { class: 'sgyr-devv__list' }, rows),
      note(here.length ? 'Missing on this page: ' + here.map((m) => m.path).join(', ') : 'Nothing required is missing on this page.'));
  }

  async function checkReads() {
    const V = SGYR.accountViews;
    if (!V) return;
    V.clearCache();
    await Promise.allSettled([V.gradeReport(), V.notifications(), V.messages(), V.nextEvent()]);
  }

  /* The view ---------------------------------------------------------------- */

  function render(onBack, opts) {
    stopTimer();
    const I = SGYR.island;
    const D = I && I.dev;
    const C = SGYR.clock;

    // Header: what time the extension thinks it is.
    const clockDay = h('span', { class: 'sgyr-devv__clock-day' });
    const clockTime = h('span', { class: 'sgyr-devv__clock-time' });
    const clockSub = h('span', { class: 'sgyr-devv__clock-sub' });
    const realBtn = btn('Real time', () => setClock(null), 'is-warn');
    const head = h('div', { class: 'sgyr-devv__now' },
      h('div', { class: 'sgyr-devv__clock' }, h('span', null, clockDay, clockTime), clockSub),
      realBtn);

    function describe(when) {
      if (!S()) return '';
      const st = S().status(when);
      const day = st.day ? (S().dayLabel(st.day) || 'School day') + (st.kind && st.kind !== 'regular' ? ' · ' + S().KIND_LABEL[st.kind] : '') : 'No school';
      const where = st.state === 'class' && st.now ? st.now.label + ' until ' + S().timeLabel(st.now.end)
        : (st.state === 'before' || st.state === 'passing') && st.next ? 'Next: ' + st.next.label + ' at ' + S().timeLabel(st.next.start)
          : st.state === 'after' ? 'After school' : st.state === 'setup' ? 'No bell times' : '';
      return [day, where].filter(Boolean).join(' · ');
    }

    // Time tab.
    const clockInput = h('input', { type: 'datetime-local', class: 'sgyr-devv__input', step: '60', 'aria-label': 'Pretend date and time' });
    clockInput.addEventListener('change', () => { if (clockInput.value) setClock(new Date(clockInput.value)); });
    const nudge = (ms) => setClock(new Date(C.now().getTime() + ms));

    function setClock(date) {
      C.set(date);
      refresh(true);
    }

    const timePanel = () => h('div', { class: 'sgyr-devv__panel' },
      group(null,
        clockInput,
        h('div', { class: 'sgyr-devv__nudge' },
          btn('−1 h', () => nudge(-36e5)), btn('−15 m', () => nudge(-9e5)), btn('+15 m', () => nudge(9e5)), btn('+1 h', () => nudge(36e5)), btn('+1 day', () => nudge(864e5)))),
      group('Jump to', chips(...presets().map(([label, make]) => btn(label, () => { const d = make(); if (d) setClock(d); })))),
      note('Home’s school-day bar, the top-bar chip, the tab timer, study hall and pop-outs follow this time in this tab. It resets when the tab closes. The toolbar badge keeps the real day.'));

    // Pop-outs tab.
    const log = h('ol', { class: 'sgyr-devv__log' });
    const queueLine = h('span', { class: 'sgyr-devv__t' });
    const customText = h('input', { type: 'text', class: 'sgyr-devv__input', placeholder: 'Text', value: 'Hello from dev', 'aria-label': 'Pop-out text' });
    const customSub = h('input', { type: 'text', class: 'sgyr-devv__input', placeholder: 'Second line (optional)', 'aria-label': 'Second line' });
    const customTone = h('select', { class: 'sgyr-devv__input', 'aria-label': 'Color' }, ['accent', 'blue', 'amber', 'violet', 'green', 'red', 'slate'].map((t) => h('option', { value: t }, t)));
    const customPri = h('select', { class: 'sgyr-devv__input', 'aria-label': 'Priority' }, [0, 1, 2, 3].map((p) => h('option', { value: String(p) }, 'Priority ' + p)));

    // Desktop notification tests (content/desktop-notify.js, background/service-worker.js).
    const DESK_SAMPLES = [
      ['Notification', { title: 'Ms. West posted Unit 5 Quiz in English 11', message: '', kind: 'alerts' }],
      ['Message', { title: 'Savannah West', message: 'Reminder — The Crucible essay is due Friday', kind: 'messages' }],
      ['Post', { title: 'Caitlin Boyle · RHS Library Resources', message: 'Make it Monday in the Library during Knight Time!', kind: 'posts' }],
      ['Pop-out', { title: 'Test tomorrow', message: 'Pre-Calculus · Unit 5 Quiz', kind: 'popouts' }]
    ];
    const deskStatus = note('Checking…');
    const ask = (msg) => new Promise((resolve) => { try { chrome.runtime.sendMessage(msg).then(resolve, () => resolve(null)); } catch (err) { resolve(null); } });
    ask({ type: 'sgyr:notify-status' }).then((st) => {
      const s = SGYR.state.settings || {};
      deskStatus.textContent = !st ? 'The extension’s background isn’t answering (reload it).'
        : (st.permission ? 'Permission granted' : 'No permission (reload the extension)') + ' · ' + (s.desktopNotify ? 'on' : 'off') + ' · kinds: ' + ['notifyAlerts', 'notifyMessages', 'notifyPosts', 'notifyPopouts'].filter((k) => s[k] !== false).map((k) => k.replace('notify', '').toLowerCase()).join(', ');
    });
    function sendTest(sample, b) {
      ask({ type: 'sgyr:notify', test: true, items: [Object.assign({ id: 'test-' + Date.now(), url: location.origin + '/home' }, sample)] }).then((r) => {
        flash(b, r && r.ok ? 'Sent' : r && r.reason === 'no-permission' ? 'No permission yet' : 'Not sent');
      });
    }

    const popoutPanel = () => (!D
      ? note('Pop-outs are not running on this page.')
      : h('div', { class: 'sgyr-devv__panel' },
        group('Show one', chips(...I.DEMO_KINDS.map((k) => btn(DEMO_LABEL[k] || k, () => I.demo(k)))),
          row(btn('Queue all', () => D.queueAll()), btn('Clear queue', () => D.clearQueue()), queueLine)),
        group('New posts in Recent Activity',
          row(btn('Test the new-post alert', (e, b) => {
            if (!SGYR.features) return;
            const label = b.textContent;
            b.textContent = 'Reading the feed…';
            const done = (text) => { b.textContent = label; flash(b, text); };
            SGYR.features.checkFeed(true).then((r) => done(r || 'Done'), () => done('Couldn’t read the feed'));
          }, 'is-primary')),
          note('Reads your real feed and shows the alert as if your two newest posts were new. Nothing is marked as seen.')),
        group('Desktop notifications',
          deskStatus,
          switchRow('Desktop notifications on', 'Same as the switch in All settings', () => !!(SGYR.state.settings || {}).desktopNotify, (v) => SGYR.settingsStore.save({ desktopNotify: v })),
          chips(...DESK_SAMPLES.map(([label, sample]) => btn(label, (e, b) => sendTest(sample, b)))),
          row(btn('Run the inbox check now', (e, b) => {
            SGYR.settingsStore.kv.set('sgyrDeskCheck', 0).then(() => SGYR.desktopNotify && SGYR.desktopNotify.check()).then(() => flash(b, 'Checked'), () => flash(b, 'Failed'));
          }), btn('Forget what was announced', (e, b) => {
            SGYR.settingsStore.kv.set('sgyrDeskSeen', null).then(() => flash(b, 'Forgot (next check only records)'));
          })),
          note('Test notifications skip the on/off switch and the once-only filter. If nothing appears, check that Brave is allowed to show notifications in your Mac’s System Settings → Notifications.')),
        group('Real checks at the current time',
          row(btn('Run time checks', (e, b) => {
            const was = D.ignoreOnce;
            D.setIgnoreOnce(true);
            D.runChecks().finally(() => D.setIgnoreOnce(was)).then(() => refresh());
            flash(b, 'Ran');
          }, 'is-primary')),
          note('Class ending (5 min or less left), the day greeting and due tonight (after 5 PM). Set the time first on the Time tab.')),
        group('Custom', customText, customSub,
          row(customTone, customPri, btn('Send', () => D.custom(customText.value, customSub.value, customTone.value, Number(customPri.value)), 'is-primary'))),
        group('Behaviour',
          switchRow('Hold chips open', 'They stay until you dismiss them', () => D.hold, (v) => D.setHold(v)),
          switchRow('Ignore show-once', 'Repeat pop-outs that normally show once', () => D.ignoreOnce, (v) => D.setIgnoreOnce(v))),
        group('Recent', log)));

    // Health tab.
    const healthPanel = () => {
      const box = h('div', null, note('Loading…'));
      renderHealth(box).catch(() => {});
      const D0 = SGYR.diagnostics || {};
      const slow = (D0.slow || []).slice().sort((a, b) => b.ms - a.ms).slice(0, 8);
      const speed = group('Speed on this page',
        note((() => {
          if (!D0.readyAt) return 'Still starting.';
          const nav = performance.getEntriesByType('navigation')[0];
          const built = nav ? nav.domInteractive : 0;
          return 'Ready at ' + Math.round(D0.readyAt) + ' ms' + (built ? ', ' + Math.max(0, Math.round(D0.readyAt - built)) + ' ms after Schoology finished building the page (' + Math.round(built) + ' ms)' : '') + '. Jobs over 8 ms:';
        })()),
        slow.length
          ? h('ul', { class: 'sgyr-devv__list' }, slow.map((s) => h('li', { class: 'sgyr-devv__health' + (s.ms >= 50 ? ' is-bad' : s.ms >= 16 ? '' : ' is-ok') },
            h('span', { class: 'sgyr-devv__dot', 'aria-hidden': 'true' }),
            h('span', null, s.label),
            h('span', { class: 'sgyr-devv__t' }, s.ms + ' ms'))))
          : note('Nothing took longer than 8 ms.'));
      return h('div', { class: 'sgyr-devv__panel' },
        speed,
        group(null, box,
          row(btn('Check now', (e, b) => { b.textContent = 'Checking…'; checkReads().then(() => renderHealth(box)).finally(() => { b.textContent = 'Check now'; }); }, 'is-primary'))),
        note('Red means a Schoology page or feed no longer looks the way the redesign expects; that feature falls back to Schoology’s own.'));
    };

    // Data tab.
    const bump = (kind, n) => SGYR.accountMenu && SGYR.accountMenu.devBump(kind, n);
    const dataPanel = () => h('div', { class: 'sgyr-devv__panel' },
      group('Fake unread counts',
        row(h('span', { class: 'sgyr-devv__label' }, 'Notifications'), btn('+1', () => bump('notifications', 1)), btn('+5', () => bump('notifications', 5))),
        row(h('span', { class: 'sgyr-devv__label' }, 'Messages'), btn('+1', () => bump('messages', 1)), btn('+5', () => bump('messages', 5))),
        row(btn('Clear fakes', () => { bump('notifications', 0); bump('messages', 0); }))),
      D ? group('Forget what pop-outs remember',
        chips(
          btn('Shown once', (e, b) => D.reset('once').then(() => flash(b, 'Forgot'))),
          btn('Grades', (e, b) => D.reset('grades').then(() => flash(b, 'Forgot'))),
          btn('To-Do', (e, b) => D.reset('todo').then(() => flash(b, 'Forgot'))),
          btn('Everything', (e, b) => D.reset('all').then(() => flash(b, 'Forgot')), 'is-warn')),
        note('After forgetting grades or To-Do, the next visit only records; the one after can pop.')) : null,
      group('Welcome tour',
        row(btn('Start tour', () => SGYR.tour && SGYR.tour.start(true), 'is-primary'),
          btn('Show on next load', (e, b) => SGYR.tour && SGYR.tour.reset().then(() => flash(b, 'Will show'))))));

    const PANELS = { time: timePanel, popouts: popoutPanel, health: healthPanel, data: dataPanel };
    const body = h('div', { class: 'sgyr-qs__body sgyr-devv__body', role: 'tabpanel' });
    const tabEls = {};
    const tabBar = h('div', { class: 'sgyr-qs__tabs sgyr-devv__tabs', role: 'tablist', 'aria-label': 'Developer sections' },
      TABS.map(([id, label]) => (tabEls[id] = h('button', {
        type: 'button', class: 'sgyr-qs__tab', role: 'tab', 'aria-selected': String(id === tab), tabindex: id === tab ? '0' : '-1',
        on: { click: () => select(id, false) }
      }, label))));
    tabBar.addEventListener('keydown', (event) => {
      const ids = TABS.map(([id]) => id);
      const i = ids.indexOf(tab);
      const next = event.key === 'ArrowRight' ? ids[(i + 1) % ids.length] : event.key === 'ArrowLeft' ? ids[(i - 1 + ids.length) % ids.length] : null;
      if (!next) return;
      event.preventDefault();
      select(next, true);
    });

    function select(id, focus) {
      tab = id;
      for (const [key, el] of Object.entries(tabEls)) {
        el.setAttribute('aria-selected', String(key === id));
        el.tabIndex = key === id ? 0 : -1;
      }
      if (focus) tabEls[id].focus();
      body.setAttribute('aria-label', TABS.find(([key]) => key === id)[1]);
      body.replaceChildren(PANELS[id]());
      refresh(true);
      if (opts && opts.onResize) requestAnimationFrame(() => opts.onResize());
    }

    function refresh(force) {
      const now = C.now();
      clockDay.textContent = fmtDay(now) + ' · ';
      clockTime.textContent = fmtClock(now);
      clockSub.textContent = describe(now);
      head.classList.toggle('is-pretend', C.pretending);
      realBtn.hidden = !C.pretending;
      if (force || document.activeElement !== clockInput) clockInput.value = localInput(now);
      if (D && log.isConnected) {
        const info = D.info();
        queueLine.textContent = info.queued + ' queued · ' + info.level;
        log.replaceChildren(...(info.log.length
          ? info.log.map((e) => h('li', null, h('span', { class: 'sgyr-devv__t' }, fmtClock(e.at)), h('span', null, e.text), h('span', { class: 'sgyr-devv__t' }, 'p' + e.priority)))
          : [h('li', { class: 'sgyr-devv__t' }, 'Nothing yet')]));
      }
    }

    let version = '';
    try { version = chrome.runtime.getManifest().version_name || chrome.runtime.getManifest().version; } catch (err) { /* context gone */ }

    const view = h('div', { class: 'sgyr-qs sgyr-devv', role: 'group', 'aria-labelledby': 'sgyr-devv-title' },
      h('div', { class: 'sgyr-qs__head' },
        h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: onBack } }, icon('arrowLeft', { size: 18 })),
        h('h2', { id: 'sgyr-devv-title', class: 'sgyr-qs__title' }, 'Developer'),
        h('span', { class: 'sgyr-devv__ver' }, version)),
      head,
      tabBar,
      body);

    select(tab, false);
    timer = setInterval(() => { if (!view.isConnected) stopTimer(); else refresh(); }, 1000);
    return view;
  }

  function stopTimer() {
    clearInterval(timer);
    timer = 0;
  }

  /* "Pretending" pill on every page ------------------------------------------ */

  let pill = null;
  let pillTimer = 0;

  function paintPill() {
    const C = SGYR.clock;
    if (!C || !C.pretending) { if (pill) { pill.remove(); pill = null; } pillTimer = stopTick(pillTimer); return; }
    if (!pill || !pill.isConnected) {
      pill = SGYR.dom.owned(h('div', { class: 'sgyr-devpill', role: 'status' },
        icon('clock', { size: 14 }),
        h('span', { class: 'sgyr-devpill__text' }),
        h('button', { type: 'button', class: 'sgyr-devpill__btn', on: { click: () => C.set(null) } }, 'Real time')));
      document.body.append(pill);
    }
    pill.querySelector('.sgyr-devpill__text').textContent = 'Pretending it’s ' + fmtShort(C.now());
    if (!pillTimer) pillTimer = SGYR.ticker.every(30 * 1000, paintPill);
  }

  (SGYR.pages ||= []).push({
    id: 'dev-clock',
    match: () => true,
    start() {
      paintPill();
      SGYR.clock.onChange(paintPill);
    },
    stop() {
      pillTimer = stopTick(pillTimer);
      if (pill) { pill.remove(); pill = null; }
    }
  });

  SGYR.devTools = Object.freeze({ render, stop: stopTimer });
})();
