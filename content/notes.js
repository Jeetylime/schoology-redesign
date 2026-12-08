/*
 * Schoology Redesign — Quick Notes (per-course & per-assignment scratchpad drawer).
 *
 * Persists under `sgyrNotes` in `chrome.storage.local` via `SGYR.settingsStore.kv`
 * (and is included in Settings backups). Scopes automatically to the current
 * assignment, material, course, or general scratchpad, renders an inline pinned
 * reminder banner at the top of course/assignment/material pages when set, and
 * syncs live across tabs.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.notes) return;

  const { h, owned, icon, text } = SGYR.dom;
  const STORAGE_KEY = 'sgyrNotes';

  let running = false;
  let openState = false;
  let activeTab = 'editor'; // 'editor' | 'all'
  let activeKey = 'global';
  let customScope = null;
  let store = { version: 1, entries: {} };
  let context = { primaryKey: 'global', scopes: [], courseId: '', courseName: '' };

  let fab = null;
  let drawer = null;
  let pinBanner = null;
  let returnFocus = null;
  let saveTimer = 0;
  let pendingFlush = null;
  let statusTextEl = null;
  let wordsEl = null;
  let searchQuery = '';
  let lastDeleted = null;
  let undoTimer = 0;
  let storageListener = null;

  /* Data & Helpers --------------------------------------------------------- */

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

  function scopeMeta(key) {
    if (customScope && customScope.key === key) return customScope;
    const hit = context.scopes.find((s) => s.key === key);
    if (hit) return hit;
    if (store.entries[key]) {
      const e = store.entries[key];
      return {
        key: e.key,
        scope: e.scope,
        tabLabel: e.scope === 'global' ? 'General' : (e.title || e.key),
        title: e.title || 'Quick Notes',
        courseId: e.courseId || '',
        courseName: e.courseName || '',
        url: e.url || ''
      };
    }
    return {
      key: 'global',
      scope: 'global',
      tabLabel: 'General',
      title: 'General Scratchpad',
      courseId: '',
      courseName: '',
      url: '/home'
    };
  }

  function getOrBuildEntry(key) {
    const existing = store.entries[key];
    const meta = scopeMeta(key);
    if (existing) {
      return Object.assign({}, existing, {
        title: existing.title || meta.title,
        courseId: existing.courseId || meta.courseId || '',
        courseName: existing.courseName || meta.courseName || '',
        url: existing.url || meta.url || ''
      });
    }
    return {
      key: meta.key,
      scope: meta.scope,
      title: meta.title,
      courseId: meta.courseId || '',
      courseName: meta.courseName || '',
      url: meta.url || '',
      text: '',
      todos: [],
      pinned: '',
      updatedAt: 0
    };
  }

  async function loadStore() {
    if (!SGYR.settingsStore || !SGYR.settingsStore.kv) return;
    const raw = await SGYR.settingsStore.kv.get(STORAGE_KEY, null).catch(() => null);
    if (raw && typeof raw === 'object' && raw.entries && typeof raw.entries === 'object') {
      store = { version: 1, entries: Object.assign({}, raw.entries) };
    } else {
      store = { version: 1, entries: {} };
    }
  }

  function flushSave(entry) {
    clearTimeout(saveTimer);
    saveTimer = 0;
    pendingFlush = null;
    const next = Object.assign({}, store.entries);
    if (isEmptyEntry(entry)) {
      delete next[entry.key];
    } else {
      next[entry.key] = Object.assign({}, entry, { updatedAt: Date.now() });
    }
    store = { version: 1, entries: next };
    if (SGYR.settingsStore && SGYR.settingsStore.kv) {
      SGYR.settingsStore.kv.set(STORAGE_KEY, store).catch(() => {});
    }
    updateFabBadge();
    renderPinBanner();
    refreshAllNotesCount();
    if (statusTextEl && statusTextEl.isConnected) statusTextEl.textContent = 'Saved';
  }

  function scheduleSave(entry) {
    if (statusTextEl && statusTextEl.isConnected) statusTextEl.textContent = 'Saving…';
    clearTimeout(saveTimer);
    pendingFlush = () => flushSave(entry);
    saveTimer = setTimeout(() => flushSave(entry), 250);
  }

  /* Context Detection ------------------------------------------------------ */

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
      const title = cleanTitle(heading ? text(heading) : document.title) || ('Assignment ' + page.id);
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
      const title = cleanTitle(heading ? text(heading) : document.title) || ('Material ' + page.id);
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

    context = {
      primaryKey: scopes[0].key,
      scopes,
      courseId,
      courseName
    };
    return context;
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

  /* Page Pin Banner -------------------------------------------------------- */

  function renderPinBanner() {
    if (!running) return;
    if (pinBanner) {
      pinBanner.remove();
      pinBanner = null;
    }
    const page = (SGYR.state && SGYR.state.page) || {};
    if (!['course', 'assignment', 'material'].includes(page.type)) return;

    let pinEntry = store.entries[context.primaryKey];
    if ((!pinEntry || !String(pinEntry.pinned || '').trim()) && context.courseId) {
      const courseKey = 'course:' + context.courseId;
      if (courseKey !== context.primaryKey) {
        const courseEntry = store.entries[courseKey];
        if (courseEntry && String(courseEntry.pinned || '').trim()) pinEntry = courseEntry;
      }
    }
    if (!pinEntry || !String(pinEntry.pinned || '').trim()) return;

    const anchor = document.querySelector('#center-top') || document.querySelector('#main');
    if (!anchor) return;

    const labelPrefix = pinEntry.scope === 'course' ? (pinEntry.courseName || 'Course') : 'Pinned note';
    pinBanner = owned(h('div', {
      class: 'sgyr-note-pin',
      role: 'region',
      'aria-label': 'Pinned reminder'
    },
      h('span', { class: 'sgyr-note-pin__icon' }, icon('pin', { size: 15 })),
      h('div', { class: 'sgyr-note-pin__content' },
        h('span', { class: 'sgyr-note-pin__scope' }, labelPrefix),
        h('span', { class: 'sgyr-note-pin__text' }, pinEntry.pinned.trim())),
      h('button', {
        type: 'button',
        class: 'sgyr-button sgyr-button--ghost sgyr-note-pin__edit',
        on: { click: () => openKey(pinEntry.key) }
      }, 'Edit')));

    anchor.prepend(pinBanner);
  }

  /* Floating Trigger (FAB) ------------------------------------------------- */

  function updateFabBadge() {
    if (!fab) return;
    const badgeEl = fab.querySelector('.sgyr-notes-fab__badge');
    if (!badgeEl) return;

    let openTodos = 0;
    let hasContent = false;
    for (const s of context.scopes) {
      const e = store.entries[s.key];
      if (!e || isEmptyEntry(e)) continue;
      if (s.key !== 'global') hasContent = true;
      if (Array.isArray(e.todos)) {
        openTodos += e.todos.filter((t) => !t.done).length;
      }
    }

    if (openTodos > 0) {
      badgeEl.hidden = false;
      badgeEl.classList.remove('is-dot');
      badgeEl.textContent = String(openTodos > 99 ? '99+' : openTodos);
    } else if (hasContent) {
      badgeEl.hidden = false;
      badgeEl.classList.add('is-dot');
      badgeEl.textContent = '';
    } else {
      badgeEl.hidden = true;
      badgeEl.classList.remove('is-dot');
      badgeEl.textContent = '';
    }
  }

  function fabEnabled() {
    return !SGYR.state.settings || SGYR.state.settings.notesButton !== false;
  }

  function syncFabVisibility() {
    if (!fab) return;
    const show = fabEnabled() && !openState;
    fab.hidden = !show;
    SGYR.appearance.setFlag('notes-fab', show ? 'true' : null);
  }

  function buildFab() {
    fab = owned(h('button', {
      type: 'button',
      id: 'sgyr-notes-fab',
      class: 'sgyr-notes-fab',
      'aria-label': 'Open Quick Notes',
      'aria-expanded': 'false',
      'aria-controls': 'sgyr-notes',
      title: 'Quick Notes (Alt+Shift+N)',
      on: { click: () => toggle() }
    },
      icon('note', { size: 17 }),
      h('span', { class: 'sgyr-notes-fab__label' }, 'Notes'),
      h('span', { class: 'sgyr-notes-fab__badge', hidden: true, 'aria-hidden': 'true' })));
    document.body.append(fab);
    updateFabBadge();
    syncFabVisibility();
  }

  /* Drawer Rendering ------------------------------------------------------- */

  function refreshAllNotesCount() {
    const count = Object.keys(store.entries).length;
    const textLabel = count ? 'All notes (' + count + ')' : 'All notes';
    for (const tab of document.querySelectorAll('[data-sgyr-notes-tab="all"]')) {
      tab.textContent = textLabel;
    }
  }

  function buildScopeTabs(curKey, curTab, allCount, includeCustom, onSelectEditor, onSelectAll) {
    const meta = scopeMeta(curKey);
    const tabItems = [...context.scopes];
    if (includeCustom && customScope && !tabItems.some((s) => s.key === customScope.key)) {
      tabItems.unshift(customScope);
    } else if (!tabItems.some((s) => s.key === curKey) && curTab === 'editor') {
      tabItems.unshift({ key: curKey, tabLabel: meta.title.length > 18 ? meta.title.slice(0, 17) + '…' : meta.title });
    }
    return h('div', { class: 'sgyr-notes__tabs', role: 'tablist', 'aria-label': 'Note scopes' },
      ...tabItems.map((s) => h('button', {
        type: 'button',
        role: 'tab',
        class: 'sgyr-notes__tab' + (curTab === 'editor' && curKey === s.key ? ' is-active' : ''),
        'aria-selected': String(curTab === 'editor' && curKey === s.key),
        on: { click: () => onSelectEditor(s.key) }
      }, s.tabLabel)),
      h('button', {
        type: 'button',
        role: 'tab',
        'data-sgyr-notes-tab': 'all',
        class: 'sgyr-notes__tab' + (curTab === 'all' ? ' is-active' : ''),
        'aria-selected': String(curTab === 'all'),
        on: { click: () => onSelectAll() }
      }, allCount ? 'All notes (' + allCount + ')' : 'All notes'));
  }

  function renderDrawer() {
    if (!drawer) return;
    const entry = getOrBuildEntry(activeKey);
    const meta = scopeMeta(activeKey);
    const allEntries = Object.values(store.entries).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

    // Header
    const subtitleParts = [];
    if (activeTab === 'all') {
      subtitleParts.push(allEntries.length === 1 ? '1 saved note' : allEntries.length + ' saved notes');
    } else {
      if (meta.scope === 'global') subtitleParts.push('Available everywhere in Schoology');
      else if (meta.scope === 'course') subtitleParts.push('Course scratchpad');
      else subtitleParts.push(meta.courseName ? meta.courseName + ' · ' + meta.scope : meta.scope);
    }

    const exportBtn = activeTab === 'editor'
      ? h('button', {
          type: 'button',
          class: 'sgyr-icon-button',
          title: 'Export note as Markdown',
          'aria-label': 'Export note as Markdown',
          on: { click: () => downloadMarkdown(slugify(entry.title) + '.md', entryToMarkdown(getOrBuildEntry(activeKey))) }
        }, icon('download', { size: 16 }))
      : null;

    const head = h('header', { class: 'sgyr-notes__head' },
      h('div', { class: 'sgyr-notes__head-info' },
        h('span', { class: 'sgyr-notes__head-icon' }, icon('note', { size: 18 })),
        h('div', { class: 'sgyr-notes__head-text' },
          h('h2', { class: 'sgyr-notes__title' }, activeTab === 'all' ? 'All Quick Notes' : (meta.title || 'Quick Notes')),
          h('p', { class: 'sgyr-notes__subtitle' }, subtitleParts.join(' · ')))),
      h('div', { class: 'sgyr-notes__head-actions' },
        exportBtn,
        h('button', {
          type: 'button',
          class: 'sgyr-icon-button',
          title: 'Close Quick Notes (Esc)',
          'aria-label': 'Close Quick Notes',
          on: { click: () => close() }
        }, icon('close', { size: 18 }))));

    // Scope Tabs
    const tabs = buildScopeTabs(
      activeKey,
      activeTab,
      allEntries.length,
      true,
      (k) => { activeTab = 'editor'; activeKey = k; renderDrawer(); },
      () => { activeTab = 'all'; renderDrawer(); }
    );

    // Body
    const body = h('div', { class: 'sgyr-notes__body' });
    if (activeTab === 'all') {
      body.append(buildAllNotesView(allEntries));
    } else {
      body.append(buildEditorView(entry));
    }

    drawer.replaceChildren(head, tabs, body);
  }

  function renderFlyout(options) {
    const opts = options || {};
    detectContext();
    let flyTab = 'editor';
    let flyKey = context.primaryKey || 'global';
    const root = h('div', { class: 'sgyr-am-notes' });

    function draw() {
      const entry = getOrBuildEntry(flyKey);
      const meta = scopeMeta(flyKey);
      const allEntries = Object.values(store.entries).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));

      const head = h('div', { class: 'sgyr-qs__head sgyr-am-notes__head' },
        h('button', {
          type: 'button',
          class: 'sgyr-icon-button sgyr-qs__back',
          'aria-label': 'Back to menu',
          on: { click: () => { if (pendingFlush) pendingFlush(); if (opts.onBack) opts.onBack(); } }
        }, icon('arrowLeft', { size: 18 })),
        h('h2', { class: 'sgyr-qs__title' }, flyTab === 'all' ? 'All Quick Notes' : (meta.title || 'Quick Notes')),
        opts.onOpenDrawer ? h('button', {
          type: 'button',
          class: 'sgyr-icon-button',
          title: 'Open in side drawer',
          'aria-label': 'Open in side drawer',
          on: { click: () => { if (pendingFlush) pendingFlush(); opts.onOpenDrawer(flyTab === 'editor' ? flyKey : null); } }
        }, icon('external', { size: 16 })) : null);

      const tabs = buildScopeTabs(
        flyKey,
        flyTab,
        allEntries.length,
        false,
        (k) => { if (pendingFlush) pendingFlush(); flyTab = 'editor'; flyKey = k; draw(); },
        () => { if (pendingFlush) pendingFlush(); flyTab = 'all'; draw(); }
      );

      const body = h('div', { class: 'sgyr-notes__body sgyr-am-notes__body' });
      if (flyTab === 'all') {
        body.append(buildAllNotesView(allEntries, {
          onOpenEntry: (k) => { flyKey = k; flyTab = 'editor'; draw(); },
          onRerender: draw
        }));
      } else {
        body.append(buildEditorView(entry));
      }
      root.replaceChildren(head, tabs, body);
    }

    draw();
    return root;
  }

  function buildEditorView(entry) {
    const frag = document.createDocumentFragment();
    let draft = Object.assign({}, entry, { todos: Array.isArray(entry.todos) ? entry.todos.map((t) => Object.assign({}, t)) : [] });

    // Pinned Reminder (non-global scopes)
    if (draft.scope !== 'global') {
      const pinInput = h('input', {
        type: 'text',
        class: 'sgyr-notes__pin-input',
        value: draft.pinned || '',
        maxlength: '280',
        placeholder: draft.scope === 'course'
          ? 'Pin a class reminder (office hours, room #, exam date)…'
          : 'Pin a reminder to show at the top of this page…',
        on: {
          input: () => {
            draft.pinned = pinInput.value;
            scheduleSave(draft);
          },
          blur: () => {
            if (pendingFlush) pendingFlush();
          }
        }
      });
      frag.append(h('div', { class: 'sgyr-notes__pin-field' },
        h('label', { class: 'sgyr-notes__section-label' }, icon('pin', { size: 13 }), h('span', null, 'Pinned page banner')),
        pinInput));
    }

    // Checklist Section
    const todosWrap = h('div', { class: 'sgyr-notes__todos' });

    function renderTodos() {
      const total = draft.todos.length;
      const doneCount = draft.todos.filter((t) => t.done).length;
      const clearBtn = doneCount > 0
        ? h('button', {
            type: 'button',
            class: 'sgyr-notes__text-btn',
            on: {
              click: () => {
                draft.todos = draft.todos.filter((t) => !t.done);
                flushSave(draft);
                renderTodos();
              }
            }
          }, 'Clear done')
        : null;

      const header = h('div', { class: 'sgyr-notes__todos-head' },
        h('span', { class: 'sgyr-notes__section-label' },
          icon('checkCircle', { size: 13 }),
          h('span', null, total ? 'Checklist · ' + doneCount + '/' + total : 'Checklist')),
        clearBtn);

      const list = h('ul', { class: 'sgyr-notes__todo-list' },
        ...draft.todos.map((item) => {
          const cb = h('input', {
            type: 'checkbox',
            checked: item.done ? 'checked' : null,
            on: {
              change: () => {
                item.done = cb.checked;
                flushSave(draft);
                renderTodos();
              }
            }
          });
          return h('li', { class: 'sgyr-notes__todo-item' + (item.done ? ' is-done' : '') },
            h('label', { class: 'sgyr-notes__todo-label' },
              cb,
              h('span', null, item.text)),
            h('button', {
              type: 'button',
              class: 'sgyr-notes__todo-del',
              'aria-label': 'Remove item',
              title: 'Remove item',
              on: {
                click: () => {
                  draft.todos = draft.todos.filter((t) => t.id !== item.id);
                  flushSave(draft);
                  renderTodos();
                }
              }
            }, icon('close', { size: 13 })));
        }));

      const addInput = h('input', {
        type: 'text',
        class: 'sgyr-notes__todo-input',
        placeholder: 'Add a task and press Enter…',
        maxlength: '400'
      });
      const addForm = h('form', {
        class: 'sgyr-notes__todo-add',
        on: {
          submit: (e) => {
            e.preventDefault();
            const val = addInput.value.trim();
            if (!val) return;
            draft.todos.push({ id: uid(), text: val, done: false });
            flushSave(draft);
            renderTodos();
            const nextInput = todosWrap.querySelector('.sgyr-notes__todo-input');
            if (nextInput) nextInput.focus();
          }
        }
      }, addInput, h('button', { type: 'submit', class: 'sgyr-button sgyr-button--ghost sgyr-notes__todo-btn' }, 'Add'));

      todosWrap.replaceChildren(header, draft.todos.length ? list : null, addForm);
    }

    renderTodos();
    frag.append(todosWrap);

    // Scratchpad Section
    const countWords = (val) => {
      const m = String(val || '').trim().match(/\S+/g);
      const n = m ? m.length : 0;
      return n === 1 ? '1 word' : n + ' words';
    };

    const textarea = h('textarea', {
      class: 'sgyr-notes__textarea',
      placeholder: 'Jot down notes, formulas, links, or questions…',
      'aria-label': 'Scratchpad notes',
      on: {
        input: () => {
          draft.text = textarea.value;
          if (wordsEl) wordsEl.textContent = countWords(textarea.value);
          scheduleSave(draft);
        },
        blur: () => {
          if (pendingFlush) pendingFlush();
        }
      }
    });
    textarea.value = draft.text || '';

    function insertSnippet(snippet) {
      const start = typeof textarea.selectionStart === 'number' ? textarea.selectionStart : textarea.value.length;
      const end = typeof textarea.selectionEnd === 'number' ? textarea.selectionEnd : textarea.value.length;
      const before = textarea.value.slice(0, start);
      const after = textarea.value.slice(end);
      const prefix = before && !before.endsWith('\n') && !before.endsWith(' ') ? '\n' : '';
      textarea.value = before + prefix + snippet + after;
      const caret = (before + prefix + snippet).length;
      textarea.focus();
      textarea.setSelectionRange(caret, caret);
      draft.text = textarea.value;
      if (wordsEl) wordsEl.textContent = countWords(textarea.value);
      flushSave(draft);
    }

    wordsEl = h('span', { class: 'sgyr-notes__meta-text' }, countWords(textarea.value));
    statusTextEl = h('span', { class: 'sgyr-notes__meta-text', role: 'status', 'aria-live': 'polite' },
      draft.updatedAt ? 'Saved' : '');

    const copyBtn = h('button', {
      type: 'button',
      class: 'sgyr-notes__chip',
      on: {
        click: () => {
          const md = entryToMarkdown(draft);
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(md).then(() => {
              if (statusTextEl) statusTextEl.textContent = 'Copied Markdown';
            }).catch(() => {});
          }
        }
      }
    }, 'Copy .md');

    const padWrap = h('div', { class: 'sgyr-notes__pad' },
      h('div', { class: 'sgyr-notes__pad-head' },
        h('span', { class: 'sgyr-notes__section-label' }, icon('fileText', { size: 13 }), h('span', null, 'Scratchpad')),
        h('div', { class: 'sgyr-notes__chips' },
          h('button', {
            type: 'button',
            class: 'sgyr-notes__chip',
            on: {
              click: () => {
                const stamp = new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
                insertSnippet('[' + stamp + '] ');
              }
            }
          }, '+ Timestamp'),
          h('button', {
            type: 'button',
            class: 'sgyr-notes__chip',
            on: {
              click: () => {
                const label = cleanTitle(document.title) || 'Schoology page';
                insertSnippet('[' + label + '](' + location.href + ')\n');
              }
            }
          }, '+ Page link'),
          copyBtn)),
      textarea,
      h('div', { class: 'sgyr-notes__foot' }, wordsEl, statusTextEl));

    frag.append(padWrap);
    return frag;
  }

  function buildAllNotesView(entries, opts) {
    const viewOpts = opts || {};
    const onOpenEntry = viewOpts.onOpenEntry || ((key) => { activeKey = key; activeTab = 'editor'; renderDrawer(); });
    const onRerender = viewOpts.onRerender || renderDrawer;
    const wrap = h('div', { class: 'sgyr-notes__all' });
    const searchInput = h('input', {
      type: 'search',
      class: 'sgyr-notes__search',
      placeholder: 'Search notes, classes, checklists, pins…',
      value: searchQuery,
      'aria-label': 'Search all saved notes'
    });

    const listWrap = h('div', { class: 'sgyr-notes__list' });
    const undoWrap = h('div', { class: 'sgyr-notes__undo', hidden: !lastDeleted });

    function renderUndo() {
      if (!lastDeleted) {
        undoWrap.hidden = true;
        undoWrap.replaceChildren();
        return;
      }
      undoWrap.hidden = false;
      undoWrap.replaceChildren(
        h('span', null, 'Deleted “' + lastDeleted.title + '”.'),
        h('button', {
          type: 'button',
          class: 'sgyr-notes__text-btn',
          on: {
            click: () => {
              const restore = lastDeleted;
              lastDeleted = null;
              clearTimeout(undoTimer);
              const next = Object.assign({}, store.entries, { [restore.key]: restore });
              store = { version: 1, entries: next };
              SGYR.settingsStore.kv.set(STORAGE_KEY, store).catch(() => {});
              updateFabBadge();
              renderPinBanner();
              onRerender();
            }
          }
        }, 'Undo'));
    }

    function renderList() {
      const q = searchQuery.trim().toLowerCase();
      const filtered = entries.filter((e) => {
        if (!q) return true;
        const hay = [
          e.title,
          e.courseName,
          e.pinned,
          e.text,
          ...(Array.isArray(e.todos) ? e.todos.map((t) => t.text) : [])
        ].filter(Boolean).join('\n').toLowerCase();
        return hay.includes(q);
      });

      if (!filtered.length) {
        listWrap.replaceChildren(
          h('div', { class: 'sgyr-notes__empty' },
            icon('note', { size: 24 }),
            h('p', null, q ? 'No notes match “' + searchQuery.trim() + '”.' : 'No saved notes yet. Switch to a course or assignment tab to start writing.')));
        return;
      }

      listWrap.replaceChildren(...filtered.map((e) => {
        const openTodos = Array.isArray(e.todos) ? e.todos.filter((t) => !t.done).length : 0;
        const snippet = (e.text || '').trim().split('\n')[0] || '';
        const scopeLabel = e.scope === 'global' ? 'General' : e.scope === 'course' ? 'Course' : e.scope === 'assignment' ? 'Assignment' : 'Material';

        return h('article', { class: 'sgyr-notes__card' },
          h('div', { class: 'sgyr-notes__card-top' },
            h('button', {
              type: 'button',
              class: 'sgyr-notes__card-open',
              on: {
                click: () => onOpenEntry(e.key)
              }
            },
              h('span', { class: 'sgyr-notes__scope-badge' }, scopeLabel),
              h('strong', { class: 'sgyr-notes__card-title' }, e.title || e.key),
              e.courseName && e.scope !== 'course' ? h('span', { class: 'sgyr-notes__card-course' }, e.courseName) : null),
            h('div', { class: 'sgyr-notes__card-actions' },
              e.url ? h('a', {
                href: e.url,
                class: 'sgyr-icon-button',
                title: 'Go to page',
                'aria-label': 'Go to ' + (e.title || 'page')
              }, icon('external', { size: 14 })) : null,
              h('button', {
                type: 'button',
                class: 'sgyr-icon-button',
                title: 'Delete note',
                'aria-label': 'Delete note ' + (e.title || ''),
                on: {
                  click: () => {
                    lastDeleted = Object.assign({}, e);
                    clearTimeout(undoTimer);
                    undoTimer = setTimeout(() => {
                      lastDeleted = null;
                      if (undoWrap.isConnected) renderUndo();
                    }, 5000);
                    const next = Object.assign({}, store.entries);
                    delete next[e.key];
                    store = { version: 1, entries: next };
                    SGYR.settingsStore.kv.set(STORAGE_KEY, store).catch(() => {});
                    updateFabBadge();
                    renderPinBanner();
                    onRerender();
                  }
                }
              }, icon('close', { size: 14 })))),
          e.pinned && e.pinned.trim() ? h('p', { class: 'sgyr-notes__card-pin' }, icon('pin', { size: 12 }), h('span', null, e.pinned.trim())) : null,
          snippet ? h('p', { class: 'sgyr-notes__card-preview' }, snippet.slice(0, 140)) : null,
          (openTodos || e.updatedAt) ? h('p', { class: 'sgyr-notes__card-meta' },
            [openTodos ? (openTodos === 1 ? '1 open task' : openTodos + ' open tasks') : '', e.updatedAt ? 'Updated ' + formatDateStamp(new Date(e.updatedAt)) : ''].filter(Boolean).join(' · ')) : null);
      }));
    }

    searchInput.addEventListener('input', () => {
      searchQuery = searchInput.value;
      renderList();
    });

    renderUndo();
    renderList();

    const exportAllRow = entries.length
      ? h('div', { class: 'sgyr-notes__all-foot' },
          h('button', {
            type: 'button',
            class: 'sgyr-button sgyr-button--ghost',
            on: {
              click: () => {
                const md = entries.map((e) => entryToMarkdown(e)).join('\n---\n\n');
                downloadMarkdown('schoology-notes-' + formatDateStamp(new Date()) + '.md', md);
              }
            }
          }, icon('download', { size: 15 }), h('span', null, 'Export all (.md)')))
      : null;

    wrap.append(
      h('div', { class: 'sgyr-notes__search-row' }, icon('search', { size: 15 }), searchInput),
      undoWrap,
      listWrap,
      exportAllRow
    );
    return wrap;
  }

  /* Open / Close / Navigation --------------------------------------------- */

  function ensureDrawer() {
    if (drawer) return drawer;
    drawer = owned(h('aside', {
      id: 'sgyr-notes',
      class: 'sgyr-notes-drawer',
      role: 'complementary',
      'aria-label': 'Quick Notes',
      hidden: true
    }));
    drawer.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    }, { signal: SGYR.session.signal });
    document.body.append(drawer);
    return drawer;
  }

  function openKey(key) {
    if (!running) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    detectContext();
    customScope = null;
    activeKey = key || context.primaryKey || 'global';
    activeTab = 'editor';
    openState = true;
    ensureDrawer();
    drawer.hidden = false;
    if (fab) fab.setAttribute('aria-expanded', 'true');
    syncFabVisibility();
    renderDrawer();
    const target = drawer.querySelector('.sgyr-notes__textarea, .sgyr-notes__search');
    if (target) setTimeout(() => target.focus(), 40);
  }

  function open() {
    openKey(context.primaryKey || 'global');
  }

  function openFor(scope) {
    if (!running) return;
    if (!scope || !scope.key) {
      open();
      return;
    }
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    detectContext();
    customScope = {
      key: scope.key,
      scope: scope.scope || 'material',
      tabLabel: scope.tabLabel || (scope.title && scope.title.length > 18 ? scope.title.slice(0, 17) + '…' : (scope.title || 'This item')),
      title: scope.title || 'Quick Notes',
      courseId: scope.courseId || context.courseId || '',
      courseName: scope.courseName || context.courseName || '',
      url: scope.url || location.pathname
    };
    activeKey = customScope.key;
    activeTab = 'editor';
    openState = true;
    ensureDrawer();
    drawer.hidden = false;
    if (fab) fab.setAttribute('aria-expanded', 'true');
    syncFabVisibility();
    renderDrawer();
    const target = drawer.querySelector('.sgyr-notes__textarea');
    if (target) setTimeout(() => target.focus(), 40);
  }

  function close() {
    if (!openState) return;
    if (pendingFlush) pendingFlush();
    openState = false;
    if (drawer) drawer.hidden = true;
    if (fab) fab.setAttribute('aria-expanded', 'false');
    syncFabVisibility();
    if (returnFocus && returnFocus.isConnected && typeof returnFocus.focus === 'function') {
      returnFocus.focus();
    } else if (fab && fab.isConnected && !fab.hidden) {
      fab.focus();
    }
    returnFocus = null;
  }

  function toggle() {
    if (openState) close();
    else open();
  }

  function onNavigate() {
    if (!running) return;
    customScope = null;
    detectContext();
    updateFabBadge();
    renderPinBanner();
    if (openState && activeTab === 'editor') {
      activeKey = context.primaryKey || 'global';
      renderDrawer();
    }
  }

  function start() {
    if (running) return;
    running = true;
    detectContext();
    buildFab();
    loadStore().then(() => {
      if (!running) return;
      detectContext();
      updateFabBadge();
      renderPinBanner();
      if (openState) renderDrawer();
    });

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      storageListener = (changes, area) => {
        if (area !== 'local' || !changes[STORAGE_KEY]) return;
        const val = changes[STORAGE_KEY].newValue;
        store = (val && typeof val === 'object' && val.entries) ? { version: 1, entries: Object.assign({}, val.entries) } : { version: 1, entries: {} };
        updateFabBadge();
        renderPinBanner();
        refreshAllNotesCount();
        if (openState && activeTab === 'all') renderDrawer();
      };
      chrome.storage.onChanged.addListener(storageListener);
    }

    SGYR.destinations && SGYR.destinations.load && SGYR.destinations.load().then(() => {
      if (!running) return;
      detectContext();
      renderPinBanner();
    }).catch(() => {});

    window.addEventListener('keydown', (e) => {
      if (!openState || e.key !== 'Escape' || e.defaultPrevented) return;
      if (SGYR.palette && SGYR.palette.isOpen) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      close();
    }, { signal: SGYR.session.signal });

    window.addEventListener('beforeunload', () => {
      if (pendingFlush) pendingFlush();
    }, { signal: SGYR.session.signal });
  }

  function stop() {
    if (!running) return;
    if (pendingFlush) pendingFlush();
    running = false;
    openState = false;
    customScope = null;
    clearTimeout(saveTimer);
    clearTimeout(undoTimer);
    saveTimer = 0;
    pendingFlush = null;
    undoTimer = 0;
    if (storageListener && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.removeListener(storageListener);
    }
    storageListener = null;
    SGYR.appearance.setFlag('notes-fab', null);
    if (fab) fab.remove();
    if (drawer) drawer.remove();
    if (pinBanner) pinBanner.remove();
    fab = null;
    drawer = null;
    pinBanner = null;
    statusTextEl = null;
    wordsEl = null;
    returnFocus = null;
  }

  function onSettings() {
    if (!running) return;
    syncFabVisibility();
  }

  SGYR.notes = Object.freeze({
    start,
    stop,
    open,
    openKey,
    close,
    toggle,
    openFor,
    onNavigate,
    onSettings,
    renderFlyout,
    get isOpen() { return openState; }
  });
})();
