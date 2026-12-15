/*
 * Redesign for Schoology — Google Calendar (read-only, via secret iCal links).
 *
 * You paste a calendar's "Secret address in iCal format" (Google Calendar →
 * Settings → your calendar → Integrate calendar). The service worker fetches
 * it (no cookies; only calendar.google.com/calendar/ical/… URLs), and this
 * module reads the events into the next few weeks, repeating events included.
 *
 * Stored on this device only (never in backups):
 *   kv 'sgyrGcalFeeds'  [{ url, name, color }]
 *   kv 'sgyrGcalCache'  { at, from, events: [{ t, s, e, allDay, loc, feed }] }
 * Refreshed when the calendar opens and the copy is over 15 minutes old.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.gcal) return;

  const FEEDS_KEY = 'sgyrGcalFeeds';
  const CACHE_KEY = 'sgyrGcalCache';
  const MAX_AGE = 15 * 60 * 1000;
  const WINDOW_DAYS = 35;
  const COLORS = ['#4285f4', '#0b8043', '#e67c73', '#f6bf26', '#8e24aa', '#f4511e', '#039be5', '#616161'];
  const DAY = 24 * 60 * 60 * 1000;

  const kv = () => SGYR.settingsStore.kv;
  let refreshing = null;

  /* Feeds -------------------------------------------------------------------- */

  async function feeds() {
    const list = await kv().get(FEEDS_KEY, []).catch(() => []);
    return Array.isArray(list) ? list.filter((f) => f && typeof f.url === 'string') : [];
  }

  function cleanUrl(text) {
    let url = String(text || '').trim();
    // Google shows the webcal form in some places.
    url = url.replace(/^webcal:\/\//i, 'https://');
    if (/^https:\/\/calendar\.google\.com\/calendar\/ical\/[^/?#\s]{3,200}\/(?:private-[a-z0-9]{8,64}|public)\/basic\.ics$/i.test(url)) return url;
    // iCloud: Calendar → share a calendar → Public Calendar → copy link.
    if (/^https:\/\/p\d{1,3}-caldav\.icloud\.com\/published\/2\/[A-Za-z0-9_-]{20,400}$/.test(url)) return url;
    return '';
  }

  /** Add a feed; resolves { ok, name } or { ok: false, message }. */
  async function addFeed(text) {
    const url = cleanUrl(text);
    if (!url) return { ok: false, message: 'That isn’t a calendar link. Use Google’s “Secret address in iCal format” or an iCloud public calendar link (webcal://p…-caldav.icloud.com/published/…).' };
    const list = await feeds();
    if (list.some((f) => f.url === url)) return { ok: false, message: 'That calendar is already connected.' };
    // Calendar sites are an optional permission: a small window asks first.
    const access = await chrome.runtime.sendMessage({ type: 'sgyr:access', what: 'calendar', ask: true }).catch(() => null);
    if (!access || !access.granted) return { ok: false, message: 'The calendar can’t be added without access to it. Try again and choose Allow.' };
    const res = await fetchFeed(url);
    if (!res.ok) return { ok: false, message: failText(res.reason) };
    const name = calName(res.text) || (/icloud/.test(url) ? 'iCloud Calendar' : 'Google Calendar');
    list.push({ url, name, color: COLORS[list.length % COLORS.length] });
    await kv().set(FEEDS_KEY, list);
    await refresh(true);
    return { ok: true, name };
  }

  async function removeFeed(url) {
    const list = (await feeds()).filter((f) => f.url !== url);
    await kv().set(FEEDS_KEY, list);
    await refresh(true);
  }

  function failText(reason) {
    switch (reason) {
      case 'not-found': return 'That calendar wasn’t found. Copy the link again (it changes if sharing is reset or turned off).';
      case 'not-ics': return 'That address didn’t return a calendar.';
      case 'bad-url': return 'That isn’t a Google or iCloud calendar link.';
      case 'no-access': return 'Calendar access was turned off. Remove the calendar and add it again to allow it.';
      default: return 'Couldn’t reach the calendar right now.';
    }
  }

  function fetchFeed(url) {
    return chrome.runtime.sendMessage({ type: 'sgyr:ics-fetch', url }).catch(() => ({ ok: false, reason: 'network' }));
  }

  /* iCal --------------------------------------------------------------------- */

  function unfold(text) {
    return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '');
  }

  function unescape(value) {
    return value.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
  }

  function calName(text) {
    const m = /^X-WR-CALNAME:(.*)$/m.exec(unfold(text));
    return m ? unescape(m[1]).slice(0, 60) : '';
  }

  /** "20261209T153000Z" / "20261209T153000" / "20261209" → { ms, allDay }. */
  function parseDate(value, params) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(value.trim());
    if (!m) return null;
    const [, y, mo, d, hh, mi, ss, z] = m;
    if (!hh || /VALUE=DATE(?!-)/i.test(params || '')) return { ms: new Date(+y, +mo - 1, +d).getTime(), allDay: true };
    if (z) return { ms: Date.UTC(+y, +mo - 1, +d, +hh, +mi, +(ss || 0)), allDay: false };
    // A TZID wall time: read as local time (your school's zone).
    return { ms: new Date(+y, +mo - 1, +d, +hh, +mi, +(ss || 0)).getTime(), allDay: false };
  }

  function parseDuration(value) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
    if (!m) return 0;
    const [, sign, w, d, hh, mi, ss] = m;
    const ms = ((+w || 0) * 7 * DAY) + ((+d || 0) * DAY) + ((+hh || 0) * 3600000) + ((+mi || 0) * 60000) + ((+ss || 0) * 1000);
    return sign === '-' ? -ms : ms;
  }

  function parseEvents(text) {
    const out = [];
    let cur = null;
    for (const line of unfold(text).split('\n')) {
      if (line === 'BEGIN:VEVENT') { cur = {}; continue; }
      if (line === 'END:VEVENT') { if (cur) out.push(cur); cur = null; continue; }
      if (!cur) continue;
      const colon = line.indexOf(':');
      if (colon < 0) continue;
      const head = line.slice(0, colon);
      const value = line.slice(colon + 1);
      const semi = head.indexOf(';');
      const name = (semi < 0 ? head : head.slice(0, semi)).toUpperCase();
      const params = semi < 0 ? '' : head.slice(semi + 1);
      if (name === 'EXDATE') (cur.exdate = cur.exdate || []).push(...value.split(',').map((v) => parseDate(v, params)).filter(Boolean).map((d) => d.ms));
      else cur[name] = { value, params };
    }
    return out;
  }

  const BYDAY = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

  /** Start times (ms) of an event inside [from, to), repeating ones expanded. */
  function occurrences(start, rrule, from, to, exdates) {
    if (!rrule) return start.ms >= from - DAY && start.ms < to ? [start.ms] : [];
    const r = {};
    for (const part of rrule.split(';')) { const [k, v] = part.split('='); r[k] = v; }
    const interval = Math.max(1, parseInt(r.INTERVAL, 10) || 1);
    const count = parseInt(r.COUNT, 10) || Infinity;
    const until = r.UNTIL ? (parseDate(r.UNTIL, '') || { ms: Infinity }).ms : Infinity;
    const base = new Date(start.ms);
    const out = [];
    let n = 0;
    const push = (d) => {
      const ms = d.getTime();
      if (ms < start.ms) return true;
      if (ms > until || n >= count) return false;
      n += 1;
      if (ms >= from - DAY && ms < to && !exdates.includes(ms)) out.push(ms);
      return ms < to;
    };
    const at = (y, mo, d) => new Date(y, mo, d, base.getHours(), base.getMinutes(), base.getSeconds());
    for (let i = 0; i < 2000; i += 1) {
      let goOn = true;
      if (r.FREQ === 'DAILY') goOn = push(at(base.getFullYear(), base.getMonth(), base.getDate() + i * interval));
      else if (r.FREQ === 'WEEKLY') {
        const days = r.BYDAY ? r.BYDAY.split(',').map((d) => BYDAY[d.slice(-2)]).filter((d) => d !== undefined) : [base.getDay()];
        const weekStart = at(base.getFullYear(), base.getMonth(), base.getDate() - base.getDay() + i * 7 * interval);
        for (const wd of days.sort()) {
          goOn = push(at(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + wd));
          if (!goOn) break;
        }
      } else if (r.FREQ === 'MONTHLY') goOn = push(at(base.getFullYear(), base.getMonth() + i * interval, base.getDate()));
      else if (r.FREQ === 'YEARLY') goOn = push(at(base.getFullYear() + i * interval, base.getMonth(), base.getDate()));
      else break;
      if (!goOn) break;
    }
    return out;
  }

  /** Events from one feed inside the window. */
  function expand(text, feed, from, to) {
    const raw = parseEvents(text);
    // Moved or edited single instances of a repeating event (RECURRENCE-ID).
    const moved = new Set();
    for (const ev of raw) {
      if (ev['RECURRENCE-ID'] && ev.UID) {
        const d = parseDate(ev['RECURRENCE-ID'].value, ev['RECURRENCE-ID'].params);
        if (d) moved.add(ev.UID.value + '|' + d.ms);
      }
    }
    const out = [];
    for (const ev of raw) {
      if (!ev.DTSTART || (ev.STATUS && /CANCELLED/i.test(ev.STATUS.value))) continue;
      const start = parseDate(ev.DTSTART.value, ev.DTSTART.params);
      if (!start) continue;
      const endD = ev.DTEND ? parseDate(ev.DTEND.value, ev.DTEND.params) : null;
      const length = endD ? endD.ms - start.ms : ev.DURATION ? parseDuration(ev.DURATION.value) : (start.allDay ? DAY : 0);
      const rrule = ev['RECURRENCE-ID'] ? null : ev.RRULE ? ev.RRULE.value : null;
      for (const s of occurrences(start, rrule, from, to, ev.exdate || [])) {
        if (rrule && ev.UID && moved.has(ev.UID.value + '|' + s)) continue;
        out.push({
          t: ev.SUMMARY ? unescape(ev.SUMMARY.value).slice(0, 140) : '(No title)',
          s,
          e: s + Math.max(0, length),
          allDay: start.allDay,
          loc: ev.LOCATION ? unescape(ev.LOCATION.value).slice(0, 100) : '',
          feed
        });
      }
    }
    return out;
  }

  /* Cache -------------------------------------------------------------------- */

  async function refresh(force) {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const list = await feeds();
      const cache = await kv().get(CACHE_KEY, null).catch(() => null);
      if (!force && cache && Date.now() - cache.at < MAX_AGE) return cache;
      if (!list.length) {
        const empty = { at: Date.now(), events: [], errors: [] };
        await kv().set(CACHE_KEY, empty).catch(() => {});
        return empty;
      }
      const today = new Date();
      const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).getTime();
      const to = from + WINDOW_DAYS * DAY;
      const events = [];
      const errors = [];
      await Promise.all(list.map(async (f, i) => {
        const res = await fetchFeed(f.url);
        if (!res.ok) { errors.push({ name: f.name, message: failText(res.reason) }); return; }
        try { events.push(...expand(res.text, i, from, to)); } catch (err) { errors.push({ name: f.name, message: 'Couldn’t read that calendar.' }); }
      }));
      events.sort((a, b) => a.s - b.s);
      // Keep the previous copy of a feed that failed this time.
      const next = { at: Date.now(), events: errors.length && cache && cache.events ? cache.events : events, errors };
      if (!errors.length || !cache) next.events = events;
      await kv().set(CACHE_KEY, next).catch(() => {});
      return next;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }

  async function cached() {
    return kv().get(CACHE_KEY, null).catch(() => null);
  }

  SGYR.gcal = Object.freeze({ feeds, addFeed, removeFeed, refresh, cached, MAX_AGE, parseEvents, expand });
})();
