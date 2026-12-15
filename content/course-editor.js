/*
 * Redesign for Schoology — "Customize courses" dialog.
 *
 * Lists every discovered course in period order. For each course:
 *  - a "Show" switch: off hides it from the header Courses menu, the
 *    dashboard's "Your courses" card and the narrow-screen Menu (it stays
 *    searchable in the command palette and in Schoology itself);
 *  - a period field: replaces the automatic period label (e.g. "1",
 *    "Before school"). Empty = automatic.
 * Saved in settings.courseOverrides; everything updates live.
 * Opened from the Courses menu's "Edit" button, the Display settings panel
 * and the command palette.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.courseEditor) return;

  const { h, owned, icon } = SGYR.dom;

  let dialog = null;
  let modal = null;
  let list = null;
  let status = null;
  let returnFocus = null;

  function prefs() {
    return (SGYR.state.settings && SGYR.state.settings.courseOverrides) || {};
  }

  function announce(message) {
    if (status) status.textContent = message;
  }

  async function save(id, patch, message) {
    await SGYR.settingsStore.save({ courseOverrides: { [id]: patch } });
    announce(message);
  }

  function row(course, copy, subject) {
    const shown = SGYR.courseNames.display(course.title, course.section, course.id);
    // Automatic label (no override applied), shown as the field's placeholder.
    const auto = SGYR.courseNames.schedule(course.section, '').label;
    const switchId = 'sgyr-ce-show-' + course.id;
    const periodId = 'sgyr-ce-period-' + course.id;
    const visible = !shown.hidden;

    const toggle = h('input', { type: 'checkbox', role: 'switch', id: switchId, 'aria-describedby': 'sgyr-ce-name-' + course.id });
    toggle.checked = visible;
    toggle.addEventListener('change', () => {
      save(course.id, { hidden: !toggle.checked }, shown.name + (toggle.checked ? ' shown.' : ' hidden.'));
    }, { signal: SGYR.session.signal });

    const period = h('input', {
      type: 'text',
      id: periodId,
      class: 'sgyr-ce__period',
      placeholder: auto ? 'Auto: ' + auto : 'Period',
      autocomplete: 'off',
      title: auto ? 'Automatic: ' + auto : '',
      'aria-describedby': 'sgyr-ce-period-hint'
    });
    period.value = (prefs()[course.id] && prefs()[course.id].period) || '';
    period.addEventListener('change', () => {
      save(course.id, { period: period.value.trim() }, period.value.trim() ? 'Period label saved for ' + shown.name + '.' : 'Automatic period restored for ' + shown.name + '.');
    }, { signal: SGYR.session.signal });

    // Short name for tight spots (day card, planner, tab title); empty = automatic.
    const shortId = 'sgyr-ce-short-' + course.id;
    const autoShort = SGYR.courseNames.autoShort(shown.name);
    const shortField = h('input', {
      type: 'text',
      id: shortId,
      class: 'sgyr-ce__period sgyr-ce__short',
      placeholder: autoShort === shown.name ? 'Short name' : 'Auto: ' + autoShort,
      maxlength: '24',
      autocomplete: 'off',
      'aria-describedby': 'sgyr-ce-short-hint'
    });
    shortField.value = (prefs()[course.id] && prefs()[course.id].short) || '';
    shortField.addEventListener('change', () => {
      const v = shortField.value.trim();
      save(course.id, { short: v }, v ? 'Short name saved for ' + shown.name + '.' : 'Automatic short name restored for ' + shown.name + '.');
    }, { signal: SGYR.session.signal });

    return h('li', { class: 'sgyr-ce__row' + (visible ? '' : ' is-hidden'), dataset: { id: course.id } },
      h('label', { class: 'sgyr-ce__show', for: switchId },
        toggle,
        h('span', { class: 'sgyr-visually-hidden' }, 'Show ' + shown.name + (copy ? ' (copy ' + copy + ')' : '') + ' in menus')),
      h('div', { class: 'sgyr-ce__text', id: 'sgyr-ce-name-' + course.id },
        h('span', { class: 'sgyr-ce__name' },
          h('span', { class: 'sgyr-subject-chip', 'data-sgyr-subject': subject, 'aria-hidden': 'true' }),
          shown.name,
          copy ? h('span', { class: 'sgyr-ce__copy' }, 'Copy ' + copy) : null),
        h('span', { class: 'sgyr-ce__meta' }, [shown.meta, course.section ? 'Schoology: ' + course.section : ''].filter(Boolean).join(' · '))),
      h('label', { class: 'sgyr-visually-hidden', for: shortId }, 'Short name for ' + shown.name),
      shortField,
      h('label', { class: 'sgyr-visually-hidden', for: periodId }, 'Period label for ' + shown.name),
      period);
  }

  async function render() {
    if (!list) return;
    const dir = await SGYR.destinations.ensureFresh();
    const seen = new Set();
    const courses = SGYR.courseNames.sortCourses((dir.courses || []).filter((c) => !seen.has(c.id) && seen.add(c.id)));
    const focusedId = document.activeElement && list.contains(document.activeElement) ? document.activeElement.id : '';
    if (!courses.length) {
      list.replaceChildren(h('li', { class: 'sgyr-ce__empty' }, 'No courses found yet. Open My Courses once, then try again.'));
      return;
    }
    // Identical copies (same name and section) are numbered so they can be
    // told apart; each still has its own switch.
    const counts = new Map();
    const totals = new Map();
    const keyOf = (c) => c.title + '|' + (c.section || '');
    for (const c of courses) totals.set(keyOf(c), (totals.get(keyOf(c)) || 0) + 1);
    const subjects = SGYR.courseNames.assignSubjects(courses);
    list.replaceChildren(...courses.map((c) => {
      const key = keyOf(c);
      const n = (counts.get(key) || 0) + 1;
      counts.set(key, n);
      return row(c, totals.get(key) > 1 ? n : 0, subjects.get(String(c.id)));
    }));
    if (focusedId) {
      const again = document.getElementById(focusedId);
      if (again) again.focus();
    }
  }

  /** Reset needs a second click within 4 seconds (it clears every choice). */
  let resetTimer = 0;
  async function resetAll(button) {
    if (!button.dataset.confirm) {
      button.dataset.confirm = 'true';
      button.textContent = 'Click again to reset all';
      announce('Click Reset all again to show every course and use automatic periods.');
      clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        delete button.dataset.confirm;
        button.textContent = 'Reset all';
      }, 4000);
      return;
    }
    clearTimeout(resetTimer);
    delete button.dataset.confirm;
    button.textContent = 'Reset all';
    await SGYR.settingsStore.save({ courseOverrides: Object.fromEntries(Object.keys(prefs()).map((id) => [id, null])) });
    announce('All courses shown with automatic periods.');
  }

  function build() {
    list = h('ul', { class: 'sgyr-ce__list', 'aria-labelledby': 'sgyr-ce-title' });
    status = h('p', { class: 'sgyr-visually-hidden', role: 'status', 'aria-live': 'polite' });
    dialog = owned(h('dialog', { id: 'sgyr-ce', class: 'sgyr-ce', 'aria-labelledby': 'sgyr-ce-title', 'aria-describedby': 'sgyr-ce-desc' },
      h('div', { class: 'sgyr-ce__head' },
        h('h2', { id: 'sgyr-ce-title', class: 'sgyr-ce__title' }, 'Customize courses'),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: () => close() } }, icon('close', { size: 18 }))),
      h('p', { id: 'sgyr-ce-desc', class: 'sgyr-ce__desc' },
        'Turn a course off to hide it from the Courses menu and your course lists (search still finds it). A short name is used where space is tight, like your day on Home and the tab timer. Type a period to replace the automatic one.'),
      h('p', { id: 'sgyr-ce-short-hint', class: 'sgyr-visually-hidden' }, 'Leave empty to use the automatic short name.'),
      h('p', { id: 'sgyr-ce-period-hint', class: 'sgyr-visually-hidden' }, 'Leave empty to use the automatic period. A number such as 3 shows as Period 3.'),
      SGYR.dom.fieldForm(list),
      h('div', { class: 'sgyr-ce__foot' },
        h('button', {
          type: 'button',
          class: 'sgyr-button sgyr-button--ghost',
          on: { click: (event) => resetAll(event.currentTarget) }
        }, 'Reset all'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: () => close() } }, 'Done')),
      status));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); }, { signal: SGYR.session.signal });
    document.body.appendChild(dialog);
    modal = SGYR.dom.lightModal(dialog, close);
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    if (SGYR.quickSettings) SGYR.quickSettings.close();
    modal.show();
    render().then(() => {
      const first = list.querySelector('input');
      if (first) first.focus();
    });
  }

  function close() {
    if (!dialog || !dialog.open) return;
    modal.hide();
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  /** Called when course preferences change elsewhere. */
  function refresh() {
    if (dialog && dialog.open) render();
  }

  function stop() {
    if (dialog && dialog.open) modal.hide();
    modal = null;
    dialog = null;
    list = null;
    status = null;
    returnFocus = null;
  }

  SGYR.courseEditor = Object.freeze({ open, close, refresh, stop });
})();
