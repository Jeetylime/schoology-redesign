/*
 * Redesign for Schoology — desktop notifications.
 *
 * Turned on in All settings, the toolbar popup or Developer mode
 * (settings.desktopNotify; the notifications permission is in the manifest). While any Schoology tab is open — even in the
 * background — new things become desktop notifications, shown by the
 * service worker (message 'sgyr:notify'):
 *   - Schoology notifications (notifyAlerts): new unread ones
 *   - messages (notifyMessages): new replies in a conversation
 *   - posts (notifyPosts): new Recent Activity posts (content/features.js)
 *   - pop-outs (notifyPopouts): a pop-out raised while its tab is hidden
 * Checks are shared by every open tab (kv 'sgyrDeskCheck', every 2 min);
 * what was already announced is kept in kv 'sgyrDeskSeen'. The first check
 * only records, so turning this on doesn't replay old items.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.desktopNotify) return;

  const CHECK_KEY = 'sgyrDeskCheck';
  const SEEN_KEY = 'sgyrDeskSeen';
  const GAP = 2 * 60 * 1000;
  // Pop-outs that only make sense on screen.
  const SKIP_POPOUTS = /^(copied|setting|opening|pin|instant-saved|instant-shown|feed-new|custom-|grade-drop$)/;

  let stopTick = null;

  const settings = () => SGYR.state.settings || {};
  const on = (kind) => {
    const s = settings();
    return !!s.desktopNotify && s[kind] !== false;
  };
  const abs = (url) => { try { return new URL(url || '/home', location.origin).href; } catch (err) { return location.origin + '/home'; } };

  /** Hand notifications to the service worker. items: [{ id, title, message, url, kind }] */
  function send(items) {
    const list = (items || []).filter((i) => i && i.title).slice(0, 4).map((i) => ({
      id: String(i.id || i.title).slice(0, 200),
      title: String(i.title).slice(0, 120),
      message: String(i.message || '').replace(/\s+/g, ' ').trim().slice(0, 240),
      url: abs(i.url),
      kind: i.kind || 'popouts'
    }));
    if (!list.length) return;
    try { chrome.runtime.sendMessage({ type: 'sgyr:notify', items: list }).catch(() => {}); } catch (err) { /* extension reloaded */ }
  }

  /** A pop-out raised in a hidden tab (content/island.js). */
  function popout(item) {
    if (!on('notifyPopouts') || !item || SKIP_POPOUTS.test(String(item.id || ''))) return;
    send([{ id: 'pop:' + item.id + ':' + item.text, title: item.text, message: item.sub || '', url: item.href || location.pathname, kind: 'popouts' }]);
  }

  /** New Recent Activity posts (content/features.js checkFeed). */
  function posts(list) {
    if (!on('notifyPosts')) return;
    send((list || []).slice(0, 3).map((p) => ({
      id: 'post:' + p.ts,
      title: (p.author || 'New post') + (p.realm ? ' · ' + SGYR.courseNames.simplify(p.realm).name : ''),
      message: p.text || '',
      url: '/home',
      kind: 'posts'
    })));
  }

  /** "Ms. West posted Unit 5 Quiz in English 11" from a notification's parts. */
  function sentence(n) {
    let out = '';
    (n.parts || []).forEach((part, i) => { out += part + (i < (n.args || []).length ? n.args[i] : ''); });
    return out.replace(/\s+/g, ' ').trim();
  }

  async function check() {
    const s = settings();
    if (!s.desktopNotify || !(s.notifyAlerts || s.notifyMessages) || !SGYR.accountViews) return;
    const kv = SGYR.settingsStore.kv;
    const last = await kv.get(CHECK_KEY, 0).catch(() => 0);
    if (Date.now() - (Number(last) || 0) < GAP) return;
    await kv.set(CHECK_KEY, Date.now()).catch(() => {});
    const seen = (await kv.get(SEEN_KEY, null).catch(() => null)) || null;
    const first = !seen;
    const next = { alerts: [], messages: {} };
    const out = [];
    if (s.notifyAlerts !== false) {
      const list = await SGYR.accountViews.notifications().catch(() => null);
      if (list) {
        const known = new Set((seen && seen.alerts) || []);
        next.alerts = list.map((n) => n.key).filter(Boolean).slice(0, 80);
        if (!first) for (const n of list) if (n.unread && n.key && !known.has(n.key)) out.push({ id: 'alert:' + n.key, title: sentence(n) || 'New notification', message: '', url: n.url, kind: 'alerts' });
      } else if (seen) next.alerts = seen.alerts || [];
    }
    if (s.notifyMessages !== false) {
      const list = await SGYR.accountViews.messages().catch(() => null);
      if (list) {
        const known = (seen && seen.messages) || {};
        for (const m of list) if (m.id) next.messages[m.id] = m.when;
        if (!first) for (const m of list) if (m.unread && !m.mine && m.id && known[m.id] !== m.when) out.push({ id: 'msg:' + m.id + ':' + m.when, title: m.name || 'New message', message: [m.title, m.preview].filter(Boolean).join(' — '), url: m.url, kind: 'messages' });
      } else if (seen) next.messages = seen.messages || {};
    }
    await kv.set(SEEN_KEY, next).catch(() => {});
    if (out.length) send(out);
  }

  function start() {
    if (stopTick) return;
    setTimeout(() => check().catch(() => {}), 5000);
    stopTick = SGYR.ticker.every(60 * 1000, () => check().catch(() => {}), { background: true });
  }

  function stop() {
    if (stopTick) { stopTick(); stopTick = null; }
  }

  (SGYR.pages ||= []).push({ id: 'desktop-notify', match: () => true, start, stop });

  SGYR.desktopNotify = Object.freeze({ send, popout, posts, check });
})();
