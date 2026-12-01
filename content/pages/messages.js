/*
 * Schoology Redesign — messages (/messages, /messages/sent).
 *
 * Every row's delete control is announced only as "Delete". Script work:
 *  - Give each delete link a specific name, "Delete message: <subject>",
 *    taken from the same row's subject link (WCAG 2.4.4 / 2.5.3: the
 *    visible text "Delete" is kept at the start of the name).
 * Nothing else in the list or its forms is changed.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { patchAttr, restoreAttr, text } = SGYR.dom;

  const patched = new Set();
  let stopWatch = null;

  function nameDeleteButtons(table) {
    for (const row of table.querySelectorAll('tbody tr')) {
      const del = row.querySelector('a.delete-btn');
      const subject = row.querySelector('a.subject-link');
      if (!del || !subject || patched.has(del)) continue;
      const label = text(subject);
      if (!label) continue;
      patchAttr(del, 'aria-label', 'Delete message: ' + label);
      patched.add(del);
    }
  }

  function start(page) {
    if (page.sub !== 'list') return;
    const table = SGYR.sel.q('messages.table', document, { optional: true });
    if (!table) return;
    nameDeleteButtons(table);
    stopWatch = SGYR.observer.watch(table, { childList: true, subtree: true }, () => nameDeleteButtons(table), { debounce: 150 });
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    for (const el of patched) restoreAttr(el, 'aria-label');
    patched.clear();
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'messages',
    match: (p) => p.type === 'messages',
    start,
    stop
  });
})();
