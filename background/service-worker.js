/*
 * Schoology Redesign — service worker.
 *
 * Deliberately small:
 *  - On install/update, store a normalised copy of the settings so every
 *    context starts from valid values (new settings get their defaults).
 *  - Open Schoology with the All settings pop-up (the toolbar button's
 *    "All settings" when no Schoology tab is open), and serve CHANGELOG.md
 *    to Settings → What's new.
 *  - Relay PowerSchool fetches (background/powerschool-fetch.js) for the
 *    content scripts, which cannot send credentialed cross-origin requests.
 * No tabs permission, no analytics.
 */
/* global importScripts */
importScripts('../shared/settings.js', 'powerschool-fetch.js');

const { settingsStore } = globalThis.SGYR;
const { ensurePsHeaderRule, psFetchHome, psFetchScores } = globalThis.SGYR_PS_FETCH;

chrome.runtime.onInstalled.addListener(async () => {
  ensurePsHeaderRule();
  try {
    const current = await settingsStore.load();
    await chrome.storage.local.set({ [settingsStore.STORAGE_KEY]: current });
  } catch (err) {
    console.error('[Schoology Redesign] Could not initialise settings', err);
  }
});

if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    ensurePsHeaderRule();
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;
  // Only accept requests from this extension's own content scripts/pages.
  if (sender.id !== chrome.runtime.id) return false;

  if (message.type === 'sgyr:ps-fetch') {
    psFetchHome().then(sendResponse, () => sendResponse({ ok: false, reason: 'network' }));
    return true;
  }

  if (message.type === 'sgyr:ps-fetch-scores') {
    psFetchScores(message.url).then(sendResponse, () => sendResponse({ ok: false, reason: 'network' }));
    return true;
  }

  if (message.type === 'sgyr:changelog') {
    // The release notes for Settings → What's new (content scripts can't
    // read extension files directly).
    fetch(chrome.runtime.getURL('CHANGELOG.md'), { cache: 'no-store' })
      .then((r) => r.text())
      .then(sendResponse, () => sendResponse(''));
    return true;
  }

  if (message.type !== 'sgyr:open-options') return false;
  // Settings live on Schoology now (All settings pop-up): open the Schoology
  // site you last used with the pop-up showing. Sections are a fixed list.
  const SECTIONS = ['whats-new', 'backup', 'school', 'shortcuts', 'appearance'];
  const section = SECTIONS.includes(message.section) ? '-' + message.section : '';
  openSettingsTab(section)
    .then(() => sendResponse({ ok: true }))
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true;
});

/** Open the Schoology site you last used with All settings showing. */
async function openSettingsTab(section) {
  const origin = await settingsStore.kv.get('sgyrOrigin', '').catch(() => '');
  const base = /^https:\/\/([a-z0-9-]+\.)*(schoology\.com|schoology\.wcasd\.net)$/.test(origin) ? origin : 'https://schoology.wcasd.net';
  await chrome.tabs.create({ url: base + '/home#sgyr-open=settings' + section });
}
