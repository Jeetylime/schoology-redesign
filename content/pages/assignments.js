/*
 * Schoology Redesign — assignment pages (/assignment/:id, /assignment/:id/info).
 *
 * Layout and readability are CSS (styles/pages/assignments.css). Script:
 *  - Reads Schoology's own due line ("Due: Saturday, November 14, 2026 at
 *    6:59 pm") and adds a status badge next to it with the time remaining,
 *    e.g. "Due tomorrow at 6:59 PM" or "Due date passed 18 days ago".
 *    The badge never claims submission status — Schoology's Submissions
 *    panel remains the source of truth for that.
 * Submission controls, forms and grades are never touched.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, text } = SGYR.dom;
  const T = SGYR.time;

  let badge = null;

  function describe(due, now) {
    const diff = T.dayDiff(due, now);
    if (due.getTime() < now.getTime()) {
      return {
        label: diff === 0 ? 'Due date passed earlier today' : 'Due date passed ' + T.relativeDay(due, now),
        tone: 'danger',
        icon: 'alert'
      };
    }
    if (diff === 0) return { label: 'Due today at ' + T.formatTime(due), tone: 'warning', icon: 'clock' };
    if (diff === 1) return { label: 'Due tomorrow at ' + T.formatTime(due), tone: 'info', icon: 'clock' };
    return { label: 'Due ' + T.relativeDay(due, now), tone: '', icon: 'calendar' };
  }

  function start() {
    const dueEl = SGYR.sel.q('assignment.dueDate', document, { optional: true });
    if (!dueEl) return;
    const due = T.parseSchoologyDate(text(dueEl));
    if (!due) {
      SGYR.log.debug('Assignment due date not recognised:', text(dueEl));
      return;
    }
    const info = describe(due, new Date());
    badge = owned(h('span', { class: 'sgyr-badge sgyr-assignment-due' + (info.tone ? ' sgyr-badge--' + info.tone : '') },
      icon(info.icon, { size: 14 }), info.label));
    dueEl.after(badge);
  }

  function stop() {
    if (badge) badge.remove();
    badge = null;
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'assignments',
    match: (p) => p.type === 'assignment',
    start,
    stop
  });
})();
