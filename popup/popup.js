/*
 * Schoology Redesign — toolbar popup.
 * Quick settings; everything is saved instantly and applied live to open
 * Schoology tabs. The popup itself follows the chosen theme.
 */
(() => {
  'use strict';

  const SGYR = globalThis.SGYR;
  const root = document.querySelector('.popup');
  const statusLine = document.getElementById('popup-status');
  const paletteHint = document.getElementById('popup-palette-hint');
  const sc = SGYR.settingsStore.shortcuts;

  SGYR.settingsUI.bind(root, {
    onRender(settings) {
      // Theme the popup with the user's own settings (text scale excluded so
      // the popup keeps a predictable size).
      SGYR.appearance.apply(Object.assign({}, settings, { textScale: 1 }));
      statusLine.textContent = settings.enabled
        ? 'On for Schoology. Changes apply instantly.'
        : 'Off — Schoology looks original.';
      const combo = settings.shortcuts.palette;
      paletteHint.textContent = settings.shortcutsEnabled && combo
        ? 'Press ' + sc.comboText(combo) + ' on Schoology to search and jump'
        : 'Turned off';
    }
  });

  // All settings is a pop-up on Schoology: open it in this tab when it's
  // Schoology, otherwise open Schoology with it showing.
  document.getElementById('open-options').addEventListener('click', async () => {
    let shown = false;
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab && tab.id !== undefined) {
        const res = await chrome.tabs.sendMessage(tab.id, { type: 'sgyr:open-settings' });
        shown = !!(res && res.ok);
      }
    } catch (err) { shown = false; }
    if (!shown) {
      try { await chrome.runtime.sendMessage({ type: 'sgyr:open-options' }); } catch (err) { /* worker asleep */ }
    }
    window.close();
  });
})();
