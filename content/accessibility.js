/*
 * Redesign for Schoology — accessibility helpers.
 *
 *  - Adds a responsive viewport meta tag (Schoology ships without one), so
 *    the page can reflow at 320 CSS px / 400% zoom. Removed on teardown.
 *  - Provides an extension-owned polite live region. Schoology's own
 *    #sgy-announcer-* regions are never written to.
 *  - Makes pseudo-buttons (span[role=button]) that lack a tab stop keyboard
 *    operable, and repairs missing accessible names only where the name can
 *    be derived from the element itself.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.a11y) return;

  const { h, owned, patchAttr, text } = SGYR.dom;
  const enhancedToggles = new WeakSet();
  let liveRegion = null;
  let announceTimer = 0;
  let idleHandle = 0;

  function ensureViewport() {
    if (document.querySelector(SGYR.sel.get('global.viewportMeta'))) return;
    if (!document.head) return;
    const meta = owned(h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }));
    document.head.appendChild(meta);
  }

  function ensureLiveRegion() {
    if (liveRegion && liveRegion.isConnected) return liveRegion;
    liveRegion = owned(h('div', {
      id: 'sgyr-live',
      class: 'sgyr-visually-hidden',
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': 'true'
    }));
    document.body.appendChild(liveRegion);
    return liveRegion;
  }

  /** Announce a short message to screen readers (polite). */
  function announce(message) {
    const region = ensureLiveRegion();
    clearTimeout(announceTimer);
    region.textContent = '';
    // A short delay makes repeated identical messages re-announce.
    announceTimer = setTimeout(() => {
      region.textContent = message;
    }, 60);
  }

  /**
   * Make a pseudo-button keyboard operable: focusable, and the given keys
   * activate it exactly like a click. Only add keys Schoology does not
   * already handle — e.g. grade-row toggles react to Enter natively but not
   * to Space, so adding Enter there would toggle twice.
   * @param {Element} el
   * @param {{enter?: boolean, space?: boolean}} [keys] default: both
   */
  function makeKeyboardButton(el, keys) {
    if (!el || enhancedToggles.has(el)) return;
    enhancedToggles.add(el);
    const handleEnter = !keys || keys.enter !== false;
    const handleSpace = !keys || keys.space !== false;
    if (el.tabIndex < 0 && !el.hasAttribute('tabindex')) patchAttr(el, 'tabindex', '0');
    el.addEventListener('keydown', (event) => {
      if (event.target !== el || event.defaultPrevented) return;
      if ((event.key === 'Enter' && handleEnter) || (event.key === ' ' && handleSpace)) {
        event.preventDefault();
        el.click();
      }
    }, { signal: SGYR.session.signal });
  }

  function hasAccessibleName(el) {
    if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.getAttribute('title')) return true;
    if (text(el)) return true;
    return Array.from(el.querySelectorAll('img[alt], svg[aria-label], [aria-label]')).some((child) => (child.getAttribute('alt') || child.getAttribute('aria-label') || '').trim());
  }

  /**
   * Give unnamed links/buttons a name derived from their own image title or
   * a child's title attribute. Never invents a name from surrounding text.
   */
  function repairNames(scope) {
    if (!scope) return;
    const candidates = scope.querySelectorAll('a[href], button, [role="button"]');
    for (const el of candidates) {
      if (SGYR.dom.isOwned(el) || hasAccessibleName(el)) continue;
      const source = el.querySelector('img[title], [title]');
      const name = source ? (source.getAttribute('title') || '').trim() : '';
      if (name) {
        patchAttr(el, 'aria-label', name);
        SGYR.log.debug('Added accessible name', name);
      }
    }
  }

  function start() {
    ensureViewport();
    ensureLiveRegion();
    const content = document.querySelector(SGYR.sel.get('global.mainContentWrapper'));
    const idle = globalThis.requestIdleCallback || ((fn) => setTimeout(fn, 250));
    idleHandle = idle(() => {
      idleHandle = 0;
      if (SGYR.state.active) SGYR.safe('repair names', () => repairNames(content));
    }, { timeout: 1500 });
  }

  function stop() {
    if (idleHandle) (globalThis.cancelIdleCallback || clearTimeout)(idleHandle);
    idleHandle = 0;
    clearTimeout(announceTimer);
    liveRegion = null;
  }

  SGYR.a11y = Object.freeze({ start, stop, announce, makeKeyboardButton, repairNames, ensureViewport });
})();
