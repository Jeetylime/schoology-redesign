/*
 * Redesign for Schoology — toolbar popup.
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

  /* Today card: from the summary Schoology tabs save (no tab needed). */
  const todayCard = document.getElementById('popup-today');
  const pad = (n) => String(n).padStart(2, '0');
  const mins = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };

  async function paintToday() {
    let summary = null;
    try { summary = (await chrome.storage.local.get('sgyrBadgeSummary')).sgyrBadgeSummary; } catch (err) { summary = null; }
    if (!summary || Date.now() - (summary.at || 0) > 7 * 864e5) { todayCard.hidden = true; return; }
    const now = new Date();
    const t = now.getHours() * 60 + now.getMinutes();
    const sameDay = new Date(summary.at).toDateString() === now.toDateString();
    const slots = sameDay ? (summary.slots || []) : [];
    const cur = slots.find((s) => s && mins(s.start) <= t && t < mins(s.end));
    const next = slots.find((s) => s && mins(s.start) > t);
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
    const fmtTime = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
    const label = (hhmm) => fmtTime.format(new Date(2000, 0, 1, Math.floor(mins(hhmm) / 60), mins(hhmm) % 60));
    todayCard.replaceChildren();
    const head = el('div', 'popup__today-head');
    head.append(el('strong', null, sameDay && summary.day ? 'Day ' + summary.day : 'Today'));
    if (cur) head.append(el('span', 'popup__today-now', (cur.course || cur.label) + ' · ' + Math.max(0, mins(cur.end) - t) + ' min left'));
    else if (next) head.append(el('span', 'popup__today-now', 'Next: ' + (next.course || next.label) + ' · ' + label(next.start)));
    else if (summary.nextDay) head.append(el('span', 'popup__today-now', 'Next school day' + (summary.nextDay.day ? ': Day ' + summary.nextDay.day : '')));
    todayCard.append(head);
    const items = (summary.items || []).filter((i) => i.bucket !== 'week').slice(0, 4);
    if (items.length) {
      const ul = el('ul', 'popup__today-list');
      const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
      for (const i of items) {
        const li = el('li', 'is-' + i.bucket);
        const a = el('a', null, (i.test ? 'Test · ' : '') + i.title);
        // Only Schoology pages (the summary is written by the content script).
        if (/^https:\/\/([a-z0-9-]+\.)*(schoology\.com|schoology\.wcasd\.net)\//.test(String(i.url || ''))) a.href = i.url;
        a.target = '_blank';
        a.rel = 'noopener';
        li.append(a, el('span', null, i.bucket === 'overdue' ? 'Overdue' : i.due ? (i.bucket === 'today' ? fmtTime.format(new Date(i.due)) : dayFmt.format(new Date(i.due))) : ''));
        ul.append(li);
      }
      todayCard.append(ul);
    } else {
      todayCard.append(el('p', 'popup__today-empty', 'Nothing due soon.'));
    }
    const age = Math.round((Date.now() - summary.at) / 60000);
    todayCard.append(el('p', 'popup__today-age', 'From Schoology · ' + (age < 60 ? age + ' min ago' : Math.round(age / 60) + ' h ago')));
    todayCard.hidden = false;
  }
  paintToday();

  /* Desktop reminder: asks for the alarms / notifications permissions first. */
  const remToggle = document.getElementById('opt-reminders');
  const remTime = document.getElementById('opt-reminder-time');
  const remHint = document.getElementById('popup-reminder-hint');
  SGYR.settingsStore.load().then((s) => {
    remToggle.checked = !!s.reminders;
    remTime.value = s.reminderTime;
    remTime.disabled = !s.reminders;
  });
  remToggle.addEventListener('change', async () => {
    if (remToggle.checked) {
      let ok = false;
      try { ok = await chrome.permissions.request({ permissions: ['alarms', 'notifications'] }); } catch (err) { ok = false; }
      if (!ok) {
        remToggle.checked = false;
        remHint.textContent = 'Reminders need permission to show notifications.';
        return;
      }
    }
    remTime.disabled = !remToggle.checked;
    await SGYR.settingsStore.save({ reminders: remToggle.checked });
    remHint.textContent = remToggle.checked ? 'Every day at ' + remTime.selectedOptions[0].textContent + ' when something is due' : 'What’s due tonight, even with Schoology closed';
  });
  remTime.addEventListener('change', () => SGYR.settingsStore.save({ reminderTime: remTime.value }));

  /* Desktop notifications: ask for the notifications permission first. */
  const deskToggle = document.getElementById('opt-desktop');
  const deskKinds = document.getElementById('popup-notify-kinds');
  const deskHint = document.getElementById('popup-notify-hint');
  SGYR.settingsStore.load().then((s) => {
    deskToggle.checked = !!s.desktopNotify;
    deskKinds.hidden = !s.desktopNotify;
  });
  deskToggle.addEventListener('change', async () => {
    if (deskToggle.checked) {
      let ok = false;
      try { ok = await chrome.permissions.contains({ permissions: ['notifications'] }) || await chrome.permissions.request({ permissions: ['notifications'] }); } catch (err) { ok = !!chrome.notifications; }
      if (!ok) {
        deskToggle.checked = false;
        deskHint.textContent = 'Brave needs permission to show notifications.';
        return;
      }
    }
    deskKinds.hidden = !deskToggle.checked;
    await SGYR.settingsStore.save({ desktopNotify: deskToggle.checked });
    deskHint.textContent = deskToggle.checked ? 'Choose what to be told about:' : 'New notifications, messages, posts and pop-outs while a Schoology tab is open';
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
