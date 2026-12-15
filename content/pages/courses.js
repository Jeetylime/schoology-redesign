/*
 * Redesign for Schoology — courses: My Courses (/courses), course shell
 * (/course/:id/*) and the Course Dashboard home tab.
 *
 * Most of the redesign here is CSS (styles/pages/courses.css). Script work:
 *  - The course sidebar's long list of LTI apps becomes a disclosure
 *    ("Apps (14)"), collapsed by default and remembered. The list itself is
 *    untouched; only an attribute on #menu-s-apps toggles its visibility.
 *  - App logos repeat the app name already shown next to them, so their alt
 *    text is emptied (decorative) to stop screen readers reading every name
 *    twice. Restored on teardown.
 * Course discovery for the palette/menu is done by content/destinations.js.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  const { h, owned, icon, patchAttr, restoreAttr } = SGYR.dom;

  const UI_KEY = 'sgyrUi';
  let appsToggle = null;
  let appsRoot = null;
  let nextTimer = 0;
  const stops = [];

  function setAppsExpanded(expanded, persist) {
    if (!appsRoot || !appsToggle) return;
    patchAttr(appsRoot, 'data-sgyr-collapsed', expanded ? 'false' : 'true');
    appsToggle.setAttribute('aria-expanded', String(expanded));
    if (persist) {
      SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { courseAppsExpanded: expanded })));
    }
  }

  async function enhanceApps() {
    appsRoot = SGYR.sel.q('courses.appsList', document, { optional: true });
    if (!appsRoot) return;
    const list = appsRoot.querySelector('#menu-s-apps-list') || appsRoot;
    const links = list.querySelectorAll('a.app-link');
    if (!links.length) return;

    for (const link of links) {
      const img = link.querySelector('.app-logo img[alt]');
      const title = link.querySelector('.app-title');
      if (img && title && img.getAttribute('alt').trim() === SGYR.dom.text(title)) {
        patchAttr(img, 'alt', '');
        stops.push(() => restoreAttr(img, 'alt'));
      }
    }

    if (!list.id) return;
    appsToggle = owned(h('button', {
      type: 'button',
      class: 'sgyr-apps-toggle',
      'aria-expanded': 'false',
      'aria-controls': list.id,
      'aria-label': 'Apps (' + links.length + ')',
      on: { click: () => setAppsExpanded(appsToggle.getAttribute('aria-expanded') !== 'true', true) }
    }, h('span', null, 'Apps'), h('span', { class: 'sgyr-apps-toggle__count' }, String(links.length)), icon('chevronDown', { size: 16 })));
    appsRoot.prepend(appsToggle);
    // Collapsed straight away (the list is held back by CSS until now), then
    // the remembered preference.
    setAppsExpanded(false, false);
    const ui = await SGYR.settingsStore.kv.get(UI_KEY, {});
    if (ui && ui.courseAppsExpanded) setAppsExpanded(true, false);
  }

  function labelTitles(page) {
    for (const el of document.querySelectorAll('#center-top h1 a[href^="/course/"], #center-top nav[aria-label="Breadcrumb"] a[href^="/course/"]')) {
      stops.push(SGYR.courseNames.label(el));
    }
    // Course Grades / Mastery pages: the heading is plain text (no link).
    const heading = document.querySelector('#center-top h1.page-title');
    if (page.type === 'course' && heading && !heading.children.length) {
      stops.push(SGYR.courseNames.label(heading, page.id));
    }
  }

  /**
   * "Quarter 1 - 26-27, Quarter 2 - 26-27, …" → "Quarters 1–4 · 2026–27".
   * Returns null when the text isn't in that shape (left unchanged).
   */
  function simplifyPeriods(text) {
    const groups = new Map();
    for (const part of String(text).split(/\s*,\s*/)) {
      const m = /^(.*?)\s*(\d+)\s*-\s*(\d{2})\s*-\s*(\d{2})$/.exec(part.trim());
      if (!m || !m[1]) return null;
      const key = m[1] + '|' + m[3] + '|' + m[4];
      if (!groups.has(key)) groups.set(key, { name: m[1], years: '20' + m[3] + '–' + m[4], nums: [] });
      groups.get(key).nums.push(Number(m[2]));
    }
    if (!groups.size) return null;
    const out = [];
    for (const g of groups.values()) {
      const nums = [...new Set(g.nums)].sort((a, b) => a - b);
      const run = nums.length > 2 && nums.every((n, i) => !i || n === nums[i - 1] + 1);
      const list = run ? nums[0] + '–' + nums[nums.length - 1] : nums.length === 2 ? nums.join(' & ') : nums.join(', ');
      out.push((nums.length > 1 ? g.name + 's ' : g.name + ' ') + list + ' · ' + g.years);
    }
    return out.join('; ');
  }

  // Information box: shorter grading-periods line (display only, via the
  // same data-sgyr-label attributes as course titles; see styles/base.css).
  function labelGradingPeriods() {
    for (const dt of document.querySelectorAll('#sidebar-left .left-block-wrapper dt')) {
      if (!/grading periods/i.test(dt.textContent)) continue;
      const dd = dt.nextElementSibling;
      if (!dd || dd.tagName !== 'DD' || dd.children.length || dd.hasAttribute('data-sgyr-label')) continue;
      const original = dd.textContent.trim();
      const short = simplifyPeriods(original);
      if (!short || short === original) continue;
      patchAttr(dd, 'data-sgyr-label', '');
      patchAttr(dd, 'data-sgyr-name', short);
      patchAttr(dd, 'title', original);
      stops.push(() => ['data-sgyr-label', 'data-sgyr-name', 'title'].forEach((a) => restoreAttr(dd, a)));
    }
  }

  // Folder descriptions that contain only &nbsp; still render as an empty
  // line under the folder name; mark them so CSS can drop them. Inline
  // folder expansion adds rows later, so this re-runs on changes.
  function markEmptyDescriptions(root) {
    for (const el of root.querySelectorAll('.s-js-folder-description:not([data-sgyr-empty])')) {
      if (el.textContent.trim() || el.querySelector('img, iframe, video, a')) continue;
      patchAttr(el, 'data-sgyr-empty', '');
      stops.push(() => restoreAttr(el, 'data-sgyr-empty'));
    }
  }

  function isFolderOpen(row, expander) {
    const exp = expander || row.querySelector('.folder-expander[role="button"]');
    if (exp && (exp.getAttribute('aria-expanded') === 'true' || exp.classList.contains('expanded') || exp.classList.contains('active'))) return true;
    if (row.classList.contains('expanded')) return true;
    return !!row.querySelector(':scope > td > table, :scope > td > .folder-contents');
  }

  function syncOpenFolders(table) {
    for (const row of table.querySelectorAll('tr.material-row-folder')) {
      patchAttr(row, 'data-sgyr-open', isFolderOpen(row) ? 'true' : null);
      stops.push(() => restoreAttr(row, 'data-sgyr-open'));
    }
  }

  function setupMaterialsTools(table) {
    if (!table || !table.parentNode || document.querySelector('.sgyr-materials-bar')) return;

    const input = h('input', {
      type: 'search',
      class: 'sgyr-filter-input',
      placeholder: 'Filter materials…',
      'aria-label': 'Filter course materials',
      autocomplete: 'off',
      spellcheck: 'false'
    });
    const countEl = h('span', { class: 'sgyr-filter-count', hidden: true });
    const clearBtn = h('button', {
      type: 'button',
      class: 'sgyr-filter-clear',
      'aria-label': 'Clear filter',
      hidden: true,
      on: { click: () => { input.value = ''; applyFilter(); input.focus(); } }
    }, icon('close', { size: 14 }));

    const filterWrap = h('label', { class: 'sgyr-filter-wrap' },
      icon('search', { size: 15 }),
      SGYR.dom.fieldForm(input),
      countEl,
      clearBtn);

    function applyFilter() {
      const q = input.value.trim().toLowerCase();
      clearBtn.hidden = !q;
      const rows = Array.from(table.querySelectorAll(':scope > tbody > tr'));
      if (!q) {
        countEl.hidden = true;
        for (const r of rows) restoreAttr(r, 'data-sgyr-filtered');
        return;
      }
      let shown = 0;
      for (const r of rows) {
        const match = SGYR.dom.text(r).toLowerCase().includes(q);
        patchAttr(r, 'data-sgyr-filtered', match ? null : 'true');
        stops.push(() => restoreAttr(r, 'data-sgyr-filtered'));
        if (match) shown += 1;
      }
      countEl.textContent = shown + ' of ' + rows.length;
      countEl.hidden = false;
    }

    input.addEventListener('input', applyFilter, { signal: SGYR.session.signal });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && input.value) {
        event.stopPropagation();
        input.value = '';
        applyFilter();
      }
    }, { signal: SGYR.session.signal });

    const expanders = () => Array.from(table.querySelectorAll(':scope > tbody > tr.material-row-folder > td > .folder-expander[role="button"], .folder-expander[role="button"]'));
    const hasCollapsed = () => expanders().some((exp) => !isFolderOpen(exp.closest('tr') || exp, exp));

    const toggleAllBtn = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--ghost sgyr-materials-toggle',
      on: { click: () => {
        const openAll = hasCollapsed();
        for (const exp of expanders()) {
          const row = exp.closest('tr') || exp;
          if (openAll !== isFolderOpen(row, exp)) exp.click();
        }
        setTimeout(() => { syncToggleLabel(); syncOpenFolders(table); }, 120);
      } }
    });

    function syncToggleLabel() {
      const list = expanders();
      toggleAllBtn.hidden = list.length === 0;
      if (!list.length) return;
      toggleAllBtn.replaceChildren(icon('folder', { size: 15 }), hasCollapsed() ? 'Expand all' : 'Collapse all');
    }

    syncToggleLabel();
    const container = table.closest('#course-profile-materials') || table.parentElement;
    let splitOn = false;
    let activeRow = null;

    const splitTitle = h('span', { class: 'sgyr-split-title' }, 'Material reader');
    const splitOpen = h('a', { class: 'sgyr-split-link', href: '#', hidden: true }, 'Open');
    const splitTab = h('a', { class: 'sgyr-split-link', href: '#', target: '_blank', rel: 'noopener', hidden: true }, icon('external', { size: 13 }));
    let activeSplitScope = null;
    const splitNotes = h('button', {
      type: 'button',
      class: 'sgyr-icon-button sgyr-split-notes',
      title: 'Open Quick Notes for this material',
      'aria-label': 'Open Quick Notes for this material',
      on: {
        click: () => {
          if (!SGYR.notes) return;
          if (activeSplitScope) SGYR.notes.openFor(activeSplitScope);
          else SGYR.notes.open();
        }
      }
    }, icon('note', { size: 15 }));
    const splitEmpty = h('div', { class: 'sgyr-split-empty' },
      icon('fileText', { size: 22 }),
      h('p', null, 'Select any assignment, page, or file on the left to read it side-by-side without losing your folder spot.'));
    const splitLoading = h('p', { class: 'sgyr-split-loading', hidden: true }, 'Loading material…');
    // The reader frame is created on first use: inserting an <iframe> costs
    // ~15 ms (a new document, plus other extensions' scripts in it), which
    // most visits to a course never need.
    let splitFrame = null;
    const splitBody = h('div', { class: 'sgyr-split-body' }, splitEmpty, splitLoading);
    function ensureFrame() {
      if (splitFrame) return splitFrame;
      splitFrame = h('iframe', { class: 'sgyr-split-frame', title: 'Material reader', hidden: true });
      splitFrame.addEventListener('load', () => {
        // A frame with no address fires "load" (about:blank) the moment it is
        // inserted: nothing to show, and reading styles here forced a full
        // style pass of the page during start-up (~150 ms).
        if (!splitFrame.getAttribute('src')) return;
        splitLoading.hidden = true;
        splitFrame.hidden = false;
        try {
          const doc = splitFrame.contentDocument;
          if (!doc || !doc.head) return;
          const old = doc.querySelector('style[data-sgyr-reader-clean]');
          if (old) old.remove();
          const cs = getComputedStyle(document.documentElement);
          const bg = cs.getPropertyValue('--sgyr-bg').trim() || '#ffffff';
          const fg = cs.getPropertyValue('--sgyr-text').trim() || '#111827';
          const st = doc.createElement('style');
          st.setAttribute('data-sgyr-reader-clean', '');
          st.textContent = [
            '#header,#sidebar-left,#footer,#right-column,#sgyr-am,.sgyr-am,.sgyr-scroll-top,#sgyr-notes-fab,#sgyr-notes,.sgyr-note-pin{display:none!important;}',
            'html,body,#wrapper,#container{background:' + bg + '!important;color:' + fg + '!important;margin:0!important;padding:0!important;min-width:0!important;}',
            '#main-content-wrapper,#center-top,#main{margin:0!important;padding:12px 16px!important;width:100%!important;max-width:none!important;float:none!important;}'
          ].join('');
          doc.head.appendChild(st);
        } catch (err) { /* ignore cross-origin or restricted frame */ }
      }, { signal: SGYR.session.signal });
      splitBody.append(splitFrame);
      return splitFrame;
    }

    const splitPane = owned(h('aside', { class: 'sgyr-split-pane', hidden: true, role: 'region', 'aria-label': 'Material reader' },
      h('div', { class: 'sgyr-split-head' },
        splitTitle,
        h('div', { class: 'sgyr-split-actions' },
          splitNotes,
          splitOpen,
          splitTab,
          h('button', {
            type: 'button',
            class: 'sgyr-icon-button sgyr-split-close',
            'aria-label': 'Close split view',
            on: { click: () => setSplit(false, true) }
          }, icon('close', { size: 15 })))),
      splitBody));

    const splitBtn = h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-button--ghost sgyr-split-toggle',
      'aria-pressed': 'false',
      on: { click: () => setSplit(!splitOn, true) }
    }, icon('grid', { size: 15 }), 'Split view');

    function setSplit(next, persist) {
      splitOn = !!next;
      splitBtn.setAttribute('aria-pressed', String(splitOn));
      splitBtn.classList.toggle('is-active', splitOn);
      splitPane.hidden = !splitOn;
      if (container) {
        if (splitOn) patchAttr(container, 'data-sgyr-split', 'on');
        else restoreAttr(container, 'data-sgyr-split');
      }
      if (!splitOn && activeRow) {
        restoreAttr(activeRow, 'data-sgyr-split-active');
        activeRow = null;
      }
      if (persist) {
        SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { materialsSplitView: splitOn }))).catch(() => {});
      }
    }

    const bar = owned(h('div', { class: 'sgyr-materials-bar' }, filterWrap, splitBtn, toggleAllBtn));
    const splitLayout = owned(h('div', { class: 'sgyr-split-layout' }));
    table.before(bar, splitLayout);
    splitLayout.append(table, splitPane);

    stops.push(() => {
      if (container) restoreAttr(container, 'data-sgyr-split');
      if (activeRow) restoreAttr(activeRow, 'data-sgyr-split-active');
      activeRow = null;
      if (splitLayout.isConnected) {
        splitLayout.before(table);
        splitLayout.remove();
      }
    });

    SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => {
      if (ui && ui.materialsSplitView && window.innerWidth >= 960 && table.isConnected) {
        setSplit(true, false);
      }
    }).catch(() => {});

    table.addEventListener('click', (event) => {
      if (event.target instanceof Element && event.target.closest('.folder-expander')) {
        setTimeout(() => { syncToggleLabel(); syncOpenFolders(table); }, 80);
        return;
      }
      if (!splitOn || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const a = event.target.closest('a[href]');
      if (!a || a.hasAttribute('download') || a.getAttribute('target') === '_blank') return;
      if (a.closest('tr.material-row-folder')) return;
      const rawHref = a.getAttribute('href') || '';
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('javascript:')) return;
      let url;
      try { url = new URL(rawHref, location.href); } catch (err) { return; }
      if (url.origin !== location.origin) return;
      if (url.searchParams.has('f')) return;
      if (/\/(?:assessment|common-assessment|test-quiz)\//i.test(url.pathname)) return;
      if (!/\/(?:assignment|materials|page|document|attachments|link)\b/i.test(url.pathname) && !a.closest('.item-title')) return;

      event.preventDefault();
      if (activeRow) restoreAttr(activeRow, 'data-sgyr-split-active');
      const tr = a.closest('tr');
      if (tr) {
        patchAttr(tr, 'data-sgyr-split-active', 'true');
        activeRow = tr;
      }
      const label = SGYR.dom.text(a) || 'Material';
      const assignM = /\/assignment\/(\d+)/i.exec(url.pathname);
      const matM = /\/(page|discussion|event|link|album|document)\/(\d+)/i.exec(url.pathname);
      const courseM = /\/course\/(\d+)/i.exec(location.pathname);
      const itemKey = assignM
        ? 'assignment:' + assignM[1]
        : matM
          ? 'material:' + matM[1].toLowerCase() + '-' + matM[2]
          : 'material:path-' + url.pathname.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
      activeSplitScope = {
        key: itemKey,
        scope: assignM ? 'assignment' : 'material',
        title: label,
        courseId: courseM ? courseM[1] : '',
        url: url.pathname + url.search
      };
      splitTitle.textContent = label;
      splitOpen.href = url.href;
      splitTab.href = url.href;
      splitOpen.hidden = false;
      splitTab.hidden = false;
      splitEmpty.hidden = true;
      const frame = ensureFrame();
      frame.hidden = true;
      splitLoading.hidden = false;
      frame.src = url.href;
    }, { signal: SGYR.session.signal });

    // Scroll-to-top button + active open-folder indicator for long pages.
    const scrollBtn = owned(h('button', {
      type: 'button',
      class: 'sgyr-button sgyr-scroll-top',
      hidden: true,
      'aria-label': 'Scroll to top',
      on: { click: () => {
        const reduce = (SGYR.lite && SGYR.lite()) || matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.getAttribute('data-sgyr-motion') === 'reduce';
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      } }
    }, icon('arrowLeft', { size: 14 }), h('span', null, 'Top')));
    document.body.append(scrollBtn);

    const updateScrollBtn = () => {
      const show = window.scrollY > window.innerHeight * 1.25;
      scrollBtn.hidden = !show;
      if (!show) return;
      let folderTitle = '';
      for (const row of table.querySelectorAll('tr.material-row-folder[data-sgyr-open="true"]')) {
        const r = row.getBoundingClientRect();
        if (r.top < 120 && r.bottom > 40) {
          const link = row.querySelector('.item-title a, .materials-folder > div > a');
          if (link) folderTitle = SGYR.dom.text(link);
        }
      }
      const label = scrollBtn.querySelector('span');
      if (label) label.textContent = folderTitle ? ('Top · ' + (folderTitle.length > 22 ? folderTitle.slice(0, 21) + '…' : folderTitle)) : 'Top';
    };

    let scrollRaf = 0;
    const onScroll = () => {
      if (scrollRaf) return;
      scrollRaf = requestAnimationFrame(() => {
        scrollRaf = 0;
        updateScrollBtn();
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true, signal: SGYR.session.signal });
    stops.push(() => { cancelAnimationFrame(scrollRaf); scrollRaf = 0; });
    // First check in the next frame: scrollY / innerHeight force a layout of
    // the whole page if read during start-up.
    onScroll();

    return () => {
      syncToggleLabel();
      if (input.value.trim()) applyFilter();
    };
  }

  function watchMaterials() {
    const table = document.getElementById('folder-contents-table');
    if (!table) return;
    markEmptyDescriptions(table);
    syncOpenFolders(table);
    const refreshTools = setupMaterialsTools(table);
    stops.push(SGYR.observer.watch(table, { childList: true, subtree: true }, () => {
      markEmptyDescriptions(table);
      syncOpenFolders(table);
      if (refreshTools) refreshTools();
    }, { debounce: 100 }));
  }

  function nextClassInfo(courseId) {
    const S = SGYR.schedule;
    if (!S || !courseId) return null;
    const now = new Date();
    const idStr = String(courseId);
    const st = S.status(now);
    if (st.state === 'class' && st.now && st.now.course && String(st.now.course.id) === idStr) {
      const left = Math.max(0, S.minutesUntil(st.now.end, now));
      return { text: 'In class now · ' + left + ' min left', live: true };
    }
    if (st.slots) {
      const later = st.slots.find((slot) => slot.state === 'future' && slot.course && String(slot.course.id) === idStr);
      if (later) {
        const mins = Math.max(1, S.minutesUntil(later.start, now));
        return {
          text: 'Next class: ' + later.label + ' · ' + (mins < 60 ? 'in ' + mins + ' min' : 'Today at ' + S.timeLabel(later.start)),
          live: false
        };
      }
    }
    const base = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
    for (let i = 1; i <= 14; i += 1) {
      const d = new Date(base.getTime() + i * 24 * 60 * 60 * 1000);
      const day = S.dayOf(d);
      if (!day) continue;
      const classes = S.classesOn(day);
      for (const [periodId, course] of classes.entries()) {
        if (String(course.id) !== idStr) continue;
        const bell = S.bellsFor(d).find((b) => String(b.id) === String(periodId));
        const dayName = i === 1 ? 'Tomorrow' : new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d) + (S.rotates() ? ' (Day ' + day + ')' : '');
        return {
          text: 'Next class: ' + S.PERIOD_LABEL(periodId) + ' · ' + dayName + (bell ? ' at ' + S.timeLabel(bell.start) : ''),
          live: false
        };
      }
    }
    return null;
  }

  function enhanceHeaderMeta(page) {
    const top = document.getElementById('center-top');
    const heading = top && top.querySelector('h1');
    if (!heading || top.querySelector('.sgyr-title-meta')) return;

    const cleanUrl = location.origin + location.pathname;
    let copyReset = 0;
    const copyLabel = h('span', null, 'Copy link');
    const copyBtn = h('button', {
      type: 'button',
      class: 'sgyr-copy-link',
      'aria-label': 'Copy clean link to this page',
      title: cleanUrl,
      on: { click: () => {
        navigator.clipboard.writeText(cleanUrl).then(() => {
          copyBtn.classList.add('is-copied');
          copyBtn.replaceChildren(icon('check', { size: 13 }), h('span', null, 'Copied'));
          if (SGYR.a11y) SGYR.a11y.announce('Link copied.');
          clearTimeout(copyReset);
          copyReset = setTimeout(() => {
            if (!copyBtn.isConnected) return;
            copyBtn.classList.remove('is-copied');
            copyBtn.replaceChildren(icon('link', { size: 13 }), copyLabel);
          }, 1600);
        }).catch(() => {});
      } }
    }, icon('link', { size: 13 }), copyLabel);
    stops.push(() => clearTimeout(copyReset));

    const nextEl = page.type === 'course' ? h('p', { class: 'sgyr-course-next', hidden: true }) : null;
    const renderNext = () => {
      if (!nextEl) return;
      const info = nextClassInfo(page.id);
      nextEl.hidden = !info;
      if (!info) return;
      nextEl.classList.toggle('is-live', info.live);
      nextEl.replaceChildren(icon('clock', { size: 13 }), h('span', null, info.text));
    };

    const meta = owned(h('div', { class: 'sgyr-title-meta' }, nextEl, copyBtn));
    heading.after(meta);

    if (nextEl) {
      renderNext();
      clearInterval(nextTimer);
      nextTimer = setInterval(renderNext, 60 * 1000);
      stops.push(() => { clearInterval(nextTimer); nextTimer = 0; });
    }
    return renderNext;
  }

  /**
   * Replace the course photo with a large tile of the course's subject icon
   * (same unique icon as in the Courses menu). Only attributes are added to
   * Schoology's .profile-picture; CSS hides the photo and draws the tile.
   */
  function subjectTile(page) {
    const pic = document.querySelector('#sidebar-left #content-left-top .profile-picture');
    if (!pic || pic.hasAttribute('data-sgyr-tile')) return;
    let id = page.type === 'course' ? String(page.id || '') : '';
    if (!id) {
      const link = document.querySelector('#center-top a[href^="/course/"], #sidebar-left a[href^="/course/"]');
      id = (/\/course\/(\d+)/.exec((link && link.getAttribute('href')) || '') || [])[1] || '';
    }
    const img = pic.querySelector('img');
    const alt = (img && img.getAttribute('alt')) || '';
    const title = alt.replace(/^Profile picture for\s*/i, '').replace(/\s*:\s*[^:]*$/, '');
    let subject = SGYR.courseNames.subjectOf(title);
    const dir = SGYR.destinations.snapshot();
    if (dir && dir.courses.length) {
      const map = SGYR.courseNames.assignSubjects(dir.courses);
      if (id && map.has(id)) subject = map.get(id);
    }
    patchAttr(pic, 'data-sgyr-tile', '');
    patchAttr(pic, 'data-sgyr-subject', subject);
    stops.push(() => ['data-sgyr-tile', 'data-sgyr-subject'].forEach((a) => restoreAttr(pic, a)));
  }

  /**
   * My Courses (/courses): simpler names, the course's icon, period labels
   * instead of section codes ("4(A-E)" → "Period 3"), period order, and
   * courses hidden in Customize courses left out. Attributes and inline
   * order only; restored on stop.
   */
  function decorateCourseList() {
    const list = document.querySelector('ul.courses-listing');
    if (!list) return;
    for (const item of list.querySelectorAll(':scope > li.course-item')) {
      const titleEl = item.querySelector('.course-title');
      const title = titleEl ? titleEl.textContent.trim() : '';
      const links = Array.from(item.querySelectorAll('.section-item a[href^="/course/"]'));
      let sort = 99;
      let hiddenCount = 0;
      let firstId = '';
      for (const link of links) {
        const id = (/\/course\/(\d+)/.exec(link.getAttribute('href')) || [])[1] || '';
        firstId = firstId || id;
        const section = Array.from(link.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
        const shown = SGYR.courseNames.display(title, section, id);
        sort = Math.min(sort, shown.sort);
        if (shown.hidden) {
          hiddenCount += 1;
          patchAttr(link.closest('.section-item'), 'data-sgyr-hidden', '');
        }
        const when = SGYR.courseNames.schedule(section, id).label;
        if (when && when !== section) {
          patchAttr(link, 'data-sgyr-label', '');
          patchAttr(link, 'data-sgyr-name', when);
          patchAttr(link, 'title', section);
        }
      }
      if (titleEl) {
        // Name + Honors/AP only; each section row below shows its period.
        const simple = SGYR.courseNames.simplify(title);
        const tags = [simple.ap ? 'Advanced Placement' : '', simple.honors ? 'Honors' : ''].filter(Boolean).join(' · ');
        // Always labelled, so every card's title has the same size and weight.
        if (simple.name) {
          patchAttr(titleEl, 'data-sgyr-label', '');
          patchAttr(titleEl, 'data-sgyr-name', simple.name);
          if (tags) patchAttr(titleEl, 'data-sgyr-meta', tags);
          stops.push(() => ['data-sgyr-label', 'data-sgyr-name', 'data-sgyr-meta'].forEach((a) => restoreAttr(titleEl, a)));
        }
      }
      const subject = SGYR.courseNames.subjectForId(firstId, title);
      patchAttr(item, 'data-sgyr-subject', subject);
      const info = item.querySelector('.course-info');
      if (info && !info.querySelector('.sgyr-subject-chip')) {
        info.prepend(owned(h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': subject, 'aria-hidden': 'true' })));
      }
      if (links.length && hiddenCount === links.length) patchAttr(item, 'data-sgyr-hidden', '');
      item.style.setProperty('order', String(Math.round(sort * 10)));
      stops.push(() => {
        item.style.removeProperty('order');
        if (item.getAttribute('style') === '') item.removeAttribute('style');
        ['data-sgyr-subject', 'data-sgyr-hidden'].forEach((a) => restoreAttr(item, a));
        for (const link of links) {
          ['data-sgyr-label', 'data-sgyr-name', 'title'].forEach((a) => restoreAttr(link, a));
          const sec = link.closest('.section-item');
          if (sec) restoreAttr(sec, 'data-sgyr-hidden');
        }
      });
    }
  }

  function start(page) {
    if (page.type === 'course-list') {
      const run = () => SGYR.safe('my courses', () => decorateCourseList());
      if (SGYR.destinations.snapshot()) run();
      else SGYR.destinations.load().then(run, run);
    }
    if (page.type === 'course' || page.type === 'assignment' || page.type === 'material') {
      SGYR.safe('course apps', () => enhanceApps());
      SGYR.safe('folder descriptions', () => watchMaterials());
      let refreshNext = null;
      SGYR.safe('course header meta', () => { refreshNext = enhanceHeaderMeta(page); });
      const relabel = () => {
        SGYR.safe('course titles', () => labelTitles(page));
        SGYR.safe('grading periods', () => labelGradingPeriods());
        SGYR.safe('subject tile', () => subjectTile(page));
        if (refreshNext) SGYR.safe('course next class', refreshNext);
        // Releases the elements CSS holds back to avoid a visible swap.
        SGYR.appearance.setFlag('labels', 'done');
      };
      if (SGYR.destinations.snapshot()) relabel();
      else SGYR.destinations.load().then(relabel, relabel);
    }
  }

  function stop() {
    clearInterval(nextTimer);
    nextTimer = 0;
    SGYR.appearance.setFlag('labels', null);
    while (stops.length) stops.pop()();
    if (appsToggle) appsToggle.remove();
    if (appsRoot) restoreAttr(appsRoot, 'data-sgyr-collapsed');
    appsToggle = null;
    appsRoot = null;
  }

  (SGYR.pages = SGYR.pages || []).push({
    id: 'courses',
    // Assignment and material pages live inside the course shell too.
    match: (p) => ['course', 'course-list', 'assignment', 'material'].includes(p.type),
    start,
    stop
  });
})();
