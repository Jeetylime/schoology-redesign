/*
 * Redesign for Schoology — welcome tour.
 *
 * A short spotlight walkthrough of what the redesign adds. It starts by
 * itself once, on the first session after install (kv 'sgyrTour'), and can
 * be replayed from search ("Take the tour") or the Developer view.
 *
 * Each step points at an element when it's on the page (and is skipped
 * when it isn't), or shows centred.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.tour) return;

  const { h, owned, icon } = SGYR.dom;
  const KEY = 'sgyrTour';

  const mod = () => (/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+');

  // Steps whose target isn't on this page are skipped. Kinds add a small
  // control: school (pick your school), calendar (connect one), groups
  // (group icons), look (Light / Dark / Auto and All settings).
  const STEPS = [
    { icon: 'sparkle', title: 'Welcome to Redesign for Schoology', text: 'A cleaner, faster Schoology with your day, your due work and your courses up front. Here’s a one-minute look around.' },
    { icon: 'home', title: 'Pick your school', text: 'Your school sets the bell times and Day rotation behind the class timer and the Day badge. Not listed? Set up your own. Everything else works either way.', school: true },
    { target: '.sgyr-tb-due', icon: 'clock', title: 'What’s due next', text: 'The top bar always shows the next thing to hand in. It turns amber when it’s due today and red when something’s overdue. Clicking it opens the full list, shown here.', open: () => openMenu('due'), spot: '.sgyr-am__panel', place: 'left-start' },
    { target: '#sgyr-day .sgyr-day-badge', icon: 'calendar', title: 'Your next few days', text: 'Today’s Day and the class you’re in. Clicking it opens your next few days, with due work, school events and your own Google or iCloud calendar.', open: () => { const b = document.querySelector('#sgyr-day .sgyr-day-badge'); if (b && SGYR.dayCalendar && !SGYR.dayCalendar.isOpen) SGYR.dayCalendar.open(b); }, spot: '.sgyr-dc', place: 'below-end', calendar: true },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'user', title: 'Everything in one menu', text: 'Your avatar opens this menu: notifications, messages, grades, Quick Notes and settings. Press Edit to choose what’s in it.', open: () => openMenu('main'), spot: '.sgyr-am__panel', place: 'left-start' },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'search', title: () => 'Search anything with ' + mod() + 'K', text: 'Jump to a course, a page, an assignment or a material from anywhere. Arrow keys and Enter, no mouse needed.', open: () => openMenu('search'), spot: '.sgyr-am__panel', place: 'left-start' },
    { target: '.sgyr-sday', icon: 'clock', title: 'Your school day', text: 'The class you’re in, with a ring counting down to the bell, and the whole day as a list. Click a class to open it.', place: 'below-start' },
    { target: '#sgyr-due', icon: 'checkCircle', title: 'What’s due', text: 'Your To-Do list with filters for overdue, today, tomorrow and later. Check things off as you finish them.', place: 'above-start' },
    { target: '.sgyr-feed-filters', icon: 'inbox', title: 'Updates', text: 'Posts from your courses and groups as compact cards. New ones since your last visit are highlighted, and you can filter by course.', place: 'above-start' },
    { icon: 'users', title: 'Your group icons', text: 'Each of your groups got an icon picked from its name. Change any of them now, or later in Settings.', groups: true },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'sparkle', title: 'Pop-outs', text: 'Little heads-ups slide out here: class ending soon, work due tonight, new grades. Choose All, Important or Off in settings.', place: 'below-end', demo: true },
    { icon: 'sliders', title: 'Make it yours', text: 'Pick a look now. All settings has design themes, text size, Minimal mode (a small Mac-style workspace) and more. Replay this tour any time by searching “tour”.', look: true }
  ];

  let root = null;
  let spot = null;
  let card = null;
  let steps = [];
  let index = 0;
  let returnFocus = null;
  let onKey = null;

  function visible(sel) {
    if (!sel) return null;
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width && r.height ? el : null;
  }

  function render() {
    const step = steps[index];
    const target = visible(step.target);
    const title = typeof step.title === 'function' ? step.title() : step.title;
    const last = index === steps.length - 1;
    card.replaceChildren(...[
      h('div', { class: 'sgyr-tour__top' },
        h('span', { class: 'sgyr-tour__icon' }, icon(step.icon, { size: 18 })),
        h('span', { class: 'sgyr-tour__count' }, (index + 1) + ' / ' + steps.length)),
      h('h2', { id: 'sgyr-tour-title', class: 'sgyr-tour__title' }, title),
      h('p', { id: 'sgyr-tour-text', class: 'sgyr-tour__text' }, step.text),
      step.school ? schoolPicker() : null,
      step.groups ? groupsPreview() : null,
      step.calendar ? calendarAction() : null,
      step.look ? lookPicker() : null,
      h('div', { class: 'sgyr-tour__dots', 'aria-hidden': 'true' }, steps.map((_, i) => h('span', { class: 'sgyr-tour__dot' + (i === index ? ' is-on' : '') }))),
      h('div', { class: 'sgyr-tour__foot' },
        last ? h('span') : h('button', { type: 'button', class: 'sgyr-tour__skip', on: { click: () => finish() } }, 'Skip'),
        h('div', { class: 'sgyr-tour__nav' },
          index > 0 ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => go(-1) } }, 'Back') : null,
          h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-tour__next', on: { click: () => (last ? finish() : go(1)) } }, last ? 'Done' : 'Next')))].filter(Boolean));
    if (step.open) {
      // Open what the step talks about, then spotlight it once it's drawn.
      SGYR.safe('tour open', step.open);
      place(target, step.place);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!card || steps[index] !== step) return;
        place(visible(step.spot) || target, step.place);
        const next = card.querySelector('.sgyr-tour__next');
        if (next) next.focus({ preventScroll: true });
      }));
    } else place(target, step.place);
    if (step.demo && SGYR.island) SGYR.island.demo('tonight');
    const next = card.querySelector('.sgyr-tour__next');
    if (next) next.focus({ preventScroll: true });
  }

  /* Menus a step shows ---------------------------------------------------- */

  function openMenu(view) {
    const AM = SGYR.accountMenu;
    if (!AM) return;
    if (AM.view && AM.view() === view) return;
    AM.open(view === 'main' ? undefined : view);
  }

  /** Close whatever the previous step opened. */
  function closeMenus() {
    if (SGYR.accountMenu && SGYR.accountMenu.view && SGYR.accountMenu.view()) SGYR.accountMenu.close(false);
    if (SGYR.dayCalendar && SGYR.dayCalendar.isOpen) SGYR.dayCalendar.close();
  }

  /* Calendar and look steps ------------------------------------------------ */

  function calendarAction() {
    return h('div', { class: 'sgyr-tour__actions' },
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => {
        const badge = document.querySelector('#sgyr-day .sgyr-day-badge');
        finish();
        if (SGYR.dayCalendar && badge) SGYR.dayCalendar.open(badge);
      } } }, icon('calendar', { size: 15 }), 'See my next few days'));
  }

  /** Light / Dark / Auto, saved at once, and a way into All settings. */
  function lookPicker() {
    const s = SGYR.state.settings || {};
    const choice = (value, label, iconName) => h('button', {
      type: 'button',
      class: 'sgyr-tour__look' + ((s.theme === value || (value === 'system' && !['light', 'dark', 'contrast'].includes(s.theme))) ? ' is-on' : ''),
      'aria-pressed': String(s.theme === value),
      on: { click: (event) => {
        SGYR.settingsStore.save({ theme: value, baseTheme: value }).catch(() => {});
        for (const b of event.currentTarget.parentElement.children) { b.classList.toggle('is-on', b === event.currentTarget); b.setAttribute('aria-pressed', String(b === event.currentTarget)); }
      } }
    }, icon(iconName, { size: 16 }), label);
    return h('div', null,
      h('div', { class: 'sgyr-tour__looks', role: 'group', 'aria-label': 'Theme' },
        choice('system', 'Auto', 'contrast'), choice('light', 'Light', 'sun'), choice('dark', 'Dark', 'moon')),
      h('div', { class: 'sgyr-tour__actions' },
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { finish(); if (SGYR.allSettings) SGYR.allSettings.open(); } } }, icon('sliders', { size: 15 }), 'Open All settings')));
  }

  /* Group icons step ------------------------------------------------------ */

  /** Your groups with the icons picked for them, and a way to change them. */
  function groupsPreview() {
    const GI = SGYR.groupIcons;
    const list = h('div', { class: 'sgyr-tour__groups' });
    if (GI) {
      GI.load().then(() => GI.groups()).then((mine) => {
        if (!list.isConnected) return;
        list.replaceChildren(...mine.slice(0, 6).map((g) => h('span', { class: 'sgyr-tour__group' },
          h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': GI.get(g.id, g.title), 'aria-hidden': 'true' }),
          h('span', null, g.title))).concat(
          mine.length > 6 ? [h('span', { class: 'sgyr-tour__group is-more' }, '+' + (mine.length - 6) + ' more')] : []));
      }).catch(() => {});
    }
    return h('div', null, list,
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-tour__group-btn', on: { click: () => { finish(); if (GI) GI.open(); } } }, 'Change group icons'));
  }

  /* School picker step --------------------------------------------------- */

  function scheduleConfig() {
    const s = SGYR.state.settings;
    return (s && s.schoolSchedule) || SGYR.settingsStore.defaults().schoolSchedule;
  }

  /**
   * Built-in schools plus "not listed"; saves as soon as you choose. Another
   * school picks its Day rotation here and enters bell times afterwards.
   * PowerSchool sync (ps.wcasd.net only) is offered on WCASD's Schoology.
   */
  function schoolPicker() {
    const store = SGYR.settingsStore;
    const S = SGYR.schedule;
    const PS = SGYR.powerschool;
    const cfg = scheduleConfig();
    let chosen = cfg.school || 'rustin';
    const option = (id, label, sub) => h('label', { class: 'sgyr-tour__school' },
      h('input', { type: 'radio', name: 'sgyr-tour-school', value: id, checked: id === chosen ? true : null }),
      h('span', { class: 'sgyr-tour__school-text' }, h('strong', null, label), sub ? h('span', null, sub) : null));
    const all = Object.values(store.SCHOOLS);
    const builtIn = all.filter((s) => !s.community);
    const community = all.filter((s) => s.community);
    const sub = (s) => [s.place, s.district].filter(Boolean).join(' · ');
    const communityList = h('div', { class: 'sgyr-tour__community' },
      community.map((s) => { const o = option(s.id, s.name, sub(s)); o.dataset.find = (s.name + ' ' + s.place + ' ' + s.district).toLowerCase(); return o; }));
    // A search box once the community list gets long.
    const filter = community.length > 4 ? h('input', { type: 'search', class: 'sgyr-tour__filter', placeholder: 'Search ' + community.length + ' community schools', 'aria-label': 'Search community schools' }) : null;
    if (filter) {
      filter.addEventListener('input', () => {
        const q = filter.value.trim().toLowerCase();
        for (const o of communityList.children) o.hidden = !!q && !o.dataset.find.includes(q) && !o.querySelector('input').checked;
      });
    }
    const list = h('fieldset', { class: 'sgyr-tour__schools' },
      h('legend', { class: 'sgyr-visually-hidden' }, 'Your school'),
      builtIn.map((s) => option(s.id, s.name, sub(s))),
      community.length ? [h('p', { class: 'sgyr-tour__group-label' }, 'Community schools'), filter, communityList] : null,
      option('other', 'My school isn’t listed', 'Enter your own bell times'));

    // PowerSchool: turning it on asks for access in a small window first.
    let psWrap = null;
    if (PS && PS.available()) {
      const psInput = h('input', { type: 'checkbox', checked: PS.enabled() ? true : null });
      psWrap = h('label', { class: 'sgyr-tour__school sgyr-tour__ps' },
        psInput,
        h('span', { class: 'sgyr-tour__school-text' },
          h('strong', null, 'Sync grades from PowerSchool'),
          h('span', null, 'Optional · Official grades from ps.wcasd.net. Chrome asks to allow it.')));
      psInput.addEventListener('change', async () => {
        if (!psInput.checked) { store.save({ powerschoolSync: false }).catch(() => {}); return; }
        const ok = await PS.askAccess();
        psInput.checked = ok;
        if (!ok) return;
        await store.save({ powerschoolSync: true }).catch(() => {});
        PS.requestSync().catch(() => {});
      });
    }

    // Rotation and today's Day (rebuilt when the school or rotation changes).
    const extra = h('div', { class: 'sgyr-tour__extra' });
    const paintExtra = () => {
      const c = scheduleConfig();
      const rows = [];
      if (chosen === 'other') {
        const cycle = h('select', { id: 'sgyr-tour-cycle', class: 'sgyr-tour__day-select' },
          h('option', { value: '1' }, 'None'),
          h('option', { value: '2' }, '2 days (A/B)'),
          Array.from({ length: 8 }, (_, i) => h('option', { value: String(i + 3) }, (i + 3) + ' days')));
        cycle.value = String(c.cycle);
        cycle.addEventListener('change', () => { S.setCycle(Number(cycle.value)).then(() => requestAnimationFrame(paintExtra)).catch(() => {}); });
        rows.push(h('div', { class: 'sgyr-tour__day' }, h('label', { for: 'sgyr-tour-cycle' }, 'Day rotation'), cycle));
      }
      const today = S && S.dayOf(new Date());
      if (today && c.cycle > 1) {
        const pick = h('select', { id: 'sgyr-tour-day', class: 'sgyr-tour__day-select' },
          Array.from({ length: c.cycle }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === today ? true : null }, 'Day ' + (i + 1))));
        pick.addEventListener('change', () => { S.setToday(Number(pick.value)).catch(() => {}); });
        rows.push(h('div', { class: 'sgyr-tour__day' }, h('label', { for: 'sgyr-tour-day' }, 'Today is'), pick));
      }
      if (chosen === 'other') {
        rows.push(h('p', { class: 'sgyr-tour__note' }, c.bells.length ? 'Your bell times are saved. Share them so classmates can pick your school too.' : 'Add your bell times to see the class you’re in and the time left. Then you can submit your school for classmates.'),
          h('div', { class: 'sgyr-tour__actions' },
            h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { finish(); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); } } }, icon('clock', { size: 15 }), c.bells.length ? 'Edit bell times' : 'Enter bell times'),
            c.bells.length && SGYR.schoolSubmit ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { finish(); SGYR.schoolSubmit.open(); } } }, icon('users', { size: 15 }), 'Submit my school') : null));
      } else if (SGYR.settingsStore.SCHOOLS[chosen] && SGYR.settingsStore.SCHOOLS[chosen].community) {
        rows.push(h('p', { class: 'sgyr-tour__note' }, 'Shared by students at this school. If a time is off, fix it from the Day badge.'));
      }
      extra.replaceChildren(...rows);
    };
    paintExtra();

    list.addEventListener('change', (event) => {
      chosen = event.target.value;
      S.setSchool(chosen).then(() => requestAnimationFrame(paintExtra)).catch(() => {});
    });

    return h('div', { class: 'sgyr-tour__picker' }, list, psWrap, extra);
  }

  /** Tab stops in the card: buttons, selects, checkboxes, and one radio per group. */
  function focusables() {
    const radios = Array.from(card.querySelectorAll('input[type="radio"]'));
    const stop = radios.find((r) => r.checked) || radios[0];
    return Array.from(card.querySelectorAll('button, select, input[type="radio"], input[type="checkbox"]'))
      .filter((el) => !el.closest('[hidden]') && (el.type !== 'radio' || el === stop));
  }

  function place(target, where) {
    card.classList.remove('is-centered');
    if (!target) {
      spot.hidden = true;
      card.classList.add('is-centered');
      card.style.left = card.style.top = '';
      return;
    }
    target.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = target.getBoundingClientRect();
    const pad = 6;
    spot.hidden = false;
    Object.assign(spot.style, { left: r.left - pad + 'px', top: r.top - pad + 'px', width: r.width + pad * 2 + 'px', height: r.height + pad * 2 + 'px' });
    const cw = card.offsetWidth || 340;
    const ch = card.offsetHeight || 200;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if ((where || '').startsWith('left')) {
      // Beside the target (an opened menu), on its left.
      card.style.left = Math.round(Math.max(12, r.left - cw - 16)) + 'px';
      card.style.top = Math.round(Math.max(12, Math.min(r.top, vh - ch - 12))) + 'px';
      return;
    }
    let top = (where || '').startsWith('above') ? r.top - ch - 16 : r.bottom + 16;
    if (top + ch > vh - 12) top = Math.max(12, r.top - ch - 16);
    if (top < 12) top = Math.min(vh - ch - 12, r.bottom + 16);
    let left = (where || '').endsWith('end') ? r.right - cw : r.left;
    left = Math.max(12, Math.min(left, vw - cw - 12));
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
  }

  function go(delta) {
    closeMenus();
    index = Math.max(0, Math.min(steps.length - 1, index + delta));
    render();
  }

  function reposition() {
    if (root) place(visible(steps[index].spot) || visible(steps[index].target), steps[index].place);
  }

  /** Start the tour. force: replay even if it was seen. */
  async function start(force) {
    if (root || !SGYR.state.active) return;
    if (!force) {
      const seen = await SGYR.settingsStore.kv.get(KEY, null).catch(() => null);
      if (seen) return;
    }
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    if (SGYR.palette) SGYR.palette.close();
    // Steps whose target isn't on this page are left out.
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const hasGroups = !!(dir && dir.groups && dir.groups.length);
    steps = STEPS.filter((s) => (!s.target || visible(s.target)) && (!s.groups || hasGroups));
    index = 0;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    spot = h('div', { class: 'sgyr-tour__spot', hidden: true });
    card = h('div', { class: 'sgyr-tour__card', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sgyr-tour-title', 'aria-describedby': 'sgyr-tour-text' });
    root = owned(h('div', { class: 'sgyr-tour' }, h('div', { class: 'sgyr-tour__shade' }), spot, card));
    root.addEventListener('click', (event) => { if (event.target.classList.contains('sgyr-tour__shade')) finish(); });
    document.body.append(root);
    onKey = (event) => {
      if (!root) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
      else if ((event.key === 'ArrowRight' || event.key === 'ArrowLeft') && /^(INPUT|SELECT)$/.test(event.target.tagName)) return;
      else if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
      else if (event.key === 'Tab') {
        // Keep focus in the card.
        const f = focusables();
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        event.preventDefault();
        f[(i + (event.shiftKey ? -1 : 1) + f.length) % f.length].focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true });
    render();
    requestAnimationFrame(() => root && root.classList.add('is-in'));
  }

  function finish() {
    closeMenus();
    SGYR.settingsStore.kv.set(KEY, Date.now()).catch(() => {});
    teardown();
    if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function teardown() {
    if (onKey) document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', reposition);
    window.removeEventListener('scroll', reposition);
    onKey = null;
    if (root) root.remove();
    root = spot = card = null;
  }

  /** Make the tour show again on the next page load. */
  function reset() {
    return SGYR.settingsStore.kv.set(KEY, null).catch(() => {});
  }

  /** Called at session start: first run only, after the page settles. */
  function auto() {
    setTimeout(() => SGYR.safe('tour auto', () => start(false)), 2500);
  }

  SGYR.tour = Object.freeze({ start, reset, auto, stop: teardown, get isOpen() { return !!root; } });
})();
