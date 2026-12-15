/*
 * Redesign for Schoology — Home dashboard.
 *
 * Source of truth: Schoology's own To-Do panel (#todo). Each item is a
 * `.upcoming-event` with a `data-start` Unix timestamp, a title link, a course
 * subtitle and a type icon. Nothing is invented: if #todo is missing the
 * dashboard is not rendered and the native panel stays.
 *
 * Renders (extension-owned, inserted at the top of #main-inner):
 *   - a header: date, greeting (the page's h1) and quick actions (all tabs);
 *   - "What's due" (activity tab only): summary tiles, an "Up next" callout and
 *     items grouped as Overdue / Due today / Due tomorrow / This week / Later,
 *     each with an icon + text status (never colour alone);
 * and a "Your courses" card in the right column from discovered courses.
 *
 * The native To-Do panel is hidden once "What's due" renders (no duplicate
 * lists); a disclosure button brings it back.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, text, patchAttr } = SGYR.dom;
  const T = SGYR.time;

  const UI_KEY = 'sgyrUi';
  const DONE_KEY = 'sgyrDoneItems';
  const BUCKETS = [
    { id: 'overdue', label: 'Overdue', tile: 'Overdue', icon: 'alert', tone: 'danger' },
    { id: 'today', label: 'Due today', tile: 'Due today', icon: 'clock', tone: 'warning' },
    { id: 'tomorrow', label: 'Due tomorrow', tile: 'Due tomorrow', icon: 'clock', tone: 'info' },
    { id: 'week', label: 'Later this week', tile: 'This week', icon: 'calendar', tone: 'neutral' },
    { id: 'later', label: 'Coming up', tile: 'Coming up', icon: 'calendar', tone: 'neutral' }
  ];

  let page = null;
  let dueFilter = 'all';   // which bucket the What's due list shows
  let hero = null;
  let dueSection = null;
  let coursesCard = null;
  let items = [];
  let doneItems = {};
  let directory = { courses: [] };
  let showOriginalTodo = false;
  let renderedAt = 0;
  let lastDueSig = '';
  const stops = [];

  const snoozed = (url) => !!(SGYR.features && SGYR.features.isSnoozed(url));

  async function loadDoneItems() {
    if (SGYR.features) await SGYR.features.ready();
    const saved = await SGYR.settingsStore.kv.get(DONE_KEY, {}).catch(() => ({}));
    const cutoff = Date.now() - 30 * T.DAY;
    const clean = {};
    let pruned = false;
    for (const [url, ts] of Object.entries(saved && typeof saved === 'object' ? saved : {})) {
      if (typeof ts === 'number' && ts >= cutoff) clean[url] = ts;
      else pruned = true;
    }
    doneItems = clean;
    if (pruned) SGYR.settingsStore.kv.set(DONE_KEY, clean).catch(() => {});
  }

  function toggleDone(url) {
    if (!url) return;
    const next = Object.assign({}, doneItems);
    if (next[url]) delete next[url];
    else next[url] = Date.now();
    doneItems = next;
    SGYR.settingsStore.kv.set(DONE_KEY, next).catch(() => {});
    renderDueSection();
  }

  function clearAllDone() {
    doneItems = {};
    SGYR.settingsStore.kv.set(DONE_KEY, {}).catch(() => {});
    renderDueSection();
  }

  /* ------------------------------------------------------------------ */
  /* Parsing                                                             */
  /* ------------------------------------------------------------------ */

  function kindOf(eventEl) {
    const iconEl = eventEl.querySelector(SGYR.sel.get('home.todoItemIcon'));
    const cls = iconEl ? String(iconEl.className) : '';
    const spoken = text(iconEl && iconEl.querySelector('.visually-hidden')).replace(/\.$/, '');
    if (/external-tool/.test(cls)) return { label: 'External tool', icon: 'link' };
    if (/discussion/.test(cls)) return { label: spoken || 'Discussion', icon: 'discussion' };
    if (/assessment|quiz|test/.test(cls)) return { label: spoken || 'Test or quiz', icon: 'fileText' };
    return { label: spoken || 'Assignment', icon: 'fileText' };
  }

  function parseItem(eventEl, section) {
    const link = eventEl.querySelector(SGYR.sel.get('home.todoItemLink'));
    if (!link) return null;
    const href = link.getAttribute('href') || '';
    const url = SGYR.dom.localPath(href) || link.href;
    const title = text(link);
    if (!title || !url) return null;
    let schoologyDue = '';
    let course = '';
    for (const sub of eventEl.querySelectorAll(SGYR.sel.get('home.todoItemSubtitle'))) {
      const value = text(sub);
      if (!value) continue;
      if (/^due\b/i.test(value) || /overdue/i.test(value)) schoologyDue = value;
      else course = value;
    }
    // Due time: Schoology's displayed text first ("Due Wednesday, December 2,
    // 2026 at 6:59 pm", or the overdue tooltip "This was due on …").
    // data-start is only a fallback — it is offset from the real due time.
    const statusTip = text(eventEl.querySelector(SGYR.sel.get('home.todoItemStatus')));
    let due = T.parseSchoologyDate(schoologyDue) || T.parseSchoologyDate(statusTip);
    if (!due) {
      const seconds = Number(eventEl.getAttribute('data-start'));
      due = Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000) : null;
    }
    const realm = eventEl.querySelector(SGYR.sel.get('home.todoItemRealm'));
    const realmLabel = realm ? realm.getAttribute('aria-label') || '' : '';
    if (!course && realmLabel) course = realmLabel.split(' : ')[0].trim();
    const realmSection = realmLabel.includes(' : ') ? realmLabel.split(' : ')[1].trim() : '';

    return {
      title,
      url,
      due,
      course,
      realmSection,
      schoologyDue,
      kind: kindOf(eventEl),
      section
    };
  }

  function bucketOf(item, now) {
    // Schoology's Overdue list goes stale when a teacher moves a due date
    // later (it showed "1 day overdue" for work due in 2 days). Trust the
    // real due date when we have one; Schoology's list only when we don't.
    if (item.section === 'overdue' && (!item.due || item.due.getTime() <= now.getTime())) return 'overdue';
    if (!item.due) return 'later';
    const diff = T.dayDiff(item.due, now);
    if (diff < 0) return 'overdue';
    if (diff === 0) return 'today';
    if (diff === 1) return 'tomorrow';
    if (diff <= 6) return 'week';
    return 'later';
  }

  function parseTodo(todo) {
    const now = SGYR.clock.now();
    const result = [];
    const sections = [
      ['overdue', todo.querySelector(SGYR.sel.get('home.overdueSection'))],
      ['upcoming', todo.querySelector(SGYR.sel.get('home.upcomingSection'))]
    ];
    // Schoology sometimes lists the same assignment under both Overdue and
    // Upcoming. Overdue is read first, so its classification wins.
    const seen = new Set();
    for (const [section, el] of sections) {
      if (!el) continue;
      for (const eventEl of el.querySelectorAll(SGYR.sel.get('home.todoItem'))) {
        const item = parseItem(eventEl, section);
        if (!item || seen.has(item.url)) continue;
        seen.add(item.url);
        item.bucket = bucketOf(item, now);
        result.push(item);
      }
    }
    result.sort((a, b) => (a.due ? a.due.getTime() : Infinity) - (b.due ? b.due.getTime() : Infinity));
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Labels                                                              */
  /* ------------------------------------------------------------------ */

  function dueLine(item) {
    if (!item.due) return item.schoologyDue || '';
    return T.formatDay(item.due) + ' · ' + T.formatTime(item.due);
  }

  function statusLabel(item, now) {
    switch (item.bucket) {
      case 'overdue': {
        // Schoology's own wording, e.g. "18 days overdue" or "Due earlier today".
        if (item.schoologyDue && !T.parseSchoologyDate(item.schoologyDue)) return item.schoologyDue.replace(/^./, (c) => c.toUpperCase());
        return item.due ? 'Was due ' + T.relativeDay(item.due, now) : 'Overdue';
      }
      case 'today':
        return 'Due today';
      case 'tomorrow':
        return 'Due tomorrow';
      default: {
        if (!item.due) return 'Upcoming';
        const days = T.dayDiff(item.due, now);
        return days <= 6 ? 'Due ' + new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(item.due) : 'Due in ' + days + ' days';
      }
    }
  }

  function bucketMeta(id) {
    return BUCKETS.find((b) => b.id === id) || BUCKETS[BUCKETS.length - 1];
  }

  function badge(item, now) {
    const meta = bucketMeta(item.bucket);
    const tone = meta.tone === 'neutral' ? '' : ' sgyr-badge--' + meta.tone;
    return h('span', { class: 'sgyr-badge' + tone }, icon(meta.icon, { size: 14 }), statusLabel(item, now));
  }

  function findCourse(item) {
    if (!item.course) return null;
    const name = item.course.toLowerCase();
    const matches = directory.courses.filter((c) => c.title.toLowerCase() === name);
    if (matches.length <= 1) return matches[0] || null;
    return matches.find((c) => c.section && item.realmSection.startsWith(c.section)) || null;
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function firstName() {
    const button = SGYR.sel.q('global.headerProfileButton', document, { optional: true });
    const name = text(button);
    if (!name || name.length > 60) return '';
    return name.split(' ')[0];
  }

  function dateLine(now) {
    const day = SGYR.schedule ? SGYR.schedule.dayOf(now) : null;
    const kind = day ? SGYR.schedule.kindOf(now) : 'regular';
    return T.formatLongDay(now) + (SGYR.schedule.dayLabel(day) ? ' · ' + SGYR.schedule.dayLabel(day) : '') + (kind !== 'regular' ? ' · ' + SGYR.schedule.KIND_LABEL[kind] : '');
  }

  /* ------------------------------------------------------------------ */
  /* Now / Next (rotation day + bell times, content/schedule.js)         */
  /* ------------------------------------------------------------------ */

  let nowStrip = null;
  let nowTimer = 0;
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

  function courseName(slot) {
    return slot && slot.course ? SGYR.courseNames.simplify(slot.course.title).name : '';
  }

  /** "Organic Chem" (or your own short name) for the agenda and "Next:". */
  function shortName(slot) {
    return slot && slot.course ? SGYR.courseNames.short(slot.course.title, slot.course.id) : '';
  }

  /**
   * The school day card:
   *   [ ring ]  title            |  TODAY · DAY 3                 (clock)
   *   12 min   Period 3 · …      |  7:30  ▍ Organic Chemistry   9:12 ▍ English 11
   *            Next: English 11  |  8:20  ▍ Study Hall  · now   …
   * Left: a ring counting down to the next bell. Right: the day as an
   * agenda, one single-line row per period, flowing down then across.
   * After school and on days off the agenda shows the next school day.
   */
  const fmtWeekday = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

  function ring(progress, big, small, iconName, slot) {
    const hue = slot && slot.course ? SGYR.courseNames.subjectForId(slot.course.id, slot.course.title) : null;
    return h('div', { class: 'sgyr-sday__ring', style: '--p:' + (progress || 0).toFixed(3), 'data-sgyr-subject': hue, 'aria-hidden': 'true' },
      iconName
        ? h('span', { class: 'sgyr-sday__ring-icon' }, icon(iconName, { size: 22 }))
        : h('span', { class: 'sgyr-sday__ring-num' }, big, h('small', null, small)));
  }

  /** 47 → ['47', 'min'];  95 → ['1:35', 'hr']. */
  function ringText(n) {
    const m = Math.max(0, n);
    return m < 60 ? [String(m), 'min'] : [Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'), 'hr'];
  }

  function heroBlock(ringEl, title, sub, foot, href) {
    return h('div', { class: 'sgyr-sday__hero' },
      ringEl,
      h('div', { class: 'sgyr-sday__hero-text' },
        href ? h('a', { class: 'sgyr-sday__title', href }, title) : h('span', { class: 'sgyr-sday__title' }, title),
        sub ? h('span', { class: 'sgyr-sday__sub' }, sub) : null,
        foot ? h('span', { class: 'sgyr-sday__foot' }, foot) : null));
  }

  function agendaRow(slot, state) {
    const S = SGYR.schedule;
    const name = shortName(slot) || slot.label;
    const kids = [
      h('span', { class: 'sgyr-sday__time' }, S.timeLabel(slot.start).replace(/\s?[AP]M$/i, '')),
      h('span', { class: 'sgyr-sday__name' }, name)
    ];
    const attrs = {
      class: 'sgyr-sday__row is-' + state + (slot.course ? '' : ' is-break'),
      title: (courseName(slot) || slot.label) + ' · ' + slot.label + ' · ' + S.timeLabel(slot.start) + ' – ' + S.timeLabel(slot.end),
      'data-sgyr-subject': slot.course ? SGYR.courseNames.subjectForId(slot.course.id, slot.course.title) : null
    };
    return h('li', null, slot.course ? h('a', Object.assign(attrs, { href: slot.course.url }), kids) : h('span', attrs, kids));
  }

  function renderNow() {
    if (!nowStrip || !SGYR.schedule) return;
    const S = SGYR.schedule;
    const now = SGYR.clock.now();
    const st = S.status(now);
    const dateEl = document.getElementById('sgyr-dash-date');
    if (dateEl) dateEl.textContent = dateLine(now);
    const nameOf = (slot) => (slot ? courseName(slot) || slot.label : '');
    const kindText = (kind) => (kind && kind !== 'regular' ? ' · ' + S.KIND_LABEL[kind] : '');
    let left;
    let heading = st.day ? ['Today', S.dayLabel(st.day)].filter(Boolean).join(' · ') + kindText(st.kind) : '';
    let slots = st.slots || [];
    let stateOf = (slot) => slot.state;
    switch (st.state) {
      case 'class': {
        const [big, small] = ringText(S.minutesUntil(st.now.end, now));
        left = heroBlock(ring(S.progress(st.now, now), big, small, null, st.now), nameOf(st.now),
          st.now.label + ' · ends ' + S.timeLabel(st.now.end),
          st.next ? 'Next: ' + (shortName(st.next) || st.next.label) : 'Last class today',
          st.now.course ? st.now.course.url : null);
        stateOf = (slot) => (slot === st.next ? 'next' : slot.state);
        break;
      }
      case 'before':
      case 'passing': {
        const [big, small] = ringText(S.minutesUntil(st.next.start, now));
        left = heroBlock(ring(0, big, small, null, st.next), nameOf(st.next),
          (st.state === 'before' ? 'First class' : st.next.label) + ' · starts ' + S.timeLabel(st.next.start),
          st.then ? 'Then: ' + (shortName(st.then) || st.then.label) : 'Last class today',
          st.next.course ? st.next.course.url : null);
        stateOf = (slot) => (slot === st.next ? 'next' : slot.state);
        break;
      }
      case 'setup':
        left = heroBlock(ring(0, '', '', 'clock'), 'No bell times yet', 'Add them to see your day here', null, null);
        slots = [];
        break;
      default: {
        const brk = SGYR.features ? SGYR.features.breakText(now) : '';
        const off = st.state === 'off';
        left = heroBlock(ring(off ? 0 : 1, '', '', off ? 'sun' : 'check'), off ? 'No school today' : 'School’s out',
          brk || (off ? 'Enjoy the day off' : 'Done for today'), null, null);
        slots = [];
        heading = '';
        const nd = st.nextDay;
        if (nd) {
          const classes = S.classesOn(nd.day);
          slots = S.bellsFor(nd.date).map((b) => ({ id: b.id, label: S.PERIOD_LABEL(b.id), course: classes.get(b.id) || null, start: b.start, end: b.end }));
          heading = [fmtWeekday.format(nd.date), S.dayLabel(nd.day)].filter(Boolean).join(' · ') + kindText(S.kindOf(nd.date));
          stateOf = () => 'future';
        }
      }
    }
    const scheduleBtn = h('button', { type: 'button', class: 'sgyr-sday__link', 'aria-label': 'School schedule', title: 'School schedule', on: { click: () => SGYR.scheduleUI && SGYR.scheduleUI.open() } }, icon('clock', { size: 15 }));
    const plan = h('div', { class: 'sgyr-sday__plan' },
      h('div', { class: 'sgyr-sday__plan-head' }, h('span', { class: 'sgyr-sday__heading' }, heading || 'Schedule'), scheduleBtn),
      slots.length
        ? h('ol', { class: 'sgyr-sday__list', 'aria-label': 'Periods', style: '--rows:' + Math.ceil(slots.length / (slots.length > 6 ? 2 : 1)) }, slots.map((slot) => agendaRow(slot, stateOf(slot))))
        : h('p', { class: 'sgyr-sday__empty' }, st.state === 'setup' ? 'Open the schedule to add bell times.' : 'Nothing scheduled.'));
    nowStrip.classList.toggle('is-class', st.state === 'class');
    nowStrip.replaceChildren(left, plan);
  }

  function startNow() {
    if (!SGYR.schedule || !hero || SGYR.minimal()) return;
    nowStrip = owned(h('section', { class: 'sgyr-card sgyr-sday', 'aria-label': 'Today’s classes', 'aria-live': 'off' }));
    hero.after(nowStrip);
    renderNow();
    SGYR.clock.onChange(() => {
      renderNow();
      // "Good evening, Alex" follows a pretend time too.
      const title = document.getElementById('sgyr-dash-title');
      if (title) title.textContent = T.greeting(SGYR.clock.now()) + title.textContent.replace(/^[^,]*/, '');
    });
    nowTimer = stopTick(nowTimer);
    // The shared ticker also catches up when the tab is shown again.
    nowTimer = SGYR.ticker.every((SGYR.lite() ? 60 : 30) * 1000, renderNow);
  }

  function renderHero() {
    const now = SGYR.clock.now();
    const name = firstName();
    // Search lives in the top bar (and Minimal's menu bar), not here.
    const title = h('h1', { id: 'sgyr-dash-title', class: 'sgyr-dash-hero__title' }, T.greeting(now) + (name ? ', ' + name : ''));
    // The phone-width header shows only an avatar: remember the name from
    // wider layouts and fall back to it.
    if (name) SGYR.settingsStore.kv.set('sgyrFirstName', name).catch(() => {});
    else SGYR.settingsStore.kv.get('sgyrFirstName', '').then((saved) => {
      if (saved && title.isConnected && !title.textContent.includes(',')) title.textContent = T.greeting(SGYR.clock.now()) + ', ' + saved;
    });
    if (!name) {
      // The React header may render after this page; add the name once it does.
      SGYR.observer.waitFor(SGYR.sel.get('global.headerProfileButton'), { timeout: 6000 }).then((button) => {
        const later = button ? firstName() : '';
        if (later && title.isConnected) title.textContent = T.greeting(SGYR.clock.now()) + ', ' + later;
      });
    }
    const el = owned(h('header', { id: 'sgyr-dash-hero', class: 'sgyr-dash-hero' },
      h('div', { class: 'sgyr-dash-hero__text' },
        h('p', { class: 'sgyr-eyebrow', id: 'sgyr-dash-date' }, dateLine(now)),
        title),
      h('div', { class: 'sgyr-dash-actions' },
        h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/calendar' }, icon('calendar', { size: 18 }), 'Calendar'),
        h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/grades/grades' }, icon('chart', { size: 18 }), 'Grades'))));
    return el;
  }

  /** Filter buttons for the What's due list: All, then each bucket with its count. */
  function renderFilters(groups, total) {
    const pick = (id) => () => { dueFilter = id; renderDueSection(); const b = dueSection && dueSection.querySelector('[data-filter="' + id + '"]'); if (b) b.focus({ preventScroll: true }); };
    const chip = (id, label, count, tone, iconName) => h('button', {
      type: 'button',
      class: 'sgyr-due-filter' + (tone ? ' is-' + tone : '') + (count ? '' : ' is-empty'),
      'data-filter': id,
      'aria-pressed': String(dueFilter === id),
      on: { click: pick(id) }
    }, iconName ? icon(iconName, { size: 14 }) : null, h('span', null, label), h('span', { class: 'sgyr-due-filter__n' }, String(count)));
    return h('div', { class: 'sgyr-due-filters', role: 'group', 'aria-label': 'Show' },
      chip('all', 'All', total, null, null),
      BUCKETS.map((b) => chip(b.id, b.tile, groups.get(b.id).length, groups.get(b.id).length && b.tone !== 'neutral' ? b.tone : null, b.icon)));
  }

  function courseNode(item) {
    if (!item.course) return null;
    const course = findCourse(item);
    const label = SGYR.courseNames.simplify(item.course).name;
    if (course) return h('a', { class: 'sgyr-task__course', href: course.url, title: item.course }, label);
    return h('span', { class: 'sgyr-task__course', title: item.course }, label);
  }

  function renderTask(item, now, isDone) {
    const dueText = dueLine(item);
    const time = item.due
      ? h('time', { datetime: item.due.toISOString(), class: 'sgyr-task__when' }, dueText)
      : h('span', { class: 'sgyr-task__when' }, dueText);
    if (item.schoologyDue) time.setAttribute('title', 'Schoology: ' + item.schoologyDue);
    const check = h('button', {
      type: 'button',
      class: 'sgyr-task__check',
      'aria-pressed': String(!!isDone),
      'aria-label': (isDone ? 'Restore ' : 'Mark ') + item.title + (isDone ? ' to active To-Do' : ' as done locally'),
      title: isDone ? 'Restore to To-Do' : 'Mark as done locally',
      on: { click: (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleDone(item.url);
      } }
    }, icon('check', { size: 13 }));
    const F = SGYR.features;
    const test = !!(F && F.isTest(item.title));
    const isSnoozed = !isDone && snoozed(item.url);
    const tools = F && !isDone ? h('div', { class: 'sgyr-task__tools' },
      estimateSelect(item),
      h('button', {
        type: 'button',
        class: 'sgyr-task__snooze' + (isSnoozed ? ' is-on' : ''),
        'aria-pressed': String(isSnoozed),
        title: isSnoozed ? 'Snoozed until ' + new Intl.DateTimeFormat(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(F.snoozedUntil(item.url))) + ' · click to bring back' : 'Snooze until tomorrow morning',
        'aria-label': (isSnoozed ? 'Bring back ' : 'Snooze ') + item.title,
        on: { click: (event) => { event.preventDefault(); F.snooze(item.url, isSnoozed ? 0 : F.nextMorning()); } }
      }, icon('clock', { size: 13 }), isSnoozed ? 'Snoozed' : 'Snooze')) : null;
    return h('li', { class: 'sgyr-task' + (isDone ? ' is-done' : '') + (test ? ' is-test' : '') + (isSnoozed ? ' is-snoozed' : ''), dataset: { state: item.bucket } },
      check,
      h('span', { class: 'sgyr-task__icon' }, icon(test ? 'target' : item.kind.icon, { size: 18 })),
      h('div', { class: 'sgyr-task__body' },
        h('a', { class: 'sgyr-task__title', href: item.url }, item.title),
        h('div', { class: 'sgyr-task__meta' },
          test ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null,
          courseNode(item),
          h('span', { class: 'sgyr-task__kind' }, item.kind.label),
          tools)),
      h('div', { class: 'sgyr-task__due' }, badge(item, now), time));
  }

  /** Time estimate picker: "Add time" or "≈ 45 m". */
  function estimateSelect(item) {
    const F = SGYR.features;
    const cur = F.estimate(item.url);
    const sel = h('select', { class: 'sgyr-s sgyr-task__est' + (cur ? ' is-set' : ''), 'aria-label': 'Time estimate for ' + item.title, title: 'How long it will take (saved on this device)' },
      h('option', { value: '0' }, cur ? 'No estimate' : 'Add time'),
      F.ESTIMATES.map((m) => h('option', { value: String(m), selected: m === cur ? true : null }, '≈ ' + F.minutesText(m))));
    if (cur && !F.ESTIMATES.includes(cur)) sel.append(h('option', { value: String(cur), selected: true }, '≈ ' + F.minutesText(cur)));
    sel.addEventListener('change', () => F.setEstimate(item.url, Number(sel.value)));
    return sel;
  }

  function renderDue() {
    const now = SGYR.clock.now();
    const activeItems = items.filter((item) => !doneItems[item.url] && !snoozed(item.url));
    const doneList = items.filter((item) => !!doneItems[item.url]);
    const snoozedList = items.filter((item) => !doneItems[item.url] && snoozed(item.url));
    const F = SGYR.features;
    const soonMins = F ? activeItems.filter((i) => ['overdue', 'today', 'tomorrow'].includes(i.bucket)).reduce((n, i) => n + F.estimate(i.url), 0) : 0;
    const groups = new Map(BUCKETS.map((b) => [b.id, []]));
    for (const item of activeItems) groups.get(item.bucket).push(item);

    const total = activeItems.length;
    // A filter whose bucket emptied falls back to All.
    if (dueFilter !== 'all' && !groups.get(dueFilter).length) dueFilter = 'all';

    const header = h('div', { class: 'sgyr-due__header' },
      h('div', null,
        h('h2', { id: 'sgyr-due-title', class: 'sgyr-section-title' }, 'What’s due'),
        h('p', { class: 'sgyr-due__source' }, soonMins ? 'About ' + F.minutesText(soonMins) + ' of work due by tomorrow' : 'From your Schoology To-Do list')),
      h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/home/assignments' }, 'All assignments', icon('arrowRight', { size: 16 })));

    const body = [];
    if (!total) {
      body.push(h('div', { class: 'sgyr-due__empty' },
        h('span', { class: 'sgyr-due__empty-icon' }, icon('checkCircle', { size: 28 })),
        h('p', { class: 'sgyr-due__empty-title' }, doneList.length ? 'All caught up locally' : 'You’re all caught up'),
        h('p', { class: 'sgyr-muted' }, doneList.length ? 'Everything in your Schoology To-Do list is checked off.' : 'Nothing is in your Schoology To-Do list right now.')));
    } else {
      for (const bucket of BUCKETS) {
        const list = groups.get(bucket.id);
        if (!list.length || (dueFilter !== 'all' && dueFilter !== bucket.id)) continue;
        const headingId = 'sgyr-due-' + bucket.id + '-title';
        body.push(h('section', { id: 'sgyr-due-' + bucket.id, class: 'sgyr-due__group', dataset: { bucket: bucket.id }, 'aria-labelledby': headingId, tabindex: '-1' },
          h('h3', { id: headingId, class: 'sgyr-due__group-title' },
            icon(bucket.icon, { size: 16 }),
            h('span', null, bucket.label),
            ' ',
            h('span', { class: 'sgyr-due__count' }, String(list.length), SGYR.dom.visuallyHidden(list.length === 1 ? ' item' : ' items'))),
          h('ul', { class: 'sgyr-task-list' }, list.map((item) => renderTask(item, now, false)))));
      }
    }

    if (snoozedList.length) {
      body.push(h('details', { class: 'sgyr-due__done sgyr-due__snoozed' },
        h('summary', { class: 'sgyr-due__done-summary' }, 'Snoozed (' + snoozedList.length + ')'),
        h('ul', { class: 'sgyr-task-list' }, snoozedList.map((item) => renderTask(item, now, false)))));
    }

    if (doneList.length) {
      body.push(h('details', { class: 'sgyr-due__done' },
        h('summary', { class: 'sgyr-due__done-summary' }, 'Checked off locally (' + doneList.length + ')'),
        h('div', { class: 'sgyr-due__done-head' },
          h('span', { class: 'sgyr-muted' }, 'Stored on this device only — Schoology isn’t changed.'),
          h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: clearAllDone } }, 'Clear all')),
        h('ul', { class: 'sgyr-task-list' }, doneList.map((item) => renderTask(item, now, true)))));
    }

    const toggle = h('button', {
      type: 'button',
      class: 'sgyr-disclosure',
      'aria-expanded': String(showOriginalTodo),
      'aria-controls': 'todo',
      on: { click: () => setOriginalTodo(!showOriginalTodo) }
    }, icon('chevronDown', { size: 16 }), showOriginalTodo ? 'Hide Schoology’s original To-Do panel' : 'Show Schoology’s original To-Do panel');

    return [
      h('section', { class: 'sgyr-card sgyr-due', 'aria-labelledby': 'sgyr-due-title' },
        header,
        total ? renderFilters(groups, total) : null,
        h('div', { class: 'sgyr-due__body' }, body),
        h('div', { class: 'sgyr-due__footer' }, toggle))
    ];
  }

  function setOriginalTodo(show) {
    showOriginalTodo = show;
    SGYR.appearance.setFlag('home-todo', show ? 'shown' : 'replaced');
    SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { homeShowOriginalTodo: show })));
    const button = dueSection && dueSection.querySelector('.sgyr-due__footer .sgyr-disclosure');
    if (button) {
      button.setAttribute('aria-expanded', String(show));
      button.lastChild.textContent = show ? 'Hide Schoology’s original To-Do panel' : 'Show Schoology’s original To-Do panel';
    }
    if (show) {
      const todo = SGYR.sel.q('home.todo', document, { optional: true });
      if (todo) todo.scrollIntoView({ block: 'nearest' });
    }
  }

  function renderDueSection() {
    if (!dueSection) return;
    const focusedId = document.activeElement && dueSection.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
    dueSection.replaceChildren(...renderDue());
    renderedAt = Date.now();
    if (focusedId) {
      const again = dueSection.querySelector('a[href="' + CSS.escape(focusedId) + '"]');
      if (again) again.focus({ preventScroll: true });
    }
  }

  function renderCoursesCard() {
    if (!coursesCard) return;
    // Identical title + section entries (e.g. one course per semester) are shown once.
    const seenCourse = new Set();
    const courses = SGYR.courseNames.sortCourses(directory.courses || []).filter((course) => {
      if (SGYR.courseNames.isHidden(course.id)) return false;
      const key = (course.title + '|' + (course.section || '')).toLowerCase();
      if (seenCourse.has(key)) return false;
      seenCourse.add(key);
      return true;
    });
    if (!courses.length) {
      coursesCard.hidden = true;
      return;
    }
    coursesCard.hidden = false;
    coursesCard.replaceChildren(
      h('h2', { id: 'sgyr-courses-title', class: 'sgyr-side-title' }, 'Your courses'),
      h('ul', { class: 'sgyr-course-links' }, courses.map((course) => {
        const shown = SGYR.courseNames.display(course.title, course.section, course.id);
        const meets = SGYR.schedule ? SGYR.schedule.meetsOn(SGYR.schedule.dayOf(SGYR.clock.now()), course.section, course.id) : null;
        return h('li', { class: meets === false ? 'is-offday' : null },
          h('a', { href: course.url },
            h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': SGYR.courseNames.subjectForId(course.id, course.title), 'aria-hidden': 'true' }),
            h('span', { class: 'sgyr-course-links__text' },
              h('span', { class: 'sgyr-course-links__title' }, shown.name),
              shown.meta ? h('span', { class: 'sgyr-course-links__section' }, shown.meta) : null)));
      })),
      h('a', { class: 'sgyr-side-more', href: '/courses' }, 'All courses', icon('arrowRight', { size: 14 })));
  }

  /* ------------------------------------------------------------------ */
  /* Lifecycle                                                           */
  /* ------------------------------------------------------------------ */

  function fixHeadings() {
    // The activity tab ships a second, visually hidden <h1>; our greeting is
    // the page's h1, so the hidden one becomes a level-2 heading.
    const hidden = SGYR.sel.q('home.hiddenFeedHeading', document, { optional: true });
    if (hidden) {
      patchAttr(hidden, 'role', 'heading');
      patchAttr(hidden, 'aria-level', '2');
    }
  }

  const DUE_CACHE_KEY = 'sgyrDueCache';

  let pendingTimer = 0;

  function refreshItems(todo, force) {
    const nextItems = parseTodo(todo);
    // Schoology's To-Do panel starts as an empty placeholder (#todo.hidden)
    // and is filled a moment later. Until then keep what's on screen (the
    // saved list, or nothing) rather than flash "all caught up"; a panel
    // that really is empty gets painted by the fallback below.
    if (!force && !nextItems.length && todo.classList.contains('hidden')) {
      if (!pendingTimer) {
        pendingTimer = setTimeout(() => { pendingTimer = 0; if (todo.isConnected && dueSection) refreshItems(todo, true); }, 3000);
        stops.push(() => { clearTimeout(pendingTimer); pendingTimer = 0; });
      }
      return;
    }
    clearTimeout(pendingTimer);
    pendingTimer = 0;
    const sig = nextItems.map((i) => i.url + '|' + i.bucket + '|' + i.schoologyDue).join('\n');
    SGYR.reads.note('todo', true, nextItems.length);
    // (An empty first read still paints once: "You’re all caught up".)
    if (sig === lastDueSig && dueSection && dueSection.firstChild) return;
    lastDueSig = sig;
    items = nextItems;
    renderDueSection();
    // Saved so the command palette can search assignments on every page.
    const cache = items.map((item) => ({
      title: item.title,
      url: item.url,
      course: item.course,
      due: item.due ? item.due.toISOString() : null,
      section: item.section,
      schoologyDue: item.schoologyDue,
      realmSection: item.realmSection,
      kind: item.kind
    }));
    SGYR.settingsStore.kv.set(DUE_CACHE_KEY, { savedAt: Date.now(), items: cache }).catch(() => {});
    if (SGYR.island) SGYR.island.dueSeen(cache);
  }

  /** The To-Do list saved on the last Home visit, as parsed items (for an instant first paint). */
  async function savedItems() {
    const cache = await SGYR.settingsStore.kv.get(DUE_CACHE_KEY, null).catch(() => null);
    if (!cache || !Array.isArray(cache.items) || Date.now() - cache.savedAt > 3 * T.DAY) return [];
    const now = SGYR.clock.now();
    return cache.items.map((raw) => {
      const item = Object.assign({}, raw, {
        due: raw.due ? new Date(raw.due) : null,
        realmSection: raw.realmSection || '',
        kind: raw.kind && raw.kind.icon ? raw.kind : { label: 'Assignment', icon: 'fileText' }
      });
      item.bucket = bucketOf(item, now);
      return item;
    }).filter((item) => item.bucket === 'overdue' || !item.due || item.due.getTime() > now.getTime());
  }

  function ensureDueSection() {
    if (dueSection) return;
    dueSection = owned(h('div', { id: 'sgyr-due', class: 'sgyr-dash-due' }));
    (nowStrip && nowStrip.isConnected ? nowStrip : hero).after(dueSection);
    SGYR.appearance.setFlag('home-todo', showOriginalTodo ? 'shown' : 'replaced');
  }

  async function startDue() {
    const [ui, saved] = await Promise.all([
      SGYR.settingsStore.kv.get(UI_KEY, {}),
      savedItems(),
      loadDoneItems()
    ]);
    showOriginalTodo = !!(ui && ui.homeShowOriginalTodo);
    // Schoology fills its To-Do panel a moment after the page loads: show
    // the list saved last visit now, and swap in the live one when it lands.
    if (saved.length && hero && hero.isConnected) {
      ensureDueSection();
      items = saved;
      renderDueSection();
      lastDueSig = null; // the live list always repaints, even when it matches
    }
    const todo = await SGYR.observer.waitFor(SGYR.sel.get('home.todo'), { timeout: 8000 });
    if (!todo || !hero || !hero.isConnected) {
      if (!todo) {
        SGYR.sel.report('home.todo', SGYR.sel.get('home.todo'));
        // Only a real home page counts: the hero exists but the To-Do panel doesn't.
        if (hero && hero.isConnected) SGYR.reads.note('todo', false, 0, 'No To-Do panel (#todo) on Home');
      }
      return;
    }
    ensureDueSection();
    refreshItems(todo);
    // Schoology fills the panel in two or three bursts within ~200 ms: one repaint.
    stops.push(SGYR.observer.watch(todo, { childList: true, subtree: true, characterData: true }, () => refreshItems(todo), { debounce: 150 }));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && Date.now() - renderedAt > 5 * 60 * 1000) refreshItems(todo);
    }, { signal: SGYR.session.signal });
  }


  /* Updates feed ----------------------------------------------------------- */
  /*
   * Schoology's Recent Activity, as compact cards (styles in home.css): a
   * course chip on the "posted to" link, text clamped to a few lines (click
   * to expand), small images, posts new since your last visit marked, and
   * filter buttons: All · New · each course or group with posts.
   * Attributes only (restored on stop); the filter bar is owned.
   */
  const SEEN_KEY = 'sgyrFeedSeen';
  let feedBar = null;
  let feedChips = null;
  let sortHome = null;    // where Schoology's "Most Recent" menu came from
  let feedFilter = 'all';
  let feedSeen = 0;

  function postsOf(list) {
    return Array.from(list.querySelectorAll(':scope > li[timestamp]'));
  }

  /** The "posted to" link: right after the arrow, before the post body. */
  function realmOf(li) {
    // green-arrow-right (course/group), school-arrow-right, arrow-right…
    return li.querySelector('.update-sentence-inner > span[class*="arrow-right"] + a:not(.show-more-link)');
  }

  function decoratePost(li) {
    if (li.hasAttribute('data-sgyr-post')) return;
    SGYR.dom.patchAttr(li, 'data-sgyr-post', '');
    const ts = Number(li.getAttribute('timestamp')) || 0;
    if (feedSeen && ts > feedSeen) SGYR.dom.patchAttr(li, 'data-sgyr-new', '');
    const realm = realmOf(li);
    if (realm) {
      const text = realm.textContent.trim();
      const name = SGYR.courseNames.simplify(text).name || text;
      SGYR.dom.patchAttr(li, 'data-sgyr-realm', name);
      if (!realm.querySelector('.sgyr-subject-chip')) {
        const course = SGYR.courseNames.findCourse ? SGYR.courseNames.findCourse(text) : null;
        const groupId = (/\/group\/(\d+)/.exec(realm.getAttribute('href') || '') || [])[1];
        const subject = course ? SGYR.courseNames.subjectForId(course.id, course.title)
          : groupId && SGYR.groupIcons ? SGYR.groupIcons.get(groupId, text) : 'group';
        realm.prepend(owned(h('span', { class: 'sgyr-subject-chip sgyr-post__chip', 'data-sgyr-subject': subject, 'aria-hidden': 'true' })));
      }
      SGYR.dom.patchAttr(realm, 'data-sgyr-realm-link', '');
    }
    // Long posts open in place (Schoology's own "Show More" still loads the rest).
    const body = li.querySelector('.update-body');
    if (body && !body.hasAttribute('data-sgyr-clamp')) {
      SGYR.dom.patchAttr(body, 'data-sgyr-clamp', '');
      body.addEventListener('click', (event) => {
        if (event.target.closest('a')) return;
        if (li.hasAttribute('data-sgyr-open')) SGYR.dom.restoreAttr(li, 'data-sgyr-open');
        else SGYR.dom.patchAttr(li, 'data-sgyr-open', '');
      }, { signal: SGYR.session.signal });
    }
  }

  function applyFeedFilter(list) {
    for (const li of postsOf(list)) {
      const show = feedFilter === 'all'
        || (feedFilter === 'new' ? li.hasAttribute('data-sgyr-new') : li.getAttribute('data-sgyr-realm') === feedFilter);
      if (show) SGYR.dom.restoreAttr(li, 'data-sgyr-hide');
      else SGYR.dom.patchAttr(li, 'data-sgyr-hide', '');
    }
  }

  function paintFeedBar(list) {
    if (!feedBar) return;
    const posts = postsOf(list);
    const counts = new Map();
    for (const li of posts) {
      const r = li.getAttribute('data-sgyr-realm');
      if (r) counts.set(r, (counts.get(r) || 0) + 1);
    }
    const fresh = posts.filter((li) => li.hasAttribute('data-sgyr-new')).length;
    if (feedFilter !== 'all' && feedFilter !== 'new' && !counts.has(feedFilter)) feedFilter = 'all';
    const chip = (id, label, n) => h('button', { type: 'button', class: 'sgyr-feed-filter' + (id === 'new' ? ' is-new' : ''), 'aria-pressed': String(feedFilter === id),
      on: { click: () => { feedFilter = id; applyFeedFilter(list); paintFeedBar(list); } } }, label, n !== undefined ? h('span', { class: 'sgyr-feed-filter__n' }, String(n)) : null);
    feedChips.replaceChildren(...[
      chip('all', 'All'),
      fresh ? chip('new', 'New', fresh) : null,
      ...Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).map(([name, n]) => chip(name, name, n))
    ].filter(Boolean));
  }

  function startFeed() {
    const list = document.querySelector('ul.s-edge-feed');
    if (!list) return;
    SGYR.settingsStore.kv.get(SEEN_KEY, 0).then((seen) => {
      if (!list.isConnected) return;
      feedSeen = Number(seen) || 0;
      // From the new-posts pop-out (content/features.js): show just the new ones.
      if (location.hash === '#sgyr-new') {
        feedFilter = 'new';
        history.replaceState(history.state, '', location.pathname + location.search);
      }
      const run = () => {
        for (const li of postsOf(list)) SGYR.safe('feed post', () => decoratePost(li));
        if (feedFilter === 'new' && !postsOf(list).some((li) => li.hasAttribute('data-sgyr-new'))) feedFilter = 'all';
        applyFeedFilter(list);
        paintFeedBar(list);
      };
      feedChips = h('div', { class: 'sgyr-feed-filters__chips' });
      feedBar = owned(h('div', { class: 'sgyr-feed-filters', role: 'group', 'aria-label': 'Show updates from' }, feedChips));
      (list.closest('.item-list') || list).before(feedBar);
      // Schoology's "Most Recent" menu joins the row, at its right end.
      const sort = document.getElementById('edge-filters');
      if (sort) { sortHome = { el: sort, parent: sort.parentNode, next: sort.nextSibling }; feedBar.append(sort); }
      run();
      // "More" loads more posts into the list.
      SGYR.observer.watch(list, { childList: true }, () => SGYR.safe('feed more', run));
      // Everything shown now counts as seen next visit.
      const newest = Math.max(0, ...postsOf(list).map((li) => Number(li.getAttribute('timestamp')) || 0));
      if (newest > feedSeen) SGYR.settingsStore.kv.set(SEEN_KEY, newest).catch(() => {});
    });
  }

  function stopFeed() {
    if (sortHome && sortHome.parent) sortHome.parent.insertBefore(sortHome.el, sortHome.next);
    sortHome = null;
    if (feedBar) feedBar.remove();
    feedBar = null;
    feedFilter = 'all';
  }

  function start(currentPage) {
    page = currentPage;
    const mainInner = SGYR.sel.q('global.mainInner');
    if (!mainInner) return;

    hero = renderHero();
    mainInner.prepend(hero);
    fixHeadings();
    SGYR.safe('now / next', startNow);

    SGYR.destinations.load().then((dir) => {
      directory = dir;
      if (dueSection) renderDueSection();
      renderCoursesCard();
      renderNow();
    });
    // Snoozes and time estimates redraw the due list.
    if (SGYR.features) stops.push(SGYR.features.onChange((k) => { if ((k === 'snooze' || k === 'est') && dueSection) renderDueSection(); }));
    stops.push(SGYR.destinations.onUpdate((dir) => {
      directory = dir;
      if (dueSection) renderDueSection();
      renderCoursesCard();
      renderNow();
    }));

    const rightInner = SGYR.sel.q('global.rightColumnInner', document, { optional: true });
    if (rightInner) {
      coursesCard = owned(h('section', { class: 'sgyr-side-card sgyr-courses-card', 'aria-labelledby': 'sgyr-courses-title', hidden: true }));
      rightInner.append(coursesCard);
      SGYR.destinations.ensureFresh();
    }

    if (page.sub === 'activity') { startDue(); SGYR.safe('feed', startFeed); }
  }

  function stop() {
    stopFeed();
    while (stops.length) stops.pop()();
    nowTimer = stopTick(nowTimer);
    for (const el of [hero, dueSection, coursesCard, nowStrip]) if (el) el.remove();
    nowStrip = null;
    hero = null;
    dueSection = null;
    coursesCard = null;
    items = [];
    lastDueSig = '';
    SGYR.appearance.setFlag('home-todo', null);
    const hidden = SGYR.sel.q('home.hiddenFeedHeading', document, { optional: true });
    if (hidden) {
      SGYR.dom.restoreAttr(hidden, 'role');
      SGYR.dom.restoreAttr(hidden, 'aria-level');
    }
  }

  /** Items for the command palette's "Due soon" group (current page only). */
  function toTask(item, now) {
    return { title: item.title, url: item.url, course: item.course ? SGYR.courseNames.simplify(item.course).name : '', state: item.bucket, bucket: item.bucket, due: item.due || null, statusLabel: statusLabel(item, now) };
  }

  const RANK = { today: 0, tomorrow: 1, overdue: 2, week: 3, later: 4 };

  /** To-Do items, most urgent first. limit defaults to 5. */
  function dueSoon(limit) {
    if (!items.length) return [];
    const now = SGYR.clock.now();
    return items
      .filter((item) => !doneItems[item.url] && !snoozed(item.url))
      .slice()
      .sort((a, b) => RANK[a.bucket] - RANK[b.bucket])
      .slice(0, limit || 5)
      .map((item) => toTask(item, now));
  }

  /** The To-Do list saved on the last home visit (for pages other than home). */
  async function cachedDue() {
    const [cache] = await Promise.all([
      SGYR.settingsStore.kv.get(DUE_CACHE_KEY, null),
      loadDoneItems()
    ]);
    if (!cache || !Array.isArray(cache.items) || Date.now() - cache.savedAt > 7 * 24 * 3600 * 1000) return [];
    const now = SGYR.clock.now();
    return cache.items
      .filter((raw) => !doneItems[raw.url] && !snoozed(raw.url))
      .map((raw) => {
        const item = Object.assign({}, raw, { due: raw.due ? new Date(raw.due) : null });
        item.bucket = bucketOf(item, now);
        return item;
      })
      // Past-due work a week or more old is still overdue; anything else
      // that has passed was probably submitted since.
      .filter((item) => item.bucket === 'overdue' || !item.due || item.due.getTime() > now.getTime())
      .sort((a, b) => RANK[a.bucket] - RANK[b.bucket])
      .map((item) => toTask(item, now));
  }

  SGYR.homePage = Object.freeze({ dueSoon, cachedDue, parseTodo, bucketOf, refreshNow: () => renderNow() });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'home',
    match: (p) => p.type === 'home',
    start,
    stop
  });
})();
