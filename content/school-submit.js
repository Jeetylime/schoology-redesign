/*
 * Redesign for Schoology — "Submit my school".
 *
 * Turns your school schedule (bell times, Day rotation, days off and half
 * days) into a community school entry and opens a pre-filled GitHub issue.
 * Nothing is sent from here: GitHub shows the issue first, and only your
 * Submit there posts it. Once reviewed, the school ships in the next update
 * (schools/*.json → dev/build-community-schools.py) and shows under
 * "Community schools" when picking a school.
 *
 * Only the school's schedule is included: no name, courses or grades.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.schoolSubmit) return;

  const { h, owned, icon } = SGYR.dom;
  const REPO = 'https://github.com/Jeetylime/schoology-redesign';
  // Longer pre-filled issue links can fail: the schedule goes on the clipboard instead.
  const MAX_URL = 7000;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  let dialog = null;
  let modal = null;
  let returnFocus = null;

  const S = () => SGYR.schedule;

  /** "Lincoln High School", "Portland, OR" → "lincoln-high-school-portland-or" */
  function slug(name, place) {
    return (name + ' ' + place).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      .split('-').slice(0, 9).join('-');
  }

  function clean(value, limit) {
    return String(value || '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, limit);
  }

  /** "2026-08-31", "2027-06-11" → "2026–27" */
  function yearLabel(first, last) {
    return first.slice(0, 4) + '–' + last.slice(2, 4);
  }

  /** The community school entry for what's set up now plus the form. */
  function entry(form) {
    const c = S().config();
    const name = clean(form.name, 80);
    const place = clean(form.place, 60);
    const out = { id: slug(name, place), name, place, cycle: c.cycle };
    const district = clean(form.district, 80);
    if (district) out.district = district;
    if (/^https:\/\/\S{4,200}$/.test(form.website || '')) out.website = form.website.trim();
    if (c.cycle > 1) out.anchor = { date: c.anchorDate, day: c.anchorDay };
    out.bells = { regular: c.bells.map((b) => ({ id: b.id, start: b.start, end: b.end })) };
    // Days off and half days you marked, inside the school year you gave.
    if (DATE_RE.test(form.first) && DATE_RE.test(form.last) && form.first < form.last) {
      const inYear = (d) => d >= form.first && d <= form.last;
      const off = {};
      const half = new Set();
      // The school's built-in calendar (a correction keeps it), minus days
      // you marked as school after all, plus the days you marked yourself.
      const known = SGYR.settingsStore.SCHOOLS[c.school];
      for (const cal of (known && known.calendars) || []) {
        for (const [d, why] of Object.entries(cal.off)) if (inYear(d) && !c.schoolOn.includes(d)) off[d] = why;
        for (const d of cal.half) if (inYear(d)) half.add(d);
      }
      for (const d of c.noSchool.filter(inYear)) off[d] = form.offReasons[d] || off[d] || 'No school';
      for (const [d, kind] of Object.entries(c.special)) {
        if (!inYear(d)) continue;
        if (kind === 'half') half.add(d);
        else half.delete(d);
      }
      for (const d of Object.keys(off)) half.delete(d);
      out.calendars = [{ year: yearLabel(form.first, form.last), first: form.first, last: form.last, off: Object.fromEntries(Object.entries(off).sort()), half: [...half].sort() }];
    }
    out.added = S().ymd(new Date());
    return out;
  }

  function issueBody(school) {
    const version = (() => { try { return chrome.runtime.getManifest().version; } catch (err) { return ''; } })();
    return [
      '**School:** ' + school.name + ' — ' + school.place + (school.district ? ' (' + school.district + ')' : ''),
      '',
      'Submitted from Redesign for Schoology' + (version ? ' ' + version : '') + '. Please check the times against the school’s official bell schedule before adding it.',
      '',
      '```json',
      JSON.stringify(school, null, 2),
      '```',
      '',
      '- [ ] These are my school’s official times and days off (no days that were only mine).'
    ].join('\n');
  }

  function issueUrl(school, body) {
    const params = new URLSearchParams({ template: 'school.md', title: 'School: ' + school.name + ' (' + school.place + ')', labels: 'school-submission', body });
    return REPO + '/issues/new?' + params.toString();
  }

  /* Dialog --------------------------------------------------------------- */

  function field(id, label, input, hint) {
    input.id = id;
    return h('div', { class: 'sgyr-submit__field' },
      h('label', { for: id }, label),
      input,
      hint ? h('p', { class: 'sgyr-sched__hint' }, hint) : null);
  }

  function summary(school) {
    const bells = school.bells.regular;
    const t = (hhmm) => S().timeLabel(hhmm);
    const cal = school.calendars && school.calendars[0];
    return h('ul', { class: 'sgyr-submit__summary' },
      h('li', null, h('strong', null, bells.length + (bells.length === 1 ? ' period' : ' periods')), bells.length ? ' · ' + t(bells[0].start) + ' – ' + t(bells[bells.length - 1].end) : ''),
      h('li', null, h('strong', null, school.cycle > 1 ? school.cycle + '-day rotation' : 'No day rotation')),
      h('li', null, cal
        ? [h('strong', null, Object.keys(cal.off).length + ' days off'), ', ', h('strong', null, cal.half.length + ' half days'), ' in ' + cal.year]
        : 'No days off yet (add first and last day to include the ones you marked)'));
  }

  function render(body) {
    const c = S().config();
    const known = SGYR.settingsStore.SCHOOLS[c.school];
    const problem = h('p', { class: 'sgyr-sched__error', role: 'alert', hidden: true });
    const result = h('p', { class: 'sgyr-sched__hint', 'aria-live': 'polite' });
    const name = h('input', { type: 'text', class: 'sgyr-sched__input', maxlength: 80, autocomplete: 'off', placeholder: 'Lincoln High School' });
    const place = h('input', { type: 'text', class: 'sgyr-sched__input', maxlength: 60, autocomplete: 'off', placeholder: 'Portland, OR' });
    const district = h('input', { type: 'text', class: 'sgyr-sched__input', maxlength: 80, autocomplete: 'off', placeholder: 'Optional' });
    const website = h('input', { type: 'url', class: 'sgyr-sched__input', maxlength: 200, autocomplete: 'off', placeholder: 'https://… (optional)' });
    const first = h('input', { type: 'date', class: 'sgyr-sched__input' });
    const last = h('input', { type: 'date', class: 'sgyr-sched__input' });
    const preview = h('div', { class: 'sgyr-submit__preview' });
    const json = h('pre', { class: 'sgyr-submit__json', tabindex: '0', 'aria-label': 'Exactly what will be submitted' });

    const form = () => ({
      name: name.value, place: place.value, district: district.value, website: website.value,
      first: first.value, last: last.value, offReasons: {}
    });
    const paint = () => {
      const school = entry(form());
      preview.replaceChildren(summary(school));
      json.textContent = JSON.stringify(school, null, 2);
    };
    for (const el of [name, place, district, website, first, last]) el.addEventListener('input', paint);
    paint();

    const submit = h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: async () => {
      const f = form();
      const missing = [];
      if (!clean(f.name, 80)) missing.push('the school’s name');
      if (!clean(f.place, 60)) missing.push('its city and state');
      if (!S().config().bells.length) missing.push('bell times (Edit schedule → Bell times)');
      if ((f.first || f.last) && !(f.first && f.last && f.first < f.last)) missing.push('a first day before the last day');
      if (missing.length) { problem.textContent = 'Add ' + missing.join(', ') + '.'; problem.hidden = false; return; }
      problem.hidden = true;
      const school = entry(f);
      const text = issueBody(school);
      let url = issueUrl(school, text);
      if (url.length > MAX_URL) {
        let copied = false;
        try { await navigator.clipboard.writeText(text); copied = true; } catch (err) { /* no clipboard */ }
        url = issueUrl(school, copied ? 'The schedule is on my clipboard: paste it here.' : 'Paste the schedule from Redesign for Schoology here.');
        result.textContent = copied ? 'The schedule is long, so it’s on your clipboard. Paste it into the GitHub issue.' : 'Use Copy, then paste it into the GitHub issue.';
      } else {
        result.textContent = 'GitHub opened in a new tab. Check it and press Submit there. Thanks!';
      }
      window.open(url, '_blank', 'noopener');
    } } }, icon('external', { size: 15 }), 'Open on GitHub');

    const copy = h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: async () => {
      try { await navigator.clipboard.writeText(issueBody(entry(form()))); result.textContent = 'Copied.'; } catch (err) { result.textContent = 'Couldn’t copy.'; }
    } } }, icon('link', { size: 15 }), 'Copy');

    body.replaceChildren(
      h('p', { class: 'sgyr-sched__hint' }, known && known.community
        ? known.name + ' is already a community school. Submit again only to correct its times.'
        : 'Share your school’s bell times, rotation and days off so classmates can pick it when they set up. Submissions are checked, then added in the next update.'),
      h('section', { class: 'sgyr-sched__section' },
        field('sgyr-submit-name', 'School name', name),
        field('sgyr-submit-place', 'City and state', place),
        field('sgyr-submit-district', 'District', district),
        field('sgyr-submit-web', 'School website', website, 'Its bell schedule page helps it get checked faster.')),
      h('section', { class: 'sgyr-sched__section' },
        h('h3', { class: 'sgyr-sched__heading' }, 'School year'),
        h('p', { class: 'sgyr-sched__hint' }, 'With the first and last day, the days off and half days you marked in Edit schedule are included. Leave out any day off that was only yours.'),
        h('div', { class: 'sgyr-submit__dates' }, field('sgyr-submit-first', 'First day', first), field('sgyr-submit-last', 'Last day', last))),
      h('section', { class: 'sgyr-sched__section' },
        h('h3', { class: 'sgyr-sched__heading' }, 'What’s included'),
        preview,
        h('details', { class: 'sgyr-submit__details' }, h('summary', null, 'Show exactly what’s submitted'), json),
        h('p', { class: 'sgyr-sched__hint' }, 'Only the schedule: no names, courses or grades. Posting needs a free GitHub account, and the issue is public.')),
      problem,
      h('div', { class: 'sgyr-sched__row sgyr-submit__actions' }, copy, submit),
      result);
  }

  function build() {
    const body = h('div', { class: 'sgyr-sched__body' });
    dialog = owned(h('dialog', { id: 'sgyr-submit', class: 'sgyr-ce sgyr-sched sgyr-submit', 'aria-labelledby': 'sgyr-submit-title' },
      h('div', { class: 'sgyr-ce__head' },
        h('h2', { id: 'sgyr-submit-title', class: 'sgyr-ce__title' }, 'Submit my school'),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: () => close() } }, icon('close', { size: 18 }))),
      body));
    dialog._body = body;
    document.body.appendChild(dialog);
    modal = SGYR.dom.lightModal(dialog, close);
  }

  function open() {
    if (!SGYR.state.active) return;
    if (SGYR.scheduleUI) SGYR.scheduleUI.close();
    if (SGYR.palette) SGYR.palette.close();
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    render(dialog._body);
    modal.show();
    const first = dialog.querySelector('input');
    if (first) first.focus();
  }

  function close() {
    if (!dialog || !dialog.open) return;
    modal.hide();
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  function stop() {
    if (dialog && dialog.open) modal.hide();
    if (dialog) dialog.remove();
    dialog = modal = returnFocus = null;
  }

  SGYR.schoolSubmit = Object.freeze({ open, close, stop, entry, issueBody, issueUrl, slug, REPO });
})();
