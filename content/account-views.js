/*
 * Redesign for Schoology — slide-in views and data for the account menu.
 *
 * Feeds (same-origin, the ones Schoology's own header dropdowns use):
 *   /iapi2/site-navigation/notifications  { data: [{ type, sentence, args, viewed, created, realm, realmId }] }
 *   /iapi2/site-navigation/messages       { data: [{ name, profilePictureUrl, isNew, title, message, lastUpdated, threadId }] }
 *   /home/upcoming_ajax                   { html } — Upcoming Events list
 * Profile links (profile, school, logout token) are read from Schoology's
 * profile dropdown, opened invisibly once (html[data-sgyr-harvest]).
 *
 * Reading the feeds does not mark anything as read in Schoology; the
 * "Open in Schoology" buttons do.
 *
 * Hover actions on rows:
 *   Messages: "Mark read" posts the inbox's own Mark Read action
 *     (/messages, form privatemsg_list), so it is read in Schoology too.
 *   Notifications: Schoology has no per-item dismiss, so "Dismiss" hides
 *     the item here (kv 'sgyrDismissed') and stops it counting as unread.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.accountViews) return;

  const { h, icon } = SGYR.dom;
  const TTL = 60 * 1000;
  const cache = new Map();

  const inflight = new Map();

  /** Same-origin JSON, kept for TTL; a hover warm-up and the view share one request. */
  async function getJson(url) {
    const hit = cache.get(url);
    if (hit && Date.now() - hit.at < TTL) return hit.value;
    if (inflight.has(url)) return inflight.get(url);
    const task = (async () => {
      const response = await fetch(url, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error(url + ' ' + response.status);
      const value = await response.json();
      cache.set(url, { at: Date.now(), value });
      return value;
    })().finally(() => inflight.delete(url));
    inflight.set(url, task);
    return task;
  }

  /* Saved copies ------------------------------------------------------------ */

  // The last notifications, messages and next event are kept locally
  // (kv 'sgyrFeedCache') so views paint at once and refresh in place.
  const FEED_KEY = 'sgyrFeedCache';
  let feeds = null;

  function savedFeeds() {
    if (!feeds) feeds = SGYR.settingsStore.kv.get(FEED_KEY, {}).then((v) => v || {}).catch(() => ({}));
    return feeds;
  }

  /** { at, value } from the last successful read, or null. */
  async function savedFeed(name) {
    const entry = (await savedFeeds())[name] || null;
    if (!entry || name !== 'notifications' || !Array.isArray(entry.value)) return entry;
    await loadDismissed();
    for (const n of entry.value) if (!n.key) n.key = noteKey(n);
    lastNotes = entry.value;
    recount();
    return { at: entry.at, value: entry.value.filter(shown) };
  }

  function keepFeed(name, value) {
    savedFeeds().then((all) => {
      // Unchanged since the last read: no write (each write reaches every open tab).
      const prev = all[name];
      if (prev && JSON.stringify(prev.value) === JSON.stringify(value)) return;
      all[name] = { at: Date.now(), value };
      SGYR.settingsStore.kv.set(FEED_KEY, all).catch(() => {});
    });
  }

  /* Dismiss and mark read ---------------------------------------------------- */

  const DISMISS_KEY = 'sgyrDismissed';
  const DISMISS_MAX = 300;
  let dismissed = new Set();
  let dismissedLoad = null;
  let lastNotes = [];          // the last raw notifications list (unfiltered)
  const adjust = { notifications: 0, messages: 0 };
  let msgBaseline = null;      // Schoology's header count when a message was marked read
  const countListeners = new Set();

  function loadDismissed() {
    if (!dismissedLoad) {
      dismissedLoad = SGYR.settingsStore.kv.get(DISMISS_KEY, []).then((v) => {
        dismissed = new Set(Array.isArray(v) ? v : []);
      }).catch(() => {});
    }
    return dismissedLoad;
  }

  /** Stable identity for a notification (the feed has no id). */
  function noteKey(n) {
    return [n.type, n.when, n.args.join('|'), n.url].join('~').slice(0, 300);
  }

  const shown = (n) => !dismissed.has(n.key);

  function recount() {
    const next = lastNotes.filter((n) => n.unread && dismissed.has(n.key)).length;
    if (next === adjust.notifications) return;
    adjust.notifications = next;
    countListeners.forEach((fn) => SGYR.safe('unread counts', fn));
  }

  /**
   * How many of Schoology's header count to take off: dismissed unread
   * notifications, and messages marked read here while the header count
   * (raw) has not caught up yet.
   */
  function unreadAdjust(kind, raw) {
    if (kind === 'messages') {
      if (msgBaseline !== null && raw !== msgBaseline) { msgBaseline = null; adjust.messages = 0; }
      return adjust.messages;
    }
    return adjust[kind] || 0;
  }

  function onCounts(fn) {
    countListeners.add(fn);
    loadDismissed().then(() => savedFeed('notifications')).catch(() => {});
    return () => countListeners.delete(fn);
  }

  async function dismissNote(n) {
    await loadDismissed();
    dismissed.add(n.key);
    const list = Array.from(dismissed).slice(-DISMISS_MAX);
    dismissed = new Set(list);
    recount();
    await SGYR.settingsStore.kv.set(DISMISS_KEY, list);
  }

  /** Mark one message thread read in Schoology, using the inbox's own form. */
  async function markMessageRead(m, headerCount) {
    const page = await fetch('/messages', { credentials: 'same-origin' });
    if (!page.ok) throw new Error('/messages ' + page.status);
    const doc = new DOMParser().parseFromString(await page.text(), 'text/html');
    const form = doc.getElementById('privatemsg-list');
    const button = form && form.querySelector('input[name="op"][id="edit-mark-read-submit"]');
    if (!form || !button) throw SGYR.changedError('Messages inbox');
    const body = new FormData();
    for (const field of form.querySelectorAll('input[type="hidden"]')) {
      if (field.name) body.append(field.name, field.value);
    }
    const box = form.querySelector('input[type="checkbox"][name="threads[' + m.id + ']"]');
    body.append('threads[' + m.id + ']', box ? box.value || String(m.id) : String(m.id));
    body.append('op', button.value);
    const done = await fetch('/messages', { method: 'POST', credentials: 'same-origin', body });
    if (!done.ok) throw new Error('mark read ' + done.status);
    // Keep the saved copy and the short-lived cache in step.
    cache.delete('/iapi2/site-navigation/messages');
    savedFeed('messages').then((entry) => {
      if (!entry || !Array.isArray(entry.value)) return;
      keepFeed('messages', entry.value.map((x) => (x.id === m.id ? Object.assign({}, x, { unread: false }) : x)));
    }).catch(() => {});
    if (m.unread) {
      if (msgBaseline === null) msgBaseline = headerCount;
      adjust.messages += 1;
      countListeners.forEach((fn) => SGYR.safe('unread counts', fn));
    }
  }

  /**
   * The hover button for a notification or message row. `li` is the row's
   * list item; onDone(kind) runs after it worked (the caller updates the row).
   */
  function rowAction(kind, item, onDone, opts) {
    if (kind === 'messages' && (!item.unread || !item.id)) return null;
    const label = kind === 'messages' ? 'Mark read' : 'Dismiss';
    const button = h('button', {
      type: 'button',
      class: 'sgyr-row-action',
      title: label,
      'aria-label': label + (opts && opts.name ? ': ' + opts.name : ''),
      on: {
        click: (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (button.disabled) return;
          button.disabled = true;
          const raw = opts && opts.headerCount ? opts.headerCount() : 0;
          const task = kind === 'messages' ? markMessageRead(item, raw) : dismissNote(item);
          task.then(() => {
            item.unread = false;
            onDone(kind);
          }, (err) => {
            button.disabled = false;
            SGYR.log.debug('Row action failed', err);
            if (SGYR.island) SGYR.island.show({ id: 'row-action', icon: 'alert', tone: 'slate', text: kind === 'messages' ? 'Couldn’t mark it read' : 'Couldn’t dismiss it', duration: 2600 }, true);
          });
        }
      }
    }, icon(kind === 'messages' ? 'check' : 'close', { size: 14 }), h('span', null, label));
    return button;
  }

  /* Feeds ------------------------------------------------------------------ */

  const ARG_URL = {
    s_content_course_section: (id) => '/course/' + id + '/materials',
    s_content_group: (id) => '/group/' + id,
    s_content_grade_item: (id) => '/assignment/' + id,
    s_content_discussion: (id) => '/discussion/' + id,
    s_content_page: (id) => '/page/' + id,
    s_content_event: (id) => '/event/' + id
  };

  function argTitle(arg) {
    if (arg.type === 's_content_course_section') return SGYR.courseNames.simplify(arg.title || '').name;
    return arg.title || '';
  }

  async function notifications() {
    const json = await getJson('/iapi2/site-navigation/notifications');
    if (!json || !Array.isArray(json.data)) {
      SGYR.reads.note('notifications', false, 0, 'No data list in the feed');
      throw SGYR.changedError('Notifications feed');
    }
    const list = json.data.map((n) => {
      const args = n.args || [];
      const parts = String(n.sentence || '').split('%s');
      const linkArg = args.slice().reverse().find((a) => ARG_URL[a.type] && a.id);
      return {
        type: n.type,
        parts,
        args: args.map(argTitle),
        unread: !n.viewed,
        when: n.created || '',
        url: linkArg ? ARG_URL[linkArg.type](linkArg.id) : (n.realm === 'course' && n.realmId ? '/course/' + n.realmId + '/materials' : '/home/notifications')
      };
    });
    for (const n of list) n.key = noteKey(n);
    SGYR.reads.note('notifications', true, list.length);
    keepFeed('notifications', list);
    await loadDismissed();
    lastNotes = list;
    recount();
    return list.filter(shown);
  }

  async function messages() {
    const json = await getJson('/iapi2/site-navigation/messages');
    if (!json || !Array.isArray(json.data)) {
      SGYR.reads.note('messages', false, 0, 'No data list in the feed');
      throw SGYR.changedError('Messages feed');
    }
    const list = json.data.map((m) => ({
      id: m.threadId ? String(m.threadId) : '',
      name: m.name || '',
      avatar: m.profilePictureUrl || '',
      unread: !!m.isNew,
      mine: !!m.isLastMessageFromCurrentUser,
      title: m.title || '',
      preview: m.message || '',
      when: m.lastUpdated || '',
      url: '/messages/view/' + m.threadId
    }));
    SGYR.reads.note('messages', true, list.length);
    keepFeed('messages', list);
    return list;
  }

  /**
   * Upcoming events from Home's list: [{ title, date, url }] (date as
   * Schoology shows it, without the weekday). One request serves the
   * Calendar tile, its pop-out and Today's Calendar widget.
   */
  async function upcoming() {
    const json = await getJson('/home/upcoming_ajax');
    if (!json || typeof json.html !== 'string') {
      SGYR.reads.note('upcoming', false, 0, 'No html in the response');
      throw SGYR.changedError('Upcoming events');
    }
    const hit = cache.get('upcoming-list');
    if (hit && hit.json === json) return hit.value;
    const doc = new DOMParser().parseFromString(json.html, 'text/html');
    const out = [];
    let date = '';
    for (const el of doc.querySelectorAll('.date-header, .upcoming-event')) {
      if (el.classList.contains('date-header')) { date = el.textContent.trim().replace(/^[A-Za-z]+,\s*/, ''); continue; }
      const a = el.querySelector('.event-title a');
      out.push({ title: (el.querySelector('.event-title') || el).textContent.replace(/\s+/g, ' ').trim(), date, url: a ? a.getAttribute('href') : '/calendar' });
    }
    SGYR.reads.note('upcoming', true, out.length);
    const value = out.slice(0, 10);
    cache.set('upcoming-list', { json, value });
    keepFeed('upcoming', value);
    return value;
  }

  /** The first upcoming event: { title, date (short), url } or null. */
  async function nextEvent() {
    const hit = cache.get('next-event');
    if (hit && Date.now() - hit.at < 5 * TTL) return hit.value;
    let value = null;
    try {
      const first = (await upcoming())[0];
      if (first) {
        const parsed = first.date ? new Date(first.date) : null;
        const date = parsed && !Number.isNaN(parsed.getTime())
          ? new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(parsed)
          : first.date;
        value = { title: first.title, date, url: first.url };
      }
      keepFeed('nextEvent', value);
    } catch (err) {
      SGYR.log.debug('next event failed', err);
    }
    cache.set('next-event', { at: Date.now(), value });
    return value;
  }

  /**
   * Start reading what a view will show before it opens (hover / focus on
   * the menu or a tile). Cheap when the data is fresh: answers from memory.
   */
  function prefetch(kind) {
    const quiet = (p) => { Promise.resolve(p).catch(() => {}); };
    if (kind === 'notifications') quiet(notifications());
    else if (kind === 'messages') quiet(messages());
    else if (kind === 'calendar') quiet(nextEvent());
    else if (kind === 'grades' && !SGYR.lite()) prefetchGrades();
    else if (kind === 'profile') quiet(savedProfile());
  }

  /* Profile links (read from Schoology's dropdown, invisibly) --------------- */

  let profileLinks = null;
  const PROFILE_KEY = 'sgyrProfileLinks';
  const PROFILE_MAX_AGE = 24 * 60 * 60 * 1000;

  /** { at, value } — profile links saved from the last complete read. */
  async function savedProfile() {
    if (profileLinks) return { at: Date.now(), value: profileLinks };
    const saved = await SGYR.settingsStore.kv.get(PROFILE_KEY, null).catch(() => null);
    return saved && saved.value && saved.value.profile ? saved : null;
  }

  async function harvestProfile(button) {
    if (profileLinks) return profileLinks;
    if (!button) return null;
    const li = button.closest('li');
    if (!li) return null;
    // Let the menu finish moving focus first: Schoology closes its dropdown
    // when focus moves, which would happen mid-read.
    await new Promise((resolve) => setTimeout(resolve, 60));
    SGYR.appearance.setFlag('harvest', 'on');
    try {
      button.click();
      let logout = null;
      for (let i = 0; i < 30 && !logout; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, 80));
        logout = li.querySelector('a[href^="/logout"]');
      }
      const links = Array.from(li.querySelectorAll('a[href]'));
      const find = (re) => { const a = links.find((x) => re.test(x.getAttribute('href') || '')); return a ? a.getAttribute('href') : ''; };
      const school = links.find((x) => /^\/school\//.test(x.getAttribute('href') || ''));
      const found = {
        profile: find(/^\/user\/\d+/),
        school: school ? school.getAttribute('href') : '',
        schoolName: school ? school.textContent.trim() : '',
        settings: find(/^\/settings/) || '/settings/account',
        subscriptions: find(/^\/subscriptions/) || '/subscriptions',
        logout: logout ? logout.getAttribute('href') : ''
      };
      // Only remember a complete read; otherwise try again next time.
      if (found.profile && found.logout) {
        profileLinks = found;
        // The sign-out link carries a per-session token: never saved.
        SGYR.settingsStore.kv.set(PROFILE_KEY, { at: Date.now(), value: Object.assign({}, found, { logout: '' }) }).catch(() => {});
      }
      return found;
    } finally {
      // Close it again (its toggle button; Escape would close our menu too).
      if (button.getAttribute('aria-expanded') === 'true') button.click();
      setTimeout(() => SGYR.appearance.setFlag('harvest', null), 150);
    }
  }

  /* View helpers ------------------------------------------------------------- */

  function head(title, onBack, extra, badgeEl) {
    return h('div', { class: 'sgyr-qs__head sgyr-amv__head' },
      h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: onBack } }, icon('arrowLeft', { size: 18 })),
      badgeEl
        ? h('div', { class: 'sgyr-amv__title-wrap' }, h('h2', { class: 'sgyr-qs__title' }, title), badgeEl)
        : h('h2', { class: 'sgyr-qs__title' }, title),
      extra || null);
  }

  function skeleton(n) {
    return h('ul', { class: 'sgyr-amv__list', 'aria-busy': 'true' },
      Array.from({ length: n }, () => h('li', { class: 'sgyr-amv__row is-skeleton' }, h('span', { class: 'sgyr-amv__lead' }), h('span', { class: 'sgyr-amv__lines' }, h('span'), h('span')))));
  }

  /** Why a read failed, in words. */
  function failText(err, what) {
    return err && err.changed
      ? 'Schoology changed its ' + what + ' page, so it can’t be shown here.'
      : 'Couldn’t load ' + what + '.';
  }

  /**
   * Paint the last saved copy at once (marked .is-refreshing), then the fresh
   * read when it lands; repaint only if it changed. fail() runs only when
   * there was nothing to show.
   */
  function live(view, saved, fresh, paint, fail, onState) {
    let shown = null;
    let freshDone = false;
    const state = (on) => { view.classList.toggle('is-refreshing', on); if (onState) onState(on); };
    Promise.resolve().then(saved).then((entry) => {
      if (!entry || freshDone) return;
      shown = JSON.stringify(entry.value);
      paint(entry.value);
      state(true);
    }).catch(() => {});
    fresh().then((value) => {
      freshDone = true;
      const json = JSON.stringify(value);
      if (json !== shown) paint(value);
      shown = json;
    }).catch((err) => {
      freshDone = true;
      if (shown === null) fail(err);
    }).finally(() => state(false));
  }

  function failed(text, fallback) {
    return h('div', { class: 'sgyr-amv__empty' },
      h('p', null, text),
      fallback ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: fallback } }, 'Open Schoology’s menu') : null);
  }

  const NOTE_ICON = { grade_add: ['award', 'green'], course_materials_add: ['fileText', 'blue'], discussion: ['discussion', 'violet'] };

  /* Notifications view ------------------------------------------------------- */

  // Filter chips: what kind of notification (by Schoology's type string).
  const NOTE_KINDS = [
    ['all', 'All', () => true],
    ['grades', 'Grades', (t) => /grade/.test(t)],
    ['materials', 'Materials', (t) => /material|assignment|page|document|file|link|event|assessment/.test(t)],
    ['discussions', 'Discussions', (t) => /discussion|comment|post|update/.test(t)]
  ];
  let noteKind = 'all';

  /** Chips above a notifications list that hide the other kinds. */
  function noteChips(list, ul) {
    const present = NOTE_KINDS.filter(([id, , test]) => id === 'all' || list.some((n) => test(String(n.type || ''))));
    if (present.length < 3) return null;
    const apply = () => {
      const test = (NOTE_KINDS.find(([id]) => id === noteKind) || NOTE_KINDS[0])[2];
      for (const li of ul.children) li.hidden = !test(li.dataset.type || '');
      for (const b of wrap.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.kind === noteKind));
    };
    const wrap = h('div', { class: 'sgyr-amv__chips', role: 'group', 'aria-label': 'Show' },
      present.map(([id, label, test]) => h('button', { type: 'button', class: 'sgyr-amv__chip', 'data-kind': id, 'aria-pressed': String(id === noteKind), on: { click: () => { noteKind = id; apply(); } } },
        label, id === 'all' ? null : h('span', { class: 'sgyr-amv__chip-n' }, String(list.filter((n) => test(String(n.type || ''))).length)))));
    if (!present.some(([id]) => id === noteKind)) noteKind = 'all';
    setTimeout(apply, 0);
    return wrap;
  }

  /** A search box above a messages list (matches sender, subject and preview). */
  function listSearch(ul, placeholder) {
    const input = h('input', { type: 'search', class: 'sgyr-amv__search', placeholder, 'aria-label': placeholder });
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      for (const li of ul.children) li.hidden = !!q && !li.textContent.toLowerCase().includes(q);
    });
    return input;
  }

  /** After a row action: drop or quiet the row and update the view's count. */
  function afterAction(kind, li, badge, body, emptyText) {
    if (kind === 'notifications') {
      li.classList.add('is-leaving');
      setTimeout(() => {
        const list = li.parentElement;
        li.remove();
        if (list && !list.children.length) body.replaceChildren(failed(emptyText));
      }, 160);
    } else {
      const row = li.querySelector('.is-unread');
      if (row) row.classList.remove('is-unread');
      const btn = li.querySelector('.sgyr-row-action');
      if (btn) btn.remove();
    }
    const count = Math.max(0, Number(badge.textContent || 0) - (li.dataset.unread === '1' ? 1 : 0));
    badge.textContent = String(count);
    badge.hidden = count === 0;
  }

  function notificationsView({ onBack, openOriginal, headerCount }) {
    const badge = h('span', { class: 'sgyr-amv__count', hidden: true });
    const body = h('div', { class: 'sgyr-amv__body' }, skeleton(4));
    const view = h('div', { class: 'sgyr-amv', role: 'group', 'aria-label': 'Notifications' },
      head('Notifications', onBack, h('a', { class: 'sgyr-amv__all', href: '/home/notifications' }, 'See all'), badge),
      body,
      h('div', { class: 'sgyr-amv__foot' },
        h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: () => openOriginal('notifications') } }, 'Open in Schoology')));
    live(view, () => savedFeed('notifications'), notifications, (list) => {
      const count = list.filter((n) => n.unread).length;
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.hidden = count === 0;
      if (!list.length) { body.replaceChildren(failed('You’re all caught up.')); return; }
      const noteList = h('ul', { class: 'sgyr-amv__list' }, list.map((n) => {
        const [ic, tone] = NOTE_ICON[n.type] || (/discussion/.test(n.type) ? NOTE_ICON.discussion : ['inbox', 'slate']);
        const text = [];
        n.parts.forEach((part, i) => {
          if (part) text.push(part);
          if (i < n.args.length && i < n.parts.length - 1) text.push(h('strong', null, n.args[i]));
        });
        const li = h('li', { class: 'sgyr-amv__item', 'data-unread': n.unread ? '1' : '0', 'data-type': String(n.type || '') }, h('a', { class: 'sgyr-amv__row' + (n.unread ? ' is-unread' : ''), href: n.url },
          h('span', { class: 'sgyr-amv__lead sgyr-am__icon sgyr-am__icon--' + tone }, icon(ic, { size: 16 })),
          h('span', { class: 'sgyr-amv__lines' },
            h('span', { class: 'sgyr-amv__text' }, text),
            h('span', { class: 'sgyr-amv__meta' }, n.when))));
        const action = rowAction('notifications', n, (kind) => afterAction(kind, li, badge, body, 'You’re all caught up.'), { headerCount, name: n.args[0] || '' });
        if (action) li.append(action);
        return li;
      }));
      body.replaceChildren(...[noteChips(list, noteList), noteList].filter(Boolean));
    }, (err) => body.replaceChildren(failed(failText(err, 'notifications'), () => openOriginal('notifications'))));
    return view;
  }

  /* Messages view ------------------------------------------------------------ */

  /** "[AP Cybersecurity: 7(A-E)] Submit…" → "Cybersecurity · Submit…". */
  function subjectLine(title) {
    const m = /^\[([^\]]+)\]\s*(.*)$/.exec(title || '');
    if (!m) return title;
    const realm = m[1].replace(/:\s*[^:]*$/, '');
    const name = SGYR.courseNames.simplify(realm).name || realm;
    return name + ' · ' + m[2];
  }

  function messagesView({ onBack, openOriginal, headerCount }) {
    const badge = h('span', { class: 'sgyr-amv__count', hidden: true });
    const body = h('div', { class: 'sgyr-amv__body' }, skeleton(4));
    const view = h('div', { class: 'sgyr-amv', role: 'group', 'aria-label': 'Messages' },
      head('Messages', onBack, h('a', { class: 'sgyr-amv__all', href: '/messages' }, 'Inbox'), badge),
      body,
      h('div', { class: 'sgyr-amv__foot' },
        h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: () => openOriginal('messages') } }, 'Open in Schoology'),
        h('a', { class: 'sgyr-button sgyr-button--primary sgyr-amv__new', href: '/messages/new' }, icon('mail', { size: 14 }), 'New message')));
    live(view, () => savedFeed('messages'), messages, (list) => {
      const count = list.filter((m) => m.unread).length;
      badge.textContent = count > 99 ? '99+' : String(count);
      badge.hidden = count === 0;
      if (!list.length) { body.replaceChildren(failed('No messages yet.')); return; }
      const msgList = h('ul', { class: 'sgyr-amv__list' }, list.map((m) => {
        const li = h('li', { class: 'sgyr-amv__item', 'data-unread': m.unread ? '1' : '0' },
          h('a', { class: 'sgyr-amv__row' + (m.unread ? ' is-unread' : ''), href: m.url },
            m.avatar ? h('img', { class: 'sgyr-amv__lead sgyr-amv__avatar', src: m.avatar, alt: '' }) : h('span', { class: 'sgyr-amv__lead sgyr-am__icon sgyr-am__icon--teal' }, icon('user', { size: 16 })),
            h('span', { class: 'sgyr-amv__lines' },
              h('span', { class: 'sgyr-amv__top' }, h('strong', null, m.name), h('span', { class: 'sgyr-amv__meta' }, m.when)),
              h('span', { class: 'sgyr-amv__text is-line' }, subjectLine(m.title)),
              h('span', { class: 'sgyr-amv__meta sgyr-amv__preview' }, (m.mine ? 'You: ' : '') + m.preview))));
        const action = rowAction('messages', m, (kind) => afterAction(kind, li, badge, body, 'No messages yet.'), { headerCount, name: m.name });
        if (action) li.append(action);
        return li;
      }));
      body.replaceChildren(...[list.length > 4 ? listSearch(msgList, 'Search messages') : null, msgList].filter(Boolean));
    }, (err) => body.replaceChildren(failed(failText(err, 'messages'), () => openOriginal('messages'))));
    return view;
  }

  /* Profile view ------------------------------------------------------------- */

  function profileView({ onBack, profile, button }) {
    const rows = h('div', { class: 'sgyr-amv__body sgyr-amv__body--profile' }, skeleton(3));
    const view = h('div', { class: 'sgyr-amv', role: 'group', 'aria-label': 'Profile and account' },
      head('Profile & account', onBack),
      h('div', { class: 'sgyr-amv__hero' },
        profile.avatar ? h('img', { class: 'sgyr-amv__hero-avatar', src: profile.avatar, alt: '' }) : h('span', { class: 'sgyr-amv__hero-avatar sgyr-am__icon sgyr-am__icon--slate' }, icon('user', { size: 22 })),
        h('div', null,
          h('strong', { class: 'sgyr-amv__hero-name' }, profile.name || 'Your account'),
          h('span', { class: 'sgyr-amv__meta', 'data-school': '' }, ''))),
      rows);
    const link = (ic, label, href, sub) => h('a', { class: 'sgyr-amv__row sgyr-amv__row--link', href },
      h('span', { class: 'sgyr-amv__lead sgyr-am__icon sgyr-am__icon--slate' }, icon(ic, { size: 16 })),
      h('span', { class: 'sgyr-amv__lines' }, h('span', { class: 'sgyr-amv__text' }, label), sub ? h('span', { class: 'sgyr-amv__meta' }, sub) : null),
      icon('chevronRight', { size: 14 }));
    let shownLinks = '';
    const paintLinks = (links) => {
      const l = links || {};
      const sig = JSON.stringify(l);
      if (sig === shownLinks) return;
      shownLinks = sig;
      const school = view.querySelector('[data-school]');
      if (school) school.textContent = l.schoolName || '';
      const signOut = h('button', { type: 'button', class: 'sgyr-amv__row sgyr-amv__row--danger' },
        h('span', { class: 'sgyr-amv__lead sgyr-am__icon sgyr-am__icon--rose' }, icon('external', { size: 16 })),
        h('span', { class: 'sgyr-amv__lines' }, h('span', { class: 'sgyr-amv__text' }, 'Sign out')));
      const confirm = h('div', { class: 'sgyr-amv__confirm', hidden: true },
        h('span', null, 'Sign out of Schoology?'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { confirm.hidden = true; signOut.hidden = false; signOut.focus(); } } }, 'Cancel'),
        h('a', { class: 'sgyr-button sgyr-button--danger', href: l.logout || (profileLinks && profileLinks.logout) || '/logout' }, 'Sign out'));
      signOut.addEventListener('click', () => {
        signOut.hidden = true;
        confirm.hidden = false;
        // Painted from the saved copy: read this session's sign-out link now.
        if (!(profileLinks && profileLinks.logout)) {
          harvestProfile(button).then((fresh) => {
            const a = confirm.querySelector('a');
            if (a && fresh && SGYR.safeUrl(fresh.logout)) a.href = SGYR.safeUrl(fresh.logout);
            const cancel = confirm.querySelector('button');
            if (cancel && !confirm.hidden && !view.contains(document.activeElement)) cancel.focus({ preventScroll: true });
          }).catch(() => {});
        }
        const cancel = confirm.querySelector('button');
        if (cancel) cancel.focus();
      });
      const focusedLabel = view.contains(document.activeElement) && document.activeElement.closest('.sgyr-amv__body') ? document.activeElement.textContent : '';
      rows.replaceChildren(
        h('section', { class: 'sgyr-amv__group' },
          h('h3', { class: 'sgyr-amv__group-h' }, 'Account'),
          l.profile ? link('user', 'Your profile', l.profile) : null,
          l.school ? link('home', l.schoolName || 'School', l.school, 'School page') : null,
          link('sliders', 'Account settings', l.settings || '/settings/account', 'Password, email, notifications'),
          link('inbox', 'Subscriptions', l.subscriptions || '/subscriptions')),
        h('div', { class: 'sgyr-amv__group' }, signOut, confirm));
      if (focusedLabel) {
        const again = Array.from(rows.querySelectorAll('a, button')).find((el) => el.textContent === focusedLabel);
        if (again) again.focus({ preventScroll: true });
      }
    };
    // Saved links paint at once; Schoology's dropdown is only read (it has
    // to be opened invisibly, which takes up to a few seconds) when there is
    // no saved copy or it is a day old.
    savedProfile().then((saved) => {
      if (saved) paintLinks(saved.value);
      if (saved && Date.now() - saved.at < PROFILE_MAX_AGE) return;
      harvestProfile(button).then((links) => {
        if (!view.isConnected) return;
        if (links && (links.profile || !saved)) paintLinks(links);
        else if (!saved) paintLinks({});
        // Schoology's dropdown may have taken focus while it was read.
        if (!view.contains(document.activeElement)) {
          const back = view.querySelector('.sgyr-qs__back');
          if (back) back.focus({ preventScroll: true });
        }
      });
    });
    return view;
  }

  /* Due ---------------------------------------------------------------------- */

  const DUE_GROUPS = [['overdue', 'Overdue'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['week', 'This week'], ['later', 'Later']];

  /** To-Do items saved on the last home visit, bucketed (home.js). */
  async function dueItems() {
    const home = SGYR.homePage;
    if (!home || !home.cachedDue) return [];
    return home.cachedDue();
  }

  /** For the Due tile: { label, tone, count } */
  async function dueSummary() {
    const items = await dueItems();
    const now = new Date();
    const tonight = items.filter((i) => i.bucket === 'today' && i.due && i.due > now).length;
    const overdue = items.filter((i) => i.bucket === 'overdue').length;
    const tomorrow = items.filter((i) => i.bucket === 'tomorrow').length;
    if (tonight) return { label: tonight + ' tonight', tone: 'amber', count: tonight };
    if (tomorrow) return { label: tomorrow + ' tomorrow', tone: 'blue', count: 0 };
    if (overdue) return { label: overdue + ' overdue', tone: 'rose', count: 0 };
    return { label: 'All clear', tone: 'green', count: 0 };
  }

  function dueView({ onBack }) {
    const body = h('div', { class: 'sgyr-amv__body' }, skeleton(4));
    const view = h('div', { class: 'sgyr-amv', role: 'group', 'aria-label': 'What’s due' },
      head('What’s due', onBack, h('a', { class: 'sgyr-amv__all', href: '/home' }, 'Home')),
      body);
    Promise.all([dueItems(), SGYR.reads.get('todo')]).then(([items, read]) => {
      if (!items.length) {
        body.replaceChildren(failed(read && !read.ok
          ? 'Schoology changed its To-Do list on Home, so it can’t be shown here.'
          : 'Nothing due. Open Home once to refresh this list.'));
        return;
      }
      const time = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
      const groups = DUE_GROUPS.map(([key, label]) => {
        const list = items.filter((i) => i.bucket === key).sort((a, b) => (a.due || 0) - (b.due || 0));
        if (!list.length) return null;
        return h('section', { class: 'sgyr-amv__group sgyr-amv__due-group', 'data-bucket': key },
          h('h3', { class: 'sgyr-amv__group-h' }, label, h('span', { class: 'sgyr-amv__group-n' }, String(list.length))),
          h('ul', { class: 'sgyr-amv__list' }, list.map((i) => h('li', null,
            h('a', { class: 'sgyr-amv__row', href: i.url || '/home' },
              h('span', { class: 'sgyr-amv__lead sgyr-amv__due-dot', 'data-bucket': key, 'aria-hidden': 'true' }),
              h('span', { class: 'sgyr-amv__lines' },
                h('span', { class: 'sgyr-amv__text is-line' }, SGYR.features && SGYR.features.isTest(i.title) ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null, i.title),
                h('span', { class: 'sgyr-amv__meta sgyr-amv__preview' }, [i.course || '', i.due ? time.format(i.due) : i.statusLabel || ''].filter(Boolean).join(' · '))))))));
      }).filter(Boolean);
      body.replaceChildren(...groups);
    }).catch(() => body.replaceChildren(failed('Couldn’t load your To-Do list.')));
    return view;
  }

  /* Grades ------------------------------------------------------------------- */

  const TREND_KEY = 'sgyrGradeTrend';
  const PS_TRENDS_KEY = 'sgyrPsTrends';

  const GRADES_KEY = 'sgyrGradeCache';
  let gradesInflight = null;

  /** Last grades read (memory, then local storage) for an instant first paint. */
  async function cachedGrades() {
    const hit = cache.get('grades');
    if (hit) return hit;
    const saved = await SGYR.settingsStore.kv.get(GRADES_KEY, null).catch(() => null);
    if (saved && Array.isArray(saved.value)) { cache.set('grades', saved); return saved; }
    return null;
  }

  /** Course grades from the Grade Report: [{ id, name, subject, grade, value, sort, delta }] */
  async function gradeReport() {
    const hit = cache.get('grades');
    if (hit && Date.now() - hit.at < 2 * TTL) return hit.value;
    // One request at a time: a prefetch and the view share it.
    if (!gradesInflight) gradesInflight = loadGrades().finally(() => { gradesInflight = null; });
    return gradesInflight;
  }

  /** Warm the cache in the background (menu open, hover). */
  function prefetchGrades() {
    gradeReport().catch(() => {});
  }

  async function loadGrades() {
    const response = await fetch('/grades/grades', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('grades ' + response.status);
    const doc = new DOMParser().parseFromString(await response.text(), 'text/html');
    const C = SGYR.courseNames;
    const rows = [];
    for (const li of doc.querySelectorAll('li.s-grades-course-item')) {
      const link = li.querySelector('a[role="button"]');
      if (!link) continue;
      const full = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
      const course = C.findCourse(full);
      const at = full.lastIndexOf(': ');
      const title = course ? course.title : (at > 0 ? full.slice(0, at) : full);
      const section = course ? course.section : (at > 0 ? full.slice(at + 2) : '');
      const id = course ? String(course.id) : '';
      const shown = C.display(title, section, id);
      if (shown.hidden) continue;
      const cell = li.querySelector('tr.course-row td.grade-column');
      const grade = cell ? cell.textContent.replace(/\s+/g, ' ').trim() : '';
      const value = parseFloat(grade);
      rows.push({ id, key: id || title, rawTitle: title, section, name: C.simplify(title).name, subject: C.subjectForId(id, title), grade: grade || '—', value: Number.isFinite(value) ? value : null, sort: shown.sort, items: gradeItems(li) });
    }
    if (!rows.length && !doc.querySelector(SGYR.sel.get('grades.courseList'))) {
      SGYR.reads.note('grades', false, 0, 'No course list on the Grade Report');
      throw SGYR.changedError('Grade Report');
    }
    SGYR.reads.note('grades', true, rows.length);
    rows.sort((a, b) => a.sort - b.sort);
    // Trend since the grade last changed: { key: { now, prev } }.
    const trend = (await SGYR.settingsStore.kv.get(TREND_KEY, {}).catch(() => ({}))) || {};
    for (const row of rows) {
      const t = trend[row.key];
      if (!t) trend[row.key] = { now: row.value, prev: null };
      else if (t.now !== row.value) { t.prev = t.now; t.now = row.value; }
      const prev = trend[row.key].prev;
      row.delta = row.value !== null && prev !== null && prev !== undefined ? Math.round((row.value - prev) * 100) / 100 : 0;
    }
    SGYR.settingsStore.kv.set(TREND_KEY, trend).catch(() => {});
    const entry = { at: Date.now(), value: rows };
    cache.set('grades', entry);
    SGYR.settingsStore.kv.set(GRADES_KEY, entry).catch(() => {});
    return rows;
  }

  /**
   * Graded items in one course of the Grade Report:
   * [{ key, title, url, due, score, max, status }] — status 'missing' |
   * 'collected' | '' (from Schoology's exception markers). Newest due first.
   */
  function gradeItems(li) {
    const items = [];
    for (const tr of li.querySelectorAll('tr.item-row')) {
      const link = tr.querySelector('.title-column a[href]');
      const titleEl = link || tr.querySelector('.title-column .title, .title-column');
      if (!titleEl) continue;
      const title = (link ? link.textContent : (titleEl.firstChild || titleEl).textContent || '').replace(/\s+/g, ' ').trim();
      // The link also holds a hidden type word ("…Pickleball 1assignment").
      const clean = title.replace(/\s*(assignment|assessment|discussion|test\/quiz|external tool|page|link|file|media album)$/i, '').trim();
      if (!clean) continue;
      const dueText = ((tr.querySelector('.due-date') || {}).textContent || '').replace(/^\s*Due\s*/i, '').trim();
      const gradeText = ((tr.querySelector('.grade-column') || {}).textContent || '').replace(/\s+/g, ' ');
      const m = /(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(gradeText);
      const exception = ((tr.querySelector('.exception-text') || {}).textContent || '').trim().toLowerCase();
      const href = link ? link.getAttribute('href') : '';
      items.push({
        key: href || clean,
        title: clean,
        url: /^\/(assignment|course|discussion|page|assessment)\//.test(href || '') ? href : '',
        due: dueText,
        score: m ? Number(m[1]) : null,
        max: m ? Number(m[2]) : null,
        status: /missing/.test(exception) ? 'missing' : /collect/.test(exception) ? 'collected' : ''
      });
    }
    return items.slice(0, 80);
  }

  const ITEMS_KEY = 'sgyrGradeItems';
  const RECENT_KEY = 'sgyrGradeRecent';

  /**
   * Missing work and recently graded items across the Grade Report:
   * { missing: [{ title, url, due, course, subject }], recent: [{ …, score, max, at }] }.
   * "Recent" compares item scores with the last read (kv 'sgyrGradeItems');
   * the first read only records, so old grades never flood in.
   */
  /** rows: an already-read Grade Report (e.g. the saved copy); else read it. */
  async function gradeDetails(given) {
    const rows = Array.isArray(given) ? given : await gradeReport();
    const missing = [];
    const now = {};
    const course = (r) => ({ course: r.name, subject: r.subject, courseId: r.id });
    for (const r of rows) {
      for (const it of r.items || []) {
        if (it.status === 'missing') missing.push(Object.assign({}, it, course(r)));
        if (it.score !== null) now[r.key + '|' + it.key] = it.score + '/' + it.max;
      }
    }
    const kv = SGYR.settingsStore.kv;
    const [before, recentSaved] = await Promise.all([kv.get(ITEMS_KEY, null).catch(() => null), kv.get(RECENT_KEY, []).catch(() => [])]);
    let recent = Array.isArray(recentSaved) ? recentSaved : [];
    if (before) {
      const fresh = [];
      for (const r of rows) {
        for (const it of r.items || []) {
          const k = r.key + '|' + it.key;
          if (now[k] && before[k] !== now[k]) fresh.push(Object.assign({ at: Date.now(), score: it.score, max: it.max }, { title: it.title, url: it.url }, course(r)));
        }
      }
      if (fresh.length) recent = fresh.concat(recent).slice(0, 20);
    }
    kv.set(ITEMS_KEY, now).catch(() => {});
    kv.set(RECENT_KEY, recent).catch(() => {});
    return { rows, missing, recent };
  }

  function gradesView({ onBack }) {
    const body = h('div', { class: 'sgyr-amv__body' }, skeleton(5));
    const revealLabel = h('span', { class: 'sgyr-amv__reveal-label' }, 'Show');
    const reveal = h('button', { type: 'button', class: 'sgyr-amv__pill-btn sgyr-amv__reveal', 'aria-pressed': 'false' }, icon('eye', { size: 13 }), revealLabel);
    const termBadge = h('span', { class: 'sgyr-amv__count', hidden: true });
    const PS = SGYR.powerschool;
    const psOn = !!(PS && PS.enabled());
    let showSchoology = false;
    const syncLabel = h('span', null, 'Sync PS');
    const syncBtn = psOn ? h('button', { type: 'button', class: 'sgyr-amv__pill-btn sgyr-amv__ps-btn' }, syncLabel) : null;
    const sgyToggle = psOn ? h('button', { type: 'button', class: 'sgyr-qs__link sgyr-amv__sgy-btn', hidden: true }, 'Show Schoology') : null;
    const psSignIn = psOn ? h('a', { class: 'sgyr-amv__all', href: PS.HOME_URL, target: '_blank', rel: 'noopener', hidden: true }, 'Sign in to PS') : null;
    const reportLink = h('a', { class: 'sgyr-button sgyr-button--primary sgyr-amv__new', href: '/grades/grades' }, 'Grade Report');
    const foot = psOn
      ? h('div', { class: 'sgyr-amv__foot sgyr-amv__foot--stacked' },
          h('div', { class: 'sgyr-amv__foot-row' },
            h('span', { class: 'sgyr-amv__meta' }, 'Hover a course to peek'),
            sgyToggle),
          h('div', { class: 'sgyr-amv__foot-row' },
            h('div', { class: 'sgyr-amv__foot-actions' }, syncBtn, psSignIn),
            reportLink))
      : h('div', { class: 'sgyr-amv__foot' },
          h('span', { class: 'sgyr-amv__meta' }, 'Hover a course to peek'),
          reportLink);
    const view = h('div', { class: 'sgyr-amv sgyr-amv--grades is-private', role: 'group', 'aria-label': 'Grades' },
      head('Grades', onBack, reveal, termBadge),
      body,
      foot);
    reveal.addEventListener('click', () => {
      const shown = view.classList.toggle('is-private') === false;
      reveal.setAttribute('aria-pressed', String(shown));
      revealLabel.textContent = shown ? 'Hide' : 'Show';
    });
    const meta = view.querySelector('.sgyr-amv__meta');
    let lastRows = null;
    let psData = null;
    let psTrends = {};

    async function updatePsTrends(data) {
      if (!data || !Array.isArray(data.courses)) return {};
      const trend = (await SGYR.settingsStore.kv.get(PS_TRENDS_KEY, {}).catch(() => ({}))) || {};
      const out = {};
      let dirty = false;
      for (const c of data.courses) {
        const key = String(c.id || c.name || '');
        const pct = c.current && c.current.percent !== null && Number.isFinite(c.current.percent) ? c.current.percent : null;
        if (!key || pct === null) continue;
        const t = trend[key];
        if (!t) {
          trend[key] = { now: pct, prev: null };
          dirty = true;
        } else if (t.now !== pct) {
          t.prev = t.now;
          t.now = pct;
          dirty = true;
        }
        const prev = trend[key].prev;
        out[key] = prev !== null && prev !== undefined ? Math.round((pct - prev) * 100) / 100 : 0;
      }
      if (dirty) SGYR.settingsStore.kv.set(PS_TRENDS_KEY, trend).catch(() => {});
      return out;
    }

    const trendChip = (delta) => {
      const up = delta > 0;
      const down = delta < 0;
      if (!up && !down) return null;
      const mag = Math.abs(delta);
      return h('span', {
        class: 'sgyr-amv__trend ' + (up ? 'is-up' : 'is-down'),
        title: (up ? 'Up ' : 'Down ') + mag + ' since it last changed'
      }, up ? '▲' : '▼', h('span', { class: 'sgyr-visually-hidden' }, (up ? ' up ' : ' down ') + mag));
    };

    const updateSyncLabel = () => {
      if (!syncBtn) return;
      if (psSignIn) psSignIn.hidden = true;
      if (psData && psData.syncedAt) {
        syncLabel.textContent = 'Sync PS';
        syncBtn.title = 'PowerSchool synced ' + PS.ageText(psData.syncedAt) + ' — click to refresh';
        if (psData.activeTerm) {
          termBadge.textContent = psData.activeTerm;
          termBadge.hidden = false;
        } else {
          termBadge.hidden = true;
        }
        if (sgyToggle) sgyToggle.hidden = false;
      } else {
        syncLabel.textContent = 'Sync PowerSchool';
        syncBtn.title = 'Fetch official grades from ps.wcasd.net';
        termBadge.hidden = true;
        if (sgyToggle) sgyToggle.hidden = true;
      }
    };

    const paint = (rows) => {
      lastRows = rows;
      if (!rows.length) { body.replaceChildren(failed('No grades yet.')); return; }
      const hasPs = !!(psOn && psData && psData.courses && psData.courses.length);
      body.replaceChildren(h('ul', { class: 'sgyr-amv__list' }, rows.map((r) => {
        const trendEl = trendChip(r.delta);
        const match = hasPs ? PS.matchCourse({ id: r.id, title: r.rawTitle || r.name, section: r.section || '' }, psData) : null;
        const psKey = match ? String(match.id || match.name || '') : '';
        const psTrendEl = psKey ? trendChip(psTrends[psKey] || 0) : null;
        let trailing;
        if (hasPs && match && !showSchoology) {
          trailing = [
            psTrendEl,
            h('span', {
              class: 'sgyr-amv__grade sgyr-amv__grade--ps' + (match.current ? '' : ' is-empty'),
              title: PS.summaryTitle(match)
            }, match.current ? match.current.display : '—')
          ];
        } else if (hasPs && showSchoology) {
          trailing = h('span', { class: 'sgyr-amv__grade-pair' },
            h('span', { class: 'sgyr-amv__grade-line' },
              h('span', { class: 'sgyr-amv__grade-src is-ps' }, (match && match.current && match.current.term) || psData.activeTerm || 'PS'),
              psTrendEl,
              h('span', { class: 'sgyr-amv__grade sgyr-amv__grade--ps' + (match && match.current ? '' : ' is-empty'), title: match ? PS.summaryTitle(match) : '' }, match && match.current ? match.current.display : '—')),
            h('span', { class: 'sgyr-amv__grade-line' },
              h('span', { class: 'sgyr-amv__grade-src' }, 'SGY'),
              trendEl,
              h('span', { class: 'sgyr-amv__grade' + (r.value === null ? ' is-empty' : '') }, r.grade)));
        } else {
          trailing = [trendEl, h('span', { class: 'sgyr-amv__grade' + (r.value === null ? ' is-empty' : '') }, r.grade)];
        }
        return h('li', null, h('a', { class: 'sgyr-amv__row sgyr-amv__grade-row', href: r.id ? '/course/' + r.id + '/student_grades' : '/grades/grades' },
          h('span', { class: 'sgyr-amv__lead sgyr-am__icon sgyr-subject-chip', 'data-sgyr-subject': r.subject, 'aria-hidden': 'true' }),
          h('span', { class: 'sgyr-amv__lines' }, h('span', { class: 'sgyr-amv__text is-line' }, r.name)),
          trailing));
      })));
    };

    if (psOn) {
      if (sgyToggle) {
        sgyToggle.addEventListener('click', () => {
          showSchoology = !showSchoology;
          sgyToggle.textContent = showSchoology ? 'Hide Schoology' : 'Show Schoology';
          if (lastRows) paint(lastRows);
        });
      }
      PS.load().then(async (d) => {
        if (d) {
          psData = d;
          psTrends = await updatePsTrends(d);
          updateSyncLabel();
          if (lastRows) paint(lastRows);
        }
        return PS.ensureFresh();
      }).then(async (fresh) => {
        if (fresh && (!psData || fresh.syncedAt !== psData.syncedAt)) {
          psData = fresh;
          psTrends = await updatePsTrends(fresh);
          updateSyncLabel();
          if (lastRows) paint(lastRows);
        }
      }).catch(() => {});
      if (syncBtn) {
        syncBtn.addEventListener('click', async () => {
          syncBtn.disabled = true;
          syncLabel.textContent = 'Syncing…';
          if (psSignIn) psSignIn.hidden = true;
          const res = await PS.requestSync({ ask: true });
          syncBtn.disabled = false;
          if (res.ok) {
            psData = res.data;
            psTrends = await updatePsTrends(res.data);
            updateSyncLabel();
            if (lastRows) paint(lastRows);
          } else if (res.reason === 'signed-out') {
            syncLabel.textContent = 'Signed out';
            if (psSignIn) psSignIn.hidden = false;
          } else {
            syncLabel.textContent = 'Retry PS';
          }
        });
      }
      updateSyncLabel();
    }

    live(view, cachedGrades, gradeReport, paint,
      (err) => body.replaceChildren(failed(failText(err, 'Grade Report'))),
      (on) => { meta.textContent = on ? 'Updating…' : 'Hover a course to peek'; });
    return view;
  }

  /** Forget in-memory copies so the next read goes to Schoology (Developer view). */
  function clearCache() {
    cache.clear();
  }

  SGYR.accountViews = Object.freeze({ rowAction, unreadAdjust, onCounts, clearCache, gradeDetails, cachedGrades, dueSummary, dueView, gradeReport, gradesView, prefetch, prefetchGrades, savedFeed, notifications, messages, nextEvent, upcoming, notificationsView, messagesView, profileView });
})();
