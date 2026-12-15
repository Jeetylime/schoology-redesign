/*
 * Redesign for Schoology — settings form binding shared by the popup and the
 * All settings pop-up.
 *
 * Markup contract (all native controls, so they are accessible by default):
 *   <input type="radio"    data-setting="theme" value="dark">
 *   <input type="checkbox" data-setting="reduceMotion">        (role="switch" recommended)
 *   <input type="checkbox" data-setting="highContrast">        (virtual: theme === 'contrast')
 *   <select data-setting="readingWidth">
 *   <div data-stepper="textScale">
 *     <button data-step="-1">  <output data-stepper-value>  <button data-step="1">
 *   </div>
 *   <p data-status role="status">  (receives "Saved" messages)
 *
 * Every change is saved immediately to chrome.storage.local; the Schoology
 * tab updates live. Changes made elsewhere (popup ↔ options ↔ palette) are
 * reflected here through storage change events.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.settingsUI) return;

  const store = () => SGYR.settingsStore;

  function percent(scale) {
    return Math.round(scale * 100) + '%';
  }

  function bind(root, options) {
    const opts = options || {};
    let current = store().defaults();
    let statusTimer = 0;
    const statusEl = root.querySelector('[data-status]');

    function announce(message) {
      if (!statusEl) return;
      clearTimeout(statusTimer);
      statusEl.textContent = message;
      statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 2500);
    }

    function render(settings) {
      current = settings;
      for (const input of root.querySelectorAll('input[type="radio"][data-setting]')) {
        input.checked = String(settings[input.dataset.setting]) === input.value;
      }
      for (const input of root.querySelectorAll('input[type="checkbox"][data-setting]')) {
        const key = input.dataset.setting;
        input.checked = key === 'highContrast' ? settings.theme === 'contrast' : !!settings[key];
      }
      for (const select of root.querySelectorAll('select[data-setting]')) {
        select.value = String(settings[select.dataset.setting]);
      }
      for (const stepper of root.querySelectorAll('[data-stepper]')) {
        const key = stepper.dataset.stepper;
        const steps = store().TEXT_SCALE_STEPS;
        const index = steps.indexOf(settings[key]);
        const output = stepper.querySelector('[data-stepper-value]');
        if (output) output.textContent = percent(settings[key]);
        // aria-disabled (not disabled) so a focused button keeps focus at the limit.
        const dec = stepper.querySelector('[data-step="-1"]');
        const inc = stepper.querySelector('[data-step="1"]');
        if (dec) dec.setAttribute('aria-disabled', String(index <= 0));
        if (inc) inc.setAttribute('aria-disabled', String(index >= steps.length - 1));
      }
      root.toggleAttribute('data-redesign-off', !settings.enabled);
      if (opts.onRender) opts.onRender(settings);
    }

    async function save(patch, message) {
      const next = await store().save(patch);
      render(next);
      announce(message || 'Saved.');
      return next;
    }

    function patchFor(key, value) {
      if (key === 'theme') {
        if (value === 'contrast') {
          return { theme: 'contrast', baseTheme: current.theme === 'contrast' ? current.baseTheme : current.theme };
        }
        return { theme: value, baseTheme: value };
      }
      if (key === 'highContrast') {
        return value
          ? { theme: 'contrast', baseTheme: current.theme === 'contrast' ? current.baseTheme : current.theme }
          : { theme: current.baseTheme };
      }
      return { [key]: value };
    }

    root.addEventListener('change', (event) => {
      const el = event.target;
      if (!el.dataset || !el.dataset.setting) return;
      const key = el.dataset.setting;
      let value;
      if (el.type === 'checkbox') value = el.checked;
      else if (el.type === 'radio') {
        if (!el.checked) return;
        value = el.value;
      } else value = el.value;
      const label = el.dataset.label || '';
      save(patchFor(key, value), label ? label + ' saved.' : 'Saved.');
    });

    root.addEventListener('click', (event) => {
      const button = event.target.closest('[data-step]');
      if (!button || button.getAttribute('aria-disabled') === 'true') return;
      const stepper = button.closest('[data-stepper]');
      if (!stepper) return;
      const key = stepper.dataset.stepper;
      const steps = store().TEXT_SCALE_STEPS;
      const index = Math.max(0, steps.indexOf(current[key]));
      const nextIndex = Math.min(steps.length - 1, Math.max(0, index + Number(button.dataset.step)));
      if (nextIndex === index) return;
      save({ [key]: steps[nextIndex] }, 'Text size ' + percent(steps[nextIndex]) + '.');
    });

    store().load().then(render);
    const unsubscribe = store().onChange((next) => render(next));

    return {
      get settings() { return current; },
      save,
      announce,
      render,
      unsubscribe
    };
  }

  SGYR.settingsUI = Object.freeze({ bind, percent });
})();
