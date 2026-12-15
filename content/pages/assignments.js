/*
 * Redesign for Schoology — assignment pages (/assignment/:id, /assignment/:id/info).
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
  let timer = 0;

  function describe(due, now) {
    const diff = T.dayDiff(due, now);
    const msLeft = due.getTime() - now.getTime();
    if (msLeft < 0) {
      return {
        label: diff === 0 ? 'Due date passed earlier today' : 'Due date passed ' + T.relativeDay(due, now),
        tone: 'danger',
        icon: 'alert'
      };
    }
    if (msLeft < 24 * 60 * 60 * 1000) {
      const totalMins = Math.max(1, Math.round(msLeft / 60000));
      const hrs = Math.floor(totalMins / 60);
      const mins = totalMins % 60;
      const span = hrs >= 1 ? (hrs + ' h' + (mins ? ' ' + mins + ' min' : '')) : (totalMins + ' min');
      return {
        label: 'Due in ' + span + ' · ' + T.formatTime(due),
        tone: totalMins < 360 || diff === 0 ? 'warning' : 'info',
        icon: 'clock'
      };
    }
    if (diff === 1) return { label: 'Due tomorrow at ' + T.formatTime(due), tone: 'info', icon: 'clock' };
    return { label: 'Due ' + T.relativeDay(due, now), tone: '', icon: 'calendar' };
  }

  function renderBadge(dueEl, due) {
    const info = describe(due, new Date());
    const fresh = owned(h('span', { class: 'sgyr-badge sgyr-assignment-due' + (info.tone ? ' sgyr-badge--' + info.tone : '') },
      icon(info.icon, { size: 14 }), info.label));
    if (badge && badge.isConnected) badge.replaceWith(fresh);
    else dueEl.after(fresh);
    badge = fresh;
  }

  function start() {
    const dueEl = SGYR.sel.q('assignment.dueDate', document, { optional: true });
    if (!dueEl) return;
    const due = T.parseSchoologyDate(text(dueEl));
    if (!due) {
      SGYR.log.debug('Assignment due date not recognised:', text(dueEl));
      return;
    }
    renderBadge(dueEl, due);
    clearInterval(timer);
    timer = setInterval(() => {
      if (dueEl.isConnected) renderBadge(dueEl, due);
    }, 60 * 1000);
  }

  function stop() {
    clearInterval(timer);
    timer = 0;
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
