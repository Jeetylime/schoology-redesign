/*
 * Redesign for Schoology — asks Chrome for an optional site (opened by the
 * service worker when you turn on PowerSchool sync or add a calendar).
 * Content scripts can't show Chrome's permission prompt themselves.
 */
(() => {
  'use strict';

  const KINDS = {
    powerschool: {
      title: 'Allow PowerSchool sync',
      text: 'To show your official grades next to Schoology, the extension needs to read your PowerSchool pages while you’re signed in.',
      sites: ['ps.wcasd.net']
    },
    calendar: {
      title: 'Allow calendar access',
      text: 'To show your own Google or iCloud calendar, the extension needs to read the calendar link you added.',
      sites: ['calendar.google.com', 'iCloud published calendars (*.icloud.com)']
    }
  };
  const ORIGINS = globalThis.SGYR.settingsStore.SITE_ACCESS;

  const what = location.hash.slice(1);
  const kind = KINDS[what];
  const $ = (id) => document.getElementById(id);
  if (!kind) { window.close(); return; }

  chrome.storage.local.get('sgyrSettings').then((got) => {
    if (globalThis.SGYR && SGYR.appearance) SGYR.appearance.apply(Object.assign(SGYR.settingsStore.normalize(got && got.sgyrSettings), { textScale: 1 }));
  }).catch(() => {});

  document.title = kind.title + ' · Redesign for Schoology';
  $('grant-title').textContent = kind.title;
  $('grant-text').textContent = kind.text;
  $('grant-sites').replaceChildren(...kind.sites.map((s) => Object.assign(document.createElement('li'), { textContent: s })));

  $('grant-no').addEventListener('click', () => window.close());
  $('grant-yes').addEventListener('click', async () => {
    let ok = false;
    try { ok = await chrome.permissions.request({ origins: [...ORIGINS[what]] }); } catch (err) { ok = false; }
    if (ok) { window.close(); return; }
    $('grant-status').textContent = 'Access wasn’t allowed. You can close this window.';
  });
  $('grant-yes').focus();
})();
