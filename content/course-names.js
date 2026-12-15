/*
 * Redesign for Schoology — simpler course names for display.
 *
 * Schoology names courses like "Eng 11 Hon", "Pre-Calc Hon",
 * "RHS - Post Secondary Planning" and sections like "2(A-E) 3(B)". For
 * display only (links, aria-labels and Schoology's own data are unchanged):
 *   name     "Eng 11 Hon"            -> "English 11"   (+ honors flag)
 *            "RHS - Post Secondary…" -> "Post Secondary Planning"
 *            "US History-20th…"      -> "US History: 20th Century"
 *            "AP Cybersecurity"      -> "Cybersecurity"  (+ Advanced Placement)
 *   section  see SCHEDULE below: "4(A-E)" -> "Period 3",
 *            "2(A-E) 3(B)" -> "Period 1 · Period 2 on Day 2",
 *            "1(A-E)" -> Lunch & Learn, "Class of 2028" unchanged
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.courseNames) return;

  // Whole-word abbreviations → full words (case-sensitive on purpose:
  // "Eng" the abbreviation, not "eng" inside another word).
  const ABBREVIATIONS = [
    [/\bEng\b/g, 'English'],
    [/\bPre-Calc\b/g, 'Pre-Calculus'],
    [/\bCalc\b/g, 'Calculus'],
    [/\bChem\b/g, 'Chemistry'],
    [/\bBio\b/g, 'Biology'],
    [/\bGov\b/g, 'Government'],
    [/\bLit\b/g, 'Literature'],
    [/\bAlg\b/g, 'Algebra'],
    [/\bStats\b/g, 'Statistics'],
    [/\bComp Sci\b/g, 'Computer Science'],
    [/\bHist\b/g, 'History'],
    [/\bPsych\b/g, 'Psychology'],
    [/\bEcon\b/g, 'Economics'],
    [/\bEnv\b/g, 'Environmental'],
    [/\bAdv\b/g, 'Advanced'],
    [/\bPhys Ed\b/g, 'Physical Education']
  ];

  const cache = new Map();

  /** @returns {{ name: string, honors: boolean, ap: boolean }} */
  function simplify(raw) {
    const input = String(raw || '').trim();
    if (cache.has(input)) return cache.get(input);
    let name = input;
    // "Course: 4(A-E)" / "Course : 9(A-E) School" → course part only.
    name = name.replace(/\s*:\s*\d+\s*\(.*$/, '');
    // School prefixes such as "RHS - ".
    name = name.replace(/^[A-Z]{2,5}\s+-\s+/, '');
    // "AP Computer Science A" → "Computer Science A" + Advanced Placement.
    let ap = false;
    name = name.replace(/^\s*AP\b\.?\s+/, () => {
      ap = true;
      return '';
    });
    let honors = false;
    name = name.replace(/\s*\b(Hon|Honors|Honours|H)\b\.?\s*$/i, () => {
      honors = true;
      return '';
    });
    for (const [re, full] of ABBREVIATIONS) name = name.replace(re, full);
    // "History-20th" → "History: 20th"
    name = name.replace(/([A-Za-z])-(\d)/g, '$1: $2');
    name = name.replace(/\s+and\s+/g, ' & ');
    name = name.replace(/\s{2,}/g, ' ').trim() || input;
    const result = { name, honors, ap };
    cache.set(input, result);
    return result;
  }

  /*
   * School schedule (Rustin HS, WCASD). Schoology section codes look like
   * "2(A-E) 3(B)": a slot number plus the rotation days (A–E) it meets.
   *  - Slot numbers are one higher than real class periods (8-period day):
   *    slot 2 = Period 1 … slot 9 = Period 8.
   *  - Slot 1 is Lunch & Learn, a 30-minute block between Periods 4 and 5.
   * Any course can be given its own label in "Customize courses".
   */
  const SCHEDULE = Object.freeze({
    codeOffset: -1,
    periods: 8,
    allDays: 'ABCDE',
    special: {
      1: { label: 'Between Periods 4 & 5 · 30 min', sort: 4.5 }
    }
  });

  function expandDays(spec) {
    const days = new Set();
    for (const part of String(spec).toUpperCase().split(',')) {
      const range = /^\s*([A-Z])\s*-\s*([A-Z])\s*$/.exec(part);
      if (range) {
        for (let c = range[1].charCodeAt(0); c <= range[2].charCodeAt(0); c += 1) days.add(String.fromCharCode(c));
      } else if (/^\s*[A-Z]\s*$/.test(part)) {
        days.add(part.trim());
      }
    }
    return [...days].sort();
  }

  function joinList(items) {
    if (items.length <= 1) return items.join('');
    return items.slice(0, -1).join(', ') + ' & ' + items[items.length - 1];
  }

  /**
   * Rotation days are numbered at school (Day 1–5); Schoology uses letters.
   * ["B"] → "Day 2"; ["A","C"] → "Days 1 & 3"; ["B","C","D"] → "Days 2–4".
   */
  function dayLabel(letters) {
    const nums = letters.map((l) => SCHEDULE.allDays.indexOf(l) + 1).filter((n) => n > 0).sort((a, b) => a - b);
    if (nums.length === 1) return 'Day ' + nums[0];
    const consecutive = nums.every((n, i) => i === 0 || n === nums[i - 1] + 1);
    return 'Days ' + (consecutive && nums.length > 2 ? nums[0] + '–' + nums[nums.length - 1] : joinList(nums.map(String)));
  }

  /** Parse "2(A-E) 3(B)" → [{ slot: 2, days: [...] }, …] or null. */
  function parseSection(section) {
    const value = String(section || '').trim();
    const entries = [];
    const re = /(\d{1,2})\s*\(([A-Z ,-]+)\)/g;
    let match;
    let consumed = '';
    while ((match = re.exec(value))) {
      entries.push({ slot: Number(match[1]), days: expandDays(match[2]) });
      consumed += match[0];
    }
    if (!entries.length || value.replace(/\s+/g, '') !== consumed.replace(/\s+/g, '')) return null;
    return entries;
  }

  function overrideFor(id) {
    const map = SGYR.state && SGYR.state.settings && SGYR.state.settings.courseOverrides;
    return (id && map && map[id]) || null;
  }

  /**
   * Real schedule label + sort key for a course.
   * "4(A-E)" → "Period 3"; "2(A-E) 3(B)" → "Period 1 · Period 2 on Day 2";
   * "3(A,C)" → "Period 2 · Days 1 & 3"; "1(A-E)" → Lunch & Learn slot.
   */
  function schedule(section, id) {
    const custom = overrideFor(id);
    if (custom && custom.period) {
      const n = /^\d{1,2}$/.test(custom.period) ? Number(custom.period) : null;
      return { label: n ? 'Period ' + n : custom.period, sort: n || (parseFloat(custom.period.replace(/^\D+/, '')) || 50), custom: true };
    }
    const entries = parseSection(section);
    if (!entries) return { label: String(section || '').trim(), sort: 90, custom: false };
    const special = entries.map((e) => SCHEDULE.special[e.slot]).find(Boolean);
    if (special) return { label: special.label, sort: special.sort, custom: false };

    const items = entries.map((e) => ({ period: e.slot + SCHEDULE.codeOffset, days: e.days }));
    if (items.some((i) => i.period < 1 || i.period > SCHEDULE.periods)) {
      return { label: String(section).trim(), sort: 90, custom: false };
    }
    const everyDay = (i) => i.days.join('') === SCHEDULE.allDays;
    const full = [...new Set(items.filter(everyDay).map((i) => i.period))].sort((a, b) => a - b);
    const partial = items.filter((i) => !everyDay(i));
    const parts = [];
    if (full.length) parts.push((full.length === 1 ? 'Period ' : 'Periods ') + joinList(full.map(String)));
    for (const item of partial) {
      const days = dayLabel(item.days);
      parts.push(full.length ? 'Period ' + item.period + ' on ' + days : 'Period ' + item.period + ' · ' + days);
    }
    const sort = Math.min(...items.map((i) => i.period));
    return { label: parts.join(' · '), sort, custom: false };
  }

  /**
   * When a course meets: [{ period: 1–8 | 'LL', days: ['A', …] }] (days are
   * rotation days as letters, A = Day 1). null when unknown (no section
   * code, or a custom period label that isn't a number).
   */
  function meetings(section, id) {
    const custom = overrideFor(id);
    if (custom && custom.period) {
      return /^\d{1,2}$/.test(custom.period) ? [{ period: Number(custom.period), days: SCHEDULE.allDays.split('') }] : null;
    }
    const entries = parseSection(section);
    if (!entries) return null;
    return entries.map((e) => (SCHEDULE.special[e.slot]
      ? { period: 'LL', days: e.days }
      : { period: e.slot + SCHEDULE.codeOffset, days: e.days }))
      .filter((m) => m.period === 'LL' || (m.period >= 1 && m.period <= SCHEDULE.periods));
  }

  /** Backwards-compatible: label only. */
  function period(section, id) {
    return schedule(section, id).label;
  }

  function isHidden(id) {
    const custom = overrideFor(id);
    return !!(custom && custom.hidden);
  }

  /** Display pieces for a course title + Schoology section string. */
  /*
   * Short names for tight spots (the day card, week planner, tab title,
   * top-bar chip): your own from Customize courses, else an automatic one
   * for names longer than SHORT_MAX: drop the part after a colon, then an
   * "& …" tail, then abbreviate common words.
   *   "Organic Chemistry & Forensics" → "Organic Chem"
   *   "US History: 20th Century"      → "US History"
   *   "Computer Science A"            → "Comp Sci A"
   */
  const SHORT_MAX = 16;
  const SHORTEN = [
    [/\bComputer Science\b/g, 'Comp Sci'],
    [/\bChemistry\b/g, 'Chem'],
    [/\bBiology\b/g, 'Bio'],
    [/\bPre-Calculus\b/g, 'Pre-Calc'],
    [/\bCalculus\b/g, 'Calc'],
    [/\bMathematics\b/g, 'Math'],
    [/\bStatistics\b/g, 'Stats'],
    [/\bGovernment\b/g, 'Gov'],
    [/\bPsychology\b/g, 'Psych'],
    [/\bLiterature\b/g, 'Lit'],
    [/\bEnvironmental\b/g, 'Env'],
    [/\bRecreational\b/g, 'Rec'],
    [/\bIntroduction to\b/gi, 'Intro'],
    [/\bAdvanced\b/g, 'Adv'],
    [/\bPhysical Education\b/g, 'Phys Ed'],
    [/\bInternational\b/g, 'Intl'],
    [/\bTechnology\b/g, 'Tech'],
    [/\bEngineering\b/g, 'Eng'],
    [/\bLanguage\b/g, 'Lang'],
    [/\bComposition\b/g, 'Comp'],
    [/\bEconomics\b/g, 'Econ'],
    [/\bAnatomy & Physiology\b/g, 'Anatomy']
  ];
  const shortCache = new Map();

  function autoShort(name) {
    if (shortCache.has(name)) return shortCache.get(name);
    let s = name;
    if (s.length > SHORT_MAX) s = s.replace(/\s*:.*$/, '') || s;
    if (s.length > SHORT_MAX) s = s.replace(/\s+&\s+.*$/, '') || s;
    if (s.length > SHORT_MAX) for (const [re, to] of SHORTEN) s = s.replace(re, to);
    s = s.replace(/\s{2,}/g, ' ').trim() || name;
    shortCache.set(name, s);
    return s;
  }

  /** The short name for a course title (and id, for your own short name). */
  function short(title, id) {
    const custom = overrideFor(id);
    if (custom && custom.short) return custom.short;
    return autoShort(simplify(title).name);
  }

  function display(title, section, id) {
    const s = simplify(title);
    const when = schedule(section, id);
    const meta = [when.label, s.ap ? 'Advanced Placement' : '', s.honors ? 'Honors' : ''].filter(Boolean).join(' · ');
    return { name: s.name, meta, honors: s.honors, ap: s.ap, sort: when.sort, hidden: isHidden(id) };
  }

  /** Sort courses (objects with title, section, id) by real period, then name. */
  function sortCourses(courses) {
    return courses.slice().sort((a, b) => {
      const da = display(a.title, a.section, a.id);
      const db = display(b.title, b.section, b.id);
      return da.sort - db.sort || da.name.localeCompare(db.name);
    });
  }

  /*
   * Subject icons (styles/subject-icons.css, generated by
   * dev/build-subject-icons.py). First match wins; tested against the
   * lower-cased official name.
   */
  const SUBJECTS = [
    ['learn', /lunch\s*(&|and)\s*learn/],
    ['lunch', /\blunch\b/],
    ['library', /librar/],
    ['study', /study hall|homeroom|advisory|\bstudy\b/],
    ['graduation', /class of \d{4}|graduat|senior/],
    ['planning', /post.?secondary|planning|career|college|counsel/],
    ['business', /\bdeca\b|business|marketing|financ|account|econ/],
    ['cyber', /cyber|security/],
    ['computing', /comput|programming|coding|java|python|robot|tech/],
    ['math', /calc|algebra|geometr|math|statistic|trig/],
    ['science', /chem|bio|physic|science|forensic|anatomy|earth|environment|astronom/],
    ['history', /histor|government|civics|social|geograph|psych|socio|world cult/],
    ['language', /spanish|french|german|latin|chinese|mandarin|japanese|italian|\basl\b|language/],
    ['english', /\beng\b|english|literature|writing|reading|journal|composition/],
    ['music', /music|band|choir|chorus|orchestra/],
    ['art', /\bart\b|arts\b|design|photo|ceramic|drawing|painting/],
    ['sports', /sport|fitness|physical ed|\bp\.?e\.?\b|health|athlet|gym/]
  ];

  // Alternate icons per subject, then spare generic icons: used so two
  // different courses never show the same icon.
  const VARIANTS = {
    computing: ['computing', 'computing-2'],
    lunch: ['lunch', 'lunch-2'],
    science: ['science', 'science-2'],
    math: ['math', 'math-2'],
    history: ['history', 'history-2'],
    english: ['english', 'english-2'],
    sports: ['sports', 'sports-2'],
    study: ['study', 'study-2']
  };
  const SPARE = ['course', 'course-2', 'course-3', 'course-4', 'course-5'];

  /** Base subject id for a course or group name (no uniqueness). */
  function subjectOf(title, fallback) {
    const name = String(title || '').toLowerCase();
    for (const [id, re] of SUBJECTS) if (re.test(name)) return id;
    return fallback || 'course';
  }

  /**
   * Unique icon per course: Map(course id → subject icon id). Courses are
   * taken in period order (hidden ones last) so your visible courses get
   * the primary icons. Sections of the same course (same simplified name)
   * share one icon. Deterministic, so the Courses menu and course pages
   * agree. courses: [{ id, title, section }]. Groups pass fallback 'group'.
   */
  function assignSubjects(courses, fallback) {
    const list = sortCourses(courses).sort((a, b) => Number(isHidden(a.id)) - Number(isHidden(b.id)));
    const used = new Set();
    const byName = new Map();
    const result = new Map();
    for (const course of list) {
      const key = simplify(course.title).name.toLowerCase();
      let icon = byName.get(key);
      if (!icon) {
        const base = subjectOf(course.title, fallback);
        const candidates = [...(VARIANTS[base] || [base]), ...(fallback && fallback !== base ? [fallback] : []), ...SPARE];
        icon = candidates.find((c) => !used.has(c)) || base;
        used.add(icon);
        byName.set(key, icon);
      }
      result.set(String(course.id), icon);
    }
    return result;
  }

  /**
   * Show a simpler label on a Schoology element whose own text is
   * "Course Name: Section" (course page titles, breadcrumbs, grade report).
   * Adds data attributes only (restored on teardown); CSS draws the label
   * (styles/base.css, [data-sgyr-label]). Returns a restore function.
   */
  function label(el, fallbackId) {
    if (!el || el.hasAttribute('data-sgyr-label') || !SGYR.dom) return () => {};
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
    if (!own) return () => {};
    const at = own.lastIndexOf(': ');
    let title = at > 0 ? own.slice(0, at) : own;
    let section = at > 0 ? own.slice(at + 2) : '';
    const idMatch = /\/course\/(\d+)/.exec(el.getAttribute('href') || '');
    const id = idMatch ? idMatch[1] : (fallbackId ? String(fallbackId) : '');
    // Schoology cuts long names short ("… Hon: 2(A- ..."): use the full
    // record from the course list instead of the truncated text.
    const truncated = /(\.\.\.|…)\s*$/.test(own);
    const known = id && SGYR.destinations && SGYR.destinations.course ? SGYR.destinations.course(id) : null;
    if (known && (truncated || own === known.title)) {
      title = known.title;
      section = known.section || '';
    } else if (truncated) {
      section = '';
      title = title.replace(/\s*(\.\.\.|…)\s*$/, '');
    }
    const shown = display(title, section, id);
    if (shown.name === own && !shown.meta) return () => {};
    SGYR.dom.patchAttr(el, 'data-sgyr-label', '');
    SGYR.dom.patchAttr(el, 'data-sgyr-name', shown.name);
    if (shown.meta) SGYR.dom.patchAttr(el, 'data-sgyr-meta', shown.meta);
    if (!el.hasAttribute('title')) SGYR.dom.patchAttr(el, 'title', known ? known.title + (known.section ? ': ' + known.section : '') : own);
    return () => ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta', 'title'].forEach((a) => SGYR.dom.restoreAttr(el, a));
  }

  /** Course record from the preloaded course list by its full name ("AP Cybersecurity: 7(A-E)"). */
  // Lookup tables for findCourse, rebuilt only when the course list changes
  // (it runs for every course link on a page).
  let findIndex = { dir: null, count: -1, full: new Map(), title: new Map() };

  function findCourse(fullName) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    if (!dir) return null;
    if (findIndex.dir !== dir || findIndex.count !== dir.courses.length) {
      const full = new Map();
      const title = new Map();
      for (const c of dir.courses) {
        const f = (c.title + (c.section ? ': ' + c.section : '')).toLowerCase();
        if (!full.has(f)) full.set(f, c);
        const t = c.title.toLowerCase();
        if (!title.has(t)) title.set(t, c);
      }
      findIndex = { dir, count: dir.courses.length, full, title };
    }
    const key = String(fullName || '').replace(/\s+/g, ' ').trim().toLowerCase();
    return findIndex.full.get(key) || findIndex.title.get(key) || null;
  }

  let subjectCache = { dir: null, updatedAt: -1, count: -1, overrides: null, map: new Map() };
  /** The course's unique icon id (same everywhere), or its base subject. */
  function subjectForId(id, title) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    if (dir) {
      const overrides = (SGYR.state.settings && SGYR.state.settings.courseOverrides) || null;
      const updatedAt = dir.updatedAt || 0;
      const count = dir.courses.length;
      if (subjectCache.dir !== dir || subjectCache.updatedAt !== updatedAt || subjectCache.count !== count || subjectCache.overrides !== overrides) {
        subjectCache = { dir, updatedAt, count, overrides, map: assignSubjects(dir.courses) };
      }
      const hit = subjectCache.map.get(String(id));
      if (hit) return hit;
    }
    return subjectOf(title || '');
  }

  /** "[AP Cybersecurity: 7(A-E)] Submit Unit 4" → { course: "Cybersecurity", rest: "Submit Unit 4" } */
  function splitCoursePrefix(text) {
    const m = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(String(text || ''));
    if (!m) return null;
    const inner = m[1];
    const at = inner.lastIndexOf(': ');
    const title = at > 0 ? inner.slice(0, at) : inner;
    return { course: simplify(title).name, rest: m[2] };
  }

  SGYR.courseNames = Object.freeze({ SCHEDULE, meetings, simplify, period, schedule, display, isHidden, sortCourses, label, subjectOf, assignSubjects, findCourse, subjectForId, splitCoursePrefix, short, autoShort, SHORT_MAX });
})();
