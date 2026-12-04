/*
 * Schoology Redesign — "Redesign settings" view of the account menu.
 *
 * The settings live inside the account menu panel (content/account-menu.js):
 * choosing Settings slides the menu over to this view, in the same panel,
 * and Back slides it home. This module only builds the view's content;
 * controls are bound by shared/settings-ui.js, so every change saves at
 * once and applies live (the same store as the popup and options page).
 *
 * Sections: Appearance (theme, accent, background), Reading (text size,
 * font, line spacing, reading width), Layout (density, full-width course
 * pages) and Accessibility (reduce motion, stronger focus, shortcuts).
 * Rarer options (shortcut keys, letter spacing…) stay on the options page.
 *
 * SGYR.quickSettings.open() keeps working for the palette and shortcuts:
 * it opens the account menu straight into this view.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.quickSettings) return;

  const { h, icon } = SGYR.dom;

  // Swatch colours are each accent's light-theme colour (styles/color-themes.css).
  const ACCENTS = [['indigo', 'Indigo', '#3451d1'], ['blue', 'Blue', '#1767e8'], ['sky', 'Sky', '#0e7caf'], ['teal', 'Teal', '#29e0ce'], ['green', 'Green', '#39d078'], ['lime', 'Lime', '#93da2f'], ['amber', 'Amber', '#f5a314'], ['orange', 'Orange', '#c0540c'], ['red', 'Red', '#df2026'], ['rose', 'Rose', '#df2059'], ['pink', 'Pink', '#d62997'], ['purple', 'Purple', '#9530cf'], ['violet', 'Violet', '#5d29d6'], ['slate', 'Slate', '#5f7695']];
  const SURFACES = [['default', 'Default'], ['neutral', 'Neutral gray'], ['warm', 'Warm'], ['slate', 'Slate blue'], ['midnight', 'Midnight'], ['black', 'True black']];

  let binding = null;

  function segmented(name, setting, label, options) {
    return h('fieldset', { class: 'sgyr-qs__group' },
      h('legend', { class: 'sgyr-qs__label' }, label),
      h('div', { class: 'sgyr-qs__segmented' },
        options.map(([value, text]) => h('label', null,
          h('input', { type: 'radio', name, 'data-setting': setting, value, 'aria-label': label + ': ' + text, 'data-label': label }),
          h('span', { class: 'sgyr-qs__seg' }, text)))));
  }

  function select(id, setting, label, options) {
    return h('div', { class: 'sgyr-qs__row' },
      h('label', { for: id, class: 'sgyr-qs__label' }, label),
      h('select', { id, class: 'sgyr-qs__select', 'data-setting': setting, 'data-label': label },
        options.map(([value, text]) => h('option', { value }, text))));
  }

  function toggle(id, setting, label, hint) {
    return h('label', { class: 'sgyr-qs__switch', for: id },
      h('span', { class: 'sgyr-qs__switch-text' },
        h('span', null, label),
        hint ? h('span', { class: 'sgyr-qs__hint' }, hint) : null),
      h('input', { type: 'checkbox', role: 'switch', id, 'data-setting': setting, 'data-label': label }));
  }

  function section(title, ...children) {
    return h('section', { class: 'sgyr-qs__section' }, h('h3', { class: 'sgyr-qs__section-title' }, title), ...children);
  }

  /** The settings view: { head, body, foot } elements, bound to the store. */
  function render(onBack) {
    if (binding) binding.unsubscribe();
    const head = h('div', { class: 'sgyr-qs__head' },
      h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: onBack } }, icon('arrowLeft', { size: 18 })),
      h('h2', { id: 'sgyr-qs-title', class: 'sgyr-qs__title' }, 'Redesign settings'));

    const body = h('div', { class: 'sgyr-qs__body' },
      section('Appearance',
        segmented('sgyr-qs-theme', 'theme', 'Theme', [['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['contrast', 'Contrast']]),
        h('fieldset', { class: 'sgyr-qs__group' },
          h('legend', { class: 'sgyr-qs__label' }, 'Accent'),
          h('div', { class: 'sgyr-qs__accents' },
            ACCENTS.map(([value, label, color]) => h('label', { class: 'sgyr-qs__accent', title: label },
              h('input', { type: 'radio', name: 'sgyr-qs-accent', 'data-setting': 'accentColor', value, 'aria-label': label, 'data-label': 'Accent colour' }),
              h('span', { class: 'sgyr-qs__accent-dot', style: '--swatch: ' + color, 'aria-hidden': 'true' }))))),
        select('sgyr-qs-surface', 'surfaceStyle', 'Background', SURFACES)),
      section('Reading',
        h('div', { class: 'sgyr-qs__row' },
          h('span', { id: 'sgyr-qs-size', class: 'sgyr-qs__label' }, 'Text size'),
          h('div', { class: 'sgyr-qs__stepper', 'data-stepper': 'textScale', role: 'group', 'aria-labelledby': 'sgyr-qs-size' },
            h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Smaller text' }, '−'),
            h('output', { 'data-stepper-value': true, 'aria-live': 'polite' }, '100%'),
            h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Larger text' }, '+'))),
        select('sgyr-qs-font', 'font', 'Font', [['standard', 'Standard'], ['readable', 'Readable'], ['dyslexic', 'Dyslexia-friendly']]),
        segmented('sgyr-qs-lh', 'lineHeight', 'Line spacing', [['standard', 'Normal'], ['relaxed', 'Relaxed'], ['loose', 'Loose']]),
        select('sgyr-qs-width', 'readingWidth', 'Text width', [['narrow', 'Narrow'], ['standard', 'Standard'], ['wide', 'Wide'], ['full', 'Full']])),
      section('Layout',
        segmented('sgyr-qs-density', 'density', 'Density', [['comfortable', 'Roomy'], ['standard', 'Standard'], ['compact', 'Compact']]),
        h('div', { class: 'sgyr-qs__switches' },
          toggle('sgyr-qs-wide', 'wideCourses', 'Full-width course pages', 'Course and assignment pages fill the window'),
          toggle('sgyr-qs-hide-grades', 'hideHeaderGrades', 'Hide Grades in the header', 'Grades moves into this menu'),
          toggle('sgyr-qs-hide-resources', 'hideHeaderResources', 'Hide Resources in the header', 'Resources moves into this menu')),
        segmented('sgyr-qs-popouts', 'popouts', 'Pop-outs', [['all', 'All'], ['important', 'Important'], ['off', 'Off']])),
      section('Accessibility',
        h('div', { class: 'sgyr-qs__switches' },
          toggle('sgyr-qs-motion', 'reduceMotion', 'Reduce motion'),
          toggle('sgyr-qs-focus', 'enhancedFocus', 'Stronger focus outline'),
          toggle('sgyr-qs-keys', 'shortcutsEnabled', 'Keyboard shortcuts'))),
      h('p', { class: 'sgyr-visually-hidden', role: 'status', 'data-status': true }));

    const foot = h('div', { class: 'sgyr-qs__foot' },
      h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: () => SGYR.settingsStore.save({ enabled: false }) } }, 'Turn off redesign'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-qs__all', on: { click: openOptions } }, 'All settings', icon('arrowRight', { size: 14 })));

    const view = h('div', { class: 'sgyr-qs', role: 'group', 'aria-labelledby': 'sgyr-qs-title' }, head, body, foot);
    binding = SGYR.settingsUI.bind(view);
    return view;
  }

  function openOptions() {
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    try { chrome.runtime.sendMessage({ type: 'sgyr:open-options' }); } catch (err) { SGYR.log.debug('open options failed', err); }
  }

  function open() {
    if (SGYR.accountMenu) SGYR.accountMenu.open('settings');
  }

  function close() {
    if (SGYR.accountMenu && SGYR.accountMenu.view() === 'settings') SGYR.accountMenu.close(false);
  }

  function start() {}

  function stop() {
    if (binding) binding.unsubscribe();
    binding = null;
  }

  SGYR.quickSettings = Object.freeze({ start, stop, open, close, render });
})();
