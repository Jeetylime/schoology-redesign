/*
 * Schoology Redesign — Today: a widget dashboard (docs/TODAY-PLAN.md).
 *
 * A full-screen overlay (#sgyr-today, outside Schoology's markup) of
 * Apple-style widgets in four sizes — s 1×1, m 2×1, l 2×2, xl 4×1 — that
 * you can add, remove, resize and reorder (Edit). Layout: kv 'sgyrToday'
 * [{ id, type, size, opts }], included in backups.
 *
 * Opens from the top-bar Today button, the account menu, Alt+Shift+T and
 * search. settings.todayMode 'home' shows it over Home (with "Classic Home"
 * to dismiss); todayOnOpen shows it once per browser session.
 *
 * Every widget reads data the extension already has (schedule, To-Do,
 * Grade Report, feeds, library); nothing is written to Schoology. Grades
 * stay blurred until Show (per session).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.today) return;

  const { h, owned, icon } = SGYR.dom;
  const KEY = 'sgyrToday';
  const SIZE_NAME = { s: 'Small', m: 'Medium', l: 'Large', xl: 'Extra large' };
  const DEFAULT_LAYOUT = [
    { type: 'now', size: 'l' }, { type: 'tonight', size: 'm' }, { type: 'school', size: 's' }, { type: 'messages', size: 's' },
    { type: 'week', size: 'xl' }, { type: 'grades', size: 'm' }, { type: 'calendar', size: 'm' }
  ];

  let root = null;
  let grid = null;
  let layout = [];
  let editing = false;
  let revealed = false;
  let returnFocus = null;
  let tick = 0;
  let homeMode = false;
  let data = {};
  let button = null;
  let unsubscribe = null;

  /* Helpers ------------------------------------------------------------------ */

  const S = () => SGYR.schedule;
  const fmt = (opts, d) => new Intl.DateTimeFormat(undefined, opts).format(d);
  const timeOf = (d) => fmt({ hour: 'numeric', minute: '2-digit' }, d);
  const dayShort = (d) => fmt({ weekday: 'short' }, d);
  const uid = () => 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const isTest = (t) => /\b(test|quiz|exam|assessment|midterm|final)\b/i.test(t || '');
  const courseName = (c) => (c ? SGYR.courseNames.simplify(c.title).name : '');

  function untilText(ms) {
    const m = Math.max(0, Math.round(ms / 60000));
    if (m < 60) return m + ' min';
    const hrs = Math.floor(m / 60);
    if (hrs < 24) return hrs + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : '');
    const days = Math.round(hrs / 24);
    return days + (days === 1 ? ' day' : ' days');
  }

  function ago(at) {
    const m = Math.round((Date.now() - at) / 60000);
    if (m < 60) return m <= 1 ? 'just now' : m + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    return Math.round(m / 1440) + ' d ago';
  }

  /** A progress ring (0–1) with a label in the middle. */
  function ring(pct, label, size) {
    const r = 42;
    const c = 2 * Math.PI * r;
    const svg = '<svg viewBox="0 0 100 100" aria-hidden="true"><circle class="sgyr-tw__ring-track" cx="50" cy="50" r="' + r + '"/><circle class="sgyr-tw__ring-fill" cx="50" cy="50" r="' + r + '" stroke-dasharray="' + c + '" stroke-dashoffset="' + (c * (1 - Math.max(0, Math.min(1, pct)))) + '"/></svg>';
    const el = h('div', { class: 'sgyr-tw__ring' + (size ? ' is-' + size : '') });
    el.innerHTML = svg;
    el.append(h('span', { class: 'sgyr-tw__ring-label' }, label));
    return el;
  }

  const big = (value, unit) => h('div', { class: 'sgyr-tw__big' }, String(value), unit ? h('span', { class: 'sgyr-tw__unit' }, unit) : null);
  const muted = (text) => h('p', { class: 'sgyr-tw__muted' }, text);
  const empty = (text) => h('p', { class: 'sgyr-tw__empty' }, text);
  const secret = (text) => h('span', { class: 'sgyr-tw__secret' }, text);

  function rowLink(href, lead, main, sub, side) {
    const tag = href ? 'a' : 'div';
    return h('li', null, h(tag, Object.assign({ class: 'sgyr-tw__row' }, href ? { href } : {}),
      lead || null,
      h('span', { class: 'sgyr-tw__row-text' }, h('span', { class: 'sgyr-tw__row-main' }, main), sub ? h('span', { class: 'sgyr-tw__row-sub' }, sub) : null),
      side ? h('span', { class: 'sgyr-tw__row-side' }, side) : null));
  }

  const chip = (subject) => h('span', { class: 'sgyr-tw__chip sgyr-subject-chip', 'data-sgyr-subject': subject || 'event', 'aria-hidden': 'true' });

  /* Data (shared by widgets, once per open) ---------------------------------- */

  function get(name, load) {
    if (!data[name]) data[name] = Promise.resolve().then(load);
    return data[name];
  }

  const D = {
    due: () => get('due', async () => {
      const live = SGYR.homePage && SGYR.homePage.dueSoon ? SGYR.homePage.dueSoon(Infinity) : [];
      const list = live.length ? live : (SGYR.homePage ? await SGYR.homePage.cachedDue() : []);
      return list.map((t) => Object.assign({}, t, { due: t.due ? new Date(t.due) : null }));
    }),
    grades: () => get('grades', () => SGYR.accountViews.gradeDetails()),
    events: () => get('events', async () => {
      const res = await fetch('/home/upcoming_ajax', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const json = await res.json();
      const doc = new DOMParser().parseFromString((json && json.html) || '', 'text/html');
      const out = [];
      let date = '';
      for (const el of doc.querySelectorAll('.date-header, .upcoming-event')) {
        if (el.classList.contains('date-header')) { date = el.textContent.trim().replace(/^[A-Za-z]+,\s*/, ''); continue; }
        const a = el.querySelector('.event-title a');
        out.push({ title: (el.querySelector('.event-title') || el).textContent.replace(/\s+/g, ' ').trim(), date, url: a ? a.getAttribute('href') : '/calendar' });
      }
      return out.slice(0, 10);
    }),
    notes: () => get('notes', () => SGYR.accountViews.notifications()),
    msgs: () => get('msgs', () => SGYR.accountViews.messages()),
    library: () => get('library', () => (SGYR.library ? SGYR.library.items() : { recent: [] }))
  };

  /* Widgets ------------------------------------------------------------------ */

  /** The class running now, or what's next today; tomorrow after school. */
  function nowWidget(size) {
    const st = S().status(new Date());
    const out = [];
    const slotLine = (slot) => [slot.label, timeOf(new Date('2000-01-01T' + slot.start)) + '–' + timeOf(new Date('2000-01-01T' + slot.end))].join(' · ');
    if (st.state === 'class') {
      const left = S().minutesUntil(st.now.end);
      out.push(h('div', { class: 'sgyr-tw__now' },
        ring(S().progress(st.now), left + 'm', size === 's' ? 'sm' : ''),
        h('div', { class: 'sgyr-tw__now-text' },
          h('p', { class: 'sgyr-tw__kicker' }, 'Now'),
          h('p', { class: 'sgyr-tw__title' }, courseName(st.now.course) || st.now.label),
          size !== 's' ? muted(slotLine(st.now)) : null)));
      if (st.next && size !== 's') out.push(h('p', { class: 'sgyr-tw__next' }, 'Next · ', h('strong', null, courseName(st.next.course) || st.next.label), ' at ' + timeOf(new Date('2000-01-01T' + st.next.start))));
    } else if (st.state === 'before' || st.state === 'passing') {
      out.push(h('p', { class: 'sgyr-tw__kicker' }, st.state === 'before' ? 'First class' : 'Next'),
        h('p', { class: 'sgyr-tw__title' }, courseName(st.next.course) || st.next.label),
        muted(slotLine(st.next) + ' · in ' + untilText(S().minutesUntil(st.next.start) * 60000)));
    } else if (st.state === 'after' || st.state === 'off') {
      const next = st.nextDay;
      const first = next ? (() => { const bells = S().bellsFor(next.date); const classes = S().classesOn(next.day); const b = bells.find((x) => classes.get(x.id)); return b ? courseName(classes.get(b.id)) : ''; })() : '';
      out.push(h('p', { class: 'sgyr-tw__kicker' }, st.state === 'after' ? 'School’s out' : 'No school today'),
        h('p', { class: 'sgyr-tw__title' }, next ? fmt({ weekday: 'long' }, next.date) + ' · Day ' + next.day : 'Enjoy the break'),
        // Large lists the whole day below, so the first class isn't repeated.
        first && size === 'm' ? muted('First class: ' + first) : null);
    } else {
      out.push(empty('Set your bell times in School schedule.'));
    }
    if (size === 'l' && (st.state === 'after' || st.state === 'off') && st.nextDay) {
      const next = st.nextDay;
      const classes = S().classesOn(next.day);
      const rows = S().bellsFor(next.date).filter((b) => classes.get(b.id));
      if (rows.length) {
        out.push(h('p', { class: 'sgyr-tw__group sgyr-tw__group--rule' }, fmt({ weekday: 'long' }, next.date) + '’s classes'),
          h('ol', { class: 'sgyr-tw__timeline is-plain' }, rows.map((b) => h('li', null,
            chip(SGYR.courseNames.subjectForId(classes.get(b.id).id, classes.get(b.id).title)),
            h('span', null, courseName(classes.get(b.id))),
            h('span', { class: 'sgyr-tw__row-side' }, timeOf(new Date('2000-01-01T' + b.start)))))));
      }
    } else if (size === 'l' && st.slots) {
      out.push(h('ol', { class: 'sgyr-tw__timeline' }, st.slots.filter((s) => s.course).map((s) => h('li', { class: 'is-' + s.state },
        chip(SGYR.courseNames.subjectForId(s.course.id, s.course.title)),
        h('span', null, courseName(s.course)),
        h('span', { class: 'sgyr-tw__row-side' }, timeOf(new Date('2000-01-01T' + s.start)))))));
    }
    return out;
  }

  function dueRows(items, n) {
    return h('ul', { class: 'sgyr-tw__list' }, items.slice(0, n).map((t) => rowLink(t.url, chip(isTest(t.title) ? 'event' : null),
      t.title, t.course, t.due ? timeOf(t.due) : '')));
  }

  function tonightWidget(size, items) {
    const now = new Date();
    const today = items.filter((t) => t.bucket === 'today' && (!t.due || t.due > now));
    const tomorrow = items.filter((t) => t.bucket === 'tomorrow');
    if (size === 's') return [big(today.length), muted(today.length === 1 ? 'due tonight' : 'due tonight'), tomorrow.length ? h('p', { class: 'sgyr-tw__foot' }, tomorrow.length + ' tomorrow') : null];
    if (!today.length && !tomorrow.length) return [h('div', { class: 'sgyr-tw__clear' }, icon('checkCircle', { size: 28 }), h('p', null, 'Nothing due tonight or tomorrow'))];
    const out = [];
    if (today.length) out.push(h('p', { class: 'sgyr-tw__group' }, 'Tonight'), dueRows(today, size === 'l' ? 5 : 3));
    else out.push(muted('Nothing tonight.'));
    if (tomorrow.length && (size === 'l' || today.length < 2)) out.push(h('p', { class: 'sgyr-tw__group' }, 'Tomorrow'), dueRows(tomorrow, size === 'l' ? 4 : 2));
    return out;
  }

  function upNextWidget(size, items) {
    const now = new Date();
    const next = items.filter((t) => t.due && t.due > now).sort((a, b) => a.due - b.due)[0];
    if (!next) return [h('div', { class: 'sgyr-tw__clear' }, icon('checkCircle', { size: 28 }), h('p', null, 'Nothing coming up'))];
    return [h('a', { class: 'sgyr-tw__feature', href: next.url },
      h('p', { class: 'sgyr-tw__kicker' }, isTest(next.title) ? 'Test · in ' + untilText(next.due - now) : 'Due in ' + untilText(next.due - now)),
      h('p', { class: 'sgyr-tw__title' }, next.title),
      muted([next.course, fmt({ weekday: 'short', hour: 'numeric', minute: '2-digit' }, next.due)].filter(Boolean).join(' · ')))];
  }

  /** The next five school days: Day, what's due, tests, days off. */
  function weekWidget(size, items) {
    const days = [];
    let d = S().fromYmd(S().ymd(new Date()));
    for (let i = 0; i < 14 && days.length < 5; i += 1, d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 12)) {
      if (d.getDay() === 0 || d.getDay() === 6) continue;
      const info = S().describeDate(d) || { kind: 'school', day: S().dayOf(d), type: 'regular' };
      const key = S().ymd(d);
      const due = items.filter((t) => t.due && S().ymd(t.due) === key);
      days.push({ d, info, due });
    }
    return [h('div', { class: 'sgyr-tw__week is-' + size }, days.map(({ d, info, due }) => h('div', { class: 'sgyr-tw__day' + (S().ymd(d) === S().ymd(new Date()) ? ' is-today' : '') + (info.kind === 'off' ? ' is-off' : '') },
      h('p', { class: 'sgyr-tw__day-name' }, S().ymd(d) === S().ymd(new Date()) ? 'Today' : dayShort(d), h('span', null, String(d.getDate()))),
      h('p', { class: 'sgyr-tw__day-tag' + (info.type === 'half' ? ' is-half' : '') }, info.kind === 'off' ? (info.reason || 'No school') : 'Day ' + info.day + (info.type === 'half' ? ' · Half' : info.type === 'delay' ? ' · Delay' : '')),
      due.length
        ? h('ul', { class: 'sgyr-tw__day-list' }, due.slice(0, size === 'xl' ? 3 : 2).map((t) => h('li', { class: isTest(t.title) ? 'is-test' : '' }, h('a', { href: t.url, title: t.title }, t.title))))
        : h('p', { class: 'sgyr-tw__day-none' }, info.kind === 'off' ? '' : 'Nothing due'),
      due.length > (size === 'xl' ? 3 : 2) ? h('p', { class: 'sgyr-tw__day-more' }, '+' + (due.length - (size === 'xl' ? 3 : 2)) + ' more') : null)))];
  }

  function gradesWidget(size, g) {
    const rows = g.rows.filter((r) => r.value !== null);
    if (!g.rows.length) return [empty('No grades yet.')];
    if (size === 's') {
      const avg = rows.length ? rows.reduce((n, r) => n + r.value, 0) / rows.length : null;
      return [h('div', { class: 'sgyr-tw__big' }, secret(avg === null ? '—' : avg.toFixed(1)), h('span', { class: 'sgyr-tw__unit' }, '%')), muted('average of ' + rows.length + ' courses')];
    }
    // Courses with a grade first (Study Hall and the like have none).
    const ordered = rows.concat(g.rows.filter((r) => r.value === null));
    const list = size === 'l' ? ordered : rows.slice(0, 4);
    return [h('ul', { class: 'sgyr-tw__list is-tight' }, list.map((r) => rowLink(r.id ? '/course/' + r.id + '/student_grades' : '/grades/grades', chip(r.subject), r.name, null,
      h('span', { class: 'sgyr-tw__grade' }, r.delta ? h('span', { class: 'sgyr-tw__trend ' + (r.delta > 0 ? 'is-up' : 'is-down'), 'aria-label': r.delta > 0 ? 'up' : 'down' }, r.delta > 0 ? '▲' : '▼') : null, secret(r.grade)))))];
  }

  function recentGradesWidget(size, g) {
    if (!g.recent.length) return [empty('New grades will appear here as they’re posted.')];
    return [h('ul', { class: 'sgyr-tw__list' }, g.recent.slice(0, size === 'l' ? 6 : 3).map((r) => rowLink(r.url || (r.courseId ? '/course/' + r.courseId + '/student_grades' : '/grades/grades'), chip(r.subject),
      r.title, r.course + ' · ' + ago(r.at), secret(r.max ? r.score + '/' + r.max : String(r.score)))))];
  }

  function missingWidget(size, g) {
    if (size === 's') return [h('div', { class: 'sgyr-tw__big' + (g.missing.length ? ' is-alert' : '') }, String(g.missing.length)), muted(g.missing.length === 1 ? 'missing assignment' : 'missing assignments')];
    if (!g.missing.length) return [h('div', { class: 'sgyr-tw__clear' }, icon('checkCircle', { size: 28 }), h('p', null, 'No missing work'))];
    return [h('ul', { class: 'sgyr-tw__list' }, g.missing.slice(0, 3).map((m) => rowLink(m.url, chip(m.subject), m.title, m.course, m.due ? 'Due ' + m.due.split(' ')[0] : '')))];
  }

  function calendarWidget(size, events) {
    if (!events.length) return [empty('No upcoming events.')];
    return [h('ul', { class: 'sgyr-tw__list' }, events.slice(0, size === 'l' ? 6 : 3).map((e) => rowLink(e.url, h('span', { class: 'sgyr-tw__date' }, (e.date.match(/[A-Za-z]+\s+\d+/) || [e.date])[0]), e.title)))];
  }

  function notesWidget(size, list) {
    if (!list.length) return [empty('You’re all caught up.')];
    return [h('ul', { class: 'sgyr-tw__list' }, list.slice(0, size === 'l' ? 6 : 3).map((n) => {
      const text = [];
      n.parts.forEach((part, i) => { if (part) text.push(part); if (i < n.args.length && i < n.parts.length - 1) text.push(h('strong', null, n.args[i])); });
      return rowLink(n.url, n.unread ? h('span', { class: 'sgyr-tw__dot', 'aria-label': 'unread' }) : null, text, n.when);
    }))];
  }

  function messagesWidget(size, list) {
    const unread = list.filter((m) => m.unread).length;
    if (size === 's') return [big(unread), muted(unread === 1 ? 'unread message' : 'unread messages'), list[0] ? h('p', { class: 'sgyr-tw__foot' }, 'Latest: ' + list[0].name) : null];
    if (!list.length) return [empty('No messages yet.')];
    return [h('ul', { class: 'sgyr-tw__list' }, list.slice(0, 3).map((m) => rowLink(m.url,
      m.avatar ? h('img', { class: 'sgyr-tw__avatar', src: m.avatar, alt: '' }) : null,
      m.name, m.title, m.unread ? h('span', { class: 'sgyr-tw__dot', 'aria-label': 'unread' }) : '')))];
  }

  function coursesWidget(size) {
    const st = S().status(new Date());
    let slots = (st.slots || []).filter((s) => s.course);
    let lead = null;
    // No school (or school's out): the next school day's classes.
    if ((st.state === 'off' || st.state === 'after') && st.nextDay) {
      const next = st.nextDay;
      const classes = S().classesOn(next.day);
      slots = S().bellsFor(next.date).filter((b) => classes.get(b.id)).map((b) => ({ id: b.id, start: b.start, state: 'future', course: classes.get(b.id) }));
      lead = h('p', { class: 'sgyr-tw__kicker' }, fmt({ weekday: 'long' }, next.date) + ' · Day ' + next.day);
    }
    if (!slots.length) return [empty('Your classes will show here.')];
    return [lead, h('div', { class: 'sgyr-tw__tiles is-' + size }, slots.slice(0, size === 'l' ? 9 : 4).map((s) => h('a', { class: 'sgyr-tw__tile is-' + s.state, href: '/course/' + s.course.id + '/materials' },
      chip(SGYR.courseNames.subjectForId(s.course.id, s.course.title)),
      h('span', { class: 'sgyr-tw__tile-name' }, courseName(s.course)),
      h('span', { class: 'sgyr-tw__tile-sub' }, s.state === 'now' ? 'Now' : timeOf(new Date('2000-01-01T' + s.start))))))];
  }

  function schoolWidget(size) {
    const next = S().upcomingBuiltIn(size === 's' ? 1 : 3);
    if (!next.length) return [empty('No days off coming up.')];
    const days = Math.round((next[0].from - S().fromYmd(S().ymd(new Date()))) / 864e5);
    if (size === 's') return [h('p', { class: 'sgyr-tw__kicker' }, next[0].label), big(days, days === 1 ? 'day' : 'days'), muted(fmt({ weekday: 'short', month: 'short', day: 'numeric' }, next[0].from))];
    return [h('ul', { class: 'sgyr-tw__list is-tight' }, next.map((u) => rowLink(null, h('span', { class: 'sgyr-tw__date' }, fmt({ month: 'short', day: 'numeric' }, u.from)), u.label,
      u.to > u.from ? 'through ' + fmt({ weekday: 'short', month: 'short', day: 'numeric' }, u.to) : fmt({ weekday: 'long' }, u.from),
      Math.round((u.from - new Date()) / 864e5) <= 0 ? 'today' : 'in ' + Math.max(1, Math.round((u.from - new Date()) / 864e5)) + 'd')))];
  }

  function countdownWidget(size, _d, w) {
    const o = w.opts || {};
    if (editing) {
      const label = h('input', { type: 'text', class: 'sgyr-tw__input', value: o.label || '', placeholder: 'Label (e.g. AP exam)', 'aria-label': 'Countdown label', maxlength: '30' });
      const date = h('input', { type: 'date', class: 'sgyr-tw__input', value: o.date || '', 'aria-label': 'Countdown date' });
      const save = () => { w.opts = { label: label.value.trim(), date: date.value }; saveLayout(); };
      label.addEventListener('change', save);
      date.addEventListener('change', save);
      return [label, date];
    }
    if (!o.date) return [empty('Edit to pick a date to count down to.')];
    const days = Math.round((S().fromYmd(o.date) - S().fromYmd(S().ymd(new Date()))) / 864e5);
    return [h('p', { class: 'sgyr-tw__kicker' }, o.label || 'Countdown'), big(Math.abs(days), Math.abs(days) === 1 ? 'day' : 'days'), muted(days < 0 ? 'ago' : days === 0 ? 'today!' : fmt({ month: 'short', day: 'numeric' }, S().fromYmd(o.date)))];
  }

  function linksWidget(size) {
    const AM = SGYR.accountMenu;
    const links = AM ? AM.layout().list.filter((k) => k.startsWith('link:')).map(AM.parseLink).filter((l) => l.url) : [];
    if (!links.length) return [empty('Add custom links in Redesign settings → Profile menu.')];
    return [h('div', { class: 'sgyr-tw__tiles is-' + size }, links.slice(0, size === 's' ? 4 : 8).map((l) => h('a', Object.assign({ class: 'sgyr-tw__tile', href: l.url, title: l.label }, /^https?:/.test(l.url) ? { target: '_blank', rel: 'noopener' } : {}),
      h('span', { class: 'sgyr-tw__chip sgyr-am__icon' }, AM.glyph(l.icon, 18)),
      size === 's' ? null : h('span', { class: 'sgyr-tw__tile-name' }, l.label))))];
  }

  function pagesWidget(size, lib) {
    const recent = (lib && lib.recent) || [];
    if (!recent.length) return [empty('Pages you open show here.')];
    return [h('ul', { class: 'sgyr-tw__list is-tight' }, recent.slice(0, size === 'l' ? 7 : 3).map((r) => rowLink(r.u, null, r.t, r.c || '', ago(r.at))))];
  }

  // type → { title, glyph, tone (hue), sizes, href, load?, render(size, data, w) }
  const WIDGETS = {
    now: { title: 'Now', desc: 'The class you’re in and what’s next', glyph: 'clock', tone: 222, sizes: ['s', 'm', 'l'], render: nowWidget, live: true },
    tonight: { title: 'Due tonight', desc: 'Tonight’s and tomorrow’s work', glyph: 'checkCircle', tone: 38, sizes: ['s', 'm', 'l'], href: '/home', load: D.due, render: tonightWidget, live: true },
    upnext: { title: 'Up next', desc: 'The most urgent assignment, with a countdown', glyph: 'target', tone: 262, sizes: ['m'], load: D.due, render: upNextWidget, live: true },
    week: { title: 'Week ahead', desc: 'Your next five school days', glyph: 'calendar', tone: 172, sizes: ['l', 'xl'], load: D.due, render: weekWidget },
    missing: { title: 'Missing', desc: 'Work marked missing in the Grade Report', glyph: 'alert', tone: 350, sizes: ['s', 'm'], href: '/grades/grades', load: D.grades, render: missingWidget },
    grades: { title: 'Grades', desc: 'Course grades with trends', glyph: 'chart', tone: 222, sizes: ['s', 'm', 'l'], href: '/grades/grades', load: D.grades, render: gradesWidget, secret: true },
    recentGrades: { title: 'Recent grades', desc: 'Newly graded assignments', glyph: 'award', tone: 145, sizes: ['m', 'l'], href: '/grades/grades', load: D.grades, render: recentGradesWidget, secret: true },
    calendar: { title: 'Calendar', desc: 'Upcoming events', glyph: 'calendar', tone: 350, sizes: ['m', 'l'], href: '/calendar', load: D.events, render: calendarWidget },
    notifications: { title: 'Notifications', desc: 'The latest from your courses', glyph: 'inbox', tone: 38, sizes: ['m', 'l'], href: '/home/notifications', load: D.notes, render: notesWidget },
    messages: { title: 'Messages', desc: 'Unread count and latest threads', glyph: 'mail', tone: 172, sizes: ['s', 'm'], href: '/messages', load: D.msgs, render: messagesWidget },
    courses: { title: 'Today’s classes', desc: 'Your classes today, in order', glyph: 'book', tone: 262, sizes: ['m', 'l'], href: '/courses', render: coursesWidget, live: true },
    school: { title: 'School calendar', desc: 'Next break or half day', glyph: 'sunrise', tone: 145, sizes: ['s', 'm'], render: schoolWidget },
    countdown: { title: 'Countdown', desc: 'Days until a date you pick', glyph: 'clock', tone: 300, sizes: ['s'], render: countdownWidget },
    links: { title: 'Quick links', desc: 'Your custom links', glyph: 'link', tone: 215, sizes: ['s', 'm'], render: linksWidget },
    pages: { title: 'Recent pages', desc: 'Pages you opened lately', glyph: 'fileText', tone: 215, sizes: ['m', 'l'], load: D.library, render: pagesWidget }
  };

  /* Cards -------------------------------------------------------------------- */

  function card(w, index) {
    const def = WIDGETS[w.type];
    const body = h('div', { class: 'sgyr-tw__body' }, h('div', { class: 'sgyr-tw__skeleton' }));
    const titleEl = def.href && !editing ? h('a', { class: 'sgyr-tw__name', href: def.href }, def.title) : h('span', { class: 'sgyr-tw__name' }, def.title);
    const head = h('div', { class: 'sgyr-tw__head' },
      h('span', { class: 'sgyr-tw__glyph', 'aria-hidden': 'true' }, icon(def.glyph, { size: 14 })),
      titleEl,
      def.secret && !editing ? h('button', { type: 'button', class: 'sgyr-tw__eye', 'aria-pressed': String(revealed), on: { click: () => setRevealed(!revealed) } }, revealed ? 'Hide' : 'Show') : null);
    const el = h('article', {
      class: 'sgyr-tw sgyr-tw--' + w.size,
      style: '--tone:' + def.tone + ';--i:' + index,
      'data-id': w.id,
      draggable: editing ? 'true' : null,
      'aria-label': def.title + ', ' + SIZE_NAME[w.size].toLowerCase()
    }, head, body);
    if (editing) el.append(editControls(w, index));
    paint(w, body);
    return el;
  }

  function paint(w, body) {
    const def = WIDGETS[w.type];
    const done = (content) => body.replaceChildren(...[].concat(content).filter(Boolean));
    try {
      if (!def.load) { done(def.render(w.size, null, w)); return; }
      def.load().then((d) => done(def.render(w.size, d, w))).catch((err) => {
        SGYR.log.debug('today widget', w.type, err);
        done(empty(err && err.changed ? 'Schoology changed this page, so it can’t be shown.' : 'Couldn’t load this right now.'));
      });
    } catch (err) {
      SGYR.log.error('today widget ' + w.type, err);
      done(empty('Couldn’t show this widget.'));
    }
  }

  function render() {
    if (!grid) return;
    const focusId = document.activeElement && document.activeElement.closest && document.activeElement.closest('.sgyr-tw') ? document.activeElement.closest('.sgyr-tw').dataset.id : null;
    const focusRole = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.role : null;
    grid.replaceChildren(...layout.filter((w) => WIDGETS[w.type]).map(card));
    grid.classList.toggle('is-editing', editing);
    root.classList.toggle('is-editing', editing);
    renderHead();
    if (focusId) {
      const again = grid.querySelector('[data-id="' + focusId + '"]' + (focusRole ? ' [data-role="' + focusRole + '"]' : ''));
      if (again) again.focus({ preventScroll: true });
    }
  }

  /* Editing ------------------------------------------------------------------- */

  function editControls(w, index) {
    const def = WIDGETS[w.type];
    const move = (delta) => {
      const to = index + delta;
      if (to < 0 || to >= layout.length) return;
      layout.splice(to, 0, layout.splice(index, 1)[0]);
      saveLayout();
      render();
    };
    const nextSize = def.sizes[(def.sizes.indexOf(w.size) + 1) % def.sizes.length];
    const el = h('div', { class: 'sgyr-tw__edit' },
      h('button', { type: 'button', class: 'sgyr-tw__remove', 'data-role': 'remove', 'aria-label': 'Remove ' + def.title, on: { click: () => { layout.splice(index, 1); saveLayout(); render(); } } }, icon('close', { size: 14 })),
      h('div', { class: 'sgyr-tw__tools' },
        h('button', { type: 'button', 'data-role': 'left', 'aria-label': 'Move ' + def.title + ' earlier', disabled: index === 0, on: { click: () => move(-1) } }, icon('arrowLeft', { size: 14 })),
        def.sizes.length > 1 ? h('button', { type: 'button', class: 'sgyr-tw__size', 'data-role': 'size', 'aria-label': 'Size: ' + SIZE_NAME[w.size] + '. Change to ' + SIZE_NAME[nextSize], on: { click: () => { w.size = nextSize; saveLayout(); render(); } } }, w.size.toUpperCase()) : null,
        h('button', { type: 'button', 'data-role': 'right', 'aria-label': 'Move ' + def.title + ' later', disabled: index === layout.length - 1, on: { click: () => move(1) } }, icon('arrowRight', { size: 14 }))));
    return el;
  }

  /** Drag to reorder (pointer); the arrow buttons do the same by keyboard. */
  function bindDrag() {
    let dragId = null;
    grid.addEventListener('dragstart', (event) => {
      const tile = event.target.closest && event.target.closest('.sgyr-tw');
      if (!editing || !tile) return;
      dragId = tile.dataset.id;
      tile.classList.add('is-dragging');
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', dragId);
    });
    grid.addEventListener('dragover', (event) => { if (dragId) event.preventDefault(); });
    grid.addEventListener('drop', (event) => {
      if (!dragId) return;
      event.preventDefault();
      const over = event.target.closest && event.target.closest('.sgyr-tw');
      const from = layout.findIndex((w) => w.id === dragId);
      const to = over ? layout.findIndex((w) => w.id === over.dataset.id) : layout.length - 1;
      dragId = null;
      if (from < 0 || to < 0 || from === to) { render(); return; }
      layout.splice(to, 0, layout.splice(from, 1)[0]);
      saveLayout();
      render();
    });
    grid.addEventListener('dragend', () => { dragId = null; grid.querySelectorAll('.is-dragging').forEach((t) => t.classList.remove('is-dragging')); });
  }

  function setEditing(on) {
    editing = on;
    if (!on) closeGallery();
    render();
    const focus = root.querySelector(on ? '.sgyr-today__done' : '.sgyr-today__editbtn');
    if (focus) focus.focus({ preventScroll: true });
  }

  /* Add-widget gallery ---------------------------------------------------------- */

  let gallery = null;

  function openGallery() {
    closeGallery();
    gallery = h('div', { class: 'sgyr-today__gallery', role: 'dialog', 'aria-label': 'Add a widget' },
      h('div', { class: 'sgyr-today__gallery-head' },
        h('h2', { class: 'sgyr-today__gallery-title' }, 'Add a widget'),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: closeGallery } }, icon('close', { size: 18 }))),
      h('ul', { class: 'sgyr-today__gallery-list' }, Object.entries(WIDGETS).map(([type, def]) => h('li', { class: 'sgyr-today__gallery-item', style: '--tone:' + def.tone },
        h('span', { class: 'sgyr-tw__glyph is-big', 'aria-hidden': 'true' }, icon(def.glyph, { size: 20 })),
        h('span', { class: 'sgyr-today__gallery-text' }, h('strong', null, def.title), h('span', null, def.desc)),
        h('span', { class: 'sgyr-today__gallery-sizes' }, def.sizes.map((size) => h('button', {
          type: 'button',
          'aria-label': 'Add ' + def.title + ', ' + SIZE_NAME[size].toLowerCase(),
          on: { click: () => { layout.push({ id: uid(), type, size }); saveLayout(); closeGallery(); render(); const last = grid.lastElementChild; if (last) { last.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); const b = last.querySelector('button'); if (b) b.focus({ preventScroll: true }); } } }
        }, size.toUpperCase())))))));
    root.append(gallery);
    const first = gallery.querySelector('.sgyr-today__gallery-sizes button');
    if (first) first.focus();
  }

  function closeGallery() {
    if (gallery) gallery.remove();
    gallery = null;
  }

  /* Head ------------------------------------------------------------------------- */

  let headEl = null;

  function renderHead() {
    if (!headEl) return;
    const now = new Date();
    const day = S() && S().dayOf(now);
    const hr = now.getHours();
    const hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    const kind = S() ? S().kindOf(now) : 'regular';
    const eyebrow = fmt({ weekday: 'long', month: 'long', day: 'numeric' }, now) + (day ? ' · Day ' + day + (kind !== 'regular' ? ' · ' + S().KIND_LABEL[kind] : '') : '');
    const buttonsNormal = [
      homeMode ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => close() } }, 'Classic Home') : null,
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-today__editbtn', on: { click: () => setEditing(true) } }, icon('sliders', { size: 15 }), 'Edit'),
      h('button', { type: 'button', class: 'sgyr-icon-button sgyr-today__close', 'aria-label': 'Close Today', on: { click: () => close() } }, icon('close', { size: 18 }))
    ];
    const buttonsEdit = [
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { layout = DEFAULT_LAYOUT.map((w) => Object.assign({ id: uid() }, w)); saveLayout(); render(); } } }, 'Reset'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: openGallery } }, icon('sparkle', { size: 15 }), 'Add widget'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-today__done', on: { click: () => setEditing(false) } }, 'Done')
    ];
    headEl.replaceChildren(
      h('div', { class: 'sgyr-today__titles' },
        h('p', { class: 'sgyr-today__eyebrow' }, eyebrow),
        h('h1', { id: 'sgyr-today-title', class: 'sgyr-today__title' }, editing ? 'Edit Today' : hello + (firstName ? ', ' + firstName : ''))),
      h('div', { class: 'sgyr-today__actions' }, (editing ? buttonsEdit : buttonsNormal).filter(Boolean)));
  }

  let firstName = '';

  function setRevealed(on) {
    revealed = on;
    root.classList.toggle('is-revealed', on);
    for (const b of root.querySelectorAll('.sgyr-tw__eye')) { b.textContent = on ? 'Hide' : 'Show'; b.setAttribute('aria-pressed', String(on)); }
  }

  /* Open / close --------------------------------------------------------------- */

  async function loadLayout() {
    const saved = await SGYR.settingsStore.kv.get(KEY, null).catch(() => null);
    const list = Array.isArray(saved) ? saved.filter((w) => w && WIDGETS[w.type]) : null;
    layout = (list && list.length ? list : DEFAULT_LAYOUT).map((w) => {
      const def = WIDGETS[w.type];
      return { id: w.id || uid(), type: w.type, size: def.sizes.includes(w.size) ? w.size : def.sizes[0], opts: w.opts || undefined };
    });
  }

  function saveLayout() {
    SGYR.settingsStore.kv.set(KEY, layout.map((w) => Object.assign({ id: w.id, type: w.type, size: w.size }, w.opts ? { opts: w.opts } : {}))).catch(() => {});
  }

  async function open(opts) {
    if (root || !SGYR.state.active) return;
    homeMode = !!(opts && opts.home);
    data = {};
    editing = false;
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    if (SGYR.navMenus) SGYR.navMenus.close();
    if (SGYR.palette && SGYR.palette.isOpen) SGYR.palette.close();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    [, firstName] = await Promise.all([loadLayout(), SGYR.settingsStore.kv.get('sgyrFirstName', '').catch(() => '')]);
    if (root) return;
    headEl = h('header', { class: 'sgyr-today__head' });
    grid = h('div', { class: 'sgyr-today__grid' });
    root = owned(h('div', { id: 'sgyr-today', class: 'sgyr-today' + (revealed ? ' is-revealed' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sgyr-today-title' },
      h('div', { class: 'sgyr-today__scroll' }, h('div', { class: 'sgyr-today__inner' }, headEl, grid))));
    root.addEventListener('keydown', onKey);
    root.addEventListener('click', (event) => { if (event.target === root || event.target.classList.contains('sgyr-today__scroll')) close(); });
    bindDrag();
    document.body.append(root);
    SGYR.appearance.setFlag('today', 'open');
    render();
    requestAnimationFrame(() => root && root.classList.add('is-in'));
    const focus = root.querySelector('.sgyr-today__editbtn');
    if (focus) focus.focus({ preventScroll: true });
    // Time-based widgets refresh while open.
    clearInterval(tick);
    tick = setInterval(() => {
      if (!root || editing || gallery) return;
      for (const w of layout) {
        if (!WIDGETS[w.type] || !WIDGETS[w.type].live) continue;
        const tile = grid.querySelector('[data-id="' + w.id + '"] .sgyr-tw__body');
        if (tile && !tile.contains(document.activeElement)) paint(w, tile);
      }
      renderHead();
    }, 30 * 1000);
    if (button) button.setAttribute('aria-expanded', 'true');
  }

  function close() {
    if (!root) return;
    clearInterval(tick);
    const el = root;
    root = null;
    grid = null;
    headEl = null;
    gallery = null;
    editing = false;
    SGYR.appearance.setFlag('today', null);
    if (button) button.setAttribute('aria-expanded', 'false');
    const reduce = document.documentElement.getAttribute('data-sgyr-motion') === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.classList.remove('is-in');
    setTimeout(() => el.remove(), reduce ? 0 : 220);
    if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function toggle() {
    if (root) close(); else open();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (gallery) { closeGallery(); const add = root.querySelector('.sgyr-today__actions button:nth-child(2)'); if (add) add.focus(); }
      else if (editing) setEditing(false);
      else close();
      return;
    }
    if (event.key !== 'Tab') return;
    // Keep focus inside Today.
    const scope = gallery || root;
    const f = Array.from(scope.querySelectorAll('a[href], button:not([disabled]), input')).filter((el) => el.offsetParent !== null);
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  }

  /* Top-bar button and start ---------------------------------------------------- */

  function placeButton() {
    const s = SGYR.state.settings || {};
    const want = s.todayButton !== false;
    if (!want) { if (button) button.remove(); button = null; return; }
    if (button && button.isConnected) return;
    const day = document.getElementById('sgyr-day');
    if (!day) return;
    button = h('button', { type: 'button', class: 'sgyr-today-btn', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: 'Today (' + (SGYR.settingsStore.shortcuts.comboText((s.shortcuts || {}).today || '') || 'no shortcut') + ')', on: { click: toggle } }, icon('grid', { size: 15 }), h('span', null, 'Today'));
    day.append(button);
  }

  function start() {
    placeButton();
    // The Day badge can arrive a little later.
    setTimeout(placeButton, 800);
    const s = SGYR.state.settings || {};
    const page = SGYR.state.page || {};
    if (s.todayMode === 'home' && page.type === 'home' && page.sub === 'activity') {
      setTimeout(() => open({ home: true }), 300);
    } else if (s.todayOnOpen) {
      try {
        if (!sessionStorage.getItem('sgyrTodayShown')) {
          sessionStorage.setItem('sgyrTodayShown', '1');
          setTimeout(() => open(), 600);
        }
      } catch (err) { /* storage blocked */ }
    }
    unsubscribe = SGYR.settingsStore.onChange((next, prev) => {
      if (next.todayButton !== prev.todayButton) { if (button) button.remove(); button = null; placeButton(); }
    });
  }

  function stop() {
    if (root) { root.remove(); root = null; }
    clearInterval(tick);
    if (button) button.remove();
    button = null;
    if (unsubscribe) unsubscribe();
    unsubscribe = null;
    SGYR.appearance.setFlag('today', null);
  }

  SGYR.today = Object.freeze({ start, stop, open, close, toggle, get isOpen() { return !!root; }, WIDGET_TYPES: Object.keys(WIDGETS) });
})();
