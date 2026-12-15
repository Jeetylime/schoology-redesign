/*
 * Redesign for Schoology — simpler course names on every page.
 *
 * Course pages, menus, My Courses and the Grade Report label their own
 * course names. This module covers the rest, on any page:
 *  - Links whose text is exactly one of your courses' official names
 *    ("RHS - Post Secondary Planning: Class of 2028", "US History-20th
 *    Century Honors") in the activity feed, To-Do panel, profile, etc.
 *  - Course cards on the home Course Dashboard tab: simpler name, the
 *    course's icon instead of the default picture, period order, and
 *    courses hidden in Customize courses left out.
 *  - The browser tab title on course, assignment and material pages.
 * Display only (data attributes, inline order); restored on stop.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { patchAttr, restoreAttr } = SGYR.dom;

  const stops = [];
  let originalTitle = null;
  let earlyObserver = null;

  function ownText(el) {
    return Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').replace(/\s+/g, ' ').trim();
  }

  const TARGET_SELECTOR = 'a[href^="/course/"]:not([data-sgyr-label]):not([data-sgyr-owned] *), [class*="realm-title"]:not([data-sgyr-label]), span.readonly-title.event-subtitle:not([data-sgyr-label]), span.mfe-sgy-assignments-assignment-course-name:not([data-sgyr-label])';

  /** A link (or realm label) whose text is a known course's official name. */
  function relabelLinks(root) {
    if (!root || !root.querySelectorAll) return;
    const targets = Array.from(root.querySelectorAll(TARGET_SELECTOR));
    if (root.matches && root.matches(TARGET_SELECTOR)) targets.unshift(root);
    for (const el of targets) {
      if (el.closest('#header, [data-sgyr-owned], #center-top, .gradebook-course, ul.courses-listing, .sgy-card')) continue;
      const text = ownText(el);
      if (!text || text.length > 120) continue;
      const course = SGYR.courseNames.findCourse(text);
      if (!course) continue;
      stops.push(SGYR.courseNames.label(el, course.id));
    }
  }

  /** Home → Course Dashboard (React cards; course id in data-reactid). */
  function decorateDashboard(root) {
    for (const card of root.querySelectorAll('.course-dashboard section.sgy-card:not([data-sgyr-subject])')) {
      const id = (/\$(\d{6,})(?!.*\$\d)/.exec(card.getAttribute('data-reactid') || '') || [])[1] || '';
      const course = id ? SGYR.destinations.course(id) : null;
      const titleEl = card.querySelector('.course-dashboard__card-context-title .sgy-multiline-ellipsis, .course-dashboard__card-context-title');
      const full = titleEl ? ownText(titleEl) : '';
      const at = full.lastIndexOf(': ');
      const title = course ? course.title : (at > 0 ? full.slice(0, at) : full);
      const section = course ? course.section : (at > 0 ? full.slice(at + 2) : '');
      const shown = SGYR.courseNames.display(title, section, id);
      patchAttr(card, 'data-sgyr-subject', SGYR.courseNames.subjectForId(id, title));
      if (titleEl && !titleEl.hasAttribute('data-sgyr-label')) {
        patchAttr(titleEl, 'data-sgyr-label', '');
        patchAttr(titleEl, 'data-sgyr-name', shown.name);
      }
      const cell = card.parentElement;
      if (shown.hidden) patchAttr(cell, 'data-sgyr-hidden', '');
      cell.style.setProperty('order', String(Math.round(shown.sort * 10)));
      stops.push(() => {
        restoreAttr(card, 'data-sgyr-subject');
        if (titleEl) ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta'].forEach((a) => restoreAttr(titleEl, a));
        restoreAttr(cell, 'data-sgyr-hidden');
        cell.style.removeProperty('order');
        if (cell.getAttribute('style') === '') cell.removeAttribute('style');
      });
    }
  }

  function retitle(page) {
    if (!['course', 'assignment', 'material'].includes(page.type)) return;
    const link = page.type === 'course' ? null : document.querySelector('#center-top a[href^="/course/"]');
    const id = page.type === 'course' ? page.id : (/\/course\/(\d+)/.exec((link && link.getAttribute('href')) || '') || [])[1];
    const course = id ? SGYR.destinations.course(id) : null;
    if (!course) return;
    const full = course.title + (course.section ? ': ' + course.section : '');
    const simple = SGYR.courseNames.simplify(course.title).name;
    const title = document.title;
    let next = title;
    if (title.includes(full)) next = title.replace(full, simple);
    else if (title.startsWith(course.title)) next = simple + title.slice(course.title.length);
    if (next !== title) {
      if (originalTitle === null) originalTitle = title;
      document.title = next;
    }
  }

  /** Simplify browser tab title at document_start before DOMContentLoaded. */
  function earlyTitle(page) {
    if (!page || page.type !== 'course' || !page.id) return;
    if (!SGYR.destinations || !SGYR.destinations.course(page.id)) return;
    if (document.title) {
      retitle(page);
      return;
    }
    const target = document.head || document.documentElement;
    if (!target || earlyObserver) return;
    earlyObserver = new MutationObserver(() => {
      if (!document.title) return;
      retitle(page);
      if (earlyObserver) { earlyObserver.disconnect(); earlyObserver = null; }
    });
    earlyObserver.observe(target, { childList: true, subtree: true });
    document.addEventListener('DOMContentLoaded', () => {
      if (earlyObserver) { earlyObserver.disconnect(); earlyObserver = null; }
    }, { once: true });
  }

  function run(page) {
    const scope = document.getElementById('main-content-wrapper') || document.getElementById('body') || document.body;
    SGYR.safe('names: links', () => relabelLinks(scope));
    SGYR.safe('names: dashboard', () => decorateDashboard(scope));
    SGYR.safe('names: tab title', () => retitle(page));
    stops.push(SGYR.observer.watch(scope, { childList: true, subtree: true }, (records) => {
      const added = new Set();
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && !SGYR.dom.isOwned(n)) added.add(n);
        }
      }
      for (const node of added) {
        if (!node.isConnected) continue;
        SGYR.safe('names: links', () => relabelLinks(node));
        SGYR.safe('names: dashboard', () => decorateDashboard(node));
      }
    }, { debounce: 250 }));
  }

  function start(page) {
    if (SGYR.destinations.snapshot()) run(page);
    else SGYR.destinations.load().then(() => SGYR.state.active && run(page), () => {});
  }

  function stop() {
    if (earlyObserver) {
      earlyObserver.disconnect();
      earlyObserver = null;
    }
    while (stops.length) {
      const fn = stops.pop();
      SGYR.safe('names stop', fn);
    }
    if (originalTitle !== null) {
      document.title = originalTitle;
      originalTitle = null;
    }
  }

  SGYR.names = Object.freeze({ earlyTitle });

  (SGYR.pages = SGYR.pages || []).push({
    id: 'names',
    match: (p) => p.type !== 'excluded',
    start,
    stop
  });
})();
