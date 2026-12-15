/*
 * Redesign for Schoology — navigation destinations.
 *
 * Static destinations are only URLs observed in Schoology's own header,
 * profile menu and home tabs. Courses and groups are discovered from links
 * that Schoology itself renders:
 *   - the header Courses / Groups menus (whenever they are opened),
 *   - the My Courses page (/courses),
 *   - the title link of any course page.
 * If nothing has been discovered yet (or the list is older than a day), the
 * My Courses page is read once from the same Schoology site with a plain
 * same-origin GET and parsed with DOMParser (no scripts run, nothing leaves
 * the browser).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.destinations) return;

  const CACHE_KEY = 'sgyrDirectory';
  const MAX_AGE = 24 * 60 * 60 * 1000;

  const STATIC = Object.freeze([
    { id: 'home', title: 'Home', url: '/home', icon: 'home', keywords: 'dashboard start overview', shortcut: 'home' },
    { id: 'activity', title: 'Recent activity', url: '/home/recent-activity', icon: 'inbox', keywords: 'feed updates posts announcements' },
    { id: 'course-dashboard', title: 'Course dashboard', url: '/home/course-dashboard', icon: 'grid', keywords: 'course cards tiles' },
    { id: 'assignments', title: 'Assignments', url: '/home/assignments', icon: 'fileText', keywords: 'upcoming missing due homework work' },
    { id: 'courses', title: 'My courses', url: '/courses', icon: 'book', keywords: 'classes sections', shortcut: 'courses' },
    { id: 'groups', title: 'My groups', url: '/groups', icon: 'users', keywords: 'clubs teams' },
    { id: 'resources', title: 'Resources', url: '/resources', icon: 'folder', keywords: 'files library' },
    { id: 'grades', title: 'Grade report', url: '/grades/grades', icon: 'chart', keywords: 'scores marks report card', shortcut: 'grades' },
    { id: 'mastery', title: 'Mastery', url: '/mastery', icon: 'award', keywords: 'standards objectives' },
    { id: 'calendar', title: 'Calendar', url: '/calendar', icon: 'calendar', keywords: 'events schedule due dates month', shortcut: 'calendar' },
    { id: 'messages', title: 'Messages', url: '/messages', icon: 'mail', keywords: 'inbox mail', shortcut: 'messages' },
    { id: 'account', title: 'Account settings', url: '/settings/account', icon: 'user', keywords: 'profile notifications preferences' }
  ]);

  let directory = null; // { courses: [], groups: [], updatedAt }
  let loading = null;
  let fetchAttempted = false;
  const listeners = new Set();

  const { text } = SGYR.dom;

  function courseIdFrom(href) {
    const match = /\/course\/(\d+)/.exec(href || '');
    return match ? match[1] : '';
  }

  function groupIdFrom(href) {
    const match = /\/group\/(\d+)/.exec(href || '');
    return match ? match[1] : '';
  }

  /** "AP Computer Science A: 4(A-E)" -> { title, section } */
  function splitCourseTitle(full) {
    const value = (full || '').trim();
    const at = value.lastIndexOf(': ');
    if (at > 0) return { title: value.slice(0, at).trim(), section: value.slice(at + 2).trim() };
    return { title: value, section: '' };
  }

  function fromHeader(doc) {
    const courses = [];
    for (const link of SGYR.sel.qa('global.headerCourseLinks', doc)) {
      const id = courseIdFrom(link.getAttribute('href'));
      if (!id) continue;
      // The card renders title, section and school as separate leaf blocks.
      const leaves = Array.from(link.querySelectorAll('div')).filter((d) => !d.children.length && text(d));
      let title = leaves[0] ? text(leaves[0]) : '';
      let section = leaves[1] ? text(leaves[1]) : '';
      if (!title) {
        const label = link.getAttribute('aria-label') || '';
        const match = /^Navigate to course (.+?), (.+?)\. Organization/.exec(label);
        if (match) {
          title = match[1];
          section = match[2];
        }
      }
      if (title) courses.push({ id, title, section, url: '/course/' + id + '/materials' });
    }
    const groups = [];
    for (const link of SGYR.sel.qa('global.headerGroupLinks', doc)) {
      const id = groupIdFrom(link.getAttribute('href'));
      const title = text(link);
      if (id && title) groups.push({ id, title, url: '/group/' + id });
    }
    return { courses, groups };
  }

  function fromCoursesPage(doc) {
    const courses = [];
    for (const item of SGYR.sel.qa('courses.listingItem', doc)) {
      const titleEl = item.querySelector(SGYR.sel.get('courses.listingTitle'));
      const title = text(titleEl);
      for (const link of item.querySelectorAll(SGYR.sel.get('courses.listingSectionLink'))) {
        const id = courseIdFrom(link.getAttribute('href'));
        if (id && title) courses.push({ id, title, section: text(link), url: '/course/' + id + '/materials' });
      }
    }
    return { courses, groups: [] };
  }

  function fromCoursePage(doc) {
    const link = doc.querySelector(SGYR.sel.get('courses.courseTitleLink'));
    if (!link) return { courses: [], groups: [] };
    const id = courseIdFrom(link.getAttribute('href'));
    const parts = splitCourseTitle(text(link));
    return { courses: id && parts.title ? [{ id, title: parts.title, section: parts.section, url: '/course/' + id + '/materials' }] : [], groups: [] };
  }

  function mergeList(existing, incoming) {
    const map = new Map(existing.map((entry) => [entry.id, entry]));
    let changed = false;
    for (const entry of incoming) {
      const prev = map.get(entry.id);
      const next = Object.assign({}, prev, entry);
      if (prev && !entry.section && prev.section) next.section = prev.section;
      if (!prev || JSON.stringify(prev) !== JSON.stringify(next)) {
        map.set(entry.id, next);
        changed = true;
      }
    }
    const list = Array.from(map.values()).sort((a, b) => a.title.localeCompare(b.title) || (a.section || '').localeCompare(b.section || ''));
    return { list, changed };
  }

  async function load() {
    if (directory) return directory;
    if (!loading) {
      loading = SGYR.settingsStore.kv.get(CACHE_KEY, null).then((value) => {
        const v = value && typeof value === 'object' ? value : {};
        directory = {
          courses: Array.isArray(v.courses) ? v.courses : [],
          groups: Array.isArray(v.groups) ? v.groups : [],
          updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : 0
        };
        return directory;
      });
    }
    return loading;
  }

  async function merge(found, authoritative) {
    const dir = await load();
    const courses = mergeList(authoritative ? [] : dir.courses, found.courses);
    const groups = mergeList(dir.groups, found.groups);
    if (!courses.changed && !groups.changed && !authoritative) return dir;
    directory = {
      courses: courses.list,
      groups: groups.list,
      updatedAt: authoritative ? Date.now() : dir.updatedAt || Date.now()
    };
    await SGYR.settingsStore.kv.set(CACHE_KEY, directory);
    for (const fn of listeners) SGYR.safe('directory listener', () => fn(directory));
    return directory;
  }

  /**
   * Your groups from Schoology's groups feed (nav-menus.js). The feed is the
   * whole list, so it replaces what was gathered from pages.
   */
  async function addGroups(list) {
    const dir = await load();
    const next = mergeList([], list).list;
    if (JSON.stringify(next) === JSON.stringify(dir.groups)) return dir;
    directory = { courses: dir.courses, groups: next, updatedAt: dir.updatedAt };
    await SGYR.settingsStore.kv.set(CACHE_KEY, directory);
    for (const fn of listeners) SGYR.safe('directory listener', () => fn(directory));
    return directory;
  }

  /** Collect courses/groups from whatever Schoology rendered on this page. */
  async function harvest() {
    const page = SGYR.state.page || {};
    if (page.type === 'course-list') {
      // The My Courses page is the complete list: replace what we knew.
      const list = fromCoursesPage(document);
      if (list.courses.length) await merge(list, true);
    }
    const found = fromHeader(document);
    if (page.type === 'course' || page.type === 'assignment' || page.type === 'material') {
      found.courses.push(...fromCoursePage(document).courses);
    }
    if (!found.courses.length && !found.groups.length) return load();
    return merge(found, false);
  }

  /** Make sure the course list is reasonably fresh (reads /courses at most once per page). */
  async function ensureFresh() {
    const dir = await load();
    const stale = !dir.courses.length || Date.now() - dir.updatedAt > MAX_AGE;
    if (!stale || fetchAttempted) return dir;
    fetchAttempted = true;
    try {
      const response = await fetch('/courses', { credentials: 'same-origin', redirect: 'follow' });
      if (!response.ok || new URL(response.url).origin !== location.origin) return dir;
      const html = await response.text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const found = fromCoursesPage(doc);
      SGYR.reads.note('courses', found.courses.length > 0, found.courses.length, found.courses.length ? '' : 'No course listing on My Courses');
      if (found.courses.length) return merge(found, true);
      SGYR.log.debug('My Courses page did not contain a course listing.');
    } catch (err) {
      SGYR.log.debug('Could not refresh course list', err);
    }
    return dir;
  }

  /** Re-send the current directory to listeners (course preferences changed). */
  async function notify() {
    const dir = await load();
    for (const fn of listeners) SGYR.safe('directory listener', () => fn(dir));
  }

  function onUpdate(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function start() {
    // Header menus render their links only when opened: watch for them.
    const header = document.querySelector(SGYR.sel.get('global.header'));
    if (header) {
      SGYR.observer.watch(header, { childList: true, subtree: true }, () => {
        if (header.querySelector('a[href^="/course/"], a[href^="/group/"]')) harvest();
      }, { debounce: 300 });
    }
    harvest();
  }

  function stop() {
    listeners.clear();
  }

  /** The course list if already loaded (sync), else null. Preloaded at start. */
  function snapshot() {
    return directory;
  }

  /** Full course record by id from the loaded list, or null. */
  function course(id) {
    return (directory && directory.courses.find((c) => String(c.id) === String(id))) || null;
  }

  SGYR.destinations = Object.freeze({ STATIC, load, harvest, ensureFresh, addGroups, onUpdate, notify, start, stop, splitCourseTitle, snapshot, course });
})();
