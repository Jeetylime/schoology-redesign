/*
 * Redesign for Schoology — calendar (/calendar, /user-calendar).
 *
 * The calendar is FullCalendar (v1) rendered by Schoology; its header
 * buttons already have a roving tabindex. Script work:
 *  - Today's grid cell (td.fc-today, role=gridcell) is given
 *    aria-current="date" so assistive tech announces it, and the attribute is
 *    re-applied whenever FullCalendar re-renders (month/week/day changes).
 *  - School days get their rotation Day ("Day 3"), half / delay days a tag,
 *    and days off are shaded with the reason ("Winter break"), in the
 *    month grid and the week / day column headers (SGYR.schedule).
 *    FullCalendar v1 puts no dates in its markup, so they're worked out from
 *    the title ("December 2026") and the cells' day numbers / headers
 *    ("Tue 12/1"). Labels are rebuilt on every re-render.
 * Visual design is in styles/pages/calendar.css.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;

  let current = null;
  let stopWatch = null;
  let subjects = new Map(); // "Course: Section" → subject icon id
  const tagged = new Set();

  /** Course events → the course's colour (same as its icon everywhere else). */
  function buildSubjects() {
    const dir = SGYR.destinations.snapshot();
    subjects = new Map();
    if (!dir) return;
    const ids = SGYR.courseNames.assignSubjects(dir.courses);
    for (const course of dir.courses) {
      const key = (course.title + (course.section ? ': ' + course.section : '')).toLowerCase();
      subjects.set(key, ids.get(String(course.id)));
    }
  }

  function colourEvents(root) {
    for (const ev of root.querySelectorAll('.fc-event:not([data-sgyr-subject])')) {
      const realm = ev.querySelector('.realm-title-course');
      const name = realm ? realm.textContent.replace(/\s+/g, ' ').trim().toLowerCase() : '';
      const subject = name ? subjects.get(name) || SGYR.courseNames.subjectOf(name) : 'event';
      patchAttr(ev, 'data-sgyr-subject', subject);
      tagged.add(ev);
    }
  }

  function markToday(root) {
    const today = root.querySelector('.fc-today');
    if (today === current) return;
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = today;
    if (today) patchAttr(today, 'aria-current', 'date');
  }

  /* School days: rotation Day, half days and days off ------------------- */

  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const marked = new Set(); // cells / headers given data-sgyr-cal
  const SUFFIX = / · (Day \d+|No school|Half day|2-Hour Delay)[^]*$/;

  function title(root) {
    const el = root.querySelector('.fc-header-title h2, .fc-header h2');
    return el ? el.textContent.trim() : '';
  }

  /**
   * The view on screen. FullCalendar hides the others with an inline
   * display: none, so that is checked first; offsetParent (which forces a
   * layout of the whole page, ~100 ms here) only if that doesn't settle it.
   */
  function shownView(root, selector) {
    const views = Array.from(root.querySelectorAll(selector));
    const shown = views.filter((v) => !v.hidden && v.style.display !== 'none');
    if (shown.length <= 1) return shown[0] || null;
    return shown.find((v) => v.offsetParent) || null;
  }

  /** Visible month grid cells with their dates. */
  function monthCells(root) {
    const view = shownView(root, '.fc-view-month');
    if (!view) return [];
    const m = /([A-Za-z]+)\s+(\d{4})/.exec(title(root));
    if (!m) return [];
    const month = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    const year = Number(m[2]);
    if (month < 0) return [];
    const cells = Array.from(view.querySelectorAll('td.fc-widget-content[class*="fc-day"]'));
    return cells.map((td, i) => {
      const n = parseInt((td.querySelector('.fc-day-number') || {}).textContent, 10);
      if (!n) return null;
      // Days from the months either side sit before the 1st or after the last.
      const offset = td.classList.contains('fc-other-month') ? (i < 7 ? -1 : 1) : 0;
      return { el: td, date: new Date(year, month + offset, n, 12) };
    }).filter(Boolean);
  }

  /** Visible week / day column headers ("Tue 12/1") with their dates. */
  function columnHeads(root) {
    const view = shownView(root, '.fc-view-agendaWeek, .fc-view-agendaDay');
    if (!view) return [];
    // "Nov 29 — Dec 5 2026", "Dec 27 2026 — Jan 2 2027", "Friday, Dec 4, 2026":
    // the first year named is the first column's; the others follow on.
    const year = /\d{4}/.exec(title(root));
    if (!year) return [];
    const ths = Array.from(view.querySelectorAll('thead th.fc-widget-header[class*="fc-col"]'));
    const m = ths.length && /(\d{1,2})\/(\d{1,2})/.exec(ths[0].textContent);
    if (!m) return [];
    const first = new Date(Number(year[0]), Number(m[1]) - 1, Number(m[2]), 12);
    return ths.map((th, i) => ({ el: th, date: new Date(first.getFullYear(), first.getMonth(), first.getDate() + i, 12) }));
  }

  function labelFor(info) {
    if (!info || info.kind === 'weekend') return null;
    if (info.kind === 'off') {
      const reason = info.reason === 'Marked by you' ? 'No school' : info.reason;
      return { state: 'off', text: reason === 'Summer break' ? '' : reason, spoken: reason === 'No school' ? 'No school' : 'No school, ' + reason };
    }
    const extra = info.type === 'half' ? 'Half day' : info.type === 'delay' ? '2-Hour Delay' : '';
    const label = SGYR.schedule.dayLabel(info.day);
    return { state: info.type === 'regular' ? 'school' : info.type, text: label, extra, spoken: (label || 'School day') + (extra ? ', ' + extra : '') };
  }

  function clearMarks(root) {
    for (const el of root.querySelectorAll('.sgyr-cal-day')) el.remove();
    for (const el of marked) {
      if (!el.isConnected) continue;
      restoreAttr(el, 'data-sgyr-cal');
      const label = el.getAttribute('aria-label');
      if (label && SUFFIX.test(label)) el.setAttribute('aria-label', label.replace(SUFFIX, ''));
    }
    marked.clear();
  }

  let markedSig = '';
  let labelled = []; // elements holding a day label (checked by the skip above)

  function markDays(root) {
    const S = SGYR.schedule;
    if (!S) return;
    const targets = monthCells(root).map((x) => Object.assign(x, { where: 'cell' }))
      .concat(columnHeads(root).map((x) => Object.assign(x, { where: 'head' })));
    // FullCalendar re-renders events often without touching the grid: when
    // the same view still shows every label, there is nothing to redo.
    const sig = title(root) + '|' + targets.length;
    if (sig === markedSig && labelled.length && labelled.every((el) => el.isConnected && el.querySelector(':scope .sgyr-cal-day'))) return;
    markedSig = sig;
    clearMarks(root);
    labelled = [];
    for (const { el, date, where } of targets) {
      const label = labelFor(S.describeDate(date));
      if (!label) continue;
      patchAttr(el, 'data-sgyr-cal', label.state);
      marked.add(el);
      const tag = owned(h('span', { class: 'sgyr-cal-day sgyr-cal-day--' + label.state, title: label.spoken, 'aria-hidden': 'true' },
        label.text ? h('span', { class: 'sgyr-cal-day__main' }, label.text) : null,
        label.extra ? h('span', { class: 'sgyr-cal-day__extra' }, label.extra) : null));
      if (where === 'cell') {
        // Inside the date row, so the row's height (which FullCalendar
        // measured before placing events) doesn't change.
        const number = el.querySelector('.fc-day-number');
        if (!number) continue;
        number.append(tag);
        labelled.push(el);
      } else {
        el.append(tag);
        labelled.push(el);
        // Shade the whole column of a day off (background only).
        const col = Array.from(el.classList).find((c) => /^fc-col\d+$/.test(c));
        const body = col && label.state === 'off' ? el.closest('.fc-view') : null;
        const cell = body && body.querySelector('.fc-agenda-days tbody td.' + col);
        if (cell) { patchAttr(cell, 'data-sgyr-cal', 'off'); marked.add(cell); }
      }
      // Screen readers hear the cell's aria-label, not its contents.
      const aria = el.getAttribute('aria-label');
      if (aria && !SUFFIX.test(aria)) el.setAttribute('aria-label', aria + ' · ' + label.spoken);
    }
  }

  function start() {
    const root = SGYR.sel.q('calendar.root', document, { optional: true });
    if (!root) {
      // The calendar renders after load on some routes.
      SGYR.observer.waitFor(SGYR.sel.get('calendar.root'), { timeout: 8000 }).then((el) => {
        if (el && SGYR.state.active) attach(el);
      });
      return;
    }
    attach(root);
  }

  /** Week/Day views open scrolled to 6 AM; earlier events were cut off. */
  const scrolled = new WeakSet();
  function revealEarliest(root) {
    for (const slots of root.querySelectorAll('.fc-agenda-slots')) {
      let scroller = slots.parentElement;
      while (scroller && scroller !== root && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      if (!scroller || scroller === root || !scroller.offsetParent || scrolled.has(scroller)) continue;
      const box = scroller.getBoundingClientRect();
      const tops = Array.from(scroller.querySelectorAll('.fc-event')).map((ev) => ev.getBoundingClientRect().top - box.top + scroller.scrollTop);
      if (!tops.length) continue;
      scrolled.add(scroller);
      const first = Math.min(...tops);
      if (first < scroller.scrollTop) scroller.scrollTop = Math.max(0, first - 12);
    }
  }

  /* Feature pack: course filter, workload heat, hover card, agenda ------- */

  const HIDDEN_KEY = 'sgyrCalHidden';
  let hidden = new Set();
  let filterBar = null;
  let filterStyle = null;
  let heat = new Map();   // ymd → score (tests count double)
  let dueItems = [];
  let heated = new Set();
  let card = null;
  let cardTimer = 0;
  let agenda = null;
  let agendaBtn = null;
  const extraStops = [];

  const F = () => SGYR.features;

  async function loadExtras(root) {
    hidden = new Set(await SGYR.settingsStore.kv.get(HIDDEN_KEY, []).catch(() => []) || []);
    dueItems = SGYR.homePage && SGYR.homePage.cachedDue ? await SGYR.homePage.cachedDue().catch(() => []) : [];
    heat = new Map();
    const S = SGYR.schedule;
    for (const i of dueItems) {
      if (!i.due || !S) continue;
      const k = S.ymd(i.due);
      heat.set(k, (heat.get(k) || 0) + (F() && F().isTest(i.title) ? 2 : 1));
    }
    extras(root);
  }

  function subjectNames() {
    const dir = SGYR.destinations.snapshot();
    const names = new Map();
    for (const c of (dir && dir.courses) || []) {
      if (SGYR.courseNames.isHidden(c.id)) continue;
      const subj = SGYR.courseNames.subjectForId(c.id, c.title);
      if (!names.has(subj)) names.set(subj, SGYR.courseNames.simplify(c.title).name);
    }
    return names;
  }

  function applyHidden() {
    if (!filterStyle) return;
    filterStyle.textContent = [...hidden].map((s) => 'html.sgyr #fcalendar .fc-event[data-sgyr-subject="' + CSS.escape(s) + '"]{display:none!important}').join('\n');
  }

  function paintFilter(root) {
    const present = new Set(Array.from(root.querySelectorAll('.fc-event[data-sgyr-subject]')).map((e) => e.getAttribute('data-sgyr-subject')));
    const names = subjectNames();
    const subjects = [...names.keys()].filter((s) => present.has(s) || hidden.has(s));
    if (present.has('event')) subjects.push('event');
    const sig = subjects.join(',') + '|' + [...hidden].join(',');
    if (filterBar && filterBar.isConnected && filterBar.dataset.sig === sig) return;
    const header = root.querySelector('table.fc-header');
    if (!header || subjects.length < 2) { if (filterBar) filterBar.remove(); filterBar = null; return; }
    const chip = (subj) => {
      const off = hidden.has(subj);
      return h('button', {
        type: 'button', class: 'sgyr-calf__chip' + (off ? ' is-off' : ''), 'aria-pressed': String(!off), 'data-sgyr-subject': subj,
        title: off ? 'Show this course' : 'Hide this course',
        on: { click: () => {
          if (hidden.has(subj)) hidden.delete(subj); else hidden.add(subj);
          SGYR.settingsStore.kv.set(HIDDEN_KEY, [...hidden]).catch(() => {});
          applyHidden();
          paintFilter(root);
        } }
      }, h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': subj === 'event' ? null : subj, 'aria-hidden': 'true' }), subj === 'event' ? 'Events' : names.get(subj) || subj);
    };
    const next = owned(h('div', { class: 'sgyr-calf', role: 'group', 'aria-label': 'Show courses' },
      subjects.map(chip),
      hidden.size ? h('button', { type: 'button', class: 'sgyr-calf__reset', on: { click: () => { hidden.clear(); SGYR.settingsStore.kv.set(HIDDEN_KEY, []).catch(() => {}); applyHidden(); paintFilter(root); } } }, 'Show all') : null));
    next.dataset.sig = sig;
    if (filterBar && filterBar.isConnected) filterBar.replaceWith(next);
    else header.after(next);
    filterBar = next;
  }

  function paintHeat(root) {
    for (const el of heated) if (el.isConnected) restoreAttr(el, 'data-sgyr-heat');
    heated = new Set();
    const S = SGYR.schedule;
    if (!S || !heat.size) return;
    for (const { el, date } of monthCells(root)) {
      const n = heat.get(S.ymd(date)) || 0;
      if (!n) continue;
      patchAttr(el, 'data-sgyr-heat', String(Math.min(3, n)));
      heated.add(el);
    }
  }

  function eventInfo(ev) {
    const titleEl = ev.querySelector('.fc-event-title');
    // The visible title is a bare text node, in the title or in its .infotip
    // (whose hidden preview holds the type and course: not part of the title).
    const own = (el) => (el ? Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('') : '');
    const title = (own(titleEl) || own(titleEl && titleEl.querySelector(':scope > .infotip'))).replace(/\s+/g, ' ').trim();
    const realm = ev.querySelector('.realm-title-course, .realm-title-group');
    const course = realm ? SGYR.courseNames.simplify(realm.textContent.split(':')[0].trim()).name : '';
    const link = Array.from(ev.querySelectorAll('.calendar-preview a[href]')).map((a) => a.getAttribute('href')).find((u) => /^\/(assignment|event|discussion|page|assessment)\//.test(u || '')) || '';
    const time = (ev.querySelector('.fc-event-time') || {}).textContent || '';
    const todo = dueItems.find((i) => i.title === title || (link && i.url === link)) || null;
    return { title, course, link: link || (todo && todo.url) || '', time: time.trim(), todo };
  }

  function hideCard() {
    clearTimeout(cardTimer);
    if (card) { card.remove(); card = null; }
  }

  function showCard(ev) {
    hideCard();
    const info = eventInfo(ev);
    if (!info.title) return;
    const f = F();
    const test = !!(f && f.isTest(info.title));
    const due = info.todo && info.todo.due ? info.todo.due : null;
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const status = info.todo ? (f && f.isSnoozed(info.todo.url) ? 'Snoozed' : info.todo.bucket === 'overdue' ? 'Overdue' : 'On your To-Do list') : '';
    card = owned(h('div', { class: 'sgyr-calcard', role: 'tooltip' },
      h('div', { class: 'sgyr-calcard__head' },
        test ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null,
        h('strong', null, info.title)),
      h('p', { class: 'sgyr-calcard__meta' }, [info.course, due ? fmt.format(due) : info.time].filter(Boolean).join(' · ')),
      status ? h('p', { class: 'sgyr-calcard__status is-' + (info.todo.bucket || '') }, status, f && f.estimate(info.todo.url) ? ' · ≈ ' + f.minutesText(f.estimate(info.todo.url)) : '') : null,
      h('div', { class: 'sgyr-calcard__actions' },
        info.link ? h('a', { class: 'sgyr-button sgyr-button--ghost', href: info.link }, 'Open', icon('arrowRight', { size: 13 })) : null,
        due && f ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => f.downloadIcs({ title: info.title, due, url: info.link, course: info.course, test }) } }, icon('calendar', { size: 13 }), 'Add to calendar') : null)));
    card.addEventListener('pointerenter', () => clearTimeout(cardTimer));
    card.addEventListener('pointerleave', () => { cardTimer = setTimeout(hideCard, 200); });
    document.body.append(card);
    const r = ev.getBoundingClientRect();
    const w = card.offsetWidth;
    const left = Math.min(window.innerWidth - w - 12, Math.max(12, r.left));
    const below = r.bottom + 6 + card.offsetHeight < window.innerHeight;
    card.style.left = Math.round(left + window.scrollX) + 'px';
    card.style.top = Math.round((below ? r.bottom + 6 : r.top - card.offsetHeight - 6) + window.scrollY) + 'px';
  }

  function bindCard(root) {
    if (root.dataset.sgyrCardBound) return;
    root.dataset.sgyrCardBound = '1';
    const over = (e) => {
      const ev = e.target.closest && e.target.closest('.fc-event');
      if (!ev || !root.contains(ev)) return;
      clearTimeout(cardTimer);
      cardTimer = setTimeout(() => showCard(ev), 350);
    };
    const out = (e) => {
      const ev = e.target.closest && e.target.closest('.fc-event');
      if (!ev) return;
      clearTimeout(cardTimer);
      cardTimer = setTimeout(() => { if (card && !card.matches(':hover')) hideCard(); }, 250);
    };
    // Capture phase: FullCalendar's own event handlers stop these from bubbling.
    root.addEventListener('mouseover', over, true);
    root.addEventListener('mouseout', out, true);
    extraStops.push(() => { root.removeEventListener('mouseover', over, true); root.removeEventListener('mouseout', out, true); delete root.dataset.sgyrCardBound; hideCard(); });
  }

  /** Agenda: the next 14 days as a list (To-Do, events, Day numbers). */
  async function toggleAgenda(root, on) {
    const showing = on === undefined ? !agenda : on;
    if (agenda) { agenda.remove(); agenda = null; }
    restoreAttr(root, 'data-sgyr-agenda');
    if (agendaBtn) agendaBtn.classList.toggle('fc-state-active', showing);
    if (!showing) return;
    patchAttr(root, 'data-sgyr-agenda', 'on');
    const S = SGYR.schedule;
    let events = [];
    try { events = SGYR.accountViews ? await SGYR.accountViews.upcoming() : []; } catch (err) { events = []; }
    const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
    const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    const f = F();
    const start = SGYR.clock.now();
    const days = [];
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12);
      const key = S ? S.ymd(d) : d.toDateString();
      const due = dueItems.filter((x) => x.due && S && S.ymd(x.due) === key && !(f && f.isSnoozed(x.url)));
      const evs = events.filter((e) => { const p = new Date(e.date); return !Number.isNaN(p.getTime()) && S && S.ymd(p) === key; });
      const info = S ? S.describeDate(d) : null;
      // Empty days are left out, except today and tomorrow.
      if (!due.length && !evs.length && i > 1) continue;
      days.push(h('section', { class: 'sgyr-agenda__day' + (i === 0 ? ' is-today' : '') },
        h('h3', { class: 'sgyr-agenda__date' }, i === 0 ? 'Today · ' + fmtDay.format(d) : i === 1 ? 'Tomorrow · ' + fmtDay.format(d) : fmtDay.format(d),
          info && info.kind === 'school' ? (SGYR.schedule.rotates() ? h('span', { class: 'sgyr-plan__badge' }, 'Day ' + info.day) : null) : info && info.kind === 'off' ? h('span', { class: 'sgyr-plan__badge is-off' }, info.reason) : null),
        due.length || evs.length ? h('ul', { class: 'sgyr-agenda__list' },
          due.map((x) => h('li', { class: f && f.isTest(x.title) ? 'is-test' : '' },
            h('span', { class: 'sgyr-agenda__time' }, x.due ? fmtTime.format(x.due) : ''),
            f && f.isTest(x.title) ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null,
            h('a', { href: x.url }, x.title),
            h('span', { class: 'sgyr-agenda__course' }, x.course || ''))),
          evs.map((e) => h('li', { class: 'is-event' },
            h('span', { class: 'sgyr-agenda__time' }, icon('calendar', { size: 12 })),
            h('a', { href: e.url || '/calendar' }, e.title)))) : h('p', { class: 'sgyr-agenda__empty' }, 'Nothing scheduled')));
    }
    agenda = owned(h('div', { class: 'sgyr-agenda', role: 'region', 'aria-label': 'Agenda, next 14 days' },
      h('p', { class: 'sgyr-agenda__note' }, 'Your To-Do list and upcoming events for the next two weeks. Use Month, Week or Day for everything on the calendar.'),
      days,
      days.length <= 2 && days.every((d) => d.querySelector('.sgyr-agenda__empty')) ? h('p', { class: 'sgyr-agenda__empty' }, 'Nothing else in the next two weeks.') : null));
    const content = root.querySelector('.fc-content');
    if (content) content.before(agenda);
  }

  function addAgendaButton(root) {
    if (agendaBtn && agendaBtn.isConnected) return;
    const right = root.querySelector('td.fc-header-right');
    if (!right) return;
    agendaBtn = owned(h('span', { class: 'fc-button fc-state-default fc-corner-right sgyr-agenda-btn', role: 'button', tabindex: '0' },
      h('span', { class: 'fc-button-inner' }, h('span', { class: 'fc-button-content' }, 'Agenda'))));
    const go = () => toggleAgenda(root);
    agendaBtn.addEventListener('click', go);
    agendaBtn.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    right.append(agendaBtn);
    // Choosing a real view leaves the agenda.
    const leave = (e) => { if (agenda && e.target.closest('.fc-button') && !e.target.closest('.sgyr-agenda-btn')) toggleAgenda(root, false); };
    right.addEventListener('click', leave);
    extraStops.push(() => { right.removeEventListener('click', leave); if (agendaBtn) agendaBtn.remove(); agendaBtn = null; });
  }

  function extras(root) {
    if (SGYR.minimal()) return;
    if (!filterStyle) { filterStyle = owned(h('style', { id: 'sgyr-calf-style' })); document.head.append(filterStyle); }
    applyHidden();
    SGYR.safe('calendar filter', () => paintFilter(root));
    SGYR.safe('calendar heat', () => paintHeat(root));
    SGYR.safe('calendar card', () => bindCard(root));
    SGYR.safe('calendar agenda', () => addAgendaButton(root));
  }

  function stopExtras() {
    while (extraStops.length) SGYR.safe('calendar extras stop', extraStops.pop());
    if (filterBar) filterBar.remove();
    filterBar = null;
    if (filterStyle) filterStyle.remove();
    filterStyle = null;
    for (const el of heated) if (el.isConnected) restoreAttr(el, 'data-sgyr-heat');
    heated = new Set();
    if (agenda) agenda.remove();
    agenda = null;
  }

  let attachedRoot = null;

  function attach(root) {
    attachedRoot = root;
    buildSubjects();
    markToday(root);
    colourEvents(root);
    revealEarliest(root);
    if (!SGYR.minimal()) SGYR.safe('calendar days', () => markDays(root));
    loadExtras(root).catch(() => {});
    stopWatch = SGYR.observer.watch(root, { childList: true, subtree: true, characterData: true }, () => {
      markToday(root);
      colourEvents(root);
      revealEarliest(root);
      if (!SGYR.minimal()) SGYR.safe('calendar days', () => markDays(root));
      extras(root);
    }, { debounce: 60 });
  }

  /** School schedule changed (days off, Day number): relabel. */
  function refresh() {
    markedSig = ''; // the schedule changed: relabel even an unchanged view
    if (attachedRoot && attachedRoot.isConnected) SGYR.safe('calendar days', () => markDays(attachedRoot));
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    if (attachedRoot) { clearMarks(attachedRoot); restoreAttr(attachedRoot, 'data-sgyr-agenda'); }
    stopExtras();
    attachedRoot = null;
    markedSig = '';
    labelled = [];
    if (current && current.isConnected) restoreAttr(current, 'aria-current');
    current = null;
    for (const ev of tagged) if (ev.isConnected) restoreAttr(ev, 'data-sgyr-subject');
    tagged.clear();
  }

  SGYR.calendarPage = Object.freeze({ refresh });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'calendar',
    match: (p) => p.type === 'calendar',
    start,
    stop
  });
})();
