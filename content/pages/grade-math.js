/*
 * Redesign for Schoology — grade maths for the Grades page: score parsing,
 * percent → GPA, what-if totals, category breakdowns, cumulative trend,
 * the goal solver and the sparkline SVG. Pure functions, no DOM state;
 * used by content/pages/grade-assignments.js and content/pages/grades.js.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.gradeMath) return;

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

  function computeCategoryBreakdown(assignments) {
    const groups = new Map();
    for (const a of assignments || []) {
      if (a.flags && a.flags.includes('exempt')) continue;
      const { earned, max } = parseScorePair(a.score);
      if (earned === null || !Number.isFinite(earned) || max === null || !Number.isFinite(max) || max <= 0) continue;
      const name = String(a.category || '').trim() || 'General';
      if (!groups.has(name)) groups.set(name, { name, earned: 0, max: 0, count: 0 });
      const g = groups.get(name);
      g.earned += earned;
      g.max += max;
      g.count += 1;
    }
    return Array.from(groups.values())
      .map((g) => ({
        name: g.name,
        earned: Math.round(g.earned * 100) / 100,
        max: Math.round(g.max * 100) / 100,
        pct: Math.round((g.earned / g.max) * 1000) / 10,
        count: g.count
      }))
      .sort((a, b) => a.pct - b.pct);
  }

  function computeCumulativeTrend(assignments) {
    const chrono = (assignments || []).slice().reverse();
    let earned = 0;
    let max = 0;
    const pts = [];
    for (const a of chrono) {
      if (a.flags && a.flags.includes('exempt')) continue;
      const pair = parseScorePair(a.score);
      if (pair.earned === null || !Number.isFinite(pair.earned) || pair.max === null || !Number.isFinite(pair.max) || pair.max <= 0) continue;
      earned += pair.earned;
      max += pair.max;
      pts.push({ label: a.dueDate || a.title || '', p: Math.round((earned / max) * 1000) / 10 });
    }
    return pts;
  }

  function solveTargetScore(earned, max, targetPct, nextMax) {
    if (!Number.isFinite(earned) || !Number.isFinite(max) || !Number.isFinite(targetPct) || !Number.isFinite(nextMax) || nextMax <= 0) {
      return null;
    }
    const needed = Math.round(((targetPct / 100) * (max + nextMax) - earned) * 10) / 10;
    const pctNeeded = Math.round((needed / nextMax) * 1000) / 10;
    const status = needed > nextMax ? 'impossible' : needed <= 0 ? 'already' : 'reachable';
    return { needed, pctNeeded, status };
  }

  function buildSparklineSvg(points) {
    const NS = 'http://www.w3.org/2000/svg';
    const W = 240;
    const H = 64;
    const PAD = 6;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('class', 'sgyr-ps-spark');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Grade trend chart');

    const vals = points.map((pt) => pt.p);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = Math.max(4, maxV - minV);
    const lo = Math.max(0, minV - span * 0.15);
    const hi = maxV + span * 0.15;
    const coords = points.map((pt, i) => {
      const x = points.length === 1 ? W / 2 : PAD + (i / (points.length - 1)) * (W - PAD * 2);
      const y = PAD + (1 - (pt.p - lo) / Math.max(1, hi - lo)) * (H - PAD * 2);
      return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
    });

    const area = document.createElementNS(NS, 'polygon');
    const firstX = coords[0][0];
    const lastX = coords[coords.length - 1][0];
    area.setAttribute('class', 'sgyr-ps-spark-area');
    area.setAttribute('points', coords.map((c) => c[0] + ',' + c[1]).join(' ') + ' ' + lastX + ',' + (H - 2) + ' ' + firstX + ',' + (H - 2));
    svg.appendChild(area);

    const line = document.createElementNS(NS, 'polyline');
    line.setAttribute('class', 'sgyr-ps-spark-line');
    line.setAttribute('points', coords.map((c) => c[0] + ',' + c[1]).join(' '));
    svg.appendChild(line);

    const dot = document.createElementNS(NS, 'circle');
    dot.setAttribute('class', 'sgyr-ps-spark-dot');
    dot.setAttribute('cx', String(lastX));
    dot.setAttribute('cy', String(coords[coords.length - 1][1]));
    dot.setAttribute('r', '3.5');
    svg.appendChild(dot);

    return svg;
  }

  SGYR.gradeMath = Object.freeze({
    flagLabel,
    parseScorePair,
    percentToGpa,
    rowPercentValue,
    sortSimRows,
    computeWhatIf,
    computeCategoryBreakdown,
    computeCumulativeTrend,
    solveTargetScore,
    buildSparklineSvg
  });
})();
