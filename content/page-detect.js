/*
 * Redesign for Schoology — page detection.
 *
 * Two stages:
 *  1. URL classification (`detect`) — available at document_start, decides
 *     whether the page may be touched at all (evaluation and sign-in pages
 *     never are).
 *  2. DOM verification (`verifyDom`, `isEvaluationDom`) — after the DOM is
 *     ready, confirms the page uses the Schoology shell the styles expect.
 *
 * When classification is uncertain the answer is "generic" (shared shell
 * styling only), and when the shell is missing the answer is "unsupported"
 * (nothing applied).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.page) return;

  // Any of these path segments means "an evaluation interface may be here".
  const EVALUATION_PATTERNS = [
    /\/assessments?(\/|$|[-_])/i,
    /\/assignment\/\d+\/assessment/i,
    /\/course\/\d+\/assessments?/i,
    /(^|\/)common[-_]?assessments?(\/|$)/i,
    /(^|\/)quiz(zes)?(\/|$|[-_])/i,
    /(^|\/)tests?(\/|$)/i,
    /(^|\/)exams?(\/|$|[-_])/i,
    /lockdown/i,
    /proctor/i
  ];

  // Sign-in, sign-out and identity flows are never modified.
  const AUTH_PATTERNS = [
    /^\/(login|logout|register|signup)(\/|$)/i,
    /^\/(saml|sso|oauth|openid)(\/|$)/i,
    /^\/user\/password/i
  ];

  const ROUTES = [
    { type: 'home', pattern: /^\/home\/?$/, sub: () => 'activity' },
    { type: 'home', pattern: /^\/home\/(recent-activity|course-dashboard|assignments)\/?$/, sub: (m) => ({ 'recent-activity': 'activity', 'course-dashboard': 'dashboard', assignments: 'assignments' }[m[1]]) },
    { type: 'course-list', pattern: /^\/courses(\/.*)?$/, sub: () => 'list' },
    { type: 'course', pattern: /^\/course\/(\d+)\/?$/, sub: () => 'profile', id: (m) => m[1] },
    { type: 'course', pattern: /^\/course\/(\d+)\/materials\/?$/, sub: () => 'materials', id: (m) => m[1] },
    { type: 'course', pattern: /^\/course\/(\d+)\/updates\/?$/, sub: () => 'updates', id: (m) => m[1] },
    { type: 'course', pattern: /^\/course\/(\d+)\/student_grades\/?$/, sub: () => 'grades', id: (m) => m[1] },
    { type: 'course', pattern: /^\/course\/(\d+)\/student_mastery\/?$/, sub: () => 'mastery', id: (m) => m[1] },
    { type: 'course', pattern: /^\/course\/(\d+)\/(.+)$/, sub: () => 'other', id: (m) => m[1] },
    { type: 'assignment', pattern: /^\/assignment\/(\d+)(\/info)?\/?$/, sub: () => 'info', id: (m) => m[1] },
    { type: 'assignment', pattern: /^\/assignment\/(\d+)\/.+$/, sub: () => 'other', id: (m) => m[1] },
    { type: 'material', pattern: /^\/(page|discussion|event|link|album|document)\/(\d+)/, sub: (m) => m[1], id: (m) => m[2] },
    { type: 'grades', pattern: /^\/grades(\/.*)?$/, sub: () => 'report' },
    { type: 'grades', pattern: /^\/mastery(\/.*)?$/, sub: () => 'mastery' },
    { type: 'calendar', pattern: /^\/(calendar|user-calendar)(\/.*)?$/, sub: () => 'calendar' },
    { type: 'messages', pattern: /^\/messages(\/.*)?$/, sub: (m) => (/\/view\//.test(m.input) ? 'thread' : 'list') },
    { type: 'groups', pattern: /^\/groups?(\/.*)?$/, sub: () => 'groups' },
    { type: 'resources', pattern: /^\/resources(\/.*)?$/, sub: () => 'resources' },
    { type: 'search', pattern: /^\/search(\/.*)?$/, sub: () => 'search' },
    { type: 'user', pattern: /^\/user\/\d+/, sub: () => 'profile' },
    { type: 'settings', pattern: /^\/settings(\/.*)?$/, sub: () => 'settings' }
  ];

  function isEvaluationUrl(path) {
    return EVALUATION_PATTERNS.some((re) => re.test(path));
  }

  function isAuthUrl(path) {
    return AUTH_PATTERNS.some((re) => re.test(path));
  }

  /** Classify a URL. Safe to call at document_start. */
  function detect(loc) {
    const where = loc || location;
    const path = where.pathname || '/';
    if (isEvaluationUrl(path)) return { type: 'excluded', reason: 'evaluation-url', path };
    if (isAuthUrl(path)) return { type: 'excluded', reason: 'auth-url', path };
    for (const route of ROUTES) {
      const match = path.match(route.pattern);
      if (match) {
        return {
          type: route.type,
          sub: route.sub ? route.sub(match) : '',
          id: route.id ? route.id(match) : '',
          path
        };
      }
    }
    return { type: 'generic', sub: '', id: '', path };
  }

  /** The Schoology shell the redesign is built on must be present. */
  function verifyDom(doc) {
    const d = doc || document;
    return !!(d.querySelector(SGYR.sel.get('global.header')) && d.querySelector(SGYR.sel.get('global.wrapper')));
  }

  /** Last line of defence: anything that looks like a test/quiz player. */
  function isEvaluationDom(doc) {
    const d = doc || document;
    const classes = ((d.body && d.body.className) || '') + ' ' + ((d.documentElement && d.documentElement.className) || '');
    if (/(^|[\s_-])(assessment|quiz|exam)s?([\s_-]|$)/i.test(classes)) return true;
    if (/s_grade_item_assessment|s-assessment/i.test(classes)) return true;
    return !!d.querySelector(SGYR.sel.get('evaluation.containers'));
  }

  SGYR.page = Object.freeze({ detect, verifyDom, isEvaluationDom, isEvaluationUrl, isAuthUrl });
})();
