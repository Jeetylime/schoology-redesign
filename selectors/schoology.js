/*
 * Redesign for Schoology — selector registry.
 *
 * Every Schoology-specific selector used by the JavaScript lives here.
 * Stylesheets necessarily reference the same anchors; each stylesheet lists
 * the selectors it depends on in its header comment, and
 * `SGYR.sel.audit()` (run automatically in debug mode) checks them on the
 * current page.
 *
 * Rules followed:
 *  - Prefer IDs, ARIA attributes, hrefs and structure.
 *  - Never use hashed React class names (e.g. "_1Z0RM", "Card-card-1Qd8e").
 *  - Every entry was observed on schoology.wcasd.net during inspection
 *    (page noted in the comment). Nothing here is guessed, except the
 *    `evaluation` group, which is a deliberately broad safety net.
 */
(() => {
  'use strict';

  const root = globalThis;
  const SGYR = (root.SGYR = root.SGYR || {});
  if (SGYR.sel) return;

  const SELECTORS = Object.freeze({
    // Present on every inspected page.
    global: {
      body: '#body',
      skipLink: '#body > a.skip',
      header: '#header',
      headerNav: '#header nav[aria-label="Header Navigation"]',
      headerHomeLink: '#header a[href="/home"]',
      headerSearchButton: '#header button[aria-label="Search"]',
      // The search field has no type attribute.
      headerSearchInput: '#header input:not([type]), #header input[type="text"], #header input[type="search"]',
      headerCourseLinks: '#header a[href^="/course/"]',
      headerGroupLinks: '#header a[href^="/group/"]',
      // Header dropdown panels (Courses / Groups render course and group cards).
      headerMenus: '#header [role="menu"]',
      headerMenuCardLinks: 'article > a[href^="/course/"], article > a[href^="/group/"]',
      headerProfileLink: '#header a[href^="/user/"][href$="/info"]',
      // The profile menu button is the last header control; its text is the user's name.
      headerProfileButton: '#header nav[aria-label="Header Navigation"] > ul:last-of-type > li:last-child button[aria-haspopup="true"]',
      wrapper: 'main#wrapper',
      container: '#container',
      sidebarLeft: '#sidebar-left',
      leftNav: 'nav#left-nav',
      mainContentWrapper: '#main-content-wrapper',
      centerInner: '#center-inner',
      centerTop: '#center-top',
      contentWrapper: '#content-wrapper',
      center: '#center',
      main: '#main',
      mainInner: '#main-inner',
      rightColumn: '#right-column',
      rightColumnInner: '#right-column-inner',
      footer: '#site-navigation-footer',
      announcerPolite: '#sgy-announcer-polite',
      announcerAssertive: '#sgy-announcer-assertive',
      viewportMeta: 'meta[name="viewport"]',
      richText: '.s-rte'
    },

    // /home, /home/recent-activity, /home/course-dashboard, /home/assignments
    home: {
      tabs: '#main-inner > ol.sgy-tabbed-navigation',
      todo: '#todo',
      overdueSection: '#overdue-submissions',
      upcomingSection: '.upcoming-submissions',
      todoItem: '.upcoming-event',
      todoItemLink: '.event-title a[href]',
      todoItemSubtitle: '.event-subtitle',
      todoItemIcon: '.submission-event-icon',
      todoItemRealm: '.infotip[aria-label]',
      todoItemStatus: '.submission-infotip .infotip-content',
      upcomingEvents: '#upcoming-events',
      recentlyCompleted: '.recently-completed-wrapper',
      feedContainer: '#home-feed-container',
      feedList: 'ul.s-edge-feed',
      // A second, visually hidden <h1> ("Recent Activity") on the activity tab.
      hiddenFeedHeading: '#content-wrapper > h1.visually-hidden',
      courseDashboard: '.course-dashboard',
      assignmentsMfe: '#assignment-mfe-ui'
    },

    // /courses and /course/:id/*
    courses: {
      listing: 'ul.courses-listing',
      listingItem: 'li.course-item',
      listingTitle: '.course-info > span:first-child',
      listingSectionLink: '.sections-list a[href^="/course/"]',
      courseTitleLink: '#center-top h1 a[href^="/course/"]',
      leftNavLinks: '#left-nav a[href]',
      appsList: '#menu-s-apps',
      materials: '#course-profile-materials',
      materialsTable: '#folder-contents-table',
      folderExpander: '.folder-expander[role="button"]',
      courseEvents: '#course-events'
    },

    // /assignment/:id and /assignment/:id/info
    assignment: {
      details: '#main-inner .assignment-details',
      dueDate: '#main-inner .assignment-details p.due-date',
      infoBody: '#main-inner .info-container .info-body',
      submitLink: '#right-column .submit-assignment a.dropbox-submit',
      gradeHeader: '#center-top .grade-item-header-buttons'
    },

    // /grades/grades and /course/:id/student_grades
    grades: {
      courseList: 'ul.s-grades-course-list',
      gradebookCourse: '.gradebook-course',
      expandableRow: 'tr.report-row.has-children',
      rowToggle: 'th.title-column [role="button"]',
      courseToggle: '.gradebook-course > div > a[role="button"]'
    },

    // /calendar/:id/:yyyy-mm
    calendar: {
      root: '#fcalendar',
      tabs: '#fcalendar .fc-header [role="tab"]'
    },

    // /messages, /messages/sent
    messages: {
      list: 'form#privatemsg-list',
      table: 'form#privatemsg-list table.privatemsg-list'
    },

    // Safety net for test/quiz players. Not observed (no test was available
    // to inspect); presence of any of these turns the extension off.
    evaluation: {
      containers: '.lrn-assess, .lrn_assess, [id^="learnosity"], #assessment-delivery, .assessment-delivery, .assessment-player, [data-testid*="assessment-player"]'
    }
  });

  const reported = new Set();

  function get(path) {
    const [group, key] = String(path).split('.');
    const value = SELECTORS[group] && SELECTORS[group][key];
    if (!value) {
      if (SGYR.log) SGYR.log.warn('Unknown selector key', path);
      return '';
    }
    return value;
  }

  function report(path, selector) {
    const id = path + '@' + root.location.pathname;
    if (reported.has(id)) return;
    reported.add(id);
    if (SGYR.diagnostics) SGYR.diagnostics.missing.push({ path, selector, page: root.location.pathname, at: Date.now() });
    if (SGYR.log) SGYR.log.debug('Missing selector — enhancement skipped:', path, '(' + selector + ')');
  }

  /**
   * querySelector by registry key. Missing required elements are reported
   * (debug mode) so the enhancement can be skipped safely.
   */
  function q(path, scope, options) {
    const selector = get(path);
    if (!selector) return null;
    const el = (scope || document).querySelector(selector);
    if (!el && !(options && options.optional)) report(path, selector);
    return el;
  }

  function qa(path, scope) {
    const selector = get(path);
    if (!selector) return [];
    return Array.from((scope || document).querySelectorAll(selector));
  }

  function matches(el, path) {
    const selector = get(path);
    return !!(selector && el && el.matches && el.matches(selector));
  }

  /** Check a list of registry keys on the current page (debug helper). */
  function audit(paths) {
    return paths.map((path) => ({ path, selector: get(path), found: !!document.querySelector(get(path)) }));
  }

  SGYR.sel = Object.freeze({ SELECTORS, get, q, qa, matches, audit, report });
})();
