/*
 * Schoology Redesign — Home dashboard.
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

  async function loadDoneItems() {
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
    const now = new Date();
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
    return T.formatLongDay(now) + (day ? ' · Day ' + day : '') + (kind !== 'regular' ? ' · ' + SGYR.schedule.KIND_LABEL[kind] : '');
  }

  /* ------------------------------------------------------------------ */
  /* Now / Next (rotation day + bell times, content/schedule.js)         */
  /* ------------------------------------------------------------------ */

  let nowStrip = null;
  let nowTimer = 0;

  function minutesText(n) {
    if (n <= 0) return 'now';
    if (n < 60) return n + ' min';
    const hrs = Math.floor(n / 60);
    const min = n % 60;
    return hrs + ' hr' + (min ? ' ' + min + ' min' : '');
  }

  function courseName(slot) {
    return slot && slot.course ? SGYR.courseNames.simplify(slot.course.title).name : '';
  }

  function slotChip(slot) {
    return slot.course
      ? h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': SGYR.courseNames.subjectForId(slot.course.id, slot.course.title), 'aria-hidden': 'true' })
      : h('span', { class: 'sgyr-now__dot', 'aria-hidden': 'true' }, icon('clock', { size: 18 }));
  }

  /** One card: label, the class (linked to its course) and a footer line. */
  function nowCard(opts) {
    const S = SGYR.schedule;
    const slot = opts.slot;
    const name = courseName(slot) || (slot ? slot.label : '');
    const title = slot && slot.course
      ? h('a', { class: 'sgyr-now__name', href: slot.course.url }, name)
      : h('span', { class: 'sgyr-now__name' }, name || opts.title || '');
    const meta = slot ? [slot.course ? slot.label : '', S.timeLabel(slot.start) + ' – ' + S.timeLabel(slot.end)].filter(Boolean).join(' · ') : (opts.meta || '');
    const card = h('div', { class: 'sgyr-now__card' + (opts.current ? ' is-now' : '') },
      h('span', { class: 'sgyr-now__label' }, opts.label),
      h('div', { class: 'sgyr-now__body' },
        slot ? slotChip(slot) : h('span', { class: 'sgyr-now__dot', 'aria-hidden': 'true' }, icon(opts.icon || 'calendar', { size: 18 })),
        h('div', { class: 'sgyr-now__text' }, title, meta ? h('span', { class: 'sgyr-now__meta' }, meta) : null)),
      opts.progress !== undefined
        ? h('div', { class: 'sgyr-now__progress', role: 'progressbar', 'aria-label': 'Class progress', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.round(opts.progress * 100)) },
          h('span', { style: 'width:' + (opts.progress * 100).toFixed(1) + '%' }))
        : null,
      opts.foot ? h('span', { class: 'sgyr-now__foot' }, opts.foot) : null,
      opts.action || null);
    return card;
  }

  /** Today's periods as a row of segments: past, now, still to come. */
  function timeline(slots, highlight) {
    if (!slots || !slots.length) return null;
    const S = SGYR.schedule;
    return h('ol', { class: 'sgyr-now__timeline', 'aria-label': 'Today’s classes' },
      slots.map((slot) => {
        const name = courseName(slot);
        const state = slot === highlight && slot.state === 'future' ? 'next' : slot.state;
        return h('li', {
          class: 'sgyr-now__seg is-' + state,
          title: [slot.label, name, S.timeLabel(slot.start) + ' – ' + S.timeLabel(slot.end)].filter(Boolean).join(' · '),
          'data-sgyr-subject': slot.course ? SGYR.courseNames.subjectForId(slot.course.id, slot.course.title) : null
        },
        h('span', { class: 'sgyr-now__seg-id' }, slot.id === 'LL' ? 'L&L' : slot.id),
        h('span', { class: 'sgyr-visually-hidden' }, ' ' + (name || slot.label) + ', ' + S.timeLabel(slot.start) + (state === 'now' ? ', now' : state === 'past' ? ', done' : '')));
      }));
  }

  function renderNow() {
    if (!nowStrip || !SGYR.schedule) return;
    const S = SGYR.schedule;
    const now = new Date();
    const st = S.status(now);
    const dateEl = document.getElementById('sgyr-dash-date');
    if (dateEl) dateEl.textContent = dateLine(now);
    const weekday = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d);
    const setup = h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-now__action', on: { click: () => SGYR.scheduleUI && SGYR.scheduleUI.open() } }, icon('clock', { size: 16 }), 'School schedule');
    const cards = [];
    let highlight = null;
    switch (st.state) {
      case 'class':
        cards.push(nowCard({ label: 'Now', slot: st.now, current: true, progress: S.progress(st.now, now), foot: minutesText(S.minutesUntil(st.now.end, now)) + ' left' }));
        cards.push(st.next
          ? nowCard({ label: 'Next', slot: st.next, foot: 'Starts in ' + minutesText(S.minutesUntil(st.next.start, now)) })
          : nowCard({ label: 'Next', title: 'Last class of the day', meta: 'School’s out at ' + S.timeLabel(st.now.end), icon: 'check' }));
        highlight = st.next;
        break;
      case 'passing':
      case 'before':
        cards.push(nowCard({ label: st.state === 'before' ? 'First class' : 'Next', slot: st.next, current: true, foot: 'Starts in ' + minutesText(S.minutesUntil(st.next.start, now)) }));
        cards.push(st.then
          ? nowCard({ label: 'After that', slot: st.then })
          : nowCard({ label: 'After that', title: 'School’s out', icon: 'check' }));
        highlight = st.next;
        break;
      case 'setup':
        cards.push(nowCard({ label: 'Day ' + st.day, title: 'No bell times yet', meta: 'Add them to see your current and next class.', icon: 'clock', action: setup }));
        break;
      case 'off':
      case 'after':
      default: {
        const nd = st.nextDay;
        cards.push(nowCard({ label: st.state === 'off' ? 'Today' : 'Done for today', title: st.state === 'off' ? 'No school today' : 'School’s out', meta: st.state === 'off' ? 'The day count is paused.' : 'All classes are over.', icon: st.state === 'off' ? 'sun' : 'check' }));
        if (nd) {
          const first = (() => {
            const classes = S.classesOn(nd.day);
            const bells = S.bellsFor(nd.date);
            const b = bells[0];
            return b ? { id: b.id, label: S.PERIOD_LABEL(b.id), course: classes.get(b.id) || null, start: b.start, end: b.end } : null;
          })();
          cards.push(first
            ? nowCard({ label: weekday(nd.date) + ' · Day ' + nd.day, slot: first, foot: 'First class' })
            : nowCard({ label: 'Next school day', title: weekday(nd.date) + ' · Day ' + nd.day, icon: 'calendar' }));
        }
      }
    }
    nowStrip.classList.toggle('is-single', cards.length === 1);
    const showLine = st.slots && !['after', 'off', 'setup'].includes(st.state);
    nowStrip.replaceChildren(...cards.concat(showLine ? [timeline(st.slots, highlight)] : []).filter(Boolean));
  }

  function startNow() {
    if (!SGYR.schedule || !hero || SGYR.minimal()) return;
    nowStrip = owned(h('section', { class: 'sgyr-now', 'aria-label': 'Now and next class', 'aria-live': 'off' }));
    hero.after(nowStrip);
    renderNow();
    clearInterval(nowTimer);
    nowTimer = setInterval(() => { if (!document.hidden) renderNow(); }, (SGYR.lite() ? 60 : 30) * 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) renderNow();
    }, { signal: SGYR.session.signal });
  }

  function renderHero() {
    const now = new Date();
    const name = firstName();
    const settings = SGYR.state.settings;
    const paletteCombo = settings && settings.shortcutsEnabled ? settings.shortcuts.palette : '';
    const sc = SGYR.settingsStore.shortcuts;

    const jump = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-dash-jump',
      on: { click: () => SGYR.palette.open() }
    }, icon('search', { size: 18 }), h('span', null, 'Jump to…'));
    if (paletteCombo) {
      jump.append(h('span', { class: 'sgyr-dash-jump__keys', 'aria-hidden': 'true' }, sc.comboKeys(paletteCombo).map((k) => h('kbd', { class: 'sgyr-kbd' }, k))));
      jump.setAttribute('aria-keyshortcuts', sc.comboAria(paletteCombo));
    }

    const title = h('h1', { id: 'sgyr-dash-title', class: 'sgyr-dash-hero__title' }, T.greeting(now) + (name ? ', ' + name : ''));
    // The phone-width header shows only an avatar: remember the name from
    // wider layouts and fall back to it.
    if (name) SGYR.settingsStore.kv.set('sgyrFirstName', name).catch(() => {});
    else SGYR.settingsStore.kv.get('sgyrFirstName', '').then((saved) => {
      if (saved && title.isConnected && !title.textContent.includes(',')) title.textContent = T.greeting(new Date()) + ', ' + saved;
    });
    if (!name) {
      // The React header may render after this page; add the name once it does.
      SGYR.observer.waitFor(SGYR.sel.get('global.headerProfileButton'), { timeout: 6000 }).then((button) => {
        const later = button ? firstName() : '';
        if (later && title.isConnected) title.textContent = T.greeting(new Date()) + ', ' + later;
      });
    }
    const el = owned(h('header', { id: 'sgyr-dash-hero', class: 'sgyr-dash-hero' },
      h('div', { class: 'sgyr-dash-hero__text' },
        h('p', { class: 'sgyr-eyebrow', id: 'sgyr-dash-date' }, dateLine(now)),
        title),
      h('div', { class: 'sgyr-dash-actions' },
        jump,
        h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/calendar' }, icon('calendar', { size: 18 }), 'Calendar'),
        h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/grades/grades' }, icon('chart', { size: 18 }), 'Grades'))));
    return el;
  }

  function renderTiles(groups) {
    return h('ul', { class: 'sgyr-dash-stats', 'aria-label': 'Summary of your To-Do list' },
      BUCKETS.map((bucket) => {
        const count = groups.get(bucket.id).length;
        const inner = [
          h('span', { class: 'sgyr-stat__top' }, icon(bucket.icon, { size: 16 }), h('span', { class: 'sgyr-stat__label' }, bucket.tile)),
          h('span', { class: 'sgyr-stat__count' }, String(count))
        ];
        const cls = 'sgyr-stat' + (count && bucket.tone !== 'neutral' ? ' sgyr-stat--' + bucket.tone : '') + (count ? '' : ' sgyr-stat--empty');
        const body = count
          ? h('a', { class: cls, href: '#sgyr-due-' + bucket.id, 'aria-label': count + ' ' + bucket.tile.toLowerCase() }, inner)
          : h('div', { class: cls, 'aria-label': 'None ' + bucket.tile.toLowerCase() }, inner);
        return h('li', null, body);
      }));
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
    return h('li', { class: 'sgyr-task' + (isDone ? ' is-done' : ''), dataset: { state: item.bucket } },
      check,
      h('span', { class: 'sgyr-task__icon' }, icon(item.kind.icon, { size: 18 })),
      h('div', { class: 'sgyr-task__body' },
        h('a', { class: 'sgyr-task__title', href: item.url }, item.title),
        h('div', { class: 'sgyr-task__meta' },
          courseNode(item),
          h('span', { class: 'sgyr-task__kind' }, item.kind.label))),
      h('div', { class: 'sgyr-task__due' }, badge(item, now), time));
  }

  function renderNext(next, now) {
    if (!next) return null;
    const when = next.due ? statusLabel(next, now) + ' at ' + T.formatTime(next.due) : statusLabel(next, now);
    return h('div', { class: 'sgyr-next', role: 'group', 'aria-labelledby': 'sgyr-next-label' },
      h('span', { class: 'sgyr-next__icon' }, icon('target', { size: 20 })),
      h('div', { class: 'sgyr-next__body' },
        h('p', { id: 'sgyr-next-label', class: 'sgyr-eyebrow' }, 'Up next'),
        h('p', { class: 'sgyr-next__title' }, next.title),
        h('p', { class: 'sgyr-next__meta' }, [next.course ? SGYR.courseNames.simplify(next.course).name : '', when].filter(Boolean).join(' · '))),
      h('a', { class: 'sgyr-button sgyr-button--primary sgyr-next__open', href: next.url, 'aria-label': 'Open ' + next.title }, 'Open', icon('arrowRight', { size: 16 })));
  }

  function renderDue() {
    const now = new Date();
    const activeItems = items.filter((item) => !doneItems[item.url]);
    const doneList = items.filter((item) => !!doneItems[item.url]);
    const groups = new Map(BUCKETS.map((b) => [b.id, []]));
    for (const item of activeItems) groups.get(item.bucket).push(item);

    const total = activeItems.length;
    const next = activeItems.find((item) => item.bucket !== 'overdue') || null;

    const header = h('div', { class: 'sgyr-due__header' },
      h('div', null,
        h('h2', { id: 'sgyr-due-title', class: 'sgyr-section-title' }, 'What’s due'),
        h('p', { class: 'sgyr-due__source' }, 'From your Schoology To-Do list')),
      h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/home/assignments' }, 'All assignments', icon('arrowRight', { size: 16 })));

    const body = [];
    if (!total) {
      body.push(h('div', { class: 'sgyr-due__empty' },
        h('span', { class: 'sgyr-due__empty-icon' }, icon('checkCircle', { size: 28 })),
        h('p', { class: 'sgyr-due__empty-title' }, doneList.length ? 'All caught up locally' : 'You’re all caught up'),
        h('p', { class: 'sgyr-muted' }, doneList.length ? 'Everything in your Schoology To-Do list is checked off.' : 'Nothing is in your Schoology To-Do list right now.')));
    } else {
      body.push(renderNext(next, now));
      for (const bucket of BUCKETS) {
        const list = groups.get(bucket.id);
        if (!list.length) continue;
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
      renderTiles(groups),
      h('section', { class: 'sgyr-card sgyr-due', 'aria-labelledby': 'sgyr-due-title' },
        header,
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
        const meets = SGYR.schedule ? SGYR.schedule.meetsOn(SGYR.schedule.dayOf(new Date()), course.section, course.id) : null;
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
    const now = new Date();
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

    if (page.sub === 'activity') startDue();
  }

  function stop() {
    while (stops.length) stops.pop()();
    clearInterval(nowTimer);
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
    const now = new Date();
    return items
      .filter((item) => !doneItems[item.url])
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
    const now = new Date();
    return cache.items
      .filter((raw) => !doneItems[raw.url])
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
