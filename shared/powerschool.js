/*
 * Schoology Redesign — PowerSchool (ps.wcasd.net) parser, course matcher,
 * local cache helpers, and background sync client.
 *
 * Read-only & local-only: grades are read from the student's already-signed-in
 * PowerSchool session (ps.wcasd.net/guardian/home.html) and kept strictly in
 * chrome.storage.local under `sgyrPowerSchool`. No credentials are ever read or stored.
 */
(() => {
  'use strict';

  const root = globalThis;
  const SGYR = (root.SGYR = root.SGYR || {});
  if (SGYR.powerschool) return;

  const STORAGE_KEY = 'sgyrPowerSchool';
  const ORIGIN = 'https://ps.wcasd.net';
  const HOME_URL = ORIGIN + '/guardian/home.html';
  const SIGNIN_URL = ORIGIN + '/public/';

  const TERM_RE = /^(MP\d|Q\d|T\d|S\d|F\d|E\d|Y\d|X\d|SEM\d?|TRM\d?)$/i;
  const MP_RE = /^(MP|Q|T)\d$/i;
  const LETTER_RE = /^(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D-|D|F|P|S|U|NG|I|W)(?=\s|\d|$)/i;
  const PCT_RE = /(\d{1,3}(?:\.\d{1,2})?)\s*%?(?=\s|$)/;

  const ABBREV = [
    [/\bEng\b/gi, 'English'],
    [/\bPre-?Calc\b/gi, 'Pre-Calculus'],
    [/\bCalc\b/gi, 'Calculus'],
    [/\bChem\b/gi, 'Chemistry'],
    [/\bBio\b/gi, 'Biology'],
    [/\bGov\b/gi, 'Government'],
    [/\bLit\b/gi, 'Literature'],
    [/\bAlg\b/gi, 'Algebra'],
    [/\bStats\b/gi, 'Statistics'],
    [/\bComp\s+Sci\b/gi, 'Computer Science'],
    [/\bHist\b/gi, 'History'],
    [/\bPsych\b/gi, 'Psychology'],
    [/\bEcon\b/gi, 'Economics'],
    [/\bEnv\b/gi, 'Environmental'],
    [/\bAdv\b/gi, 'Advanced'],
    [/\bPhys\s*Ed\b/gi, 'Physical Education']
  ];

  const cleanSpace = (s) => String(s || '').replace(/\s+/g, ' ').trim();

  /** Read element text while treating <br> and block elements as spaces. */
  function cellText(el) {
    if (!el) return '';
    const out = [];
    (function walk(node) {
      if (node.nodeType === 3) {
        out.push(node.textContent);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === 'BR' || tag === 'DIV' || tag === 'P' || tag === 'LI') out.push(' ');
        for (const child of node.childNodes || []) walk(child);
      }
    })(el);
    return cleanSpace(out.join(''));
  }

  function rowCells(tr) {
    return Array.from(tr && tr.children ? tr.children : []).filter((el) => el.tagName === 'TD' || el.tagName === 'TH');
  }

  function safePsUrl(href, baseUrl) {
    if (!href) return '';
    try {
      const u = new URL(href, baseUrl || HOME_URL);
      return u.origin === ORIGIN ? u.href : '';
    } catch (err) {
      return '';
    }
  }

  /** Expand multi-row header cells (colspan/rowspan) into leaf column labels. */
  function extractHeaders(table, dataRows) {
    const thead = table.querySelector('thead');
    let headRows = thead ? Array.from(thead.querySelectorAll('tr')) : [];
    if (!headRows.length) {
      const firstData = dataRows[0] || null;
      for (const tr of table.querySelectorAll('tr')) {
        if (tr === firstData || (tr.id && tr.id.startsWith('ccid_'))) break;
        headRows.push(tr);
        if (headRows.length >= 4) break;
      }
    }
    const grid = [];
    let maxCols = 0;
    headRows.forEach((tr, r) => {
      if (!grid[r]) grid[r] = [];
      let c = 0;
      for (const cell of tr.querySelectorAll('th, td')) {
        while (grid[r][c] !== undefined) c += 1;
        const rs = Math.max(1, Number(cell.getAttribute('rowspan')) || 1);
        const cs = Math.max(1, Number(cell.getAttribute('colspan')) || 1);
        const label = cellText(cell);
        for (let rr = 0; rr < rs; rr += 1) {
          if (!grid[r + rr]) grid[r + rr] = [];
          for (let cc = 0; cc < cs; cc += 1) {
            grid[r + rr][c + cc] = label;
          }
        }
        c += cs;
        if (c > maxCols) maxCols = c;
      }
    });
    const labels = [];
    for (let c = 0; c < maxCols; c += 1) {
      let chosen = '';
      for (let r = headRows.length - 1; r >= 0; r -= 1) {
        if (grid[r] && grid[r][c]) { chosen = grid[r][c]; break; }
      }
      labels.push(chosen);
    }
    return labels;
  }

  function findGradesTable(doc) {
    const tables = Array.from(doc.querySelectorAll('table'));
    const withCcid = tables.find((t) => t.querySelector('tr[id^="ccid_"]'));
    if (withCcid) return withCcid;
    const withScores = tables.find((t) => t.querySelector('a[href*="scores.html"]'));
    if (withScores) return withScores;
    const desc = doc.querySelector('#quickLookup table.linkDescList.grid');
    if (desc) return desc;
    const grid = doc.querySelector('#quickLookup table.grid');
    if (grid) return grid;
    return tables.find((t) => /\bExp\b/i.test(t.textContent || '') && /\b(Course|Class)\b/i.test(t.textContent || '')) || null;
  }

  function detectColumns(dataRows, headers) {
    const sample = dataRows.slice(0, 8);
    let maxCols = headers.length;
    for (const tr of sample) {
      const cells = rowCells(tr);
      if (cells.length > maxCols) maxCols = cells.length;
    }

    // 1. Data-driven: column containing teacher link / Details about / Rm: (and no scores.html).
    let courseCol = -1;
    for (let c = 0; c < maxCols; c += 1) {
      let hasTeacher = false;
      let hasScores = false;
      for (const tr of sample) {
        const cell = rowCells(tr)[c];
        if (!cell) continue;
        if (cell.querySelector && cell.querySelector('a[href*="scores.html"]')) hasScores = true;
        const txt = cellText(cell);
        if ((cell.querySelector && cell.querySelector('a[href^="mailto:"], a[href*="teacherinfo"]')) || /\b(Details about|Email|Rm:)\b/i.test(txt)) {
          hasTeacher = true;
        }
      }
      if (hasTeacher && !hasScores) { courseCol = c; break; }
    }

    // 2. Header-driven: "Course" / "Class" header whose data cells contain actual names (> 3 chars).
    if (courseCol < 0) {
      const idx = headers.findIndex((h) => /\b(course|class)\b/i.test(h));
      if (idx >= 0) {
        const avg = sample.reduce((n, tr) => n + cellText(rowCells(tr)[idx]).length, 0) / (sample.length || 1);
        if (avg > 3) courseCol = idx;
      }
    }

    // 3. Fallback: longest non-scores text column (preferring left-aligned and index > 0).
    if (courseCol < 0) {
      let bestCol = -1;
      let bestScore = 0;
      for (let c = 0; c < maxCols; c += 1) {
        let hasScores = false;
        let lenSum = 0;
        let leftish = false;
        for (const tr of sample) {
          const cell = rowCells(tr)[c];
          if (!cell) continue;
          if (cell.querySelector && cell.querySelector('a[href*="scores.html"]')) hasScores = true;
          const align = (cell.getAttribute && cell.getAttribute('align')) || '';
          const cls = (cell.getAttribute && cell.getAttribute('class')) || '';
          if (align === 'left' || /text-align-start|align-left/i.test(cls)) leftish = true;
          const t = cellText(cell);
          if (t && !/^[.\-–—\d\s]+$/.test(t)) lenSum += t.length;
        }
        if (hasScores) continue;
        const avg = lenSum / (sample.length || 1);
        const s = avg + (leftish ? 20 : 0) - (c === 0 ? 15 : 0);
        if (avg > 3 && s > bestScore) { bestScore = s; bestCol = c; }
      }
      courseCol = bestCol >= 0 ? bestCol : 1;
    }

    let expCol = headers.findIndex((h) => /^exp/i.test(h));
    if (expCol < 0 || expCol === courseCol) {
      expCol = -1;
      for (let c = 0; c < courseCol; c += 1) {
        if (sample.some((tr) => /\d+\s*\(/.test(cellText(rowCells(tr)[c])))) {
          expCol = c;
          break;
        }
      }
      if (expCol < 0) expCol = courseCol > 0 ? 0 : -1;
    }

    return { expCol, courseCol };
  }

  function parseCourseCell(cell) {
    if (!cell) return { name: '', teacher: '' };
    const chunks = [];
    for (const node of cell.childNodes || []) {
      if (node.nodeType === 3) {
        chunks.push(node.textContent);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === 'BR') break;
        if (tag === 'A') {
          const href = node.getAttribute('href') || '';
          const txt = cellText(node);
          if (/^(mailto:|javascript:)/i.test(href) || /teacherinfo/i.test(href) || /^(Details about|Email)\b/i.test(txt)) {
            break;
          }
          chunks.push(txt);
          continue;
        }
        chunks.push(cellText(node));
      }
    }
    let name = cleanSpace(chunks.join(' '));
    if (!name) {
      name = cleanSpace(cellText(cell).split(/\b(?:Details about|Email\s+|Rm:\s*)/i)[0]);
    }
    name = name.replace(/\b(Details about|Email|Rm:).*$/i, '').trim();

    let teacher = '';
    const mail = cell.querySelector('a[href^="mailto:"]');
    if (mail) {
      teacher = cleanSpace(mail.textContent).replace(/^(Details about|Email)\s+/i, '');
    } else {
      const m = /Details about\s+([^\n]+)/i.exec(cellText(cell));
      if (m) teacher = cleanSpace(m[1]).replace(/\bRm:.*$/i, '').trim();
    }
    return { name, teacher };
  }

  function parseTermCell(cell, headerLabel, baseUrl) {
    if (!cell) return null;
    const link = cell.querySelector('a[href*="scores.html"]');
    let term = '';
    let url = '';
    if (link) {
      url = safePsUrl(link.getAttribute('href'), baseUrl);
      if (url) {
        try { term = (new URL(url).searchParams.get('fg') || '').toUpperCase(); } catch (err) { /* ignore */ }
      }
    }
    if (!term && headerLabel && TERM_RE.test(headerLabel.trim())) {
      term = headerLabel.trim().toUpperCase();
    }
    if (!term) return null;

    let raw = cellText(link || cell);
    raw = raw.replace(/\[\s*i\s*\]/gi, '').trim();
    if (!raw || /^(--+|n\/a|not available)$/i.test(raw)) return null;

    let letter = '';
    const lm = LETTER_RE.exec(raw);
    if (lm) {
      letter = lm[1].toUpperCase();
      raw = raw.slice(lm[0].length).trim();
    }
    let percent = null;
    let pctText = '';
    const pm = PCT_RE.exec(raw);
    if (pm) {
      const n = Number(pm[1]);
      if (Number.isFinite(n) && n >= 0 && n <= 200) {
        percent = n;
        pctText = pm[1] + '%';
      }
    }
    if (!letter && percent === null) return null;

    const display = letter && pctText ? letter + ' · ' + pctText : pctText || letter;
    return { term, letter, percent, display, url };
  }

  function parseDocument(doc, baseUrl) {
    if (!doc || !doc.querySelector) return null;
    if (doc.querySelector('#fieldAccount, input[name="pw"], form#LoginForm')) return null;

    const table = findGradesTable(doc);
    if (!table) return null;

    const ccidRows = Array.from(table.querySelectorAll('tr[id^="ccid_"]'));
    const dataRows = ccidRows.length
      ? ccidRows
      : Array.from(table.querySelectorAll('tbody > tr, tr')).filter((tr) => {
          if (tr.querySelector('th') && !tr.querySelector('td')) return false;
          if (/attendance\s+totals/i.test(tr.textContent || '')) return false;
          const cells = rowCells(tr);
          return cells.length >= 3 && (tr.querySelector('a[href*="scores.html"], a[href^="mailto:"]') || cells.some((c) => /\d+\s*\(/.test(cellText(c))));
        });

    if (!dataRows.length) return null;

    const headers = extractHeaders(table, dataRows);
    const { expCol, courseCol } = detectColumns(dataRows, headers);

    const courses = [];
    const seenTerms = [];

    for (const tr of dataRows) {
      const cells = rowCells(tr);
      if (cells.length <= courseCol) continue;

      const exp = expCol >= 0 && cells[expCol] ? cellText(cells[expCol]) : '';
      const { name, teacher } = parseCourseCell(cells[courseCol]);
      if (!name || /^attendance\s+totals/i.test(name)) continue;

      const terms = {};
      const termOrder = [];
      for (let i = courseCol + 1; i < cells.length; i += 1) {
        const parsed = parseTermCell(cells[i], headers[i] || '', baseUrl);
        if (!parsed) continue;
        terms[parsed.term] = parsed;
        if (!termOrder.includes(parsed.term)) termOrder.push(parsed.term);
        if (!seenTerms.includes(parsed.term)) seenTerms.push(parsed.term);
      }
      courses.push({ exp, name, teacher, terms, termOrder, current: null });
    }

    if (!courses.length) return null;

    const mpTerms = seenTerms.filter((t) => MP_RE.test(t));
    const activeTerm = mpTerms.length ? mpTerms[mpTerms.length - 1] : (seenTerms.length ? seenTerms[seenTerms.length - 1] : '');

    for (const c of courses) {
      if (activeTerm && c.terms[activeTerm]) {
        c.current = c.terms[activeTerm];
      } else if (c.termOrder.length) {
        c.current = c.terms[c.termOrder[c.termOrder.length - 1]];
      }
    }

    return {
      version: 1,
      syncedAt: Date.now(),
      origin: ORIGIN,
      activeTerm,
      terms: seenTerms,
      courses
    };
  }

  function parseHtml(html, baseUrl) {
    if (typeof html !== 'string' || !html.trim()) return null;
    if (/id=["']fieldAccount["']|name=["']pw["']|id=["']LoginForm["']|\/public\/home\.html/i.test(html)) {
      return null;
    }
    if (typeof DOMParser === 'undefined') return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return parseDocument(doc, baseUrl);
  }

  /* Matching Schoology courses to PowerSchool rows ------------------------- */

  function expandExpDays(spec) {
    const letters = [];
    for (const part of String(spec).toUpperCase().split(',')) {
      const range = /^\s*([A-Z])\s*-\s*([A-Z])\s*$/.exec(part);
      if (range) {
        for (let c = range[1].charCodeAt(0); c <= range[2].charCodeAt(0); c += 1) letters.push(String.fromCharCode(c));
      } else {
        for (const ch of part.replace(/[^A-Z]/g, '')) letters.push(ch);
      }
    }
    return [...new Set(letters)].sort().join('');
  }

  function normExp(exp) {
    const s = String(exp || '').toUpperCase().trim();
    const parts = [];
    const re = /0*(\d{1,2})\s*\(([^)]+)\)/g;
    let m;
    while ((m = re.exec(s))) {
      parts.push(m[1] + '(' + expandExpDays(m[2]) + ')');
    }
    return parts.length ? parts.sort().join('') : s.replace(/\s+/g, '');
  }

  function expSlots(exp) {
    const out = new Set();
    const re = /0*(\d{1,2})\s*\(/g;
    let m;
    while ((m = re.exec(String(exp || '')))) out.add(m[1]);
    return out;
  }

  function normTitle(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/\s*:\s*0*\d{1,2}\s*\([^)]*\).*$/, '');
    s = s.replace(/^[A-Z]{2,5}\s+-\s+/i, '');
    s = s.replace(/\(\s*(?:H|Hon|Honors|AP|CP|Acad)\s*\)/gi, ' ');
    s = s.replace(/\b(?:AP|Adv|Hon|Honors|Honours)\b\.?/gi, ' ');
    s = s.replace(/\bH\b\.?\s*$/i, '');
    for (const [re, full] of ABBREV) s = s.replace(re, full);
    s = s.replace(/&/g, ' ').replace(/\band\b/gi, ' ');
    return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function tokens(norm) {
    return new Set(norm.split(/\s+/).filter((w) => w.length >= 2 || /^\d+$/.test(w)));
  }

  /** Match a Schoology course ({ id, title, section }) to a PowerSchool row. */
  function matchCourse(sgyCourse, psData) {
    if (!sgyCourse || !psData || !Array.isArray(psData.courses) || !psData.courses.length) return null;
    const rawTitle = String(sgyCourse.title || '').trim();
    let rawSection = String(sgyCourse.section || '').trim();
    if (!rawSection) {
      const m = /\s*:\s*(0*\d{1,2}\s*\([^)]+\).*)$/.exec(rawTitle);
      if (m) rawSection = m[1];
    }
    const targetExp = normExp(rawSection);
    const targetSlots = expSlots(rawSection);
    const targetTitle = normTitle(rawTitle);
    const targetTokens = tokens(targetTitle);

    let best = null;
    let bestScore = 0;

    for (const ps of psData.courses) {
      let score = 0;
      const psExp = normExp(ps.exp);
      if (targetExp && psExp) {
        if (targetExp === psExp) score += 100;
        else {
          const psSlots = expSlots(ps.exp);
          for (const slot of targetSlots) {
            if (psSlots.has(slot)) { score += 40; break; }
          }
        }
      }

      const psTitle = normTitle(ps.name);
      if (targetTitle && psTitle) {
        if (targetTitle === psTitle) score += 90;
        else if (targetTitle.length >= 4 && psTitle.length >= 4 && (targetTitle.includes(psTitle) || psTitle.includes(targetTitle))) {
          score += 55;
        } else if (targetTokens.size && psTitle) {
          const psTokens = tokens(psTitle);
          let hit = 0;
          for (const t of targetTokens) if (psTokens.has(t)) hit += 1;
          if (hit > 0) {
            const union = new Set([...targetTokens, ...psTokens]).size;
            const jaccard = union ? hit / union : 0;
            const minCov = hit / Math.min(targetTokens.size, psTokens.size);
            score += Math.round(jaccard * 65 + minCov * 25);
          }
        }
      }

      // Break ties in favor of rows that currently hold a score (e.g. S1 vs S2).
      if (score > 0 && ps.current) score += 5;

      if (score > bestScore) {
        bestScore = score;
        best = ps;
      }
    }

    return bestScore >= 55 ? best : null;
  }

  /* Storage & sync helpers ------------------------------------------------ */

  function enabled() {
    const s = SGYR.state && SGYR.state.settings;
    return !s || s.powerschoolSync !== false;
  }

  async function load() {
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      const v = await SGYR.settingsStore.kv.get(STORAGE_KEY, null).catch(() => null);
      return v && Array.isArray(v.courses) ? v : null;
    }
    try {
      const res = await root.chrome.storage.local.get(STORAGE_KEY);
      const v = res && res[STORAGE_KEY];
      return v && Array.isArray(v.courses) ? v : null;
    } catch (err) {
      return null;
    }
  }

  async function save(data) {
    if (!data || !Array.isArray(data.courses)) return;
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      await SGYR.settingsStore.kv.set(STORAGE_KEY, data);
      return;
    }
    try {
      await root.chrome.storage.local.set({ [STORAGE_KEY]: data });
    } catch (err) { /* context gone */ }
  }

  async function clear() {
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      await SGYR.settingsStore.kv.set(STORAGE_KEY, null);
      return;
    }
    try {
      await root.chrome.storage.local.remove(STORAGE_KEY);
    } catch (err) { /* context gone */ }
  }

  async function requestSync() {
    if (!root.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      return { ok: false, reason: 'unavailable' };
    }
    try {
      const res = await chrome.runtime.sendMessage({ type: 'sgyr:ps-fetch' });
      if (!res || !res.ok || !res.html) {
        return { ok: false, reason: (res && res.reason) || 'error' };
      }
      const parsed = parseHtml(res.html, res.url || HOME_URL);
      if (!parsed) return { ok: false, reason: 'signed-out' };
      await save(parsed);
      return { ok: true, data: parsed };
    } catch (err) {
      return { ok: false, reason: 'error' };
    }
  }

  function summaryTitle(psCourse) {
    if (!psCourse) return '';
    const terms = (psCourse.termOrder || []).map((t) => {
      const entry = psCourse.terms[t];
      return entry ? t + ': ' + entry.display : '';
    }).filter(Boolean);
    return ['PowerSchool', psCourse.name, ...terms].filter(Boolean).join(' · ');
  }

  function ageText(ts) {
    if (!ts || !Number.isFinite(ts)) return '';
    const mins = Math.max(0, Math.floor((Date.now() - ts) / 60000));
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + 'm ago';
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return hrs + 'h ago';
    return Math.floor(hrs / 24) + 'd ago';
  }

  function onChange(fn) {
    if (typeof fn !== 'function' || !root.chrome || !chrome.storage || !chrome.storage.onChanged) return () => {};
    const listener = (changes, areaName) => {
      if (areaName !== 'local' || !changes[STORAGE_KEY]) return;
      const next = changes[STORAGE_KEY].newValue;
      fn(next && Array.isArray(next.courses) ? next : null);
    };
    try { chrome.storage.onChanged.addListener(listener); } catch (err) { return () => {}; }
    return () => {
      try { chrome.storage.onChanged.removeListener(listener); } catch (err) { /* gone */ }
    };
  }

  SGYR.powerschool = Object.freeze({
    STORAGE_KEY,
    ORIGIN,
    HOME_URL,
    SIGNIN_URL,
    parseDocument,
    parseHtml,
    matchCourse,
    enabled,
    load,
    save,
    clear,
    requestSync,
    summaryTitle,
    ageText,
    onChange
  });
})();
