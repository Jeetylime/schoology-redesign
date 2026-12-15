/*
 * Redesign for Schoology — PowerSchool (ps.wcasd.net) page parsing: the home
 * page's course/term grade table, scores.html and XTE assignment lists,
 * and matching Schoology courses to PowerSchool rows. Pure functions over
 * documents/HTML/JSON — no storage, no network. shared/powerschool.js builds
 * the cache and sync client on top of this.
 */
(() => {
  'use strict';

  const root = globalThis;
  const SGYR = (root.SGYR = root.SGYR || {});
  if (SGYR.psParse) return;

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
    let email = '';
    const mail = cell.querySelector('a[href^="mailto:"]');
    if (mail) {
      teacher = cleanSpace(mail.textContent).replace(/^(Details about|Email)\s+/i, '');
      // Only a plain address: no extra mailto parameters are kept.
      const addr = decodeURIComponent((mail.getAttribute('href') || '').slice(7).split('?')[0]).trim();
      if (/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/i.test(addr)) email = addr;
    } else {
      const m = /Details about\s+([^\n]+)/i.exec(cellText(cell));
      if (m) teacher = cleanSpace(m[1]).replace(/\bRm:.*$/i, '').trim();
    }
    const room = (/\bRm:\s*([A-Za-z0-9-]{1,12})/i.exec(cellText(cell)) || [])[1] || '';
    return { name, teacher, email, room };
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
      const { name, teacher, email, room } = parseCourseCell(cells[courseCol]);
      if (!name || /^attendance\s+totals/i.test(name)) continue;
      // Absences and tardies: the columns headed that way (whole numbers).
      let absences = null;
      let tardies = null;
      for (let i = 0; i < cells.length; i += 1) {
        const head = headers[i] || '';
        const n = /^\s*(\d{1,3})\s*$/.exec(cellText(cells[i]));
        if (!n) continue;
        if (/absen/i.test(head)) absences = Number(n[1]);
        else if (/tard/i.test(head)) tardies = Number(n[1]);
      }

      const terms = {};
      const termOrder = [];
      for (let i = courseCol + 1; i < cells.length; i += 1) {
        const parsed = parseTermCell(cells[i], headers[i] || '', baseUrl);
        if (!parsed) continue;
        terms[parsed.term] = parsed;
        if (!termOrder.includes(parsed.term)) termOrder.push(parsed.term);
        if (!seenTerms.includes(parsed.term)) seenTerms.push(parsed.term);
      }
      courses.push({ exp, name, teacher, email, room, absences, tardies, terms, termOrder, current: null });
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

  /* Assignment scores parsing (scores.html & XTE lookup) ----------------- */

  const FLAG_WORDS = [
    ['missing', /\bmissing\b|ps-missing/i],
    ['late', /\blate\b|ps-late/i],
    ['collected', /\bcollected\b|ps-collected/i],
    ['exempt', /\bexempt\b|ps-exempt/i],
    ['incomplete', /\bincomplete\b|ps-incomplete/i],
    ['absent', /\babsent\b|ps-absent/i]
  ];

  function scoreCacheKey(url) {
    if (!url) return '';
    try {
      const u = new URL(url, HOME_URL);
      const frn = u.searchParams.get('frn');
      const fg = u.searchParams.get('fg');
      if (frn || fg) return (frn || '') + '|' + (fg || '').toUpperCase();
      return u.pathname + u.search;
    } catch (err) {
      return String(url);
    }
  }

  function extractRowFlags(cell, text) {
    const out = [];
    const hay = [text || ''];
    if (cell && cell.querySelectorAll) {
      for (const el of cell.querySelectorAll('span, img, i, div')) {
        if (el.getAttribute) {
          hay.push(el.getAttribute('class') || '');
          hay.push(el.getAttribute('title') || '');
          hay.push(el.getAttribute('alt') || '');
          hay.push(el.getAttribute('aria-label') || '');
        }
      }
    }
    const joined = hay.join(' ');
    for (const [name, re] of FLAG_WORDS) {
      if (re.test(joined)) out.push(name);
    }
    return out;
  }

  function parseScoresDocument(doc) {
    if (!doc || !doc.querySelector) return null;
    if (doc.querySelector('#fieldAccount, input[name="pw"], form#LoginForm')) return null;

    const tables = Array.from(doc.querySelectorAll('table'));
    const table = doc.querySelector('#scoreTable')
      || tables.find((t) => /\bAssignment\b/i.test(t.textContent || '') && /\b(Score|Due Date|%)\b/i.test(t.textContent || ''))
      || doc.querySelector('table.linkDescList.grid');
    if (!table) return null;

    const rawRows = Array.from(table.querySelectorAll('tbody > tr, tr'));
    const isHeaderRow = (tr) => {
      if (tr.querySelector('th') && !tr.querySelector('td')) return true;
      const cls = (tr.getAttribute && tr.getAttribute('class')) || '';
      if (/headerRow|\bth2\b/i.test(cls)) return true;
      const texts = rowCells(tr).map((c) => cellText(c));
      return texts.some((t) => /^due\s*date$/i.test(t)) && texts.some((t) => /^assignment$/i.test(t));
    };
    const dataRows = rawRows.filter((tr) => !isHeaderRow(tr) && rowCells(tr).length >= 2);

    // Reject unrendered Angular templates ("{{assignment.name}}") or empty Angular tables so callers fall back cleanly.
    if (dataRows.some((tr) => /\{\{[^}]+\}\}/.test(tr.textContent || ''))) return null;
    if (dataRows.length === 0) {
      if (table.querySelector('[ng-repeat], [data-ng-repeat]')) return null;
      return /no assignments/i.test(table.textContent || '') ? { syncedAt: Date.now(), assignments: [] } : null;
    }

    const headers = extractHeaders(table, dataRows);
    const col = (re) => headers.findIndex((h) => re.test(h));
    const dateCol = col(/due\s*date|\bdate\b/i);
    const catCol = col(/\bcat/i);
    let titleCol = col(/\bassign/i);
    const flagCol = col(/\bflag|\bcode|\bstatus/i);
    const scoreCol = col(/^score\b|\bpts|\bpoints/i);
    const pctCol = col(/^%|\bpercent/i);
    const gradeCol = col(/\bgrd|\bgrade/i);
    const commentCol = col(/\bcomment/i);

    if (titleCol < 0) titleCol = catCol >= 0 ? catCol + 1 : (dateCol >= 0 ? dateCol + 1 : 0);

    const assignments = [];
    for (const tr of dataRows) {
      const cells = rowCells(tr);
      const titleCell = cells[titleCol];
      if (!titleCell) continue;
      const rawText = cellText(tr);
      if (/^(no assignments|category summary|marking period|total)\b/i.test(cellText(cells[0]))) continue;
      if (/no assignments found/i.test(rawText)) continue;

      const title = cellText(titleCell.querySelector && titleCell.querySelector('a') ? titleCell.querySelector('a') : titleCell);
      if (!title || /^assignment$/i.test(title)) continue;

      const dueDate = dateCol >= 0 && cells[dateCol] ? cellText(cells[dateCol]) : '';
      const category = catCol >= 0 && cells[catCol] ? cellText(cells[catCol]) : '';
      const flagText = flagCol >= 0 && cells[flagCol] ? cellText(cells[flagCol]) : '';
      const flags = extractRowFlags(flagCol >= 0 ? cells[flagCol] : titleCell, flagText);

      let score = scoreCol >= 0 && cells[scoreCol] ? cellText(cells[scoreCol]).replace(/\[\s*i\s*\]/gi, '').trim() : '';
      if (/^(not available|n\/a)$/i.test(score)) score = '';
      let percent = pctCol >= 0 && cells[pctCol] ? cellText(cells[pctCol]).replace(/\[\s*i\s*\]/gi, '').trim() : '';
      if (percent && /^\d+(?:\.\d+)?$/.test(percent)) percent += '%';
      if (/^(--+|not available|n\/a)$/i.test(percent)) percent = '';
      let letter = gradeCol >= 0 && cells[gradeCol] ? cellText(cells[gradeCol]).replace(/\[\s*i\s*\]/gi, '').trim() : '';
      if (/^(--+|not available|n\/a)$/i.test(letter)) letter = '';
      const comment = commentCol >= 0 && cells[commentCol] ? cellText(cells[commentCol]) : '';

      assignments.push({ dueDate, category, title, flags, score, percent, letter, comment });
    }

    return { syncedAt: Date.now(), assignments };
  }

  function parseScoresHtml(html) {
    if (typeof html !== 'string' || !html.trim()) return null;
    if (/id=["']fieldAccount["']|name=["']pw["']|id=["']LoginForm["']|\/public\/home\.html/i.test(html)) {
      return null;
    }
    if (typeof DOMParser === 'undefined') return null;
    const doc = new DOMParser().parseFromString(html, 'text/html');
    return parseScoresDocument(doc);
  }

  function parseXteAssignments(xteData) {
    const list = Array.isArray(xteData)
      ? xteData
      : xteData && Array.isArray(xteData.assignments)
        ? xteData.assignments
        : xteData && Array.isArray(xteData.data)
          ? xteData.data
          : null;
    if (!list) return null;

    const parseDue = (iso) => {
      if (!iso) return null;
      const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(iso).trim());
      if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
      const d = new Date(iso);
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const fmtDate = (iso) => {
      if (!iso) return '';
      const d = parseDue(iso);
      if (!d) return String(iso);
      return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(d);
    };

    const fmtNum = (n) => (typeof n === 'number'
      ? String(Math.round(n * 100) / 100)
      : String(n).replace(/\.0+$/, ''));

    const parsed = list.map((item) => {
      const sec = (Array.isArray(item._assignmentsections) && item._assignmentsections[0]) || item.assignmentsection || item;
      const scores = (Array.isArray(sec._assignmentscores) && sec._assignmentscores) || (Array.isArray(item._assignmentscores) && item._assignmentscores) || [];
      const sc = scores[0] || item.score || {};
      const catList = Array.isArray(sec._assignmentcategoryassociations) ? sec._assignmentcategoryassociations : [];
      const catAssoc = catList.find((c) => c && (c.isprimary || c.isPrimary)) || catList[0];
      const category = (catAssoc && catAssoc._teachercategory && catAssoc._teachercategory.name) || sec.category_name || sec.categoryName || item.category || '';
      const title = cleanSpace(sec.name || sec.title || item.name || item.title || '');
      const dueRaw = sec.duedate || sec.due_date || sec.dueDate || item.duedate || item.due_date || '';
      const dueObj = parseDue(dueRaw);
      const dueMs = dueObj ? dueObj.getTime() : 0;

      const flags = [];
      if (sc.ismissing || sc.is_missing || sc.isMissing) flags.push('missing');
      if (sc.islate || sc.is_late || sc.isLate) flags.push('late');
      if (sc.iscollected || sc.is_collected || sc.isCollected) flags.push('collected');
      if (sc.isexempt || sc.is_exempt || sc.isExempt) flags.push('exempt');
      if (sc.isincomplete || sc.is_incomplete || sc.isIncomplete) flags.push('incomplete');
      if (sc.isabsent || sc.is_absent || sc.isAbsent) flags.push('absent');

      const rawEntered = sc.actualscoreentered !== undefined && sc.actualscoreentered !== null && sc.actualscoreentered !== '' ? sc.actualscoreentered : undefined;
      const pts = sc.scorepoints ?? sc.score_points ?? sc.scorePoints ?? sc.score_entry_points ?? sc.score ?? rawEntered;
      const maxPts = sec.totalpointvalue ?? sec.total_point_value ?? sec.totalPointValue ?? sec.scoreentrypoints ?? sec.score_entrypoints;
      const letter = cleanSpace(sc.scorelettergrade ?? sc.score_letter_grade ?? sc.scoreLetterGrade ?? '');
      let score = '';
      if (pts !== undefined && pts !== null && pts !== '') {
        score = maxPts !== undefined && maxPts !== null && maxPts !== '' ? fmtNum(pts) + '/' + fmtNum(maxPts) : fmtNum(pts);
      } else if (letter) {
        score = letter;
      } else if (maxPts !== undefined && maxPts !== null && maxPts !== '') {
        score = '--/' + fmtNum(maxPts);
      }

      const pct = sc.scorepercent ?? sc.score_percent ?? sc.scorePercent;
      const percent = pct !== undefined && pct !== null && pct !== '' ? Math.round(Number(pct) * 10) / 10 + '%' : '';
      const comment = cleanSpace(
        sc.commentvalue
        || sc.comment_value
        || sc.comment
        || (sc._assignmentscorecomment && (sc._assignmentscorecomment.commentvalue || sc._assignmentscorecomment.comment_value))
        || ''
      );

      return { _ms: Number.isFinite(dueMs) ? dueMs : 0, dueDate: fmtDate(dueRaw), category: cleanSpace(category), title, flags, score, percent, letter, comment };
    }).filter((a) => a.title);

    parsed.sort((a, b) => b._ms - a._ms);
    return {
      syncedAt: Date.now(),
      assignments: parsed.map(({ _ms, ...rest }) => rest)
    };
  }

  SGYR.psParse = Object.freeze({
    HOME_URL,
    ORIGIN,
    SIGNIN_URL,
    matchCourse,
    parseDocument,
    parseHtml,
    parseScoresDocument,
    parseScoresHtml,
    parseXteAssignments,
    safePsUrl,
    scoreCacheKey
  });
})();
