/*
 * Redesign for Schoology — lifecycle.
 *
 * document_start
 *   1. Classify the URL. Evaluation and sign-in pages: stop here, touch nothing.
 *   2. Restore the last applied look from localStorage (synchronous), so the
 *      first paint is already themed. First visit only: add `sgyr-pending`
 *      to <html> instead (hides the page until settings load; a 1.2 s timer
 *      always removes it).
 *   3. Load settings. Enabled → add `sgyr` + appearance attributes (CSS is
 *      already injected, so the redesign paints first time). Disabled → clear.
 * DOMContentLoaded
 *   4. Verify the Schoology shell (#header, main#wrapper) and re-check for
 *      evaluation markers. Fail → remove everything.
 *   5. Start shared modules, then the page modules that match the page.
 *   6. Reveal: until now <body> is hidden (themed background only) so the
 *      half-built page never shows; data-sgyr-shown is set on the next frame
 *      (a 4 s timer always sets it).
 * Afterwards
 *   - Settings changes apply live; turning the redesign off tears down
 *     everything (owned nodes, patched attributes, listeners, observers).
 *   - In-page navigation restarts only the page modules.
 *   - If the extension is disabled or reloaded, the orphaned script notices
 *     (chrome.runtime.id disappears) and tears down.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.bootstrap) return;

  // Page modules (content/pages/*.js) load before this file and push
  // themselves onto SGYR.pages.
  const PAGE_MODULES = (SGYR.pages = SGYR.pages || []);
  const PENDING_TIMEOUT = 1200;
  // Longest the page stays hidden waiting for the session to build it.
  const REVEAL_TIMEOUT = 4000;
  const WARM_KEYS = ['sgyrFeedCache', 'sgyrGradeCache', 'sgyrGradeTrend', 'sgyrGradeItems', 'sgyrGradeRecent', 'sgyrPsTrends', 'sgyrPowerSchoolScores', 'sgyrGroups', 'sgyrRecent', 'sgyrMaterials', 'sgyrToday', 'sgyrTodayV', 'sgyrFirstName', 'sgyrNotes', 'sgyrIsland', 'sgyrProfileLinks'];

  let running = false;
  let activeModules = [];
  let pendingTimer = 0;
  let revealTimer = 0;
  let invalidationTimer = 0;
  let unsubscribeSettings = null;
  let orphaned = false;
  let pendingPalette = false;

  /** Page module shape: { id, match(page) -> bool, start(page), stop(), onSettings?(next, prev) } */
  function registerPage(module) {
    if (!PAGE_MODULES.includes(module)) PAGE_MODULES.push(module);
  }

  function whenRoot(callback) {
    if (document.documentElement) {
      callback(document.documentElement);
      return;
    }
    const mo = new MutationObserver(() => {
      if (!document.documentElement) return;
      mo.disconnect();
      callback(document.documentElement);
    });
    mo.observe(document, { childList: true });
  }

  function setPageFlags(page) {
    SGYR.appearance.setFlag('page', page ? page.type : null);
    SGYR.appearance.setFlag('subpage', page && page.sub ? page.sub : null);
  }

  function startPageModules(page) {
    activeModules = PAGE_MODULES.filter((module) => SGYR.safe(module.id + ' match', () => module.match(page)));
    for (const module of activeModules) {
      SGYR.safe(module.id + ' start', () => module.start(page));
    }
  }

  function stopPageModules() {
    for (const module of activeModules) {
      if (module.stop) SGYR.safe(module.id + ' stop', () => module.stop());
    }
    activeModules = [];
  }

  function stopSession() {
    if (!running) return;
    running = false;
    SGYR.state.active = false;
    stopPageModules();
    SGYR.safe('palette stop', () => SGYR.palette.stop());
    SGYR.safe('menubar stop', () => SGYR.menubar.stop());
    SGYR.safe('day calendar close', () => SGYR.dayCalendar.close());
    SGYR.safe('topbar stop', () => SGYR.topbar.stop());
    SGYR.safe('all settings stop', () => SGYR.allSettings.stop());
    SGYR.safe('notes stop', () => SGYR.notes && SGYR.notes.stop());
    SGYR.safe('quick settings stop', () => SGYR.quickSettings.stop());
    SGYR.safe('course editor stop', () => SGYR.courseEditor.stop());
    SGYR.safe('schedule stop', () => SGYR.scheduleUI.stop());
    SGYR.safe('school submit stop', () => SGYR.schoolSubmit && SGYR.schoolSubmit.stop());
    SGYR.safe('navigation stop', () => SGYR.navigation.stop());
    SGYR.safe('header menus stop', () => SGYR.headerMenus.stop());
    SGYR.safe('nav menus stop', () => SGYR.navMenus.stop());
    SGYR.safe('today stop', () => SGYR.today.stop());
    SGYR.safe('island stop', () => SGYR.island.stop());
    SGYR.safe('tour stop', () => SGYR.tour.stop());
    SGYR.safe('account menu stop', () => SGYR.accountMenu.stop());
    SGYR.safe('destinations stop', () => SGYR.destinations.stop());
    SGYR.safe('a11y stop', () => SGYR.a11y.stop());
    SGYR.session.end();
    SGYR.observer.disconnectAll();
    SGYR.dom.removeOwned();
    SGYR.dom.restoreAttrs();
  }

  /** Remove every trace of the redesign from this page. */
  function standDown(reason) {
    if (reason) SGYR.log.debug('Standing down:', reason);
    stopSession();
    clearTimeout(pendingTimer);
    SGYR.instant.remove();
    whenRoot(() => SGYR.appearance.clear());
  }

  /**
   * Links from the toolbar popup and old options links land here:
   * /home#sgyr-open=menu | courses | schedule | settings[-section]. Also remembers this site's
   * address so the toolbar button knows where to send you.
   */
  function openFromOptions() {
    const kv = SGYR.settingsStore.kv;
    kv.get('sgyrOrigin', '').then((saved) => { if (saved !== location.origin) kv.set('sgyrOrigin', location.origin); }).catch(() => {});
    const m = /^#sgyr-open=(menu|courses|schedule|settings)(?:-([a-z-]{1,20}))?$/.exec(location.hash);
    if (!m) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    setTimeout(() => SGYR.safe('open from options', () => {
      if (m[1] === 'settings') SGYR.allSettings.open(m[2]);
      else if (m[1] === 'courses') SGYR.courseEditor.open();
      else if (m[1] === 'schedule') SGYR.scheduleUI.open();
      else SGYR.accountMenu.editMenu();
    }), 900);
  }

  function startSession() {
    if (running || orphaned) return;
    const settings = SGYR.state.settings;
    if (!settings || !settings.enabled) return;
    const page = SGYR.page.detect();
    if (page.type === 'excluded') return standDown(page.reason);
    if (!SGYR.page.verifyDom()) return standDown('Schoology page shell not found');
    if (SGYR.page.isEvaluationDom()) return standDown('evaluation interface detected');

    SGYR.state.page = page;
    // The saved copy goes before any module looks up elements by id.
    SGYR.instant.remove();
    SGYR.appearance.apply(settings);
    SGYR.appearance.activate();
    setPageFlags(page);
    running = true;
    SGYR.state.active = true;

    SGYR.safe('pick school', () => SGYR.schedule.pickSchoolOnce());
    SGYR.safe('a11y start', () => SGYR.a11y.start());
    SGYR.safe('destinations start', () => SGYR.destinations.start());
    SGYR.safe('navigation start', () => SGYR.navigation.start());
    SGYR.safe('header menus start', () => SGYR.headerMenus.start());
    SGYR.safe('nav menus start', () => SGYR.navMenus.start());
    SGYR.safe('account menu start', () => SGYR.accountMenu.start());
    // Minimal: the menu bar replaces the top bar; no pop-outs, tour or Today.
    if (SGYR.minimal()) SGYR.safe('menubar start', () => SGYR.menubar.start());
    if (!SGYR.minimal()) {
      SGYR.safe('island start', () => SGYR.island.start());
      SGYR.safe('tour', () => SGYR.tour.auto());
    }
    SGYR.safe('shortcuts start', () => SGYR.shortcuts.start());
    SGYR.safe('notes start', () => SGYR.notes && SGYR.notes.start());
    SGYR.safe('quick settings start', () => SGYR.quickSettings.start());
    SGYR.safe('schedule start', () => SGYR.scheduleUI.start());
    // Group icons: your picks load in; a change redraws the group menus.
    if (SGYR.groupIcons) {
      SGYR.groupIcons.load().then(() => SGYR.safe('group icons', () => SGYR.headerMenus.refresh()));
      SGYR.session.onCleanup(SGYR.groupIcons.onChange(() => {
        SGYR.safe('group icons: menus', () => SGYR.headerMenus.refresh());
        SGYR.safe('group icons: nav', () => SGYR.navMenus && SGYR.navMenus.invalidate());
      }));
    }
    // After the avatar menu and Day badge exist: groups them on the right.
    SGYR.safe('topbar start', () => SGYR.topbar.start());
    SGYR.safe('open from options', openFromOptions);
    if (SGYR.todayEnabled()) SGYR.safe('today start', () => SGYR.today.start());
    startPageModules(page);
    if (pendingPalette) {
      pendingPalette = false;
      SGYR.safe('palette (early shortcut)', () => SGYR.palette.open());
    }
    SGYR.observer.onUrlChange(onUrlChange);
    SGYR.appearance.setFlag('ready', 'true');
    SGYR.diagnostics.readyAt = performance.now();
    try { performance.measure('sgyr: start-up', { start: SGYR.diagnostics.bootAt, end: SGYR.diagnostics.readyAt }); } catch (err) { /* no user timing */ }
    // Reveal once this frame's deferred placement (rAF) has run too.
    requestAnimationFrame(reveal);
    // Saved copies the menus, Today and search paint from: read them into
    // memory while idle so the first open shows data, not a placeholder.
    SGYR.session.onCleanup(SGYR.idle(() => {
      if (!running) return;
      SGYR.settingsStore.kv.prefetch(WARM_KEYS).then(() => {
        if (running && SGYR.palette && SGYR.palette.warm) SGYR.palette.warm();
      });
    }, 2500, 'warm saved copies'));

    // A test player could be injected after load: re-check once everything settled.
    window.addEventListener('load', () => {
      if (SGYR.page.isEvaluationDom()) standDown('evaluation interface detected after load');
    }, { once: true, signal: SGYR.session.signal });

    if (settings.debug) {
      SGYR.log.debug('Page', page, 'modules', activeModules.map((m) => m.id));
    }
    return undefined;
  }

  function reveal() {
    clearTimeout(revealTimer);
    SGYR.instant.remove();
    SGYR.appearance.setFlag('shown', 'true');
  }

  function onUrlChange() {
    const next = SGYR.page.detect();
    const prev = SGYR.state.page || {};
    if (next.type === 'excluded') return standDown(next.reason);
    if (next.type === prev.type && next.sub === prev.sub && next.id === prev.id) return undefined;
    stopPageModules();
    SGYR.state.page = next;
    setPageFlags(next);
    startPageModules(next);
    SGYR.safe('notes navigate', () => SGYR.notes && SGYR.notes.onNavigate(next));
    return undefined;
  }

  function restartSession() {
    stopSession();
    SGYR.dom.onReady(startSession);
  }

  function onSettingsChange(next, prev) {
    if (orphaned) return;
    SGYR.state.settings = next;
    if (!next.enabled) {
      SGYR.appearance.forget();
      standDown('turned off in settings');
      return;
    }
    const page = SGYR.page.detect();
    if (page.type === 'excluded') return;
    if (!running) {
      SGYR.state.page = page;
      whenRoot(() => {
        SGYR.appearance.apply(next);
        SGYR.appearance.activate();
        SGYR.appearance.remember();
        setPageFlags(page);
      });
      SGYR.dom.onReady(startSession);
      if (prev && !prev.enabled) SGYR.dom.onReady(() => SGYR.a11y.announce('Redesign for Schoology turned on.'));
      return;
    }
    SGYR.appearance.apply(next);
    SGYR.appearance.remember();
    if (JSON.stringify(next.courseOverrides) !== JSON.stringify(prev.courseOverrides)) {
      SGYR.safe('course prefs: menus', () => SGYR.headerMenus.refresh());
      SGYR.safe('course prefs: navMenus', () => SGYR.navMenus && SGYR.navMenus.invalidate());
      SGYR.safe('course prefs: editor', () => SGYR.courseEditor.refresh());
      SGYR.safe('course prefs: lists', () => SGYR.destinations.notify());
    }
    if (JSON.stringify(next.schoolSchedule) !== JSON.stringify(prev.schoolSchedule)) {
      SGYR.safe('schedule: badge', () => SGYR.scheduleUI.refresh());
      SGYR.safe('schedule: menus', () => SGYR.headerMenus.refresh());
      SGYR.safe('schedule: navMenus', () => SGYR.navMenus && SGYR.navMenus.invalidate());
      SGYR.safe('schedule: lists', () => SGYR.destinations.notify());
      SGYR.safe('schedule: home', () => SGYR.homePage && SGYR.homePage.refreshNow && SGYR.homePage.refreshNow());
      SGYR.safe('schedule: calendar', () => SGYR.calendarPage && SGYR.calendarPage.refresh());
    }
    const shortcutsChanged = JSON.stringify(next.shortcuts) !== JSON.stringify(prev.shortcuts) || next.shortcutsEnabled !== prev.shortcutsEnabled;
    const minimalChanged = SGYR.settingsStore.isMinimal(next) !== SGYR.settingsStore.isMinimal(prev);
    if (prev && prev.instantPages && !next.instantPages) SGYR.safe('instant pages off', () => SGYR.instant.clearAll());
    if (shortcutsChanged || minimalChanged) {
      // Shortcut hints and Minimal-only modules need a clean session rebuild.
      restartSession();
      return;
    }
    const wasToday = SGYR.settingsStore.isTodayEnabled(prev);
    const nowToday = SGYR.settingsStore.isTodayEnabled(next);
    if (wasToday !== nowToday) {
      if (nowToday) SGYR.safe('today start', () => SGYR.today.start());
      else SGYR.safe('today stop', () => SGYR.today.stop());
      if (SGYR.accountMenu && SGYR.accountMenu.invalidate) SGYR.safe('account menu today sync', () => SGYR.accountMenu.invalidate());
    } else if (nowToday && prev && next.todayMode !== prev.todayMode) {
      SGYR.safe('today mode', () => SGYR.today.onModeChange && SGYR.today.onModeChange(next, prev));
    }
    SGYR.safe('island settings', () => SGYR.island.onSettings(next, prev));
    SGYR.safe('notes settings', () => SGYR.notes && SGYR.notes.onSettings && SGYR.notes.onSettings(next, prev));
    for (const module of activeModules) {
      if (module.onSettings) SGYR.safe(module.id + ' settings', () => module.onSettings(next, prev));
    }
  }

  function extensionAlive() {
    try {
      return !!(globalThis.chrome && chrome.runtime && chrome.runtime.id);
    } catch (err) {
      return false;
    }
  }

  function watchForOrphaning() {
    const check = () => {
      if (extensionAlive()) return;
      orphaned = true;
      clearInterval(invalidationTimer);
      document.removeEventListener('visibilitychange', check);
      if (unsubscribeSettings) unsubscribeSettings();
      standDown('extension disabled or reloaded');
    };
    invalidationTimer = setInterval(() => { if (!document.hidden) check(); }, 3000);
    document.addEventListener('visibilitychange', check);
  }

  async function init() {
    const page = SGYR.page.detect();
    SGYR.state.page = page;
    if (page.type === 'excluded') return; // Never touch evaluation or sign-in pages.

    // Paint the redesign from the first frame: restore the last applied look
    // synchronously (see appearance.recall). Only a first-ever visit falls
    // back to hiding the page until settings arrive.
    revealTimer = setTimeout(reveal, REVEAL_TIMEOUT);
    whenRoot((html) => {
      if (SGYR.appearance.recall()) {
        SGYR.appearance.activate();
        setPageFlags(page);
        return;
      }
      html.classList.add(SGYR.appearance.PENDING_CLASS);
      pendingTimer = setTimeout(() => html.classList.remove(SGYR.appearance.PENDING_CLASS), PENDING_TIMEOUT);
    });

    // A saved copy of this page (course pages) fills the load wait.
    SGYR.safe('instant page', () => SGYR.instant.early(page));

    // Saved data is read alongside, but the look never waits for it.
    const prefetched = SGYR.settingsStore.kv.prefetch(['sgyrDirectory', 'sgyrTiles', 'sgyrMenuList', 'sgyrProfileName', 'sgyrOrigin', 'sgyrUi', 'sgyrDoneItems', 'sgyrReads', 'sgyrDueCache', 'sgyrTour', 'sgyrPowerSchool']).catch(() => {});
    const settings = await SGYR.settingsStore.load();
    SGYR.state.settings = settings;
    unsubscribeSettings = SGYR.settingsStore.onChange(onSettingsChange);
    watchForOrphaning();

    if (!settings.enabled) {
      SGYR.appearance.forget();
      standDown();
      return;
    }
    if (!settings.instantPages) {
      SGYR.instant.remove();
      SGYR.instant.clearAll();
    }
    whenRoot(() => {
      SGYR.appearance.apply(settings);
      SGYR.appearance.activate();
      SGYR.appearance.remember();
      setPageFlags(page);
      clearTimeout(pendingTimer);
    });
    await prefetched;
    // Course list ready before page modules start (course names, icons and
    // the icon tile then render without a visible swap). Also simplify course
    // tab titles immediately without waiting for DOMContentLoaded.
    SGYR.destinations.load().then(() => {
      if (SGYR.names) SGYR.names.earlyTitle(page);
    }, () => {});
    // The toolbar button's "All settings" opens the pop-up in this tab.
    try {
      chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (!message || message.type !== 'sgyr:open-settings' || sender.id !== chrome.runtime.id) return false;
        if (!running) { sendResponse({ ok: false }); return false; }
        SGYR.safe('open settings', () => SGYR.allSettings.open(message.section));
        sendResponse({ ok: true });
        return false;
      });
    } catch (err) { /* context gone */ }
    // Cmd/Ctrl+K pressed while the page is still loading used to reach
    // Schoology's own search; hold it and open the palette once started.
    window.addEventListener('keydown', (event) => {
      if (running || orphaned || !SGYR.state.settings || !SGYR.state.settings.shortcutsEnabled) return;
      const combo = SGYR.settingsStore.shortcuts.eventToCombo(event);
      if (!combo || combo !== SGYR.state.settings.shortcuts.palette) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      pendingPalette = true;
    }, true);
    SGYR.dom.onReady(startSession);
  }

  SGYR.bootstrap = Object.freeze({
    init,
    registerPage,
    restart: restartSession,
    standDown,
    get running() { return running; }
  });
})();
