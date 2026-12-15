/*
 * Redesign for Schoology — dark mode inside frames.
 *
 *  - Rich-text editors (TinyMCE 3: comments, messages, discussion replies,
 *    the submission box's Create tab) type into a page of their own, which
 *    our stylesheets can't reach. In dark mode it gets a small <style> with
 *    the theme's colours (display only: it isn't part of what you submit).
 *  - External tools (Google Assignments and other LTI apps) are other
 *    sites. styles/schoology-components.css inverts the frame in dark mode;
 *    a switch above it turns that off for a tool that looks wrong
 *    (remembered per tool, kv 'sgyrToolLight').
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.editorDark) return;

  const { h, owned, patchAttr, restoreAttr } = SGYR.dom;
  const STYLE_ID = 'sgyr-editor-dark';
  const LIGHT_KEY = 'sgyrToolLight';
  const EDITOR_FRAMES = '.mceEditor iframe, iframe.mceIframe, iframe[id$="_ifr"]';

  let bodyObserver = null;
  let timers = [];
  let toolBar = null;
  let lightTools = null;

  const dark = () => document.documentElement.getAttribute('data-sgyr-scheme') === 'dark';
  const token = (name, fallback) => (getComputedStyle(document.documentElement).getPropertyValue(name) || '').trim() || fallback;

  /* Editors -------------------------------------------------------------- */

  function css() {
    const surface = token('--sgyr-surface', '#161920');
    const text = token('--sgyr-text', '#e8eaee');
    const muted = token('--sgyr-text-muted', '#9a9fa8');
    const link = token('--sgyr-accent-text', token('--sgyr-accent', '#8ab4f8'));
    return 'html,body.mceContentBody{background:' + surface + ' !important;color:' + text + ' !important;}'
      + 'body.mceContentBody a{color:' + link + ' !important;}'
      + 'body.mceContentBody ::placeholder{color:' + muted + ';}'
      + 'body.mceContentBody table,body.mceContentBody td,body.mceContentBody th{border-color:' + muted + ';}'
      + 'html{color-scheme:dark;}';
  }

  /** Colour one editor's page (or put it back). */
  function paintFrame(frame) {
    let doc = null;
    try { doc = frame.contentDocument; } catch (err) { return; } // another site
    if (!doc || !doc.head || !doc.body || !/mceContentBody/.test(doc.body.className || '')) return;
    const existing = doc.getElementById(STYLE_ID);
    if (!dark()) { if (existing) existing.remove(); return; }
    const text = css();
    if (existing) { if (existing.textContent !== text) existing.textContent = text; return; }
    const style = doc.createElement('style');
    style.id = STYLE_ID;
    style.textContent = text;
    doc.head.append(style);
  }

  function paintAll() {
    for (const frame of document.querySelectorAll(EDITOR_FRAMES)) SGYR.safe('editor dark', () => paintFrame(frame));
  }

  /** Editors start a moment after their box opens: look again shortly. */
  function soon() {
    for (const ms of [150, 600, 1500]) timers.push(setTimeout(paintAll, ms));
  }

  /* External tools --------------------------------------------------------- */

  function toolId() {
    const frame = document.getElementById('external-tool-iframe');
    const m = frame && /\/external_tool\/(\d+)/.exec(frame.getAttribute('src') || '');
    return m ? m[1] : location.pathname;
  }

  async function paintTool() {
    const wrapper = document.getElementById('s-lti-launch-frame-wrapper');
    if (!wrapper) { if (toolBar) { toolBar.remove(); toolBar = null; } return; }
    if (!lightTools) lightTools = (await SGYR.settingsStore.kv.get(LIGHT_KEY, {}).catch(() => ({}))) || {};
    const id = toolId();
    const light = !!lightTools[id];
    if (light) patchAttr(wrapper, 'data-sgyr-tool-light', '');
    else restoreAttr(wrapper, 'data-sgyr-tool-light');
    if (!dark()) { if (toolBar) { toolBar.remove(); toolBar = null; } return; }
    const input = h('input', { type: 'checkbox', role: 'switch', class: 'sgyr-s' });
    input.checked = !light;
    input.addEventListener('change', () => {
      lightTools = Object.assign({}, lightTools, { [id]: !input.checked });
      if (input.checked) delete lightTools[id];
      SGYR.settingsStore.kv.set(LIGHT_KEY, lightTools).catch(() => {});
      paintTool();
    });
    const bar = owned(h('label', { class: 'sgyr-tool-bar', title: 'This tool is another website. Dark view inverts its colours; turn it off if pictures or colours look wrong.' },
      h('span', null, 'Dark view for this tool'), input));
    if (toolBar && toolBar.isConnected) toolBar.replaceWith(bar);
    else wrapper.before(bar);
    toolBar = bar;
  }

  /* Lifecycle ---------------------------------------------------------------- */

  function onLoad(event) {
    const t = event.target;
    if (t && t.tagName === 'IFRAME' && t.matches(EDITOR_FRAMES)) SGYR.safe('editor dark', () => paintFrame(t));
  }

  function start() {
    paintAll();
    soon();
    SGYR.safe('tool dark', () => { paintTool().catch(() => {}); });
    // An editor's page loading (frames don't bubble "load"; capture does).
    document.addEventListener('load', onLoad, { capture: true, signal: SGYR.session.signal });
    // Boxes (the submission box, message replies) are added to <body>.
    bodyObserver = new MutationObserver((records) => {
      if (records.some((r) => r.addedNodes.length)) soon();
    });
    bodyObserver.observe(document.body, { childList: true });
    // Comment boxes turn into editors when clicked.
    document.addEventListener('focusin', (event) => {
      if (event.target && event.target.closest && event.target.closest('.mceEditor, textarea, [id*="comment"]')) soon();
    }, { signal: SGYR.session.signal });
  }

  function stop() {
    if (bodyObserver) { bodyObserver.disconnect(); bodyObserver = null; }
    for (const t of timers) clearTimeout(t);
    timers = [];
    if (toolBar) { toolBar.remove(); toolBar = null; }
    // Leave editors as Schoology made them.
    for (const frame of document.querySelectorAll(EDITOR_FRAMES)) {
      try { const s = frame.contentDocument && frame.contentDocument.getElementById(STYLE_ID); if (s) s.remove(); } catch (err) { /* another site */ }
    }
  }

  (SGYR.pages ||= []).push({
    id: 'editor-dark',
    match: () => true,
    start,
    stop,
    // Theme changed: repaint editors and the tool switch.
    onSettings: () => { paintAll(); paintTool().catch(() => {}); }
  });

  SGYR.editorDark = Object.freeze({ paintAll });
})();
