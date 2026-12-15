/*
 * Redesign for Schoology — command palette (Ctrl+K / Cmd+K).
 *
 * Accessibility
 *  - A <dialog> opened with show() and marked aria-modal, over a backdrop of
 *    its own: Tab stays inside it, Escape and the backdrop close it, and
 *    focus returns to where it was. (showModal() made the whole page inert,
 *    which restyles every element on open and again on close: ~100 ms each
 *    on Home.)
 *  - The search field is a combobox controlling a listbox; the highlighted
 *    option is exposed through aria-activedescendant and aria-selected.
 *  - Result counts and the empty state are announced politely.
 *
 * Results are real destinations only: links observed in Schoology's own
 * header/menus, courses and groups discovered from Schoology pages, and
 * To-Do items present on the current page.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.palette) return;

  const { h, owned, icon } = SGYR.dom;
  // Answer: replies to questions ("next class", "what's due friday"), from content/search-brain.js.
  // Searches: your recent searches, shown while the box is empty.
  const GROUP_ORDER = ['Answer', 'Searches', 'Recent', 'Due soon', 'Go to', 'Courses', 'Materials', 'Groups', 'Actions'];
  // Materials only show for a typed search (there can be hundreds).
  const GROUP_LIMIT = { Answer: 0, Searches: 4, Recent: 5, 'Due soon': 5, 'Go to': 12, Courses: 40, Materials: 0, Groups: 12, Actions: 8 };
  const GROUP_LIMIT_QUERY = { Answer: 9, Searches: 0, Recent: 4, 'Due soon': 5, 'Go to': 6, Courses: 8, Materials: 8, Groups: 5, Actions: 5 };
  const SEARCHES_KEY = 'sgyrRecentSearches';
  const PREFIX_GROUPS = { '>': ['Actions'], '@': ['Courses', 'Groups'], '!': ['Due soon'] };
  const KIND_ICON = { folder: 'folder', link: 'link', discussion: 'discussion' };
  const KIND_LABEL = { folder: 'Folder', link: 'Link', discussion: 'Discussion', assignment: 'Assignment', test: 'Test or quiz', page: 'Page', file: 'File' };

  let dialog = null;
  let backdrop = null;
  let input = null;
  let listbox = null;
  let emptyState = null;
  let statusEl = null;
  let helpView = null;
  let options = []; // [{ item, el }]
  let activeIndex = -1;
  let returnFocus = null;
  let mode = 'search';
  let directory = { courses: [], groups: [] };
  let statusTimer = 0;
  let cachedDue = []; // To-Do list saved on the last home visit
  let library = { materials: [], recent: [] }; // SGYR.library.items()
  let subjectMap = new Map();
  let embedded = null; // { field } while results show inside the account menu
  let cachedPool = null;
  let poolAt = 0; // when cachedPool was built
  let renderedFor = null; // { pool, raw, box } of the list on screen
  let scrollRaf = 0;
  let recentSearches = []; // newest first (kv SEARCHES_KEY)

  /* ------------------------------------------------------------------ */
  /* Items                                                               */
  /* ------------------------------------------------------------------ */

  function settings() {
    return SGYR.state.settings || SGYR.settingsStore.defaults();
  }

  function shortcutFor(actionId) {
    const s = settings();
    if (!s.shortcutsEnabled || !actionId) return '';
    return s.shortcuts[actionId] || '';
  }

  /** Feature pack actions (content/features.js). */
  function featureActions() {
    const F = SGYR.features;
    if (!F) return [];
    const out = [
      { id: 'action-study', group: 'Actions', title: F.studyHallNow() ? 'Study hall plan' : 'Priorities', subtitle: 'What to work on next, most important first', icon: 'target', keywords: 'study hall priorities plan todo what next focus homework free period', run: () => F.openStudyHall() },
      { id: 'action-planner', group: 'Actions', title: 'Week planner', subtitle: 'The next five school days: classes, due work and tests', icon: 'grid', keywords: 'week planner plan agenda tomorrow due tests schedule', shortcutId: 'planner', run: () => F.openPlanner() },
      { id: 'action-focus', group: 'Actions', title: F.isFocus() ? 'Leave focus mode' : 'Focus mode', subtitle: 'Hide side columns, feeds and pop-outs', icon: 'eye', keywords: 'focus mode distraction free zen hide', shortcutId: 'focus', run: () => F.toggleFocus() },
      { id: 'action-print-grades', group: 'Actions', title: 'Print grades', subtitle: 'A clean copy of the Grade Report (or save it as a PDF)', icon: 'download', keywords: 'print pdf grades report export', run: () => { if (/^\/grades/.test(location.pathname)) window.print(); else location.assign('/grades/grades#print'); } },
      { id: 'action-submit-school', group: 'Actions', title: 'Submit my school', subtitle: 'Share your bell times and days off with classmates', icon: 'users', keywords: 'submit add community school share bells rotation', run: () => SGYR.schoolSubmit && SGYR.schoolSubmit.open() },
      { id: 'action-share-schedule', group: 'Actions', title: 'Share school schedule', subtitle: 'Save bells, rotation and days off as a file', icon: 'download', keywords: 'share export school schedule bells rotation file friend', run: () => F.exportSchedule() }
    ];
    // "next class" is answered by content/search-brain.js.
    return out;
  }

  function actionItems() {
    const s = settings();
    const scheme = SGYR.appearance.effectiveScheme(s);
    const minimal = !!(SGYR.minimal && SGYR.minimal());
    const todayOn = !!(SGYR.todayEnabled && SGYR.todayEnabled());
    const items = [
      {
        id: 'action-changelog',
        group: 'Actions',
        title: 'What’s new',
        subtitle: 'The changelog — every release',
        icon: 'sparkle',
        keywords: 'changelog whats new updates version release notes',
        run: () => SGYR.quickSettings && SGYR.quickSettings.openChangelog()
      },
      todayOn ? {
        id: 'action-today',
        group: 'Actions',
        title: 'Open Today',
        subtitle: 'Your widget dashboard',
        icon: 'grid',
        keywords: 'today dashboard widgets overview',
        shortcutId: 'today',
        run: () => SGYR.today && SGYR.today.open()
      } : null,
      {
        id: 'action-notes',
        group: 'Actions',
        title: 'Open Quick Notes',
        subtitle: 'Scratchpad & checklists for this class or assignment',
        icon: 'note',
        keywords: 'notes scratchpad notebook memo checklist pin reminder',
        shortcutId: 'notes',
        run: () => SGYR.notes && SGYR.notes.open()
      },
      {
        id: 'action-theme',
        group: 'Actions',
        title: scheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        icon: scheme === 'dark' ? 'sun' : 'moon',
        keywords: 'theme appearance dark light mode night',
        shortcutId: 'toggleTheme',
        run: () => SGYR.shortcuts && SGYR.shortcuts.toggleTheme()
      },
      {
        id: 'action-contrast',
        group: 'Actions',
        title: s.theme === 'contrast' ? 'Turn off high contrast' : 'Turn on high contrast',
        icon: 'contrast',
        keywords: 'accessibility contrast vision',
        run: () => SGYR.settingsStore.save(s.theme === 'contrast' ? { theme: s.baseTheme } : { theme: 'contrast', baseTheme: s.theme === 'contrast' ? s.baseTheme : s.theme })
      },
      {
        id: 'action-guide',
        group: 'Actions',
        title: 'Search guide',
        subtitle: 'What you can type here, with examples',
        icon: 'sparkle',
        keywords: 'help guide what can i search ask questions examples tips commands natural language',
        guide: true,
        keepOpen: true
      },
      {
        id: 'action-shortcuts',
        group: 'Actions',
        title: 'Show keyboard shortcuts',
        icon: 'keyboard',
        keywords: 'help keys hotkeys',
        shortcutId: 'help',
        keepOpen: true,
        run: () => showHelp()
      },
      {
        id: 'action-customize-courses',
        group: 'Actions',
        title: 'Customize courses',
        subtitle: 'Hide courses or fix period labels',
        icon: 'book',
        keywords: 'hide courses periods schedule edit menu',
        run: () => SGYR.courseEditor && SGYR.courseEditor.open()
      },
      {
        id: 'action-schedule',
        group: 'Actions',
        title: 'School schedule',
        subtitle: 'Today’s day, days off and bell times',
        icon: 'calendar',
        keywords: 'day rotation bell times periods schedule no school snow holiday',
        run: () => SGYR.scheduleUI && SGYR.scheduleUI.open()
      },
      {
        id: 'action-export-ics',
        group: 'Actions',
        title: 'Export class schedule',
        subtitle: 'Download an .ics for Apple or Google Calendar',
        icon: 'calendar',
        keywords: 'ics calendar export google apple outlook download classes schedule',
        run: () => SGYR.scheduleUI && SGYR.scheduleUI.exportIcs('year')
      },
      minimal ? null : {
        id: 'action-tour',
        group: 'Actions',
        title: 'Take the tour',
        subtitle: 'A quick look at what the redesign adds',
        icon: 'sparkle',
        keywords: 'tour welcome help intro guide walkthrough onboarding',
        run: () => SGYR.tour && SGYR.tour.start(true)
      },
      {
        id: 'action-quick-settings',
        group: 'Actions',
        title: 'Redesign settings',
        icon: 'sliders',
        keywords: 'theme text size density motion quick settings',
        run: () => SGYR.quickSettings && SGYR.quickSettings.open()
      },
      {
        id: 'action-settings',
        group: 'Actions',
        title: 'All settings',
        icon: 'sliders',
        keywords: 'options preferences settings text size font accessibility theme shortcuts backup',
        run: () => SGYR.allSettings && SGYR.allSettings.open()
      },
      {
        id: 'action-restore',
        group: 'Actions',
        title: 'Restore original Schoology appearance',
        subtitle: 'Turn the redesign back on from the extension’s toolbar button',
        icon: 'restore',
        keywords: 'disable turn off original classic',
        run: () => SGYR.settingsStore.save({ enabled: false })
      },
      ...featureActions()
    ].filter(Boolean);
    return items;
  }

  /** Same page, different spelling: "https://site/assignment/1/info" = "/assignment/1". */
  const samePage = (url) => {
    let u = String(url || '');
    if (u.startsWith(location.origin)) u = u.slice(location.origin.length);
    return u.replace(/[?#].*$/, '').replace(/\/info\/?$/, '').replace(/\/$/, '');
  };

  /** Put text in the search box (the dialog's, or the account menu's) and search. */
  function setQuery(text) {
    if (embedded && embedded.field) {
      embedded.field.value = text;
      embedded.field.dispatchEvent(new Event('input', { bubbles: true }));
      embedded.field.focus();
      return;
    }
    input.value = text;
    showSearch(true);
  }

  /** Keep what was searched when a result is picked (newest first, 8 at most). */
  function rememberSearch() {
    const text = input && input.value.trim();
    if (!text || text.length < 2 || /^[>@!?]+$/.test(text)) return;
    recentSearches = [text].concat(recentSearches.filter((t) => t.toLowerCase() !== text.toLowerCase())).slice(0, 8);
    SGYR.settingsStore.kv.set(SEARCHES_KEY, recentSearches).catch(() => {});
    renderedFor = null;
  }

  /** The To-Do list: live on Home, else the copy saved on the last Home visit. */
  function dueItems() {
    const live = SGYR.homePage && SGYR.homePage.dueSoon ? SGYR.homePage.dueSoon(Infinity) : [];
    return live.length ? live : cachedDue;
  }

  function allItems(query) {
    const items = [];
    // Each page is listed once: To-Do first, then Recent, then Materials.
    const seenUrls = new Set();
    // On home the live To-Do list; elsewhere the copy saved on the last
    // home visit. All of it is searchable; 5 show with an empty query.
    const live = SGYR.homePage && SGYR.homePage.dueSoon ? SGYR.homePage.dueSoon(Infinity) : [];
    const due = (live.length ? live : cachedDue).slice(0, query ? Infinity : 5);
    for (const task of due) {
      seenUrls.add(samePage(task.url));
      items.push({
        id: 'due-' + task.url,
        group: 'Due soon',
        title: task.title,
        subtitle: [task.statusLabel, task.course].filter(Boolean).join(' · '),
        icon: task.state === 'overdue' ? 'alert' : 'clock',
        url: task.url,
        keywords: task.course
      });
    }
    for (const r of library.recent) {
      if (seenUrls.has(samePage(r.u))) continue;
      seenUrls.add(samePage(r.u));
      items.push({
        id: 'recent-' + r.u,
        group: 'Recent',
        title: r.t,
        subtitle: [KIND_LABEL[r.k] || '', r.c].filter(Boolean).join(' · '),
        icon: KIND_ICON[r.k] || (r.k === 'folder' ? 'folder' : 'clock'),
        url: r.u,
        keywords: (r.c || '') + ' recent'
      });
    }
    if (query) {
      for (const m of library.materials) {
        if (seenUrls.has(samePage(m.url))) continue;
        seenUrls.add(samePage(m.url));
        items.push({
          id: 'material-' + m.url,
          group: 'Materials',
          title: m.title,
          subtitle: [m.course, m.folder, KIND_LABEL[m.kind]].filter(Boolean).join(' · '),
          icon: KIND_ICON[m.kind] || 'fileText',
          url: m.url,
          keywords: [m.course, m.folder].join(' ')
        });
      }
    }
    for (const dest of SGYR.destinations.STATIC) {
      items.push({ id: 'go-' + dest.id, group: 'Go to', title: dest.title, icon: dest.icon, url: dest.url, keywords: dest.keywords, shortcutId: dest.shortcut });
    }
    // Visible courses first; sections of one course with identical labels
    // (e.g. two "Lunch Semester · Period 7") are listed once.
    const seenLabels = new Set();
    const ordered = SGYR.courseNames.sortCourses(directory.courses)
      .sort((a, b) => Number(SGYR.courseNames.isHidden(a.id)) - Number(SGYR.courseNames.isHidden(b.id)));
    for (const course of ordered) {
      const shown = SGYR.courseNames.display(course.title, course.section, course.id);
      const label = shown.name + '|' + shown.meta;
      if (seenLabels.has(label)) continue;
      seenLabels.add(label);
      // Search matches both the simpler and the official name ("Eng", "English").
      items.push({ id: 'course-' + course.id, group: 'Courses', title: shown.name, subtitle: shown.meta, icon: 'book', subject: subjectMap.get(String(course.id)), aliases: [course.title], url: course.url, keywords: 'course class ' + course.title + ' ' + (course.section || '') });
    }
    for (const group of directory.groups) {
      items.push({ id: 'group-' + group.id, group: 'Groups', title: group.title, icon: 'users', url: group.url, keywords: 'group' });
    }
    items.push(...actionItems());
    return items;
  }

  /* ------------------------------------------------------------------ */
  /* Matching                                                            */
  /* ------------------------------------------------------------------ */

  const WORD_SPLIT = /[\s\-–:·()/&,]+/;

  /** Lower-cased search fields, computed once per item (not per keystroke). */
  function prep(item) {
    if (item._t !== undefined) return item;
    const title = item.title.toLowerCase();
    item._t = title;
    item._hay = [title, item.subtitle || '', item.keywords || '', item.group].join(' ').toLowerCase();
    item._names = [title, ...(item.aliases || []).map((a) => a.toLowerCase())].map((name) => ({
      name,
      words: name.split(/[\s\-–:·()/]+/),
      initials: name.split(/[\s\-–:·()/&]+/).filter(Boolean).map((w) => w[0]).join('')
    }));
    item._words = [item.subtitle || '', item.keywords || ''].join(' ').toLowerCase().split(WORD_SPLIT);
    // Words a typo can match ("calender" → Calendar): title and aliases first.
    item._fuzzy = Array.from(new Set(item._names.flatMap((n) => n.words).concat(item._words).filter((w) => w.length >= 4)));
    return item;
  }

  const closeTo = (a, b) => !!(SGYR.ask && SGYR.ask.closeTo(a, b));

  /** A token found exactly, or as a typo of a word (multi-word searches). */
  function hasToken(item, t) {
    return item._hay.includes(t) || (t.length >= 4 && item._fuzzy.some((w) => closeTo(t, w)));
  }

  function score(item, query, tokens) {
    prep(item);
    const title = item._t;
    if (tokens.length > 1) {
      if (title.startsWith(query) || title.includes(' ' + query)) return 95;
      if (tokens.every((t) => item._hay.includes(t))) return 60 + (title.startsWith(tokens[0]) ? 10 : 0);
      return tokens.every((t) => hasToken(item, t)) ? 40 : 0;
    }
    const q = tokens[0];
    // Courses also match their official name ("AP Computer Science A").
    let best = 0;
    for (const n of item._names) {
      let v = 0;
      if (n.name === q) v = 100;
      else if (n.name.startsWith(q)) v = 90;
      else if (n.words.some((word) => word.startsWith(q))) v = 80;
      else if (n.name.includes(q)) v = 70;
      else if (q.length >= 2 && n.initials.startsWith(q)) v = 60;
      if (v > best) best = v;
    }
    if (best) return best;
    // Other fields (official name, course, keywords): whole-word starts only,
    // so "chem" no longer matches "theme" or "Lunch Semester".
    if (item._words.some((word) => word.startsWith(q))) return 50;
    // A typo ("calender", "chemestry", "grdaes").
    if (q.length >= 4 && item._fuzzy.some((w) => closeTo(q, w))) return 35;
    return 0;
  }

  /** score(), then again without filler words ("open my english class" → "english"). */
  function scoreQuery(item, query, tokens, plain) {
    const s = score(item, query, tokens);
    if (s || !plain) return s;
    return Math.max(0, score(item, plain.query, plain.tokens) - 5);
  }

  function highlight(title, query) {
    const q = query.split(/\s+/).filter(Boolean)[0] || '';
    const at = q ? title.toLowerCase().indexOf(q) : -1;
    if (at < 0) return [title];
    return [title.slice(0, at), h('mark', null, title.slice(at, at + q.length)), title.slice(at + q.length)];
  }

  /* ------------------------------------------------------------------ */
  /* Rendering                                                           */
  /* ------------------------------------------------------------------ */

  function optionEl(item, index, query) {
    const combo = shortcutFor(item.shortcutId);
    const meta = h('span', { class: 'sgyr-palette__meta' });
    if (combo) {
      meta.append(...SGYR.settingsStore.shortcuts.comboKeys(combo).map((k) => h('kbd', { class: 'sgyr-kbd' }, k)));
    } else if (item.url || item.guide) {
      meta.append(icon('arrowRight', { size: 16 }));
    }
    const el = h('div', {
      role: 'option',
      id: 'sgyr-palette-option-' + index,
      class: 'sgyr-palette__option' + (item.lead ? ' is-lead' : ''),
      'aria-selected': 'false',
      dataset: { index: String(index) }
    },
    item.subject
      ? h('span', { class: 'sgyr-palette__icon sgyr-subject-chip', 'data-sgyr-subject': item.subject, 'aria-hidden': 'true' })
      : h('span', { class: 'sgyr-palette__icon' }, icon(item.icon || 'arrowRight', { size: 18 })),
    h('span', { class: 'sgyr-palette__text' },
      h('span', { class: 'sgyr-palette__title' }, highlight(item.title, query)),
      item.subtitle ? h('span', { class: 'sgyr-palette__subtitle' }, item.subtitle) : null),
    meta);
    if (combo) el.setAttribute('aria-keyshortcuts', SGYR.settingsStore.shortcuts.comboAria(combo));
    return el;
  }

  function announce(message) {
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      if (statusEl) statusEl.textContent = message;
    }, 250);
  }

  function render() {
    if (!listbox) return;
    const raw = input.value.trim();
    const prefix = PREFIX_GROUPS[raw[0]] ? raw[0] : '';
    const query = (prefix ? raw.slice(1) : raw).trim().toLowerCase();
    const allowed = prefix ? PREFIX_GROUPS[prefix] : null;
    if (!cachedPool) {
      cachedPool = allItems(true);
      poolAt = Date.now();
    }
    const items = cachedPool;
    // Same text, same pool, list already drawn (reopening): keep the DOM.
    if (renderedFor && renderedFor.pool === items && renderedFor.raw === raw && renderedFor.box === listbox.parentNode && options.length) {
      setActive(0, { scrollTop: true });
      return;
    }
    const grouped = new Map(GROUP_ORDER.map((g) => [g, []]));
    const tokens = query.split(/\s+/).filter(Boolean);
    const stop = SGYR.ask ? SGYR.ask.STOP : null;
    const kept = stop ? tokens.filter((t) => !stop.has(t.replace(/'s$/, ''))) : tokens;
    const plain = kept.length && kept.length < tokens.length ? { query: kept.join(' '), tokens: kept } : null;
    for (const item of items) {
      if (!query && !prefix && item.group === 'Materials') continue;
      if (allowed && !allowed.includes(item.group)) continue;
      const s = query ? scoreQuery(item, query, tokens, plain) : 1;
      if (s > 0) grouped.get(item.group).push({ item, s });
    }
    // Empty box: your recent searches first, to run again.
    if (!query && !prefix) {
      recentSearches.slice(0, GROUP_LIMIT.Searches).forEach((text, i) => grouped.get('Searches').push({ s: 10 - i, item: { id: 'search-' + text, group: 'Searches', title: text, subtitle: 'Search again', icon: 'search', fill: text } }));
    }
    // Questions get answers first ("next class", "what's due friday", "45/50").
    if (query && !prefix && SGYR.ask) {
      const answers = SGYR.safe('search: answer', () => SGYR.ask.answer(raw, { due: dueItems(), courses: directory.courses })) || [];
      answers.forEach((item, i) => grouped.get('Answer').push({ item: Object.assign(item, { lead: i === 0 }), s: 1000 - i }));
      // Shown once: the answer replaces the same entry under Actions.
      if (answers.some((a) => a.guide)) grouped.set('Actions', grouped.get('Actions').filter((e) => !e.item.guide));
    }
    if (query && !prefix) {
      // Always offer Schoology's own material search for the typed text,
      // last, so Enter picks a real match when there is one.
      grouped.get('Actions').push({
        s: -1,
        item: {
          id: 'action-material-search',
          group: 'Actions',
          title: 'Search course materials for “' + raw + '”',
          subtitle: 'Opens Schoology’s search',
          icon: 'search',
          run: () => SGYR.navigation && SGYR.navigation.openNativeSearch(raw)
        }
      });
    }
    const limits = query ? GROUP_LIMIT_QUERY : GROUP_LIMIT;
    options = [];
    const groupEls = [];
    // With a query, the group holding the best match comes first ("ap" → AP
    // courses before "Grade report"); otherwise the fixed order.
    const best = (g) => Math.max(...grouped.get(g).map((e) => e.s), -2);
    const order = query ? GROUP_ORDER.slice().sort((a, b) => best(b) - best(a)) : GROUP_ORDER;
    for (const group of order) {
      const entries = grouped.get(group);
      if (!entries.length) continue;
      if (query) entries.sort((a, b) => b.s - a.s);
      const labelId = 'sgyr-palette-group-' + group.toLowerCase().replace(/\s+/g, '-');
      const groupEl = h('div', { role: 'group', 'aria-labelledby': labelId, class: 'sgyr-palette__group' },
        h('div', { id: labelId, class: 'sgyr-palette__group-label' }, group));
      const cap = prefix ? 25 : limits[group];
      for (const { item } of entries.slice(0, cap)) {
        const el = optionEl(item, options.length, query);
        options.push({ item, el });
        groupEl.append(el);
      }
      groupEls.push(groupEl);
    }
    listbox.replaceChildren(...groupEls);
    const empty = options.length === 0;
    emptyState.hidden = !empty;
    listbox.hidden = empty;
    input.setAttribute('aria-expanded', String(!empty));
    if (empty) {
      emptyState.replaceChildren(
        h('strong', null, 'No matches for “' + input.value.trim() + '”.'),
        ' Try a course name or a question like “next class”. Type ',
        h('kbd', { class: 'sgyr-kbd' }, '?'),
        ' to see everything you can search.');
      announce('No results.');
    } else {
      announce(options.length + (options.length === 1 ? ' result.' : ' results.'));
    }
    setActive(options.length ? 0 : -1, { scrollTop: true });
    renderedFor = { pool: items, raw, box: listbox.parentNode };
  }

  function setActive(index, opts) {
    if (activeIndex >= 0 && options[activeIndex]) options[activeIndex].el.setAttribute('aria-selected', 'false');
    activeIndex = index;
    if (index < 0 || !options[index]) {
      input.removeAttribute('aria-activedescendant');
      return;
    }
    const el = options[index].el;
    el.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', el.id);
    if (opts && opts.scrollTop) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
      const box = listbox && listbox.parentElement;
      if (box) box.scrollTop = 0;
    } else if (opts && opts.scroll) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        if (el.isConnected) scrollToOption(el);
      });
    }
  }

  /**
   * Bring an option into view by scrolling only its list. scrollIntoView
   * would also nudge the account menu's clipped panel around it.
   */
  function scrollToOption(el) {
    const box = listbox && listbox.parentElement;
    if (!box) return;
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    // Leave room for the sticky group label above the first option.
    const label = el.closest('[role="group"]') && el.closest('[role="group"]').querySelector('.sgyr-palette__group-label');
    const pad = label && el.previousElementSibling === label ? label.offsetHeight + 4 : 4;
    if (r.top < b.top + pad) box.scrollTop -= b.top + pad - r.top;
    else if (r.bottom > b.bottom - 4) box.scrollTop += r.bottom - b.bottom + 4;
  }

  function move(delta) {
    if (!options.length) return;
    let next = activeIndex + delta;
    if (next < 0) next = options.length - 1;
    if (next >= options.length) next = 0;
    setActive(next, { scroll: true });
  }

  function activate(index, newTab) {
    const entry = options[index];
    if (!entry) return;
    const { item } = entry;
    if (item.fill) {
      setQuery(item.fill);
      return;
    }
    rememberSearch();
    if (item.guide) {
      showGuide();
      return;
    }
    if (item.url) {
      close();
      const url = SGYR.safeUrl(item.url);
      if (!url) return;
      if (newTab) window.open(url, '_blank', 'noopener');
      else location.assign(url);
      return;
    }
    if (item.run) {
      if (!item.keepOpen) close();
      SGYR.safe('palette action', item.run);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Help view                                                           */
  /* ------------------------------------------------------------------ */

  function showHelp() {
    if (!dialog) build();
    if (embedded) close();
    if (!dialog.open) open(true);
    mode = 'help';
    const s = settings();
    const minimal = !!(SGYR.minimal && SGYR.minimal());
    const todayOn = !!(SGYR.todayEnabled && SGYR.todayEnabled());
    const sc = SGYR.settingsStore.shortcuts;
    const rows = [];
    const keyCaps = (combo) => sc.comboKeys(combo).map((k) => h('kbd', { class: 'sgyr-kbd' }, k));
    if (s.shortcutsEnabled) {
      for (const action of SGYR.settingsStore.SHORTCUT_ACTIONS) {
        if (action.id === 'today' && !todayOn) continue;
        const combo = s.shortcuts[action.id];
        rows.push(h('div', { class: 'sgyr-help__row' },
          h('dt', null, action.label),
          h('dd', null, combo ? keyCaps(combo) : h('span', { class: 'sgyr-muted' }, 'Not set'))));
      }
    }
    const paletteKeys = [
      ['Move between results', ['↑', '↓']],
      ['Move without arrow keys', ['Ctrl', 'N / P']],
      ['Filter by actions / courses / due', ['>', '@', '!']],
      ['Open the highlighted result', ['Enter']],
      ['Open in a new tab', ['Shift', 'Enter']],
      ['Close', ['Esc']]
    ];
    const minimalRows = minimal ? [
      ['Open command palette', ['/']],
      ['Show keyboard shortcuts', ['?']],
      ['Focus next / previous item', ['j', 'k']],
      ['Focus page filter', ['f']],
      ['Previous / next item (materials)', ['[', ']']],
      ['Go to Period 1–8', ['g', '1–8']],
      ...((SGYR.shortcuts && SGYR.shortcuts.MINIMAL_CHORDS) || []).map((c) => ['Go to ' + c.label, ['g', c.key]])
    ] : [];
    helpView.replaceChildren(
      h('div', { class: 'sgyr-help__header' },
        h('h3', { id: 'sgyr-help-title', class: 'sgyr-help__title' }, 'Keyboard shortcuts'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => showSearch(true) } }, 'Back to search')),
      s.shortcutsEnabled
        ? h('dl', { class: 'sgyr-help__list', 'aria-labelledby': 'sgyr-help-title' }, rows)
        : h('p', { class: 'sgyr-muted' }, 'Keyboard shortcuts are turned off. Turn them on in Redesign for Schoology settings.'),
      minimal && s.shortcutsEnabled ? h('h4', { class: 'sgyr-help__subtitle' }, 'Minimal keyboard navigation') : null,
      minimal && s.shortcutsEnabled ? h('dl', { class: 'sgyr-help__list' }, minimalRows.map(([label, keys]) => h('div', { class: 'sgyr-help__row' },
        h('dt', null, label), h('dd', null, keys.map((k) => h('kbd', { class: 'sgyr-kbd' }, k)))))) : null,
      h('h4', { class: 'sgyr-help__subtitle' }, 'In this palette'),
      h('dl', { class: 'sgyr-help__list' }, paletteKeys.map(([label, keys]) => h('div', { class: 'sgyr-help__row' },
        h('dt', null, label), h('dd', null, keys.map((k) => h('kbd', { class: 'sgyr-kbd' }, k)))))),
      h('p', { class: 'sgyr-muted sgyr-help__note' }, 'Change or turn off shortcuts in Redesign for Schoology settings.'));
    helpView.hidden = false;
    listbox.hidden = true;
    emptyState.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    announce('Keyboard shortcuts shown.');
    const back = helpView.querySelector('button');
    if (back) back.focus();
  }

  /** The search guide: what you can type, as examples that run when clicked. */
  function showGuide() {
    if (!dialog) build();
    if (embedded) close();
    if (!dialog.open) open(true);
    mode = 'help';
    const A = SGYR.ask;
    const tryIt = (text) => {
      input.value = text;
      showSearch(true);
      input.setSelectionRange(text.length, text.length);
    };
    helpView.replaceChildren(
      h('div', { class: 'sgyr-help__header' },
        h('h3', { id: 'sgyr-help-title', class: 'sgyr-help__title' }, 'What you can search'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => showSearch(true) } }, 'Back to search')),
      h('p', { class: 'sgyr-muted sgyr-guide__lead' }, 'Type a name to jump to it, or ask a question in your own words. Click any example to try it.'),
      h('div', { class: 'sgyr-guide' }, (A ? A.GUIDE : []).map((section) => h('section', { class: 'sgyr-guide__section' },
        h('h4', { class: 'sgyr-help__subtitle' }, icon(section.icon, { size: 14 }), section.title),
        h('div', { class: 'sgyr-guide__examples' }, section.examples.map((ex) => h('button', { type: 'button', class: 'sgyr-guide__example', on: { click: () => tryIt(ex) } }, ex)))))),
      h('h4', { class: 'sgyr-help__subtitle' }, 'Good to know'),
      h('dl', { class: 'sgyr-help__list' }, (A ? A.GUIDE_TIPS : []).map(([label, text]) => h('div', { class: 'sgyr-help__row' }, h('dt', null, label), h('dd', { class: 'sgyr-guide__tip' }, text)))),
      h('p', { class: 'sgyr-muted sgyr-help__note' },
        h('button', { type: 'button', class: 'sgyr-guide__link', on: { click: () => showHelp() } }, 'Keyboard shortcuts'),
        ' · answers use your school schedule, To-Do list and PowerSchool sync, all saved on this device.'));
    helpView.hidden = false;
    listbox.hidden = true;
    emptyState.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    announce('Search guide shown.');
    const first = helpView.querySelector('.sgyr-guide__example');
    if (first) first.focus();
  }

  function showSearch(focusInput) {
    mode = 'search';
    helpView.hidden = true;
    render();
    if (focusInput) input.focus();
  }

  /* ------------------------------------------------------------------ */
  /* Dialog                                                              */
  /* ------------------------------------------------------------------ */

  function build() {
    input = h('input', {
      type: 'text',
      id: 'sgyr-palette-input',
      class: 'sgyr-palette__input',
      role: 'combobox',
      'aria-expanded': 'true',
      'aria-controls': 'sgyr-palette-list',
      'aria-autocomplete': 'list',
      'aria-label': 'Search courses, pages and actions, or ask a question',
      'aria-describedby': 'sgyr-palette-hint',
      autocomplete: 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      placeholder: 'Search or ask… try “next class” or “due friday” (? for ideas)'
    });
    listbox = h('div', { id: 'sgyr-palette-list', role: 'listbox', 'aria-label': 'Results', class: 'sgyr-palette__list' });
    emptyState = h('p', { class: 'sgyr-palette__empty', hidden: true });
    statusEl = h('p', { class: 'sgyr-visually-hidden', role: 'status', 'aria-live': 'polite', 'aria-atomic': 'true' });
    helpView = h('section', { class: 'sgyr-help', 'aria-labelledby': 'sgyr-help-title', hidden: true });

    const closeButton = h('button', {
      type: 'button',
      class: 'sgyr-icon-button sgyr-palette__close',
      'aria-label': 'Close',
      on: { click: () => close() }
    }, icon('close', { size: 18 }));

    const hint = h('div', { id: 'sgyr-palette-hint', class: 'sgyr-palette__footer' },
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, '↑'), h('kbd', { class: 'sgyr-kbd' }, '↓'), ' / ', h('kbd', { class: 'sgyr-kbd' }, 'Ctrl'), h('kbd', { class: 'sgyr-kbd' }, 'N/P'), ' move'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Enter'), ' open'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Shift'), h('kbd', { class: 'sgyr-kbd' }, 'Enter'), ' new tab'),
      h('span', null, h('kbd', { class: 'sgyr-kbd' }, 'Esc'), ' close'));

    backdrop = owned(h('div', { class: 'sgyr-palette-backdrop', hidden: true, 'aria-hidden': 'true', on: { click: () => close() } }));
    dialog = owned(h('dialog', { id: 'sgyr-palette', class: 'sgyr-palette', 'aria-modal': 'true', 'aria-labelledby': 'sgyr-palette-title' },
      h('h2', { id: 'sgyr-palette-title', class: 'sgyr-visually-hidden' }, 'Search and go to'),
      h('div', { class: 'sgyr-palette__search' },
        icon('search', { size: 20, className: 'sgyr-palette__search-icon' }),
        SGYR.dom.fieldForm(input),
        closeButton),
      h('div', { class: 'sgyr-palette__body' }, listbox, emptyState, helpView),
      hint,
      statusEl));

    const signal = SGYR.session.signal;
    input.addEventListener('input', () => {
      if (mode !== 'search') showSearch(false);
      else render();
    }, { signal });
    input.addEventListener('keydown', onInputKeydown, { signal });
    listbox.addEventListener('click', (event) => {
      const option = event.target.closest('[role="option"]');
      if (option) activate(Number(option.dataset.index), event.shiftKey || event.metaKey || event.ctrlKey);
    }, { signal });
    listbox.addEventListener('pointermove', (event) => {
      const option = event.target.closest('[role="option"]');
      if (option && Number(option.dataset.index) !== activeIndex) setActive(Number(option.dataset.index));
    }, { signal });
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      close();
    }, { signal });
    // Not a modal dialog (see top): Escape and Tab are handled here.
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll('input, button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter((el) => el.getClientRects().length);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }, { signal });
    // Focus that leaves the dialog (a click elsewhere is caught by the
    // backdrop) comes straight back.
    dialog.addEventListener('focusout', (event) => {
      if (!dialog.open || embedded) return;
      const next = event.relatedTarget;
      if (next && !dialog.contains(next)) requestAnimationFrame(() => { if (dialog && dialog.open && !embedded) input.focus({ preventScroll: true }); });
    }, { signal });
    // Clicking the backdrop (the dialog element itself, outside its box) closes.
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside = event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom;
      if (!inside) close();
    }, { signal });

    document.body.append(backdrop, dialog);
    SGYR.destinations.load().then((dir) => {
      directory = dir;
      subjectMap = SGYR.courseNames.assignSubjects(dir.courses || []);
      cachedPool = null;
      if (showing()) render();
    });
    SGYR.destinations.onUpdate((dir) => {
      directory = dir;
      subjectMap = SGYR.courseNames.assignSubjects(dir.courses || []);
      cachedPool = null;
      if (showing()) render();
    });
  }

  function onInputKeydown(event) {
    if (event.isComposing) return;
    // Cmd/Ctrl+C with no text selected copies the highlighted result's link.
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c' && event.target.selectionStart === event.target.selectionEnd) {
      const picked = options[activeIndex] && options[activeIndex].item;
      if (picked && picked.url) {
        event.preventDefault();
        const url = new URL(picked.url, location.href).href;
        navigator.clipboard.writeText(url).then(() => SGYR.island && SGYR.island.copied(picked.title)).catch(() => {});
      }
      return;
    }
    if (event.ctrlKey && !event.metaKey && !event.altKey) {
      const k = event.key.toLowerCase();
      if (k === 'n') {
        event.preventDefault();
        move(1);
        return;
      }
      if (k === 'p') {
        event.preventDefault();
        move(-1);
        return;
      }
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'PageDown':
        event.preventDefault();
        move(5);
        break;
      case 'PageUp':
        event.preventDefault();
        move(-5);
        break;
      case 'Enter':
        if (mode !== 'search') return;
        event.preventDefault();
        activate(activeIndex, event.shiftKey || event.metaKey || event.ctrlKey);
        break;
      default:
        break;
    }
  }

  function open(modal) {
    if (!SGYR.state.active) return;
    // The account menu's search view is the main search when it's on screen
    // (skipped in Minimal, which opens the centered keyboard-first palette).
    if (modal !== true && !(SGYR.minimal && SGYR.minimal()) && !(dialog && dialog.open) && SGYR.accountMenu && SGYR.accountMenu.canSearch()) {
      SGYR.accountMenu.open('search');
      return;
    }
    if (!dialog || !dialog.isConnected) build();
    unembed();
    if (dialog.open) {
      input.focus();
      input.select();
      return;
    }
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.navigation) SGYR.navigation.close();
    input.value = '';
    // Results built within the last minute are reused (fresh data clears
    // the pool as it arrives); older ones are rebuilt for the live To-Do.
    if (Date.now() - poolAt > 60000) cachedPool = null;
    mode = 'search';
    helpView.hidden = true;
    backdrop.hidden = false;
    dialog.show();
    render();
    input.focus();
    loadExtras();
  }

  /** Results are on screen: in the dialog, or embedded in the account menu. */
  function showing() {
    return mode === 'search' && !!(embedded || (dialog && dialog.open));
  }

  let warmed = null;

  /** Read the saved materials, recent pages and To-Do copy into memory (idle, or on open). */
  function warm() {
    // Minimal opens this palette for every search: build it ahead of time.
    if (SGYR.state.active && SGYR.minimal && SGYR.minimal() && (!dialog || !dialog.isConnected)) build();
    if (warmed) return warmed;
    const tasks = [];
    tasks.push(SGYR.settingsStore.kv.get(SEARCHES_KEY, []).then((list) => {
      if (Array.isArray(list)) recentSearches = list.filter((t) => typeof t === 'string').slice(0, 8);
      if (recentSearches.length && showing() && input && !input.value.trim()) { renderedFor = null; render(); }
    }).catch(() => {}));
    if (SGYR.library) {
      tasks.push(SGYR.library.items().then((lib) => {
        library = lib;
        cachedPool = null;
      }).catch(() => {}));
    }
    if (SGYR.homePage && SGYR.homePage.cachedDue) {
      tasks.push(SGYR.homePage.cachedDue().then((list) => {
        cachedDue = list;
        cachedPool = null;
      }).catch(() => {}));
    }
    warmed = Promise.all(tasks).finally(() => { setTimeout(() => { warmed = null; }, 30000); });
    // Minimal: draw the empty-query list too, so the first open only shows it.
    if (SGYR.minimal && SGYR.minimal() && dialog && !showing()) {
      warmed.then(() => {
        if (!dialog || showing() || !input) return;
        input.value = '';
        SGYR.safe('palette prerender', render);
      });
    }
    return warmed;
  }

  function loadExtras() {
    SGYR.destinations.ensureFresh();
    // PowerSchool grades and missing work for answers; redraw once read.
    if (SGYR.ask) SGYR.ask.warm(() => { if (showing() && input && input.value.trim()) { renderedFor = null; render(); } });
    const before = cachedPool;
    warm().then(() => {
      // Repaint only when the warm-up changed the list (first open on a page).
      if (cachedPool !== before && showing()) render();
    });
  }

  /**
   * Show results inside another container (the account menu's search view),
   * driven by its own text field instead of the dialog's.
   */
  function embed(host, field) {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) close();
    unembed();
    embedded = { field };
    cachedPool = null;
    mode = 'search';
    helpView.hidden = true;
    input.value = '';
    for (const [k, v] of Object.entries({ role: 'combobox', 'aria-controls': 'sgyr-palette-list', 'aria-autocomplete': 'list', 'aria-expanded': 'true' })) field.setAttribute(k, v);
    host.append(listbox, emptyState, statusEl);
    const signal = SGYR.session.signal;
    field.addEventListener('input', () => {
      if (!embedded || embedded.field !== field) return;
      input.value = field.value;
      render();
      field.setAttribute('aria-activedescendant', input.getAttribute('aria-activedescendant') || '');
    }, { signal });
    field.addEventListener('keydown', (event) => {
      if (!embedded || embedded.field !== field) return;
      onInputKeydown(event);
      const id = input.getAttribute('aria-activedescendant');
      if (id) field.setAttribute('aria-activedescendant', id);
    }, { signal });
    render();
    loadExtras();
  }

  /** Put the results back in the dialog. */
  function unembed() {
    if (!embedded) return;
    embedded = null;
    const body = dialog && dialog.querySelector('.sgyr-palette__body');
    if (body) body.prepend(listbox, emptyState);
    if (dialog) dialog.append(statusEl);
  }

  function close() {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    if (embedded) {
      unembed();
      if (SGYR.accountMenu) SGYR.accountMenu.close(false);
      return;
    }
    if (!dialog || !dialog.open) return;
    dialog.close();
    if (backdrop) backdrop.hidden = true;
    clearTimeout(statusTimer);
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected && typeof target.focus === 'function') {
      target.focus({ preventScroll: true });
    }
  }

  function toggle() {
    if (embedded || (dialog && dialog.open)) close();
    else open();
  }

  function openHelp() {
    showHelp();
  }

  function stop() {
    if (dialog && dialog.open) dialog.close();
    if (backdrop) backdrop.hidden = true;
    backdrop = null;
    clearTimeout(statusTimer);
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
    cachedPool = null;
    dialog = null;
    input = null;
    listbox = null;
    emptyState = null;
    statusEl = null;
    helpView = null;
    options = [];
    activeIndex = -1;
    returnFocus = null;
    embedded = null;
    renderedFor = null;
    poolAt = 0;
  }

  SGYR.palette = Object.freeze({ open, close, toggle, openHelp, openGuide: showGuide, stop, embed, unembed, warm, get isOpen() { return !!(dialog && dialog.open); } });
})();
