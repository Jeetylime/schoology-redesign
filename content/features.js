/*
 * Redesign for Schoology — feature pack (docs/FEATURE-IDEAS.md, 1.0.119).
 *
 * Shared local state and helpers other modules call (SGYR.features):
 *  - isTest(title): tests, quizzes and exams stand out everywhere.
 *  - Snooze: hide a To-Do item from counts until a time you pick.
 *  - Time estimates: minutes per assignment, totalled on Home.
 *  - Grade goals: a target percentage per course.
 *  - .ics downloads for a single assignment.
 *  - Break countdown from the built-in school calendar.
 * Page modules (registered here):
 *  - features-global: class timer in the tab title, focus mode,
 *    Test tomorrow / Tomorrow preview / overdue / Friday recap pop-outs,
 *    the toolbar badge summary (read by background/service-worker.js).
 *  - features-course: Due in this class, teacher contact, course notes and
 *    "New" dots on course Materials pages.
 *  - features-item: "Add to menu" on materials and assignments, plus status
 *    from PowerSchool and "Add to calendar" on assignment pages.
 *  - features-messages: a filter box on /messages.
 *  - Week planner (a dialog) and school-schedule sharing (files).
 * Everything here is stored on this device (chrome.storage.local) and only
 * reads Schoology / PowerSchool data the extension already has.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.features) return;

  const { h, owned, icon, patchAttr, restoreAttr, text } = SGYR.dom;
  const T = SGYR.time;
  const kv = () => SGYR.settingsStore.kv;
  const S = () => SGYR.schedule;
  const DAY = 864e5;
  const settings = () => SGYR.state.settings || {};

  /* Shared state ---------------------------------------------------------------- */

  const KEYS = Object.freeze({
    snooze: 'sgyrSnoozed',       // { url: untilMs }
    est: 'sgyrEstimates',        // { url: minutes }
    goals: 'sgyrGradeGoals',     // { courseName: percent }
    once: 'sgyrFeatOnce',        // { key: ms }
    seen: 'sgyrCourseSeen',      // { courseId: { at, urls: [] } }
    gradesSeen: 'sgyrGradesSeen' // { key: 1 } graded items already seen
  });
  const store = { snooze: {}, est: {}, goals: {}, once: {} };
  const listeners = new Set();
  let loading = null;

  function ready() {
    if (!loading) {
      loading = Promise.all(['snooze', 'est', 'goals', 'once'].map((k) => kv().get(KEYS[k], {})
        .then((v) => { store[k] = v && typeof v === 'object' ? v : {}; })
        .catch(() => {}))).then(prune);
    }
    return loading;
  }

  function prune() {
    const now = Date.now();
    let changed = false;
    for (const [url, until] of Object.entries(store.snooze)) {
      if (!(until > now)) { delete store.snooze[url]; changed = true; }
    }
    if (changed) kv().set(KEYS.snooze, store.snooze).catch(() => {});
    let onceChanged = false;
    for (const [k, at] of Object.entries(store.once)) {
      if (!(at > now - 21 * DAY)) { delete store.once[k]; onceChanged = true; }
    }
    if (onceChanged) kv().set(KEYS.once, store.once).catch(() => {});
  }

  function save(k) {
    kv().set(KEYS[k], store[k]).catch(() => {});
    for (const fn of listeners) SGYR.safe('features listener', () => fn(k));
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /** True the first time a key is seen (remembered for three weeks). */
  function once(key) {
    if (store.once[key]) return false;
    store.once[key] = Date.now();
    kv().set(KEYS.once, store.once).catch(() => {});
    return true;
  }

  /* Tests ------------------------------------------------------------------------- */

  const TEST_RE = /\b(test|quiz|exam|assessment|midterm|final exam|unit test|checkpoint)\b/i;
  const isTest = (title) => TEST_RE.test(title || '');

  /* Snooze -------------------------------------------------------------------------- */

  const isSnoozed = (url) => !!(url && store.snooze[url] > Date.now());
  const snoozedUntil = (url) => (isSnoozed(url) ? store.snooze[url] : 0);

  /** Tomorrow at 7 AM (or the next school morning when there is a schedule). */
  function nextMorning(from) {
    const base = new Date(from || Date.now());
    let d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1, 7, 0, 0);
    try {
      const next = S() && S().nextSchoolDay(base);
      if (next && next.date && next.date - d < 4 * DAY) d = new Date(next.date.getFullYear(), next.date.getMonth(), next.date.getDate(), 7, 0, 0);
    } catch (err) { /* keep tomorrow */ }
    return d.getTime();
  }

  function snooze(url, until) {
    if (!url) return;
    if (until) store.snooze[url] = until;
    else delete store.snooze[url];
    save('snooze');
  }

  /* Time estimates -------------------------------------------------------------- */

  const ESTIMATES = [15, 30, 45, 60, 90, 120, 180];
  const estimate = (url) => (url && Number.isFinite(store.est[url]) ? store.est[url] : 0);

  function setEstimate(url, minutes) {
    if (!url) return;
    const n = Number(minutes);
    if (n > 0 && n <= 600) store.est[url] = Math.round(n);
    else delete store.est[url];
    // Keep the map small: estimates for at most 200 items.
    const keys = Object.keys(store.est);
    if (keys.length > 200) for (const k of keys.slice(0, keys.length - 200)) delete store.est[k];
    save('est');
  }

  function minutesText(mins) {
    if (!mins) return '';
    const hr = Math.floor(mins / 60);
    const m = mins % 60;
    return hr ? hr + ' h' + (m ? ' ' + m + ' m' : '') : m + ' m';
  }

  /* Grade goals ------------------------------------------------------------------ */

  const goalFor = (key) => (key && Number.isFinite(store.goals[key]) ? store.goals[key] : null);

  function setGoal(key, pct) {
    if (!key) return;
    const n = Number(pct);
    if (n > 0 && n <= 110) store.goals[key] = n;
    else delete store.goals[key];
    save('goals');
  }

  /* .ics for one item ------------------------------------------------------------ */

  function icsEscape(s) {
    return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }

  function icsStamp(d) {
    return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  }

  /** Download a single-event calendar file: { title, due: Date, url, course, test }. */
  function downloadIcs(item) {
    if (!item || !(item.due instanceof Date) || Number.isNaN(item.due.getTime())) return;
    const start = new Date(item.due.getTime() - 30 * 60000);
    const link = item.url ? new URL(item.url, location.origin).href : location.href;
    const lines = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Redesign for Schoology//EN', 'CALSCALE:GREGORIAN',
      'BEGIN:VEVENT',
      'UID:' + icsStamp(item.due) + '-' + Math.abs(hash(link)) + '@schoology-redesign',
      'DTSTAMP:' + icsStamp(new Date()),
      'DTSTART:' + icsStamp(start),
      'DTEND:' + icsStamp(item.due),
      'SUMMARY:' + icsEscape((item.test ? 'Test: ' : 'Due: ') + item.title),
      'DESCRIPTION:' + icsEscape([item.course, link].filter(Boolean).join('\n')),
      'URL:' + link,
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEscape(item.title), 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'
    ];
    const blob = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/calendar' });
    const a = h('a', { href: URL.createObjectURL(blob), download: (item.title || 'assignment').replace(/[^\w\- ]+/g, '').trim().slice(0, 60) + '.ics' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  function hash(s) {
    let x = 0;
    for (let i = 0; i < s.length; i += 1) x = ((x << 5) - x + s.charCodeAt(i)) | 0;
    return x;
  }

  /* Break countdown --------------------------------------------------------------- */

  /** The next break of 2+ school days: { label, from, to, schoolDays } or null. */
  function nextBreak(at) {
    const sched = S();
    if (!sched || !sched.upcomingBuiltIn) return null;
    const now = at || SGYR.clock.now();
    let list = [];
    try { list = sched.upcomingBuiltIn(6, now); } catch (err) { return null; }
    const today = sched.ymd(now);
    for (const b of list) {
      if (b.kind !== 'off') continue;
      const span = Math.round((b.to - b.from) / DAY) + 1;
      if (span < 2 && !/break|recess|vacation|holiday/i.test(b.label)) continue;
      // Already in it: nothing to count down to.
      if (sched.ymd(b.from) <= today) return { label: b.label, from: b.from, to: b.to, schoolDays: 0, now: true };
      let days = 0;
      for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d < b.from; d = new Date(d.getTime() + DAY)) {
        if (sched.isSchoolDay(d)) days += 1;
      }
      return { label: b.label, from: b.from, to: b.to, schoolDays: days };
    }
    return null;
  }

  function breakText(at) {
    const b = nextBreak(at);
    if (!b) return '';
    if (b.now) return b.label + ' · back ' + new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date(b.to.getTime() + DAY));
    if (b.schoolDays > 30) return '';
    return b.label + ' in ' + b.schoolDays + (b.schoolDays === 1 ? ' school day' : ' school days');
  }

  /* Course helpers ------------------------------------------------------------------ */

  function courseById(id) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    return dir && dir.courses ? dir.courses.find((c) => String(c.id) === String(id)) || null : null;
  }

  const courseName = (c) => (c ? SGYR.courseNames.simplify(c.title).name : '');
  // Where space is tight (tab title, planner, popup): "Organic Chem", or your own short name.
  const shortName = (c) => (c ? SGYR.courseNames.short(c.title, c.id) : '');
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

  /** The PowerSchool course for a Schoology course (or null). */
  async function psCourseFor(course) {
    const PS = SGYR.powerschool;
    if (!course || !PS || !PS.enabled()) return null;
    const data = await PS.load().catch(() => null);
    if (!data) return null;
    const match = PS.matchCourse({ id: course.id, title: course.title, section: course.section || '' }, data);
    return match ? { match, data } : null;
  }

  async function readLocal(key) {
    try {
      const got = await chrome.storage.local.get(key);
      return got ? got[key] : null;
    } catch (err) { return null; }
  }

  /** Every PowerSchool assignment list saved so far: [{ course, assignments }]. */
  async function psAssignmentLists() {
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled()) return [];
    const [data, scores] = await Promise.all([PS.load().catch(() => null), readLocal(PS.SCORES_KEY)]);
    if (!data || !scores || typeof scores !== 'object') return [];
    const out = [];
    for (const c of data.courses) {
      const urls = Object.values(c.terms || {}).map((t) => t && t.url).filter(Boolean);
      for (const url of urls) {
        const k = PS.scoreCacheKey(url);
        const entry = k && scores[k];
        if (entry && Array.isArray(entry.assignments)) out.push({ course: c, term: (Object.entries(c.terms).find(([, t]) => t && t.url === url) || [])[0] || '', assignments: entry.assignments, syncedAt: entry.syncedAt || 0 });
      }
    }
    return out;
  }

  const normTitle = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  /* Pop-outs ---------------------------------------------------------------------------- */

  /** force: show even when pop-outs are set to fewer (Developer tests). */
  function pop(item, force) {
    if (SGYR.island && SGYR.island.show) SGYR.safe('feature pop-out', () => SGYR.island.show(item, force));
  }

  async function dueList() {
    const home = SGYR.homePage;
    return home && home.cachedDue ? home.cachedDue().catch(() => []) : [];
  }

  async function checkPopouts() {
    if (!SGYR.island || SGYR.minimal()) return;
    await ready();
    const sched = S();
    const now = SGYR.clock.now();
    const today = sched ? sched.ymd(now) : now.toDateString();
    const items = (await dueList()).filter((i) => !isSnoozed(i.url));
    const st = sched ? sched.status(now) : null;
    const schoolDone = !st || st.state === 'after' || st.state === 'off';

    // Overdue: once a day, from 7 AM.
    const overdue = items.filter((i) => i.bucket === 'overdue');
    if (overdue.length && now.getHours() >= 7 && once('overdue:' + today)) {
      pop({ id: 'overdue', icon: 'alert', tone: 'red', priority: 2, duration: 6500, href: '/home', text: overdue.length === 1 ? '1 overdue assignment' : overdue.length + ' overdue assignments', sub: overdue[0].title });
    }

    // Test tomorrow: from 3 PM the day before.
    const tests = items.filter((i) => i.bucket === 'tomorrow' && isTest(i.title));
    if (tests.length && now.getHours() >= 15 && once('test-tomorrow:' + today)) {
      pop({ id: 'test-tomorrow', icon: 'target', tone: 'amber', priority: 3, duration: 7000, href: tests[0].url, text: tests.length === 1 ? 'Test tomorrow' : tests.length + ' tests tomorrow', sub: [tests[0].course, tests[0].title].filter(Boolean).join(' · ') });
    }

    // Tomorrow preview: after the last bell on a school day.
    if (sched && st && st.state === 'after' && st.nextDay && once('tomorrow:' + today)) {
      const nd = st.nextDay;
      const first = (() => {
        const classes = sched.classesOn(nd.day);
        const bells = sched.bellsFor(nd.date);
        const slot = bells.find((b) => classes.get(b.id));
        return slot ? shortName(classes.get(slot.id)) : '';
      })();
      const ymdNext = sched.ymd(nd.date);
      const dueNext = items.filter((i) => i.due && sched.ymd(i.due) === ymdNext);
      const testNext = dueNext.filter((i) => isTest(i.title)).length;
      const isTomorrow = Math.round((nd.date - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / DAY) === 1;
      const when = isTomorrow ? 'Tomorrow' : new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(nd.date);
      pop({
        id: 'tomorrow', icon: 'sunrise', tone: 'blue', priority: 1, duration: 7000, run: () => openPlanner(),
        text: (S().rotates() ? when + ': Day ' + nd.day : when) + (first ? (S().rotates() ? ' · ' : ': ') + first + ' first' : ''),
        sub: [dueNext.length ? dueNext.length + ' due' : 'Nothing due', testNext ? testNext + (testNext === 1 ? ' test' : ' tests') : ''].filter(Boolean).join(' · ')
      });
    }

    // Friday recap: after school on the last school day of the week.
    if (sched && schoolDone && now.getDay() === 5 && now.getHours() >= 14 && once('recap:' + today)) {
      const nextWeek = items.filter((i) => i.due && i.due - now < 8 * DAY && i.due > now);
      const nextTests = nextWeek.filter((i) => isTest(i.title)).length;
      const doneCount = await kv().get('sgyrDoneItems', {}).then((d) => Object.values(d || {}).filter((t) => t > now - 7 * DAY).length).catch(() => 0);
      pop({
        id: 'recap', icon: 'sparkle', tone: 'accent', priority: 1, duration: 8000, run: () => openPlanner(),
        text: 'Week done' + (doneCount ? ' · ' + doneCount + ' checked off' : ''),
        sub: 'Next week: ' + nextWeek.length + ' due' + (nextTests ? ' · ' + nextTests + (nextTests === 1 ? ' test' : ' tests') : '') + (overdue.length ? ' · ' + overdue.length + ' overdue' : '')
      });
    }
  }

  /* New posts in Recent Activity ------------------------------------------------------------ */

  // Home records the newest post you've seen (kv sgyrFeedSeen, content/pages/home.js).
  // Every few minutes (one check shared by all tabs) Schoology's feed is read,
  // and posts newer than that and than the last alert get one pop-out, which
  // opens Home showing just the new posts.
  const FEED_SEEN_KEY = 'sgyrFeedSeen';
  const FEED_ALERT_KEY = 'sgyrFeedAlert'; // { at: last check, ts: newest post announced }
  const FEED_GAP = 4 * 60 * 1000;

  const feedPosts = (html) => (SGYR.feedParse ? SGYR.feedParse.posts(html) : []);

  /** Newest post already on screen (Home's own feed), or 0. */
  function shownFeedTs() {
    const list = document.querySelector('ul.s-edge-feed');
    if (!list) return 0;
    return Math.max(0, ...Array.from(list.querySelectorAll(':scope > li[timestamp]'), (li) => Number(li.getAttribute('timestamp')) || 0));
  }

  /**
   * test (Developer → Pop-outs): read the feed now and treat the two newest
   * posts as unseen, without touching what's remembered. Returns a short
   * result for the button.
   */
  async function checkFeed(test) {
    const s = SGYR.state.settings;
    if (!SGYR.island || !s) return 'Pop-outs aren’t running here';
    // Pop-out (feedAlerts) and/or desktop notification (desktopNotify + notifyPosts).
    const popOn = !SGYR.minimal() && s.feedAlerts !== false && s.popouts !== 'off';
    const deskOn = !!(s.desktopNotify && s.notifyPosts !== false);
    if (!test && !popOn && !deskOn) return 'Off';
    const kv = SGYR.settingsStore.kv;
    const [seen, saved] = await Promise.all([kv.get(FEED_SEEN_KEY, 0).catch(() => 0), kv.get(FEED_ALERT_KEY, null).catch(() => null)]);
    const last = saved && typeof saved === 'object' ? saved : { at: 0, ts: 0 };
    if (!test) {
      if (Date.now() - (Number(last.at) || 0) < FEED_GAP) return 'Checked recently';
      // Claim this round first so other open tabs skip it.
      await kv.set(FEED_ALERT_KEY, { at: Date.now(), ts: Number(last.ts) || 0 }).catch(() => {});
    }
    const response = await fetch('/home/feed?page=0', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    if (!response.ok) return 'Schoology answered ' + response.status;
    const data = await response.json().catch(() => null);
    const posts = feedPosts((data && data.output) || '');
    if (SGYR.reads) SGYR.reads.note('recentActivity', posts.length > 0 || /s-edge-feed/.test((data && data.output) || ''), posts.length);
    if (!posts.length) return 'No posts found';
    const newest = Math.max(...posts.map((p) => p.ts));
    const byAge = posts.map((p) => p.ts).sort((a, b) => b - a);
    const floor = test ? (byAge[2] || 1) : Math.max(Number(seen) || 0, Number(last.ts) || 0, shownFeedTs());
    if (!test) await kv.set(FEED_ALERT_KEY, { at: Date.now(), ts: Math.max(newest, Number(last.ts) || 0) }).catch(() => {});
    if (!floor) return 'First check: remembered'; // first check ever: just remember where the feed is
    const fresh = SGYR.feedParse.newerThan(posts, floor);
    if (!fresh.length) return 'No new posts';
    const first = fresh[0];
    const where = first.realm ? SGYR.courseNames.simplify(first.realm).name || first.realm : '';
    const onHome = (SGYR.state.page || {}).type === 'home';
    if (!test && deskOn && SGYR.desktopNotify) SGYR.desktopNotify.posts(fresh);
    if (!test && !popOn) return fresh.length + ' new';
    pop({
      id: 'feed-new', icon: 'inbox', tone: 'blue', priority: 2, duration: 7500,
      text: fresh.length === 1 ? 'New post' + (where ? ' · ' + where : '') : fresh.length + ' new posts in Recent Activity',
      sub: fresh.length === 1 ? [first.author, first.text].filter(Boolean).join(': ') : 'Latest: ' + [first.author, where].filter(Boolean).join(' in '),
      // On Home they aren't in the list yet: reload it, showing just the new ones.
      run: () => { if (onHome) { location.hash = 'sgyr-new'; location.reload(); } else location.href = '/home#sgyr-new'; }
    }, test);
    return fresh.length + ' new';
  }

  /* Toolbar badge summary (background/service-worker.js reads it) ------------------- */

  const BADGE_KEY = 'sgyrBadgeSummary';

  async function writeSummary() {
    await ready();
    if (SGYR.clock.pretending) return; // the toolbar badge always shows the real day
    const items = (await dueList()).filter((i) => !isSnoozed(i.url));
    const now = SGYR.clock.now();
    const sched = S();
    const st = sched ? sched.status(now) : null;
    const slotOut = (slot) => (slot ? { label: slot.label, course: slot.course ? shortName(slot.course) : '', start: slot.start, end: slot.end } : null);
    const summary = {
      at: Date.now(),
      day: st && st.day && SGYR.schedule.rotates() ? st.day : null,
      today: items.filter((i) => i.bucket === 'today').length,
      overdue: items.filter((i) => i.bucket === 'overdue').length,
      tomorrow: items.filter((i) => i.bucket === 'tomorrow').length,
      tests: items.filter((i) => isTest(i.title) && (i.bucket === 'today' || i.bucket === 'tomorrow')).length,
      items: items.filter((i) => i.bucket !== 'later').slice(0, 8).map((i) => ({ title: i.title, course: i.course, due: i.due ? i.due.getTime() : 0, bucket: i.bucket, url: new URL(i.url, location.origin).href, test: isTest(i.title) })),
      slots: st && st.slots ? st.slots.map(slotOut) : [],
      nextDay: st && st.nextDay ? { day: SGYR.schedule.rotates() ? st.nextDay.day : null, date: st.nextDay.date.getTime() } : null,
      origin: location.origin,
      badge: settings().toolbarBadge !== false
    };
    try { await chrome.storage.local.set({ [BADGE_KEY]: summary }); } catch (err) { /* context gone */ }
  }

  /* Class timer in the tab title -------------------------------------------------------- */

  const TITLE_MARK = /^◷ [^—]{1,60} — /;
  let titleTimer = 0;
  let titleObserver = null;

  function paintTitle() {
    const base = document.title.replace(TITLE_MARK, '');
    let prefix = '';
    const sched = S();
    if (settings().tabTimer !== false && sched) {
      const st = sched.status(SGYR.clock.now());
      if (st.state === 'class' && st.now) {
        const left = Math.max(0, sched.minutesUntil(st.now.end));
        prefix = '◷ ' + left + 'm · ' + (shortName(st.now.course) || st.now.label) + ' — ';
      } else if (st.state === 'passing' && st.next) {
        prefix = '◷ Next in ' + Math.max(0, sched.minutesUntil(st.next.start)) + 'm · ' + (shortName(st.next.course) || st.next.label) + ' — ';
      }
    }
    const next = prefix + base;
    if (document.title !== next) document.title = next;
  }

  function startTitle() {
    titleTimer = stopTick(titleTimer);
    paintTitle();
    // Runs in background tabs too: the title is read from other tabs.
    titleTimer = SGYR.ticker.every(30 * 1000, paintTitle, { background: true });
    // Schoology (and names.js) rewrite the title: put the prefix back.
    const el = document.querySelector('head > title');
    if (el && !titleObserver) {
      titleObserver = new MutationObserver(() => { if (!TITLE_MARK.test(document.title)) paintTitle(); });
      titleObserver.observe(el, { childList: true, characterData: true, subtree: true });
    }
  }

  function stopTitle() {
    titleTimer = stopTick(titleTimer);
    if (titleObserver) { titleObserver.disconnect(); titleObserver = null; }
    if (TITLE_MARK.test(document.title)) document.title = document.title.replace(TITLE_MARK, '');
  }

  /* Focus mode ---------------------------------------------------------------------------- */

  const FOCUS_KEY = 'sgyrFocusMode';

  function focusOn() {
    try { return sessionStorage.getItem(FOCUS_KEY) === 'on'; } catch (err) { return false; }
  }

  function setFocus(on) {
    try { if (on) sessionStorage.setItem(FOCUS_KEY, 'on'); else sessionStorage.removeItem(FOCUS_KEY); } catch (err) { /* private */ }
    SGYR.appearance.setFlag('focus-mode', on ? 'on' : null);
    paintFocusExit(on);
    if (SGYR.a11y && SGYR.a11y.announce) SGYR.a11y.announce(on ? 'Focus mode on. Press the shortcut or Exit focus to leave.' : 'Focus mode off.');
  }

  let focusExit = null;
  function paintFocusExit(on) {
    if (focusExit) { focusExit.remove(); focusExit = null; }
    if (!on) return;
    focusExit = owned(h('button', { type: 'button', class: 'sgyr-focus-exit', on: { click: () => setFocus(false) } }, icon('close', { size: 14 }), 'Exit focus'));
    document.body.append(focusExit);
  }

  const toggleFocus = () => setFocus(!focusOn());

  /* Light modals (no showModal(): see SGYR.dom.lightModal) ---------------------------------- */

  /** Show a dialog over its own backdrop; returns a close function. */
  function openModal(dialog, onClosed) {
    const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      modal.hide();
      const backdrop = dialog.previousElementSibling;
      if (backdrop && backdrop.classList.contains('sgyr-light-backdrop')) backdrop.remove();
      dialog.remove();
      if (onClosed) onClosed();
      if (back && back.isConnected) back.focus({ preventScroll: true });
    };
    const modal = SGYR.dom.lightModal(dialog, close);
    document.body.append(dialog);
    modal.show();
    const first = dialog.querySelector('a[href], button:not([disabled])');
    if (first) first.focus({ preventScroll: true });
    return close;
  }

  /* Week planner ----------------------------------------------------------------------------- */

  let planner = null;
  let closePlannerFn = null;

  let plannerOpening = false;

  async function openPlanner() {
    const sched = S();
    if (!sched || plannerOpening) return;
    closePlanner();
    plannerOpening = true;
    try { await buildPlanner(sched); } finally { plannerOpening = false; }
  }

  async function buildPlanner(sched) {
    await ready();
    const items = (await dueList()).filter((i) => !isSnoozed(i.url));
    let events = [];
    try { events = SGYR.accountViews && SGYR.accountViews.upcoming ? await SGYR.accountViews.upcoming() : []; } catch (err) { events = []; }
    const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
    const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    const days = [];
    let d = SGYR.clock.now();
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    for (let i = 0; i < 14 && days.length < 5; i += 1, d = new Date(d.getTime() + DAY)) {
      const dow = d.getDay();
      if (dow === 0 || dow === 6) continue;
      days.push(new Date(d));
    }
    const overdue = items.filter((i) => i.bucket === 'overdue');
    const col = (date) => {
      const key = sched.ymd(date);
      const day = sched.dayOf(date);
      const kind = day ? sched.kindOf(date) : '';
      const off = !day ? (sched.offReason(date) || 'No school') : '';
      const classes = day ? sched.classesOn(day) : new Map();
      const bells = day ? sched.bellsFor(date) : [];
      const due = items.filter((i) => i.due && sched.ymd(i.due) === key);
      const evs = events.filter((e) => { const p = new Date(e.date); return !Number.isNaN(p.getTime()) && sched.ymd(p) === key; });
      const mins = due.reduce((n, i) => n + estimate(i.url), 0);
      return h('section', { class: 'sgyr-plan__day' + (key === sched.ymd(SGYR.clock.now()) ? ' is-today' : '') + (off ? ' is-off' : '') },
        h('header', { class: 'sgyr-plan__head' },
          h('strong', null, fmtDay.format(date)),
          day ? (sched.rotates() ? h('span', { class: 'sgyr-plan__badge' }, 'Day ' + day) : null) : h('span', { class: 'sgyr-plan__badge is-off' }, off),
          kind && kind !== 'regular' ? h('span', { class: 'sgyr-plan__badge is-' + kind }, kind === 'half' ? 'Half day' : 'Delay') : null),
        due.length ? h('ul', { class: 'sgyr-plan__due' }, due.map((i) => h('li', { class: isTest(i.title) ? 'is-test' : '' },
          h('a', { href: i.url }, isTest(i.title) ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null, i.title),
          h('span', { class: 'sgyr-plan__meta' }, [i.course, i.due ? fmtTime.format(i.due) : '', estimate(i.url) ? '≈ ' + minutesText(estimate(i.url)) : ''].filter(Boolean).join(' · '))))) : h('p', { class: 'sgyr-plan__empty' }, off ? '' : 'Nothing due'),
        mins ? h('p', { class: 'sgyr-plan__total' }, '≈ ' + minutesText(mins) + ' of work') : null,
        evs.length ? h('ul', { class: 'sgyr-plan__events' }, evs.map((e) => h('li', null, icon('calendar', { size: 12 }), h('a', { href: e.url || '/calendar' }, e.title)))) : null,
        bells.length ? h('ol', { class: 'sgyr-plan__classes' }, bells.map((b) => {
          const c = classes.get(b.id);
          return c ? h('li', null, h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': SGYR.courseNames.subjectForId(c.id, c.title), 'aria-hidden': 'true' }), h('a', { href: '/course/' + c.id + '/materials' }, shortName(c)), h('span', { class: 'sgyr-plan__time' }, sched.timeLabel(b.start))) : null;
        }).filter(Boolean)) : null);
    };
    planner = owned(h('dialog', { class: 'sgyr-plan', 'aria-labelledby': 'sgyr-plan-title' },
      h('header', { class: 'sgyr-plan__top' },
        h('div', null,
          h('h2', { id: 'sgyr-plan-title' }, 'Week planner'),
          h('p', { class: 'sgyr-plan__sub' }, [overdue.length ? overdue.length + ' overdue' : '', breakText()].filter(Boolean).join(' · ') || 'The next five school days')),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: closePlanner } }, icon('close', { size: 16 }))),
      overdue.length ? h('div', { class: 'sgyr-plan__overdue' }, icon('alert', { size: 14 }), h('span', null, 'Overdue: '), overdue.slice(0, 3).map((i, n) => h('a', { href: i.url }, (n ? ', ' : '') + i.title))) : null,
      h('div', { class: 'sgyr-plan__grid' }, days.map(col))));
    closePlannerFn = openModal(planner, () => { planner = null; closePlannerFn = null; });
  }

  function closePlanner() {
    if (closePlannerFn) closePlannerFn();
  }

  /* Study hall: a priorities screen ---------------------------------------------------------------- */

  const STUDY_RE = /\bstudy\s*hall\b|\bSH\d{1,2}\b|\bflex\s*(period|time)\b|\bstudy\s*period\b/i;
  const isStudyHall = (course) => !!(course && STUDY_RE.test(course.title || ''));

  /** { slot, left (min), end } while you're in a study hall, else null. */
  function studyHallNow(at) {
    const sched = S();
    if (!sched) return null;
    let st;
    try { st = sched.status(at || SGYR.clock.now()); } catch (err) { return null; }
    if (st.state !== 'class' || !st.now || !isStudyHall(st.now.course)) return null;
    return { slot: st.now, left: Math.max(0, sched.minutesUntil(st.now.end, at)), progress: sched.progress(st.now, at) };
  }

  /**
   * Everything worth doing, most important first: overdue and missing work,
   * then tests coming up, then by due date. Each gets a reason and a score.
   */
  async function priorities() {
    await ready();
    const now = SGYR.clock.now();
    const items = (await dueList()).filter((i) => !isSnoozed(i.url));
    const out = [];
    const hoursLeft = (d) => (d - now) / 3600000;
    const dayName = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'long' }).format(d);
    const time = (d) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
    for (const i of items) {
      const test = isTest(i.title);
      let score = 20;
      let why = '';
      if (i.bucket === 'overdue') {
        const days = i.due ? Math.max(1, Math.round((now - i.due) / DAY)) : 1;
        score = 100 + Math.min(days, 14);
        why = 'Overdue' + (i.due ? ' · ' + (days === 1 ? '1 day' : days + ' days') : '');
      } else if (i.due) {
        const hl = hoursLeft(i.due);
        if (test && hl < 48) { score = 92 - hl / 4; why = (i.bucket === 'today' ? 'Test today' : 'Test tomorrow') + ' · study for it'; }
        else if (i.bucket === 'today') { score = 88 - hl; why = 'Due tonight · ' + time(i.due); }
        else if (test && hl < 24 * 5) { score = 78 - hl / 12; why = 'Test ' + dayName(i.due); }
        else if (i.bucket === 'tomorrow') { score = 72; why = 'Due tomorrow · ' + time(i.due); }
        else if (i.bucket === 'week') { score = 55 - hl / 24; why = 'Due ' + dayName(i.due); }
        else { score = 30 - Math.min(hl / 24, 20); why = 'Due ' + new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(i.due); }
      }
      // Quick wins float up a little among equals.
      const est = estimate(i.url);
      if (est && est <= 20) score += 2;
      out.push({ kind: 'todo', title: i.title, course: i.course, url: i.url, due: i.due, test, score, why, est });
    }
    // Missing work from PowerSchool that isn't already on the To-Do list.
    const seen = new Set(out.map((o) => normTitle(o.title)));
    for (const l of await psAssignmentLists().catch(() => [])) {
      for (const a of l.assignments) {
        if (!(a.flags || []).includes('missing') || seen.has(normTitle(a.title))) continue;
        seen.add(normTitle(a.title));
        // Open the class in Schoology (where the work is), else the Grades page.
        const short = SGYR.courseNames.simplify(l.course.name).name;
        const dir = SGYR.destinations && SGYR.destinations.snapshot();
        const sc = (SGYR.courseNames.findCourse && SGYR.courseNames.findCourse(l.course.name))
          || (dir && short ? dir.courses.find((c) => SGYR.courseNames.simplify(c.title).name === short) : null);
        out.push({ kind: 'missing', title: a.title, course: SGYR.courseNames.simplify(l.course.name).name || l.course.name, url: sc && sc.id ? '/course/' + sc.id + '/materials' : '/grades/grades', due: null, test: false, score: 96, why: 'Missing in PowerSchool', est: 0 });
      }
    }
    return out.sort((a, b) => b.score - a.score);
  }

  async function markDone(url) {
    if (!url) return;
    const done = await kv().get('sgyrDoneItems', {}).catch(() => ({}));
    const next = Object.assign({}, done && typeof done === 'object' ? done : {}, { [url]: Date.now() });
    await kv().set('sgyrDoneItems', next).catch(() => {});
  }

  let studyDialog = null;
  let studyTimer = 0;
  let closeStudyFn = null;

  function closeStudyHall() {
    studyTimer = stopTick(studyTimer);
    if (closeStudyFn) closeStudyFn();
  }

  let studyOpening = false;

  async function openStudyHall() {
    if (studyOpening) return;
    studyOpening = true;
    try { await buildStudyHall(); } finally { studyOpening = false; }
  }

  async function buildStudyHall() {
    closeStudyHall();
    const list = await priorities();
    const sh = studyHallNow();
    const head = h('div', { class: 'sgyr-study__clock' });
    const paintClock = () => {
      const now = studyHallNow();
      head.replaceChildren(now
        ? h('div', { class: 'sgyr-study__time' },
          h('strong', null, now.left + ' min'),
          h('span', null, 'left in ' + (courseName(now.slot.course) || 'study hall') + ' · ends ' + S().timeLabel(now.slot.end)),
          h('span', { class: 'sgyr-study__bar', style: '--p:' + now.progress.toFixed(3), 'aria-hidden': 'true' }))
        : h('div', { class: 'sgyr-study__time' }, h('strong', null, 'Priorities'), h('span', null, 'What to work on next, most important first')));
    };
    paintClock();
    const budget = sh ? sh.left : 0;
    let used = 0;
    let fitMarked = false;
    const rows = [];
    list.slice(0, 12).forEach((p, n) => {
      const fits = budget && p.est && used + p.est <= budget;
      if (fits) used += p.est;
      const li = h('li', { class: 'sgyr-study__item is-' + p.kind + (p.test ? ' is-test' : '') + (n === 0 ? ' is-top' : '') },
        h('span', { class: 'sgyr-study__rank', 'aria-hidden': 'true' }, String(n + 1)),
        h('div', { class: 'sgyr-study__body' },
          h('a', { class: 'sgyr-study__title', href: p.url }, p.test ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null, p.title),
          h('span', { class: 'sgyr-study__why' }, [p.why, p.course, p.est ? '≈ ' + minutesText(p.est) : ''].filter(Boolean).join(' · '))),
        fits ? h('span', { class: 'sgyr-study__fits', title: 'Fits in the time left, by your estimates' }, 'Fits now') : null,
        p.kind === 'todo' ? h('button', { type: 'button', class: 'sgyr-study__done', 'aria-label': 'Mark ' + p.title + ' as done', title: 'Done (saved on this device)', on: { click: async () => { await markDone(p.url); li.classList.add('is-done'); setTimeout(() => li.remove(), 260); } } }, icon('check', { size: 14 })) : null);
      rows.push(li);
      if (fits) fitMarked = true;
    });
    const top = list[0];
    const empty = !list.length;
    studyDialog = owned(h('dialog', { class: 'sgyr-study', 'aria-labelledby': 'sgyr-study-title' },
      h('header', { class: 'sgyr-study__top' },
        h('div', null,
          h('p', { class: 'sgyr-study__eyebrow' }, sh ? 'Study hall' : 'Your priorities'),
          h('h2', { id: 'sgyr-study-title' }, empty ? 'Nothing to do — nice.' : sh ? 'Here’s your plan' : 'What to work on next')),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: closeStudyHall } }, icon('close', { size: 16 }))),
      head,
      empty ? h('p', { class: 'sgyr-study__empty' }, 'Your To-Do list is clear. Read ahead, review notes, or plan the week.') : null,
      !empty ? h('ol', { class: 'sgyr-study__list' }, rows) : null,
      h('footer', { class: 'sgyr-study__foot' },
        top ? h('a', { class: 'sgyr-button sgyr-button--primary', href: top.url }, icon('arrowRight', { size: 15 }), 'Start: ' + (top.title.length > 34 ? top.title.slice(0, 33) + '…' : top.title)) : null,
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { closeStudyHall(); toggleFocusOn(); } } }, icon('eye', { size: 15 }), 'Focus mode'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { closeStudyHall(); openPlanner(); } } }, icon('grid', { size: 15 }), 'Week planner'),
        sh && !fitMarked && list.some((p) => p.kind === 'todo') ? h('span', { class: 'sgyr-study__tip' }, 'Tip: add time estimates on Home to see what fits.') : null)));
    closeStudyFn = openModal(studyDialog, () => { studyTimer = stopTick(studyTimer); studyDialog = null; closeStudyFn = null; });
    studyTimer = SGYR.ticker.every(30 * 1000, paintClock);
  }

  function toggleFocusOn() { if (!focusOn()) setFocus(true); }

  /** Home, during study hall: the top three priorities above What's due. */
  let studyCard = null;
  async function paintStudyCard() {
    const sh = studyHallNow();
    const page = SGYR.state.page || {};
    if (!sh || page.type !== 'home' || SGYR.minimal()) { if (studyCard) { studyCard.remove(); studyCard = null; } return; }
    const list = (await priorities()).slice(0, 3);
    const anchor = document.querySelector('.sgyr-sday') || document.getElementById('sgyr-dash-hero');
    if (!anchor) return;
    const next = owned(h('section', { class: 'sgyr-card sgyr-study-card', 'aria-label': 'Study hall priorities' },
      h('div', { class: 'sgyr-study-card__head' },
        h('div', null,
          h('strong', null, icon('target', { size: 16 }), 'Study hall · ' + sh.left + ' min left'),
          h('span', null, list.length ? 'Your top priorities right now' : 'Nothing due — a good time to read ahead')),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: openStudyHall } }, 'Open plan', icon('arrowRight', { size: 14 }))),
      list.length ? h('ol', { class: 'sgyr-study-card__list' }, list.map((p) => h('li', { class: p.test ? 'is-test' : '' },
        h('a', { href: p.url }, p.test ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null, p.title),
        h('span', null, p.why)))) : null));
    if (studyCard && studyCard.isConnected) studyCard.replaceWith(next);
    else anchor.after(next);
    studyCard = next;
  }

  /** At the start of a study hall: a pop-out that opens the plan. */
  async function checkStudyHall() {
    const sh = studyHallNow();
    paintStudyCard().catch(() => {});
    if (!sh || SGYR.minimal()) return;
    const key = 'study:' + S().ymd(SGYR.clock.now()) + ':' + sh.slot.id;
    if (!once(key)) return;
    const top = (await priorities())[0];
    pop({ id: 'study', icon: 'target', tone: 'accent', priority: 2, duration: 9000, run: () => openStudyHall(), text: 'Study hall · ' + sh.left + ' min', sub: top ? 'Start with: ' + top.title : 'Nothing due — open your plan' });
  }

  /** Schoology's own "Upcoming" list under our cards: hidden when it only repeats "Due in this class". */
  function hideRepeatedUpcoming(box, items) {
    const wrap = box.parentElement;
    const list = wrap && wrap.querySelector(':scope > .upcoming-list');
    if (!list || !items.length) return;
    const path = (u) => { try { return new URL(u, location.origin).pathname; } catch (err) { return ''; } };
    const ours = new Set(items.map((i) => path(i.url)));
    const decide = () => {
      const links = Array.from(list.querySelectorAll('a[href]')).map((a) => path(a.getAttribute('href'))).filter((p) => /^\/(assignment|event|discussion|assessment|page|node)\//.test(p));
      if (!links.length) return false; // not loaded yet
      if (links.every((p) => ours.has(p))) {
        const heading = wrap.querySelector(':scope > h3');
        for (const el of [heading, list].filter(Boolean)) {
          patchAttr(el, 'hidden', '');
          courseStops.push(() => restoreAttr(el, 'hidden'));
        }
      }
      return true;
    };
    if (decide()) return;
    // Schoology fills the list in after the page loads.
    const mo = new MutationObserver(() => { if (decide()) { mo.disconnect(); clearTimeout(giveUp); } });
    mo.observe(list, { childList: true, subtree: true });
    const giveUp = setTimeout(() => mo.disconnect(), 10000);
    courseStops.push(() => { mo.disconnect(); clearTimeout(giveUp); });
  }

  /* School schedule sharing ----------------------------------------------------------------- */

  function exportSchedule() {
    const c = SGYR.schedule && SGYR.schedule.config();
    if (!c) return;
    const share = { kind: 'schoology-redesign-schedule', v: 1, school: c.school || '', cycle: c.cycle, bells: c.bells || [], noSchool: c.noSchool || [], special: c.special || {}, anchorDate: c.anchorDate, anchorDay: c.anchorDay };
    const blob = new Blob([JSON.stringify(share, null, 2)], { type: 'application/json' });
    const a = h('a', { href: URL.createObjectURL(blob), download: 'school-schedule.json' });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /** Read a shared schedule file and apply its bells, days off and anchor. */
  function importSchedule() {
    return new Promise((resolve) => {
      const input = h('input', { type: 'file', accept: 'application/json,.json', hidden: true });
      input.addEventListener('change', async () => {
        const file = input.files && input.files[0];
        input.remove();
        if (!file || file.size > 200000) return resolve(false);
        try {
          const data = JSON.parse(await file.text());
          if (!data || data.kind !== 'schoology-redesign-schedule') return resolve(false);
          const patch = {};
          for (const k of ['bells', 'noSchool', 'special', 'anchorDate', 'anchorDay', 'school', 'cycle']) if (data[k] !== undefined) patch[k] = data[k];
          await SGYR.settingsStore.save({ schoolSchedule: patch });
          resolve(true);
        } catch (err) { resolve(false); }
      });
      document.body.append(input);
      input.click();
    });
  }

  /* Course pages -------------------------------------------------------------------------------- */

  const courseStops = [];

  function sidePlace() {
    return document.querySelector('#course-events') || document.querySelector('#right-column') || null;
  }

  async function startCourse(page) {
    const id = String(page.id || '');
    const course = courseById(id);
    if (!id) return;
    await ready();
    const box = owned(h('div', { class: 'sgyr-course-extras' }));
    const place = sidePlace();
    if (place) place.prepend(box);
    else return;
    courseStops.push(() => box.remove());

    // Due in this class.
    const name = courseName(course);
    const items = (await dueList()).filter((i) => !isSnoozed(i.url) && course && (i.course === name || i.course === course.title));
    const psInfo = await psCourseFor(course);
    const missing = [];
    if (psInfo && psInfo.match.current && psInfo.match.current.url) {
      const scores = await SGYR.powerschool.loadScores(psInfo.match.current.url).catch(() => null);
      for (const a of (scores && scores.assignments) || []) if (a.flags && a.flags.includes('missing')) missing.push(a);
    }
    const fmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
    const dueCard = h('section', { class: 'sgyr-cx-card', 'aria-label': 'Due in this class' },
      h('h3', { class: 'sgyr-cx-card__title' }, icon('checkCircle', { size: 15 }), 'Due in this class', items.length ? h('span', { class: 'sgyr-cx-card__n' }, String(items.length)) : null),
      items.length || missing.length
        ? h('ul', { class: 'sgyr-cx-list' },
          missing.slice(0, 4).map((a) => h('li', { class: 'is-missing' }, h('span', { class: 'sgyr-cx-flag' }, 'Missing'), h('span', { class: 'sgyr-cx-text' }, a.title))),
          items.slice(0, 6).map((i) => h('li', { class: 'is-' + i.bucket },
            isTest(i.title) ? h('span', { class: 'sgyr-test-tag' }, 'Test') : null,
            h('a', { class: 'sgyr-cx-text', href: i.url }, i.title),
            h('span', { class: 'sgyr-cx-when' }, i.bucket === 'overdue' ? 'Overdue' : i.due ? fmt.format(i.due) : ''))))
        : h('p', { class: 'sgyr-cx-empty' }, 'Nothing due from this class'));
    box.append(dueCard);
    hideRepeatedUpcoming(box, items);

    // Teacher (PowerSchool).
    if (psInfo && psInfo.match.teacher) {
      const m = psInfo.match;
      const absent = Number.isFinite(m.absences) ? m.absences : null;
      const tardy = Number.isFinite(m.tardies) ? m.tardies : null;
      box.append(h('section', { class: 'sgyr-cx-card sgyr-cx-teacher', 'aria-label': 'Teacher' },
        h('div', { class: 'sgyr-cx-teacher__row' },
          h('span', { class: 'sgyr-cx-avatar', 'aria-hidden': 'true' }, (m.teacher.split(/[\s,]+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('') || '?').toUpperCase()),
          h('div', { class: 'sgyr-cx-teacher__text' },
            h('strong', null, m.teacher),
            h('span', null, [m.room ? 'Room ' + m.room : '', absent !== null ? absent + (absent === 1 ? ' absence' : ' absences') : '', tardy ? tardy + (tardy === 1 ? ' tardy' : ' tardies') : ''].filter(Boolean).join(' · ') || 'Teacher')),
          m.email ? mailButton(m.email) : null)));
    }

    // Course notes (Quick Notes for this course).
    const notes = await kv().get('sgyrNotes', null).catch(() => null);
    const entries = notes && notes.entries ? Object.values(notes.entries).filter((e) => e && (e.key === 'course:' + id || String(e.courseId) === id) && (e.text || (e.todos && e.todos.length))) : [];
    const courseEntry = entries.find((e) => e.key === 'course:' + id);
    const openTodos = entries.reduce((n, e) => n + (e.todos || []).filter((t) => !t.done).length, 0);
    box.append(h('section', { class: 'sgyr-cx-card', 'aria-label': 'Course notes' },
      h('h3', { class: 'sgyr-cx-card__title' }, icon('note', { size: 15 }), 'Notes', openTodos ? h('span', { class: 'sgyr-cx-card__n' }, openTodos + ' to do') : null),
      courseEntry && courseEntry.text ? h('p', { class: 'sgyr-cx-note' }, courseEntry.text.slice(0, 220) + (courseEntry.text.length > 220 ? '…' : '')) : h('p', { class: 'sgyr-cx-empty' }, entries.length ? entries.length + ' notes on this class’s work' : 'No notes for this class yet'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-cx-open', on: { click: () => SGYR.notes && SGYR.notes.openKey ? SGYR.notes.openKey('course:' + id) : null } }, icon('note', { size: 14 }), courseEntry ? 'Open notes' : 'Add a note')));

    if (page.sub === 'materials') markNew(id);
  }

  /** h() only allows web links in href, so the (already validated) mailto: is set here. */
  function mailButton(email) {
    const a = h('a', { class: 'sgyr-button sgyr-button--ghost sgyr-cx-mail', title: 'Email ' + email }, icon('mail', { size: 14 }), 'Email');
    if (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(email)) a.setAttribute('href', 'mailto:' + email);
    return a;
  }

  /** "New" dots on Materials rows added since the last visit to this course. */
  async function markNew(id) {
    const table = await SGYR.observer.waitFor('#folder-contents-table', { timeout: 6000 });
    if (!table) return;
    const rows = Array.from(table.querySelectorAll('tr[id]'));
    const urlOf = (row) => { const a = row.querySelector('.item-title a[href], .folder-title a[href], a[href]'); return a ? (a.getAttribute('href') || '').split('?')[0] : ''; };
    const urls = rows.map(urlOf).filter(Boolean);
    if (!urls.length) return;
    const all = (await kv().get(KEYS.seen, {}).catch(() => ({}))) || {};
    const prev = all[id];
    const known = new Set(prev && Array.isArray(prev.urls) ? prev.urls : []);
    if (prev && known.size) {
      for (const row of rows) {
        const url = urlOf(row);
        if (!url || known.has(url)) continue;
        const title = row.querySelector('.item-title, .folder-title');
        if (!title) continue;
        const dot = owned(h('span', { class: 'sgyr-new-dot', title: 'Added since your last visit' }, 'New'));
        title.append(dot);
        courseStops.push(() => dot.remove());
      }
    }
    const merged = Array.from(new Set(urls.concat(prev && prev.urls ? prev.urls : []))).slice(0, 400);
    all[id] = { at: Date.now(), urls: merged };
    const ids = Object.keys(all);
    if (ids.length > 40) for (const k of ids.sort((a, b) => all[a].at - all[b].at).slice(0, ids.length - 40)) delete all[k];
    kv().set(KEYS.seen, all).catch(() => {});
  }

  function stopCourse() {
    while (courseStops.length) SGYR.safe('course feature stop', courseStops.pop());
  }

  /* Materials and assignments --------------------------------------------------------------------- */

  const itemStops = [];

  function pageTitle() {
    const el = document.querySelector('#center-top h1.page-title, #center-top h2.page-title, #main h1');
    return el ? (el.getAttribute('data-sgyr-name') || text(el)).replace(/\s+/g, ' ').trim() : document.title.replace(TITLE_MARK, '').split('|')[0].trim();
  }

  function pinButton(page) {
    const AM = SGYR.accountMenu;
    const top = document.querySelector('#center-top');
    if (!AM || !AM.linkKey || !top) return;
    const kind = page.type === 'assignment' ? 'pencil' : page.sub === 'link' ? 'link' : page.sub === 'discussion' ? 'users' : 'book';
    const iconName = (AM.LINK_ICONS || []).includes(kind) ? kind : 'link';
    const url = location.pathname;
    const pinned = () => AM.layout().list.some((k) => k.startsWith('link:') && AM.parseLink(k).url === url);
    const btn = owned(h('button', { type: 'button', class: 'sgyr-copy-link sgyr-pin-btn' }));
    const paint = () => {
      const on = pinned();
      btn.replaceChildren(icon(on ? 'check' : 'pin', { size: 13 }), h('span', null, on ? 'In your menu' : 'Add to menu'));
      btn.setAttribute('aria-pressed', String(on));
      btn.title = on ? 'Remove from your profile menu' : 'Add this page to your profile menu';
    };
    btn.addEventListener('click', () => {
      const lay = AM.layout();
      const list = pinned()
        ? lay.list.filter((k) => !(k.startsWith('link:') && AM.parseLink(k).url === url))
        : [AM.linkKey(pageTitle().slice(0, 40), url, iconName)].concat(lay.list);
      AM.setLayout({ list });
      paint();
      if (SGYR.island) SGYR.island.show({ id: 'pin', icon: 'pin', tone: 'accent', text: pinned() ? 'Added to your menu' : 'Removed from your menu', sub: pageTitle().slice(0, 50), duration: 2400 }, true);
    });
    paint();
    // Beside "Copy link" under the title (content/pages/courses.js adds it).
    const place = () => {
      if (btn.isConnected) return true;
      const copy = top.querySelector('.sgyr-copy-link:not(.sgyr-pin-btn)');
      if (copy) copy.after(btn);
      return !!copy;
    };
    if (!place()) {
      let tries = 0;
      const timer = setInterval(() => {
        if (place() || ++tries > 20) {
          clearInterval(timer);
          if (!btn.isConnected) (top.querySelector('.content-top-upper-wrapper, .content-top-wrapper') || top).append(btn);
        }
      }, 100);
      itemStops.push(() => clearInterval(timer));
    }
    itemStops.push(() => btn.remove());
  }

  async function assignmentExtras(page) {
    const dueEl = SGYR.sel && SGYR.sel.q('assignment.dueDate', document, { optional: true });
    const due = dueEl ? T.parseSchoologyDate(text(dueEl)) : null;
    const title = pageTitle();
    const crumb = document.querySelector('#center-top nav[aria-label="Breadcrumb"] a[href^="/course/"], #center-top a[href^="/course/"]');
    const courseId = crumb ? ((/\/course\/(\d+)/.exec(crumb.getAttribute('href') || '') || [])[1] || '') : '';
    const course = courseById(courseId);
    const row = owned(h('div', { class: 'sgyr-assign-extras' }));
    if (isTest(title)) row.append(h('span', { class: 'sgyr-test-tag is-big' }, 'Test'));
    if (due) {
      row.append(h('button', { type: 'button', class: 'sgyr-copy-link sgyr-assign-ics', on: { click: () => downloadIcs({ title, due, url: location.pathname, course: courseName(course), test: isTest(title) }) } }, icon('calendar', { size: 13 }), h('span', null, 'Add to calendar')));
    }
    if (dueEl) {
      const holder = dueEl.parentElement || dueEl;
      holder.append(row);
    } else {
      const top = document.querySelector('#center-top');
      if (top) top.append(row);
    }
    itemStops.push(() => row.remove());

    // PowerSchool status for this assignment.
    const psInfo = await psCourseFor(course);
    if (!psInfo || !psInfo.match.current || !psInfo.match.current.url) return;
    const scores = await SGYR.powerschool.loadScores(psInfo.match.current.url).catch(() => null);
    const want = normTitle(title);
    const hit = ((scores && scores.assignments) || []).find((a) => normTitle(a.title) === want)
      || ((scores && scores.assignments) || []).find((a) => want && normTitle(a.title).startsWith(want.slice(0, 18)));
    if (!hit || !row.isConnected) return;
    const flags = (hit.flags || []).filter((f) => ['missing', 'late', 'collected', 'exempt', 'incomplete', 'absent'].includes(f));
    for (const f of flags) row.append(h('span', { class: 'sgyr-status-tag is-' + f }, SGYR.gradeMath ? SGYR.gradeMath.flagLabel(f) : f));
    if (hit.score && !flags.includes('missing')) {
      row.append(h('span', { class: 'sgyr-status-tag is-score sgyr-blur-grade', title: 'From PowerSchool' }, 'Score ' + hit.score + (hit.percent !== null && hit.percent !== undefined && hit.percent !== '' ? ' · ' + hit.percent + '%' : '')));
    }
  }

  function startItem(page) {
    pinButton(page);
    if (page.type === 'assignment') assignmentExtras(page).catch(() => {});
  }

  function stopItem() {
    while (itemStops.length) SGYR.safe('item feature stop', itemStops.pop());
  }

  /* Messages page filter ----------------------------------------------------------------------------- */

  const msgStops = [];

  function startMessages() {
    const table = document.querySelector('table.privatemsg-list');
    const bar = document.querySelector('form#privatemsg-list #more-actions');
    if (!table || !bar) return;
    const input = owned(h('input', { type: 'search', class: 'sgyr-s sgyr-msg-filter', placeholder: 'Filter messages…', 'aria-label': 'Filter messages on this page' }));
    const empty = owned(h('p', { class: 'sgyr-msg-filter__empty', hidden: true }, 'No messages on this page match.'));
    input.addEventListener('input', () => {
      const q = input.value.trim().toLowerCase();
      let shown = 0;
      for (const tr of table.querySelectorAll('tbody > tr')) {
        const hit = !q || tr.textContent.toLowerCase().includes(q);
        if (hit) { restoreAttr(tr, 'data-sgyr-filtered'); shown += 1; } else patchAttr(tr, 'data-sgyr-filtered', 'true');
      }
      empty.hidden = shown > 0;
    });
    bar.append(input);
    table.after(empty);
    msgStops.push(() => {
      input.remove();
      empty.remove();
      for (const tr of table.querySelectorAll('tbody > tr')) restoreAttr(tr, 'data-sgyr-filtered');
    });
  }

  function stopMessages() {
    while (msgStops.length) SGYR.safe('messages feature stop', msgStops.pop());
  }

  /* Global module ------------------------------------------------------------------------------------- */

  let tick = 0;
  let studyTick = 0;
  let feedTick = 0;

  function startGlobal() {
    ready().then(() => {
      if (focusOn()) setFocus(true);
      startTitle();
      SGYR.clock.onChange(() => { paintTitle(); checkStudyHall().catch(() => {}); });
      setTimeout(() => checkStudyHall().catch(() => {}), 1800);
      studyTick = stopTick(studyTick);
      studyTick = SGYR.ticker.every(60 * 1000, () => checkStudyHall().catch(() => {}));
      setTimeout(() => { checkPopouts().catch(() => {}); writeSummary().catch(() => {}); }, 2600);
      setTimeout(() => checkFeed().catch(() => {}), 4000);
      // checkFeed keeps its own 4-minute gap, shared by every open tab.
      // Background tabs too (for desktop notifications); checkFeed keeps its own gap.
      feedTick = SGYR.ticker.every(60 * 1000, () => checkFeed().catch(() => {}), { background: true });
      tick = stopTick(tick);
      tick = SGYR.ticker.every(5 * 60 * 1000, () => {
        checkPopouts().catch(() => {});
        writeSummary().catch(() => {});
      });
    });
  }

  function stopGlobal() {
    tick = stopTick(tick);
    feedTick = stopTick(feedTick);
    studyTick = stopTick(studyTick);
    if (studyCard) { studyCard.remove(); studyCard = null; }
    closeStudyHall();
    stopTitle();
    paintFocusExit(false);
  }

  const pages = (SGYR.pages = SGYR.pages || []);
  pages.push({
    id: 'features-global',
    match: () => true,
    start: startGlobal,
    stop: stopGlobal,
    onSettings: () => paintTitle()
  });
  pages.push({
    id: 'features-course',
    match: (p) => p.type === 'course' && ['materials', 'profile', 'updates'].includes(p.sub) && !!p.id,
    start: (p) => { startCourse(p).catch((err) => SGYR.log.debug('course features', err)); },
    stop: stopCourse
  });
  pages.push({
    id: 'features-item',
    match: (p) => (p.type === 'assignment' && p.sub === 'info') || (p.type === 'material' && ['page', 'link', 'document', 'discussion', 'album'].includes(p.sub)),
    start: startItem,
    stop: stopItem
  });
  pages.push({
    id: 'features-messages',
    match: (p) => p.type === 'messages' && p.sub === 'list',
    start: startMessages,
    stop: stopMessages
  });

  SGYR.features = Object.freeze({
    ready, onChange, once,
    isTest, isSnoozed, snoozedUntil, snooze, nextMorning,
    ESTIMATES, estimate, setEstimate, minutesText,
    goalFor, setGoal,
    downloadIcs, nextBreak, breakText,
    psAssignmentLists, normTitle,
    openPlanner, closePlanner, toggleFocus, isFocus: focusOn,
    openStudyHall, studyHallNow, priorities,
    exportSchedule, importSchedule,
    writeSummary, checkPopouts, checkFeed
  });
})();
