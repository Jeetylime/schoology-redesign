/*
 * Redesign for Schoology — reads Schoology's Recent Activity feed
 * (/home/feed?page=0 answers { output: "<div class=item-list>…" }).
 * Used by the new-post alerts (content/features.js); kept on its own so
 * dev/tests can check it against a sample of the real markup.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.feedParse) return;

  /** [{ ts, author, realm, text }] from the feed's HTML (newest first as given). */
  function posts(html) {
    if (typeof DOMParser === 'undefined') return [];
    const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return Array.from(doc.querySelectorAll('ul.s-edge-feed > li[timestamp]')).map((li) => {
      const inner = li.querySelector('.update-sentence-inner');
      const pick = (sel) => { const el = inner && inner.querySelector(sel); return el ? el.textContent.replace(/\s+/g, ' ').trim() : ''; };
      return {
        ts: Number(li.getAttribute('timestamp')) || 0,
        author: pick(':scope > .long-username'),
        realm: pick(':scope > span[class*="arrow-right"] + a'),
        text: pick('.update-body')
      };
    }).filter((p) => p.ts);
  }

  /** Posts newer than `floor` (a Unix timestamp), newest first. */
  function newerThan(list, floor) {
    return list.filter((p) => p.ts > floor).sort((a, b) => b.ts - a.ts);
  }

  SGYR.feedParse = Object.freeze({ posts, newerThan });
})();
