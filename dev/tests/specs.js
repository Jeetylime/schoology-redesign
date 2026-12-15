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

  /* Plain-language search (content/search-brain.js) --------------------- */

  const COURSES = [
    { id: '1', title: 'Organic Chemistry and Forensics Hon', section: '2(A-E)' },
    { id: '2', title: 'AP Computer Science A', section: '4(A-E)' },
    { id: '3', title: 'Eng 11 Hon', section: '5(A-E)' },
    { id: '4', title: 'Pre-Calc Hon', section: '6(A-E)' },
    { id: '5', title: 'US History-20th Century Hon', section: '9(A-E)' },
    { id: '6', title: 'AP Cybersecurity', section: '7(A-E)' },
    { id: '7', title: 'Lunch Semester', section: '8(A-E)' }
  ];
  const MON = new Date(2026, 11, 14, 9, 30); // a Monday

  test('ask: what each question means', (t) => {
    const A = S().ask;
    const intent = (q) => A.parse(q, MON, COURSES).intent;
    const cases = {
      '?': 'help', 'what can I search': 'help', 'what can i search for?': 'help', 'how do I use this': 'help',
      'next class': 'next', "what's next": 'next', 'what do i have next': 'next',
      'what period is it': 'now', 'where should I be': 'now',
      'how long until the bell': 'left', 'how much time is left': 'left',
      'when does school end': 'end', 'when can i go home': 'end',
      'when does school start tomorrow': 'start',
      'when is lunch': 'lunch',
      'what day is it': 'day', 'what day is tomorrow': 'day',
      'is there school friday': 'schoolOn', 'do we have school tmrw': 'schoolOn',
      'when is winter break': 'break', 'how long until break': 'break',
      "what's due tomorrow": 'due', 'homework this week': 'due', 'overdue': 'due', 'hw': 'due',
      'tests this week': 'tests', 'any quizzes friday': 'tests',
      'missing work': 'missing',
      'my grade in chem': 'grade', 'my grades': 'grade', 'how am i doing in english': 'grade',
      'who teaches history': 'teacher', 'email my english teacher': 'teacher',
      'what room is cs in': 'room',
      'my schedule tomorrow': 'schedule',
      'english grades page': 'coursePage', 'chem updates': 'coursePage',
      '45/50': 'calc', '12*8+1': 'calc', '38 out of 42': 'calc',
      'what time is it': 'time',
      'unread notifications': 'notifications', 'anything new': 'notifications',
      'my messages': 'messages', 'messages from west': 'messages', 'inbox': 'messages',
      'message my english teacher': 'teacher',
      'what did i miss in chem': 'missed', 'catch me up': 'missed',
      'chemistry': null, 'calendar': null, 'grade report': 'grade', 'ap': null
    };
    for (const [q, want] of Object.entries(cases)) t.eq(intent(q), want, '“' + q + '”');
  });

  test('ask: finds the course you mean', (t) => {
    const A = S().ask;
    const id = (q) => ((A.findCourseIn(q, COURSES) || {}).course || {}).id || null;
    t.eq(id('my grade in chem'), '1', 'chem');
    t.eq(id('chemestry homework'), '1', 'a typo');
    t.eq(id('what room is cs in'), '2', 'cs');
    t.eq(id('comp sci'), '2', 'comp sci');
    t.eq(id('email my english teacher'), '3', 'english');
    t.eq(id('pre-calc tests'), '4', 'pre-calc');
    t.eq(id('math grade'), '4', 'math → Pre-Calculus');
    t.eq(id('who teaches history'), '5', 'history');
    t.eq(id('cyber'), '6', 'cyber');
    t.eq(id('next class'), null, '“class” is not a course');
    t.eq(id('calendar'), null, '“calendar” is not a course');
  });

  test('ask: reads dates', (t) => {
    const A = S().ask;
    const ymd = (d) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
    const w = (q) => A.parseWhen(q, MON);
    t.eq(ymd(w('due today').from), '2026-12-14', 'today');
    t.eq(ymd(w('due tmrw').from), '2026-12-15', 'tomorrow (spelling)');
    t.eq(ymd(w('friday').from), '2026-12-18', 'friday');
    t.eq(ymd(w('monday').from), '2026-12-14', 'monday is today');
    t.eq(ymd(w('next monday').from), '2026-12-21', 'next monday');
    t.eq(ymd(w('next week').from) + '..' + ymd(w('next week').to), '2026-12-21..2026-12-27', 'next week');
    t.eq(ymd(w('this week').to), '2026-12-20', 'this week ends Sunday');
    t.eq(ymd(w('dec 23').from), '2026-12-23', 'dec 23');
    t.eq(ymd(w('jan 5th').from), '2027-1-5', 'jan 5th is next year');
    t.eq(ymd(w('in 3 days').from), '2026-12-17', 'in 3 days');
    t.eq(w('chemistry'), null, 'no date');
  });

  test('ask: calculator', (t) => {
    const c = S().ask.calc;
    t.eq(c('2+3*4'), 14, 'precedence');
    t.eq(c('(88 + 92 + 79) / 3'), 86.333333, 'average');
    t.eq(c('2^10'), 1024, 'power');
    t.eq(c('50% * 80'), 40, 'percent');
    t.eq(c('-4+10'), 6, 'leading minus');
    t.eq(c('12x3'), 36, 'x as times');
    t.eq(c('45'), null, 'a number alone is not a sum');
    t.eq(c('alert(1)'), null, 'no code');
    t.eq(c('2+'), null, 'incomplete');
  });

  test('ask: typo distance', (t) => {
    const A = S().ask;
    t.eq(A.distance('chemestry', 'chemistry', 2), 1, 'one letter');
    t.eq(A.distance('teh', 'the', 2), 1, 'swapped letters');
    t.ok(A.closeTo('grdaes', 'grades'), 'swap in a word');
    t.ok(!A.closeTo('cat', 'car'), 'short words need exact');
    t.ok(!A.closeTo('history', 'chemistry'), 'different words');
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
