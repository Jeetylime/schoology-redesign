/*
 * Redesign for Schoology — Quick Notes helpers: ids, titles, course names, which
 * scopes (assignment / material / course / general) the current page offers,
 * and Markdown export. No drawer state; used by content/notes.js.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.notesModel) return;

  const { text } = SGYR.dom;

  function uid() {
    return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function formatDateStamp(d) {
    const p = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function cleanTitle(raw) {
    return String(raw || '')
      .replace(/\s*\|\s*Schoology.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function resolveCourseName(courseId, rawTitle) {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    if (courseId && dir && Array.isArray(dir.courses)) {
      const hit = dir.courses.find((c) => String(c.id) === String(courseId));
      if (hit && SGYR.courseNames) {
        return SGYR.courseNames.display(hit.title, hit.section, hit.id).name || hit.title;
      }
    }
    const base = cleanTitle(rawTitle);
    if (base && SGYR.courseNames && SGYR.courseNames.simplify) {
      return SGYR.courseNames.simplify(base).name || base;
    }
    return base || (courseId ? 'Course ' + courseId : '');
  }

  function isEmptyEntry(entry) {
    if (!entry) return true;
    return !String(entry.text || '').trim()
      && !String(entry.pinned || '').trim()
      && (!Array.isArray(entry.todos) || !entry.todos.length);
  }

  function detectContext() {
    const page = (SGYR.state && SGYR.state.page) || (SGYR.page && SGYR.page.detect()) || { type: 'generic', path: location.pathname };
    let courseId = '';
    let rawCourseTitle = '';

    if (page.type === 'course' && page.id) {
      courseId = String(page.id);
      const h1 = document.querySelector('#center-top h1.page-title, #center-top h1 a[href^="/course/"]');
      rawCourseTitle = h1 ? (h1.getAttribute('data-sgyr-name') || text(h1)) : '';
    } else {
      const courseLink = document.querySelector('#center-top nav[aria-label="Breadcrumb"] a[href^="/course/"], #center-top a[href^="/course/"], #sidebar-left a[href^="/course/"]');
      if (courseLink) {
        const m = /\/course\/(\d+)/.exec(courseLink.getAttribute('href') || '');
        if (m) {
          courseId = m[1];
          rawCourseTitle = courseLink.getAttribute('data-sgyr-name') || text(courseLink);
        }
      }
    }

    const courseName = resolveCourseName(courseId, rawCourseTitle);
    const scopes = [];

    if (page.type === 'assignment' && page.id) {
      const heading = document.querySelector('#center-top h1.page-title, #center-top h2.page-title, #main h1, .assignment-header h2');
      const title = cleanTitle(heading ? text(heading) : document.title.replace(/^◷ [^—]{1,60} — /, '')) || ('Assignment ' + page.id);
      scopes.push({
        key: 'assignment:' + page.id,
        scope: 'assignment',
        tabLabel: 'This assignment',
        title,
        courseId,
        courseName,
        url: page.path || location.pathname
      });
    } else if (page.type === 'material' && page.id) {
      const heading = document.querySelector('#center-top h1.page-title, #center-top h2.page-title, #main h1, #main h2');
      const title = cleanTitle(heading ? text(heading) : document.title.replace(/^◷ [^—]{1,60} — /, '')) || ('Material ' + page.id);
      const sub = page.sub || 'item';
      scopes.push({
        key: 'material:' + sub + '-' + page.id,
        scope: 'material',
        tabLabel: 'This material',
        title,
        courseId,
        courseName,
        url: page.path || location.pathname
      });
    }

    if (courseId) {
      scopes.push({
        key: 'course:' + courseId,
        scope: 'course',
        tabLabel: courseName ? (courseName.length > 18 ? courseName.slice(0, 17) + '…' : courseName) : 'Course',
        title: courseName || ('Course ' + courseId),
        courseId,
        courseName: courseName || ('Course ' + courseId),
        url: '/course/' + courseId + '/materials'
      });
    }

    scopes.push({
      key: 'global',
      scope: 'global',
      tabLabel: 'General',
      title: 'General Scratchpad',
      courseId: '',
      courseName: '',
      url: '/home'
    });

    return {
      primaryKey: scopes[0].key,
      scopes,
      courseId,
      courseName
    };
  }

  /* Markdown Formatting ---------------------------------------------------- */

  function entryToMarkdown(entry) {
    const lines = ['# ' + (entry.title || 'Quick Notes')];
    const meta = [];
    if (entry.courseName && entry.scope !== 'course') meta.push('Course: ' + entry.courseName);
    if (entry.url) meta.push('Link: ' + location.origin + entry.url);
    if (entry.updatedAt) meta.push('Updated: ' + new Date(entry.updatedAt).toLocaleString());
    if (meta.length) lines.push('', meta.join(' | '));
    if (entry.pinned && entry.pinned.trim()) {
      lines.push('', '> **Pinned:** ' + entry.pinned.trim());
    }
    if (entry.todos && entry.todos.length) {
      lines.push('', '## Checklist');
      for (const item of entry.todos) {
        lines.push('- [' + (item.done ? 'x' : ' ') + '] ' + item.text);
      }
    }
    if (entry.text && entry.text.trim()) {
      lines.push('', '## Notes', '', entry.text.trim());
    }
    return lines.join('\n') + '\n';
  }

  function downloadMarkdown(filename, content) {
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function slugify(name) {
    return String(name || 'notes').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'notes';
  }

  SGYR.notesModel = Object.freeze({
    uid,
    formatDateStamp,
    cleanTitle,
    resolveCourseName,
    isEmptyEntry,
    detectContext,
    entryToMarkdown,
    downloadMarkdown,
    slugify
  });
})();
