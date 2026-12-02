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
  let directory = { courses: [] };
  let showOriginalTodo = false;
  let renderedAt = 0;
  const stops = [];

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
    if (item.section === 'overdue') return 'overdue';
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
    if (!name) {
      // The React header may render after this page; add the name once it does.
      SGYR.observer.waitFor(SGYR.sel.get('global.headerProfileButton'), { timeout: 6000 }).then((button) => {
        const later = button ? firstName() : '';
        if (later && title.isConnected) title.textContent = T.greeting(new Date()) + ', ' + later;
      });
    }
    const el = owned(h('header', { id: 'sgyr-dash-hero', class: 'sgyr-dash-hero' },
      h('div', { class: 'sgyr-dash-hero__text' },
        h('p', { class: 'sgyr-eyebrow' }, T.formatLongDay(now)),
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

  function renderTask(item, now) {
    const dueText = dueLine(item);
    const time = item.due
      ? h('time', { datetime: item.due.toISOString(), class: 'sgyr-task__when' }, dueText)
      : h('span', { class: 'sgyr-task__when' }, dueText);
    if (item.schoologyDue) time.setAttribute('title', 'Schoology: ' + item.schoologyDue);
    return h('li', { class: 'sgyr-task', dataset: { state: item.bucket } },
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
    const groups = new Map(BUCKETS.map((b) => [b.id, []]));
    for (const item of items) groups.get(item.bucket).push(item);

    const total = items.length;
    const next = items.find((item) => item.bucket !== 'overdue') || null;

    const header = h('div', { class: 'sgyr-due__header' },
      h('div', null,
        h('h2', { id: 'sgyr-due-title', class: 'sgyr-section-title' }, 'What’s due'),
        h('p', { class: 'sgyr-due__source' }, 'From your Schoology To-Do list')),
      h('a', { class: 'sgyr-button sgyr-button--ghost', href: '/home/assignments' }, 'All assignments', icon('arrowRight', { size: 16 })));

    const body = [];
    if (!total) {
      body.push(h('div', { class: 'sgyr-due__empty' },
        h('span', { class: 'sgyr-due__empty-icon' }, icon('checkCircle', { size: 28 })),
        h('p', { class: 'sgyr-due__empty-title' }, 'You’re all caught up'),
        h('p', { class: 'sgyr-muted' }, 'Nothing is in your Schoology To-Do list right now.')));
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
          h('ul', { class: 'sgyr-task-list' }, list.map((item) => renderTask(item, now)))));
      }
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
        return h('li', null,
          h('a', { href: course.url, title: course.title + (course.section ? ': ' + course.section : '') },
            h('span', { class: 'sgyr-course-links__dot', 'aria-hidden': 'true' }),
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

  function refreshItems(todo) {
    items = parseTodo(todo);
    renderDueSection();
  }

  async function startDue() {
    const todo = await SGYR.observer.waitFor(SGYR.sel.get('home.todo'), { timeout: 8000 });
    if (!todo || !hero || !hero.isConnected) {
      if (!todo) SGYR.sel.report('home.todo', SGYR.sel.get('home.todo'));
      return;
    }
    const ui = await SGYR.settingsStore.kv.get(UI_KEY, {});
    showOriginalTodo = !!(ui && ui.homeShowOriginalTodo);
    dueSection = owned(h('div', { id: 'sgyr-due', class: 'sgyr-dash-due' }));
    hero.after(dueSection);
    refreshItems(todo);
    SGYR.appearance.setFlag('home-todo', showOriginalTodo ? 'shown' : 'replaced');
    stops.push(SGYR.observer.watch(todo, { childList: true, subtree: true, characterData: true }, () => refreshItems(todo), { debounce: 200 }));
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

    SGYR.destinations.load().then((dir) => {
      directory = dir;
      if (dueSection) renderDueSection();
      renderCoursesCard();
    });
    stops.push(SGYR.destinations.onUpdate((dir) => {
      directory = dir;
      if (dueSection) renderDueSection();
      renderCoursesCard();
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
    for (const el of [hero, dueSection, coursesCard]) if (el) el.remove();
    hero = null;
    dueSection = null;
    coursesCard = null;
    items = [];
    SGYR.appearance.setFlag('home-todo', null);
    const hidden = SGYR.sel.q('home.hiddenFeedHeading', document, { optional: true });
    if (hidden) {
      SGYR.dom.restoreAttr(hidden, 'role');
      SGYR.dom.restoreAttr(hidden, 'aria-level');
    }
  }

  /** Items for the command palette's "Due soon" group (current page only). */
  function dueSoon() {
    if (!items.length) return [];
    const now = new Date();
    const rank = { today: 0, tomorrow: 1, overdue: 2, week: 3, later: 4 };
    return items
      .slice()
      .sort((a, b) => rank[a.bucket] - rank[b.bucket])
      .slice(0, 5)
      .map((item) => ({ title: item.title, url: item.url, course: item.course ? SGYR.courseNames.simplify(item.course).name : '', state: item.bucket, statusLabel: statusLabel(item, now) }));
  }

  SGYR.homePage = Object.freeze({ dueSoon, parseTodo, bucketOf });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'home',
    match: (p) => p.type === 'home',
    start,
    stop
  });
})();
