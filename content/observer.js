/*
 * Redesign for Schoology — targeted, debounced MutationObserver registry and
 * URL-change detection.
 *
 *  - Observers are attached to specific containers, never to the whole
 *    document for the life of the page.
 *  - Mutation records caused by extension-owned nodes are ignored, so
 *    rendering inside a callback cannot trigger the callback again.
 *  - Callbacks are batched: setTimeout(debounce) + requestAnimationFrame.
 *  - All observers are disconnected when the session ends.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.observer) return;

  const watchers = new Set();
  const MAX_PENDING = 500;

  function isOwnedRecord(record) {
    const isOwned = SGYR.dom.isOwned;
    if (isOwned(record.target)) return true;
    if (record.type !== 'childList') return false;
    const nodes = [...record.addedNodes, ...record.removedNodes];
    if (!nodes.length) return false;
    return nodes.every((node) => {
      if (node.nodeType !== 1) return node.nodeType === 3 && isOwned(record.target);
      return node.hasAttribute && node.hasAttribute(SGYR.dom.OWNED_ATTR);
    });
  }

  function flush(watcher) {
    watcher.timer = 0;
    watcher.frame = 0;
    const records = watcher.pending;
    watcher.pending = [];
    if (!watcher.active) return;
    SGYR.safe('observer callback', () => watcher.callback(records));
  }

  function schedule(watcher) {
    if (watcher.timer || watcher.frame) return;
    watcher.timer = setTimeout(() => {
      watcher.timer = 0;
      watcher.frame = requestAnimationFrame(() => flush(watcher));
    }, watcher.debounce);
  }

  /**
   * Observe `target`. Returns a stop() function.
   * @param {Node} target
   * @param {MutationObserverInit} options
   * @param {(records: MutationRecord[]) => void} callback
   * @param {{debounce?: number}} [config]
   */
  function watch(target, options, callback, config) {
    if (!target) return () => {};
    const watcher = {
      target,
      callback,
      debounce: (config && config.debounce) || 120,
      pending: [],
      timer: 0,
      frame: 0,
      active: true,
      mo: null
    };
    watcher.mo = new MutationObserver((records) => {
      const relevant = records.filter((record) => !isOwnedRecord(record));
      if (!relevant.length) return;
      if (watcher.pending.length < MAX_PENDING) watcher.pending.push(...relevant);
      schedule(watcher);
    });
    watcher.mo.observe(target, options);
    watchers.add(watcher);
    const stop = () => {
      if (!watcher.active) return;
      watcher.active = false;
      watcher.mo.disconnect();
      clearTimeout(watcher.timer);
      cancelAnimationFrame(watcher.frame);
      watchers.delete(watcher);
    };
    SGYR.session.onCleanup(stop);
    return stop;
  }

  /**
   * Resolve with the first element matching `selector` under `scope`, or
   * null after `timeout` ms. Uses a temporary observer that is always
   * disconnected.
   */
  function waitFor(selector, options) {
    const opts = options || {};
    const scope = opts.scope || document;
    const timeout = opts.timeout || 8000;
    const existing = scope.querySelector(selector);
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      const observeRoot = scope === document ? document.documentElement : scope;
      let done = false;
      let check = 0;
      const finish = (value) => {
        if (done) return;
        done = true;
        mo.disconnect();
        clearTimeout(timer);
        clearTimeout(check);
        resolve(value);
      };
      // While a page loads it mutates hundreds of times; search the document
      // at most every 32 ms instead of after every batch. (A timer, not
      // requestAnimationFrame: background tabs don't paint.)
      const mo = new MutationObserver(() => {
        if (check) return;
        check = setTimeout(() => {
          check = 0;
          const found = scope.querySelector(selector);
          if (found) finish(found);
        }, 32);
      });
      mo.observe(observeRoot, { childList: true, subtree: true });
      const timer = setTimeout(() => finish(scope.querySelector(selector)), timeout);
      SGYR.session.signal.addEventListener('abort', () => finish(null), { once: true });
    });
  }

  /**
   * Call `callback(newHref, oldHref)` whenever the URL changes without a full
   * page load (hash routes, pushState navigation, back/forward).
   */
  function onUrlChange(callback) {
    let last = location.href;
    const check = () => {
      if (location.href === last) return;
      const previous = last;
      last = location.href;
      SGYR.safe('url change', () => callback(location.href, previous));
    };
    const signal = SGYR.session.signal;
    window.addEventListener('popstate', check, { signal });
    window.addEventListener('hashchange', check, { signal });
    const hasNavApi = !!(window.navigation && typeof window.navigation.addEventListener === 'function');
    if (hasNavApi) {
      window.navigation.addEventListener('navigatesuccess', check, { signal });
    } else {
      // Fallback poll when the Navigation API isn't available.
      const interval = setInterval(check, 1000);
      SGYR.session.onCleanup(() => clearInterval(interval));
    }
  }

  function disconnectAll() {
    for (const watcher of Array.from(watchers)) {
      watcher.active = false;
      watcher.mo.disconnect();
      clearTimeout(watcher.timer);
      cancelAnimationFrame(watcher.frame);
    }
    watchers.clear();
  }

  SGYR.observer = Object.freeze({ watch, waitFor, onUrlChange, disconnectAll, get count() { return watchers.size; } });
})();
