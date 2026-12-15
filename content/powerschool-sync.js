/*
 * Redesign for Schoology — read-only PowerSchool (ps.wcasd.net) grade sync.
 *
 * Runs at document_idle on ps.wcasd.net with zero DOM or CSS edits: reads
 * #quickLookup course grades when signed in and writes them to
 * chrome.storage.local (`sgyrPowerSchool`) so Schoology pages can display
 * Schoology + PowerSchool grades side by side.
 */
(() => {
  'use strict';

  const SGYR = globalThis.SGYR;
  const PS = SGYR && SGYR.powerschool;
  if (!PS) return;

  let done = false;
  let observer = null;
  let stopTimer = 0;

  async function syncNow() {
    if (done) return true;
    if (location.pathname.includes('scores.html')) {
      const scores = PS.parseScoresDocument(document);
      if (!scores) return false;
      done = true;
      if (observer) { observer.disconnect(); observer = null; }
      clearTimeout(stopTimer);
      await PS.saveScores(location.href, scores);
      return true;
    }
    const data = PS.parseDocument(document, location.href);
    if (!data || !data.courses || !data.courses.length) return false;
    done = true;
    if (observer) { observer.disconnect(); observer = null; }
    clearTimeout(stopTimer);
    await PS.save(data);
    return true;
  }

  async function init() {
    try {
      const res = await chrome.storage.local.get('sgyrSettings');
      const s = res && res.sgyrSettings;
      if (!s || s.powerschoolSync !== true) return;
    } catch (err) {
      return;
    }

    if (await syncNow()) return;

    const target = document.getElementById('quickLookup') || document.body;
    if (!target || typeof MutationObserver === 'undefined') return;
    observer = new MutationObserver(() => { syncNow().catch(() => {}); });
    observer.observe(target, { childList: true, subtree: true });
    const timeoutMs = location.pathname.includes('scores.html') ? 12000 : 6000;
    stopTimer = setTimeout(() => {
      if (observer) { observer.disconnect(); observer = null; }
    }, timeoutMs);
  }

  init().catch(() => {});
})();
