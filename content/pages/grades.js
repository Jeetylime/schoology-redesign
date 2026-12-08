/*
 * Schoology Redesign — grades (/grades/grades and /course/:id/student_grades).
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

  function setFiltered(el, hide) {
    if (hide) {
      patchAttr(el, 'data-sgyr-filtered', 'true');
      filteredEls.add(el);
    } else {
      restoreAttr(el, 'data-sgyr-filtered');
      filteredEls.delete(el);
    }
  }

  function flagLabel(flag) {
    return {
      missing: 'Missing',
      late: 'Late',
      collected: 'Collected',
      exempt: 'Exempt',
      incomplete: 'Incomplete',
      absent: 'Absent'
    }[flag] || flag;
  }

  function parseScorePair(scoreStr) {
    const raw = String(scoreStr || '').trim();
    const pair = /^(\d+(?:\.\d+)?|--)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(raw);
    if (pair) {
      return {
        earned: pair[1] === '--' ? null : Number(pair[1]),
        max: Number(pair[2])
      };
    }
    const single = /^(\d+(?:\.\d+)?)$/.exec(raw);
    if (single) return { earned: Number(single[1]), max: null };
    return { earned: null, max: null };
  }

  function percentToGpa(pct) {
    if (!Number.isFinite(pct)) return null;
    if (pct >= 93) return 4.0;
    if (pct >= 90) return 3.7;
    if (pct >= 87) return 3.3;
    if (pct >= 83) return 3.0;
    if (pct >= 80) return 2.7;
    if (pct >= 77) return 2.3;
    if (pct >= 73) return 2.0;
    if (pct >= 70) return 1.7;
    if (pct >= 67) return 1.3;
    if (pct >= 63) return 1.0;
    if (pct >= 60) return 0.7;
    return 0.0;
  }

  function rowPercentValue(row) {
    if (row.earned !== null && Number.isFinite(row.earned) && row.max !== null && Number.isFinite(row.max) && row.max > 0) {
      return (row.earned / row.max) * 100;
    }
    const m = /(\d+(?:\.\d+)?)/.exec(String(row.percent || ''));
    return m ? Number(m[1]) : null;
  }

  function sortSimRows(rows, col, dir) {
    const mult = dir === 'asc' ? 1 : -1;
    return rows.slice().sort((a, b) => {
      if (a.custom !== b.custom) return a.custom ? -1 : 1;
      if (a.custom && b.custom) return a.origIndex - b.origIndex;
      if (col === 'due') {
        return dir === 'desc' ? a.origIndex - b.origIndex : b.origIndex - a.origIndex;
      }
      const va = col === 'score' ? a.earned : rowPercentValue(a);
      const vb = col === 'score' ? b.earned : rowPercentValue(b);
      const aOk = va !== null && Number.isFinite(va);
      const bOk = vb !== null && Number.isFinite(vb);
      if (!aOk && !bOk) return a.origIndex - b.origIndex;
      if (!aOk) return 1;
      if (!bOk) return -1;
      if (va !== vb) return (va - vb) * mult;
      return a.origIndex - b.origIndex;
    });
  }

  function computeWhatIf(simRows) {
    let earned = 0;
    let max = 0;
    for (const row of simRows) {
      if (row.exempt) continue;
      const e = row.earned;
      const m = row.max;
      if (e !== null && Number.isFinite(e) && m !== null && Number.isFinite(m) && m > 0) {
        earned += e;
        max += m;
      }
    }
    const pct = max > 0 ? Math.round((earned / max) * 1000) / 10 : null;
    return { earned: Math.round(earned * 100) / 100, max: Math.round(max * 100) / 100, pct };
  }

  function renderAssignmentRows(listEl, assignments) {
    if (!assignments || !assignments.length) {
      listEl.replaceChildren(h('p', { class: 'sgyr-ps-empty' }, 'No assignments posted in PowerSchool for this term yet.'));
      return;
    }

    let activeFilter = 'all';
    let whatIfOn = false;
    let sortCol = 'due';
    let sortDir = 'desc';
    let customSeq = 0;
    const makeBaseRows = () => assignments.map((a, idx) => {
      const { earned, max } = parseScorePair(a.score);
      return {
        origIndex: idx,
        dueDate: a.dueDate || '',
        title: a.title || '',
        category: a.category || '',
        comment: a.comment || '',
        flags: Array.isArray(a.flags) ? a.flags.slice() : [],
        exempt: !!(a.flags && a.flags.includes('exempt')),
        score: a.score || '',
        percent: a.percent || '',
        letter: a.letter || '',
        earned,
        max,
        custom: false
      };
    });
    const baseline = computeWhatIf(makeBaseRows());
    let simRows = makeBaseRows();

    const missingCount = assignments.filter((a) => a.flags && a.flags.includes('missing')).length;
    const lateCount = assignments.filter((a) => a.flags && a.flags.includes('late')).length;
    const catCounts = new Map();
    for (const a of assignments) {
      const cat = String(a.category || '').trim();
      if (cat) catCounts.set(cat, (catCounts.get(cat) || 0) + 1);
    }
    const categories = catCounts.size >= 2 ? Array.from(catCounts.entries()) : [];

    const filtersWrap = h('div', { class: 'sgyr-ps-filters', role: 'group', 'aria-label': 'Filter assignments' });
    const whatIfBtn = h('button', {
      type: 'button',
      class: 'sgyr-ps-whatif-btn',
      'aria-pressed': 'false',
      on: { click: () => {
        whatIfOn = !whatIfOn;
        whatIfBtn.setAttribute('aria-pressed', String(whatIfOn));
        whatIfBar.hidden = !whatIfOn;
        if (!whatIfOn) simRows = makeBaseRows();
        paintTable();
      } }
    }, 'What-if');
    const subbar = h('div', { class: 'sgyr-ps-subbar' }, filtersWrap, whatIfBtn);

    const statEl = h('span', { class: 'sgyr-ps-whatif-stat' });
    const deltaEl = h('span', { class: 'sgyr-ps-whatif-delta', hidden: true });
    const whatIfBar = h('div', { class: 'sgyr-ps-whatif-bar', hidden: true },
      h('div', { class: 'sgyr-ps-whatif-summary' },
        h('span', { class: 'sgyr-ps-whatif-label' }, 'Simulated'),
        statEl,
        deltaEl,
        h('span', { class: 'sgyr-ps-whatif-note' }, 'Points estimate')),
      h('div', { class: 'sgyr-ps-whatif-actions' },
        h('button', {
          type: 'button',
          class: 'sgyr-ps-fchip',
          on: { click: () => {
            simRows.unshift({
              origIndex: --customSeq,
              dueDate: 'What-if',
              title: 'New assignment',
              category: '',
              comment: '',
              flags: [],
              exempt: false,
              score: '10/10',
              percent: '100%',
              letter: '',
              earned: 10,
              max: 10,
              custom: true
            });
            activeFilter = 'all';
            paintFilterChips();
            paintTable();
            const firstTitle = tbody.querySelector('.sgyr-ps-wi-title');
            if (firstTitle) firstTitle.focus();
          } }
        }, '+ Add assignment'),
        h('button', {
          type: 'button',
          class: 'sgyr-ps-fchip',
          on: { click: () => {
            simRows = makeBaseRows();
            paintTable();
          } }
        }, 'Reset')));

    const headRow = h('tr');
    const tbody = h('tbody');
    const tableWrap = h('div', { class: 'sgyr-ps-atable-wrap' },
      h('table', { class: 'sgyr-ps-atable' },
        h('thead', null, headRow),
        tbody));

    function toggleSort(col) {
      if (sortCol === col) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
      else {
        sortCol = col;
        sortDir = col === 'pct' ? 'asc' : 'desc';
      }
      paintHead();
      paintTable();
    }

    function paintHead() {
      const sortTh = (col, label, num) => {
        const active = sortCol === col;
        return h('th', {
          scope: 'col',
          class: num ? 'is-num' : null,
          'aria-sort': active ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'
        }, h('button', {
          type: 'button',
          class: 'sgyr-ps-sort' + (active ? ' is-active' : ''),
          on: { click: () => toggleSort(col) }
        }, label, active ? h('span', { class: 'sgyr-ps-sort-dir', 'aria-hidden': 'true' }, sortDir === 'asc' ? ' ↑' : ' ↓') : null));
      };
      headRow.replaceChildren(
        sortTh('due', 'Due', false),
        h('th', { scope: 'col' }, 'Assignment'),
        sortTh('score', 'Score', true),
        sortTh('pct', '%', true),
        h('th', { scope: 'col', class: 'is-num' }, 'Grd'));
    }

    function matchesFilter(row) {
      if (!row || row.custom) return true;
      if (activeFilter === 'all') return true;
      if (activeFilter === 'missing') return row.flags.includes('missing');
      if (activeFilter === 'late') return row.flags.includes('late');
      if (activeFilter.startsWith('cat:')) return row.category === activeFilter.slice(4);
      return true;
    }

    function updateWhatIfSummary() {
      if (!whatIfOn) return;
      const sim = computeWhatIf(simRows);
      statEl.textContent = sim.pct !== null
        ? sim.pct + '% (' + sim.earned + '/' + sim.max + ' pts)'
        : '—';
      if (sim.pct !== null && baseline.pct !== null) {
        const diff = Math.round((sim.pct - baseline.pct) * 10) / 10;
        deltaEl.hidden = false;
        deltaEl.className = 'sgyr-ps-whatif-delta' + (diff > 0 ? ' is-up' : diff < 0 ? ' is-down' : '');
        deltaEl.textContent = diff > 0 ? '+' + diff + ' pts' : diff < 0 ? diff + ' pts' : 'No change';
      } else {
        deltaEl.hidden = true;
      }
    }

    function paintFilterChips() {
      const chips = [
        { key: 'all', label: 'All (' + assignments.length + ')', cls: '' },
        missingCount ? { key: 'missing', label: 'Missing (' + missingCount + ')', cls: ' is-missing' } : null,
        lateCount ? { key: 'late', label: 'Late (' + lateCount + ')', cls: ' is-late' } : null,
        ...categories.map(([cat, count]) => ({ key: 'cat:' + cat, label: cat + ' (' + count + ')', cls: '' }))
      ].filter(Boolean);
      filtersWrap.replaceChildren(...chips.map((c) => h('button', {
        type: 'button',
        class: 'sgyr-ps-fchip' + c.cls + (activeFilter === c.key ? ' is-active' : ''),
        'aria-pressed': String(activeFilter === c.key),
        on: { click: () => {
          activeFilter = c.key;
          paintFilterChips();
          applyChipVisibility();
        } }
      }, c.label)));
    }

    function applyChipVisibility() {
      for (const tr of Array.from(tbody.children)) {
        tr.hidden = !matchesFilter(tr._sgyrRow);
      }
    }

    function paintTable() {
      const ordered = sortSimRows(simRows, sortCol, sortDir);
      const rowEls = ordered.map((row) => {
        const pctCell = h('td', { class: 'sgyr-ps-apct' },
          row.earned !== null && row.max !== null && row.max > 0 && whatIfOn
            ? Math.round((row.earned / row.max) * 1000) / 10 + '%'
            : (row.percent || '—'));

        let titleContent;
        if (whatIfOn && row.custom) {
          const titleInput = h('input', {
            type: 'text',
            class: 'sgyr-ps-wi-title',
            value: row.title,
            'aria-label': 'Assignment title',
            on: { input: () => { row.title = titleInput.value; } }
          });
          const removeBtn = h('button', {
            type: 'button',
            class: 'sgyr-ps-wi-remove',
            'aria-label': 'Remove assignment',
            title: 'Remove assignment',
            on: { click: () => {
              const at = simRows.indexOf(row);
              if (at >= 0) simRows.splice(at, 1);
              paintTable();
            } }
          }, '×');
          titleContent = h('div', { class: 'sgyr-ps-wi-title-wrap' }, titleInput, removeBtn);
        } else {
          titleContent = [
            h('div', { class: 'sgyr-ps-atitle-main' },
              h('span', { class: 'sgyr-ps-aname' }, row.title),
              row.flags.length
                ? h('span', { class: 'sgyr-ps-flags' }, row.flags.map((f) => h('span', { class: 'sgyr-ps-flag sgyr-ps-flag--' + f }, flagLabel(f))))
                : null),
            row.category || row.comment
              ? h('div', { class: 'sgyr-ps-ameta' }, [row.category, row.comment].filter(Boolean).join(' · '))
              : null
          ];
        }

        let scoreCell;
        if (whatIfOn) {
          const earnedIn = h('input', {
            type: 'number',
            step: 'any',
            min: '0',
            class: 'sgyr-ps-wi-num',
            value: row.earned !== null ? String(row.earned) : '',
            placeholder: '--',
            'aria-label': 'Earned points for ' + (row.title || 'assignment')
          });
          const maxIn = h('input', {
            type: 'number',
            step: 'any',
            min: '0',
            class: 'sgyr-ps-wi-num',
            value: row.max !== null ? String(row.max) : '',
            placeholder: '--',
            'aria-label': 'Max points for ' + (row.title || 'assignment')
          });
          const syncRowNums = () => {
            const ev = earnedIn.value.trim();
            const mv = maxIn.value.trim();
            row.earned = ev === '' ? null : Number(ev);
            row.max = mv === '' ? null : Number(mv);
            pctCell.textContent = row.earned !== null && Number.isFinite(row.earned) && row.max !== null && Number.isFinite(row.max) && row.max > 0
              ? Math.round((row.earned / row.max) * 1000) / 10 + '%'
              : '—';
            updateWhatIfSummary();
          };
          earnedIn.addEventListener('input', syncRowNums);
          maxIn.addEventListener('input', syncRowNums);
          scoreCell = h('td', { class: 'sgyr-ps-ascore' },
            h('span', { class: 'sgyr-ps-wi-inputs' }, earnedIn, h('span', { 'aria-hidden': 'true' }, '/'), maxIn));
        } else {
          scoreCell = h('td', { class: 'sgyr-ps-ascore' }, row.score || '—');
        }

        const tr = h('tr', { class: 'sgyr-ps-arow' + (whatIfOn ? ' is-whatif' : '') },
          h('td', { class: 'sgyr-ps-adate' }, row.dueDate || '—'),
          h('td', { class: 'sgyr-ps-atitle' }, titleContent),
          scoreCell,
          pctCell,
          h('td', { class: 'sgyr-ps-agrd' }, row.letter || '—'));
        tr._sgyrRow = row;
        return tr;
      });
      tbody.replaceChildren(...rowEls);
      applyChipVisibility();
      updateWhatIfSummary();
      if (applyCurrentFilter) applyCurrentFilter();
    }

    paintHead();
    paintFilterChips();
    paintTable();
    listEl.replaceChildren(subbar, whatIfBar, tableWrap);
  }

  /** Build PowerSchool assignments panel + "Show Schoology gradebook" toggle. */
  function buildAssignmentsPanel(courseEl, match, termInit, sgyGrade, openAtStart, onAssignmentsLoaded) {
    const PS = SGYR.powerschool;
    let localTerm = termInit || (match.current && match.current.term) || activeTermFor();
    const listEl = h('div', { class: 'sgyr-ps-alist' });
    const termPillsWrap = h('div', { class: 'sgyr-ps-terms' });
    const psLink = h('a', { class: 'sgyr-ps-ext', href: PS.HOME_URL, target: '_blank', rel: 'noopener' },
      'Open in PowerSchool', icon('external', { size: 12 }));
    const sgyBtnLabel = h('span', null, 'Show Schoology gradebook (unofficial)' + (sgyGrade ? ' · ' + sgyGrade : ''));
    const sgyToggle = h('button', {
      type: 'button',
      class: 'sgyr-ps-sgy-toggle',
      'aria-expanded': String(courseEl.classList.contains('is-sgy-shown')),
      on: { click: () => {
        const shown = courseEl.classList.toggle('is-sgy-shown');
        sgyToggle.setAttribute('aria-expanded', String(shown));
        sgyBtnLabel.textContent = (shown ? 'Hide Schoology gradebook' : 'Show Schoology gradebook (unofficial)') + (sgyGrade ? ' · ' + sgyGrade : '');
      } }
    }, icon('chevronRight', { size: 14 }), sgyBtnLabel);

    const panel = owned(h('div', { class: 'sgyr-ps-assignments', hidden: !openAtStart },
      termPillsWrap,
      listEl,
      h('div', { class: 'sgyr-ps-afoot' }, sgyToggle, psLink)));

    async function loadForTerm(term, fetchOpts) {
      localTerm = term;
      const entry = termEntry(match, term);
      if (entry && entry.url) {
        psLink.href = entry.url;
        psLink.hidden = false;
      } else {
        psLink.href = PS.HOME_URL;
      }

      // Repaint term chips
      termPillsWrap.replaceChildren(...(match.termOrder || []).map((t) => {
        const e = match.terms[t];
        if (!e) return null;
        return h('button', {
          type: 'button',
          class: 'sgyr-ps-term-chip sgyr-ps-term-btn' + (t === localTerm ? ' is-current' : ''),
          'aria-pressed': String(t === localTerm),
          on: { click: () => loadForTerm(t) }
        }, h('span', { class: 'sgyr-ps-term-code' }, t), h('span', { class: 'sgyr-ps-term-val' }, e.display));
      }).filter(Boolean));

      if (!entry || !entry.url) {
        listEl.replaceChildren(h('p', { class: 'sgyr-ps-empty' }, 'No PowerSchool assignment details link available for this term.'));
        return;
      }

      const cached = await PS.loadScores(entry.url);
      if (localTerm !== term || !panel.isConnected) return;
      if (cached && cached.assignments) {
        renderAssignmentRows(listEl, cached.assignments);
        if (onAssignmentsLoaded) onAssignmentsLoaded(term, cached.assignments);
      } else {
        listEl.replaceChildren(h('p', { class: 'sgyr-ps-loading' }, 'Loading PowerSchool assignments…'));
      }

      const res = await PS.fetchScores(entry.url, fetchOpts);
      if (localTerm !== term || !panel.isConnected) return;
      if (res.ok) {
        renderAssignmentRows(listEl, res.assignments);
        if (onAssignmentsLoaded) onAssignmentsLoaded(term, res.assignments);
      } else if (!cached) {
        listEl.replaceChildren(h('div', { class: 'sgyr-ps-empty-wrap' },
          h('p', { class: 'sgyr-ps-empty' }, res.reason === 'signed-out'
            ? 'Sign in on PowerSchool to load individual assignments.'
            : 'Couldn’t load PowerSchool assignments right now' + (res.reason ? ' (' + res.reason + ').' : '.')),
          h('div', { class: 'sgyr-ps-empty-actions' },
            h('button', {
              type: 'button',
              class: 'sgyr-button sgyr-button--ghost',
              on: { click: () => loadForTerm(term, { force: true }) }
            }, 'Retry'),
            h('a', { class: 'sgyr-button sgyr-button--ghost', href: entry.url, target: '_blank', rel: 'noopener' },
              res.reason === 'signed-out' ? 'Sign in on PowerSchool' : 'Open in PowerSchool',
              icon('external', { size: 13 })))));
      }
    }

    return { panel, load: () => loadForTerm(localTerm) };
  }

  /** Grade Report rows: period order, hidden courses, icon, grade preview. */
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
    for (const el of document.querySelectorAll('.sgyr-ps-head-pill, .sgyr-ps-head-miss, .sgyr-ps-card, .sgyr-ps-assignments, .sgyr-ps-compare')) el.remove();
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

  function paintReportPowerSchool() {
    const PS = SGYR.powerschool;
    if (!PS || !PS.enabled() || !psData || !psData.courses || !psData.courses.length) return;
    SGYR.appearance.setFlag('ps-primary', 'on');
    const activeTerm = activeTermFor();

    for (const entry of reportEntries) {
      const { courseEl, link, id, title, section, grade } = entry;
      const headWrap = link.parentElement;
      if (!headWrap || !courseEl.isConnected) continue;
      const match = PS.matchCourse({ id, title, section }, psData);
      if (!match) continue;

      const cur = termEntry(match, activeTerm);
      const pill = owned(h('span', {
        class: 'sgyr-ps-head-pill',
        title: PS.summaryTitle(match)
      },
        cur && cur.term ? h('span', { class: 'sgyr-ps-term' }, cur.term) : null,
        h('span', { class: 'sgyr-ps-head-val' }, cur ? cur.display : '—')));
      link.append(pill);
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
      headWrap.after(panel);
      setExpanded(link, false);
    }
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
        setExpanded(courseToggle, !table.hidden && table.style.display !== 'none' && table.offsetParent !== null);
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
      input,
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
            if (pcts.length) {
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
        const res = await PS.requestSync();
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

    const bar = owned(h('div', { class: 'sgyr-grades-bar' }, filterWrap, psGroup, blurBtn));
    anchor.before(bar);
  }

  function start() {
    const courses = SGYR.sel.qa('grades.gradebookCourse');
    if (!courses.length) {
      SGYR.sel.report('grades.gradebookCourse', SGYR.sel.get('grades.gradebookCourse'));
      return;
    }
    courseNodes = courses;
    reportEntries = [];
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
    SGYR.appearance.setFlag('grades-blur', null);
    if (psUnsub) { psUnsub(); psUnsub = null; }
    clearPowerSchoolNodes();
    refreshToolbar = null;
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
