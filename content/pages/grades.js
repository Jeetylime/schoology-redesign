/*
 * Redesign for Schoology — grades (/grades/grades and /course/:id/student_grades).
 *
 * When PowerSchool (ps.wcasd.net) sync is enabled and available, PowerSchool's
 * official term grades and full assignment lists are the primary view.
 * Schoology's unofficial gradebook stays tucked behind an explicit
 * "Show Schoology gradebook (unofficial)" toggle per course. When PowerSchool
 * isn't synced or synced off, Schoology's gradebook works normally.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;
  const { percentToGpa } = SGYR.gradeMath;
  const { buildAssignmentsPanel } = SGYR.gradeAssignments;

  const UI_KEY = 'sgyrUi';
  const stops = [];
  const reportStops = [];
  const labelStops = [];
  const patched = new Set();
  const filteredEls = new Set();
  let reportEntries = [];
  let courseNodes = [];
  let isReport = false;
  let psData = null;
  let selectedTerm = '';
  let psUnsub = null;
  let refreshToolbar = null;
  let summaryEl = null;                 // the summary card (report page)
  const missingBy = new Map();          // course key → missing assignments
  let applyCurrentFilter = null;

  function setExpanded(el, value) {
    patchAttr(el, 'aria-expanded', value ? 'true' : 'false');
    patched.add(el);
  }

  function labelCourse(courseEl) {
    const link = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > div > a[role="button"]');
    if (link) labelStops.push(SGYR.courseNames.label(link));
  }

  function cleanGradeText(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    return /^course grade:?$/i.test(t) ? '' : t;
  }

  function activeTermFor() {
    if (!psData) return '';
    if (selectedTerm && psData.terms && psData.terms.includes(selectedTerm)) return selectedTerm;
    return psData.activeTerm || '';
  }

  function termEntry(match, termOverride) {
    if (!match) return null;
    const t = termOverride || activeTermFor();
    return (t && match.terms && match.terms[t]) || match.current || null;
  }

  SGYR.gradeAssignments.configure({
    activeTermFor,
    termEntry,
    onFilter: () => { if (applyCurrentFilter) applyCurrentFilter(); }
  });

  function setFiltered(el, hide) {
    if (hide) {
      patchAttr(el, 'data-sgyr-filtered', 'true');
      filteredEls.add(el);
    } else {
      restoreAttr(el, 'data-sgyr-filtered');
      filteredEls.delete(el);
    }
  }

  function decorateReportCourse(courseEl) {
    const item = courseEl.closest('li.s-grades-course-item');
    const link = courseEl.querySelector(':scope > div > a[role="button"]');
    if (!item || !link) return;
    const full = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const course = SGYR.courseNames.findCourse(full);
    const at = full.lastIndexOf(': ');
    const looksLikeSection = at > 0 && /(\d+\s*\(|period|sec|day|sem|q\d|mp\d)/i.test(full.slice(at + 2));
    const title = course ? course.title : (looksLikeSection ? full.slice(0, at) : full);
    const section = course ? course.section : (looksLikeSection ? full.slice(at + 2) : '');
    const id = course ? String(course.id) : '';
    const shown = SGYR.courseNames.display(title, section, id);
    item.style.setProperty('order', String(Math.round(shown.sort * 10)));
    if (shown.hidden) patchAttr(item, 'data-sgyr-hidden', '');
    patchAttr(link, 'data-sgyr-subject', SGYR.courseNames.subjectForId(id, title));
    // Course grade on the collapsed row (Schoology's fallback text).
    const gradeCell = courseEl.querySelector('tr.course-row td.grade-column');
    const grade = cleanGradeText(gradeCell ? gradeCell.textContent : '');
    if (grade && SGYR.island) SGYR.island.gradeSeen(id || title, SGYR.courseNames.simplify(title).name, grade);
    if (grade && !link.querySelector('.sgyr-grade-pill')) {
      link.append(owned(h('span', { class: 'sgyr-grade-pill' }, h('span', { class: 'sgyr-visually-hidden' }, 'Schoology grade: '), grade)));
    }

    // Toggle PowerSchool assignments panel on header click when matched.
    link.addEventListener('click', (event) => {
      if (!courseEl.hasAttribute('data-sgyr-ps-course')) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const open = courseEl.classList.toggle('is-ps-open');
      setExpanded(link, open);
      const panel = courseEl.querySelector(':scope > .sgyr-ps-assignments');
      if (panel) {
        panel.hidden = !open;
        if (open && panel._loadPs && !panel.dataset.loaded) {
          panel.dataset.loaded = '1';
          panel._loadPs();
        }
      }
    }, { capture: true, signal: SGYR.session.signal });

    // Pointing at a course starts its PowerSchool assignments loading (into
    // the still-hidden panel), so the click opens a finished list.
    const preload = () => {
      if (!courseEl.hasAttribute('data-sgyr-ps-course')) return;
      const panel = courseEl.querySelector(':scope > .sgyr-ps-assignments');
      if (panel && panel._loadPs && !panel.dataset.loaded) {
        panel.dataset.loaded = '1';
        panel._loadPs();
      }
    };
    // A short dwell, so sweeping the pointer down the list doesn't read every course.
    let dwell = 0;
    link.addEventListener('pointerenter', () => { clearTimeout(dwell); dwell = setTimeout(preload, 120); }, { signal: SGYR.session.signal });
    link.addEventListener('pointerleave', () => clearTimeout(dwell), { signal: SGYR.session.signal });
    link.addEventListener('focus', preload, { signal: SGYR.session.signal });
    reportStops.push(() => clearTimeout(dwell));

    reportEntries.push({ courseEl, link, id, title, section, grade });
    reportStops.push(() => {
      item.style.removeProperty('order');
      if (item.getAttribute('style') === '') item.removeAttribute('style');
      restoreAttr(item, 'data-sgyr-hidden');
      restoreAttr(link, 'data-sgyr-subject');
      restoreAttr(link, 'data-sgyr-has-ps');
      restoreAttr(courseEl, 'data-sgyr-ps-course');
    });
  }

  function clearPowerSchoolNodes() {
    SGYR.appearance.setFlag('ps-primary', null);
    for (const el of document.querySelectorAll('.sgyr-ps-head-pill, .sgyr-ps-head-miss, .sgyr-ps-card, .sgyr-ps-assignments, .sgyr-ps-compare, .sgyr-gatt, .sgyr-gnew-dot, .sgyr-ggoal')) el.remove();
    for (const entry of reportEntries) {
      restoreAttr(entry.link, 'data-sgyr-has-ps');
      restoreAttr(entry.courseEl, 'data-sgyr-ps-course');
      entry.courseEl.classList.remove('is-ps-open', 'is-sgy-shown');
    }
    for (const c of courseNodes) {
      restoreAttr(c, 'data-sgyr-ps-course');
      c.classList.remove('is-ps-open', 'is-sgy-shown');
    }
  }

  function setHeadMissing(link, assignments) {
    if (!link || !link.isConnected) return;
    const count = Array.isArray(assignments)
      ? assignments.filter((a) => a.flags && a.flags.includes('missing')).length
      : 0;
    missingBy.set(link, count);
    refreshSummary();
    const old = link.querySelector('.sgyr-ps-head-miss');
    if (!count) {
      if (old) old.remove();
      return;
    }
    const label = count + ' missing';
    if (old) {
      old.textContent = label;
      return;
    }
    const pill = link.querySelector('.sgyr-ps-head-pill');
    const badge = owned(h('span', { class: 'sgyr-ps-head-miss' }, label));
    if (pill) pill.before(badge);
    else link.append(badge);
  }

  /* Grade bands, trends and the summary card ------------------------------- */

  function bandOf(pct) {
    return pct >= 90 ? 'a' : pct >= 80 ? 'b' : pct >= 70 ? 'c' : 'd';
  }

  /** The term before the one shown (Q2 → Q1), if the course has a grade in it. */
  function previousTerm(match, term) {
    const terms = (psData && psData.terms) || [];
    const at = terms.indexOf(term);
    const before = at > 0 ? terms[at - 1] : '';
    const entry = before && match && match.terms ? match.terms[before] : null;
    return entry && Number.isFinite(entry.percent) ? Object.assign({ term: before }, entry) : null;
  }

  function trendOf(cur, prev) {
    if (!cur || !prev || !Number.isFinite(cur.percent) || !Number.isFinite(prev.percent)) return null;
    const diff = Math.round((cur.percent - prev.percent) * 10) / 10;
    if (Math.abs(diff) < 1) return null;
    return { dir: diff > 0 ? 'up' : 'down', diff, text: Math.abs(diff) + '%' };
  }

  /** Average, GPA, missing work, biggest change and sync time, on one card. */
  function refreshSummary() {
    if (!summaryEl) return;
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length) { summaryEl.hidden = true; return; }
    const term = activeTermFor();
    const rows = psData.courses.map((c) => ({ c, cur: termEntry(c, term), prev: previousTerm(c, term) }))
      .filter((r) => r.cur && Number.isFinite(r.cur.percent));
    if (!rows.length) { summaryEl.hidden = true; return; }
    const avg = Math.round((rows.reduce((a, r) => a + r.cur.percent, 0) / rows.length) * 10) / 10;
    const gpas = rows.map((r) => percentToGpa(r.cur.percent)).filter((g) => g !== null);
    const gpa = gpas.length ? (gpas.reduce((a, b) => a + b, 0) / gpas.length).toFixed(2) : '—';
    let missing = 0;
    for (const n of missingBy.values()) missing += n;
    let biggest = null;
    for (const r of rows) {
      const t = trendOf(r.cur, r.prev);
      if (t && (!biggest || Math.abs(t.diff) > Math.abs(biggest.t.diff))) biggest = { t, name: SGYR.courseNames.simplify(r.c.name || '').name || r.c.name };
    }
    const F = SGYR.features;
    const withGoal = F ? rows.filter((r) => F.goalFor(r.c.name)) : [];
    const onGoal = withGoal.filter((r) => r.cur.percent >= F.goalFor(r.c.name)).length;
    const absences = psData.courses.reduce((n, c) => n + (c.absences || 0), 0);
    const tardies = psData.courses.reduce((n, c) => n + (c.tardies || 0), 0);
    const tile = (label, value, sub, mod) => h('div', { class: 'sgyr-gsum__tile' + (mod ? ' is-' + mod : '') },
      h('span', { class: 'sgyr-gsum__label' }, label),
      h('span', { class: 'sgyr-gsum__value' }, value),
      sub ? h('span', { class: 'sgyr-gsum__sub' }, sub) : null);
    summaryEl.hidden = false;
    summaryEl.replaceChildren(
      tile('Average', avg + '%', withGoal.length ? onGoal + ' of ' + withGoal.length + ' on goal' : term ? term + ' · ' + rows.length + ' courses' : rows.length + ' courses', 'band-' + bandOf(avg)),
      tile('GPA', gpa, 'Unweighted 4.0 estimate'),
      tile('Missing', String(missing), missing ? 'Open a course to see them' : 'Nothing missing', missing ? 'alert' : 'ok'),
      biggest
        ? tile('Biggest change', (biggest.t.dir === 'up' ? '↑ ' : '↓ ') + biggest.t.text, biggest.name + ' since ' + (rows.find((r) => r.prev) || {}).prev.term, biggest.t.dir)
        : tile('Biggest change', '—', 'Steady since last term'),
      tile('Synced', PS.ageText(psData.syncedAt), absences || tardies ? [absences ? absences + (absences === 1 ? ' absence' : ' absences') : '', tardies ? tardies + (tardies === 1 ? ' tardy' : ' tardies') : ''].filter(Boolean).join(' · ') : 'From PowerSchool'));
  }

  /** A 56×16 line of synced grades (oldest → newest). */
  function sparkline(points) {
    const NS = 'http://www.w3.org/2000/svg';
    const vals = points.map((p) => p.p);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const span = Math.max(2, hi - lo);
    const W = 56;
    const H = 16;
    const xy = vals.map((v, i) => [Math.round((i / (vals.length - 1)) * (W - 2) + 1), Math.round((1 - (v - lo) / span) * (H - 4) + 2)]);
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'sgyr-gspark' + (vals[vals.length - 1] < vals[0] ? ' is-down' : ''));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Grade history: ' + vals[0] + '% to ' + vals[vals.length - 1] + '%');
    const tip = document.createElementNS(NS, 'title');
    tip.textContent = 'Since you started syncing: ' + vals[0] + '% → ' + vals[vals.length - 1] + '%';
    svg.append(tip);
    const line = document.createElementNS(NS, 'polyline');
    line.setAttribute('points', xy.map((c) => c.join(',')).join(' '));
    svg.append(line);
    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('cx', xy[xy.length - 1][0]);
    dot.setAttribute('cy', xy[xy.length - 1][1]);
    dot.setAttribute('r', '1.8');
    svg.append(dot);
    return owned(svg);
  }

  /** "Goal" picker shown at the top of an expanded course. */
  function goalRow(match) {
    const F = SGYR.features;
    const cur = F.goalFor(match.name);
    const opts = [[0, 'No goal'], [93, 'A (93%)'], [90, 'A− (90%)'], [87, 'B+ (87%)'], [83, 'B (83%)'], [80, 'B− (80%)'], [77, 'C+ (77%)'], [70, 'C (70%)']];
    const sel = h('select', { class: 'sgyr-s sgyr-ggoal__select', 'aria-label': 'Grade goal for this course' },
      opts.map(([v, label]) => h('option', { value: String(v), selected: v === cur ? true : null }, label)));
    if (cur && !opts.some(([v]) => v === cur)) sel.append(h('option', { value: String(cur), selected: true }, cur + '%'));
    sel.addEventListener('change', () => { F.setGoal(match.name, Number(sel.value)); paintPowerSchool(); });
    return owned(h('div', { class: 'sgyr-ggoal' }, icon('target', { size: 14 }), h('span', null, 'Goal'), sel,
      h('span', { class: 'sgyr-ggoal__hint' }, cur ? 'Marked on the grade bar. Insights shows the score you need.' : 'Set a target to see it on the grade bar.')));
  }

  /** Recently graded work and teacher comments, from saved PowerSchool lists. */
  async function paintRecent() {
    const F = SGYR.features;
    if (!F || !summaryEl || !summaryEl.isConnected) return;
    const old = document.querySelector('.sgyr-gnew');
    if (old) old.remove();
    const term = activeTermFor();
    const lists = (await F.psAssignmentLists()).filter((l) => !term || l.term === term);
    if (!lists.length || !summaryEl.isConnected) return;
    const key = (l, a) => F.normTitle(l.course.name) + '|' + F.normTitle(a.title) + '|' + (a.score || '');
    const seen = (await SGYR.settingsStore.kv.get('sgyrGradesSeen', null).catch(() => null));
    const graded = [];
    const comments = [];
    for (const l of lists) {
      for (const a of l.assignments) {
        const name = SGYR.courseNames.simplify(l.course.name).name || l.course.name;
        if (a.comment) comments.push({ a, name });
        if (a.score && /\d/.test(a.score) && !(a.flags || []).includes('missing')) graded.push({ a, name, k: key(l, a) });
      }
    }
    // First visit: everything so far counts as seen.
    if (!seen || typeof seen !== 'object') {
      const all = {};
      for (const g of graded) all[g.k] = 1;
      SGYR.settingsStore.kv.set('sgyrGradesSeen', all).catch(() => {});
      if (!comments.length) return;
    }
    const fresh = seen ? graded.filter((g) => !seen[g.k]) : [];
    if (!fresh.length && !comments.length) return;
    const markSeen = () => {
      const next = Object.assign({}, seen || {});
      for (const g of graded) next[g.k] = 1;
      const keys = Object.keys(next);
      if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1500)) delete next[k];
      SGYR.settingsStore.kv.set('sgyrGradesSeen', next).then(paintRecent).catch(() => {});
    };
    const freshNames = new Set(fresh.map((g) => g.name));
    for (const entry of reportEntries) {
      if (!entry.ps) continue;
      const name = SGYR.courseNames.simplify(entry.ps.name).name || entry.ps.name;
      if (freshNames.has(name) && !entry.link.querySelector('.sgyr-gnew-dot')) entry.link.querySelector('.sgyr-ps-head-pill')?.prepend(owned(h('span', { class: 'sgyr-gnew-dot', title: 'Newly graded work' })));
    }
    const section = owned(h('section', { class: 'sgyr-gnew', 'aria-label': 'Recently graded and comments' },
      fresh.length ? h('div', { class: 'sgyr-gnew__head' },
        h('strong', null, icon('award', { size: 15 }), 'New since you looked', h('span', { class: 'sgyr-gnew__n' }, String(fresh.length))),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: markSeen } }, icon('check', { size: 14 }), 'Mark all seen')) : null,
      fresh.length ? h('ul', { class: 'sgyr-gnew__list' }, fresh.slice(0, 8).map((g) => h('li', null,
        h('span', { class: 'sgyr-gnew__course' }, g.name),
        h('span', { class: 'sgyr-gnew__title' }, g.a.title),
        h('span', { class: 'sgyr-gnew__score sgyr-ps-ascore' }, g.a.score + (g.a.percent !== null && g.a.percent !== undefined && g.a.percent !== '' ? ' · ' + g.a.percent + '%' : ''))))) : null,
      comments.length ? h('details', { class: 'sgyr-gnew__comments' },
        h('summary', null, icon('inbox', { size: 14 }), 'Teacher comments (' + comments.length + ')'),
        h('ul', { class: 'sgyr-gnew__list' }, comments.slice(0, 30).map((c) => h('li', null,
          h('span', { class: 'sgyr-gnew__course' }, c.name),
          h('span', { class: 'sgyr-gnew__title' }, c.a.title, h('q', { class: 'sgyr-gnew__quote' }, c.a.comment)))))) : null));
    const bar = document.querySelector('.sgyr-grades-bar');
    if (bar) bar.before(section);
  }

  function paintReportPowerSchool() {
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length) return;
    SGYR.appearance.setFlag('ps-primary', 'on');
    const activeTerm = activeTermFor();

    const F = SGYR.features;
    const histP = PS.loadHistory ? PS.loadHistory().catch(() => ({})) : Promise.resolve({});
    for (const entry of reportEntries) {
      const { courseEl, link, id, title, section, grade } = entry;
      const headWrap = link.parentElement;
      if (!headWrap || !courseEl.isConnected) continue;
      const match = PS.matchCourse({ id, title, section }, psData);
      if (!match) continue;
      entry.ps = match;

      const cur = termEntry(match, activeTerm);
      const prev = previousTerm(match, activeTerm);
      const trend = trendOf(cur, prev);
      const pct = cur && Number.isFinite(cur.percent) ? cur.percent : null;
      const pill = owned(h('span', {
        class: 'sgyr-ps-head-pill sgyr-gmeter-wrap',
        title: PS.summaryTitle(match)
      },
        trend ? h('span', { class: 'sgyr-gtrend is-' + trend.dir, title: 'Since ' + prev.term + ' (' + prev.display + ')' }, trend.dir === 'up' ? '↑' : '↓', ' ', trend.text) : null,
        pct !== null ? h('span', { class: 'sgyr-gmeter' + (F && F.goalFor(match.name) ? ' has-goal' : ''), 'data-band': bandOf(pct), style: '--p:' + Math.max(0, Math.min(100, pct)) / 100 + (F && F.goalFor(match.name) ? ';--goal:' + Math.min(100, F.goalFor(match.name)) / 100 : ''), 'aria-hidden': 'true', title: F && F.goalFor(match.name) ? 'Goal ' + F.goalFor(match.name) + '%' : null }) : null,
        cur && cur.letter ? h('span', { class: 'sgyr-gletter', 'data-band': pct !== null ? bandOf(pct) : null }, cur.letter) : null,
        h('span', { class: 'sgyr-ps-head-val' }, cur ? (pct !== null ? pct + '%' : cur.display) : '—'),
        cur && cur.term ? h('span', { class: 'sgyr-ps-term' }, cur.term) : null));
      link.append(pill);
      // Attendance from PowerSchool (absences / tardies this year).
      if ((match.absences || match.tardies) && pill.firstChild) {
        const bits = [match.absences ? match.absences + (match.absences === 1 ? ' absence' : ' absences') : '', match.tardies ? match.tardies + (match.tardies === 1 ? ' tardy' : ' tardies') : ''].filter(Boolean);
        pill.prepend(owned(h('span', { class: 'sgyr-gatt', title: bits.join(' · ') + ' (PowerSchool)' }, icon('user', { size: 11 }), String((match.absences || 0) + (match.tardies || 0)))));
      }
      // Grade history: a small line of every synced value this year.
      histP.then((hist) => {
        const arr = hist && hist[String(match.id || match.name || '')];
        const meter = pill.querySelector('.sgyr-gmeter');
        if (!Array.isArray(arr) || arr.length < 3 || !meter || !pill.isConnected) return;
        meter.before(sparkline(arr.slice(-20)));
      });
      patchAttr(link, 'data-sgyr-has-ps', 'on');
      patchAttr(courseEl, 'data-sgyr-ps-course', 'on');

      if (cur && cur.url) {
        PS.loadScores(cur.url).then((cached) => {
          if (cached && cached.assignments) setHeadMissing(link, cached.assignments);
        }).catch(() => {});
      }

      const { panel, load } = buildAssignmentsPanel(courseEl, match, activeTerm, grade, false, (loadedTerm, assignments) => {
        if (loadedTerm === activeTerm) setHeadMissing(link, assignments);
      });
      panel._loadPs = load;
      if (F) panel.prepend(goalRow(match));
      headWrap.after(panel);
      setExpanded(link, false);
    }
    paintRecent().catch(() => {});
  }

  function paintCoursePowerSchool() {
    const PS = SGYR.powerschool;
    const courseEl = courseNodes[0];
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length || !courseEl) return;
    const page = SGYR.state.page || {};
    const id = page.id ? String(page.id) : '';
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const dirCourse = id && dir && dir.courses ? dir.courses.find((c) => String(c.id) === id) : null;
    const heading = courseEl.querySelector(':scope > .gradebook-course-title > a, :scope > .gradebook-course-title');
    const rawHeading = heading ? (heading.getAttribute('aria-label') || heading.textContent || '').trim() : '';
    const target = dirCourse || { id, title: rawHeading, section: '' };
    const match = PS.matchCourse(target, psData);
    if (!match) return;

    SGYR.appearance.setFlag('ps-primary', 'on');
    patchAttr(courseEl, 'data-sgyr-ps-course', 'on');
    const activeTerm = activeTermFor();
    const cur = termEntry(match, activeTerm);
    const sumWrap = courseEl.querySelector('.summary-course .course-grade-wrapper span:last-child, tr.course-row td.grade-column');
    const sgyGrade = cleanGradeText(sumWrap ? sumWrap.textContent : '');

    const card = owned(h('div', { class: 'sgyr-ps-card', role: 'region', 'aria-label': 'Official PowerSchool grade' },
      h('div', { class: 'sgyr-ps-card-head' },
        h('div', null,
          h('span', { class: 'sgyr-ps-label' }, 'PowerSchool Official Grade'),
          psData.syncedAt ? h('span', { class: 'sgyr-ps-synced' }, ' · Updated ' + PS.ageText(psData.syncedAt)) : null),
        h('div', { class: 'sgyr-ps-big' },
          cur && cur.term ? h('span', { class: 'sgyr-ps-term' }, cur.term) : null,
          h('span', { class: 'sgyr-ps-big-grade' }, cur ? cur.display : '—')))));

    const { panel, load } = buildAssignmentsPanel(courseEl, match, activeTerm, sgyGrade, true);
    const summary = courseEl.querySelector('.summary-course');
    const titleBar = courseEl.querySelector('.gradebook-course-title');
    if (summary) summary.before(card, panel);
    else if (titleBar) titleBar.after(card, panel);
    else courseEl.prepend(card, panel);
    load();
  }

  function paintPowerSchool() {
    clearPowerSchoolNodes();
    if (refreshToolbar) refreshToolbar();
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData) return;
    if (isReport) paintReportPowerSchool();
    else paintCoursePowerSchool();
  }

  const expandedChecks = new Map();
  let expandedRaf = 0;
  let expandedTimer = 0;

  function queueExpandedCheck(toggle, table) {
    expandedChecks.set(toggle, table);
    if (expandedRaf || expandedTimer) return;
    expandedRaf = requestAnimationFrame(() => {
      expandedRaf = 0;
      expandedTimer = setTimeout(() => {
        expandedTimer = 0;
        const batch = Array.from(expandedChecks);
        expandedChecks.clear();
        for (const [t, tb] of batch) {
          if (!t.isConnected || !tb.isConnected) continue;
          setExpanded(t, !tb.hidden && tb.style.display !== 'none' && tb.offsetParent !== null);
        }
      }, 0);
    });
  }

  function syncCourse(courseEl) {
    for (const row of courseEl.querySelectorAll(SGYR.sel.get('grades.expandableRow'))) {
      const toggle = row.querySelector(SGYR.sel.get('grades.rowToggle'));
      if (!toggle) continue;
      // Verified: Schoology handles Enter on these toggles but not Space.
      SGYR.a11y.makeKeyboardButton(toggle, { enter: false, space: true });
      setExpanded(toggle, !row.classList.contains('childrenCollapsed'));
    }
    const courseToggle = courseEl.querySelector(':scope > div > a[role="button"]');
    const table = courseEl.querySelector('.gradebook-course-grades');
    if (courseToggle) SGYR.a11y.makeKeyboardButton(courseToggle, { enter: false, space: true });
    if (courseToggle) {
      if (courseEl.hasAttribute('data-sgyr-ps-course')) {
        setExpanded(courseToggle, courseEl.classList.contains('is-ps-open'));
      } else if (table) {
        // offsetParent needs a full layout: read it after the frame has
        // painted (layout is clean then) instead of mid start-up (~110 ms).
        queueExpandedCheck(courseToggle, table);
      }
    }
  }

  function setupGradesBar(courses, report) {
    const anchor = report ? document.querySelector('ul.s-grades-course-list') : courses[0];
    if (!anchor || !anchor.parentNode || document.querySelector('.sgyr-grades-bar')) return;

    const input = h('input', {
      type: 'search',
      class: 'sgyr-filter-input',
      placeholder: report ? 'Filter courses or assignments…' : 'Filter assignments…',
      'aria-label': report ? 'Filter courses or assignments' : 'Filter assignments',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    const countEl = h('span', { class: 'sgyr-filter-count', hidden: true });
    const clearBtn = h('button', {
      type: 'button',
      class: 'sgyr-filter-clear',
      'aria-label': 'Clear filter',
      hidden: true,
      on: { click: () => { input.value = ''; applyFilter(); input.focus(); } }
    }, icon('close', { size: 14 }));

    const filterWrap = h('label', { class: 'sgyr-filter-wrap' },
      icon('search', { size: 15 }),
      SGYR.dom.fieldForm(input),
      countEl,
      clearBtn);

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      clearBtn.hidden = !q;
      if (!q) {
        countEl.hidden = true;
        for (const el of Array.from(filteredEls)) setFiltered(el, false);
        return;
      }
      let shown = 0;
      let total = 0;
      if (report) {
        const listItems = Array.from(document.querySelectorAll('ul.s-grades-course-list > li.s-grades-course-item'));
        total = listItems.length;
        for (const li of listItems) {
          const titleEl = li.querySelector('.gradebook-course > div > a[role="button"]');
          const titleText = (titleEl ? (titleEl.getAttribute('data-sgyr-name') || titleEl.textContent) : '').toLowerCase();
          const courseMatch = titleText.includes(q);
          const psRows = Array.from(li.querySelectorAll('.sgyr-ps-arow'));
          const matchingPs = psRows.filter((r) => SGYR.dom.text(r).toLowerCase().includes(q));
          const sgyRows = Array.from(li.querySelectorAll('tr.item-row'));
          const matchingSgy = sgyRows.filter((r) => SGYR.dom.text(r).toLowerCase().includes(q));
          const visible = courseMatch || matchingPs.length > 0 || matchingSgy.length > 0;
          setFiltered(li, !visible);
          if (visible) shown += 1;
          for (const r of psRows) setFiltered(r, matchingPs.length > 0 ? !matchingPs.includes(r) : false);
          for (const r of sgyRows) setFiltered(r, matchingSgy.length > 0 ? !matchingSgy.includes(r) : false);
        }
      } else {
        const psRows = Array.from(document.querySelectorAll('.sgyr-ps-arow'));
        const sgyRows = Array.from(document.querySelectorAll('.gradebook-course tr.item-row'));
        const targetRows = psRows.length ? psRows : sgyRows;
        total = targetRows.length;
        for (const r of psRows) {
          const match = SGYR.dom.text(r).toLowerCase().includes(q);
          setFiltered(r, !match);
          if (match) shown += 1;
        }
        for (const r of sgyRows) {
          const match = SGYR.dom.text(r).toLowerCase().includes(q);
          setFiltered(r, !match);
          if (!psRows.length && match) shown += 1;
        }
      }
      countEl.textContent = shown + ' of ' + total;
      countEl.hidden = false;
    }
    applyCurrentFilter = applyFilter;

    input.addEventListener('input', applyFilter, { signal: SGYR.session.signal });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && input.value) {
        event.stopPropagation();
        input.value = '';
        applyFilter();
      }
    }, { signal: SGYR.session.signal });

    let blurred = false;
    const blurBtn = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--ghost sgyr-grades-blur-btn',
      'aria-pressed': 'false',
      on: { click: () => setBlur(!blurred, true) }
    }, icon('eye', { size: 15 }), h('span', null, 'Hide grades'));

    function setBlur(next, persist) {
      blurred = !!next;
      SGYR.appearance.setFlag('grades-blur', blurred ? 'on' : null);
      blurBtn.setAttribute('aria-pressed', String(blurred));
      blurBtn.classList.toggle('is-active', blurred);
      const span = blurBtn.querySelector('span');
      if (span) span.textContent = blurred ? 'Show grades' : 'Hide grades';
      if (persist) {
        SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { gradesBlurred: blurred }))).catch(() => {});
      }
    }

    SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => {
      if (ui && ui.gradesBlurred && blurBtn.isConnected) setBlur(true, false);
    }).catch(() => {});

    const PS = SGYR.powerschool;
    let psGroup = null;
    if (PS) {
      const termBar = report ? h('div', { class: 'sgyr-ps-termbar', hidden: true }) : null;
      const gpaVal = report ? h('span', { class: 'sgyr-ps-gpa-val' }) : null;
      const gpaPill = report ? h('span', { class: 'sgyr-ps-gpa-pill', hidden: true }, gpaVal) : null;
      const syncLabel = h('span', null, 'Sync PowerSchool');
      const syncBtn = h('button', {
        type: 'button',
        class: 'sgyr-button sgyr-button--ghost sgyr-ps-sync-btn'
      }, icon('restore', { size: 14 }), syncLabel);
      const signInLink = h('a', {
        class: 'sgyr-button sgyr-button--ghost sgyr-ps-signin',
        href: PS.HOME_URL,
        target: '_blank',
        rel: 'noopener',
        hidden: true
      }, 'Sign in to PowerSchool', icon('external', { size: 13 }));

      refreshToolbar = () => {
        refreshSummary();
        if (!psGroup) return;
        const on = PS.enabled();
        psGroup.hidden = !on;
        signInLink.hidden = true;
        if (psData && psData.syncedAt) {
          const term = activeTermFor();
          syncLabel.textContent = 'PowerSchool · ' + (term ? term + ' · ' : '') + PS.ageText(psData.syncedAt);
          syncBtn.title = 'Click to refresh official grades from ps.wcasd.net';
          if (termBar && psData.terms && psData.terms.length > 1) {
            termBar.hidden = false;
            termBar.replaceChildren(...psData.terms.map((t) => h('button', {
              type: 'button',
              class: 'sgyr-ps-term-pill' + (t === term ? ' is-active' : ''),
              'aria-pressed': String(t === term),
              on: { click: () => { selectedTerm = t; paintPowerSchool(); } }
            }, t)));
          } else if (termBar) {
            termBar.hidden = true;
          }
          if (gpaPill && gpaVal) {
            const pcts = (psData.courses || [])
              .map((c) => termEntry(c, term))
              .filter((e) => e && e.percent !== null && Number.isFinite(e.percent))
              .map((e) => e.percent);
            if (pcts.length && !summaryEl) {
              const avgPct = Math.round((pcts.reduce((a, b) => a + b, 0) / pcts.length) * 10) / 10;
              const gpas = pcts.map((p) => percentToGpa(p)).filter((g) => g !== null);
              const avgGpa = gpas.length ? (gpas.reduce((a, b) => a + b, 0) / gpas.length).toFixed(2) : '';
              gpaVal.textContent = 'Avg ' + avgPct + '%' + (avgGpa ? ' · ' + avgGpa + ' GPA' : '');
              gpaPill.title = 'Unweighted 4.0 estimate across ' + pcts.length + ' graded courses';
              gpaPill.hidden = false;
            } else {
              gpaPill.hidden = true;
            }
          }
        } else {
          syncLabel.textContent = 'Sync PowerSchool';
          syncBtn.title = 'Fetch official grades from ps.wcasd.net';
          if (termBar) termBar.hidden = true;
          if (gpaPill) gpaPill.hidden = true;
        }
      };

      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        syncLabel.textContent = 'Syncing…';
        signInLink.hidden = true;
        const res = await PS.requestSync({ ask: true });
        syncBtn.disabled = false;
        if (res.ok) {
          psData = res.data;
          paintPowerSchool();
        } else if (res.reason === 'signed-out') {
          syncLabel.textContent = 'PowerSchool signed out';
          signInLink.hidden = false;
        } else {
          syncLabel.textContent = 'Retry PowerSchool';
        }
      }, { signal: SGYR.session.signal });

      psGroup = h('div', { class: 'sgyr-ps-sync-group', hidden: !PS.enabled() }, termBar, gpaPill, syncBtn, signInLink);
      refreshToolbar();
    }

    const printBtn = h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-grades-print', title: 'Print or save as PDF', 'aria-label': 'Print grades', on: { click: () => window.print() } }, icon('download', { size: 15 }));
    const bar = owned(h('div', { class: 'sgyr-grades-bar' }, filterWrap, psGroup, blurBtn, report ? printBtn : null));
    anchor.before(bar);
    if (report && PS) {
      summaryEl = owned(h('section', { class: 'sgyr-gsum', 'aria-label': 'Grades summary', hidden: true }));
      bar.before(summaryEl);
      refreshSummary();
    }
  }

  function start() {
    const courses = SGYR.sel.qa('grades.gradebookCourse');
    if (!courses.length) {
      SGYR.sel.report('grades.gradebookCourse', SGYR.sel.get('grades.gradebookCourse'));
      return;
    }
    courseNodes = courses;
    reportEntries = [];
    // "Print grades" from another page lands here with #print.
    if (location.hash === '#print') setTimeout(() => { history.replaceState(null, '', location.pathname + location.search); window.print(); }, 1800);
    selectedTerm = '';
    isReport = !!document.querySelector('ul.s-grades-course-list');
    SGYR.safe('grades toolbar', () => setupGradesBar(courses, isReport));
    if (isReport) {
      const decorate = () => {
        reportEntries = [];
        courses.forEach((c) => SGYR.safe('grades report row', () => decorateReportCourse(c)));
        paintPowerSchool();
      };
      if (SGYR.destinations.snapshot()) decorate();
      else SGYR.destinations.load().then(decorate, decorate);
    }
    for (const courseEl of courses) {
      SGYR.safe('grades label', () => labelCourse(courseEl));
      SGYR.safe('grades sync', () => syncCourse(courseEl));
    }
    if (SGYR.powerschool) {
      psUnsub = SGYR.powerschool.onChange((next) => {
        psData = next;
        paintPowerSchool();
      });
      SGYR.powerschool.load().then((loaded) => {
        if (loaded) {
          psData = loaded;
          paintPowerSchool();
        }
        return SGYR.powerschool.ensureFresh();
      }).then((fresh) => {
        if (fresh && (!psData || fresh.syncedAt !== psData.syncedAt)) {
          psData = fresh;
          paintPowerSchool();
        }
      }).catch(() => {});
    }
    // Single observer for all courses on the page instead of one per course.
    const watchRoot = document.querySelector('ul.s-grades-course-list') || (courses[0] && courses[0].parentElement);
    if (watchRoot) {
      stops.push(SGYR.observer.watch(watchRoot, { attributes: true, attributeFilter: ['class', 'style'], subtree: true, childList: true }, (records) => {
        const affected = new Set();
        for (const r of records) {
          // Our own panels (PowerSchool list, insights) change class/style
          // constantly; only Schoology's own nodes need a re-sync.
          if (SGYR.dom.isOwned && SGYR.dom.isOwned(r.target)) continue;
          const c = r.target instanceof Element ? r.target.closest('.gradebook-course') : null;
          if (c) affected.add(c);
        }
        for (const c of affected) SGYR.safe('grades sync', () => syncCourse(c));
      }, { debounce: 60 }));
    }
  }

  function onSettings(next, prev) {
    if (!prev || next.powerschoolSync !== prev.powerschoolSync) {
      if (next.powerschoolSync === false) {
        clearPowerSchoolNodes();
        if (refreshToolbar) refreshToolbar();
      } else if (SGYR.powerschool) {
        SGYR.powerschool.ensureFresh().then((loaded) => {
          psData = loaded;
          paintPowerSchool();
        }).catch(() => {});
      }
    }
  }

  function stop() {
    cancelAnimationFrame(expandedRaf);
    clearTimeout(expandedTimer);
    expandedRaf = 0;
    expandedTimer = 0;
    expandedChecks.clear();
    SGYR.appearance.setFlag('grades-blur', null);
    if (psUnsub) { psUnsub(); psUnsub = null; }
    clearPowerSchoolNodes();
    refreshToolbar = null;
    if (summaryEl) summaryEl.remove();
    for (const el of document.querySelectorAll('.sgyr-gnew')) el.remove();
    summaryEl = null;
    missingBy.clear();
    applyCurrentFilter = null;
    reportEntries = [];
    courseNodes = [];
    psData = null;
    selectedTerm = '';
    for (const el of Array.from(filteredEls)) restoreAttr(el, 'data-sgyr-filtered');
    filteredEls.clear();
    while (stops.length) stops.pop()();
    while (labelStops.length) labelStops.pop()();
    while (reportStops.length) reportStops.pop()();
    for (const el of patched) restoreAttr(el, 'aria-expanded');
    patched.clear();
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'grades',
    match: (p) => (p.type === 'grades' && p.sub === 'report') || (p.type === 'course' && p.sub === 'grades'),
    start,
    stop,
    onSettings
  });
})();
