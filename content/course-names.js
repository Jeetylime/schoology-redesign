/*
 * Schoology Redesign — simpler course names for display.
 *
 * Schoology names courses like "Eng 11 Hon", "Pre-Calc Hon",
 * "RHS - Post Secondary Planning" and sections like "2(A-E) 3(B)". For
 * display only (links, aria-labels and Schoology's own data are unchanged):
 *   name     "Eng 11 Hon"            -> "English 11"   (+ honors flag)
 *            "RHS - Post Secondary…" -> "Post Secondary Planning"
 *            "US History-20th…"      -> "US History: 20th Century"
 *   section  "4(A-E)"                -> "Period 4"
 *            "2(A-E) 3(B)"           -> "Periods 2 & 3"
 *            "Class of 2028"         -> unchanged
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

  /** @returns {{ name: string, honors: boolean }} */
  function simplify(raw) {
    const input = String(raw || '').trim();
    if (cache.has(input)) return cache.get(input);
    let name = input;
    // "Course: 4(A-E)" / "Course : 9(A-E) School" → course part only.
    name = name.replace(/\s*:\s*\d+\s*\(.*$/, '');
    // School prefixes such as "RHS - ".
    name = name.replace(/^[A-Z]{2,5}\s+-\s+/, '');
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
    const result = { name, honors };
    cache.set(input, result);
    return result;
  }

  /** "4(A-E)" → "Period 4"; "2(A-E) 3(B)" → "Periods 2 & 3"; else unchanged. */
  function period(section) {
    const value = String(section || '').trim();
    const numbers = [];
    const re = /(\d{1,2})\s*\(([A-Z, -]+)\)/g;
    let match;
    let consumed = '';
    while ((match = re.exec(value))) {
      if (!numbers.includes(match[1])) numbers.push(match[1]);
      consumed += match[0];
    }
    if (!numbers.length || value.replace(/\s+/g, '').length !== consumed.replace(/\s+/g, '').length) return value;
    if (numbers.length === 1) return 'Period ' + numbers[0];
    return 'Periods ' + numbers.slice(0, -1).join(', ') + ' & ' + numbers[numbers.length - 1];
  }

  /** Display pieces for a course title + Schoology section string. */
  function display(title, section) {
    const s = simplify(title);
    const meta = [period(section), s.honors ? 'Honors' : ''].filter(Boolean).join(' · ');
    return { name: s.name, meta, honors: s.honors };
  }

  /**
   * Show a simpler label on a Schoology element whose own text is
   * "Course Name: Section" (course page titles, breadcrumbs, grade report).
   * Adds data attributes only (restored on teardown); CSS draws the label
   * (styles/base.css, [data-sgyr-label]). Returns a restore function.
   */
  function label(el) {
    if (!el || el.hasAttribute('data-sgyr-label') || !SGYR.dom) return () => {};
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
    if (!own) return () => {};
    const at = own.lastIndexOf(': ');
    const title = at > 0 ? own.slice(0, at) : own;
    const section = at > 0 ? own.slice(at + 2) : '';
    const shown = display(title, section);
    if (shown.name === own && !shown.meta) return () => {};
    SGYR.dom.patchAttr(el, 'data-sgyr-label', '');
    SGYR.dom.patchAttr(el, 'data-sgyr-name', shown.name);
    if (shown.meta) SGYR.dom.patchAttr(el, 'data-sgyr-meta', shown.meta);
    if (!el.hasAttribute('title')) SGYR.dom.patchAttr(el, 'title', own);
    return () => ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta', 'title'].forEach((a) => SGYR.dom.restoreAttr(el, a));
  }

  SGYR.courseNames = Object.freeze({ simplify, period, display, label });
})();
