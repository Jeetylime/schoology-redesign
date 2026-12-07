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
  const LETTER_RE = /^(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D-|D|F|P|S|U|NG|I|W)(?=\s|$)/i;
  const PCT_RE = /(\d{1,3}(?:\.\d{1,2})?)\s*%?(?=\s|$)/;

  const ABBREV = [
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

  const cleanSpace = (s) => String(s || '').replace(/\s+/g, ' ').trim();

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
  function extractHeaders(table) {
    const thead = table.querySelector('thead');
    const headRows = thead
      ? Array.from(thead.querySelectorAll('tr'))
      : Array.from(table.querySelectorAll('tr')).filter((tr) => tr.querySelector('th') && !tr.id.startsWith('ccid_')).slice(0, 3);
    const grid = [];
    let maxCols = 0;
    headRows.forEach((tr, r) => {
      if (!grid[r]) grid[r] = [];
      let c = 0;
      for (const cell of tr.querySelectorAll('th, td')) {
        while (grid[r][c] !== undefined) c += 1;
        const rs = Math.max(1, Number(cell.getAttribute('rowspan')) || 1);
        const cs = Math.max(1, Number(cell.getAttribute('colspan')) || 1);
        const label = cleanSpace(cell.textContent);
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
    const direct = doc.querySelector('#quickLookup table.linkDescList.grid, #quickLookup table.grid, #quickLookup table');
    if (direct) return direct;
    for (const table of doc.querySelectorAll('table')) {
      const txt = table.textContent || '';
      if (/\bExp\b/i.test(txt) && /\bCourse\b/i.test(txt)) return table;
    }
    return null;
  }

  function parseCourseCell(cell) {
    if (!cell) return { name: '', teacher: '' };
    const chunks = [];
    for (const node of cell.childNodes) {
      if (node.nodeType === 3) {
        chunks.push(node.textContent);
      } else if (node.nodeType === 1) {
        const tag = node.tagName;
        if (tag === 'BR' || tag === 'A') break;
        chunks.push(node.textContent);
      }
    }
    let name = cleanSpace(chunks.join(' '));
    if (!name) {
      const firstLine = (cell.textContent || '').split(/\r?\n/).map(cleanSpace).find(Boolean) || '';
      name = firstLine;
    }
    name = name.replace(/\bDetails about.*$/i, '').replace(/\bRm:.*$/i, '').trim();

    let teacher = '';
    const mail = cell.querySelector('a[href^="mailto:"]');
    if (mail) {
      teacher = cleanSpace(mail.textContent).replace(/^(Details about|Email)\s+/i, '');
    } else {
      const m = /Details about\s+([^\n]+)/i.exec(cell.textContent || '');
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

    let raw = cleanSpace((link ? link.textContent : cell.textContent) || '');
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

    const headers = extractHeaders(table);
    let expCol = headers.findIndex((h) => /^exp$/i.test(h));
    if (expCol < 0) expCol = 0;
    let courseCol = headers.findIndex((h) => /^course/i.test(h));
    if (courseCol < 0) courseCol = expCol + 1;

    const rows = Array.from(table.querySelectorAll('tr[id^="ccid_"]'));
    const dataRows = rows.length
      ? rows
      : Array.from(table.querySelectorAll('tbody > tr, tr')).filter((tr) => {
          if (tr.querySelector('th') && !tr.querySelector('td')) return false;
          if (/attendance\s+totals/i.test(tr.textContent || '')) return false;
          return tr.querySelectorAll('td').length >= Math.max(courseCol + 2, 3);
        });

    const courses = [];
    const seenTerms = [];

    for (const tr of dataRows) {
      const cells = Array.from(tr.children).filter((el) => el.tagName === 'TD' || el.tagName === 'TH');
      if (cells.length <= courseCol) continue;

      const exp = cleanSpace(cells[expCol] ? cells[expCol].textContent : '');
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

  function normExp(exp) {
    return String(exp || '').toUpperCase().replace(/\s+/g, '');
  }

  function expSlots(exp) {
    const out = new Set();
    const re = /(\d{1,2})\s*\(/g;
    let m;
    while ((m = re.exec(String(exp || '')))) out.add(m[1]);
    return out;
  }

  function normTitle(raw) {
    let s = String(raw || '').trim();
    s = s.replace(/\s*:\s*\d+\s*\(.*$/, '');
    s = s.replace(/^[A-Z]{2,5}\s+-\s+/, '');
    s = s.replace(/^\s*AP\b\.?\s+/i, '');
    s = s.replace(/\s*\b(Hon|Honors|Honours|H)\b\.?\s*$/i, '');
    for (const [re, full] of ABBREV) s = s.replace(re, full);
    s = s.replace(/\s+and\s+/g, ' ');
    return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }

  function tokens(norm) {
    return new Set(norm.split(/\s+/).filter((w) => w.length >= 2 || /^\d+$/.test(w)));
  }

  /** Match a Schoology course ({ id, title, section }) to a PowerSchool row. */
  function matchCourse(sgyCourse, psData) {
    if (!sgyCourse || !psData || !Array.isArray(psData.courses) || !psData.courses.length) return null;
    let rawTitle = String(sgyCourse.title || '').trim();
    let rawSection = String(sgyCourse.section || '').trim();
    if (!rawSection) {
      const m = /\s*:\s*(\d+\s*\([^)]+\).*)$/.exec(rawTitle);
      if (m) rawSection = m[1];
    }
    const targetExp = normExp(rawSection);
    const targetSlots = expSlots(rawSection);
    const targetTitle = normTitle(rawTitle);
    const targetTokens = tokens(targetTitle);

    let best = null;
    let bestScore = 0;
    let tie = false;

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
        if (targetTitle === psTitle) score += 80;
        else if (targetTitle.length >= 4 && psTitle.length >= 4 && (targetTitle.includes(psTitle) || psTitle.includes(targetTitle))) {
          score += 45;
        } else if (targetTokens.size && psTitle) {
          const psTokens = tokens(psTitle);
          let hit = 0;
          for (const t of targetTokens) if (psTokens.has(t)) hit += 1;
          if (hit > 0) {
            const union = new Set([...targetTokens, ...psTokens]).size;
            const jaccard = union ? hit / union : 0;
            const minCov = hit / Math.min(targetTokens.size, psTokens.size);
            score += Math.round(jaccard * 60 + minCov * 20);
          }
        }
      }

      if (score > bestScore) {
        bestScore = score;
        best = ps;
        tie = false;
      } else if (score > 0 && score === bestScore) {
        tie = true;
      }
    }

    return bestScore >= 60 && !tie ? best : null;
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
