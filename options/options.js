/*
 * Schoology Redesign — options page.
 *
 *  - All settings controls are bound by shared/settings-ui.js (instant save).
 *  - The page itself follows the user's settings, so it doubles as a preview.
 *  - Keyboard shortcut recorder: "Change" listens for the next key
 *    combination; Escape cancels; invalid or conflicting combinations are
 *    rejected with an announced explanation.
 */
(() => {
  'use strict';

  const SGYR = globalThis.SGYR;
  const store = SGYR.settingsStore;
  const sc = store.shortcuts;

  const rowsEl = document.getElementById('shortcut-rows');
  const messageEl = document.getElementById('shortcut-message');
  const statusLine = document.getElementById('status-line');
  const fontStatus = document.getElementById('font-status');

  let recording = null; // { id, button, row }

  const ui = SGYR.settingsUI.bind(document.body, {
    onRender(settings) {
      SGYR.appearance.apply(settings);
      statusLine.textContent = settings.enabled
        ? 'The redesign is on. Changes are saved automatically and apply instantly to open Schoology tabs.'
        : 'The redesign is off — Schoology currently looks original. Changes here are kept for when you turn it back on.';
      if (!recording) renderShortcuts(settings);
      updateFontStatus(settings);
    }
  });

  /* ------------------------------------------------------------------ */
  /* Shortcuts                                                           */
  /* ------------------------------------------------------------------ */

  function keysFor(combo) {
    const wrap = document.createElement('span');
    wrap.className = 'shortcut-keys';
    if (!combo) {
      const none = document.createElement('span');
      none.className = 'muted';
      none.textContent = 'Not set';
      wrap.append(none);
      return wrap;
    }
    for (const key of sc.comboKeys(combo)) {
      const kbd = document.createElement('kbd');
      kbd.className = 'key';
      kbd.textContent = key;
      wrap.append(kbd);
    }
    const spoken = document.createElement('span');
    spoken.className = 'visually-hidden';
    spoken.textContent = ' (' + sc.comboSpoken(combo) + ')';
    wrap.append(spoken);
    return wrap;
  }

  function button(label, className, onClick, ariaLabel) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'button ' + (className || '');
    el.textContent = label;
    if (ariaLabel) el.setAttribute('aria-label', ariaLabel);
    el.addEventListener('click', onClick);
    return el;
  }

  function renderShortcuts(settings) {
    // Keep keyboard focus on the same control across re-renders.
    const active = document.activeElement;
    const focusAction = active && rowsEl.contains(active) ? active.closest('tr').dataset.action : null;
    const focusRole = focusAction ? active.dataset.role : null;
    const rows = store.SHORTCUT_ACTIONS.map((action) => {
      const tr = document.createElement('tr');
      tr.dataset.action = action.id;
      const name = document.createElement('td');
      name.textContent = action.label;
      const keys = document.createElement('td');
      keys.append(keysFor(settings.shortcuts[action.id]));
      const controls = document.createElement('td');
      const change = button('Change', 'button--ghost', () => startRecording(action, change, tr), 'Change shortcut for ' + action.label);
      change.dataset.role = 'change';
      controls.append(change);
      if (settings.shortcuts[action.id]) {
        const clear = button('Clear', 'button--ghost', () => saveShortcut(action, ''), 'Remove shortcut for ' + action.label);
        clear.dataset.role = 'clear';
        controls.append(clear);
      }
      tr.append(name, keys, controls);
      return tr;
    });
    rowsEl.replaceChildren(...rows);
    if (focusAction) {
      const row = rowsEl.querySelector('tr[data-action="' + focusAction + '"]');
      const target = row && (row.querySelector('button[data-role="' + focusRole + '"]') || row.querySelector('button[data-role="change"]'));
      if (target) target.focus();
    }
  }

  function setMessage(text, level) {
    messageEl.textContent = text;
    if (level) messageEl.dataset.level = level;
    else delete messageEl.dataset.level;
  }

  async function saveShortcut(action, combo) {
    const next = await store.save({ shortcuts: { [action.id]: combo } });
    renderShortcuts(next);
    setMessage(combo ? action.label + ': ' + sc.comboSpoken(combo) + '.' : 'Shortcut removed for ' + action.label + '.', '');
  }

  function stopRecording(restoreFocusTo) {
    if (!recording) return;
    const { button: btn, row, handler, blurHandler } = recording;
    btn.removeEventListener('keydown', handler, true);
    btn.removeEventListener('blur', blurHandler);
    delete row.dataset.recording;
    btn.textContent = 'Change';
    btn.removeAttribute('aria-pressed');
    recording = null;
    renderShortcuts(ui.settings);
    if (restoreFocusTo) {
      const again = rowsEl.querySelector('tr[data-action="' + restoreFocusTo + '"] button');
      if (again) again.focus();
    }
  }

  function startRecording(action, btn, row) {
    if (recording) stopRecording();
    row.dataset.recording = '';
    btn.textContent = 'Press keys…';
    btn.setAttribute('aria-pressed', 'true');
    setMessage('Recording a shortcut for “' + action.label + '”. Press the new combination, or Escape to cancel.', '');

    const handler = async (event) => {
      if (event.key === 'Tab') return; // let keyboard users leave
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        stopRecording(action.id);
        setMessage('Cancelled. The shortcut was not changed.', '');
        return;
      }
      const combo = sc.eventToCombo(event);
      if (!combo) return; // only modifiers so far
      const problem = sc.comboProblem(combo);
      if (problem.level === 'error') {
        setMessage(problem.message, 'error');
        return;
      }
      const owner = store.SHORTCUT_ACTIONS.find((a) => a.id !== action.id && ui.settings.shortcuts[a.id] === combo);
      if (owner) {
        setMessage(sc.comboText(combo) + ' is already used for “' + owner.label + '”. Choose a different combination.', 'error');
        return;
      }
      stopRecording();
      await saveShortcut(action, combo);
      if (problem.level === 'warning') setMessage(action.label + ': ' + sc.comboSpoken(combo) + '. Note: ' + problem.message, 'warning');
      const again = rowsEl.querySelector('tr[data-action="' + action.id + '"] button');
      if (again) again.focus();
    };
    const blurHandler = () => {
      if (recording && recording.button === btn) {
        stopRecording();
        setMessage('Recording stopped. The shortcut was not changed.', '');
      }
    };
    recording = { id: action.id, button: btn, row, handler, blurHandler };
    btn.addEventListener('keydown', handler, true);
    btn.addEventListener('blur', blurHandler);
  }

  document.getElementById('shortcuts-defaults').addEventListener('click', async () => {
    const defaults = {};
    for (const action of store.SHORTCUT_ACTIONS) defaults[action.id] = action.defaultCombo;
    const next = await store.save({ shortcuts: defaults });
    renderShortcuts(next);
    setMessage('Default shortcuts restored.', '');
  });

  /* ------------------------------------------------------------------ */
  /* Restore / reset                                                     */
  /* ------------------------------------------------------------------ */

  document.getElementById('restore-original').addEventListener('click', async () => {
    await ui.save({ enabled: false }, 'Redesign turned off. Schoology now looks original.');
  });

  document.getElementById('reset-defaults').addEventListener('click', async () => {
    // A native confirmation dialog is accessible and only appears on this
    // extension page, never on Schoology.
    // eslint-disable-next-line no-alert
    if (!window.confirm('Reset all Schoology Redesign settings to their defaults?')) return;
    const next = await store.reset();
    ui.render(next);
    ui.announce('Settings reset to defaults.');
    setMessage('', '');
  });

  /* ------------------------------------------------------------------ */
  /* Font availability                                                   */
  /* ------------------------------------------------------------------ */

  async function updateFontStatus(settings) {
    if (!fontStatus || !document.fonts) return;
    if (settings.font === 'standard') {
      fontStatus.textContent = '';
      return;
    }
    const family = settings.font === 'readable' ? 'SGYR Readable' : 'SGYR Dyslexic';
    const name = settings.font === 'readable' ? 'Atkinson Hyperlegible' : 'OpenDyslexic';
    try {
      const faces = await document.fonts.load('16px "' + family + '"');
      fontStatus.textContent = faces.length
        ? name + ' is available and in use.'
        : name + ' is not installed or bundled, so a similar font on your device is used. See “Privacy and fonts” below to add it.';
    } catch (err) {
      fontStatus.textContent = '';
    }
  }
})();
