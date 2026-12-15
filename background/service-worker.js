/*
 * Redesign for Schoology — service worker.
 *
 * Deliberately small:
 *  - On install/update, store a normalised copy of the settings so every
 *    context starts from valid values (new settings get their defaults).
 *  - Open Schoology with the All settings pop-up (the toolbar button's
 *    "All settings" when no Schoology tab is open), and serve CHANGELOG.md
 *    to Settings → What's new.
 *  - Relay PowerSchool and calendar fetches (background/powerschool-fetch.js)
 *    for the content scripts, which cannot send cross-origin requests. Those
 *    sites are optional permissions, asked for when you turn the feature on.
 *  - The toolbar badge, reminders and desktop notifications.
 * No tabs permission, no analytics, no remote code.
 */
/* global importScripts */
importScripts('../shared/community-schools.js', '../shared/settings.js', 'powerschool-fetch.js');

const { settingsStore } = globalThis.SGYR;
const { ensurePsHeaderRule, psFetchHome, psFetchScores } = globalThis.SGYR_PS_FETCH;

chrome.runtime.onInstalled.addListener(async () => {
  ensurePsHeaderRule();
  syncPsScript();
  try {
    const current = await settingsStore.load();
    await chrome.storage.local.set({ [settingsStore.STORAGE_KEY]: current });
  } catch (err) {
    console.error('[Redesign for Schoology] Could not initialise settings', err);
  }
});

if (chrome.runtime.onStartup) {
  chrome.runtime.onStartup.addListener(() => {
    ensurePsHeaderRule();
    syncPsScript();
  });
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message) return false;
  // Only accept requests from this extension's own content scripts/pages.
  if (sender.id !== chrome.runtime.id) return false;

  if (message.type === 'sgyr:notify') {
    notify(message.items, sender, message.test === true).then(sendResponse, () => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === 'sgyr:notify-status') {
    sendResponse({ permission: !!chrome.notifications });
    return false;
  }

  if (message.type === 'sgyr:access') {
    // { what: 'powerschool' | 'calendar', ask } → { granted }
    if (!SITE_ACCESS[message.what]) { sendResponse({ granted: false }); return false; }
    (message.ask ? requestAccess(message.what) : hasAccess(message.what).then((granted) => ({ granted })))
      .then(sendResponse, () => sendResponse({ granted: false }));
    return true;
  }

  if (message.type === 'sgyr:ps-fetch') {
    withAccess('powerschool', psFetchHome).then(sendResponse, () => sendResponse({ ok: false, reason: 'network' }));
    return true;
  }

  if (message.type === 'sgyr:ps-fetch-scores') {
    withAccess('powerschool', () => psFetchScores(message.url)).then(sendResponse, () => sendResponse({ ok: false, reason: 'network' }));
    return true;
  }

  if (message.type === 'sgyr:ics-fetch') {
    // Google Calendar's secret iCal address or an iCloud public calendar
    // link (read-only). Only those exact URL shapes are fetched; no cookies.
    const ok = typeof message.url === 'string' && (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#\s]{3,200}\/(?:private-[a-z0-9]{8,64}|public)\/basic\.ics$/i.test(message.url)
      || /^https:\/\/p\d{1,3}-caldav\.icloud\.com\/published\/2\/[A-Za-z0-9_-]{20,400}$/.test(message.url));
    if (!ok) { sendResponse({ ok: false, reason: 'bad-url' }); return false; }
    withAccess('calendar', () => fetch(message.url, { credentials: 'omit', cache: 'no-store', redirect: 'follow' })
      .then(async (r) => {
        if (!r.ok) return { ok: false, reason: r.status === 404 ? 'not-found' : 'http-' + r.status };
        const host = new URL(r.url).hostname;
        if (host !== 'calendar.google.com' && !/^p\d{1,3}-caldav\.icloud\.com$/.test(host)) return { ok: false, reason: 'redirect' };
        const text = await r.text();
        if (!/^BEGIN:VCALENDAR/m.test(text)) return { ok: false, reason: 'not-ics' };
        return { ok: true, text: text.slice(0, 5 * 1024 * 1024) };
      }))
      .then(sendResponse, () => sendResponse({ ok: false, reason: 'network' }));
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

/* Optional site access -------------------------------------------------------
 * PowerSchool and the calendar sites are optional host permissions, asked
 * for only when you turn those features on (nothing to approve at install for
 * schools that don't use them). Content scripts can't show Chrome's prompt,
 * so a small extension window (popup/grant.html) asks; requestAccess resolves
 * once you answer or close it. */
const { SITE_ACCESS } = settingsStore;
const accessPending = new Map();

function hasAccess(what) {
  return chrome.permissions.contains({ origins: [...SITE_ACCESS[what]] }).catch(() => false);
}

async function withAccess(what, fn) {
  if (!(await hasAccess(what))) return { ok: false, reason: 'no-access' };
  return fn();
}

function requestAccess(what) {
  if (accessPending.has(what)) return accessPending.get(what);
  const pending = (async () => {
    if (await hasAccess(what)) return { granted: true };
    const win = await chrome.windows.create({ url: chrome.runtime.getURL('popup/grant.html#' + what), type: 'popup', width: 440, height: 400, focused: true });
    return new Promise((resolve) => {
      const done = (granted) => {
        chrome.permissions.onAdded.removeListener(added);
        chrome.windows.onRemoved.removeListener(closed);
        resolve({ granted });
      };
      const added = () => { hasAccess(what).then((ok) => { if (ok) done(true); }); };
      const closed = (id) => { if (id === win.id) hasAccess(what).then(done); };
      chrome.permissions.onAdded.addListener(added);
      chrome.windows.onRemoved.addListener(closed);
    });
  })().finally(() => accessPending.delete(what));
  accessPending.set(what, pending);
  return pending;
}

// Syncing when you open PowerSchool yourself: registered only while the
// extension has PowerSchool access.
const PS_SCRIPT = Object.freeze({
  id: 'sgyr-powerschool',
  matches: [...SITE_ACCESS.powerschool],
  js: ['shared/powerschool-parse.js', 'shared/powerschool.js', 'content/powerschool-sync.js'],
  runAt: 'document_idle',
  persistAcrossSessions: true
});

async function syncPsScript() {
  if (!chrome.scripting || !chrome.scripting.registerContentScripts) return;
  const on = await hasAccess('powerschool');
  const existing = await chrome.scripting.getRegisteredContentScripts({ ids: [PS_SCRIPT.id] }).catch(() => []);
  if (on && !existing.length) await chrome.scripting.registerContentScripts([Object.assign({}, PS_SCRIPT, { matches: [...PS_SCRIPT.matches], js: [...PS_SCRIPT.js] })]).catch(() => {});
  if (!on && existing.length) await chrome.scripting.unregisterContentScripts({ ids: [PS_SCRIPT.id] }).catch(() => {});
}
chrome.permissions.onAdded.addListener(syncPsScript);
chrome.permissions.onRemoved.addListener(syncPsScript);

/** Turning PowerSchool sync on asks for access (off again if you decline); turning it off gives the access back. */
async function powerschoolSwitched(on) {
  if (on) {
    const { granted } = await requestAccess('powerschool');
    if (!granted) await settingsStore.save({ powerschoolSync: false }).catch(() => {});
  } else {
    await chrome.permissions.remove({ origins: [...SITE_ACCESS.powerschool] }).catch(() => {});
  }
}

/** Open the Schoology site you last used with All settings showing. */
async function openSettingsTab(section) {
  const base = await homeOrigin();
  await chrome.tabs.create({ url: base + '/home#sgyr-open=settings' + section });
}

/* Toolbar badge and reminders (feature pack) ------------------------------------
 * Content scripts save a small summary of what's due (sgyrBadgeSummary) each
 * time Schoology is open. The badge shows today's + overdue count. Reminders
 * use the optional alarms / notifications permissions, only once the popup
 * has asked for them; without them this part does nothing. */

const BADGE_KEY = 'sgyrBadgeSummary';
const REMINDER_ALARM = 'sgyr-reminder';
const SCHOOLOGY_ORIGIN_RE = /^https:\/\/([a-z0-9-]+\.)*(schoology\.com|schoology\.wcasd\.net)$/;

/** The Schoology site you last used (app.schoology.com before any visit). */
async function homeOrigin() {
  const origin = await settingsStore.kv.get('sgyrOrigin', '').catch(() => '');
  return SCHOOLOGY_ORIGIN_RE.test(origin) ? origin : 'https://app.schoology.com';
}

async function readSummary() {
  const got = await chrome.storage.local.get(BADGE_KEY).catch(() => ({}));
  const s = got && got[BADGE_KEY];
  return s && typeof s === 'object' ? s : null;
}

async function updateBadge() {
  if (!chrome.action || !chrome.action.setBadgeText) return;
  const [summary, settings] = await Promise.all([readSummary(), settingsStore.load().catch(() => null)]);
  const fresh = summary && Date.now() - (summary.at || 0) < 36 * 3600 * 1000;
  const n = fresh ? (summary.today || 0) + (summary.overdue || 0) : 0;
  const on = settings && settings.enabled && settings.toolbarBadge !== false;
  await chrome.action.setBadgeText({ text: on && n ? String(Math.min(n, 99)) : '' });
  if (on && n) await chrome.action.setBadgeBackgroundColor({ color: summary.overdue ? '#dc2626' : '#d97706' });
}

function nextAt(hhmm) {
  const [h, m] = String(hhmm || '20:00').split(':').map(Number);
  const d = new Date();
  d.setHours(h, m || 0, 0, 0);
  if (d.getTime() <= Date.now() + 60000) d.setDate(d.getDate() + 1);
  return d.getTime();
}

async function scheduleReminder() {
  if (!chrome.alarms) return;
  const settings = await settingsStore.load().catch(() => null);
  await chrome.alarms.clear(REMINDER_ALARM);
  if (!settings || !settings.enabled || !settings.reminders) return;
  chrome.alarms.create(REMINDER_ALARM, { when: nextAt(settings.reminderTime), periodInMinutes: 24 * 60 });
}

async function remind() {
  if (!chrome.notifications) return;
  const summary = await readSummary();
  if (!summary || Date.now() - (summary.at || 0) > 48 * 3600 * 1000) return;
  const now = Date.now();
  const tonight = (summary.items || []).filter((i) => i.bucket === 'today' && i.due > now);
  const tests = (summary.items || []).filter((i) => i.test && i.bucket === 'tomorrow');
  const overdue = summary.overdue || 0;
  if (!tonight.length && !tests.length && !overdue) return;
  const title = tonight.length ? tonight.length + (tonight.length === 1 ? ' thing due tonight' : ' things due tonight')
    : tests.length ? (tests.length === 1 ? 'Test tomorrow' : tests.length + ' tests tomorrow') : overdue + ' overdue';
  const lines = tonight.concat(tests).slice(0, 4).map((i) => (i.test ? 'Test · ' : '') + i.title + (i.course ? ' — ' + i.course : ''));
  chrome.notifications.create('sgyr-due', {
    type: 'basic',
    iconUrl: chrome.runtime.getURL('assets/icons/icon-128.png'),
    title,
    message: lines.join('\n') || 'Open Schoology to see what’s due.',
    priority: 1
  });
}

/* Desktop notifications (content/desktop-notify.js) -------------------------- */

const NOTIFY_KEY = 'sgyrNotified'; // storage.session: { id: { at, url } }
const NOTIFY_KIND = { alerts: 'notifyAlerts', posts: 'notifyPosts', messages: 'notifyMessages', popouts: 'notifyPopouts' };

/** test (Developer view): skips the on/off settings and the once-only filter. */
async function notify(items, sender, test) {
  if (!chrome.notifications || !Array.isArray(items)) return { ok: false, reason: 'no-permission' };
  const settings = await settingsStore.load();
  if (!test && (!settings.enabled || !settings.desktopNotify)) return { ok: false, reason: 'off' };
  const origin = sender && sender.origin && SCHOOLOGY_ORIGIN_RE.test(sender.origin) ? sender.origin : await homeOrigin();
  const store = chrome.storage.session || chrome.storage.local;
  const got = await store.get(NOTIFY_KEY).catch(() => ({}));
  const seen = (got && got[NOTIFY_KEY]) || {};
  const now = Date.now();
  let shown = 0;
  for (const item of items.slice(0, 4)) {
    if (!item || typeof item.title !== 'string' || !item.title) continue;
    const kind = NOTIFY_KIND[item.kind] ? item.kind : 'popouts';
    if (!test && settings[NOTIFY_KIND[kind]] === false) continue;
    const key = String(item.id || item.title).slice(0, 200);
    // Several open tabs can report the same thing: once per 12 hours.
    if (!test && seen[key] && now - seen[key].at < 12 * 3600 * 1000) continue;
    // Only Schoology pages open from a notification.
    let url = origin + '/home';
    try { const u = new URL(item.url, origin); if (u.origin === origin) url = u.href; } catch (err) { /* keep Home */ }
    const id = 'sgyr-n-' + now.toString(36) + '-' + shown;
    seen[key] = { at: now, url, id };
    chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icons/icon-128.png'),
      title: item.title.slice(0, 120),
      message: String(item.message || '').slice(0, 240),
      contextMessage: { alerts: 'Schoology notification', posts: 'Recent Activity', messages: 'Message', popouts: 'Schoology' }[kind],
      priority: kind === 'messages' ? 2 : 1
    });
    shown += 1;
  }
  // Keep the newest 200.
  const keys = Object.keys(seen).sort((a, b) => seen[b].at - seen[a].at).slice(0, 200);
  await store.set({ [NOTIFY_KEY]: Object.fromEntries(keys.map((k) => [k, seen[k]])) }).catch(() => {});
  return { ok: true, shown };
}

async function openNotification(id) {
  const store = chrome.storage.session || chrome.storage.local;
  const got = await store.get(NOTIFY_KEY).catch(() => ({}));
  const seen = (got && got[NOTIFY_KEY]) || {};
  const entry = Object.values(seen).find((e) => e.id === id);
  chrome.tabs.create({ url: entry ? entry.url : (await homeOrigin()) + '/home' });
  chrome.notifications.clear(id);
}

// The optional APIs appear only once granted: attach their listeners then.
let alarmListener = false;
let clickListener = false;
function attachReminderListeners() {
  if (!alarmListener && chrome.alarms) {
    alarmListener = true;
    chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === REMINDER_ALARM) remind(); });
  }
  if (clickListener || !chrome.notifications) return;
  clickListener = true;
  chrome.notifications.onClicked.addListener(async (id) => {
    if (id.startsWith('sgyr-n-')) { openNotification(id); return; }
    if (id !== 'sgyr-due') return;
    const summary = await readSummary();
    const origin = summary && SCHOOLOGY_ORIGIN_RE.test(summary.origin || '') ? summary.origin : await homeOrigin();
    chrome.tabs.create({ url: origin + '/home' });
    chrome.notifications.clear(id);
  });
}
attachReminderListeners();
if (chrome.permissions && chrome.permissions.onAdded) chrome.permissions.onAdded.addListener(() => { attachReminderListeners(); scheduleReminder(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[BADGE_KEY] || changes[settingsStore.STORAGE_KEY]) updateBadge();
  if (changes[settingsStore.STORAGE_KEY]) {
    const prev = changes[settingsStore.STORAGE_KEY].oldValue || {};
    const next = changes[settingsStore.STORAGE_KEY].newValue || {};
    if (prev.reminders !== next.reminders || prev.reminderTime !== next.reminderTime || prev.enabled !== next.enabled) scheduleReminder();
    if (!!prev.powerschoolSync !== !!next.powerschoolSync && changes[settingsStore.STORAGE_KEY].oldValue) powerschoolSwitched(next.powerschoolSync === true);
  }
});

chrome.runtime.onInstalled.addListener(() => { updateBadge(); scheduleReminder(); });
if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => { updateBadge(); scheduleReminder(); });
