/*
 * Redesign for Schoology — PowerSchool network access (service worker only).
 *
 * Read-only fetches of the student's own, already-signed-in PowerSchool
 * pages (ps.wcasd.net). Nothing is sent anywhere else, and no credentials
 * are read or stored. Loaded by background/service-worker.js.
 */
/* exported SGYR_PS_FETCH */
(() => {
  'use strict';

  const ORIGIN = 'https://ps.wcasd.net';
  const PS_DNR_RULE_ID = 1001;
  let dnrReady = null;

/** Session rule: PowerSchool’s assignment API rejects requests without its own Origin/Referer. */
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
              { header: 'Origin', operation: 'set', value: ORIGIN },
              { header: 'Referer', operation: 'set', value: ORIGIN + '/guardian/scores.html' }
            ]
          },
          condition: {
            urlFilter: '||ps.wcasd.net/ws/xte/',
            // Only this extension's own requests: a web page calling the same
            // endpoint must never get a forged PowerSchool Origin/Referer.
            initiatorDomains: [chrome.runtime.id],
            resourceTypes: ['xmlhttprequest', 'other']
          }
        }
      ]
    }).catch(() => { dnrReady = null; });
    return dnrReady;
  }

  const SIGNED_OUT_HTML_RE = /name=["']pw["']|id=["']fieldAccount["']|id=["']LoginForm["']/i;

  /**
   * GET a PowerSchool page with the student's own session. Resolves to
   * { ok, html, url } or { ok: false, reason }. A redirect to the sign-in
   * page, or off PowerSchool entirely, counts as signed out.
   */
  async function getSignedInPage(url) {
    const res = await fetch(url, { credentials: 'include', redirect: 'follow', cache: 'no-store' });
    if (!res.ok) return { ok: false, reason: 'http-' + res.status };
    let finalUrl;
    try { finalUrl = new URL(res.url || url); } catch (err) { return { ok: false, reason: 'signed-out' }; }
    if (finalUrl.origin !== ORIGIN || /\/public\/|login/i.test(finalUrl.pathname)) return { ok: false, reason: 'signed-out' };
    const html = await res.text();
    if (SIGNED_OUT_HTML_RE.test(html)) return { ok: false, reason: 'signed-out' };
    return { ok: true, html, url: finalUrl.href };
  }

  /** The signed-in home page (course list + term grades). */
  async function psFetchHome() {
    try {
      return await getSignedInPage(ORIGIN + '/guardian/home.html');
    } catch (err) {
      return { ok: false, reason: 'network' };
    }
  }

  /** One course’s scores page, plus its assignments from the XTE API when the page is Angular-rendered. */
  async function psFetchScores(rawUrl) {
    let target;
    try {
      target = new URL(String(rawUrl || ''));
    } catch (err) {
      return { ok: false, reason: 'bad-url' };
    }
    if (target.origin !== ORIGIN || target.pathname !== '/guardian/scores.html' || target.username || target.password) {
      return { ok: false, reason: 'bad-url' };
    }
    try {
      const page = await getSignedInPage(target.href);
      if (!page.ok) return page;
      const { html } = page;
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
              const xRes = await fetch(ORIGIN + '/ws/xte/assignment/lookup?_=' + Date.now(), {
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
      return { ok: true, html, url: page.url, xte, xteReason };
    } catch (err) {
      return { ok: false, reason: 'network' };
    }
  }

  globalThis.SGYR_PS_FETCH = Object.freeze({ ensurePsHeaderRule, psFetchHome, psFetchScores });
})();
