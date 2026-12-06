/*
 * Schoology Redesign — configurable keyboard shortcuts.
 *
 *  - Every shortcut needs Ctrl, Alt or Command (no single-character keys,
 *    WCAG 2.1.4); all are remappable and can be turned off together or one by
 *    one in the options page.
 *  - Shortcuts never fire while typing in a text field, except the command
 *    palette, which also stays out of rich-text editors (where Ctrl/Cmd+K
 *    usually means "insert link").
 *  - Only matched keystrokes are prevented; everything else reaches the page.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.shortcuts) return;

  function isEditable(target) {
    if (!target || !(target instanceof Element)) return false;
    if (target.isContentEditable) return true;
    const tag = target.tagName;
    if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (tag === 'INPUT') {
      const type = (target.getAttribute('type') || 'text').toLowerCase();
      return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image'].includes(type);
    }
    return false;
  }

  function isRichEditor(target) {
    return !!(target && target instanceof Element && (target.isContentEditable || target.closest('[contenteditable="true"], .mce-content-body, .tox-edit-area')));
  }

  async function toggleTheme() {
    const s = SGYR.state.settings || (await SGYR.settingsStore.load());
    const next = SGYR.appearance.effectiveScheme(s) === 'dark' ? 'light' : 'dark';
    await SGYR.settingsStore.save({ theme: next, baseTheme: next });
    SGYR.a11y.announce(next === 'dark' ? 'Dark theme on.' : 'Light theme on.');
  }

  function run(actionId) {
    const action = SGYR.settingsStore.SHORTCUT_ACTIONS.find((a) => a.id === actionId);
    if (!action) return;
    if (action.id === 'palette') return SGYR.palette.toggle();
    if (action.id === 'help') return SGYR.palette.openHelp();
    if (action.id === 'toggleTheme') return toggleTheme();
    if (action.id === 'today') return SGYR.minimal() ? undefined : SGYR.today && SGYR.today.toggle();
    if (action.url) location.assign(action.url);
    return undefined;
  }

  function onKeydown(event) {
    const settings = SGYR.state.settings;
    if (!settings || !settings.shortcutsEnabled || !SGYR.state.active) return;
    if (event.defaultPrevented || event.isComposing || event.repeat) return;
    const combo = SGYR.settingsStore.shortcuts.eventToCombo(event);
    if (!combo) return;
    const entry = Object.entries(settings.shortcuts).find(([, value]) => value === combo);
    if (!entry) return;
    const [actionId] = entry;
    const target = event.composedPath ? event.composedPath()[0] : event.target;
    if (actionId === 'palette') {
      if (isRichEditor(target)) return;
    } else if (isEditable(target)) {
      return;
    }
    // While the palette is open only the palette shortcut (to close it) applies.
    if (SGYR.palette.isOpen && actionId !== 'palette' && actionId !== 'help') return;
    event.preventDefault();
    SGYR.safe('shortcut ' + actionId, () => run(actionId));
  }

  function start() {
    window.addEventListener('keydown', onKeydown, { capture: true, signal: SGYR.session.signal });
  }

  SGYR.shortcuts = Object.freeze({ start, run, toggleTheme, isEditable });
})();
