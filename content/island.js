/*
 * Redesign for Schoology — pop-outs from the account menu ("island").
 *
 * Short, glanceable chips that slide out to the left of the avatar pill,
 * one at a time, then tuck back in. Hover holds one open; clicking acts.
 *
 *  Kind            Priority  When
 *  class ending    2         ≤5 min before the bell (then "Next: …")
 *  day             1         first load of a school day; delay / half days
 *  due tonight     3         after 5 PM, work due later today
 *  new assignment  2         an item appears on the To-Do list (home)
 *  grade posted    3         a course grade changed (Grades page)
 *  setting         0         a redesign setting was changed
 *  copied          0         a result's link was copied from search
 *  opening         0         a Schoology dropdown is being opened
 *  updated         2         first page after the extension updated
 *
 * settings.popouts: 'all' | 'important' (priority ≥ 2) | 'off'.
 * Events that should show once are remembered in kv 'sgyrIsland'.
 */
(() => {
  'use strict';
  /** Stops a SGYR.ticker job (or nothing); always returns 0. */
  const stopTick = (stop) => { if (typeof stop === 'function') stop(); return 0; };

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.island) return;

  const { h, owned, icon } = SGYR.dom;
  const SEEN_KEY = 'sgyrIsland';
  const GRADES_KEY = 'sgyrGradeSnap';
  const DUE_KEY = 'sgyrDueSeen';

  let host = null;
  let el = null;
  let queue = [];
  let current = null;
  let hideTimer = 0;
  let tick = 0;
  let hovering = false;
  let pending = false;
  let seen = {};
  let ready = null;
  let gradeSnap = null;
  let gradeTimer = 0;
  let psUnsub = null;
  const gradeChanges = [];
  const gradeDrops = [];
  // Dev tools: pretend clock, keep chips open, ignore once-only memory.
  const dev = { hold: false, ignoreOnce: false, log: [] };
  const now = () => SGYR.clock.now();

  /* Showing ----------------------------------------------------------------- */

  function level() {
    const s = SGYR.state.settings;
    return (s && s.popouts) || 'all';
  }

  function allowed(priority) {
    const l = level();
    return l === 'all' || (l === 'important' && priority >= 2);
  }

  /**
   * show({ id, icon, tone, text, sub, href, run, priority, duration })
   * Same id replaces a queued one. Higher priority goes first.
   */
  function show(item, force) {
    if (!host || (!force && !allowed(item.priority || 0))) return;
    // In a background tab nobody sees it: copy it to the desktop too.
    if (!force && document.hidden && SGYR.desktopNotify) SGYR.safe('desktop pop-out', () => SGYR.desktopNotify.popout(item));
    const next = Object.assign({ priority: 0, duration: 4200, tone: 'accent', icon: 'sparkle' }, item);
    dev.log.unshift({ at: now(), text: next.text, priority: next.priority });
    dev.log.length = Math.min(dev.log.length, 12);
    if (current && current.id && current.id === next.id) {
      current = next;
      paint();
      armHide();
      return;
    }
    queue = queue.filter((q) => !next.id || q.id !== next.id);
    queue.push(next);
    queue.sort((a, b) => b.priority - a.priority);
    // Wait a tick so pop-outs raised together are ordered by priority.
    if (!current && !pending) {
      pending = true;
      setTimeout(() => { pending = false; if (!current) advance(); }, 0);
    }
  }

  function advance() {
    current = queue.shift() || null;
    if (!current) return;
    paint();
    // Next frame so the slide-out transition runs.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (el) el.classList.add('is-out'); }));
    armHide();
  }

  function armHide() {
    clearTimeout(hideTimer);
    if (hovering || dev.hold || !current) return;
    hideTimer = setTimeout(dismiss, current.duration);
  }

  function dismiss() {
    clearTimeout(hideTimer);
    if (!el) return;
    el.classList.remove('is-out');
    setTimeout(() => {
      current = null;
      if (el && !el.classList.contains('is-out')) el.replaceChildren();
      advance();
    }, 320);
  }

  function paint() {
    if (!el || !current) return;
    const c = current;
    const tag = c.href ? 'a' : 'button';
    const body = h(tag, Object.assign({ class: 'sgyr-island__body' }, c.href ? { href: c.href } : { type: 'button' }),
      h('span', { class: 'sgyr-island__icon sgyr-island__icon--' + c.tone }, icon(c.icon, { size: 15 })),
      h('span', { class: 'sgyr-island__text' },
        h('strong', null, c.text),
        c.sub ? h('span', { class: 'sgyr-island__sub' }, c.sub) : null));
    body.addEventListener('click', (event) => {
      if (c.run) {
        event.preventDefault();
        SGYR.safe('island action', c.run);
      }
      dismiss();
    });
    el.replaceChildren(body);
    el.dataset.tone = c.tone;
    SGYR.a11y && SGYR.a11y.announce && SGYR.a11y.announce(c.text + (c.sub ? '. ' + c.sub : ''));
  }

  /* Once-only memory -------------------------------------------------------- */

  async function load() {
    const raw = await SGYR.settingsStore.kv.get(SEEN_KEY, {}).catch(() => ({}));
    const cutoff = Date.now() - 4 * 864e5;
    seen = {};
    for (const [k, t] of Object.entries(raw || {})) if (t > cutoff) seen[k] = t;
  }

  function once(key) {
    if (dev.ignoreOnce) return true;
    if (seen[key]) return false;
    seen[key] = Date.now();
    SGYR.settingsStore.kv.set(SEEN_KEY, seen).catch(() => {});
    return true;
  }

  /* Sources ----------------------------------------------------------------- */

  const S = () => SGYR.schedule;
  const courseName = (course) => (course ? SGYR.courseNames.simplify(course.title).name : '');

  function checkDay() {
    const at = now();
    const day = S().dayOf(at);
    if (!day || !once('day:' + S().ymd(at))) return;
    const kind = S().kindOf(at);
    const hr = at.getHours();
    const hello = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
    if (kind !== 'regular') {
      show({ id: 'day', icon: 'alert', tone: 'amber', text: S().KIND_LABEL[kind] + ' today', sub: S().rotates() ? 'Day ' + day + ' · bell times adjusted' : 'Bell times adjusted', priority: 2, duration: 6000, run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() });
    } else {
      show({ id: 'day', icon: hr < 12 ? 'sunrise' : 'sun', tone: 'accent', text: S().rotates() ? hello + ' · Day ' + day : hello, priority: 1 });
    }
  }

  function checkClassEnding() {
    const at = now();
    const st = S().status(at);
    if (st.state !== 'class' || !st.now) return;
    const left = S().minutesUntil(st.now.end, at);
    if (left < 1 || left > 5) return;
    if (!once('end:' + S().ymd(at) + ':' + st.now.id)) return;
    const name = courseName(st.now.course);
    show({ id: 'end', icon: 'clock', tone: 'blue', text: st.now.label + ' ends in ' + left + ' min', sub: name, priority: 2 });
    if (st.next && st.next.course) {
      show({ id: 'end-next', icon: 'arrowRight', tone: 'blue', text: 'Next: ' + courseName(st.next.course), sub: st.next.label + ' · ' + S().timeLabel(st.next.start), priority: 2, href: '/course/' + st.next.course.id + '/materials' });
    }
  }

  async function dueItems() {
    const home = SGYR.homePage;
    if (!home) return [];
    const live = home.dueSoon ? home.dueSoon(50) : [];
    const list = await (home.cachedDue ? home.cachedDue() : []);
    return list.length ? list : live;
  }

  async function checkDueTonight() {
    const at = now();
    if (at.getHours() < 17) return;
    const today = S().ymd(at);
    const items = (await dueItems()).filter((i) => i.due && S().ymd(i.due) === today && i.due > at);
    if (!items.length || !once('tonight:' + today)) return;
    const first = items.slice().sort((a, b) => a.due - b.due)[0];
    const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(first.due);
    show({
      id: 'tonight', icon: 'alert', tone: 'amber', priority: 3, duration: 6500,
      text: items.length === 1 ? 'Due by ' + time : items.length + ' due tonight',
      sub: first.title, href: first.url
    });
  }

  /** Called by home with the live To-Do list. */
  async function dueSeen(items) {
    await ready;
    const urls = items.map((i) => i.url).filter(Boolean);
    const prev = await SGYR.settingsStore.kv.get(DUE_KEY, null).catch(() => null);
    SGYR.settingsStore.kv.set(DUE_KEY, urls.slice(0, 200)).catch(() => {});
    if (!Array.isArray(prev)) return; // first visit: just remember
    const known = new Set(prev);
    const fresh = items.filter((i) => i.url && !known.has(i.url));
    if (!fresh.length) return;
    const first = fresh[0];
    const course = first.course ? SGYR.courseNames.simplify(first.course).name : '';
    show({
      id: 'new', icon: 'fileText', tone: 'violet', priority: 2, duration: 5500,
      text: fresh.length === 1 ? 'New · ' + (course || 'assignment') : fresh.length + ' new assignments',
      sub: first.title, href: first.url
    });
  }

  function parsePct(grade) {
    const m = /(\d{1,3}(?:\.\d+)?)/.exec(String(grade || ''));
    return m ? Number(m[1]) : null;
  }

  /** Called by the Grades page or PowerSchool sync for each course row. */
  async function gradeSeen(key, name, grade) {
    if (!key || !grade) return;
    await ready;
    if (!gradeSnap) gradeSnap = await SGYR.settingsStore.kv.get(GRADES_KEY, null).catch(() => null);
    const first = !gradeSnap;
    if (first) gradeSnap = {};
    if (!first && gradeSnap[key] !== undefined && gradeSnap[key] !== grade) {
      const prevNum = parsePct(gradeSnap[key]);
      const nextNum = parsePct(grade);
      if (prevNum !== null && nextNum !== null && prevNum - nextNum >= 4) {
        gradeDrops.push({ name, drop: Math.round((prevNum - nextNum) * 10) / 10 });
      } else {
        gradeChanges.push(name);
      }
    }
    gradeSnap[key] = grade;
    // Rows arrive in a burst: save and announce once they settle.
    clearTimeout(gradeTimer);
    gradeTimer = setTimeout(() => {
      SGYR.settingsStore.kv.set(GRADES_KEY, gradeSnap).catch(() => {});
      if (gradeDrops.length) {
        const drops = gradeDrops.splice(0);
        show({
          id: 'grade-drop',
          icon: 'alert',
          tone: 'red',
          priority: 3,
          duration: 7500,
          href: '/grades/grades',
          text: drops.length === 1 ? 'Grade drop warning' : drops.length + ' grade drop warnings',
          sub: drops.length === 1
            ? drops[0].name + ' (down ' + drops[0].drop + ' pts)'
            : drops.slice(0, 2).map((d) => d.name).join(', ') + (drops.length > 2 ? '…' : '')
        });
      }
      if (!gradeChanges.length) return;
      const names = gradeChanges.splice(0);
      // The number stays off the chip, for privacy.
      show({ id: 'grade', icon: 'award', tone: 'green', priority: 3, duration: 6000, href: '/grades/grades', text: names.length === 1 ? 'Grade posted' : names.length + ' grades updated', sub: names.slice(0, 2).join(', ') + (names.length > 2 ? '…' : '') });
    }, 800);
  }

  /** Called when background PowerSchool sync detects the browser session expired. */
  function psSignedOut() {
    const dayKey = S() ? S().ymd(now()) : new Date().toISOString().slice(0, 10);
    if (!once('ps-signed-out:' + dayKey)) return;
    show({
      id: 'ps-signed-out',
      icon: 'alert',
      tone: 'amber',
      priority: 2,
      duration: 7500,
      text: 'PowerSchool signed out',
      sub: 'Click to sign in to ps.wcasd.net',
      run: () => window.open('https://ps.wcasd.net/public/', '_blank', 'noopener')
    });
  }

  /** PowerSchool sync is on but the extension can't reach ps.wcasd.net yet. */
  function psNoAccess() {
    const dayKey = S() ? S().ymd(now()) : new Date().toISOString().slice(0, 10);
    if (!once('ps-no-access:' + dayKey)) return;
    show({
      id: 'ps-no-access',
      icon: 'alert',
      tone: 'amber',
      priority: 2,
      duration: 9000,
      text: 'PowerSchool needs access',
      sub: 'Click to allow grade sync',
      run: () => { if (SGYR.powerschool) SGYR.powerschool.askAccess().then((ok) => { if (ok) SGYR.powerschool.requestSync(); }); }
    });
  }

  function checkPsGrades(psData) {
    if (!psData || !Array.isArray(psData.courses)) return;
    for (const c of psData.courses) {
      if (c.current && c.current.percent !== null && c.current.percent !== undefined) {
        const label = (SGYR.courseNames ? SGYR.courseNames.simplify(c.name).name : c.name) || c.name;
        gradeSeen('ps:' + (c.id || c.name), label, c.current.percent + '%');
      }
    }
  }

  /* Settings changes -------------------------------------------------------- */

  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const SETTING_TEXT = {
    theme: (v) => ({ system: 'Theme follows system', light: 'Light theme on', dark: 'Dark theme on', contrast: 'High contrast on' })[v],
    accentColor: (v) => 'Accent · ' + cap(v),
    designTheme: (v) => 'Theme · ' + ((SGYR.settingsStore && SGYR.settingsStore.LABELS && SGYR.settingsStore.LABELS.designTheme && SGYR.settingsStore.LABELS.designTheme[v]) || cap(v)),
    surfaceStyle: (v) => 'Background · ' + ({ default: 'Default', neutral: 'Neutral gray', warm: 'Warm', slate: 'Slate blue', midnight: 'Midnight', black: 'True black' })[v],
    textScale: (v) => 'Text size ' + Math.round(v * 100) + '%',
    font: (v) => 'Font · ' + ({ standard: 'Standard', readable: 'Readable', dyslexic: 'Dyslexia-friendly' })[v],
    lineHeight: (v) => 'Line spacing · ' + cap(v === 'standard' ? 'normal' : v),
    readingWidth: (v) => 'Text width · ' + cap(v),
    density: (v) => 'Density · ' + ({ comfortable: 'Roomy', standard: 'Standard', compact: 'Compact' })[v],
    wideCourses: (v) => 'Full-width courses ' + (v ? 'on' : 'off'),
    hideHeaderGrades: (v) => v ? 'Grades moved to your menu' : 'Grades back in the header',
    hideHeaderResources: (v) => v ? 'Resources moved to your menu' : 'Resources back in the header',
    reduceMotion: (v) => 'Reduce motion ' + (v ? 'on' : 'off'),
    enhancedFocus: (v) => 'Stronger focus ' + (v ? 'on' : 'off'),
    popouts: (v) => 'Pop-outs · ' + ({ all: 'All', important: 'Important only', off: 'Off' })[v]
  };

  function onSettings(next, prev) {
    if (!prev) return;
    for (const [key, text] of Object.entries(SETTING_TEXT)) {
      if (next[key] === prev[key]) continue;
      const label = text(next[key]);
      if (label) show({ id: 'setting', icon: 'check', tone: 'accent', text: label, duration: 1600 }, key === 'popouts' && next.popouts !== 'off');
    }
  }

  /* Small confirmations ----------------------------------------------------- */

  function copied(title) {
    show({ id: 'copied', icon: 'link', tone: 'accent', text: 'Link copied', sub: title, duration: 1600 });
  }

  function opening(label) {
    show({ id: 'opening', icon: 'external', tone: 'slate', text: 'Opening ' + label + '…', duration: 1400 });
  }

  /* Updated ------------------------------------------------------------------ */

  const VERSION_KEY = 'sgyrLastVersion';

  /** Once per new version (not on first install): "Updated to 1.0.N". */
  async function checkUpdated() {
    let version = '';
    try { version = chrome.runtime.getManifest().version; } catch (err) { return; }
    if (!version) return;
    const last = await SGYR.settingsStore.kv.get(VERSION_KEY, null).catch(() => null);
    if (last === version) return;
    await SGYR.settingsStore.kv.set(VERSION_KEY, version).catch(() => {});
    if (!last) return;
    show({ id: 'updated', icon: 'sparkle', tone: 'violet', text: 'Updated to ' + version, sub: 'See what’s new', priority: 2, duration: 7000, run: openWhatsNew });
  }

  function openWhatsNew() {
    if (SGYR.allSettings) SGYR.allSettings.open('whats-new');
  }

  /* Dev previews ------------------------------------------------------------ */

  const DEMO = {
    end: () => { show({ id: 'end', icon: 'clock', tone: 'blue', text: 'Period 3 ends in 5 min', sub: 'Computer Science A', priority: 2 }, true); show({ id: 'end-next', icon: 'arrowRight', tone: 'blue', text: 'Next: English 11', sub: 'Period 4 · 10:41 AM', priority: 2 }, true); },
    day: () => show({ id: 'day', icon: 'sunrise', tone: 'accent', text: 'Good morning · Day 3', priority: 1 }, true),
    delay: () => show({ id: 'day', icon: 'alert', tone: 'amber', text: '2-Hour Delay today', sub: 'Day 3 · bell times adjusted', priority: 2, duration: 6000 }, true),
    tonight: () => show({ id: 'tonight', icon: 'alert', tone: 'amber', text: 'Due by 11:59 PM', sub: 'Deleted Scene', priority: 3, duration: 6500 }, true),
    new: () => show({ id: 'new', icon: 'fileText', tone: 'violet', text: 'New · US History', sub: 'The Campaign of 1916', priority: 2, duration: 5500 }, true),
    grade: () => show({ id: 'grade', icon: 'award', tone: 'green', text: 'Grade posted', sub: 'English 11', priority: 3, duration: 6000 }, true),
    gradeDrop: () => show({ id: 'grade-drop', icon: 'alert', tone: 'red', text: 'Grade drop warning', sub: 'Pre-Calculus (down 5 pts)', priority: 3, duration: 7500, href: '/grades/grades' }, true),
    psSignedOut: () => show({ id: 'ps-signed-out', icon: 'alert', tone: 'amber', text: 'PowerSchool signed out', sub: 'Click to sign in to ps.wcasd.net', priority: 2, duration: 7500, run: () => window.open('https://ps.wcasd.net/public/', '_blank', 'noopener') }, true),
    setting: () => show({ id: 'setting', icon: 'check', tone: 'accent', text: 'Dark theme on', duration: 1600 }, true),
    copied: () => show({ id: 'copied', icon: 'link', tone: 'accent', text: 'Link copied', sub: 'Organic Chemistry & Forensics', duration: 1600 }, true),
    opening: () => show({ id: 'opening', icon: 'external', tone: 'slate', text: 'Opening Messages…', duration: 1400 }, true),
    updated: () => show({ id: 'updated', icon: 'sparkle', tone: 'violet', text: 'Updated to ' + (chrome.runtime.getManifest().version || '1.0'), sub: 'See what’s new', priority: 2, duration: 7000, run: openWhatsNew }, true)
  };

  function demo(kind) {
    if (DEMO[kind]) DEMO[kind]();
  }

  /* Dev tools API (account menu → Developer view) --------------------------- */

  function runChecks() {
    return (ready || Promise.resolve()).then(async () => {
      SGYR.safe('island: day', checkDay);
      SGYR.safe('island: class', checkClassEnding);
      await checkDueTonight().catch(() => {});
    });
  }

  async function reset(what) {
    const kv = SGYR.settingsStore.kv;
    if (what === 'once' || what === 'all') { seen = {}; await kv.set(SEEN_KEY, {}).catch(() => {}); }
    if (what === 'grades' || what === 'all') { gradeSnap = null; await kv.set(GRADES_KEY, null).catch(() => {}); }
    if (what === 'todo' || what === 'all') await kv.set(DUE_KEY, null).catch(() => {});
  }

  function clearQueue() {
    queue = [];
    dismiss();
  }

  const devApi = Object.freeze({
    get offset() { return SGYR.clock.offset; },
    setTime(date) { SGYR.clock.set(date); },
    now,
    setHold(on) { dev.hold = !!on; if (!on) armHide(); },
    get hold() { return dev.hold; },
    setIgnoreOnce(on) { dev.ignoreOnce = !!on; },
    get ignoreOnce() { return dev.ignoreOnce; },
    runChecks,
    reset,
    clearQueue,
    queueAll() { Object.keys(DEMO).forEach((k) => DEMO[k]()); },
    custom(text, sub, tone, priority) { show({ id: 'custom-' + Date.now(), icon: 'sparkle', tone: tone || 'accent', text: text || 'Hello from dev', sub, priority: priority || 0 }, true); },
    info() {
      const at = now();
      const st = S() ? S().status(at) : null;
      return {
        time: at,
        state: st ? st.state : '—',
        period: st && st.now ? st.now.label + ' until ' + S().timeLabel(st.now.end) : st && st.next ? 'next ' + st.next.label + ' at ' + S().timeLabel(st.next.start) : '—',
        day: S() ? S().dayOf(at) : null,
        kind: S() ? S().kindOf(at) : '',
        queued: queue.length + (current ? 1 : 0),
        level: level(),
        remembered: Object.keys(seen).length,
        log: dev.log.slice()
      };
    }
  });

  /* Lifecycle --------------------------------------------------------------- */

  function start() {
    host = document.getElementById('sgyr-am');
    if (!host) return;
    el = owned(h('div', { class: 'sgyr-island' }));
    el.addEventListener('pointerenter', () => { hovering = true; clearTimeout(hideTimer); });
    el.addEventListener('pointerleave', () => { hovering = false; armHide(); });
    el.addEventListener('focusin', () => { hovering = true; clearTimeout(hideTimer); });
    el.addEventListener('focusout', () => { hovering = false; armHide(); });
    host.prepend(el);
    ready = load();
    const run = () => {
      SGYR.safe('island: day', checkDay);
      SGYR.safe('island: class', checkClassEnding);
      checkDueTonight().catch(() => {});
    };
    // Let the page settle first.
    ready.then(() => setTimeout(run, 1200));
    ready.then(() => setTimeout(() => checkUpdated().catch(() => {}), 1600));
    if (SGYR.powerschool && SGYR.powerschool.enabled()) {
      psUnsub = SGYR.powerschool.onChange(checkPsGrades);
      ready.then(() => SGYR.powerschool.load().then(checkPsGrades).catch(() => {}));
    }
    tick = SGYR.ticker.every((SGYR.lite() ? 60 : 30) * 1000, () => ready.then(run));
  }

  function stop() {
    tick = stopTick(tick);
    clearTimeout(hideTimer);
    clearTimeout(gradeTimer);
    if (psUnsub) { psUnsub(); psUnsub = null; }
    queue = [];
    current = null;
    host = null;
    el = null;
    gradeSnap = null;
    gradeChanges.length = 0;
    gradeDrops.length = 0;
  }

  SGYR.island = Object.freeze({ start, stop, show, dismiss, onSettings, dueSeen, gradeSeen, psSignedOut, psNoAccess, copied, opening, demo, DEMO_KINDS: Object.keys(DEMO), dev: devApi });
})();
