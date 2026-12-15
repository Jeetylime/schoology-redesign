/*
 * Redesign for Schoology — core runtime: namespace, logging, safe execution,
 * session lifecycle, DOM construction, ownership and attribute patching,
 * and date helpers.
 *
 * Ownership model
 *  - Every element the extension creates carries `data-sgyr-owned`.
 *  - Every attribute the extension sets on a Schoology element goes through
 *    `SGYR.dom.patchAttr`, which remembers the original value.
 *  - `SGYR.dom.removeOwned()` + `SGYR.dom.restoreAttrs()` undo everything.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.dom) return;

  const PREFIX = '[Redesign for Schoology]';

  SGYR.state = SGYR.state || { settings: null, page: null, active: false };
  SGYR.diagnostics = SGYR.diagnostics || { missing: [], errors: [] };

  /* ------------------------------------------------------------------ */
  /* Logging                                                             */
  /* ------------------------------------------------------------------ */

  /**
   * Run fn when the browser is idle (at the latest after `timeout` ms).
   * Returns a cancel function. Used for warm-ups that must never compete
   * with the first paint or a click.
   */
  SGYR.idle = function idle(fn, timeout, label) {
    const name = 'idle: ' + (label || fn.name || 'task');
    if (typeof globalThis.requestIdleCallback === 'function') {
      const id = globalThis.requestIdleCallback(() => SGYR.safe(name, fn), { timeout: timeout || 2000 });
      return () => globalThis.cancelIdleCallback(id);
    }
    const id = setTimeout(() => SGYR.safe(name, fn), Math.min(timeout || 2000, 300));
    return () => clearTimeout(id);
  };

  /**
   * Call fn at most once per `gap` ms (for hover / focus warm-ups that fire
   * on every pointerenter).
   */
  SGYR.throttleWarm = function throttleWarm(fn, gap) {
    let last = 0;
    return (...args) => {
      const now = Date.now();
      if (now - last < (gap || 15000)) return;
      last = now;
      SGYR.safe('warm-up', () => fn(...args));
    };
  };

  /**
   * A URL that is safe to navigate to or put in an href/src: a path on this
   * site, or an http(s)/blob: address. javascript:, data:, vbscript: and
   * protocol-relative "//host" values (from scraped teacher content, stored
   * data or a restored backup) come back as ''.
   */
  const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction', 'xlink:href']);
  SGYR.safeUrl = function safeUrl(url) {
    const u = String(url == null ? '' : url).trim();
    if (!u) return '';
    if (/^[/?#](?![/\\])/.test(u)) return u;
    try {
      const parsed = new URL(u, location.href);
      // "//host/…" borrows this page's protocol: only allowed back to this site.
      if (/^[/\\]{2}/.test(u) && parsed.origin !== location.origin) return '';
      return /^(https?|blob):$/.test(parsed.protocol) ? u : '';
    } catch (err) {
      return '';
    }
  };

  function debugEnabled() {
    return !!(SGYR.state.settings && SGYR.state.settings.debug);
  }

  SGYR.log = Object.freeze({
    debug(...args) {
      if (debugEnabled()) console.debug(PREFIX, ...args);
    },
    warn(...args) {
      if (debugEnabled()) console.warn(PREFIX, ...args);
    },
    error(...args) {
      SGYR.diagnostics.errors.push({ message: String(args[0]), at: Date.now() });
      console.error(PREFIX, ...args);
    }
  });

  /** Run `fn`, containing any error so one enhancement never breaks another. */
  /** The lite performance profile is on (settings.performance, or Auto on a low-end device). */
  SGYR.lite = function lite() {
    return !!(SGYR.settingsStore && SGYR.settingsStore.isLite(SGYR.state.settings));
  };

  /** The Minimal profile (plain Schoology; heavy features off). */
  SGYR.minimal = function minimal() {
    return !!(SGYR.settingsStore && SGYR.settingsStore.isMinimal(SGYR.state.settings));
  };

  /** Whether Today dashboard is enabled (not Off and not Minimal). */
  SGYR.todayEnabled = function todayEnabled() {
    return !!(SGYR.settingsStore && SGYR.settingsStore.isTodayEnabled(SGYR.state.settings));
  };

  /*
   * Speed: every job run through SGYR.safe is timed (its synchronous part).
   * Jobs over SLOW_MS are kept in SGYR.diagnostics.slow (Developer →
   * Health) and the slowest also go on the browser's performance timeline
   * as "sgyr: <label>" (DevTools → Performance, or
   * performance.getEntriesByType('measure')). Nested jobs count inside
   * their parent too.
   */
  const SLOW_MS = 8;
  const MEASURE_MS = 16;
  SGYR.diagnostics.bootAt = typeof performance !== 'undefined' ? performance.now() : 0;
  SGYR.diagnostics.slow = SGYR.diagnostics.slow || [];

  function noteSlow(label, start, ms) {
    const list = SGYR.diagnostics.slow;
    list.push({ label, ms: Math.round(ms * 10) / 10, at: Math.round(start) });
    if (list.length > 60) { list.sort((a, b) => b.ms - a.ms); list.length = 40; }
    if (ms >= MEASURE_MS) { try { performance.measure('sgyr: ' + label, { start, duration: ms }); } catch (err) { /* no user timing */ } }
  }

  SGYR.safe = function safe(label, fn) {
    const start = performance.now();
    try {
      return fn();
    } catch (err) {
      SGYR.log.error(label + ' failed:', err);
      return undefined;
    } finally {
      const ms = performance.now() - start;
      if (ms >= SLOW_MS) noteSlow(label, start, ms);
    }
  };

  /* ------------------------------------------------------------------ */
  /* Read health                                                         */
  /* ------------------------------------------------------------------ */

  // Whether each Schoology page or feed the extension reads still looked as
  // expected the last time it was read (kv 'sgyrReads'), so a Schoology
  // change shows up as "this read stopped working" instead of empty lists.
  // Shown in the Developer view; views use it to explain an empty result.
  const READS_KEY = 'sgyrReads';
  let reads = null;
  let readsLoading = null;
  let readsTimer = 0;

  /** Saved results merged under any noted this page (those are newer). */
  function loadReads() {
    if (!readsLoading) {
      readsLoading = (async () => {
        const saved = SGYR.settingsStore ? await SGYR.settingsStore.kv.get(READS_KEY, {}).catch(() => ({})) : {};
        reads = Object.assign({}, saved || {}, reads || {});
      })();
    }
    return readsLoading.then(() => reads);
  }

  SGYR.reads = Object.freeze({
    /** Record a read: ok = the page/feed had the expected shape. */
    note(name, ok, count, detail) {
      reads = reads || {};
      reads[name] = { ok: !!ok, count: typeof count === 'number' ? count : null, detail: detail || '', at: Date.now(), page: location.pathname };
      clearTimeout(readsTimer);
      readsTimer = setTimeout(() => {
        loadReads().then((all) => SGYR.settingsStore && SGYR.settingsStore.kv.set(READS_KEY, all)).catch(() => {});
      }, 400);
    },
    all: loadReads,
    /** The last result for one read, or null. */
    async get(name) {
      return (await loadReads())[name] || null;
    }
  });

  /** An error meaning "Schoology's page or feed no longer looks as expected". */
  SGYR.changedError = function changedError(what) {
    const err = new Error(what + ' did not have the expected layout');
    err.changed = true;
    return err;
  };

  /* ------------------------------------------------------------------ */
  /* Session lifecycle                                                   */
  /* ------------------------------------------------------------------ */

  // One AbortController per active session. Every listener the extension adds
  // to the page uses `SGYR.session.signal`, so ending the session removes them.
  let controller = new AbortController();
  const cleanups = [];

  SGYR.session = Object.freeze({
    get signal() {
      return controller.signal;
    },
    onCleanup(fn) {
      cleanups.push(fn);
    },
    end() {
      controller.abort();
      while (cleanups.length) {
        const fn = cleanups.pop();
        SGYR.safe('cleanup', fn);
      }
      controller = new AbortController();
    }
  });

  /* ------------------------------------------------------------------ */
  /* DOM helpers                                                         */
  /* ------------------------------------------------------------------ */

  const OWNED_ATTR = 'data-sgyr-owned';
  const patches = new Map(); // Element -> Map(attrName -> original value | null)

  function appendChildren(el, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false) continue;
      el.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
  }

  /**
   * Create an element. Page-derived text must be passed as children or `text`
   * (always inserted as text nodes — never parsed as HTML).
   *
   * props: class, text, dataset{}, on{event: fn}, any attribute, or boolean
   * properties such as hidden/disabled.
   */
  function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
      for (const [key, value] of Object.entries(props)) {
        if (value === undefined || value === null || value === false) continue;
        if (key === 'class') el.className = value;
        else if (key === 'text') el.textContent = value;
        else if (key === 'dataset') Object.assign(el.dataset, value);
        else if (key === 'on') {
          for (const [type, handler] of Object.entries(value)) {
            el.addEventListener(type, handler, { signal: SGYR.session.signal });
          }
        } else if (value === true) el.setAttribute(key, '');
        else if (URL_ATTRS.has(key)) {
          const safe = SGYR.safeUrl(value);
          if (safe) el.setAttribute(key, safe);
        } else el.setAttribute(key, String(value));
      }
    }
    appendChildren(el, children);
    return el;
  }

  /**
   * Wrap a text field in its own <form> (display: contents, never submits).
   * The first focus of a text field that isn't in a form makes Chromium's
   * autofill scan every loose field on the page: ~50 ms on Home, paid
   * again for each new field. Inside a form it reads just that form (~8 ms).
   */
  function fieldForm(field) {
    return h('form', {
      class: 'sgyr-field-form',
      autocomplete: 'off',
      novalidate: true,
      on: { submit: (event) => event.preventDefault() }
    }, field);
  }

  /**
   * A <dialog> that behaves like a modal one without showModal(): a backdrop
   * of its own, aria-modal, Tab kept inside, Escape / backdrop click close.
   * showModal() makes the rest of the page inert, which restyles every
   * element on open and again on close (~100 ms each on a big page).
   * Returns { show(), hide() }; onClose runs for Escape / backdrop.
   */
  function lightModal(dialog, onClose) {
    const backdrop = owned(h('div', { class: 'sgyr-light-backdrop', hidden: true, 'aria-hidden': 'true', on: { click: () => onClose() } }));
    dialog.classList.add('sgyr-light-modal');
    dialog.setAttribute('aria-modal', 'true');
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const items = Array.from(dialog.querySelectorAll('input:not([disabled]), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter((el) => el.getClientRects().length);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }, { signal: SGYR.session.signal });
    return {
      show() {
        if (!backdrop.isConnected) dialog.before(backdrop);
        backdrop.hidden = false;
        if (!dialog.open) dialog.show();
      },
      hide() {
        backdrop.hidden = true;
        if (dialog.open) dialog.close();
      }
    };
  }

  function owned(el) {
    el.setAttribute(OWNED_ATTR, '');
    return el;
  }

  function isOwned(node) {
    if (!node) return false;
    const el = node.nodeType === 1 ? node : node.parentElement;
    return !!(el && el.closest && el.closest('[' + OWNED_ATTR + ']'));
  }

  /** Set (or with value === null, remove) an attribute on a page element, remembering the original. */
  function patchAttr(el, name, value) {
    if (!el || !el.setAttribute) return;
    let record = patches.get(el);
    if (!record) {
      record = new Map();
      patches.set(el, record);
    }
    if (!record.has(name)) record.set(name, el.hasAttribute(name) ? el.getAttribute(name) : null);
    if (value === null) el.removeAttribute(name);
    else if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  }

  function restoreAttr(el, name) {
    const record = patches.get(el);
    if (!record || !record.has(name)) return;
    const original = record.get(name);
    if (original === null) el.removeAttribute(name);
    else el.setAttribute(name, original);
    record.delete(name);
    if (!record.size) patches.delete(el);
  }

  function restoreAttrs() {
    for (const [el, record] of patches) {
      for (const [name, original] of record) {
        if (original === null) el.removeAttribute(name);
        else el.setAttribute(name, original);
      }
    }
    patches.clear();
  }

  function removeOwned() {
    document.querySelectorAll('[' + OWNED_ATTR + ']').forEach((node) => node.remove());
  }

  function text(el) {
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
  }

  function visuallyHidden(content) {
    return h('span', { class: 'sgyr-visually-hidden' }, content);
  }

  function icon(name, options) {
    return SGYR.icons.svg(name, options);
  }

  function onReady(fn) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', fn, { once: true });
    } else {
      fn();
    }
  }

  /** Same-origin path for a link, or '' if the href points elsewhere. */
  function localPath(href) {
    try {
      const url = new URL(href, location.origin);
      return url.origin === location.origin ? url.pathname + url.search + url.hash : '';
    } catch (err) {
      return '';
    }
  }

  SGYR.dom = Object.freeze({
    OWNED_ATTR,
    h,
    owned,
    isOwned,
    lightModal,
    fieldForm,
    patchAttr,
    restoreAttr,
    restoreAttrs,
    removeOwned,
    text,
    visuallyHidden,
    icon,
    onReady,
    localPath
  });

  /* ------------------------------------------------------------------ */
  /* Dates                                                               */
  /* ------------------------------------------------------------------ */

  const DAY = 24 * 60 * 60 * 1000;

  /**
   * The extension's idea of "now". Developer mode can pretend it's another
   * time (Account menu → Developer → Pretend it's): the offset lives in
   * sessionStorage, so it follows this tab across pages and is gone when
   * the tab closes. Views that depend on the time of day (the school-day
   * bar, the top-bar chip, the tab timer, study hall, pop-outs) read it
   * through SGYR.clock.now() and re-render on SGYR.clock.onChange.
   * Timestamps (cache ages, "saved at") keep using the real clock.
   */
  const CLOCK_KEY = 'sgyrDevClock';
  let clockOffset = 0;
  try { clockOffset = Number(sessionStorage.getItem(CLOCK_KEY)) || 0; } catch (err) { /* storage blocked */ }

  SGYR.clock = Object.freeze({
    now: () => new Date(Date.now() + clockOffset),
    get offset() { return clockOffset; },
    get pretending() { return clockOffset !== 0; },
    /** Pretend it's `date` (a Date), or back to real time with null. */
    set(date) {
      clockOffset = date ? date.getTime() - Date.now() : 0;
      try {
        if (clockOffset) sessionStorage.setItem(CLOCK_KEY, String(clockOffset));
        else sessionStorage.removeItem(CLOCK_KEY);
      } catch (err) { /* storage blocked */ }
      document.documentElement.toggleAttribute('data-sgyr-pretend', !!clockOffset);
      document.dispatchEvent(new CustomEvent('sgyr:clock'));
    },
    /** Run fn whenever the pretend time changes (until the session ends). */
    onChange(fn) {
      document.addEventListener('sgyr:clock', () => SGYR.safe('clock change', fn), SGYR.session ? { signal: SGYR.session.signal } : undefined);
    }
  });
  if (clockOffset) document.documentElement.setAttribute('data-sgyr-pretend', '');

  /**
   * One shared timer for everything that repeats (the school-day card, tab
   * timer, top-bar chip, pop-out checks…), instead of a setInterval each.
   * It ticks every 15 s on the wall clock (:00, :15, :30, :45), so minute
   * countdowns change on the minute. While the tab is hidden only jobs
   * marked { background: true } run (the tab-title timer); when it shows
   * again, every job that came due runs at once.
   *   const stop = SGYR.ticker.every(30000, fn, { background: false });
   */
  const TICK = 15000;
  const jobs = new Set();
  let tickTimer = 0;

  function runJobs(force) {
    const now = Date.now();
    for (const job of Array.from(jobs)) {
      if (!jobs.has(job)) continue;
      if (document.hidden && !job.background) continue;
      if (!force && now - job.last < job.ms - 1000) continue;
      job.last = now;
      SGYR.safe('tick', job.fn);
    }
  }

  function armTicker() {
    clearTimeout(tickTimer);
    if (!jobs.size) { tickTimer = 0; return; }
    tickTimer = setTimeout(() => { runJobs(false); armTicker(); }, TICK - (Date.now() % TICK) + 20);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !jobs.size) return;
    const now = Date.now();
    for (const job of jobs) if (!job.background && now - job.last >= job.ms - 1000) { job.last = now; SGYR.safe('tick', job.fn); }
  });

  SGYR.ticker = Object.freeze({
    /** Run fn about every ms (rounded to 15 s ticks). Returns stop(). */
    every(ms, fn, opts) {
      const job = { ms: Math.max(TICK, ms), fn, last: Date.now(), background: !!(opts && opts.background) };
      jobs.add(job);
      if (!tickTimer) armTicker();
      return () => { jobs.delete(job); if (!jobs.size) armTicker(); };
    },
    get count() { return jobs.size; }
  });

  function startOfDay(date) {
    const d = new Date(date.getTime());
    d.setHours(0, 0, 0, 0);
    return d;
  }

  /** Whole calendar days from `now` to `date` in local time (negative = past). */
  function dayDiff(date, now) {
    return Math.round((startOfDay(date) - startOfDay(now || SGYR.clock.now())) / DAY);
  }

  const fmtDay = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const fmtLongDay = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
  const fmtRelative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

  function relativeDay(date, now) {
    const diff = dayDiff(date, now);
    return fmtRelative.format(diff, 'day');
  }

  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  /**
   * Parse a due date the way Schoology displays it, e.g.
   *   "Due Wednesday, December 2, 2026 at 6:59 pm"
   *   "This was due on Saturday, November 14, 2026 at 6:59 pm"
   *   "Due: Saturday, November 14, 2026 at 6:59 pm"
   * Returns a local Date, or null. Schoology's text is authoritative: the
   * `data-start` attribute on To-Do items is not the due time.
   */
  function parseSchoologyDate(value) {
    const match = /(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),\s*(\d{4})(?:\s+at\s+(\d{1,2}):(\d{2})\s*([ap])\.?\s*m\.?)?/i.exec(value || '');
    if (!match) return null;
    const month = MONTHS.indexOf(match[1].toLowerCase());
    let hour = 23;
    let minute = 59;
    if (match[4]) {
      hour = (Number(match[4]) % 12) + (match[6].toLowerCase() === 'p' ? 12 : 0);
      minute = Number(match[5]);
    }
    const date = new Date(Number(match[3]), month, Number(match[2]), hour, minute);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function greeting(now) {
    const hour = (now || SGYR.clock.now()).getHours();
    if (hour < 5) return 'Good evening';
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  SGYR.time = Object.freeze({
    DAY,
    startOfDay,
    dayDiff,
    relativeDay,
    greeting,
    parseSchoologyDate,
    formatDay: (d) => fmtDay.format(d),
    formatLongDay: (d) => fmtLongDay.format(d),
    formatTime: (d) => fmtTime.format(d)
  });
})();
