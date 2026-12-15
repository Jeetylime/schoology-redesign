/*
 * Redesign for Schoology — compact Courses and Groups menus.
 *
 * Schoology's header Courses / Groups buttons open full-width panels of
 * picture cards. Clicks on them are caught (capture phase on window, before
 * React's handlers, like the Search button in navigation.js) and open a small
 * panel styled like the account menu instead:
 *
 *   Courses  Today (in period order, Now / Next marked) and Other days, a
 *            filter, Customize courses and All courses.
 *   Groups   your groups with their logos, and All groups.
 *   Grades   Grade Report and Mastery (Schoology's own two links).
 *
 * "Schoology's menu" in each panel opens the original once (bypass), and
 * header-menus.js still styles that one. Data: the course directory
 * (destinations.js) and /iapi2/site-navigation/groups — the feed Schoology's
 * own Groups menu uses (kv 'sgyrGroups' keeps the last copy).
 *
 * The panel lives in <body>, outside the React tree. The buttons only get
 * aria-expanded / aria-controls / data-sgyr-nav, restored on close and stop.
 *
 * Keyboard: Enter / Space on the button opens it (focus goes to the filter or
 * first row); ↑ ↓ Home End move between rows; typing filters; Escape clears
 * the filter, then closes and returns focus to the button.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.navMenus) return;

  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;
  const GROUPS_KEY = 'sgyrGroups';
  const LABEL = { courses: 'Courses', groups: 'Groups', grades: 'Grades' };

  let panel = null;
  let openKind = '';
  let trigger = null;
  let bypass = false;
  let closingTimer = 0;
  let groupsCache = null;
  const built = {}; // lite: kind → { el, at } kept for a minute after closing
  const marked = new Set(); // buttons given data-sgyr-nav

  /* Buttons ----------------------------------------------------------------- */

  function navList() {
    return document.querySelector('#header nav[aria-label="Header Navigation"] > ul:first-of-type');
  }

  /** Schoology's Courses / Groups / Grades buttons, found by their text. */
  function buttons() {
    const list = navList();
    const all = list ? Array.from(list.querySelectorAll('button')) : [];
    const find = (re) => all.find((b) => re.test(b.textContent.trim())) || null;
    return { courses: find(/^Courses\b/i), groups: find(/^Groups\b/i), grades: find(/^Grades\b/i) };
  }

  /** Tag the header's nav items so CSS can mark the section you're in. */
  function markButtons() {
    const b = buttons();
    for (const [kind, el] of Object.entries(b)) {
      if (el && el.getAttribute('data-sgyr-nav') !== kind) { patchAttr(el, 'data-sgyr-nav', kind); marked.add(el); }
    }
    const resources = document.querySelector('#header nav[aria-label="Header Navigation"] a[href="/resources"]');
    if (resources && resources.getAttribute('data-sgyr-nav') !== 'resources') { patchAttr(resources, 'data-sgyr-nav', 'resources'); marked.add(resources); }
  }

  function kindOf(button) {
    const b = buttons();
    return button === b.courses ? 'courses' : button === b.groups ? 'groups' : button === b.grades ? 'grades' : '';
  }

  /* Courses ----------------------------------------------------------------- */

  function courseRows() {
    const C = SGYR.courseNames;
    const S = SGYR.schedule;
    const dir = SGYR.destinations.snapshot();
    const now = new Date();
    const day = S ? S.dayOf(now) : null;
    const status = S && day ? S.status(now) : null;
    const slotOf = new Map();
    for (const slot of (status && status.slots) || []) if (slot.course) slotOf.set(String(slot.course.id), slot);
    const seen = new Set();
    const rows = [];
    for (const course of C.sortCourses((dir && dir.courses) || [])) {
      const shown = C.display(course.title, course.section, course.id);
      if (shown.hidden) continue;
      // Sections of one class with the same label are listed once.
      const label = shown.name + '|' + shown.meta;
      if (seen.has(label)) continue;
      seen.add(label);
      const id = String(course.id);
      const slot = slotOf.get(id) || null;
      const meets = S && day ? S.meetsOn(day, course.section, id) : null;
      let when = '';
      let tone = '';
      if (slot && status.now && status.now.id === slot.id) {
        when = 'Now · ' + Math.max(0, S.minutesUntil(slot.end, now)) + ' min left';
        tone = 'now';
      } else if (slot && status.next && status.next.id === slot.id) {
        when = 'Next · ' + S.timeLabel(slot.start);
        tone = 'next';
      } else if (slot && slot.state === 'future') {
        when = S.timeLabel(slot.start);
      } else if (slot && slot.state === 'past') {
        // Already over today: faded, no label.
        tone = 'past';
      }
      rows.push({ id, name: shown.name, meta: shown.meta, url: course.url || '/course/' + id + '/materials', subject: C.subjectForId(id, course.title), today: !!slot || meets === true, start: slot ? slot.start : '', when, tone, sort: shown.sort });
    }
    return { rows, day };
  }

  function courseRow(r) {
    return h('li', null, h('a', {
      class: 'sgyr-am__item sgyr-nm__row' + (r.today ? '' : ' is-other') + (r.tone ? ' is-' + r.tone : ''),
      href: r.url,
      'data-filter': (r.name + ' ' + r.meta).toLowerCase()
    },
    h('span', { class: 'sgyr-am__icon sgyr-subject-chip', 'data-sgyr-subject': r.subject, 'aria-hidden': 'true' }),
    h('span', { class: 'sgyr-am__label' },
      h('span', { class: 'sgyr-am__label-text' }, r.name),
      r.meta ? h('span', { class: 'sgyr-am__sub-label' }, r.meta) : null),
    r.when ? h('span', { class: 'sgyr-nm__when' + (r.tone ? ' is-' + r.tone : '') }, r.when) : null));
  }

  function coursesBody() {
    const { rows, day } = courseRows();
    const S = SGYR.schedule;
    const today = rows.filter((r) => r.today).sort((a, b) => (a.start || '99').localeCompare(b.start || '99') || a.sort - b.sort);
    const other = rows.filter((r) => !r.today);
    const parts = [];
    if (!rows.length) {
      parts.push(h('p', { class: 'sgyr-nm__empty' }, 'Your courses will show here after Schoology lists them. ', h('a', { href: '/courses' }, 'Open My Courses')));
    } else if (day && today.length) {
      const kind = S.kindOf(new Date());
      parts.push(h('h3', { class: 'sgyr-nm__group' }, ['Today', S.dayLabel(day), kind !== 'regular' ? S.KIND_LABEL[kind] : ''].filter(Boolean).join(' · ')),
        h('ul', { class: 'sgyr-nm__list' }, today.map(courseRow)));
      if (other.length) parts.push(h('h3', { class: 'sgyr-nm__group' }, 'Other days'), h('ul', { class: 'sgyr-nm__list' }, other.map(courseRow)));
    } else {
      parts.push(h('ul', { class: 'sgyr-nm__list' }, rows.map((r) => courseRow(Object.assign({}, r, { today: true })))));
    }
    return parts;
  }

  function coursesSub() {
    const S = SGYR.schedule;
    if (!S) return '';
    const now = new Date();
    const day = S.dayOf(now);
    if (day) return (S.rotates() ? 'Day ' + day + ' · ' : '') + new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(now);
    const reason = S.offReason(now);
    const next = S.nextSchoolDay(now);
    return (reason && reason !== 'Marked by you' ? reason : 'No school today') + (next ? ' · back ' + new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(next.date) : '');
  }

  /* Groups ------------------------------------------------------------------ */

  async function loadGroups() {
    if (groupsCache && Date.now() - groupsCache.at < 5 * 60 * 1000) return groupsCache.value;
    const response = await fetch('/iapi2/site-navigation/groups', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('groups ' + response.status);
    const json = await response.json();
    const list = json && json.data && json.data.groups;
    if (!Array.isArray(list)) {
      SGYR.reads.note('groups', false, 0, 'No groups list in the feed');
      throw SGYR.changedError('Groups feed');
    }
    const value = list.filter((g) => g && g.nid && g.groupTitle).map((g) => ({
      id: String(g.nid),
      title: String(g.groupTitle).trim(),
      logo: /^https:\/\//.test(g.logoImgSrc || '') ? g.logoImgSrc : '',
      admin: g.adminType === 'admin'
    }));
    SGYR.reads.note('groups', true, value.length);
    groupsCache = { at: Date.now(), value };
    SGYR.settingsStore.kv.set(GROUPS_KEY, groupsCache).catch(() => {});
    // Search lists groups too.
    if (SGYR.destinations.addGroups) SGYR.destinations.addGroups(value.map((g) => ({ id: g.id, title: g.title, url: '/group/' + g.id })));
    return value;
  }

  function groupRow(g) {
    return h('li', null, h('a', { class: 'sgyr-am__item sgyr-nm__row', href: '/group/' + g.id, 'data-filter': g.title.toLowerCase() },
      SGYR.groupIcons
        ? h('span', { class: 'sgyr-am__icon sgyr-subject-chip', 'data-sgyr-subject': SGYR.groupIcons.get(g.id, g.title), 'aria-hidden': 'true' })
        : h('span', { class: 'sgyr-am__icon sgyr-am__icon--teal', 'aria-hidden': 'true' }, icon('users', { size: 18 })),
      h('span', { class: 'sgyr-am__label' },
        h('span', { class: 'sgyr-am__label-text' }, g.title),
        g.admin ? h('span', { class: 'sgyr-am__sub-label' }, 'Admin') : null)));
  }

  function paintGroups(body, list) {
    if (!list.length) {
      body.replaceChildren(h('p', { class: 'sgyr-nm__empty' }, 'You’re not in any groups yet.'));
      return;
    }
    body.replaceChildren(h('ul', { class: 'sgyr-nm__list' }, list.map(groupRow)));
  }

  /* Grades ------------------------------------------------------------------ */

  function gradesBody() {
    const row = (ic, tone, label, sub, href) => h('li', null, h('a', { class: 'sgyr-am__item sgyr-nm__row', href, 'data-filter': label.toLowerCase() },
      h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + tone, 'aria-hidden': 'true' }, icon(ic, { size: 18 })),
      h('span', { class: 'sgyr-am__label' }, h('span', { class: 'sgyr-am__label-text' }, label), h('span', { class: 'sgyr-am__sub-label' }, sub))));
    return [h('ul', { class: 'sgyr-nm__list' },
      row('chart', 'blue', 'Grade Report', 'Every course, by grading period', '/grades/grades'),
      row('target', 'violet', 'Mastery', 'Progress on learning objectives', '/mastery'))];
  }

  /* Panel ------------------------------------------------------------------- */

  function rows() {
    return panel ? Array.from(panel.querySelectorAll('.sgyr-nm__row')).filter((r) => !r.closest('li').hidden) : [];
  }

  function filterField(kind, body) {
    const field = h('input', { type: 'search', class: 'sgyr-nm__filter-input', placeholder: 'Filter ' + kind, 'aria-label': 'Filter ' + kind, autocomplete: 'off', spellcheck: 'false' });
    const empty = h('p', { class: 'sgyr-nm__empty sgyr-nm__nomatch', hidden: true });
    field.addEventListener('input', () => {
      const q = field.value.trim().toLowerCase();
      let shown = 0;
      for (const row of body.querySelectorAll('.sgyr-nm__row')) {
        const hit = !q || row.dataset.filter.includes(q);
        row.closest('li').hidden = !hit;
        if (hit) shown += 1;
      }
      // Group headings without visible rows hide too.
      for (const head of body.querySelectorAll('.sgyr-nm__group')) {
        const list = head.nextElementSibling;
        head.hidden = !!list && !list.querySelector('li:not([hidden])');
      }
      empty.hidden = shown > 0;
      empty.textContent = 'Nothing matches “' + field.value.trim() + '”.';
    });
    return { field, wrap: h('label', { class: 'sgyr-nm__filter' }, icon('search', { size: 16 }), SGYR.dom.fieldForm(field)), empty };
  }

  function build(kind) {
    const body = h('div', { class: 'sgyr-nm__body' });
    const titleId = 'sgyr-nm-title';
    const headExtra = kind === 'courses'
      ? h('button', { type: 'button', class: 'sgyr-icon-button sgyr-nm__edit', 'aria-label': 'Customize courses', title: 'Customize courses', on: { click: () => { close(false); if (SGYR.courseEditor) SGYR.courseEditor.open(); } } }, icon('sliders', { size: 16 }))
      : null;
    const filter = filterField(kind, body);
    if (kind === 'grades') filter.wrap.hidden = true;
    const foot = h('div', { class: 'sgyr-nm__foot' },
      h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: () => openOriginal(kind) } }, 'Schoology’s menu'),
      kind === 'grades'
        ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-nm__all', on: { click: () => { close(false); if (SGYR.accountMenu) SGYR.accountMenu.open('grades'); } } }, 'Quick view', icon('arrowRight', { size: 14 }))
        : h('a', { class: 'sgyr-button sgyr-button--primary sgyr-nm__all', href: kind === 'courses' ? '/courses' : '/groups/my' }, kind === 'courses' ? 'All courses' : 'All groups', icon('arrowRight', { size: 14 })));
    const el = owned(h('div', { id: 'sgyr-nm', class: 'sgyr-nm', role: 'dialog', 'aria-labelledby': titleId, 'data-kind': kind },
      h('div', { class: 'sgyr-nm__head' },
        h('div', { class: 'sgyr-nm__titles' },
          h('h2', { id: titleId, class: 'sgyr-nm__title' }, LABEL[kind]),
          kind === 'courses' ? h('p', { class: 'sgyr-nm__sub' }, coursesSub()) : null),
        headExtra),
      filter.wrap,
      body,
      filter.empty,
      foot));

    if (kind === 'grades') {
      body.replaceChildren(...gradesBody());
    } else if (kind === 'courses') {
      body.replaceChildren(...coursesBody());
      // A fresh course list (read at most once per page) repaints in place.
      SGYR.destinations.ensureFresh().then(() => {
        if (panel === el && !filter.field.value) body.replaceChildren(...coursesBody());
      }).catch(() => {});
    } else {
      body.replaceChildren(h('p', { class: 'sgyr-nm__empty' }, 'Loading…'));
      // Paints even while the panel is built ahead of time (hover) and not shown yet.
      const paint = (list) => { if (!panel || panel === el) { paintGroups(body, list); filter.field.dispatchEvent(new Event('input')); } };
      if (groupsCache) paint(groupsCache.value);
      loadGroups().then(paint).catch((err) => {
        if ((!panel || panel === el) && !groupsCache) body.replaceChildren(h('p', { class: 'sgyr-nm__empty' }, err && err.changed ? 'Schoology changed its groups list, so it can’t be shown here.' : 'Couldn’t load your groups.'));
      });
    }

    el.addEventListener('keydown', (event) => onKey(event, filter.field));
    return el;
  }

  function onKey(event, field) {
    const list = rows();
    const at = list.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!list.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
      list[next].focus();
    } else if ((event.key === 'Home' || event.key === 'End') && at >= 0) {
      event.preventDefault();
      list[event.key === 'Home' ? 0 : list.length - 1].focus();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (field.value) { field.value = ''; field.dispatchEvent(new Event('input')); field.focus(); }
      else close(true);
    } else if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey && document.activeElement !== field && at >= 0) {
      // Typing on a row goes to the filter.
      field.focus();
    }
  }

  function place() {
    if (!panel || !trigger) return;
    const r = trigger.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 24);
    const left = Math.max(12, Math.min(r.left, window.innerWidth - width - 12));
    panel.style.width = width + 'px';
    panel.style.left = Math.round(left + window.scrollX) + 'px';
    panel.style.top = Math.round(r.bottom + 8 + window.scrollY) + 'px';
    panel.style.setProperty('--sgyr-nm-max', Math.max(220, window.innerHeight - r.bottom - 24) + 'px');
  }

  function open(kind, button, focusFirst) {
    if (!SGYR.state.active) return;
    if (openKind === kind) { close(false); return; }
    close(false, true);
    // An original Schoology menu left open (via "Schoology's menu") closes:
    // the click that would normally close it is the one taken here.
    for (const other of Object.values(buttons())) {
      if (other && other !== button && other.getAttribute('aria-expanded') === 'true') {
        bypass = true;
        try { other.click(); } finally { bypass = false; }
      }
    }
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    if (SGYR.palette && SGYR.palette.isOpen) SGYR.palette.close();
    openKind = kind;
    trigger = button;
    const kept = built[kind];
    const ttl = SGYR.lite() ? 60000 : 30000;
    if (kept && Date.now() - kept.at < ttl) {
      // Reuse the cached panel with any active filter cleared.
      panel = kept.el;
      panel.classList.remove('is-closing');
      const field = panel.querySelector('.sgyr-nm__filter-input');
      if (field && field.value) { field.value = ''; field.dispatchEvent(new Event('input')); }
    } else {
      panel = build(kind);
      built[kind] = { el: panel, at: Date.now() };
    }
    // Position before inserting: reading the button's box after the insert
    // would force a layout of the whole page.
    place();
    document.body.append(panel);
    patchAttr(button, 'aria-expanded', 'true');
    patchAttr(button, 'aria-controls', 'sgyr-nm');
    SGYR.appearance.setFlag('nav-menu', kind);
    // Keyboard users land in the filter; a mouse click leaves focus put.
    if (focusFirst) {
      const field = panel.querySelector('.sgyr-nm__filter:not([hidden]) .sgyr-nm__filter-input') || panel.querySelector('.sgyr-nm__row');
      if (field) field.focus({ preventScroll: true });
    }
  }

  /** Close the panel. restoreFocus: back to the header button. */
  function close(restoreFocus, instant) {
    if (!panel) return;
    const el = panel;
    const button = trigger;
    panel = null;
    trigger = null;
    openKind = '';
    if (button && button.isConnected) {
      restoreAttr(button, 'aria-expanded');
      restoreAttr(button, 'aria-controls');
      if (restoreFocus) button.focus();
    }
    SGYR.appearance.setFlag('nav-menu', null);
    const reduce = SGYR.lite() || document.documentElement.getAttribute('data-sgyr-motion') === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (instant || reduce) { el.remove(); return; }
    el.classList.add('is-closing');
    clearTimeout(closingTimer);
    closingTimer = setTimeout(() => el.remove(), 160);
  }

  /** "Schoology's menu": let one click through to the original dropdown. */
  function openOriginal(kind) {
    const button = trigger || buttons()[kind];
    close(false, true);
    if (!button) return;
    // After this click has finished: Schoology closes its menu on any click
    // outside it, and this one would count.
    setTimeout(() => {
      bypass = true;
      try { button.click(); } finally { bypass = false; }
    }, 0);
  }

  /* Lifecycle --------------------------------------------------------------- */

  function start() {
    const signal = SGYR.session.signal;
    markButtons();
    // Schoology re-renders the header when it resizes: tag the new buttons.
    const header = document.getElementById('header');
    if (header) SGYR.observer.watch(header, { childList: true, subtree: true }, markButtons, { debounce: 200 });

    const navButton = (target) => {
      const button = target instanceof Element ? target.closest('#header nav[aria-label="Header Navigation"] button') : null;
      const kind = button && kindOf(button);
      return kind ? { button, kind } : null;
    };

    // A mouse opens the menu on press, not release (~100 ms sooner); the
    // click that follows is then swallowed instead of toggling it shut.
    let pressed = null;
    window.addEventListener('pointerdown', (event) => {
      if (bypass || event.pointerType !== 'mouse' || event.button !== 0) return;
      const hit = navButton(event.target);
      if (!hit) return;
      pressed = { button: hit.button, at: Date.now() };
      open(hit.kind, hit.button, false);
    }, { capture: true, signal });

    window.addEventListener('click', (event) => {
      if (bypass) return;
      const hit = navButton(event.target);
      if (!hit) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const fromPress = pressed && pressed.button === hit.button && Date.now() - pressed.at < 1500 && event.detail > 0;
      pressed = null;
      if (fromPress) return;
      // detail 0: Enter / Space rather than a pointer.
      open(hit.kind, hit.button, event.detail === 0);
    }, { capture: true, signal });

    // Hover / focus: read the list and build the panel before the click.
    const warm = { courses: SGYR.throttleWarm(() => prebuild('courses'), 20000), groups: SGYR.throttleWarm(() => prebuild('groups'), 20000), grades: SGYR.throttleWarm(() => prebuild('grades'), 60000) };
    const onIntent = (event) => {
      const hit = navButton(event.target);
      if (hit && warm[hit.kind] && openKind !== hit.kind) warm[hit.kind]();
    };
    document.addEventListener('pointerover', onIntent, { capture: true, signal });
    document.addEventListener('focusin', onIntent, { signal });

    document.addEventListener('pointerdown', (event) => {
      if (!panel) return;
      if (panel.contains(event.target) || (trigger && trigger.contains(event.target))) return;
      close(false);
    }, { capture: true, signal });

    document.addEventListener('focusin', (event) => {
      if (panel && !panel.contains(event.target) && event.target !== trigger) close(false);
    }, { signal });

    window.addEventListener('resize', () => close(false, true), { signal });

    SGYR.settingsStore.kv.get(GROUPS_KEY, null).then((saved) => {
      if (saved && Array.isArray(saved.value) && !groupsCache) groupsCache = { at: 0, value: saved.value };
    }).catch(() => {});
    SGYR.destinations.onUpdate(() => { delete built.courses; });
  }

  /** Build a panel ahead of opening it (kept in `built`, reused by open()). */
  function prebuild(kind) {
    if (!SGYR.state.active) return;
    if (kind === 'groups') loadGroups().catch(() => {});
    if (kind === 'courses') SGYR.destinations.ensureFresh();
    const kept = built[kind];
    const ttl = SGYR.lite() ? 60000 : 30000;
    if (kept && Date.now() - kept.at < ttl) return;
    if (panel && openKind === kind) return;
    built[kind] = { el: build(kind), at: Date.now() };
  }

  function invalidate() {
    for (const key of Object.keys(built)) delete built[key];
  }

  function stop() {
    close(false, true);
    invalidate();
    for (const el of marked) if (el.isConnected) restoreAttr(el, 'data-sgyr-nav');
    marked.clear();
  }

  SGYR.navMenus = Object.freeze({ start, stop, invalidate, close: () => close(false), get openKind() { return openKind; } });
})();
