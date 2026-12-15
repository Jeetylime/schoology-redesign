/*
 * Redesign for Schoology — messages (/messages, /messages/sent).
 *
 * Every row's delete control is announced only as "Delete". Script work:
 *  - Give each delete link a specific name, "Delete message: <subject>",
 *    taken from the same row's subject link (WCAG 2.4.4 / 2.5.3: the
 *    visible text "Delete" is kept at the start of the name).
 *  - Subjects that start with a course tag ("[AP Cybersecurity: 7(A-E)] …")
 *    show the subject with the simpler course name after it (display only,
 *    data-sgyr-label; the link text and accessible name are unchanged).
 *  - The sender/date line is moved up under the subject (restored on stop).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { patchAttr, restoreAttr, text } = SGYR.dom;

  const patched = new Set();
  const labelled = new Set();
  const moved = []; // [{ node, parent, next }]
  let stopWatch = null;

  function labelSubject(el) {
    if (!el || labelled.has(el)) return;
    const own = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    const split = SGYR.courseNames.splitCoursePrefix(own);
    if (!split || !split.rest) return;
    patchAttr(el, 'data-sgyr-label', '');
    patchAttr(el, 'data-sgyr-name', split.rest);
    patchAttr(el, 'data-sgyr-meta', split.course);
    labelled.add(el);
  }

  function tidyRows(table) {
    for (const row of table.querySelectorAll('tbody tr')) {
      labelSubject(row.querySelector('a.subject-link'));
      const cell = row.querySelector('td.privatemsg-list-subject');
      const wrapper = cell && cell.querySelector(':scope > .wrapper');
      const meta = cell && cell.querySelector(':scope > p.names-date');
      const subject = wrapper && wrapper.querySelector('a.subject-link');
      if (meta && subject) {
        moved.push({ node: meta, parent: cell, next: meta.nextSibling });
        subject.after(meta);
      }
    }
  }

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
    if (page.sub === 'thread') {
      SGYR.safe('message title', () => labelSubject(document.querySelector('.message-title > h2')));
      return;
    }
    if (page.sub !== 'list') return;
    const table = SGYR.sel.q('messages.table', document, { optional: true });
    if (!table) return;
    nameDeleteButtons(table);
    SGYR.safe('message rows', () => tidyRows(table));
    stopWatch = SGYR.observer.watch(table, { childList: true, subtree: true }, () => {
      nameDeleteButtons(table);
      tidyRows(table);
    }, { debounce: 150 });
  }

  function stop() {
    if (stopWatch) stopWatch();
    stopWatch = null;
    for (const el of patched) restoreAttr(el, 'aria-label');
    patched.clear();
    for (const el of labelled) ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta'].forEach((a) => restoreAttr(el, a));
    labelled.clear();
    while (moved.length) {
      const { node, parent, next } = moved.pop();
      if (parent.isConnected) parent.insertBefore(node, next && next.parentNode === parent ? next : null);
    }
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'messages',
    match: (p) => p.type === 'messages',
    start,
    stop
  });
})();
