/*
 * Redesign for Schoology — Day badge and "School schedule" dialog.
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
  let modal = null;
  let body = null;
  let status = null;
  let returnFocus = null;
  let resizeObserver = null;

  /* Badge ------------------------------------------------------------- */

  function badgeText() {
    const S = SGYR.schedule;
    const now = SGYR.clock.now();
    const day = S.dayOf(now);
    if (!day) return 'No school';
    const kind = S.kindOf(now);
    let text = (S.dayLabel(day) || 'Today') + (kind === 'delay' ? ' · Delay' : kind === 'half' ? ' · Half day' : '');
    // What's happening now: the class and time left, or the next class.
    try {
      const st = S.status(now);
      const name = (slot) => (slot.course ? SGYR.courseNames.short(slot.course.title || slot.course.name || '', slot.course.id) : '') || slot.label;
      if (st.state === 'class' && st.now) {
        const left = S.minutesUntil(st.now.end, now);
        text += ' · ' + name(st.now) + ' · ' + (left <= 1 ? 'ending' : left + ' min left');
      } else if ((st.state === 'before' || st.state === 'passing') && st.next) {
        text += ' · Next: ' + name(st.next) + ' ' + S.timeLabel(st.next.start);
      }
    } catch (err) { /* no bell schedule */ }
    return text;
  }

  let badgeRaf = 0;
  let lastLeft = '';
  let lastTop = '';

  function placeBadge() {
    if (!badgeWrap) return;
    const nav = document.querySelector('#header nav[aria-label="Header Navigation"] > ul');
    if (!nav) return;
    const rect = nav.getBoundingClientRect();
    const header = document.getElementById('header');
    const top = header ? header.getBoundingClientRect().top + window.scrollY : 0;
    const nextLeft = Math.round(rect.right + 12) + 'px';
    const nextTop = Math.round(top + (header ? header.offsetHeight : 64) / 2) + 'px';
    if (nextLeft !== lastLeft) { badgeWrap.style.left = nextLeft; lastLeft = nextLeft; }
    if (nextTop !== lastTop) { badgeWrap.style.top = nextTop; lastTop = nextTop; }
  }

  function schedulePlace() {
    if (badgeRaf) return;
    badgeRaf = requestAnimationFrame(() => {
      badgeRaf = 0;
      placeBadge();
    });
  }

  function renderBadge() {
    if (!badge) return;
    const text = badgeText();
    badge.replaceChildren(icon('calendar', { size: 15 }), h('span', null, text));
    badge.setAttribute('aria-label', 'Today: ' + text + '. Show the next few days');
    badge.dataset.off = String(text === 'No school');
  }

  function startBadge() {
    badge = h('button', {
      type: 'button',
      class: 'sgyr-day-badge',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      title: 'The next few days',
      // The few-days calendar (content/day-calendar.js); it links to School schedule.
      on: { click: () => (SGYR.dayCalendar ? SGYR.dayCalendar.open(badge) : open()) }
    });
    badgeWrap = owned(h('div', { id: 'sgyr-day', class: 'sgyr-day' }, badge));
    const header = document.getElementById('header');
    if (!header) return;
    header.before(badgeWrap);
    renderBadge();
    // Placed in the next frame, before it paints: measuring now would force
    // a layout of the whole page in the middle of start-up.
    schedulePlace();
    resizeObserver = new ResizeObserver(schedulePlace);
    resizeObserver.observe(header);
    const navList = document.querySelector('#header nav[aria-label="Header Navigation"] > ul');
    if (navList) resizeObserver.observe(navList);
    window.addEventListener('resize', schedulePlace, { signal: SGYR.session.signal });
    // The date can change while a tab stays open.
    const stopTimer = SGYR.ticker.every(60 * 1000, renderBadge);
    SGYR.clock.onChange(renderBadge);
    SGYR.session.onCleanup(() => {
      stopTimer();
      cancelAnimationFrame(badgeRaf);
      badgeRaf = 0;
      lastLeft = '';
      lastTop = '';
    });
  }

  /* Dialog ------------------------------------------------------------ */

  function announce(message) {
    if (status) status.textContent = message;
  }

  function shortDate(d) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(d);
  }

  function longDate(d) {
    return new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(d);
  }

  function todaySection() {
    const S = SGYR.schedule;
    const now = SGYR.clock.now();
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

    const rotation = h('select', { id: 'sgyr-sched-cycle', class: 'sgyr-sched__select' },
      h('option', { value: '1' }, 'None'),
      h('option', { value: '2' }, '2 days (A/B)'),
      Array.from({ length: 8 }, (_, i) => h('option', { value: String(i + 3) }, (i + 3) + ' days')));
    rotation.value = String(cfg.cycle);
    rotation.addEventListener('change', async () => {
      await S.setCycle(Number(rotation.value));
      announce(rotation.value === '1' ? 'No day rotation: the same classes every day.' : 'A ' + rotation.value + '-day rotation.');
    }, { signal: SGYR.session.signal });

    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-today' },
      h('h3', { id: 'sgyr-sched-today', class: 'sgyr-sched__heading' }, longDate(now)),
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-cycle' }, 'Day rotation'),
        rotation),
      S.rotates() ? h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-day' }, 'Today is'),
        select) : null,
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-kind' }, 'Bell schedule'),
        kind),
      h('label', { class: 'sgyr-sched__switch', for: 'sgyr-sched-off' },
        h('span', null, !weekday ? 'Weekend — no school' : !day && S.offReason(now) && S.offReason(now) !== 'Marked by you' ? 'No school today · ' + S.offReason(now) : 'No school today'), off),
      next ? h('p', { class: 'sgyr-sched__hint' }, 'Next school day: ' + longDate(next.date) + (S.rotates() ? ' · Day ' + next.day : '')) : null);
  }

  function daysOffSection() {
    const S = SGYR.schedule;
    const cfg = S.config();
    const today = S.ymd(SGYR.clock.now());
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
    // From the built-in school calendar: the next few breaks and half days.
    const calendar = S.calendarName();
    const coming = calendar ? S.upcomingBuiltIn(4) : [];
    const range = (u) => (u.to > u.from ? shortDate(u.from) + ' – ' + shortDate(u.to) : longDate(u.from));
    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-off-title' },
      h('h3', { id: 'sgyr-sched-off-title', class: 'sgyr-sched__heading' }, 'Days off'),
      h('p', { class: 'sgyr-sched__hint' }, calendar
        ? 'Built in from the ' + calendar + ' district calendar. The day count pauses on weekends, those days and any you add here. For a make-up day, open this on that day and turn off “No school today”.'
        : 'The day count pauses on weekends and these dates.'),
      coming.length
        ? h('ul', { class: 'sgyr-sched__offlist sgyr-sched__builtin', 'aria-label': 'Coming up on the school calendar' }, coming.map((u) => h('li', null,
          h('span', null, range(u)),
          h('span', { class: 'sgyr-sched__tag' + (u.kind === 'half' ? ' is-half' : '') }, u.label))))
        : null,
      calendar ? yearList(range) : null,
      upcoming.length ? h('p', { class: 'sgyr-sched__sub' }, 'Added by you') : null,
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

  /** The whole school year's days off and half days, past ones faded. */
  function yearList(range) {
    const S = SGYR.schedule;
    const all = S.allBuiltIn();
    if (!all.length) return null;
    const today = S.fromYmd(S.ymd(SGYR.clock.now()));
    const count = (kind) => all.filter((u) => u.kind === kind).reduce((n, u) => {
      let days = 0;
      for (let d = new Date(u.from); d <= u.to; d.setDate(d.getDate() + 1)) if (d.getDay() !== 0 && d.getDay() !== 6) days += 1;
      return n + days;
    }, 0);
    return h('details', { class: 'sgyr-sched__year' },
      h('summary', null, 'Whole school year · ' + count('off') + ' days off, ' + count('half') + ' half days'),
      h('ul', { class: 'sgyr-sched__offlist sgyr-sched__builtin' }, all.map((u) => h('li', { class: u.to < today ? 'is-past' : '' },
        h('span', null, range(u)),
        h('span', { class: 'sgyr-sched__tag' + (u.kind === 'half' ? ' is-half' : '') }, u.label)))));
  }

  function bellsSection() {
    const S = SGYR.schedule;
    const cfg = S.config();
    const byId = new Map(cfg.bells.map((b) => [b.id, b]));
    const inputs = [];
    const problem = h('p', { class: 'sgyr-sched__error', hidden: true });
    const save = async () => {
      const bells = [];
      const bad = [];
      for (const { id, start, end } of inputs) {
        // A period is either fully cleared (it doesn't meet) or has an end
        // after its start; anything in between waits instead of being dropped.
        const empty = !start.value && !end.value;
        const ok = empty || (start.value && end.value && end.value > start.value);
        for (const el of [start, end]) {
          if (ok) el.removeAttribute('aria-invalid');
          else el.setAttribute('aria-invalid', 'true');
        }
        if (!ok) bad.push(S.PERIOD_LABEL(id));
        else if (!empty) bells.push({ id, start: start.value, end: end.value });
      }
      if (bad.length) {
        problem.textContent = bad.join(', ') + (bad.length === 1 ? ' needs' : ' need') + ' an end time after the start time. Not saved yet.';
        problem.hidden = false;
        announce(problem.textContent);
        return;
      }
      problem.hidden = true;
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
      h('p', { class: 'sgyr-sched__hint' }, bellsHint()),
      h('table', { class: 'sgyr-sched__bells' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sgyr-visually-hidden' }, 'Period')), h('th', { scope: 'col' }, 'Starts'), h('th', { scope: 'col' }, 'Ends'))),
        h('tbody', null, rows)),
      problem,
      h('div', { class: 'sgyr-sched__row' }, reset));
  }

  function bellsHint() {
    const store = SGYR.settingsStore;
    const cfg = (SGYR.state.settings && SGYR.state.settings.schoolSchedule) || {};
    const school = store.SCHOOLS[cfg.school || 'rustin'];
    if (!school) return 'Your school’s regular times: enter when each period starts and ends. Delay and half days keep these times.';
    const p = school.presets || {};
    const auto = !p.delay && !p.half
      ? ' Delay and half days keep these times.'
      : school.calendars && school.calendars.length
        ? ' Half days on the school calendar switch to Half-Day times by themselves; for a 2-Hour Delay, pick it under Bell schedule that day.'
        : ' 2-Hour Delay and Half-Day times are built in: pick them under Bell schedule on those days.';
    return school.name + ' times, editable.' + (school.id === 'rustin' ? ' Lunch & Learn is the Golden Knight Block.' : '') + auto;
  }

  /* Calendar export ---------------------------------------------------- */

  const icsEscape = (t) => String(t).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const icsStamp = (d, hhmm) => SGYR.schedule.ymd(d).replace(/-/g, '') + 'T' + hhmm.replace(':', '') + '00';

  /** A school year ends mid-June: the June 20 after `from`. */
  function endOfYear(from) {
    const y = from.getMonth() >= 6 ? from.getFullYear() + 1 : from.getFullYear();
    return new Date(y, 5, 20, 12);
  }

  /** .ics text for every class meeting from today until `until`. */
  function buildIcs(until) {
    const S = SGYR.schedule;
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Redesign for Schoology//Class schedule//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Class schedule'];
    let count = 0;
    for (let d = S.fromYmd(S.ymd(new Date())); d <= until && count < 4000; d.setDate(d.getDate() + 1)) {
      const day = S.dayOf(d);
      if (!day) continue;
      const classes = S.classesOn(day);
      const kind = S.kindOf(d);
      for (const bell of S.bellsFor(d)) {
        const course = classes.get(bell.id);
        if (!course) continue;
        const name = SGYR.courseNames.simplify(course.title).name;
        lines.push('BEGIN:VEVENT',
          'UID:sgyr-' + S.ymd(d) + '-' + bell.id + '@schoology-redesign',
          'DTSTAMP:' + stamp,
          'DTSTART:' + icsStamp(d, bell.start),
          'DTEND:' + icsStamp(d, bell.end),
          'SUMMARY:' + icsEscape(name),
          'DESCRIPTION:' + icsEscape([S.PERIOD_LABEL(bell.id), S.dayLabel(day)].filter(Boolean).join(' · ') + (kind !== 'regular' ? ' · ' + S.KIND_LABEL[kind] : '') + '\n' + location.origin + '/course/' + course.id + '/materials'),
          'URL:' + location.origin + '/course/' + course.id + '/materials',
          'END:VEVENT');
        count += 1;
      }
    }
    lines.push('END:VCALENDAR');
    // Lines over 75 octets are folded (RFC 5545).
    const folded = lines.map((line) => {
      const parts = [];
      let rest = line;
      while (rest.length > 60) { parts.push(rest.slice(0, 60)); rest = " " + rest.slice(60); }
      parts.push(rest);
      return parts.join('\r\n');
    });
    return { text: folded.join('\r\n') + '\r\n', count };
  }

  function exportIcs(range) {
    const now = new Date();
    const until = range === 'year' ? endOfYear(now) : new Date(now.getTime() + (range === 'month' ? 31 : 7) * 864e5);
    const { text, count } = buildIcs(until);
    if (!count) {
      announce('No classes found to export. Check your courses and bell times.');
      return 0;
    }
    const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
    const a = h('a', { href: url, download: 'class-schedule.ics', hidden: true });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    announce('Exported ' + count + ' classes to class-schedule.ics.');
    return count;
  }

  function exportSection() {
    const range = h('select', { id: 'sgyr-sched-range', class: 'sgyr-sched__select' },
      h('option', { value: 'week' }, 'Next week'),
      h('option', { value: 'month' }, 'Next month'),
      h('option', { value: 'year', selected: true }, 'Rest of the school year'));
    const result = h('p', { class: 'sgyr-sched__hint', 'aria-live': 'polite' });
    const go = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--primary',
      on: { click: () => {
        const n = exportIcs(range.value);
        result.textContent = n ? 'Downloaded class-schedule.ics with ' + n + ' classes. Open it to add them to Apple Calendar, or import it in Google Calendar (Settings → Import).' : 'Nothing to export yet.';
      } }
    }, icon('calendar', { size: 16 }), 'Export .ics');
    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-export' },
      h('h3', { id: 'sgyr-sched-export', class: 'sgyr-sched__heading' }, 'Add to your calendar'),
      h('p', { class: 'sgyr-sched__hint' }, 'One event per class, following the Day rotation and your bell times, skipping days off and using half-day times from the school calendar. Delay days count only if they’re marked here, so export again after changes.'),
      h('div', { class: 'sgyr-sched__row' },
        h('label', { for: 'sgyr-sched-range', class: 'sgyr-visually-hidden' }, 'How far ahead'),
        range, go),
      result);
  }

  /** Share bells, rotation and days off with a friend as a file. */
  function shareSection() {
    const F = SGYR.features;
    if (!F) return null;
    const result = h('p', { class: 'sgyr-sched__hint', 'aria-live': 'polite' });
    return h('section', { class: 'sgyr-sched__section', 'aria-labelledby': 'sgyr-sched-share' },
      h('h3', { id: 'sgyr-sched-share', class: 'sgyr-sched__heading' }, 'Share this schedule'),
      h('p', { class: 'sgyr-sched__hint' }, 'Save your bell times, Day rotation and days off as a file a friend can load, so a school without a built-in calendar is set up in one step. No classes or grades are included.'),
      h('div', { class: 'sgyr-sched__row' },
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { F.exportSchedule(); result.textContent = 'Downloaded school-schedule.json.'; } } }, icon('download', { size: 16 }), 'Save file'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => F.importSchedule().then((ok) => { result.textContent = ok ? 'Schedule loaded.' : 'That file isn’t a shared school schedule.'; if (ok) render(); }) } }, icon('restore', { size: 16 }), 'Load file…')),
      result,
      SGYR.schoolSubmit ? h('div', { class: 'sgyr-sched__submit' },
        h('p', { class: 'sgyr-sched__hint' }, 'Or add your school for everyone: it shows under Community schools when classmates set up.'),
        h('button', { type: 'button', class: 'sgyr-button', on: { click: () => SGYR.schoolSubmit.open() } }, icon('users', { size: 16 }), 'Submit my school')) : null);
  }

  function render() {
    if (!body) return;
    const focused = document.activeElement && body.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused ? (focused.id || focused.getAttribute('aria-label')) : '';
    body.replaceChildren(...[todaySection(), daysOffSection(), bellsSection(), exportSection(), shareSection()].filter(Boolean));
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
    document.body.appendChild(dialog);
    modal = SGYR.dom.lightModal(dialog, close);
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    if (SGYR.quickSettings) SGYR.quickSettings.close();
    render();
    modal.show();
    const first = dialog.querySelector('select:not([disabled]), input');
    if (first) first.focus();
  }

  function close() {
    if (!dialog || !dialog.open) return;
    modal.hide();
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
    if (dialog && dialog.open) modal.hide();
    modal = null;
    if (resizeObserver) resizeObserver.disconnect();
    resizeObserver = null;
    dialog = null;
    body = null;
    status = null;
    badge = null;
    badgeWrap = null;
    returnFocus = null;
  }

  SGYR.scheduleUI = Object.freeze({ start, stop, open, close, refresh, exportIcs });
})();
