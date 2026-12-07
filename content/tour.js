/*
 * Schoology Redesign — welcome tour.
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

  const STEPS = [
    { icon: 'sparkle', title: 'Welcome to Schoology Redesign', text: 'A cleaner Schoology with your schedule, due work and courses up front. Here’s a 30-second look around.' },
    { icon: 'home', title: 'Pick your school', text: 'Your school sets the bell times and the Day rotation used for Now / Next, the Day badge and pop-outs.', school: true },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'user', title: 'Everything in one menu', text: 'Your avatar opens search, notifications, messages, settings and more. The chips on it count unread notifications and messages.', place: 'below-end' },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'search', title: () => 'Search anything with ' + mod() + 'K', text: 'Jump to a course, a page, an assignment or a material from anywhere. Arrow keys and Enter, no mouse needed.', place: 'below-end' },
    { target: '#sgyr-day .sgyr-day-badge', icon: 'calendar', title: 'Your rotation day', text: 'Shows today’s Day number. Click it to fix the day, mark days off, adjust bell times or export your classes to a calendar.', place: 'below-start' },
    { target: '.sgyr-now', icon: 'clock', title: 'Now and next', text: 'On home: the class you’re in, how long is left, and what’s after it.', place: 'below-start' },
    { target: '#sgyr-due', icon: 'checkCircle', title: 'What’s due', text: 'Your To-Do list, sorted into overdue, today, tomorrow and later.', place: 'above-start' },
    { target: '#sgyr-am .sgyr-am__trigger', icon: 'sparkle', title: 'Pop-outs', text: 'Little heads-ups slide out here: class ending soon, work due tonight, new assignments and grades. Choose All, Important or Off in settings.', place: 'below-end', demo: true },
    { icon: 'sliders', title: 'Make it yours', text: 'Themes, accent colours, text size and fonts are in Settings. Hide or rename courses with Customize courses. Replay this tour from search: “tour”.' }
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
    card.replaceChildren(
      h('div', { class: 'sgyr-tour__top' },
        h('span', { class: 'sgyr-tour__icon' }, icon(step.icon, { size: 18 })),
        h('span', { class: 'sgyr-tour__count' }, (index + 1) + ' / ' + steps.length)),
      h('h2', { id: 'sgyr-tour-title', class: 'sgyr-tour__title' }, title),
      h('p', { id: 'sgyr-tour-text', class: 'sgyr-tour__text' }, step.text),
      step.school ? schoolPicker() : null,
      h('div', { class: 'sgyr-tour__dots', 'aria-hidden': 'true' }, steps.map((_, i) => h('span', { class: 'sgyr-tour__dot' + (i === index ? ' is-on' : '') }))),
      h('div', { class: 'sgyr-tour__foot' },
        last ? h('span') : h('button', { type: 'button', class: 'sgyr-tour__skip', on: { click: () => finish() } }, 'Skip'),
        h('div', { class: 'sgyr-tour__nav' },
          index > 0 ? h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => go(-1) } }, 'Back') : null,
          h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-tour__next', on: { click: () => (last ? finish() : go(1)) } }, last ? 'Done' : 'Next'))));
    place(target, step.place);
    if (step.demo && SGYR.island) SGYR.island.demo('tonight');
    const next = card.querySelector('.sgyr-tour__next');
    if (next) next.focus({ preventScroll: true });
  }

  /* School picker step --------------------------------------------------- */

  function scheduleConfig() {
    const s = SGYR.state.settings;
    return (s && s.schoolSchedule) || SGYR.settingsStore.defaults().schoolSchedule;
  }

  /** Built-in schools plus "not listed"; saves as soon as you choose. */
  function schoolPicker() {
    const store = SGYR.settingsStore;
    const cfg = scheduleConfig();
    const chosen = cfg.school || 'rustin';
    const psEnabled = !!(SGYR.state.settings && SGYR.state.settings.powerschoolSync === true);
    const note = h('p', { class: 'sgyr-tour__note', 'aria-live': 'polite' }, chosen === 'other' ? OTHER_NOTE : '');
    const option = (id, label, sub) => h('label', { class: 'sgyr-tour__school' },
      h('input', { type: 'radio', name: 'sgyr-tour-school', value: id, checked: id === chosen ? true : null }),
      h('span', { class: 'sgyr-tour__school-text' }, h('strong', null, label), sub ? h('span', null, sub) : null));
    const list = h('fieldset', { class: 'sgyr-tour__schools' },
      h('legend', { class: 'sgyr-visually-hidden' }, 'Your school'),
      Object.values(store.SCHOOLS).map((school) => option(school.id, school.name, school.district)),
      option('other', 'My school isn’t listed', 'Use your own bell times'));

    const psInput = h('input', { type: 'checkbox', checked: psEnabled ? true : null });
    const psWrap = h('label', { class: 'sgyr-tour__school sgyr-tour__ps', hidden: chosen === 'other' ? true : null },
      psInput,
      h('span', { class: 'sgyr-tour__school-text' },
        h('strong', null, 'Sync grades from PowerSchool'),
        h('span', null, 'Optional (WCASD) · Official grades & assignments from ps.wcasd.net')));
    psInput.addEventListener('change', () => {
      const on = psInput.checked;
      store.save({ powerschoolSync: on }).catch(() => {});
      if (on && SGYR.powerschool) SGYR.powerschool.requestSync().catch(() => {});
    });

    list.addEventListener('change', (event) => {
      const id = event.target.value;
      const known = store.SCHOOLS[id];
      // A built-in school brings its own times (bells: [] = the school's
      // regular schedule); "not listed" keeps whatever is set now.
      const patch = { schoolSchedule: known ? { school: id, cycle: known.cycle, bells: [] } : { school: 'other' } };
      if (known) {
        psWrap.hidden = false;
      } else {
        psWrap.hidden = true;
        psInput.checked = false;
        patch.powerschoolSync = false;
      }
      store.save(patch).catch(() => {});
      note.textContent = known ? '' : OTHER_NOTE;
    });

    // Confirm today's rotation day when today is a school day.
    const S = SGYR.schedule;
    const today = S && S.dayOf(new Date());
    let day = null;
    if (today) {
      const pick = h('select', { id: 'sgyr-tour-day', class: 'sgyr-tour__day-select' },
        Array.from({ length: cfg.cycle }, (_, i) => h('option', { value: String(i + 1), selected: i + 1 === today ? true : null }, 'Day ' + (i + 1))));
      pick.addEventListener('change', () => { S.setToday(Number(pick.value)).catch(() => {}); });
      day = h('div', { class: 'sgyr-tour__day' }, h('label', { for: 'sgyr-tour-day' }, 'Today is'), pick);
    }
    return h('div', { class: 'sgyr-tour__picker' }, list, psWrap, day, note);
  }

  /** Tab stops in the card: buttons, selects, checkboxes, and one radio per group. */
  function focusables() {
    const radios = Array.from(card.querySelectorAll('input[type="radio"]'));
    const stop = radios.find((r) => r.checked) || radios[0];
    return Array.from(card.querySelectorAll('button, select, input[type="radio"], input[type="checkbox"]'))
      .filter((el) => !el.closest('[hidden]') && (el.type !== 'radio' || el === stop));
  }

  const OTHER_NOTE = 'After the tour, click the Day badge in the header to enter your bell times and rotation.';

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
    let top = (where || '').startsWith('above') ? r.top - ch - 16 : r.bottom + 16;
    if (top + ch > vh - 12) top = Math.max(12, r.top - ch - 16);
    if (top < 12) top = Math.min(vh - ch - 12, r.bottom + 16);
    let left = (where || '').endsWith('end') ? r.right - cw : r.left;
    left = Math.max(12, Math.min(left, vw - cw - 12));
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
  }

  function go(delta) {
    index = Math.max(0, Math.min(steps.length - 1, index + delta));
    render();
  }

  function reposition() {
    if (root) place(visible(steps[index].target), steps[index].place);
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
    steps = STEPS.filter((s) => !s.target || visible(s.target));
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
