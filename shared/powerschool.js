/*
 * Redesign for Schoology — PowerSchool (ps.wcasd.net) local cache and sync
 * client. Parsing and course matching live in shared/powerschool-parse.js.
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
  const SCORES_KEY = 'sgyrPowerSchoolScores';
  const HISTORY_KEY = 'sgyrPowerSchoolHistory';
  const {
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
  } = SGYR.psParse;

  /* Storage & sync helpers ------------------------------------------------ */

  function enabled() {
    const s = SGYR.state && SGYR.state.settings;
    return !!(s && s.powerschoolSync === true);
  }

  async function readStore(key) {
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      return SGYR.settingsStore.kv.get(key, null).catch(() => null);
    }
    try {
      const res = await root.chrome.storage.local.get(key);
      return res ? res[key] : null;
    } catch (err) {
      return null;
    }
  }

  async function writeStore(key, value) {
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      await SGYR.settingsStore.kv.set(key, value);
      return;
    }
    try {
      await root.chrome.storage.local.set({ [key]: value });
    } catch (err) { /* context gone */ }
  }

  async function load() {
    const v = await readStore(STORAGE_KEY);
    return v && Array.isArray(v.courses) ? v : null;
  }

  async function loadHistory() {
    const v = await readStore(HISTORY_KEY);
    return v && typeof v === 'object' ? v : {};
  }

  async function recordHistory(data) {
    if (!data || !Array.isArray(data.courses)) return;
    const hist = Object.assign({}, await loadHistory());
    const now = data.syncedAt || Date.now();
    let changed = false;
    for (const c of data.courses) {
      const key = String(c.id || c.name || '');
      const pct = c.current && c.current.percent !== null && Number.isFinite(c.current.percent) ? c.current.percent : null;
      const term = (c.current && c.current.term) || data.activeTerm || '';
      if (!key || pct === null) continue;
      const arr = Array.isArray(hist[key]) ? hist[key].slice() : [];
      const last = arr[arr.length - 1];
      if (last && last.term === term && last.p === pct && Math.abs(now - (last.t || 0)) < 12 * 60 * 60 * 1000) {
        continue;
      }
      arr.push({ t: now, p: pct, term });
      hist[key] = arr.slice(-60);
      changed = true;
    }
    if (changed) await writeStore(HISTORY_KEY, hist);
  }

  async function save(data) {
    if (!data || !Array.isArray(data.courses)) return;
    await writeStore(STORAGE_KEY, data);
    await recordHistory(data).catch(() => {});
  }

  async function clear() {
    await writeStore(STORAGE_KEY, null);
    await writeStore(SCORES_KEY, null);
    await writeStore(HISTORY_KEY, null);
  }

  const SCORES_VERSION = 2;

  async function loadScores(url) {
    const k = scoreCacheKey(url);
    if (!k) return null;
    const all = await readStore(SCORES_KEY);
    const entry = all && typeof all === 'object' ? all[k] : null;
    return entry && entry.v === SCORES_VERSION && Array.isArray(entry.assignments) ? entry : null;
  }

  async function saveScores(url, entry) {
    const k = scoreCacheKey(url);
    if (!k || !entry || !Array.isArray(entry.assignments)) return;
    const existing = await readStore(SCORES_KEY);
    const map = existing && typeof existing === 'object' ? Object.assign({}, existing) : {};
    map[k] = { v: SCORES_VERSION, syncedAt: entry.syncedAt || Date.now(), assignments: entry.assignments };
    const entries = Object.entries(map).sort((a, b) => (b[1].syncedAt || 0) - (a[1].syncedAt || 0)).slice(0, 30);
    await writeStore(SCORES_KEY, Object.fromEntries(entries));
  }

  /**
   * PowerSchool sync only works with ps.wcasd.net: offered on WCASD's
   * Schoology (or if you already turned it on).
   */
  function available() {
    const host = root.location ? root.location.hostname : '';
    return host === 'schoology.wcasd.net' || enabled();
  }

  /** Ask for access to PowerSchool (a small window opens). → granted */
  async function askAccess() {
    try {
      const res = await chrome.runtime.sendMessage({ type: 'sgyr:access', what: 'powerschool', ask: true });
      return !!(res && res.granted);
    } catch (err) { return false; }
  }

  let syncInflight = null;
  let lastFailAt = 0;

  /**
   * Sync the PowerSchool home page now. opts.ask (a click on Sync): without
   * access yet, ask for it (a small window) and try again once allowed.
   */
  async function requestSync(opts) {
    if (!root.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      return { ok: false, reason: 'unavailable' };
    }
    if (opts && opts.ask) {
      const res = await requestSync({ quiet: true });
      if (res.ok || res.reason !== 'no-access') return res;
      return (await askAccess()) ? requestSync() : res;
    }
    if (syncInflight) return syncInflight;
    syncInflight = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'sgyr:ps-fetch' });
        if (!res || !res.ok || !res.html) {
          lastFailAt = Date.now();
          const reason = (res && res.reason) || 'error';
          if (reason === 'signed-out' && SGYR.island && SGYR.island.psSignedOut) SGYR.island.psSignedOut();
          if (reason === 'no-access' && !(opts && opts.quiet) && SGYR.island && SGYR.island.psNoAccess) SGYR.island.psNoAccess();
          return { ok: false, reason };
        }
        const parsed = parseHtml(res.html, res.url || HOME_URL);
        if (!parsed) {
          lastFailAt = Date.now();
          if (SGYR.island && SGYR.island.psSignedOut) SGYR.island.psSignedOut();
          return { ok: false, reason: 'signed-out' };
        }
        await save(parsed);
        return { ok: true, data: parsed };
      } catch (err) {
        lastFailAt = Date.now();
        return { ok: false, reason: 'error' };
      }
    })().finally(() => { syncInflight = null; });
    return syncInflight;
  }

  async function ensureFresh(maxAgeMs = 15 * 60 * 1000) {
    if (!enabled()) return null;
    const cached = await load();
    if (cached && cached.syncedAt && Date.now() - cached.syncedAt < maxAgeMs) return cached;
    if (Date.now() - lastFailAt < 2 * 60 * 1000) return cached;
    const res = await requestSync();
    return res && res.ok ? res.data : cached;
  }

  const scoresInflight = new Map();

  async function fetchScores(url, opts) {
    const safeUrl = safePsUrl(url, HOME_URL);
    if (!safeUrl) return { ok: false, reason: 'bad-url', cached: null };
    const key = scoreCacheKey(safeUrl);
    const cached = await loadScores(safeUrl);
    if (!(opts && opts.force) && cached && cached.syncedAt && Date.now() - cached.syncedAt < 5 * 60 * 1000) {
      return { ok: true, assignments: cached.assignments, syncedAt: cached.syncedAt };
    }
    if (!root.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
      return { ok: false, reason: 'unavailable', cached };
    }
    if (scoresInflight.has(key)) return scoresInflight.get(key);
    const task = (async () => {
      try {
        const res = await chrome.runtime.sendMessage({ type: 'sgyr:ps-fetch-scores', url: safeUrl });
        if (!res || !res.ok) {
          return { ok: false, reason: (res && res.reason) || 'error', cached };
        }
        let parsed = res.xte ? parseXteAssignments(res.xte) : null;
        if (!parsed && res.html) parsed = parseScoresHtml(res.html);
        if (!parsed) {
          return { ok: false, reason: res.xteReason || 'empty', cached };
        }
        await saveScores(safeUrl, parsed);
        return { ok: true, assignments: parsed.assignments, syncedAt: parsed.syncedAt };
      } catch (err) {
        return { ok: false, reason: 'error', cached };
      }
    })().finally(() => scoresInflight.delete(key));
    scoresInflight.set(key, task);
    return task;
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
    SCORES_KEY,
    ORIGIN,
    HOME_URL,
    SIGNIN_URL,
    safePsUrl,
    parseDocument,
    parseHtml,
    parseScoresDocument,
    parseScoresHtml,
    parseXteAssignments,
    scoreCacheKey,
    matchCourse,
    enabled,
    available,
    askAccess,
    load,
    save,
    loadHistory,
    recordHistory,
    clear,
    loadScores,
    saveScores,
    fetchScores,
    ensureFresh,
    requestSync,
    summaryTitle,
    ageText,
    onChange
  });
})();
