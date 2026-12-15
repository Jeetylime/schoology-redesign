/*
 * Redesign for Schoology — searchable course materials and "Recently opened".
 *
 * Materials index (chrome.storage key sgyrMaterials)
 *  - Files, links, pages, assignments and folders listed on course
 *    Materials pages are saved as you open them (including folders you
 *    expand in place).
 *  - Once a day, the top level (and first level of folders) of each course
 *    you haven't hidden is read in the background: at most 60 same-origin
 *    requests, spaced 800 ms apart, only while the tab is visible.
 *  - Only titles, links, kinds and folder names are kept. Nothing leaves
 *    the browser; tests/quizzes are listed by title only (never opened).
 *
 * Recently opened (key sgyrRecent): the last 20 assignments, pages, files
 * and folders you opened, newest first.
 *
 * The command palette searches both (SGYR.library.items()).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.library) return;

  const INDEX_KEY = 'sgyrMaterials';
  const RECENT_KEY = 'sgyrRecent';
  const DAY = 24 * 3600 * 1000;
  const MAX_FETCHES = 60;
  const MAX_ITEMS_PER_COURSE = 400;

  let index = null; // { courses: { [id]: { at, items: [{ t, u, k, f }] } } }
  let recent = null; // [{ t, u, k, c, at }]
  let crawling = false;
  const stops = [];

  const KINDS = [
    [/material-row-folder/, 'folder'],
    [/type-assignment/, 'assignment'],
    [/type-assessment|type-quiz|type-test/, 'test'],
    [/type-discussion/, 'discussion'],
    [/type-page/, 'page'],
    [/type-document/, 'file']
  ];

  async function loadIndex() {
    if (!index) index = (await SGYR.settingsStore.kv.get(INDEX_KEY, null)) || { courses: {} };
    if (!index.courses) index.courses = {};
    return index;
  }

  async function loadRecent() {
    if (!recent) recent = (await SGYR.settingsStore.kv.get(RECENT_KEY, [])) || [];
    return recent;
  }

  /* Parsing ------------------------------------------------------------ */

  function kindOf(row) {
    const cls = row.className || '';
    for (const [re, kind] of KINDS) if (re.test(cls)) return kind;
    if (row.querySelector('.attachments-link')) return 'link';
    return 'file';
  }

  function linkOf(row) {
    const candidates = row.querySelectorAll('.folder-title a[href], .item-title a[href], .attachments-file-name a[href], .attachments-link a[href], a[href]');
    for (const a of candidates) {
      const href = a.getAttribute('href') || '';
      // Only this row's own links (not rows of a folder expanded inside it).
      if (!href || href === '#' || href.startsWith('javascript:') || a.closest('tr') !== row) continue;
      const text = a.textContent.replace(/\s+/g, ' ').trim();
      if (text) return { t: text.slice(0, 160), u: a.href };
    }
    return null;
  }

  /** Items listed in a Materials document (live page or fetched HTML). */
  function parseMaterials(doc, folderName) {
    const items = [];
    for (const row of doc.querySelectorAll('#folder-contents-table tr[class*="type-"], #folder-contents-table tr.material-row-folder')) {
      const link = linkOf(row);
      if (!link) continue;
      const parentFolder = row.parentElement && row.parentElement.closest('tr.material-row-folder');
      const parentName = parentFolder ? (linkOf(parentFolder) || {}).t : '';
      items.push({ t: link.t, u: link.u, k: kindOf(row), f: (parentName || folderName || '').slice(0, 100) });
    }
    return items;
  }

  function folderNameOf(doc) {
    const el = doc.querySelector('#center-top .folder-title, .course-material-navigator .folder-title, #center-top h1, .materials-folder-title');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  async function saveItems(courseId, items, replaceTopLevel) {
    if (!courseId || !items.length) return;
    await loadIndex();
    const entry = index.courses[courseId] || { at: 0, items: [] };
    const byUrl = new Map(replaceTopLevel ? [] : entry.items.map((i) => [i.u, i]));
    if (replaceTopLevel) for (const i of entry.items) if (i.f) byUrl.set(i.u, i);
    for (const i of items) byUrl.set(i.u, i);
    entry.items = [...byUrl.values()].slice(-MAX_ITEMS_PER_COURSE);
    if (replaceTopLevel) entry.at = Date.now();
    index.courses[courseId] = entry;
    await SGYR.settingsStore.kv.set(INDEX_KEY, index);
  }

  /* Live page ----------------------------------------------------------- */

  function courseIdOf(page) {
    if (page.type === 'course') return String(page.id || '');
    const link = document.querySelector('#center-top a[href^="/course/"], #sidebar-left a[href^="/course/"]');
    return (/\/course\/(\d+)/.exec((link && link.getAttribute('href')) || '') || [])[1] || '';
  }

  function indexLivePage(page) {
    if (page.type !== 'course' || page.sub !== 'materials') return;
    const table = document.getElementById('folder-contents-table');
    if (!table) return;
    const id = courseIdOf(page);
    const inFolder = /[?&]f=\d+/.test(location.search);
    const run = () => saveItems(id, parseMaterials(document, inFolder ? folderNameOf(document) : ''), !inFolder);
    const idle = globalThis.requestIdleCallback || ((fn) => setTimeout(fn, 400));
    const initial = idle(() => { if (SGYR.state.active) run(); }, { timeout: 2000 });
    stops.push(() => (globalThis.cancelIdleCallback || clearTimeout)(initial));
    // Folders expanded in place add rows later.
    stops.push(SGYR.observer.watch(table, { childList: true, subtree: true }, run, { debounce: 800 }));
  }

  async function recordRecent(page) {
    const kinds = { assignment: 'assignment', material: 'page' };
    let kind = kinds[page.type];
    if (!kind && page.type === 'course' && page.sub === 'materials' && /[?&]f=\d+/.test(location.search)) kind = 'folder';
    if (!kind) return;
    // The tab title is the item's own name; the page heading also holds
    // hidden helper text ("0 lesson plans").
    const fromTitle = document.title.replace(/\s*\|\s*Schoology\s*$/, '');
    const title = ((kind === 'folder' ? folderNameOf(document) : '') || fromTitle).replace(/\s+/g, ' ').trim();
    if (!title) return;
    const id = courseIdOf(page);
    const course = id ? SGYR.destinations.course(id) : null;
    await loadRecent();
    const url = location.pathname + location.search;
    recent = [{ t: title.slice(0, 160), u: url, k: kind, c: course ? SGYR.courseNames.simplify(course.title).name : '', at: Date.now() }]
      .concat(recent.filter((r) => r.u !== url))
      .slice(0, 20);
    await SGYR.settingsStore.kv.set(RECENT_KEY, recent);
  }

  /* Background crawl ------------------------------------------------------ */

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  const idleWait = () => new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(r, { timeout: 3000 }) : setTimeout(r, 50)));

  async function fetchDoc(url) {
    const response = await fetch(url, { credentials: 'same-origin', redirect: 'follow' });
    if (!response.ok || new URL(response.url).origin !== location.origin) return null;
    const html = await response.text();
    await idleWait();
    return new DOMParser().parseFromString(html, 'text/html');
  }

  async function crawl() {
    if (crawling || !SGYR.state.active) return;
    crawling = true;
    try {
      await loadIndex();
      const dir = SGYR.destinations.snapshot() || (await SGYR.destinations.load());
      const seen = new Set();
      const courses = (dir.courses || []).filter((c) => {
        if (SGYR.courseNames.isHidden(c.id) || seen.has(c.id)) return false;
        seen.add(c.id);
        return !index.courses[c.id] || Date.now() - index.courses[c.id].at > DAY;
      });
      let budget = MAX_FETCHES;
      for (const course of courses) {
        if (budget <= 0 || !SGYR.state.active) break;
        if (document.visibilityState !== 'visible') await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
        const doc = await fetchDoc('/course/' + course.id + '/materials').catch(() => null);
        budget -= 1;
        if (!doc) continue;
        const top = parseMaterials(doc, '');
        // A course with materials but no table means the page layout changed.
        const hasTable = !!doc.getElementById('folder-contents-table') || !!doc.querySelector(SGYR.sel.get('courses.materials'));
        SGYR.reads.note('materials', hasTable, top.length, hasTable ? '' : 'No materials list on a course page');
        const nested = [];
        for (const folder of top.filter((i) => i.k === 'folder').slice(0, 8)) {
          if (budget <= 0) break;
          await wait(800);
          const sub = await fetchDoc(folder.u).catch(() => null);
          budget -= 1;
          if (sub) nested.push(...parseMaterials(sub, folder.t));
        }
        await saveItems(String(course.id), top.concat(nested), true);
        await wait(800);
      }
    } catch (err) {
      SGYR.log.debug('materials crawl stopped', err);
    } finally {
      crawling = false;
    }
  }

  /* Palette -------------------------------------------------------------- */

  /** { materials: [...], recent: [...] } for the command palette. */
  async function items() {
    await Promise.all([loadIndex(), loadRecent()]);
    const dir = SGYR.destinations.snapshot();
    const names = new Map((dir ? dir.courses : []).map((c) => [String(c.id), SGYR.courseNames.simplify(c.title).name]));
    const materials = [];
    for (const [id, entry] of Object.entries(index.courses)) {
      if (SGYR.courseNames.isHidden(id)) continue;
      for (const i of entry.items) materials.push({ title: i.t, url: i.u, kind: i.k, folder: i.f, course: names.get(id) || '', courseId: id });
    }
    return { materials, recent: recent.slice() };
  }

  /* Lifecycle ------------------------------------------------------------- */

  function start(page) {
    SGYR.safe('library: index page', () => indexLivePage(page));
    const record = () => SGYR.safe('library: recent', () => recordRecent(page));
    if (SGYR.destinations.snapshot()) record();
    else SGYR.destinations.load().then(record, record);
    // Background refresh when the page is idle.
    const idle = globalThis.requestIdleCallback || ((fn) => setTimeout(fn, 4000));
    // Lite profile: no background crawl; a course is read when you open it
    // (and Today's Current class reads its own on demand).
    const handle = SGYR.lite() ? 0 : idle(() => crawl(), { timeout: 15000 });
    stops.push(() => (globalThis.cancelIdleCallback || clearTimeout)(handle));
  }

  function stop() {
    while (stops.length) SGYR.safe('library stop', stops.pop());
  }

  /**
   * One course's top-level materials now, when the background index hasn't
   * reached it yet (Today's Current class). Read once per page per course.
   */
  const courseReads = new Map();
  function courseMaterials(courseId) {
    const id = String(courseId);
    if (!courseReads.has(id)) {
      courseReads.set(id, (async () => {
        await loadIndex();
        if (index.courses[id] && index.courses[id].items.length) return;
        const doc = await fetchDoc('/course/' + id + '/materials').catch(() => null);
        if (doc) await saveItems(id, parseMaterials(doc, ''), true);
      })().then(items));
    }
    return courseReads.get(id);
  }

  SGYR.library = Object.freeze({ items, crawl, parseMaterials, courseMaterials });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'library',
    match: (p) => p.type !== 'excluded',
    start,
    stop
  });
})();
