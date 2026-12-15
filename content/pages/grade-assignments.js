/*
 * Redesign for Schoology — PowerSchool assignment list for the Grades page:
 * filters, sorting, the what-if simulator, Grade Insights and the per-course
 * panel with its term chips and "Show Schoology gradebook" toggle.
 *
 * content/pages/grades.js owns the page state and passes it in through
 * SGYR.gradeAssignments.configure({ activeTermFor, termEntry, onFilter }).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.gradeAssignments) return;
  const { h, owned, icon } = SGYR.dom;
  const { flagLabel, parseScorePair, sortSimRows, computeWhatIf, computeCategoryBreakdown, computeCumulativeTrend, solveTargetScore, buildSparklineSvg } = SGYR.gradeMath;

  let ctx = {
    activeTermFor: () => '',
    termEntry: () => null,
    onFilter: null
  };

  function renderAssignmentRows(listEl, assignments, ctxInfo) {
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
    let insightsOn = false;
    const insightsWrap = h('div', { class: 'sgyr-ps-insights', hidden: true });
    const insightsBtn = h('button', {
      type: 'button',
      class: 'sgyr-ps-insights-btn',
      'aria-pressed': 'false',
      on: { click: () => {
        insightsOn = !insightsOn;
        insightsBtn.setAttribute('aria-pressed', String(insightsOn));
        insightsWrap.hidden = !insightsOn;
        if (insightsOn && !insightsWrap.dataset.built) {
          insightsWrap.dataset.built = '1';
          paintInsights();
        }
      } }
    }, 'Insights');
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
    const subbarActions = h('div', { class: 'sgyr-ps-subbar-actions' }, insightsBtn, whatIfBtn);
    const subbar = h('div', { class: 'sgyr-ps-subbar' }, filtersWrap, subbarActions);

    function paintInsights() {
      const cats = computeCategoryBreakdown(assignments);
      const traj = computeCumulativeTrend(assignments);

      // 1. Trend card
      const trendSub = h('span', { class: 'sgyr-ps-icard-sub' }, 'Assignment trajectory');
      const trendBody = h('div', { class: 'sgyr-ps-trend-body' });
      const paintTrendPts = (pts, label) => {
        trendSub.textContent = label;
        if (!pts || !pts.length) {
          trendBody.replaceChildren(h('p', { class: 'sgyr-ps-empty-sm' }, 'Not enough graded points yet.'));
          return;
        }
        const first = pts[0].p;
        const last = pts[pts.length - 1].p;
        const diff = Math.round((last - first) * 10) / 10;
        const deltaTxt = pts.length > 1 ? (diff > 0 ? '+' + diff + ' pts' : diff + ' pts') : 'Current';
        trendBody.replaceChildren(
          buildSparklineSvg(pts),
          h('div', { class: 'sgyr-ps-trend-meta' },
            h('span', { class: 'sgyr-ps-insights-val' }, (pts.length > 1 ? first + '% → ' : '') + last + '%'),
            h('span', { class: 'sgyr-ps-whatif-delta' + (diff > 0 ? ' is-up' : diff < 0 ? ' is-down' : '') }, deltaTxt)));
      };
      paintTrendPts(traj, 'Assignment trajectory');
      if (SGYR.powerschool && SGYR.powerschool.loadHistory && ctxInfo && ctxInfo.courseKey) {
        SGYR.powerschool.loadHistory().then((hist) => {
          if (!insightsWrap.isConnected) return;
          const allPts = (hist && hist[ctxInfo.courseKey]) || [];
          const termPts = ctxInfo.term ? allPts.filter((p) => !p.term || p.term === ctxInfo.term) : allPts;
          if (termPts.length >= 2) paintTrendPts(termPts, 'Sync history (' + termPts.length + ')');
        }).catch(() => {});
      }
      const trendCard = h('section', { class: 'sgyr-ps-icard' },
        h('div', { class: 'sgyr-ps-icard-head' }, h('h4', { class: 'sgyr-ps-icard-title' }, 'Grade Trend'), trendSub),
        trendBody);

      // 2. Category Breakdown card
      const catBody = cats.length
        ? h('ul', { class: 'sgyr-ps-cat-list' }, cats.map((c) => h('li', { class: 'sgyr-ps-cat-row' },
          h('div', { class: 'sgyr-ps-cat-top' },
            h('span', { class: 'sgyr-ps-cat-name' }, c.name),
            h('span', { class: 'sgyr-ps-insights-val sgyr-ps-cat-pct' }, c.pct + '% (' + c.earned + '/' + c.max + ')')),
          h('div', { class: 'sgyr-ps-cat-bar' },
            h('div', { class: 'sgyr-ps-cat-fill', style: 'width:' + Math.min(100, Math.max(0, c.pct)) + '%' })))))
        : h('p', { class: 'sgyr-ps-empty-sm' }, 'No graded category points yet.');
      const catCard = h('section', { class: 'sgyr-ps-icard' },
        h('div', { class: 'sgyr-ps-icard-head' }, h('h4', { class: 'sgyr-ps-icard-title' }, 'Categories'), h('span', { class: 'sgyr-ps-icard-sub' }, 'Lowest first')),
        catBody);

      // 3. Goal Solver card
      let targetPct = baseline.pct !== null && baseline.pct < 90 ? 90 : 93;
      let nextMax = 50;
      const targetIn = h('input', {
        type: 'number', step: 'any', min: '0', max: '120', class: 'sgyr-ps-wi-num',
        value: String(targetPct), 'aria-label': 'Target percentage'
      });
      const nextIn = h('input', {
        type: 'number', step: 'any', min: '1', class: 'sgyr-ps-wi-num',
        value: String(nextMax), 'aria-label': 'Next assignment max points'
      });
      const goalOut = h('p', { class: 'sgyr-ps-goal-result' });
      const paintGoal = () => {
        if (baseline.max <= 0) {
          goalOut.className = 'sgyr-ps-goal-result';
          goalOut.textContent = 'Need graded points in this course first.';
          return;
        }
        const sol = solveTargetScore(baseline.earned, baseline.max, targetPct, nextMax);
        if (!sol) {
          goalOut.className = 'sgyr-ps-goal-result';
          goalOut.textContent = 'Enter a valid target % and assignment points.';
          return;
        }
        if (sol.status === 'already') {
          goalOut.className = 'sgyr-ps-goal-result is-ok';
          goalOut.textContent = 'Already above ' + targetPct + '% even with 0/' + nextMax + '.';
        } else if (sol.status === 'impossible') {
          goalOut.className = 'sgyr-ps-goal-result is-hard';
          goalOut.textContent = 'Need ' + sol.needed + '/' + nextMax + ' (' + sol.pctNeeded + '%) — needs >100% on a ' + nextMax + '-pt item.';
        } else {
          goalOut.className = 'sgyr-ps-goal-result is-ok';
          goalOut.textContent = 'Need ' + sol.needed + '/' + nextMax + ' (' + sol.pctNeeded + '%) on next assignment.';
        }
      };
      targetIn.addEventListener('input', () => { targetPct = Number(targetIn.value); paintGoal(); });
      nextIn.addEventListener('input', () => { nextMax = Number(nextIn.value); paintGoal(); });
      const presets = [[93, '93% A'], [90, '90% A-'], [87, '87% B+'], [83, '83% B'], [80, '80% B-']];
      const goalCard = h('section', { class: 'sgyr-ps-icard' },
        h('div', { class: 'sgyr-ps-icard-head' }, h('h4', { class: 'sgyr-ps-icard-title' }, 'What Do I Need?'), h('span', { class: 'sgyr-ps-icard-sub' }, 'Points estimate')),
        h('div', { class: 'sgyr-ps-goal-presets' }, presets.map(([pct, label]) => h('button', {
          type: 'button',
          class: 'sgyr-ps-fchip',
          on: { click: () => { targetPct = pct; targetIn.value = String(pct); paintGoal(); } }
        }, label))),
        h('div', { class: 'sgyr-ps-goal-row' },
          h('label', null, 'Target % ', targetIn),
          h('label', null, 'Out of ', nextIn)),
        goalOut);
      paintGoal();

      insightsWrap.replaceChildren(h('div', { class: 'sgyr-ps-insights-grid' }, trendCard, catCard, goalCard));
    }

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
      if (ctx.onFilter) ctx.onFilter();
    }

    paintHead();
    paintFilterChips();
    paintTable();
    listEl.replaceChildren(subbar, insightsWrap, whatIfBar, tableWrap);
  }

  /** Build PowerSchool assignments panel + "Show Schoology gradebook" toggle. */
  function buildAssignmentsPanel(courseEl, match, termInit, sgyGrade, openAtStart, onAssignmentsLoaded) {
    const PS = SGYR.powerschool;
    let localTerm = termInit || (match.current && match.current.term) || ctx.activeTermFor();
    let shownSig = '';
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
      const entry = ctx.termEntry(match, term);
      if (entry && entry.url) {
        psLink.href = PS.safePsUrl ? (PS.safePsUrl(entry.url) || PS.HOME_URL) : PS.HOME_URL;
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

      const ctxInfo = { courseKey: String(match.id || match.name || ''), term };
      // Rebuilding the list resets its filter, sort and what-if edits: only
      // when the assignments actually changed (the saved copy and the fresh
      // read are usually identical).
      const show = (assignments) => {
        const sig = term + '\n' + JSON.stringify(assignments);
        if (sig === shownSig && listEl.firstChild) return;
        shownSig = sig;
        renderAssignmentRows(listEl, assignments, ctxInfo);
        if (onAssignmentsLoaded) onAssignmentsLoaded(term, assignments);
      };
      const cached = await PS.loadScores(entry.url);
      if (localTerm !== term || !panel.isConnected) return;
      if (cached && cached.assignments) {
        show(cached.assignments);
      } else {
        shownSig = '';
        listEl.replaceChildren(h('p', { class: 'sgyr-ps-loading' }, 'Loading PowerSchool assignments…'));
      }

      const res = await PS.fetchScores(entry.url, fetchOpts);
      if (localTerm !== term || !panel.isConnected) return;
      if (res.ok) {
        show(res.assignments);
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

  SGYR.gradeAssignments = Object.freeze({
    configure(next) { ctx = Object.assign({}, ctx, next); },
    renderAssignmentRows,
    buildAssignmentsPanel
  });
})();
