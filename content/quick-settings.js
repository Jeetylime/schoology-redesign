/*
 * Schoology Redesign — quick settings panel on Schoology pages.
 *
 * A floating "Display settings" button (bottom-right) opens a small native
 * <dialog> with the most-used settings. Controls are bound by
 * shared/settings-ui.js, so changes save instantly and apply live, exactly
 * like the toolbar popup. Also reachable from the command palette.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.quickSettings) return;

  const { h, owned, icon } = SGYR.dom;

  // Swatch colours are each accent's light-theme colour (styles/color-themes.css).
  const ACCENTS = [["indigo", "Indigo", "#3451d1"], ["blue", "Blue", "#1767e8"], ["sky", "Sky", "#0e7caf"], ["teal", "Teal", "#29e0ce"], ["green", "Green", "#39d078"], ["lime", "Lime", "#93da2f"], ["amber", "Amber", "#f5a314"], ["orange", "Orange", "#c0540c"], ["red", "Red", "#df2026"], ["rose", "Rose", "#df2059"], ["pink", "Pink", "#d62997"], ["purple", "Purple", "#9530cf"], ["violet", "Violet", "#5d29d6"], ["slate", "Slate", "#5f7695"]];
  const SURFACES = [["default", "Default"], ["neutral", "Neutral gray"], ["warm", "Warm"], ["slate", "Slate blue"], ["midnight", "Midnight (dark)"], ["black", "True black (dark)"]];

  let button = null;
  let dialog = null;
  let binding = null;
  let returnFocus = null;

  function radio(name, setting, value, label) {
    return h('label', null,
      h('input', { type: 'radio', name, 'data-setting': setting, value, 'aria-label': label, 'data-label': setting === 'theme' ? 'Theme' : 'Density' }),
      h('span', { class: 'sgyr-qs__seg' }, label));
  }

  function toggle(id, setting, label) {
    return h('label', { class: 'sgyr-qs__switch', for: id },
      h('span', null, label),
      h('input', { type: 'checkbox', role: 'switch', id, 'data-setting': setting, 'data-label': label }));
  }

  function build() {
    const closeBtn = h('button', { type: 'button', class: 'sgyr-icon-button', 'aria-label': 'Close', on: { click: () => close() } }, icon('close', { size: 18 }));
    dialog = owned(h('dialog', { id: 'sgyr-qs', class: 'sgyr-qs', 'aria-labelledby': 'sgyr-qs-title' },
      h('div', { class: 'sgyr-qs__head' },
        h('h2', { id: 'sgyr-qs-title', class: 'sgyr-qs__title' }, 'Display settings'),
        closeBtn),
      h('fieldset', { class: 'sgyr-qs__group' },
        h('legend', null, 'Theme'),
        h('div', { class: 'sgyr-qs__segmented' },
          radio('sgyr-qs-theme', 'theme', 'system', 'System'),
          radio('sgyr-qs-theme', 'theme', 'light', 'Light'),
          radio('sgyr-qs-theme', 'theme', 'dark', 'Dark'),
          radio('sgyr-qs-theme', 'theme', 'contrast', 'High contrast'))),
      h('fieldset', { class: 'sgyr-qs__group' },
        h('legend', null, 'Accent colour'),
        h('div', { class: 'sgyr-qs__accents' },
          ACCENTS.map(([value, label, color]) => h('label', { class: 'sgyr-qs__accent', title: label },
            h('input', { type: 'radio', name: 'sgyr-qs-accent', 'data-setting': 'accentColor', value, 'aria-label': label, 'data-label': 'Accent colour' }),
            h('span', { class: 'sgyr-qs__accent-dot', style: '--swatch: ' + color, 'aria-hidden': 'true' }))))),
      h('div', { class: 'sgyr-qs__row' },
        h('label', { for: 'sgyr-qs-surface', class: 'sgyr-qs__label' }, 'Background'),
        h('select', { id: 'sgyr-qs-surface', class: 'sgyr-qs__select', 'data-setting': 'surfaceStyle', 'data-label': 'Background' },
          SURFACES.map(([value, label]) => h('option', { value }, label)))),
      h('div', { class: 'sgyr-qs__row' },
        h('span', { id: 'sgyr-qs-size', class: 'sgyr-qs__label' }, 'Text size'),
        h('div', { class: 'sgyr-qs__stepper', 'data-stepper': 'textScale', role: 'group', 'aria-labelledby': 'sgyr-qs-size' },
          h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Smaller text' }, '−'),
          h('output', { 'data-stepper-value': true, 'aria-live': 'polite' }, '100%'),
          h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Larger text' }, '+'))),
      h('fieldset', { class: 'sgyr-qs__group' },
        h('legend', null, 'Density'),
        h('div', { class: 'sgyr-qs__segmented' },
          radio('sgyr-qs-density', 'density', 'comfortable', 'Comfortable'),
          radio('sgyr-qs-density', 'density', 'standard', 'Standard'),
          radio('sgyr-qs-density', 'density', 'compact', 'Compact'))),
      h('div', { class: 'sgyr-qs__switches' },
        toggle('sgyr-qs-wide', 'wideCourses', 'Full-width course pages'),
        toggle('sgyr-qs-motion', 'reduceMotion', 'Reduce motion'),
        toggle('sgyr-qs-focus', 'enhancedFocus', 'Enhanced focus outline'),
        toggle('sgyr-qs-keys', 'shortcutsEnabled', 'Keyboard shortcuts')),
      h('div', { class: 'sgyr-qs__pair' },
        h('button', { type: 'button', class: 'sgyr-button sgyr-qs__wide', on: { click: () => { close(); if (SGYR.courseEditor) SGYR.courseEditor.open(); } } }, icon('book', { size: 16 }), 'Customize courses…'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-qs__wide', on: { click: () => { close(); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); } } }, icon('calendar', { size: 16 }), 'School schedule…')),
      h('div', { class: 'sgyr-qs__foot' },
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => SGYR.settingsStore.save({ enabled: false }) } }, 'Turn off redesign'),
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: openOptions } }, 'All settings')),
      h('p', { class: 'sgyr-visually-hidden', role: 'status', 'data-status': true })));

    dialog.addEventListener('cancel', (event) => { event.preventDefault(); close(); }, { signal: SGYR.session.signal });
    dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); }, { signal: SGYR.session.signal });
    document.body.appendChild(dialog);
    binding = SGYR.settingsUI.bind(dialog);
  }

  function openOptions() {
    close();
    try { chrome.runtime.sendMessage({ type: 'sgyr:open-options' }); } catch (err) { SGYR.log.debug('open options failed', err); }
  }

  function open() {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    if (dialog.open) return;
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    dialog.showModal();
    button && button.setAttribute('aria-expanded', 'true');
    const checked = dialog.querySelector('input[name="sgyr-qs-theme"]:checked');
    (checked || dialog.querySelector('input')).focus();
  }

  function close() {
    if (!dialog || !dialog.open) return;
    dialog.close();
    button && button.setAttribute('aria-expanded', 'false');
    const target = returnFocus;
    returnFocus = null;
    if (target && target.isConnected) target.focus({ preventScroll: true });
  }

  function start() {
    button = owned(h('button', {
      type: 'button',
      id: 'sgyr-qs-toggle',
      class: 'sgyr-qs-toggle',
      'aria-label': 'Display settings',
      'aria-haspopup': 'dialog',
      'aria-expanded': 'false',
      title: 'Display settings',
      on: { click: () => (dialog && dialog.open ? close() : open()) }
    }, icon('sliders', { size: 20 })));
    document.body.appendChild(button);
  }

  function stop() {
    if (dialog && dialog.open) dialog.close();
    if (binding) binding.unsubscribe();
    binding = null;
    dialog = null;
    button = null;
    returnFocus = null;
  }

  SGYR.quickSettings = Object.freeze({ start, stop, open, close });
})();
