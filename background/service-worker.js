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

const PS_DNR_RULE_ID = 1001;
let dnrReady = null;

function ensurePsHeaderRule() {
  if (!chrome.declarativeNetRequest || !chrome.declarativeNetRequest.updateSessionRules) {
    return Promise.resolve();
  }
  if (dnrReady) return dnrReady;
  dnrReady = chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [PS_DNR_RULE_ID],
    addRules: [
      {
        id: PS_DNR_RULE_ID,
        priority: 1,
        action: {
          type: 'modifyHeaders',
          requestHeaders: [
            { header: 'Origin', operation: 'set', value: 'https://ps.wcasd.net' },
            { header: 'Referer', operation: 'set', value: 'https://ps.wcasd.net/guardian/scores.html' }
          ]
        },
        condition: {
          urlFilter: '||ps.wcasd.net/ws/xte/',
          excludedInitiatorDomains: ['ps.wcasd.net'],
          resourceTypes: ['xmlhttprequest', 'other']
        }
      }
    ]
  }).catch(() => { dnrReady = null; });
  return dnrReady;
}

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
    (async () => {
      try {
        const res = await fetch('https://ps.wcasd.net/guardian/home.html', {
          credentials: 'include',
          redirect: 'follow',
          cache: 'no-store'
        });
        if (!res.ok) {
          sendResponse({ ok: false, reason: 'http-' + res.status });
          return;
        }
        if (/\/public\/|login/i.test(res.url || '')) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        const html = await res.text();
        if (/name=["']pw["']|id=["']fieldAccount["']|id=["']LoginForm["']/i.test(html)) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        sendResponse({ ok: true, html, url: res.url });
      } catch (err) {
        sendResponse({ ok: false, reason: 'network' });
      }
    })();
    return true;
  }

  if (message.type === 'sgyr:ps-fetch-scores') {
    (async () => {
      let target;
      try {
        target = new URL(String(message.url || ''));
      } catch (err) {
        sendResponse({ ok: false, reason: 'bad-url' });
        return;
      }
      if (target.origin !== 'https://ps.wcasd.net' || !target.pathname.startsWith('/guardian/')) {
        sendResponse({ ok: false, reason: 'bad-url' });
        return;
      }
      try {
        const res = await fetch(target.href, {
          credentials: 'include',
          redirect: 'follow',
          cache: 'no-store'
        });
        if (!res.ok) {
          sendResponse({ ok: false, reason: 'http-' + res.status });
          return;
        }
        if (/\/public\/|login/i.test(res.url || '')) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        const html = await res.text();
        if (/name=["']pw["']|id=["']fieldAccount["']|id=["']LoginForm["']/i.test(html)) {
          sendResponse({ ok: false, reason: 'signed-out' });
          return;
        }
        let xte = null;
        let xteReason = '';
        const isAngular = /data-ng-repeat|ng-repeat|pss-student-assignment-scores|\{\{[^}]+\}\}/i.test(html);
        const hasStaticRows = !isAngular && /<table[^>]*id=["']scoreTable["'][\s\S]*?<tbody[^>]*>[\s\S]*?<tr[\s\S]*?<td/i.test(html);
        if (!hasStaticRows) {
          const pickId = (patterns) => {
            for (const re of patterns) {
              const m = re.exec(html);
              if (m && m[1]) return m[1];
            }
            return '';
          };
          const secId = pickId([
            /data-section-?id\s*=\s*["']?([1-9]\d{2,})/i,
            /<input[^>]+(?:name|id)=["'](?:section_?id|sectiondcid)["'][^>]+value=["']([1-9]\d{2,})["']/i,
            /<input[^>]+value=["']([1-9]\d{2,})["'][^>]+(?:name|id)=["'](?:section_?id|sectiondcid)["']/i,
            /(?:section_?id|sectiondcid)\s*[:=]\s*["']?([1-9]\d{2,})/i
          ]);
          const stuId = pickId([
            /data-student-?id\s*=\s*["']?([1-9]\d{2,})/i,
            /data-student-?frn\s*=\s*["']?001([1-9]\d{2,})/i,
            /<input[^>]+(?:name|id)=["'](?:student_?id|students?dcid)["'][^>]+value=["']([1-9]\d{2,})["']/i,
            /<input[^>]+value=["']([1-9]\d{2,})["'][^>]+(?:name|id)=["'](?:student_?id|students?dcid)["']/i,
            /<input[^>]+(?:name|id)=["'](?:student_?frn)["'][^>]+value=["']001([1-9]\d{2,})["']/i,
            /<input[^>]+value=["']001([1-9]\d{2,})["'][^>]+(?:name|id)=["'](?:student_?frn)["']/i,
            /(?:student_?id|students?dcid)\s*[:=]\s*["']?([1-9]\d{2,})/i,
            /student_?frn\s*[:=]\s*["']?001([1-9]\d{2,})/i
          ]);
          if (secId && stuId) {
            const toIso = (raw) => {
              const s = String(raw || '').trim();
              if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
              const m4 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
              if (m4) return m4[3] + '-' + m4[1].padStart(2, '0') + '-' + m4[2].padStart(2, '0');
              const m2 = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(s);
              if (m2) return '20' + m2[3] + '-' + m2[1].padStart(2, '0') + '-' + m2[2].padStart(2, '0');
              return s;
            };
            const toShortIso = (raw) => {
              const s = String(raw || '').trim();
              const mIso = /^(\d{4})-0?(\d{1,2})-0?(\d{1,2})$/.exec(s);
              if (mIso) return mIso[1] + '-' + Number(mIso[2]) + '-' + Number(mIso[3]);
              const m4 = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
              if (m4) return m4[3] + '-' + Number(m4[1]) + '-' + Number(m4[2]);
              const m2 = /^(\d{1,2})\/(\d{1,2})\/(\d{2})$/.exec(s);
              if (m2) return '20' + m2[3] + '-' + Number(m2[1]) + '-' + Number(m2[2]);
              return s;
            };
            const DATE_VAL_RE = /^(?:\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{1,2}-\d{1,2})$/;
            const validDate = (v) => (v && DATE_VAL_RE.test(String(v).trim()) ? String(v).trim() : '');
            const pickDate = (param, patterns) => {
              const fromUrl = validDate(target.searchParams.get(param));
              if (fromUrl) return fromUrl;
              for (const re of patterns) {
                const m = re.exec(html);
                const d = m && validDate(m[1]);
                if (d) return d;
              }
              return '';
            };
            const begRaw = pickDate('begdate', [
              /beginningDate\s*=\s*['"]([^'"]+)['"]/i,
              /(?:data-beg-?date|beg_?date|data-start-?date|start_?date)\s*[:=]\s*["']([^"']+)/i
            ]);
            const endRaw = pickDate('enddate', [
              /endingDate\s*=\s*['"]([^'"]+)['"]/i,
              /(?:data-end-?date|end_?date)\s*[:=]\s*["']([^"']+)/i
            ]);
            const scM = /storecode\s*=\s*['"]([^'"]+)['"]/i.exec(html);
            const storeCode = (target.searchParams.get('fg') || (scM && scM[1]) || '').trim();
            const base = { section_ids: [Number(secId)], student_ids: [Number(stuId)] };
            const payloads = [];
            if (begRaw || endRaw) {
              const withShortDates = Object.assign({}, base);
              if (begRaw) withShortDates.start_date = toShortIso(begRaw);
              if (endRaw) withShortDates.end_date = toShortIso(endRaw);
              const withDates = Object.assign({}, base);
              if (begRaw) withDates.start_date = toIso(begRaw);
              if (endRaw) withDates.end_date = toIso(endRaw);
              payloads.push(withShortDates);
              if (withDates.start_date !== withShortDates.start_date || withDates.end_date !== withShortDates.end_date) {
                payloads.push(withDates);
              }
              payloads.push(base);
            } else {
              if (storeCode) payloads.push(Object.assign({}, base, { store_codes: [storeCode] }));
              payloads.push(base);
            }

            const hasXteList = (d) => Array.isArray(d) || (d && (Array.isArray(d.assignments) || Array.isArray(d.data)));
            await ensurePsHeaderRule();
            for (const body of payloads) {
              try {
                const xRes = await fetch('https://ps.wcasd.net/ws/xte/assignment/lookup?_=' + Date.now(), {
                  method: 'POST',
                  credentials: 'include',
                  headers: {
                    'Content-Type': 'application/json;charset=UTF-8',
                    'Accept': 'application/json, text/plain, */*'
                  },
                  body: JSON.stringify(body)
                });
                if (!xRes.ok) {
                  let snippet = '';
                  try {
                    const txt = await xRes.text();
                    const clean = txt
                      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
                      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
                      .replace(/<title[\s\S]*?<\/title>/gi, ' ')
                      .replace(/<[^>]+>/g, ' ')
                      .replace(/\s+/g, ' ')
                      .trim();
                    const msgM = /(?:Message|Description)\s*[:\-]?\s*([^\n]{4,120})/i.exec(clean);
                    snippet = (msgM ? msgM[1] : clean).trim().slice(0, 120);
                  } catch (err) { /* ignore body read error */ }
                  if (!xteReason) xteReason = 'xte-http-' + xRes.status + (snippet ? ': ' + snippet : '');
                  continue;
                }
                const json = await xRes.json();
                if (hasXteList(json)) {
                  xte = json;
                  xteReason = '';
                  break;
                }
                if (!xteReason) xteReason = 'xte-shape';
              } catch (err) {
                if (!xteReason) xteReason = 'xte-network';
              }
            }
          } else if (!secId && !stuId) {
            xteReason = 'no-ids';
          } else {
            xteReason = secId ? 'no-stu-id' : 'no-sec-id';
          }
        }
        sendResponse({ ok: true, html, url: res.url, xte, xteReason });
      } catch (err) {
        sendResponse({ ok: false, reason: 'network' });
      }
    })();
    return true;
  }

  if (message.type !== 'sgyr:open-options') return false;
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
