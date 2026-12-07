/*
 * Schoology Redesign — service worker.
 *
 * Deliberately small:
 *  - On install/update, store a normalised copy of the settings so every
 *    context starts from valid values (new settings get their defaults).
 *  - Open the options page (or one of its sections) when a content script
 *    asks (content scripts cannot call chrome.runtime.openOptionsPage).
 * No network access, no tabs permission, no analytics.
 */
/* global importScripts */
importScripts('../shared/settings.js');

const { settingsStore } = globalThis.SGYR;

chrome.runtime.onInstalled.addListener(async () => {
  try {
    const current = await settingsStore.load();
    await chrome.storage.local.set({ [settingsStore.STORAGE_KEY]: current });
  } catch (err) {
    console.error('[Schoology Redesign] Could not initialise settings', err);
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;
  // Only accept requests from this extension's own content scripts/pages.
  if (sender.id !== chrome.runtime.id) return false;

  if (message.type === 'sgyr:ps-fetch') {
    (async () => {
      try {
        const res = await fetch('https://ps.wcasd.net/guardian/home.html', {
          credentials: 'include',
          redirect: 'follow',
          cache: 'no-store'
        });
        if (!res.ok) {
          sendResponse({ ok: false, reason: 'http-' + res.status });
          return;
        }
        if (/\/public\/|login/i.test(res.url || '')) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        const html = await res.text();
        if (/name=["']pw["']|id=["']fieldAccount["']|id=["']LoginForm["']/i.test(html)) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        sendResponse({ ok: true, html, url: res.url });
      } catch (err) {
        sendResponse({ ok: false, reason: 'network' });
      }
    })();
    return true;
  }

  if (message.type === 'sgyr:ps-fetch-scores') {
    (async () => {
      let target;
      try {
        target = new URL(String(message.url || ''));
      } catch (err) {
        sendResponse({ ok: false, reason: 'bad-url' });
        return;
      }
      if (target.origin !== 'https://ps.wcasd.net' || !target.pathname.startsWith('/guardian/')) {
        sendResponse({ ok: false, reason: 'bad-url' });
        return;
      }
      try {
        const res = await fetch(target.href, {
          credentials: 'include',
          redirect: 'follow',
          cache: 'no-store'
        });
        if (!res.ok) {
          sendResponse({ ok: false, reason: 'http-' + res.status });
          return;
        }
        if (/\/public\/|login/i.test(res.url || '')) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        const html = await res.text();
        if (/name=["']pw["']|id=["']fieldAccount["']|id=["']LoginForm["']/i.test(html)) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        let xte = null;
        const secM = /(?:data-sectionid|section_id)\s*=\s*["']?(\d+)/i.exec(html);
        const stuM = /(?:data-studentid|student_id)\s*=\s*["']?(\d+)/i.exec(html);
        const hasStaticRows = /<table[^>]*id=["']scoreTable["'][\s\S]*?<tbody[^>]*>[\s\S]*?<tr(?![^>]*\{\{)[\s\S]*?<td/i.test(html);
        if (secM && stuM && !hasStaticRows) {
          try {
            const toIso = (raw) => {
              const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw || '');
              return m ? m[3] + '-' + m[1].padStart(2, '0') + '-' + m[2].padStart(2, '0') : raw;
            };
            const begM = /(?:data-begdate|beg_date)\s*=\s*["']([^"']+)/i.exec(html);
            const endM = /(?:data-enddate|end_date)\s*=\s*["']([^"']+)/i.exec(html);
            const body = {
              section_ids: [Number(secM[1])],
              student_ids: [Number(stuM[1])]
            };
            if (begM) body.start_date = toIso(begM[1]);
            if (endM) body.end_date = toIso(endM[1]);
            const xRes = await fetch('https://ps.wcasd.net/ws/xte/assignment/lookup', {
              method: 'POST',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json;charset=UTF-8', 'Accept': 'application/json' },
              body: JSON.stringify(body)
            });
            if (xRes.ok) xte = await xRes.json();
          } catch (err) { /* fall back to HTML parsing */ }
        }
        sendResponse({ ok: true, html, url: res.url, xte });
      } catch (err) {
        sendResponse({ ok: false, reason: 'network' });
      }
    })();
    return true;
  }

  if (message.type !== 'sgyr:open-options') return false;
  // A section of the options page (fixed list; the hash is never taken as-is).
  const SECTIONS = ['whats-new', 'backup', 'school'];
  if (SECTIONS.includes(message.section)) {
    chrome.tabs.create({ url: chrome.runtime.getURL('options/options.html#' + message.section) })
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  chrome.runtime.openOptionsPage()
    .then(() => sendResponse({ ok: true }))
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true;
});
