/*
 * Schoology Redesign — applies settings to the page.
 *
 * Everything is expressed as data attributes and CSS custom properties on
 * <html>, so stylesheets react instantly without a reload, and `clear()`
 * leaves no trace.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.appearance) return;

  const ROOT_CLASS = 'sgyr';
  const PENDING_CLASS = 'sgyr-pending';

  const ATTRS = {
    theme: 'data-sgyr-theme',
    density: 'data-sgyr-density',
    font: 'data-sgyr-font',
    lineHeight: 'data-sgyr-line-height',
    letterSpacing: 'data-sgyr-letter-spacing',
    readingWidth: 'data-sgyr-reading-width',
    motion: 'data-sgyr-motion',
    focus: 'data-sgyr-focus',
    nav: 'data-sgyr-nav',
    wideCourses: 'data-sgyr-course-width',
    accentColor: 'data-sgyr-accent',
    designTheme: 'data-sgyr-design',
    surfaceStyle: 'data-sgyr-surface',
    hideHeaderGrades: 'data-sgyr-hide-grades',
    hideHeaderResources: 'data-sgyr-hide-resources',
    performance: 'data-sgyr-perf'
  };

  const STYLE_PROPS = ['--sgyr-text-scale'];

  let darkQuery = null;
  let lastSettings = null;

  function rootEl() {
    return document.documentElement;
  }

  function onSystemSchemeChange() {
    const html = rootEl();
    if (!html || !lastSettings || !html.hasAttribute(ATTRS.theme)) return;
    html.setAttribute('data-sgyr-scheme', effectiveScheme(lastSettings));
  }

  function apply(settings) {
    const html = rootEl();
    if (!html || !settings) return;
    lastSettings = settings;
    if (!darkQuery && globalThis.matchMedia) {
      darkQuery = globalThis.matchMedia('(prefers-color-scheme: dark)');
      darkQuery.addEventListener('change', onSystemSchemeChange);
    }
    // One computed hook for stylesheets: the effective light/dark scheme,
    // plus whether the high-contrast palette is requested.
    html.setAttribute('data-sgyr-scheme', effectiveScheme(settings));
    html.setAttribute('data-sgyr-contrast', settings.theme === 'contrast' ? 'more' : 'standard');
    html.setAttribute(ATTRS.theme, settings.theme);
    html.setAttribute(ATTRS.density, settings.density);
    html.setAttribute(ATTRS.font, settings.font);
    html.setAttribute(ATTRS.lineHeight, settings.lineHeight);
    html.setAttribute(ATTRS.letterSpacing, settings.letterSpacing);
    html.setAttribute(ATTRS.readingWidth, settings.readingWidth);
    html.setAttribute(ATTRS.motion, settings.reduceMotion ? 'reduce' : 'system');
    html.setAttribute(ATTRS.focus, settings.enhancedFocus ? 'enhanced' : 'standard');
    html.setAttribute(ATTRS.nav, settings.responsiveNav ? 'collapsible' : 'static');
    html.setAttribute(ATTRS.wideCourses, settings.wideCourses ? 'full' : 'standard');
    html.setAttribute(ATTRS.accentColor, settings.accentColor);
    html.setAttribute(ATTRS.designTheme, settings.designTheme || 'default');
    html.setAttribute(ATTRS.surfaceStyle, settings.surfaceStyle);
    html.setAttribute(ATTRS.hideHeaderGrades, settings.hideHeaderGrades ? 'on' : 'off');
    html.setAttribute(ATTRS.hideHeaderResources, settings.hideHeaderResources ? 'on' : 'off');
    html.setAttribute(ATTRS.performance, SGYR.settingsStore.isMinimal(settings) ? 'minimal' : SGYR.settingsStore.isLite(settings) ? 'lite' : 'full');
    html.style.setProperty('--sgyr-text-scale', String(settings.textScale));
  }

  function activate() {
    const html = rootEl();
    if (!html) return;
    html.classList.add(ROOT_CLASS);
    html.classList.remove(PENDING_CLASS);
  }

  function clear() {
    const html = rootEl();
    if (darkQuery) {
      darkQuery.removeEventListener('change', onSystemSchemeChange);
      darkQuery = null;
    }
    lastSettings = null;
    if (!html) return;
    html.classList.remove(ROOT_CLASS, PENDING_CLASS);
    for (const attr of Object.values(ATTRS)) html.removeAttribute(attr);
    for (const prop of STYLE_PROPS) html.style.removeProperty(prop);
    // Remove any other extension-owned data attribute (page modules use data-sgyr-*).
    for (const attr of Array.from(html.attributes)) {
      if (attr.name.startsWith('data-sgyr-')) html.removeAttribute(attr.name);
    }
    if (html.getAttribute('style') === '') html.removeAttribute('style');
  }

  /** Effective light/dark for the current settings (used by "toggle theme"). */
  function effectiveScheme(settings) {
    const theme = settings ? settings.theme : 'system';
    if (theme === 'light' || theme === 'dark') return theme;
    const dark = globalThis.matchMedia && globalThis.matchMedia('(prefers-color-scheme: dark)').matches;
    return dark ? 'dark' : 'light';
  }

  /** Set or clear a page-level state flag, e.g. data-sgyr-home-todo="replaced". */
  function setFlag(name, value) {
    const html = rootEl();
    if (!html) return;
    const attr = 'data-sgyr-' + name;
    if (value === null || value === undefined || value === false) html.removeAttribute(attr);
    else html.setAttribute(attr, String(value));
  }

  SGYR.appearance = Object.freeze({ ROOT_CLASS, PENDING_CLASS, apply, activate, clear, effectiveScheme, setFlag });
})();
