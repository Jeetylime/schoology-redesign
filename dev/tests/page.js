/* Browser runner for dev/tests/specs.js (see index.html). */
(() => {
  'use strict';
  const list = document.getElementById('results');
  let pass = 0;
  let fail = 0;
  for (const spec of globalThis.SGYR_TESTS || []) {
    const problems = [];
    const t = {
      eq(actual, expected, label) { if (actual !== expected) problems.push((label || 'value') + ': expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual)); },
      ok(value, label) { if (!value) problems.push((label || 'check') + ' failed'); }
    };
    try { spec.fn(t); } catch (err) { problems.push('threw: ' + (err && err.message || err)); }
    const li = document.createElement('li');
    li.className = problems.length ? 'fail' : 'pass';
    li.textContent = (problems.length ? '✗ ' : '✓ ') + spec.name + (spec.dom ? ' (browser)' : '');
    for (const p of problems) { const d = document.createElement('div'); d.className = 'why'; d.textContent = p; li.append(d); }
    list.append(li);
    if (problems.length) fail += 1; else pass += 1;
  }
  const summary = document.getElementById('summary');
  summary.textContent = pass + ' passed, ' + fail + ' failed';
  summary.className = fail ? 'fail' : 'pass';
  document.documentElement.dataset.result = fail ? 'fail' : 'pass';
})();
