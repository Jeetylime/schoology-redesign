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
  if (!message || message.type !== 'sgyr:open-options') return false;
  // Only accept the request from this extension's own content scripts/pages.
  if (sender.id !== chrome.runtime.id) return false;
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
