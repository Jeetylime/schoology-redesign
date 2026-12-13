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

  if (message.type === 'sgyr:ics-fetch') {
    // Google Calendar's secret iCal address (read-only). Only that exact
    // shape of URL is fetched; no cookies are sent.
    // Google's secret iCal address, or an iCloud public calendar link.
    const ok = typeof message.url === 'string' && (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#\s]{3,200}\/(?:private-[a-z0-9]{8,64}|public)\/basic\.ics$/i.test(message.url)
      || /^https:\/\/p\d{1,3}-caldav\.icloud\.com\/published\/2\/[A-Za-z0-9_-]{20,400}$/.test(message.url));
    if (!ok) { sendResponse({ ok: false, reason: 'bad-url' }); return false; }
    fetch(message.url, { credentials: 'omit', cache: 'no-store', redirect: 'follow' })
      .then(async (r) => {
        if (!r.ok) return { ok: false, reason: r.status === 404 ? 'not-found' : 'http-' + r.status };
        const host = new URL(r.url).hostname;
        if (host !== 'calendar.google.com' && !/^p\d{1,3}-caldav\.icloud\.com$/.test(host)) return { ok: false, reason: 'redirect' };
        const text = await r.text();
        if (!/^BEGIN:VCALENDAR/m.test(text)) return { ok: false, reason: 'not-ics' };
        return { ok: true, text: text.slice(0, 5 * 1024 * 1024) };
      })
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

/** Open the Schoology site you last used with All settings showing. */
async function openSettingsTab(section) {
  const origin = await settingsStore.kv.get('sgyrOrigin', '').catch(() => '');
  const base = /^https:\/\/([a-z0-9-]+\.)*(schoology\.com|schoology\.wcasd\.net)$/.test(origin) ? origin : 'https://schoology.wcasd.net';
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

// The optional APIs appear only once granted: attach their listeners then.
let reminderListeners = false;
function attachReminderListeners() {
  if (reminderListeners || !chrome.alarms || !chrome.notifications) return;
  reminderListeners = true;
  chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === REMINDER_ALARM) remind(); });
  chrome.notifications.onClicked.addListener(async (id) => {
    if (id !== 'sgyr-due') return;
    const summary = await readSummary();
    const origin = summary && SCHOOLOGY_ORIGIN_RE.test(summary.origin || '') ? summary.origin : 'https://schoology.wcasd.net';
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
  }
});

chrome.runtime.onInstalled.addListener(() => { updateBadge(); scheduleReminder(); });
if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(() => { updateBadge(); scheduleReminder(); });
