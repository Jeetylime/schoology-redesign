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
  const todayOptions = document.getElementById('today-options');

  let recording = null; // { id, button, row }

  const ui = SGYR.settingsUI.bind(document.body, {
    onRender(settings) {
      SGYR.appearance.apply(settings);
      if (todayOptions) todayOptions.hidden = settings.todayMode === 'off';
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
  /* School, courses and menu                                            */
  /* ------------------------------------------------------------------ */

  const schoolSelect = document.getElementById('school-select');
  const schoolHint = document.getElementById('school-hint');
  const SCHOOL_TEXT = 'Sets the bell times and the Day rotation used for Now / Next, the Day badge and pop-outs.';
  const OTHER_TEXT = 'Enter your bell times and rotation under School schedule (opens on Schoology).';
  for (const school of Object.values(store.SCHOOLS)) {
    const option = document.createElement('option');
    option.value = school.id;
    option.textContent = school.name + ' (' + school.district + ')';
    schoolSelect.append(option);
  }
  const other = document.createElement('option');
  other.value = 'other';
  other.textContent = 'My school isn’t listed';
  schoolSelect.append(other);

  function renderSchool(settings) {
    const id = settings.schoolSchedule.school || 'rustin';
    schoolSelect.value = id;
    schoolHint.textContent = id === 'other' ? OTHER_TEXT : SCHOOL_TEXT;
  }

  schoolSelect.addEventListener('change', async () => {
    const known = store.SCHOOLS[schoolSelect.value];
    // A built-in school brings its own times; "not listed" keeps yours.
    const next = await store.save({ schoolSchedule: known ? { school: known.id, cycle: known.cycle, bells: [] } : { school: 'other' } });
    renderSchool(next);
    ui.announce(known ? 'School set to ' + known.name + '.' : 'School set to not listed.');
  });

  for (const button of document.querySelectorAll('[data-open-on-schoology]')) {
    button.addEventListener('click', async () => {
      // The Schoology site you last used (saved by the content script).
      const origin = await store.kv.get('sgyrOrigin', '');
      const base = /^https:\/\/([a-z0-9-]+\.)*(schoology\.com|schoology\.wcasd\.net)$/.test(origin) ? origin : 'https://schoology.wcasd.net';
      window.open(base + '/home#sgyr-open=' + button.dataset.openOnSchoology, '_blank', 'noopener');
    });
  }

  /* ------------------------------------------------------------------ */
  /* Backup                                                              */
  /* ------------------------------------------------------------------ */

  const backupMessage = document.getElementById('backup-message');
  const backupFile = document.getElementById('backup-file');

  function backupNote(text, level) {
    backupMessage.textContent = text;
    backupMessage.dataset.level = level || '';
  }

  document.getElementById('backup-export').addEventListener('click', async () => {
    const data = await store.exportBackup();
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = store.backupFileName();
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    backupNote('Backup saved to your downloads.', '');
  });

  document.getElementById('backup-import').addEventListener('click', () => backupFile.click());

  backupFile.addEventListener('change', async () => {
    const file = backupFile.files && backupFile.files[0];
    backupFile.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) { backupNote('That file is too large to be a backup.', 'warning'); return; }
    // eslint-disable-next-line no-alert
    if (!window.confirm('Replace your current settings, school schedule, courses and profile menu with the ones in “' + file.name + '”?')) return;
    try {
      const result = await store.importBackup(await file.text());
      ui.render(result.settings);
      renderSchool(result.settings);
      backupNote('Backup restored. Open Schoology tabs update right away.', '');
      ui.announce('Backup restored.');
    } catch (err) {
      backupNote(err.message || 'Couldn’t restore that file.', 'warning');
    }
  });

  /* ------------------------------------------------------------------ */
  /* What's new (the latest entries of CHANGELOG.md)                     */
  /* ------------------------------------------------------------------ */

  async function renderWhatsNew() {
    const versionEl = document.getElementById('whats-new-version');
    const body = document.getElementById('whats-new-body');
    try {
      const m = chrome.runtime.getManifest();
      versionEl.textContent = 'You have version ' + (m.version_name || m.version) + '.';
    } catch (err) { /* preview page */ }
    let text = '';
    try { text = await (await fetch('../CHANGELOG.md', { cache: 'no-store' })).text(); } catch (err) { return; }
    // Sections start at "## ": the newest open, every older release in a
    // collapsed <details>. Built with text nodes only.
    const sections = text.split(/^## /m).slice(1);
    sections.forEach((section, index) => {
      const lines = section.split('\n');
      const title = lines.shift().trim();
      let target = body;
      if (index === 0) {
        const h3 = document.createElement('h3');
        h3.textContent = title;
        body.append(h3);
      } else {
        if (index === 1) {
          const older = document.createElement('h4');
          older.textContent = 'Earlier releases';
          body.append(older);
        }
        target = document.createElement('details');
        target.className = 'whats-new__older';
        const summary = document.createElement('summary');
        summary.textContent = title;
        target.append(summary);
        body.append(target);
      }
      let list = null;
      let item = null;
      let sub = null;
      let subItem = null;
      for (const raw of lines) {
        const line = raw.trimEnd();
        if (/^### /.test(line)) {
          const h4 = document.createElement('h4');
          h4.textContent = line.slice(4);
          target.append(h4);
          list = null;
          item = null;
          sub = null;
          subItem = null;
        } else if (/^- /.test(line)) {
          if (!list) { list = document.createElement('ul'); list.className = 'facts'; target.append(list); }
          item = document.createElement('li');
          appendInline(item, line.slice(2));
          list.append(item);
          sub = null;
          subItem = null;
        } else if (/^\s+- /.test(raw) && item) {
          // One level of nested bullets.
          if (!sub) { sub = document.createElement('ul'); item.append(sub); }
          subItem = document.createElement('li');
          appendInline(subItem, line.trim().slice(2));
          sub.append(subItem);
        } else if (/^\s+\S/.test(raw) && item) {
          appendInline(subItem || item, ' ' + line.trim());
        }
      }
    });
  }

  /** "**bold** and `code`" as text nodes, <strong> and <code>. */
  function appendInline(el, text) {
    for (const part of text.split(/(\*\*[^*]+\*\*|`[^`]+`)/)) {
      if (!part) continue;
      if (/^\*\*/.test(part)) { const b = document.createElement('strong'); b.textContent = part.slice(2, -2); el.append(b); }
      else if (/^`/.test(part)) { const c = document.createElement('code'); c.textContent = part.slice(1, -1); el.append(c); }
      else el.append(document.createTextNode(part.replace(/\*([^*]+)\*/g, '$1')));
    }
  }

  // What Auto picks on this device.
  const perfAuto = document.getElementById('perf-auto');
  if (perfAuto) {
    const nav = navigator;
    const brave = !!(nav.brave && typeof nav.brave.isBrave === 'function');
    const why = brave
      // Brave reports made-up core / memory counts, so they aren't shown or used.
      ? [/\bCrOS\b/.test(nav.userAgent) ? 'ChromeOS' : '', 'Brave hides its hardware details'].filter(Boolean).join(', ')
      : [/\bCrOS\b/.test(nav.userAgent) ? 'ChromeOS' : '', nav.hardwareConcurrency ? nav.hardwareConcurrency + ' CPU cores' : '', nav.deviceMemory ? nav.deviceMemory + ' GB memory' : ''].filter(Boolean).join(', ');
    perfAuto.textContent = 'This device (' + why + '): Auto uses ' + (store.deviceIsLowEnd() ? 'Balanced' : 'Full') + '.';
  }

  renderWhatsNew();
  store.load().then(renderSchool);
  store.onChange((next) => renderSchool(next));

  /* ------------------------------------------------------------------ */
  /* PowerSchool status                                                  */
  /* ------------------------------------------------------------------ */

  const psStatus = document.getElementById('ps-status');
  const psSyncBtn = document.getElementById('ps-sync-now');
  const psClearBtn = document.getElementById('ps-clear');
  const psPreview = document.getElementById('ps-preview');
  const psCourseList = document.getElementById('ps-course-list');
  const PS = SGYR.powerschool;

  async function renderPowerSchoolStatus() {
    if (!psStatus || !PS) return;
    const data = await PS.load();
    if (data && data.courses && data.courses.length) {
      const term = data.activeTerm ? data.activeTerm + ' · ' : '';
      psStatus.textContent = 'Synced ' + term + data.courses.length + ' courses (' + PS.ageText(data.syncedAt) + ').';
      if (psPreview && psCourseList) {
        psCourseList.replaceChildren(...data.courses.map((c) => {
          const li = document.createElement('li');
          const prefix = c.exp ? c.exp + ' · ' : '';
          const score = c.current ? ' — ' + c.current.display + ' (' + c.current.term + ')' : ' — ungraded';
          li.textContent = prefix + c.name + score;
          return li;
        }));
        psPreview.hidden = false;
      }
    } else {
      psStatus.textContent = 'Not synced yet. Sign in to ps.wcasd.net or press Sync now.';
      if (psPreview) psPreview.hidden = true;
    }
  }

  if (PS) {
    renderPowerSchoolStatus();
    PS.onChange(renderPowerSchoolStatus);
    if (psSyncBtn) {
      psSyncBtn.addEventListener('click', async () => {
        psSyncBtn.disabled = true;
        psSyncBtn.textContent = 'Syncing…';
        const res = await PS.requestSync();
        psSyncBtn.disabled = false;
        psSyncBtn.textContent = 'Sync now';
        if (res.ok) {
          await renderPowerSchoolStatus();
          ui.announce('PowerSchool grades synced.');
        } else if (psStatus) {
          psStatus.textContent = res.reason === 'signed-out'
            ? 'Not signed in on ps.wcasd.net. Open PowerSchool to sign in, then try again.'
            : 'Could not reach ps.wcasd.net right now.';
        }
      });
    }
    if (psClearBtn) {
      psClearBtn.addEventListener('click', async () => {
        await PS.clear();
        await renderPowerSchoolStatus();
        ui.announce('Saved PowerSchool grades cleared.');
      });
    }
  }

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
