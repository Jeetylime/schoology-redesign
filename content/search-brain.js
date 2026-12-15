/*
 * Redesign for Schoology — understands plain-language searches.
 *
 * The command palette (content/command-palette.js) asks SGYR.ask.answer()
 * for every query. Questions such as "next class", "what's due tomorrow",
 * "my grade in chem", "is there school friday" or "45/50" get answers
 * from data the extension already has (school schedule, To-Do list,
 * PowerSchool sync); they show above the normal results.
 * "?" or "what can I search" opens the search guide (GUIDE below).
 *
 * The language part (normalize, parseWhen, findCourseIn, calc, parse) is
 * pure and covered by dev/tests/specs.js.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.ask) return;

  const DAY = 864e5;

  /* ------------------------------------------------------------------ */
  /* Language                                                            */
  /* ------------------------------------------------------------------ */

  const SPELLING = [
    [/[’‘`]/g, "'"],
    [/\bwhat'?s\b/g, 'what is'],
    [/\bwhen'?s\b/g, 'when is'],
    [/\bwhere'?s\b/g, 'where is'],
    [/\bwho'?s\b/g, 'who is'],
    [/\bhow'?s\b/g, 'how is'],
    [/\bi'?m\b/g, 'i am'],
    [/\b(tmrw|tmrow|tmr|tmw|tomorow|tommorow|tommorrow|tomorrw|2morrow)\b/g, 'tomorrow'],
    [/\b(tonite|2nite)\b/g, 'tonight'],
    [/\b(hw|hwk)\b/g, 'homework'],
    [/\b(asgmt|assignmnt|assigment|assignemnt)s?\b/g, 'assignment'],
    [/\b(rn)\b/g, 'right now'],
    [/\b(u)\b/g, 'you'],
    [/\b(wk)\b/g, 'week'],
    [/\b(til|till|untill)\b/g, 'until']
  ];

  /** Lower case, common spellings fixed, punctuation dropped (but not / + - * . % in numbers). */
  function normalize(raw) {
    let s = String(raw || '').toLowerCase();
    for (const [re, to] of SPELLING) s = s.replace(re, to);
    s = s.replace(/[?!,;"]+/g, ' ').replace(/\.(?!\d)/g, ' ');
    return s.replace(/\s+/g, ' ').trim();
  }

  // Words that don't change what's being looked for ("open my english class").
  const STOP = new Set('a an the my me i you we is are am do does did can could will would should please show tell give find search for of to in on at be it its this that these those what which who whom how about any some have has had get got go open take see view look up want need just and or with from by im ive'.split(' '));

  function contentWords(text) {
    return normalize(text).split(' ').filter((w) => w && !STOP.has(w));
  }

  /** Edit distance (a swap of neighbours counts as one), stopping once it's over `max`. */
  function distance(a, b, max) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let older = null;
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i += 1) {
      const cur = [i];
      let rowMin = i;
      for (let j = 1; j <= b.length; j += 1) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (older && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, older[j - 2] + 1);
        cur.push(v);
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > max) return max + 1;
      older = prev;
      prev = cur;
    }
    return prev[b.length];
  }

  /** A typo of `word`? (1 edit for 4–6 letters, 2 from 7). */
  function closeTo(typed, word) {
    if (typed.length < 4 || word.length < 4) return false;
    const max = typed.length >= 7 ? 2 : 1;
    return distance(typed, word, max) <= max;
  }

  /* Dates ---------------------------------------------------------------- */

  const WEEKDAYS = [['sunday', 'sun'], ['monday', 'mon'], ['tuesday', 'tue', 'tues'], ['wednesday', 'wed', 'weds'], ['thursday', 'thu', 'thur', 'thurs'], ['friday', 'fri'], ['saturday', 'sat']];
  const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const endOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const fmtDay = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'short', day: 'numeric' }).format(d);

  /**
   * When a search is about: { from, to, label, single, text } (text = what
   * matched), or null. "today", "tonight", "tomorrow", "friday",
   * "next monday", "this week", "next week", "this weekend", "in 3 days",
   * "dec 15", "december 15th".
   */
  function parseWhen(input, now) {
    const s = normalize(input);
    const today = startOf(now || new Date());
    const day = (d, text, label) => ({ from: startOf(d), to: endOf(d), single: true, text, label: label || fmtDay(d) });
    let m;
    if ((m = /\b(today|tonight|this evening|right now|now)\b/.exec(s))) return day(today, m[0], m[1] === 'tonight' ? 'tonight' : 'today');
    if ((m = /\b(the )?day after tomorrow\b/.exec(s))) return day(addDays(today, 2), m[0]);
    if ((m = /\btomorrow\b/.exec(s))) return day(addDays(today, 1), m[0], 'tomorrow');
    if ((m = /\byesterday\b/.exec(s))) return day(addDays(today, -1), m[0], 'yesterday');
    if ((m = /\bin (\d{1,2}) days?\b/.exec(s))) return day(addDays(today, Number(m[1])), m[0]);
    if ((m = /\bthis weekend\b|\bweekend\b/.exec(s))) {
      const sat = addDays(today, (6 - today.getDay() + 7) % 7);
      return { from: sat, to: endOf(addDays(sat, 1)), single: false, text: m[0], label: 'this weekend' };
    }
    if ((m = /\bnext week\b/.exec(s))) {
      const mon = addDays(today, ((8 - today.getDay()) % 7) || 7);
      return { from: mon, to: endOf(addDays(mon, 6)), single: false, text: m[0], label: 'next week' };
    }
    if ((m = /\b(this week|the week|rest of the week|week)\b/.exec(s))) {
      const sun = addDays(today, (7 - today.getDay()) % 7);
      return { from: today, to: endOf(sun), single: false, text: m[0], label: 'this week' };
    }
    for (let i = 0; i < 7; i += 1) {
      const names = WEEKDAYS[i].join('|');
      const re = new RegExp('\\b(next |this |on )?(' + names + ')\\b');
      if ((m = re.exec(s))) {
        let ahead = (i - today.getDay() + 7) % 7;
        if (m[1] === 'next ' && ahead === 0) ahead = 7;
        return day(addDays(today, ahead), m[0]);
      }
    }
    m = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]* (\d{1,2})(st|nd|rd|th)?\b/.exec(s);
    if (m) {
      const month = MONTHS.indexOf(m[1].slice(0, 3));
      let d = new Date(today.getFullYear(), month, Number(m[2]));
      if (d < addDays(today, -60)) d = new Date(today.getFullYear() + 1, month, Number(m[2]));
      return day(d, m[0]);
    }
    return null;
  }

  /* Courses ---------------------------------------------------------------- */

  // Extra names people use for a subject (matched against the course name).
  const NICKNAMES = [
    [/chemistry/, ['chem']],
    [/computer science/, ['cs', 'comp sci', 'compsci', 'apcs', 'coding', 'programming']],
    [/pre-?calc/, ['precalc', 'pre calc', 'calc', 'math']],
    [/calculus/, ['calc', 'math']],
    [/algebra|geometry|statistics|math/, ['math']],
    [/english|literature/, ['ela', 'lit', 'english']],
    [/history/, ['hist', 'history', 'social studies', 'ss']],
    [/government|civics/, ['gov', 'civics']],
    [/cybersecurity/, ['cyber', 'security']],
    [/biology/, ['bio']],
    [/physics/, ['phys']],
    [/psychology/, ['psych']],
    [/economics/, ['econ']],
    [/spanish/, ['spanish', 'span']],
    [/french/, ['french']],
    [/recreational sports|physical education|phys ed|gym/, ['gym', 'pe', 'phys ed']],
    [/study hall/, ['study hall', 'sh']],
    [/lunch/, ['lunch']]
  ];

  /** Phrases that name a course: its names, short name, initials and nicknames. */
  function courseKeys(course) {
    const C = SGYR.courseNames;
    const full = String(course.title || '').toLowerCase();
    const simple = C ? C.simplify(course.title).name.toLowerCase() : full;
    const short = C && C.short ? C.short(course.title, course.id).toLowerCase() : simple;
    const keys = new Set([simple, short, full.replace(/\s*:.*$/, '')]);
    for (const name of [simple, short]) {
      const words = name.split(/[\s&:-]+/).filter((w) => w.length > 2 && !/^\d+$/.test(w) && !['and', 'the', 'for'].includes(w));
      if (words[0] && words[0].length >= 4) keys.add(words[0]);
      const initials = name.split(/[\s&:-]+/).filter(Boolean).map((w) => w[0]).join('');
      if (initials.length >= 2 && initials.length <= 4) keys.add(initials);
    }
    for (const [re, nicks] of NICKNAMES) if (re.test(simple)) nicks.forEach((n) => keys.add(n));
    return Array.from(keys).filter((k) => k && k.length >= 2);
  }

  /**
   * The course a search mentions: { course, text } with the longest
   * matching name, or null. Whole words only, so "class" or "calendar"
   * never count as a course.
   */
  function findCourseIn(input, courses) {
    const s = ' ' + normalize(input) + ' ';
    let best = null;
    const seen = new Set();
    for (const course of courses || []) {
      if (!course || seen.has(String(course.id))) continue;
      seen.add(String(course.id));
      for (const key of courseKeys(course)) {
        const esc = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // Two-letter keys ("cs", "pe") only count as the whole query or with spaces around them.
        if (!new RegExp('[\\s]' + esc + '[\\s]').test(s)) continue;
        if (!best || key.length > best.text.length) best = { course, text: key };
      }
    }
    if (best) return best;
    // One typo in a longer word of a course's name ("chemestry", "cybersecruity").
    for (const word of s.trim().split(' ')) {
      if (word.length < 5 || STOP.has(word)) continue;
      for (const course of courses || []) {
        const name = SGYR.courseNames ? SGYR.courseNames.simplify(course.title).name.toLowerCase() : String(course.title).toLowerCase();
        const words = name.split(/[\s&:-]+/).filter((w) => w.length >= 5);
        for (const key of courseKeys(course).filter((k) => !k.includes(' ')).concat(words)) {
          if (closeTo(word, key)) return { course, text: word };
        }
      }
    }
    return null;
  }

  /* Calculator ---------------------------------------------------------- */

  /** + - * / ^ % and parentheses, without eval. Returns a number or null. */
  function calc(input) {
    let s = normalize(input).replace(/^(what is|calculate|calc|compute|=)\s*/, '').replace(/\s+/g, '');
    s = s.replace(/×|x(?=\d|\()/g, '*').replace(/÷/g, '/');
    if (!/^[\d.+\-*/^%()]+$/.test(s) || !/\d/.test(s) || !/[+\-*/^%]/.test(s.replace(/^-/, ''))) return null;
    let i = 0;
    const peek = () => s[i];
    function num() {
      if (peek() === '(') { i += 1; const v = add(); if (peek() !== ')') throw new Error('paren'); i += 1; return v; }
      if (peek() === '-') { i += 1; return -num(); }
      const m = /^\d*\.?\d+/.exec(s.slice(i));
      if (!m) throw new Error('number');
      i += m[0].length;
      let v = Number(m[0]);
      if (peek() === '%') { i += 1; v /= 100; }
      return v;
    }
    function pow() { const b = num(); if (peek() === '^') { i += 1; return b ** pow(); } return b; }
    function mul() {
      let v = pow();
      while (peek() === '*' || peek() === '/') { const op = s[i]; i += 1; const r = pow(); v = op === '*' ? v * r : v / r; }
      return v;
    }
    function add() {
      let v = mul();
      while (peek() === '+' || peek() === '-') { const op = s[i]; i += 1; const r = mul(); v = op === '+' ? v + r : v - r; }
      return v;
    }
    try {
      const v = add();
      return i === s.length && Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : null;
    } catch (err) { return null; }
  }

  /* Intents ------------------------------------------------------------- */

  const HELP_RE = /^(\?+|help|guide|tips|examples?|commands?|search help|search guide)$|\bwhat (can|could|should) (i|you) (search|type|ask|do|look up|find)\b|\bhow (do i|to|does this|can i) (search|use (this|search|it))\b|\bwhat (does|is) (this|search) (do|for)\b|\bwhat (are|is) (the )?(commands|things i can (search|type))\b/;

  const INTENTS = [
    ['help', HELP_RE],
    ['time', /^(what )?time( is it)?( right now)?$|\bwhat time is it\b/],
    ['date', /^(what is )?(the |today'?s )?date$|\bwhat is (the date|today'?s date)\b|\bwhat is today\b/],
    ['next', /\b(next|upcoming) (class|period|block)\b|\bwhat (class )?is next\b|\bwhat do i have next\b|\bafter this( class)?\b|\bwhere (do i go|am i going|to go) next\b|^next$/],
    ['now', /\b(current|this) (class|period|block)\b|\bwhat (class|period) (is it|am i in|is now|is this|now)\b|\bwhat period is it\b|\bwhat class is it\b|\bwhere should i be\b|\bwhat am i in\b|\bwhat class am i\b/],
    ['break', /\b(winter|spring|summer|thanksgiving|holiday|next|christmas) (break|vacation)\b|\bvacation\b|\bwhen is (the )?(next )?break\b|\b(break|summer)\b.*\b(when|until|how long)\b|\b(when|until|how long)\b.*\bbreak\b|^break$/],
    ['left', /\bhow (long|much time|many (minutes|mins))\b|\buntil (the )?bell\b|\bwhen (does|is) (this|the|my) (class|period|bell)\b|\btime left\b|\bminutes left\b|\bbell\b/],
    ['end', /\bwhen (does|is) school (end|over|out|done)\b|\bschool (end|ends|out|over)\b|\blast bell\b|\bdismissal\b|\bwhen (do|can) (i|we) (go home|leave|get out)\b|\bend of (the )?day\b/],
    ['start', /\bwhen (does|is) school (start|begin)\b|\bschool (starts|start|begins)\b|\bfirst (class|period|bell)\b|\bwhat time (does|is) school\b/],
    ['lunch', /\blunch\b/],
    ['schoolOn', /\b(is there|do (i|we) have|any|got) school\b|\bschool (today|tomorrow|on)\b|\b(a )?day off\b|\bno school\b|\bsnow day\b|\bdelay(ed)?\b|\bhalf day\b|\bearly dismissal\b/],
    ['day', /\bwhat day\b|\bday number\b|\b(which|what) rotation\b|\bis (it|today|tomorrow) (a )?day \d\b|\brotation day\b|^day$/],
    ['missed', /\bwhat did i miss\b|\bcatch me up\b|\bcatch up\b|\bwhat is new in\b|\banything new in\b|\bwhat happened in\b/],
    ['messages', /\bmessages?\b|\binbox\b|\bdms?\b|\bwho (messaged|texted|emailed) me\b/],
    ['notifications', /\bnotifications?\b|\balerts?\b|\banything new\b|\bunread\b/],
    ['missing', /\bmissing\b|\bdid ?n'?t (turn|hand|do)\b|\bnot turned in\b/],
    ['tests', /\b(tests?|quiz(zes)?|exams?|assessments?|midterms?|finals?)\b/],
    ['due', /\b(due|homework|assignments?|to ?do|todo|deadlines?|overdue|late work|work)\b/],
    ['grade', /\b(grades?|scores?|average|percent(age)?|gpa|how am i doing|doing in|marks?)\b/],
    ['teacher', /\b(teacher|teaches|instructor|email|contact|who is my)\b/],
    ['room', /\b(room|classroom|where is|location|which room|what room)\b/],
    ['schedule', /\b(schedule|classes|periods|timetable|bell times?|my day)\b/]
  ];

  /**
   * What a search asks: { intent, when, course, words } (intent null for
   * plain searches). courses: Schoology courses ({ id, title }) for
   * course names.
   */
  function parse(raw, now, courses) {
    if (/^\s*\?+\s*$/.test(String(raw || ''))) return { intent: 'help', text: '?' };
    const text = normalize(raw);
    if (!text) return { intent: null, text };
    const when = parseWhen(text, now);
    const found = findCourseIn(text, courses);
    let intent = null;
    for (const [name, re] of INTENTS) if (re.test(text)) { intent = name; break; }
    // "lunch" names a course too: only a question when asked as one.
    if (intent === 'lunch' && !/\bwhen|what time|lunch (today|tomorrow)|is lunch\b/.test(text)) intent = null;
    if (!intent && calc(text) !== null) intent = 'calc';
    if (!intent && /^\d+(\.\d+)? (out of|of) \d+(\.\d+)?$/.test(text)) intent = 'calc';
    // A course and a page of it: "english grades", "chem updates".
    if (found && (!intent || intent === 'grade') && /\b(updates|materials|grades? page|gradebook|members|posts)\b/.test(text)) intent = 'coursePage';
    if (intent === 'day' && /\bdue\b/.test(text)) intent = 'due';
    // "message my english teacher" is about the teacher, not your inbox.
    if ((intent === 'messages' || intent === 'notifications') && /\b(teacher|teaches)\b/.test(text)) intent = 'teacher';
    return { intent, when, course: found ? found.course : null, courseText: found ? found.text : '', text };
  }

  /* ------------------------------------------------------------------ */
  /* Answers                                                              */
  /* ------------------------------------------------------------------ */

  const S = () => SGYR.schedule;
  const F = () => SGYR.features;
  const nowDate = () => (SGYR.clock ? SGYR.clock.now() : new Date());
  const shortName = (course) => (course ? (SGYR.courseNames.short ? SGYR.courseNames.short(course.title, course.id) : SGYR.courseNames.simplify(course.title).name) : '');
  const fullName = (course) => (course ? SGYR.courseNames.simplify(course.title).name : '');
  const courseUrl = (course, page) => '/course/' + course.id + '/' + (page || 'materials');
  const subjectOf = (course) => (course ? SGYR.courseNames.subjectForId(course.id, course.title) : null);
  const fmtTime = (d) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d);
  const fmtShort = (d) => new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(d);

  function minutes(n) {
    if (n <= 0) return 'now';
    if (n < 60) return n + ' min';
    const hrs = Math.floor(n / 60);
    return hrs + ' hr' + (n % 60 ? ' ' + (n % 60) + ' min' : '');
  }

  // PowerSchool data and missing work, read when the palette opens.
  let ps = null;
  let psMissing = null;
  let warming = null;
  let notes = null; // saved notifications (account menu feed)
  let msgs = null;  // saved message threads

  /** Read PowerSchool's saved grades (and missing work) for answers; onUpdate when ready. */
  function warm(onUpdate) {
    if (warming) return warming;
    const P = SGYR.powerschool;
    const tasks = [];
    if (P && P.enabled()) {
      tasks.push(P.load().then((d) => { ps = d; }).catch(() => {}));
      if (F() && F().psAssignmentLists) {
        tasks.push(F().psAssignmentLists().then((lists) => {
          psMissing = [];
          for (const l of lists || []) for (const a of l.assignments || []) if ((a.flags || []).includes('missing')) psMissing.push({ title: a.title, course: l.course && l.course.name, due: a.due || '' });
        }).catch(() => {}));
      }
    }
    const V = SGYR.accountViews;
    if (V && V.savedFeed) {
      tasks.push(V.savedFeed('notifications').then((f) => { notes = f && Array.isArray(f.value) ? f.value : notes; }).catch(() => {}));
      tasks.push(V.savedFeed('messages').then((f) => { msgs = f && Array.isArray(f.value) ? f.value : msgs; }).catch(() => {}));
      // Fresh copies too (they also update the account menu's counts).
      if (V.notifications) tasks.push(V.notifications().then((l) => { notes = l; }).catch(() => {}));
      if (V.messages) tasks.push(V.messages().then((l) => { msgs = l; }).catch(() => {}));
    }
    warming = Promise.all(tasks).then(() => { if (onUpdate) onUpdate(); }).finally(() => { setTimeout(() => { warming = null; }, 30000); });
    return warming;
  }

  function psFor(course) {
    if (!course || !ps || !SGYR.powerschool) return null;
    return SGYR.powerschool.matchCourse({ id: course.id, title: course.title, section: course.section || '' }, ps);
  }

  const item = (o) => Object.assign({ group: 'Answer' }, o);

  function slotsFor(date) {
    const sched = S();
    const day = sched.dayOf(date);
    if (!day) return [];
    const classes = sched.classesOn(day);
    return sched.bellsFor(date).map((b) => ({ id: b.id, label: sched.PERIOD_LABEL(b.id), course: classes.get(b.id) || null, start: b.start, end: b.end }));
  }

  const slotName = (slot) => (slot.course ? fullName(slot.course) : slot.label);

  function classItem(slot, subtitle, id) {
    return item({ id: id || 'ask-slot-' + slot.id, title: slotName(slot), subtitle, icon: 'book', subject: subjectOf(slot.course), url: slot.course ? courseUrl(slot.course) : null, run: slot.course ? null : () => SGYR.scheduleUI && SGYR.scheduleUI.open() });
  }

  /** "Monday, Dec 14 is Day 4" / "No school: Winter break" for a date. */
  function describeDay(date) {
    const sched = S();
    const info = sched.describeDate ? sched.describeDate(date) : null;
    const day = sched.dayOf(date);
    const kind = sched.kindOf ? sched.kindOf(date) : 'regular';
    if (day) return { school: true, text: ((sched.dayLabel && sched.dayLabel(day)) || 'School day') + (kind !== 'regular' && sched.KIND_LABEL ? ' · ' + sched.KIND_LABEL[kind] : ''), day };
    if (info && info.kind === 'weekend') return { school: false, text: 'Weekend' };
    return { school: false, text: (info && info.reason) || 'No school' };
  }

  function answerSchedule(q, now) {
    const sched = S();
    if (!sched) return [];
    const st = sched.status(now);
    const out = [];
    const nextDayFirst = () => {
      const nd = st.nextDay || sched.nextSchoolDay(now);
      if (!nd) return null;
      const slot = slotsFor(nd.date)[0];
      return slot ? { nd, slot } : null;
    };
    switch (q.intent) {
      case 'next': {
        if ((st.state === 'class' || st.state === 'passing' || st.state === 'before') && st.next) {
          const left = sched.minutesUntil(st.next.start, now);
          out.push(classItem(st.next, 'Next · ' + st.next.label + ' at ' + sched.timeLabel(st.next.start) + ' · in ' + minutes(left), 'ask-next'));
          const then = st.state === 'class' ? null : st.then;
          if (then) out.push(classItem(then, 'Then · ' + then.label + ' at ' + sched.timeLabel(then.start)));
        } else if (st.state === 'class') {
          out.push(item({ id: 'ask-next', title: 'That’s your last class today', subtitle: slotName(st.now) + ' ends at ' + sched.timeLabel(st.now.end), icon: 'check' }));
        } else {
          const f = nextDayFirst();
          if (f) out.push(classItem(f.slot, 'First class ' + fmtShort(f.nd.date) + (sched.rotates() ? ' (Day ' + f.nd.day + ')' : '') + ' · ' + sched.timeLabel(f.slot.start), 'ask-next'));
        }
        break;
      }
      case 'now': {
        if (st.state === 'class') out.push(classItem(st.now, 'You’re in ' + st.now.label + ' · ' + minutes(sched.minutesUntil(st.now.end, now)) + ' left (ends ' + sched.timeLabel(st.now.end) + ')', 'ask-now'));
        else if (st.state === 'passing' && st.next) out.push(classItem(st.next, 'Passing time · ' + st.next.label + ' starts at ' + sched.timeLabel(st.next.start) + ' (in ' + minutes(sched.minutesUntil(st.next.start, now)) + ')', 'ask-now'));
        else if (st.state === 'before' && st.next) out.push(classItem(st.next, 'School hasn’t started · first class at ' + sched.timeLabel(st.next.start), 'ask-now'));
        else out.push(item({ id: 'ask-now', title: st.state === 'after' ? 'School’s out for today' : 'No school today', subtitle: describeDay(now).text, icon: 'sun', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }));
        break;
      }
      case 'left': {
        if (st.state === 'class') out.push(item({ id: 'ask-left', title: minutes(sched.minutesUntil(st.now.end, now)) + ' left', subtitle: slotName(st.now) + ' · the bell rings at ' + sched.timeLabel(st.now.end), icon: 'clock', subject: subjectOf(st.now.course), url: st.now.course ? courseUrl(st.now.course) : null }));
        else if ((st.state === 'passing' || st.state === 'before') && st.next) out.push(item({ id: 'ask-left', title: minutes(sched.minutesUntil(st.next.start, now)) + ' until ' + slotName(st.next), subtitle: st.next.label + ' starts at ' + sched.timeLabel(st.next.start), icon: 'clock', subject: subjectOf(st.next.course), url: st.next.course ? courseUrl(st.next.course) : null }));
        else out.push(item({ id: 'ask-left', title: 'No class right now', subtitle: st.state === 'after' ? 'School’s out for today' : describeDay(now).text, icon: 'clock' }));
        break;
      }
      case 'end': {
        const slots = st.slots || [];
        const last = slots[slots.length - 1];
        if (last && st.state !== 'after' && st.state !== 'off') {
          const endAt = sched.timeLabel(last.end);
          out.push(item({ id: 'ask-end', title: 'School ends at ' + endAt, subtitle: 'In ' + minutes(sched.minutesUntil(last.end, now)) + ' · last class: ' + slotName(last), icon: 'clock' }));
        } else {
          const f = nextDayFirst();
          const lastNext = f ? slotsFor(f.nd.date).slice(-1)[0] : null;
          out.push(item({ id: 'ask-end', title: st.state === 'after' ? 'School’s already out today' : 'No school today', subtitle: lastNext ? 'Next school day ends at ' + sched.timeLabel(lastNext.end) + ' (' + fmtShort(f.nd.date) + ')' : '', icon: 'check' }));
        }
        break;
      }
      case 'start': {
        const target = q.when ? q.when.from : null;
        let date = target;
        let slot = null;
        if (!date) {
          if (st.state === 'before' && st.slots && st.slots[0]) { date = now; slot = st.slots[0]; } else { const f = nextDayFirst(); if (f) { date = f.nd.date; slot = f.slot; } }
        } else slot = slotsFor(date)[0];
        if (slot) out.push(classItem(slot, 'School starts at ' + sched.timeLabel(slot.start) + ' on ' + fmtShort(date) + ' · first: ' + slot.label, 'ask-start'));
        else if (date) out.push(item({ id: 'ask-start', title: 'No school ' + (q.when ? q.when.label : ''), subtitle: describeDay(date).text, icon: 'sun' }));
        break;
      }
      case 'lunch': {
        const date = q.when ? q.when.from : (st.state === 'after' || st.state === 'off' ? (st.nextDay || sched.nextSchoolDay(now) || {}).date : now);
        const lunch = date ? slotsFor(date).filter((s) => /lunch/i.test((s.course && s.course.title) || '') || s.id === 'LL') : [];
        if (lunch.length) for (const s of lunch) out.push(classItem(s, s.label + ' · ' + sched.timeLabel(s.start) + '–' + sched.timeLabel(s.end) + ' · ' + fmtShort(date)));
        break;
      }
      case 'day':
      case 'schoolOn': {
        const date = q.when ? q.when.from : now;
        const d = describeDay(date);
        const label = q.when ? (q.when.single ? q.when.label : fmtDay(date)) : 'today';
        const title = q.intent === 'schoolOn'
          ? (d.school ? 'Yes, there’s school ' + label : 'No school ' + label)
          : (d.school ? cap(label) + ' is ' + d.text : 'No school ' + label);
        out.push(item({ id: 'ask-day', title, subtitle: fmtDay(date) + ' · ' + d.text, icon: d.school ? 'calendar' : 'sun', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }));
        break;
      }
      case 'break': {
        const b = F() && F().nextBreak ? F().nextBreak(now) : null;
        if (b) {
          const nextDay = S().nextSchoolDay ? S().nextSchoolDay(b.to) : null;
          const back = nextDay ? nextDay.date : new Date(b.to.getTime() + DAY);
          out.push(item({ id: 'ask-break', title: b.now ? 'You’re on ' + b.label : b.label + ' starts ' + fmtShort(b.from), subtitle: b.now ? 'Back ' + fmtShort(back) : b.schoolDays + (b.schoolDays === 1 ? ' school day' : ' school days') + ' away · back ' + fmtShort(back), icon: 'sun', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }));
        } else {
          out.push(item({ id: 'ask-break', title: 'No break on the school calendar soon', subtitle: 'Open the school schedule to see days off', icon: 'sun', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() }));
        }
        break;
      }
      case 'schedule': {
        let date = q.when ? q.when.from : now;
        if (!q.when && (st.state === 'after' || st.state === 'off')) { const nd = st.nextDay || sched.nextSchoolDay(now); if (nd) date = nd.date; }
        const slots = slotsFor(date);
        const d = describeDay(date);
        out.push(item({ id: 'ask-schedule', title: fmtDay(date) + ' · ' + d.text, subtitle: slots.length ? slots.length + ' periods · ' + sched.timeLabel(slots[0].start) + '–' + sched.timeLabel(slots[slots.length - 1].end) : 'No classes', icon: 'calendar', run: () => SGYR.features && SGYR.features.openPlanner() }));
        for (const s of slots) out.push(classItem(s, s.label + ' · ' + sched.timeLabel(s.start) + '–' + sched.timeLabel(s.end)));
        break;
      }
      default:
        break;
    }
    return out;
  }

  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

  function answerWork(q, now, due) {
    const f = F();
    const isTest = (t) => !!(f && f.isTest(t));
    const snoozed = (u) => !!(f && f.isSnoozed && f.isSnoozed(u));
    let list = (due || []).filter((t) => !snoozed(t.url));
    let label = '';
    if (q.intent === 'tests') list = list.filter((t) => isTest(t.title));
    if (q.course) {
      const names = new Set([fullName(q.course).toLowerCase(), shortName(q.course).toLowerCase(), String(q.course.title).toLowerCase()]);
      list = list.filter((t) => names.has(String(t.course || '').toLowerCase()) || String(t.course || '').toLowerCase().startsWith(fullName(q.course).toLowerCase()));
    }
    const overdueAsked = /\b(overdue|late)\b/.test(q.text);
    if (overdueAsked) { list = list.filter((t) => t.bucket === 'overdue'); label = 'overdue'; } else if (q.when) {
      list = list.filter((t) => t.due && t.due >= q.when.from && t.due <= q.when.to);
      label = q.when.label === 'tonight' ? 'tonight' : (q.when.single && !/^(today|tomorrow)$/.test(q.when.label) ? 'on ' : '') + q.when.label;
    }
    list.sort((a, b) => (a.due || Infinity) - (b.due || Infinity));
    const noun = q.intent === 'tests' ? ['test or quiz', 'tests and quizzes'] : ['thing due', 'things due'];
    const where = q.course ? ' in ' + shortName(q.course) : '';
    const out = [];
    if (!list.length) {
      out.push(item({ id: 'ask-work', title: (q.intent === 'tests' ? 'No tests or quizzes' : overdueAsked ? 'Nothing overdue' : 'Nothing due') + where + (label && !overdueAsked ? ' ' + label : ''), subtitle: due && due.length ? 'From your To-Do list' : 'Visit Home once so the To-Do list is saved', icon: 'checkCircle', run: () => f && f.openPlanner() }));
      return out;
    }
    const n = list.length;
    out.push(item({ id: 'ask-work', title: n + ' ' + (overdueAsked ? (n === 1 ? 'overdue assignment' : 'overdue assignments') : (n === 1 ? noun[0] : noun[1])) + where + (label && !overdueAsked ? ' ' + label : ''), subtitle: 'Open the week planner', icon: q.intent === 'tests' ? 'target' : 'checkCircle', run: () => f && f.openPlanner() }));
    for (const t of list.slice(0, 6)) {
      out.push(item({ id: 'ask-due-' + t.url, title: t.title, subtitle: [isTest(t.title) ? 'Test' : '', t.due ? fmtShort(t.due) + ' · ' + fmtTime(t.due) : t.statusLabel, t.course].filter(Boolean).join(' · '), icon: isTest(t.title) ? 'target' : t.bucket === 'overdue' ? 'alert' : 'clock', url: t.url }));
    }
    return out;
  }

  function answerMissing(q) {
    if (!SGYR.powerschool || !SGYR.powerschool.enabled()) {
      return [SGYR.powerschool && SGYR.powerschool.available()
        ? item({ id: 'ask-missing', title: 'Missing work comes from PowerSchool', subtitle: 'Turn on PowerSchool sync in settings to see it here', icon: 'alert', run: () => SGYR.allSettings && SGYR.allSettings.open() })
        : item({ id: 'ask-missing', title: 'Check your grades for missing work', subtitle: 'Open the Grade Report', icon: 'alert', url: '/grades/grades' })];
    }
    if (!psMissing) return [item({ id: 'ask-missing', title: 'Checking PowerSchool…', subtitle: 'Missing work', icon: 'clock' })];
    let list = psMissing;
    if (q.course) { const short = SGYR.courseNames.simplify(q.course.title).name; list = list.filter((m) => SGYR.courseNames.simplify(m.course || '').name === short); }
    const out = [item({ id: 'ask-missing', title: list.length ? list.length + ' missing in PowerSchool' + (q.course ? ' · ' + shortName(q.course) : '') : 'Nothing missing' + (q.course ? ' in ' + shortName(q.course) : ''), subtitle: 'Open your grades', icon: list.length ? 'alert' : 'checkCircle', url: '/grades/grades' })];
    for (const m of list.slice(0, 6)) out.push(item({ id: 'ask-missing-' + m.course + m.title, title: m.title, subtitle: 'Missing · ' + (SGYR.courseNames.simplify(m.course || '').name || ''), icon: 'alert', url: '/grades/grades' }));
    return out;
  }

  function gradeText(match) {
    const c = match && match.current;
    return c ? c.display : '';
  }

  function answerGrade(q) {
    const P = SGYR.powerschool;
    if (!P || !P.enabled() || !ps) {
      const url = q.course ? courseUrl(q.course, 'student_grades') : '/grades/grades';
      return [item({ id: 'ask-grade', title: q.course ? 'Grades for ' + shortName(q.course) : 'Your grades', subtitle: P && P.enabled() ? 'Reading PowerSchool…' : P && P.available() ? 'Open the Grade Report (PowerSchool sync adds live grades here)' : 'Open the Grade Report', icon: 'chart', url })];
    }
    const age = P.ageText ? P.ageText(ps.syncedAt) : '';
    if (q.course) {
      const m = psFor(q.course);
      const g = gradeText(m);
      return [item({ id: 'ask-grade', title: g ? shortName(q.course) + ': ' + g : 'No PowerSchool grade for ' + shortName(q.course) + ' yet', subtitle: [m && m.current && m.current.term, 'PowerSchool', age].filter(Boolean).join(' · '), icon: 'chart', subject: subjectOf(q.course), url: '/grades/grades' })];
    }
    const out = [];
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const rows = (ps.courses || []).filter((c) => c.current).map((c) => ({ name: SGYR.courseNames.simplify(c.name).name, g: c.current.display, pct: c.current.percent }));
    const pcts = rows.map((r) => r.pct).filter((p) => typeof p === 'number');
    const avg = pcts.length ? Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10 : null;
    out.push(item({ id: 'ask-grade', title: avg !== null ? 'Average ' + avg + '% across ' + pcts.length + ' classes' : 'Your grades', subtitle: [ps.activeTerm, 'PowerSchool', age].filter(Boolean).join(' · '), icon: 'chart', url: '/grades/grades' }));
    for (const r of rows.slice(0, 8)) {
      const course = dir ? SGYR.courseNames.findCourse && dir.courses.find((c) => SGYR.courseNames.simplify(c.title).name === r.name) : null;
      out.push(item({ id: 'ask-grade-' + r.name, title: r.name, subtitle: r.g, icon: 'chart', subject: subjectOf(course), url: '/grades/grades' }));
    }
    return out;
  }

  function answerPerson(q) {
    if (!q.course) return [];
    const m = psFor(q.course);
    if (!m) return [item({ id: 'ask-' + q.intent, title: shortName(q.course), subtitle: SGYR.powerschool && SGYR.powerschool.enabled() ? 'PowerSchool hasn’t listed this class yet' : SGYR.powerschool && SGYR.powerschool.available() ? 'Teacher and room come from PowerSchool sync (turn it on in settings)' : 'Open the course to see its teacher', icon: 'user', subject: subjectOf(q.course), url: courseUrl(q.course) })];
    // PowerSchool lists "Lee, Jordan": show "Jordan Lee".
    const teacher = String(m.teacher || '').replace(/^\s*([^,]+),\s*(.+?)\s*$/, '$2 $1');
    if (q.intent === 'room') return [item({ id: 'ask-room', title: m.room ? shortName(q.course) + ' is in room ' + m.room : 'No room listed for ' + shortName(q.course), subtitle: teacher ? 'with ' + teacher : '', icon: 'pin', subject: subjectOf(q.course), url: courseUrl(q.course) })];
    const email = /^[^\s@<>()"']+@[^\s@<>()"']+\.[a-z]{2,}$/i.test(m.email || '') ? m.email : '';
    const wantsEmail = /\b(email|contact|message|write)\b/.test(q.text);
    return [item({
      id: 'ask-teacher',
      title: teacher || 'No teacher listed',
      subtitle: [shortName(q.course), m.room ? 'Room ' + m.room : '', email ? (wantsEmail ? 'Enter to email' : email) : ''].filter(Boolean).join(' · '),
      icon: email ? 'mail' : 'user',
      subject: subjectOf(q.course),
      url: email ? null : courseUrl(q.course),
      run: email ? () => { window.location.href = 'mailto:' + email; } : null
    })];
  }

  /** "Ms. West posted Unit 5 Quiz in English 11" from a notification's parts. */
  function noteText(n) {
    let out = '';
    (n.parts || []).forEach((part, i) => { out += part + (i < (n.args || []).length ? n.args[i] : ''); });
    return out.replace(/\s+/g, ' ').trim();
  }

  function answerNotifications(q) {
    if (!notes) return [item({ id: 'ask-notes', title: 'Reading your notifications…', icon: 'inbox', run: () => SGYR.accountMenu && SGYR.accountMenu.open('notifications') })];
    let list = notes;
    if (q.course) { const name = fullName(q.course).toLowerCase(); list = list.filter((n) => noteText(n).toLowerCase().includes(name) || (n.args || []).some((a) => String(a).toLowerCase() === name)); }
    const unread = list.filter((n) => n.unread);
    const show = (unread.length ? unread : list).slice(0, 6);
    const out = [item({ id: 'ask-notes', title: unread.length ? unread.length + ' unread notification' + (unread.length === 1 ? '' : 's') : 'No unread notifications', subtitle: (q.course ? shortName(q.course) + ' · ' : '') + 'Open notifications', icon: 'inbox', run: () => SGYR.accountMenu && SGYR.accountMenu.open('notifications') })];
    for (const n of show) out.push(item({ id: 'ask-note-' + (n.key || noteText(n)), title: noteText(n) || 'Notification', subtitle: [n.unread ? 'Unread' : '', n.when].filter(Boolean).join(' · '), icon: n.unread ? 'alert' : 'inbox', url: n.url }));
    return out;
  }

  function answerMessages(q) {
    if (!msgs) return [item({ id: 'ask-msgs', title: 'Reading your messages…', icon: 'mail', url: '/messages' })];
    const from = /\bfrom ([a-z .'-]{2,40})$/.exec(q.text);
    let list = msgs;
    let who = '';
    if (from) {
      const words = from[1].replace(/\b(mr|mrs|ms|miss|dr|mx)\.?\b/g, '').trim().split(/\s+/).filter((w) => w.length >= 2);
      who = from[1].trim();
      list = list.filter((m) => words.every((w) => String(m.name || '').toLowerCase().includes(w)));
    }
    const unread = list.filter((m) => m.unread && !m.mine);
    const out = [item({ id: 'ask-msgs', title: who ? (list.length ? list.length + ' conversation' + (list.length === 1 ? '' : 's') + ' with ' + cap(who) : 'No messages from ' + cap(who)) : unread.length ? unread.length + ' unread message' + (unread.length === 1 ? '' : 's') : 'No unread messages', subtitle: 'Open Messages', icon: 'mail', url: '/messages' })];
    for (const m of (who ? list : (unread.length ? unread : list)).slice(0, 6)) out.push(item({ id: 'ask-msg-' + m.id, title: m.name || 'Message', subtitle: [m.unread && !m.mine ? 'Unread' : '', m.title, m.preview].filter(Boolean).join(' · '), icon: 'mail', url: m.url }));
    return out;
  }

  /** "what did I miss in chem": that class's notifications and work this week. */
  function answerMissed(q, now, due) {
    if (!q.course) return answerNotifications(q);
    const out = [item({ id: 'ask-missed', title: 'Catch up on ' + shortName(q.course), subtitle: 'Open its updates', icon: 'discussion', subject: subjectOf(q.course), url: courseUrl(q.course, 'updates') })];
    const notesFor = answerNotifications(q).slice(1, 4);
    const week = answerWork({ intent: 'due', course: q.course, when: { from: startOf(now), to: endOf(addDays(now, 7)), single: false, label: 'this week' }, text: '' }, now, due).slice(1, 4);
    return out.concat(notesFor, week);
  }

  function answerCalc(q) {
    const frac = /^(\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*(\d+(?:\.\d+)?)$/.exec(q.text.replace(/^what is /, ''));
    const v = frac ? Number(frac[1]) / Number(frac[2]) : calc(q.text);
    if (v === null || !Number.isFinite(v)) return [];
    const shown = Math.round(v * 1e4) / 1e4;
    const pct = frac ? Math.round(v * 1000) / 10 : null;
    const title = frac ? pct + '%' : '= ' + shown.toLocaleString();
    const copy = String(frac ? pct + '%' : shown);
    return [item({ id: 'ask-calc', title, subtitle: (frac ? frac[1] + ' out of ' + frac[2] : q.text) + ' · Enter to copy', icon: 'grid', keepOpen: false, run: () => navigator.clipboard && navigator.clipboard.writeText(copy).then(() => SGYR.island && SGYR.island.show({ id: 'copied', icon: 'check', tone: 'accent', text: 'Copied ' + copy, duration: 1600 }, true)).catch(() => {}) })];
  }

  function answerCoursePage(q) {
    const c = q.course;
    const pages = [['updates', 'Updates', 'discussion', /updates|posts/], ['student_grades', 'Grades', 'chart', /grades?|gradebook/], ['materials', 'Materials', 'folder', /materials/]];
    const pick = pages.find((p) => p[3].test(q.text)) || pages[2];
    return [item({ id: 'ask-page', title: shortName(c) + ' · ' + pick[1], subtitle: fullName(c), icon: pick[2], subject: subjectOf(c), url: courseUrl(c, pick[0]) })];
  }

  /**
   * Answers for a search, best first: [] when it isn't a question.
   * ctx: { due: To-Do items, courses: Schoology courses }.
   */
  function answer(raw, ctx) {
    const now = nowDate();
    const q = parse(raw, now, (ctx && ctx.courses) || []);
    if (!q.intent) return [];
    switch (q.intent) {
      case 'help':
        return [item({ id: 'ask-help', title: 'Search guide', subtitle: 'Everything you can type here, with examples to try', icon: 'sparkle', guide: true, keepOpen: true })];
      case 'time':
        return [item({ id: 'ask-time', title: 'It’s ' + fmtTime(now), subtitle: fmtDay(now) + (S() && S().dayLabel(S().dayOf(now)) ? ' · ' + S().dayLabel(S().dayOf(now)) : ''), icon: 'clock' })];
      case 'date':
        return [item({ id: 'ask-date', title: fmtDay(now), subtitle: S() ? describeDay(now).text : '', icon: 'calendar', run: () => SGYR.scheduleUI && SGYR.scheduleUI.open() })];
      case 'calc':
        return answerCalc(q);
      case 'due':
      case 'tests':
        return answerWork(q, now, (ctx && ctx.due) || []);
      case 'missing':
        return answerMissing(q);
      case 'grade':
        return answerGrade(q);
      case 'teacher':
      case 'room':
        return answerPerson(q);
      case 'notifications':
        return answerNotifications(q);
      case 'messages':
        return answerMessages(q);
      case 'missed':
        return answerMissed(q, now, (ctx && ctx.due) || []);
      case 'coursePage':
        return answerCoursePage(q);
      default:
        return S() ? answerSchedule(q, now) : [];
    }
  }

  /* ------------------------------------------------------------------ */
  /* Guide                                                                */
  /* ------------------------------------------------------------------ */

  /** The search guide: sections of examples (each one runs as a search). */
  const GUIDE = Object.freeze([
    { title: 'Your day', icon: 'clock', examples: ['next class', 'what period is it', 'how long until the bell', 'when does school end', 'when is lunch', 'my schedule tomorrow'] },
    { title: 'Days and breaks', icon: 'calendar', examples: ['what day is it', 'is there school friday', 'what day is tomorrow', 'when is winter break', 'what time is it'] },
    { title: 'Work', icon: 'checkCircle', examples: ['what’s due tomorrow', 'homework this week', 'tests this week', 'overdue', 'chem homework', 'missing work'] },
    { title: 'Classes', icon: 'book', examples: ['chem', 'english grades', 'my grade in pre-calc', 'my grades', 'who teaches history', 'email my english teacher', 'what room is cs in'] },
    { title: 'Inbox', icon: 'inbox', examples: ['unread notifications', 'my messages', 'messages from west', 'what did I miss in chem', 'catch me up'] },
    { title: 'Quick tools', icon: 'grid', examples: ['45/50', '38 out of 42', '(88 + 92 + 79) / 3', 'week planner', 'focus mode', 'dark mode'] }
  ]);

  const GUIDE_TIPS = Object.freeze([
    ['Typos are fine', '“chemestry” still finds Chemistry.'],
    ['Nicknames work', 'chem, cs, pre-calc, math, ela, gym, cyber…'],
    ['Dates work', 'today, tonight, tomorrow, friday, next week, dec 15.'],
    ['Filters', 'Start with > for actions, @ for courses and groups, ! for due work.']
  ]);

  SGYR.ask = Object.freeze({ normalize, contentWords, distance, closeTo, parseWhen, findCourseIn, courseKeys, calc, parse, answer, warm, GUIDE, GUIDE_TIPS, STOP });
})();
