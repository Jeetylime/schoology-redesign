/*
 * Schoology Redesign — tests for the parts that don't need a Schoology page.
 * Run them in Node:            node dev/tests/run.js
 * or in the browser (adds the tests marked dom: true): open the extension's
 *   dev/tests/index.html, e.g. chrome-extension://<id>/dev/tests/index.html
 *
 * Each test: { name, dom?, fn(t) } with t.eq(actual, expected, label),
 * t.ok(value, label). Files loaded first: see FILES in run.js / index.html.
 */
(() => {
  'use strict';

  const tests = (globalThis.SGYR_TESTS = globalThis.SGYR_TESTS || []);
  const test = (name, fn, opts) => tests.push(Object.assign({ name, fn }, opts));
  const S = () => globalThis.SGYR;

  /** Settings as the content scripts see them (defaults + `patch`). */
  function useSettings(patch) {
    S().state.settings = S().settingsStore.normalize(Object.assign({}, S().settingsStore.defaults(), patch || {}));
  }

  /* Course names --------------------------------------------------------- */

  test('simplify: section code, AP and Honors come off the name', (t) => {
    const c = S().courseNames;
    const a = c.simplify('AP Computer Science A: 4(A-E)');
    t.eq(a.name, 'Computer Science A', 'AP name');
    t.ok(a.ap, 'AP flag');
    const b = c.simplify('Eng 11 Hon: 5(A-E)');
    t.eq(b.name, 'English 11', 'abbreviation expanded, Hon removed');
    t.ok(b.honors, 'Honors flag');
  });

  test('autoShort: long names get short, short ones stay', (t) => {
    const short = S().courseNames.autoShort;
    const cases = {
      'Organic Chemistry & Forensics': 'Organic Chem',
      'US History: 20th Century': 'US History',
      'Computer Science A': 'Comp Sci A',
      'Recreational Sports': 'Rec Sports',
      'Introduction to Engineering Design': 'Intro Eng Design',
      'Lunch & Learn 11': 'Lunch & Learn 11',
      'Pre-Calculus': 'Pre-Calculus',
      'Cybersecurity': 'Cybersecurity',
      'Study Hall': 'Study Hall'
    };
    for (const [from, to] of Object.entries(cases)) t.eq(short(from), to, from);
    for (const name of Object.keys(cases)) t.ok(short(name).length <= Math.max(S().courseNames.SHORT_MAX, name.length), name + ' not longer');
  });

  test('short: your own short name wins', (t) => {
    useSettings({ courseOverrides: { 5: { short: 'OChem' } } });
    t.eq(S().courseNames.short('Organic Chemistry & Forensics: 2(A-E)', '5'), 'OChem', 'custom');
    t.eq(S().courseNames.short('Organic Chemistry & Forensics: 2(A-E)', '6'), 'Organic Chem', 'automatic for others');
    useSettings();
  });

  test('findCourse: by full name or title, any case, list changes picked up', (t) => {
    const G = S();
    const before = G.destinations;
    const dir = { courses: [{ id: '1', title: 'Eng 11 Hon', section: '5(A-E)' }, { id: '2', title: 'Pre-Calc Hon', section: '6(A-E)' }] };
    G.destinations = { snapshot: () => dir };
    try {
      t.eq((G.courseNames.findCourse('Eng 11 Hon: 5(A-E)') || {}).id, '1', 'full name');
      t.eq((G.courseNames.findCourse('  pre-calc   hon ') || {}).id, '2', 'title, spacing and case');
      t.eq(G.courseNames.findCourse('Biology'), null, 'unknown');
      dir.courses.push({ id: '3', title: 'Biology', section: '' });
      t.eq((G.courseNames.findCourse('Biology') || {}).id, '3', 'new course found');
    } finally { G.destinations = before; }
  });

  /* Settings ------------------------------------------------------------- */

  test('settings: defaults and bad values', (t) => {
    const n = S().settingsStore.normalize({ popouts: 'loud', feedAlerts: 'yes' });
    t.eq(n.popouts, 'all', 'unknown enum falls back');
    t.eq(n.feedAlerts, true, 'feedAlerts defaults on');
    t.eq(n.tabTimer, true, 'tabTimer defaults on');
  });

  test('settings: course overrides keep only valid fields', (t) => {
    const n = S().settingsStore.normalize({
      courseOverrides: {
        123: { short: '  Chem  ', period: ' 3 ', hidden: true, junk: 1 },
        456: { short: 'x'.repeat(40) },
        abc: { short: 'nope' },
        789: { short: '   ' }
      }
    });
    t.eq(JSON.stringify(n.courseOverrides[123]), JSON.stringify({ hidden: true, period: '3', short: 'Chem' }), 'trimmed, junk dropped');
    t.eq(n.courseOverrides[456].short.length, 24, 'short capped at 24');
    t.ok(!n.courseOverrides.abc, 'non-numeric id dropped');
    t.ok(!n.courseOverrides[789], 'empty entry dropped');
  });

  /* Safe URLs ------------------------------------------------------------- */

  test('safeUrl: only site paths and http(s)', (t) => {
    const safe = S().safeUrl;
    t.eq(safe('/course/1/materials'), '/course/1/materials', 'path');
    t.eq(safe('https://schoology.wcasd.net/home'), 'https://schoology.wcasd.net/home', 'https');
    t.eq(safe('javascript:alert(1)'), '', 'javascript:');
    t.eq(safe('//evil.example/x'), '', 'protocol-relative to another site');
    const here = '//' + new URL(globalThis.location.href).host + '/home';
    t.eq(safe(here), here, 'protocol-relative to this site');
    t.eq(safe('mailto:a@b.c'), '', 'mailto: (set those directly)');
  });

  /* Clock and ticker ---------------------------------------------------- */

  test('clock: pretend and back to real time', (t) => {
    const C = S().clock;
    const target = new Date(2026, 11, 14, 7, 54);
    C.set(target);
    t.ok(Math.abs(C.now() - target) < 1000, 'now() follows the pretend time');
    t.ok(C.pretending, 'pretending');
    C.set(null);
    t.eq(C.offset, 0, 'offset cleared');
    t.ok(Math.abs(C.now() - Date.now()) < 1000, 'real time again');
  });

  test('ticker: jobs register and stop', (t) => {
    const T = S().ticker;
    const before = T.count;
    const stop = T.every(30000, () => {});
    t.eq(T.count, before + 1, 'added');
    stop();
    t.eq(T.count, before, 'removed');
  });

  /* School schedule ----------------------------------------------------- */

  test('schedule: weekends are off, school days have bells', (t) => {
    useSettings();
    const sch = S().schedule;
    const saturday = new Date(2026, 11, 12, 10, 0);
    t.eq(sch.dayOf(saturday), null, 'no Day on Saturday');
    t.eq(sch.status(saturday).state, 'off', 'Saturday is off');
    const next = sch.nextSchoolDay(saturday);
    t.ok(next && next.date > saturday, 'a next school day exists');
    t.ok(next.day >= 1 && next.day <= 5, 'Day 1–5');
    t.ok(sch.bellsFor(next.date).length > 0, 'bells on a school day');
  });

  test('schedule: before, in class, passing and after', (t) => {
    useSettings();
    const sch = S().schedule;
    const day = sch.nextSchoolDay(new Date(2026, 11, 12)).date;
    const bells = sch.bellsFor(day);
    const at = (hhmm, plus) => { const [h, m] = hhmm.split(':').map(Number); const d = new Date(day); d.setHours(h, m + plus, 0, 0); return d; };
    t.eq(sch.status(at(bells[0].start, -10)).state, 'before', 'before the first bell');
    const inClass = sch.status(at(bells[0].start, 1));
    t.eq(inClass.state, 'class', 'one minute into period one');
    t.eq(inClass.now.id, bells[0].id, 'the right period');
    if (bells[1] && bells[1].start > bells[0].end) t.eq(sch.status(at(bells[0].end, 1)).state, 'passing', 'between classes');
    t.eq(sch.status(at(bells[bells.length - 1].end, 10)).state, 'after', 'after the last bell');
  });

  /* Recent Activity feed (needs DOMParser) ----------------------------- */

  const FEED = '<div class="item-list"><ul class="s-edge-feed">'
    + '<li id="edge-assoc-1" timestamp="1797011735"><div class="s-edge-type-update-post"><div class="edge-item"><div class="edge-main-wrapper">'
    + '<span class="update-sentence-inner"><span class="long-username"><a href="/user/1">Caitlin Boyle</a></span>'
    + '<span class="green-arrow-right">posted to</span><a href="/group/9">RHS Library Resources</a>'
    + '<span class="update-body s-rte"><p>Here’s what’s happening\n in the Library</p></span><a class="show-more-link">Show More</a></span>'
    + '</div></div></div></li>'
    + '<li id="edge-assoc-2" timestamp="1797000000"><div class="s-edge-type-update-post"><span class="update-sentence-inner"><span class="long-username">Kira Denlinger</span>'
    + '<span class="green-arrow-right">posted to</span><a href="/course/5">Pre-Calc Hon: 6(A-E)</a><span class="update-body">Review session Thursday</span></span></div></li>'
    + '<li id="edge-assoc-3"><span class="update-sentence-inner">no timestamp</span></li>'
    + '</ul></div>';

  test('feed: posts are read from the feed HTML', (t) => {
    const posts = S().feedParse.posts(FEED);
    t.eq(posts.length, 2, 'two posts (one without a timestamp skipped)');
    t.eq(posts[0].author, 'Caitlin Boyle', 'author');
    t.eq(posts[0].realm, 'RHS Library Resources', 'posted to');
    t.eq(posts[0].text, 'Here’s what’s happening in the Library', 'body, whitespace collapsed');
    t.eq(posts[1].realm, 'Pre-Calc Hon: 6(A-E)', 'course realm');
  }, { dom: true });

  test('feed: only posts newer than what you saw', (t) => {
    const posts = S().feedParse.posts(FEED);
    t.eq(S().feedParse.newerThan(posts, 1797000000).length, 1, 'one newer');
    t.eq(S().feedParse.newerThan(posts, 0).map((p) => p.ts).join(), '1797011735,1797000000', 'newest first');
    t.eq(S().feedParse.posts('').length, 0, 'empty feed');
  }, { dom: true });
})();
