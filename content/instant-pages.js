/*
 * Redesign for Schoology — instant pages (Home, courses, Grades, Calendar…).
 *
 * Schoology's server takes most of a second (often more) to send a course
 * page, and the page stays hidden until the redesign has built it. To fill
 * that wait, the finished page is saved once per visit and shown again the
 * next time that page loads, until the real page is ready:
 *
 *   capture  After the page is built and the browser is idle, and only if you
 *            haven't touched or scrolled it yet, the built #body is copied
 *            (no scripts, frames or media; event attributes stripped) to
 *            chrome.storage.local as 'sgyrSnap:<path>'. Up to MAX_PAGES pages,
 *            each at most MAX_BYTES, kept for MAX_AGE.
 *   show     At document_start the saved copy is read in parallel with
 *            settings. Once <body> exists it is placed after <body> (so the
 *            real elements always come first for getElementById) as an inert,
 *            aria-hidden layer that copies <body>'s classes, so every style
 *            rule lays it out exactly like the real page.
 *   remove   At DOMContentLoaded, before any page script or module runs, and
 *            in any case when the page is revealed or the redesign stands
 *            down. The real page replaces it in the same frame.
 *
 * Only shown when the window width and every appearance setting match the
 * moment it was saved, so it is never a different look from the real page.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.instant) return;

  const PREFIX = 'sgyrSnap:';
  const INDEX_KEY = 'sgyrSnapIndex';
  const MAX_PAGES = 24;
  const MAX_BYTES = 450 * 1024;
  // All saved pages together stay under this, well inside the browser's
  // 10 MB storage for the extension (the oldest go first).
  const BUDGET = 5 * 1024 * 1024;
  const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
  // A copy this recent is reused as is (see capture()).
  const FRESH_MS = 15 * 60 * 1000;
  const WIDTH_SLACK = 24;
  const LAYER_ID = 'sgyr-snapshot';
  const DROP = /^(SCRIPT|NOSCRIPT|IFRAME|FRAME|OBJECT|EMBED|TEMPLATE|LINK|META|BASE|STYLE|VIDEO|AUDIO|CANVAS|DIALOG)$/;

  let layer = null;
  let flagsSet = [];        // page markers set for the copy (removed with it)
  let captureStop = null;
  let shownAt = 0;       // when the copy shown on this load was saved
  let announced = false;

  /** Pop-out beside the account menu (respects the Pop-outs setting). */
  function popout(item) {
    if (SGYR.island && SGYR.island.show) SGYR.safe('instant pop-out', () => SGYR.island.show(Object.assign({ tone: 'accent', duration: 3200 }, item)));
  }

  function ago(at) {
    const min = Math.round((Date.now() - at) / 60000);
    if (min < 1) return 'just now';
    if (min < 60) return min + ' min ago';
    const hours = Math.round(min / 60);
    if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
    const days = Math.round(hours / 24);
    return days + (days === 1 ? ' day ago' : ' days ago');
  }

  function area() {
    try { return chrome.storage.local; } catch (err) { return null; }
  }

  const keyFor = (loc) => PREFIX + loc.pathname + loc.search;

  /** Pages a copy is kept for: Schoology's everyday pages (not search, settings or tests). */
  const TYPES = new Set(['home', 'course', 'course-list', 'assignment', 'material', 'grades', 'calendar', 'messages', 'groups', 'resources']);
  const eligible = (page) => !!page && TYPES.has(page.type);

  /* Show ------------------------------------------------------------------- */

  function whenBody(fn) {
    if (document.body) { fn(); return; }
    const html = document.documentElement;
    if (!html) return;
    const mo = new MutationObserver(() => {
      if (!document.body) return;
      mo.disconnect();
      fn();
    });
    mo.observe(html, { childList: true });
  }

  /** Inert copy of saved markup: no scripts, handlers, script URLs or focus. */
  function build(html) {
    const doc = new DOMParser().parseFromString('<!doctype html><body>' + html, 'text/html');
    const root = doc.body.firstElementChild;
    if (!root) return null;
    for (const el of Array.from(doc.body.querySelectorAll('*'))) {
      if (DROP.test(el.tagName.toUpperCase())) { el.remove(); continue; }
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'autofocus' || name === 'srcdoc' || name === 'formaction' || name === 'action' || /^\s*(javascript|vbscript):/i.test(attr.value)) {
          el.removeAttribute(attr.name);
        }
      }
    }
    return document.adoptNode(root);
  }

  /**
   * document_start: start reading the saved copy for this page. It appears
   * only while the page is still hidden and the look matches.
   */
  function early(page) {
    if (!eligible(page) || !area()) return;
    const key = keyFor(location);
    const read = area().get(key).then((r) => r && r[key]).catch(() => null);
    // Removed before any page script or module runs at DOMContentLoaded.
    document.addEventListener('DOMContentLoaded', remove, { once: true, capture: true });
    read.then((snap) => {
      if (!snap || typeof snap.html !== 'string' || document.readyState !== 'loading') return;
      if (Date.now() - (snap.at || 0) > MAX_AGE) return;
      if (Math.abs((snap.width || 0) - window.innerWidth) > WIDTH_SLACK) return;
      whenBody(() => SGYR.safe('instant page', () => show(snap)));
    });
  }

  function show(snap) {
    const html = document.documentElement;
    if (layer || document.readyState !== 'loading') return;
    if (!html.classList.contains(SGYR.appearance.ROOT_CLASS) || html.hasAttribute('data-sgyr-shown')) return;
    const settings = SGYR.state.settings;
    if (settings && (!settings.enabled || !settings.instantPages)) return;
    if (snap.look !== SGYR.appearance.signature()) return;
    const content = build(snap.html);
    if (!content) return;
    layer = document.createElement('div');
    layer.id = LAYER_ID;
    layer.className = typeof snap.bodyClass === 'string' ? snap.bodyClass : '';
    layer.setAttribute('inert', '');
    layer.setAttribute('aria-hidden', 'true');
    layer.setAttribute('data-sgyr-owned', '');
    layer.append(content);
    html.setAttribute('data-sgyr-snap', '');
    // The page-state markers the page had when saved (e.g. Home's original
    // To-Do panel hidden), set only while the copy shows.
    flagsSet = [];
    for (const [name, value] of Object.entries(snap.flags || {})) {
      if (!/^data-sgyr-[a-z-]{1,40}$/.test(name) || html.hasAttribute(name) || typeof value !== 'string' || value.length > 40) continue;
      html.setAttribute(name, value);
      flagsSet.push(name);
    }
    html.append(layer);
    shownAt = snap.at || Date.now();
    mark('sgyr:instant-shown');
  }

  // Timeline marks, for checking when the saved copy appeared and left.
  function mark(name) {
    try { performance.mark(name); } catch (err) { /* not supported */ }
  }

  function remove() {
    const html = document.documentElement;
    if (html) {
      html.removeAttribute('data-sgyr-snap');
      for (const name of flagsSet) html.removeAttribute(name);
    }
    flagsSet = [];
    if (layer) { layer.remove(); layer = null; mark('sgyr:instant-removed'); }
  }

  /* Capture ---------------------------------------------------------------- */

  /** Simple 32-bit hash, so an unchanged page isn't written again. */
  function hash(text) {
    let h = 5381;
    for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + ':' + text.length;
  }

  function serialize() {
    const src = document.getElementById('body');
    if (!src) return '';
    const clone = src.cloneNode(true);
    const live = [src].concat(Array.from(src.querySelectorAll('*')));
    const copy = [clone].concat(Array.from(clone.querySelectorAll('*')));
    if (live.length !== copy.length) return '';
    const drop = [];
    for (let i = 1; i < live.length; i += 1) {
      const el = live[i];
      if (DROP.test(el.tagName.toUpperCase())) { drop.push(copy[i]); continue; }
      // Large hidden blocks (closed menus and dropdowns) aren't needed; small
      // hidden bits stay, since style rules can depend on them (:has()).
      if (el.childElementCount > 3 && getComputedStyle(el).display === 'none') drop.push(copy[i]);
    }
    for (const node of drop) node.remove();
    for (const el of [clone].concat(Array.from(clone.querySelectorAll('*')))) {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        if (name.startsWith('on') || name === 'autofocus' || name === 'srcdoc' || /^\s*javascript:/i.test(attr.value)) el.removeAttribute(attr.name);
      }
    }
    return clone.outerHTML;
  }

  // Markers that are about this moment, not the page's layout.
  const SKIP_FLAGS = new Set(['data-sgyr-shown', 'data-sgyr-snap', 'data-sgyr-ready', 'data-sgyr-settings', 'data-sgyr-today', 'data-sgyr-harvest', 'data-sgyr-fold-open', 'data-sgyr-focus-mode']);

  /** The page's own data-sgyr-* markers (appearance ones are restored separately). */
  function pageFlags() {
    const out = {};
    for (const attr of Array.from(document.documentElement.attributes)) {
      if (!attr.name.startsWith('data-sgyr-') || SKIP_FLAGS.has(attr.name)) continue;
      out[attr.name] = attr.value;
    }
    return out;
  }

  async function capture() {
    const local = area();
    if (!local || window.scrollY !== 0 || document.hidden) return;
    const html = document.documentElement;
    if (!html.hasAttribute('data-sgyr-shown') || html.getAttribute('data-sgyr-today') === 'open') return;
    if (document.querySelector('dialog[open]')) return;
    const key = keyFor(location);
    const index = await local.get(INDEX_KEY).then((r) => (Array.isArray(r && r[INDEX_KEY]) ? r[INDEX_KEY] : [])).catch(() => []);
    const now = Date.now();
    const prev = index.find((e) => e && e.k === key);
    // Saved in the last few minutes: skip turning the whole page into text
    // (~40 ms on Home) just to find it hasn't changed.
    if (prev && now - prev.at < FRESH_MS) return;
    // Back to an idle moment for the heavy part (the storage read was async).
    await new Promise((resolve) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(resolve, { timeout: 3000 }) : setTimeout(resolve, 50)));
    if (document.hidden || window.scrollY !== 0) return;
    const markup = SGYR.safe('instant: serialize', serialize);
    if (!markup || markup.length > MAX_BYTES) return;
    const sum = hash(markup + '\u0000' + document.body.className + '\u0000' + SGYR.appearance.signature() + '\u0000' + window.innerWidth);
    // Unchanged and recent: no write (every write reaches all open tabs).
    if (prev && prev.h === sum && now - prev.at < MAX_AGE / 3) return;
    const next = index.filter((e) => e && e.k !== key && now - e.at < MAX_AGE);
    next.unshift({ k: key, at: now, h: sum, n: markup.length });
    const evicted = next.splice(MAX_PAGES).map((e) => e.k);
    // Over the size budget: drop the oldest until it fits.
    let total = next.reduce((sum2, e) => sum2 + (e.n || 60 * 1024), 0);
    while (total > BUDGET && next.length > 1) {
      const old = next.pop();
      total -= old.n || 60 * 1024;
      evicted.push(old.k);
    }
    const stale = index.filter((e) => e && e.k !== key && now - e.at >= MAX_AGE).map((e) => e.k);
    const updated = !!prev;
    await local.set({
      [key]: { v: 1, at: now, html: markup, bodyClass: document.body.className, width: window.innerWidth, look: SGYR.appearance.signature(), flags: pageFlags() },
      [INDEX_KEY]: next
    });
    const gone = evicted.concat(stale);
    if (gone.length) await local.remove(gone);
    // One pop-out per visit: a page that just opened from its copy already
    // said so, so a refreshed copy is saved quietly.
    if (!shownAt) {
      popout(updated
        ? { id: 'instant-saved', icon: 'download', text: 'Saved copy updated', sub: 'This page will open instantly next time' }
        : { id: 'instant-saved', icon: 'download', text: 'Page saved on this device', sub: 'It will open instantly next time' });
    }
  }

  /** Remove every saved page (setting switched off, redesign turned off). */
  async function clearAll() {
    const local = area();
    if (!local) return;
    // Every saved page is listed in the index (evicted ones are removed).
    const index = await local.get(INDEX_KEY).then((r) => r && r[INDEX_KEY]).catch(() => null);
    if (!Array.isArray(index)) return;
    const keys = index.map((e) => e && e.k).filter((k) => typeof k === 'string' && k.startsWith(PREFIX));
    await local.remove(keys.concat(INDEX_KEY)).catch(() => {});
  }

  /* Page module: capture once the page is built and untouched ------------- */

  function start(page) {
    const settings = SGYR.state.settings;
    if (!settings || !settings.instantPages || !eligible(page)) return;
    if (shownAt && !announced) {
      announced = true;
      popout({ id: 'instant-loaded', icon: 'sparkle', text: 'Loaded instantly', sub: 'From your saved copy · ' + ago(shownAt) });
    }
    let cancelled = false;
    const touched = () => { cancelled = true; };
    const opts = { capture: true, passive: true, once: true };
    const events = ['pointerdown', 'keydown', 'wheel', 'scroll', 'touchstart'];
    for (const type of events) window.addEventListener(type, touched, opts);
    // Give Schoology's own scripts time to finish, then wait for idle.
    let cancelIdle = () => {};
    const timer = setTimeout(() => {
      cancelIdle = SGYR.idle(() => {
        if (cancelled) return;
        capture().catch((err) => SGYR.log.debug('Instant page not saved', err));
      }, 3000, 'save instant copy');
    }, 1500);
    captureStop = () => {
      clearTimeout(timer);
      cancelIdle();
      for (const type of events) window.removeEventListener(type, touched, opts);
    };
  }

  function stop() {
    if (captureStop) { captureStop(); captureStop = null; }
  }

  (SGYR.pages = SGYR.pages || []).push({ id: 'instant-pages', match: eligible, start, stop });

  SGYR.instant = Object.freeze({ early, remove, clearAll });
})();
