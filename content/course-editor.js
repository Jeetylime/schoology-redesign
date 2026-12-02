/*
 * Schoology Redesign — "Customize courses" dialog.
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

  function row(course) {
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
      placeholder: auto || 'Period',
      autocomplete: 'off',
      'aria-describedby': 'sgyr-ce-period-hint'
    });
    period.value = (prefs()[course.id] && prefs()[course.id].period) || '';
    period.addEventListener('change', () => {
      save(course.id, { period: period.value.trim() }, period.value.trim() ? 'Period label saved for ' + shown.name + '.' : 'Automatic period restored for ' + shown.name + '.');
    }, { signal: SGYR.session.signal });

    return h('li', { class: 'sgyr-ce__row' + (visible ? '' : ' is-hidden'), dataset: { id: course.id } },
      h('label', { class: 'sgyr-ce__show', for: switchId },
        toggle,
        h('span', { class: 'sgyr-visually-hidden' }, 'Show in menus')),
      h('div', { class: 'sgyr-ce__text', id: 'sgyr-ce-name-' + course.id },
        h('span', { class: 'sgyr-ce__name' }, shown.name),
        h('span', { class: 'sgyr-ce__meta' }, [shown.meta, course.section ? 'Schoology: ' + course.section : ''].filter(Boolean).join(' · '))),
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
    list.replaceChildren(...courses.map(row));
    if (focusedId) {
      const again = document.getElementById(focusedId);
      if (again) again.focus();
    }
  }

  function build() {
    list = h('ul', { class: 'sgyr-ce__list', 'aria-labelledby': 'sgyr-ce-title' });
    status = h('p', { class: 'sgyr-visually-hidden', role: 'status', 'aria-live': 'polite' });
    dialog = owned(h('dialog', { id: 'sgyr-ce', class: 'sgyr-ce', 'aria-labelledby': 'sgyr-ce-title', 'aria-describedby': 'sgyr-ce-desc' },
      h('div', { class: 'sgyr-ce__head' },
        h('h2', { id: 'sgyr-ce-title', class: 'sgyr-ce__title' }, 'Customize courses'),
        h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: () => close() } }, icon('close', { size: 18 }))),
      h('p', { id: 'sgyr-ce-desc', class: 'sgyr-ce__desc' },
        'Turn a course off to hide it from the Courses menu and your course lists (search still finds it). Type a period to replace the automatic one.'),
      h('p', { id: 'sgyr-ce-period-hint', class: 'sgyr-visually-hidden' }, 'Leave empty to use the automatic period. A number such as 3 shows as Period 3.'),
      list,
      h('div', { class: 'sgyr-ce__foot' },
        h('button', {
          type: 'button',
          class: 'sgyr-button sgyr-button--ghost',
          on: { click: async () => { await SGYR.settingsStore.save({ courseOverrides: Object.fromEntries(Object.keys(prefs()).map((id) => [id, null])) }); announce('All courses shown with automatic periods.'); } }
        }, 'Reset all'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: () => close() } }, 'Done')),
      status));
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); }, { signal: SGYR.session.signal });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }, { signal: SGYR.session.signal });
    document.body.appendChild(dialog);
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    if (SGYR.quickSettings) SGYR.quickSettings.close();
    dialog.showModal();
    render().then(() => {
      const first = list.querySelector('input');
      if (first) first.focus();
    });
  }

  function close() {
    if (!dialog || !dialog.open) return;
    dialog.close();
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  /** Called when course preferences change elsewhere. */
  function refresh() {
    if (dialog && dialog.open) render();
  }

  function stop() {
    if (dialog && dialog.open) dialog.close();
    dialog = null;
    list = null;
    status = null;
    returnFocus = null;
  }

  SGYR.courseEditor = Object.freeze({ open, close, refresh, stop });
})();
