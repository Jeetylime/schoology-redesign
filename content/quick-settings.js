/*
 * Redesign for Schoology — "Redesign settings" view of the account menu.
 *
 * The settings live inside the account menu panel (content/account-menu.js):
 * choosing Settings slides the menu over to this view, in the same panel,
 * and Back slides it home. Organized into five tabs (Look, Layout,
 * Features, Menu, More) with grouped cards; controls are bound by shared/settings-ui.js
 * so every change saves at once and applies live.
 *
 * SGYR.quickSettings.open() keeps working for the palette and shortcuts:
 * it opens the account menu straight into this view.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.quickSettings) return;

  const { h, icon } = SGYR.dom;

  const DESIGN_THEMES = [
    ['default', 'Classic', 'Balanced · Indigo', '#3451d1', '#f4f5f7'],
    ['glass', 'Frosted Glass', 'Translucent · Plush', '#0284c7', '#eef4fa'],
    ['editorial', 'Warm Editorial', 'Paper · Serif', '#b84a14', '#f6f1e9'],
    ['terminal', 'Developer Mono', 'Sharp · Mono', '#15803d', '#f3f5f4'],
    ['brutalist', 'Neo-Brutalist', 'Bold · Hard shadow', '#d97706', '#f6f4ee'],
    ['blossom', 'Soft Blossom', 'Rounded · Pastel', '#db2777', '#fcf6f8'],
    ['cyber', 'Midnight Neon', 'Electric · Glow', '#7c3aed', '#151223'],
    ['nordic', 'Nordic Calm', 'Mist · Flat', '#0f766e', '#eef2f3']
  ];
  const SURFACES = [['default', 'Default'], ['neutral', 'Neutral gray'], ['warm', 'Warm'], ['slate', 'Slate blue'], ['midnight', 'Midnight'], ['black', 'True black']];

  // Look: how it looks · Layout: how pages are laid out · Features: the
  // extra tools · Menu: this menu · More: speed, accessibility, backup.
  const TABS = [
    { id: 'look', label: 'Look' },
    { id: 'layout', label: 'Layout' },
    { id: 'features', label: 'Features' },
    { id: 'menu', label: 'Menu' },
    { id: 'more', label: 'More' }
  ];

  const UI_KEY = 'sgyrUi';

  let binding = null;
  let lastTab = null;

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

  function card(title, ...children) {
    return h('section', { class: 'sgyr-qs__card' }, h('h3', { class: 'sgyr-qs__section-title' }, title), ...children);
  }

  function perfHintText(mode) {
    switch (mode) {
      case 'full':
        return 'Full visual effects, Today dashboard, and pop-outs.';
      case 'lite':
        return 'No blur, shadows, or animation — built for school Chromebooks.';
      case 'minimal':
        return 'Small Mac-style workspace with a menu bar that controls Schoology; Today & pop-outs off.';
      case 'auto':
      default:
        return SGYR.settingsStore.deviceIsLowEnd()
          ? 'Auto uses Balanced on this device.'
          : 'Auto uses Full on this device.';
    }
  }

  function todayHintText(mode) {
    switch (mode) {
      case 'off':
        return 'Completely disabled — no background timers, buttons, or shortcuts.';
      case 'home':
        return 'Opening Home shows Today, with a Classic Home button to switch back.';
      case 'separate':
      default:
        return 'Open from the top bar, profile menu, or Alt+Shift+T.';
    }
  }


  /** Minimal mode's accent: eight macOS system colors (radio swatches). */
  function macAccents(name) {
    const colors = [['blue', 'Blue', '#007aff'], ['purple', 'Purple', '#af52de'], ['pink', 'Pink', '#ff2d55'], ['red', 'Red', '#ff3b30'], ['orange', 'Orange', '#ff9500'], ['yellow', 'Yellow', '#ffcc00'], ['green', 'Green', '#28cd41'], ['graphite', 'Graphite', '#8e8e93']];
    return h('div', { class: 'sgyr-mac-accents', role: 'radiogroup', 'aria-label': 'Accent color' },
      colors.map(([value, label, color]) => h('label', { class: 'sgyr-mac-accent', title: label, style: '--dot:' + color },
        h('input', { type: 'radio', name, value, 'data-setting': 'macAccent', 'data-label': 'Accent color', 'aria-label': label }),
        h('span', { 'aria-hidden': 'true' }))));
  }

  /* Profile menu editor --------------------------------------------------- */

  const GROUPS = ['Menu', 'Pages', 'Quick actions', 'Courses'];

  function options(all, selected) {
    return GROUPS.map((g) => {
      const items = all.filter((e) => e.group === g);
      if (!items.length) return null;
      return h('optgroup', { label: g }, items.map((e) => h('option', { value: e.key, selected: e.key === selected }, e.label)));
    }).filter(Boolean);
  }

  /** A grid of icon buttons (radio group); onPick(name). */
  function iconGrid(selected, onPick, label) {
    const AM = SGYR.accountMenu;
    const grid = h('div', { class: 'sgyr-qs-icons', role: 'radiogroup', 'aria-label': label || 'Icon' });
    const buttons = AM.LINK_ICONS.map((name) => {
      const b = h('button', {
        type: 'button',
        class: 'sgyr-qs-icons__btn' + (name === selected ? ' is-on' : ''),
        role: 'radio',
        'aria-checked': String(name === selected),
        'aria-label': name,
        title: name,
        tabindex: name === selected ? '0' : '-1',
        on: { click: () => {
          buttons.forEach((x) => { x.classList.remove('is-on'); x.setAttribute('aria-checked', 'false'); x.tabIndex = -1; });
          b.classList.add('is-on');
          b.setAttribute('aria-checked', 'true');
          b.tabIndex = 0;
          onPick(name);
        } }
      }, AM.glyph(name, 18));
      return b;
    });
    // Arrow keys move between icons.
    grid.addEventListener('keydown', (event) => {
      const i = buttons.indexOf(document.activeElement);
      if (i < 0) return;
      const step = { ArrowRight: 1, ArrowDown: 6, ArrowLeft: -1, ArrowUp: -6 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = buttons[(i + step + buttons.length) % buttons.length];
      next.focus();
      next.click();
    });
    if (!buttons.some((b) => b.tabIndex === 0) && buttons[0]) buttons[0].tabIndex = 0;
    grid.append(...buttons);
    return grid;
  }

  /** Card: four tile pickers and an editable list (account-menu.js). */
  function menuSection() {
    const AM = SGYR.accountMenu;
    const wrap = h('section', { class: 'sgyr-qs__card sgyr-qs-menu', id: 'sgyr-qs-menu' }, h('h3', { class: 'sgyr-qs__section-title' }, 'Profile menu'));
    if (!AM || !AM.layout) return wrap;
    const body = h('div', { class: 'sgyr-qs-menu__body' });
    wrap.append(body);
    const icon2 = (name) => icon(name, { size: 14 });

    function draw(focusKey) {
      const { tiles, list, defaults } = AM.layout();
      const all = AM.catalog();
      // Keep custom links and anything not in the catalog selectable.
      const known = new Set(all.map((e) => e.key));
      for (const k of tiles.concat(list)) if (!known.has(k)) all.push({ key: k, label: AM.labelFor(k), group: k.startsWith('course:') ? 'Courses' : 'Menu' });

      const tilePickers = h('div', { class: 'sgyr-qs-menu__tiles' }, tiles.map((key, i) => {
        const sel = h('select', { class: 'sgyr-qs__select', id: 'sgyr-qs-tile-' + i, 'aria-label': 'Tile ' + (i + 1) }, options(all, key));
        sel.addEventListener('change', () => {
          const next = tiles.slice();
          const at = next.indexOf(sel.value);
          if (at >= 0) next[at] = next[i]; // swap with the tile that had it
          next[i] = sel.value;
          AM.setLayout({ tiles: next });
          draw('tile-' + i);
        });
        return h('label', { class: 'sgyr-qs-menu__tile', for: 'sgyr-qs-tile-' + i }, h('span', { class: 'sgyr-qs-menu__n' }, String(i + 1)), sel);
      }));

      const move = (i, d) => {
        const next = list.slice();
        const [k] = next.splice(i, 1);
        next.splice(i + d, 0, k);
        AM.setLayout({ list: next });
        draw('row-' + k + (d < 0 ? '-up' : '-down'));
      };
      const remove = (i) => {
        const next = list.slice();
        next.splice(i, 1);
        AM.setLayout({ list: next });
        draw('add');
      };
      const onlySettings = (k) => k === 'settings' && !tiles.includes('settings');

      const changeIcon = (key, name) => {
        const link = AM.parseLink(key);
        const fresh = AM.linkKey(link.label, link.url, name);
        AM.setLayout({ list: list.map((k) => (k === key ? fresh : k)), tiles: tiles.map((k) => (k === key ? fresh : k)) });
        draw('icon-' + fresh);
      };
      const rows = h('ol', { class: 'sgyr-qs-menu__list' }, list.map((key, i) => h('li', { class: 'sgyr-qs-menu__item' }, h('div', { class: 'sgyr-qs-menu__row' },
        key.startsWith('link:') ? h('button', {
          type: 'button',
          class: 'sgyr-qs-menu__icon',
          'data-k': 'icon-' + key,
          'aria-label': 'Change icon for ' + AM.labelFor(key),
          'aria-expanded': 'false',
          on: { click: (event) => {
            const li = event.currentTarget.closest('li');
            const open = li.querySelector('.sgyr-qs-icons');
            event.currentTarget.setAttribute('aria-expanded', String(!open));
            if (open) { open.remove(); return; }
            li.append(iconGrid(AM.parseLink(key).icon, (name) => changeIcon(key, name), 'Icon for ' + AM.labelFor(key)));
            const on = li.querySelector('.sgyr-qs-icons .is-on');
            if (on) on.focus();
          } }
        }, AM.glyph(AM.parseLink(key).icon, 16)) : null,
        h('span', { class: 'sgyr-qs-menu__label' }, AM.labelFor(key)),
        h('button', { type: 'button', class: 'sgyr-qs-menu__btn', 'data-k': 'row-' + key + '-up', 'aria-label': 'Move ' + AM.labelFor(key) + ' up', disabled: i === 0, on: { click: () => move(i, -1) } }, icon2('arrowLeft')),
        h('button', { type: 'button', class: 'sgyr-qs-menu__btn is-down', 'data-k': 'row-' + key + '-down', 'aria-label': 'Move ' + AM.labelFor(key) + ' down', disabled: i === list.length - 1, on: { click: () => move(i, 1) } }, icon2('arrowLeft')),
        h('button', { type: 'button', class: 'sgyr-qs-menu__btn', 'aria-label': 'Remove ' + AM.labelFor(key), title: onlySettings(key) ? 'Settings stays so you can always get back here' : 'Remove', disabled: onlySettings(key), on: { click: () => remove(i) } }, icon2('close'))))));

      const add = h('select', { class: 'sgyr-qs__select', 'aria-label': 'Add to the list', 'data-k': 'add' },
        h('option', { value: '' }, 'Add to the list…'),
        options(all.filter((e) => !list.includes(e.key)), ''));
      add.addEventListener('change', () => {
        if (!add.value) return;
        AM.setLayout({ list: list.concat(add.value) });
        draw('add');
      });

      const linkLabel = h('input', { type: 'text', class: 'sgyr-qs__input', placeholder: 'Label', 'aria-label': 'Link label', maxlength: '40' });
      const linkUrl = h('input', { type: 'url', class: 'sgyr-qs__input', placeholder: '/course/… or https://…', 'aria-label': 'Link address' });
      const linkMsg = h('span', { class: 'sgyr-qs__hint', 'aria-live': 'polite' });
      let linkIcon = 'link';
      const linkIcons = iconGrid(linkIcon, (name) => { linkIcon = name; }, 'Icon for the new link');
      const addLink = h('button', { type: 'button', class: 'sgyr-button sgyr-qs-menu__add', on: { click: () => {
        const label = linkLabel.value.trim();
        let url = linkUrl.value.trim();
        if (!label || !url) { linkMsg.textContent = 'Add a label and an address.'; return; }
        // "//host/…" and bare "host/…" are other sites: make them https.
        if (url.startsWith('//')) url = 'https:' + url;
        else if (!url.startsWith('/') && !/^https?:\/\//i.test(url)) url = 'https://' + url;
        url = AM.safeLinkUrl(url);
        if (!url) { linkMsg.textContent = 'That address doesn’t look right.'; return; }
        AM.setLayout({ list: list.concat(AM.linkKey(label, url, linkIcon)) });
        draw('add');
      } } }, 'Add link');

      body.replaceChildren(
        h('p', { class: 'sgyr-qs__label' }, 'Pinned tiles'),
        tilePickers,
        h('p', { class: 'sgyr-qs__label' }, 'Menu list'),
        rows,
        add,
        h('details', { class: 'sgyr-qs-menu__link' },
          h('summary', null, 'Add a custom link'),
          h('div', { class: 'sgyr-qs-menu__link-row' }, linkLabel, linkUrl, h('span', { class: 'sgyr-qs__label sgyr-qs-menu__sub' }, 'Icon'), linkIcons, addLink),
          linkMsg),
        h('button', { type: 'button', class: 'sgyr-qs__link sgyr-qs-menu__reset', on: { click: () => { AM.setLayout({ tiles: defaults.tiles, list: defaults.list }); draw(); } } }, 'Reset profile menu'));

      if (focusKey) {
        const target = focusKey.startsWith('tile-') ? body.querySelector('#sgyr-qs-' + focusKey) : body.querySelector('[data-k="' + CSS.escape(focusKey) + '"]');
        if (target && !target.disabled) target.focus({ preventScroll: true });
        else if (focusKey !== 'add') { const a = body.querySelector('[data-k="add"]'); if (a) a.focus({ preventScroll: true }); }
      }
    }
    draw();
    return wrap;
  }

  /** Compact PowerSchool (ps.wcasd.net) sync card inside More tab. */
  function powerschoolSection() {
    const PS = SGYR.powerschool;
    const status = h('p', { class: 'sgyr-qs__hint', role: 'status', 'aria-live': 'polite' });
    const syncBtn = h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost' }, 'Sync now');
    const openLink = h('a', {
      class: 'sgyr-button sgyr-button--ghost',
      href: PS ? PS.HOME_URL : 'https://ps.wcasd.net/guardian/home.html',
      target: '_blank',
      rel: 'noopener'
    }, 'Open PowerSchool', icon('external', { size: 13 }));

    async function paintStatus() {
      if (!PS) return;
      const data = await PS.load();
      status.textContent = data && data.courses && data.courses.length
        ? 'Synced ' + (data.activeTerm ? data.activeTerm + ' · ' : '') + data.courses.length + ' courses (' + PS.ageText(data.syncedAt) + ').'
        : 'Not synced yet. Sign in to ps.wcasd.net or press Sync now.';
    }

    if (PS) {
      paintStatus();
      syncBtn.addEventListener('click', async () => {
        syncBtn.disabled = true;
        syncBtn.textContent = 'Syncing…';
        const res = await PS.requestSync({ ask: true });
        syncBtn.disabled = false;
        syncBtn.textContent = 'Sync now';
        if (res.ok) await paintStatus();
        else status.textContent = res.reason === 'signed-out' ? 'Not signed in on ps.wcasd.net.' : res.reason === 'no-access' ? 'PowerSchool access wasn’t allowed.' : 'Could not reach ps.wcasd.net.';
      });
    }

    return card('PowerSchool',
      h('div', { class: 'sgyr-qs__switches' },
        toggle('sgyr-qs-ps', 'powerschoolSync', 'Use PowerSchool for grades', 'Optional · Official grades, assignments & What-if simulator from ps.wcasd.net')),
      status,
      h('div', { class: 'sgyr-qs-backup' }, syncBtn, openLink));
  }

  /** Save / restore your setup as a file (shared/settings.js exportBackup). */
  function backupSection() {
    const store = SGYR.settingsStore;
    const note = h('p', { class: 'sgyr-qs__hint sgyr-qs-backup__note', role: 'status', 'aria-live': 'polite' });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    const say = (text, bad) => { note.textContent = text; note.classList.toggle('is-bad', !!bad); };

    async function save() {
      const data = await store.exportBackup();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = h('a', { href: url, download: store.backupFileName(), hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      say('Saved to your downloads.');
    }

    file.addEventListener('change', async () => {
      const chosen = file.files && file.files[0];
      file.value = '';
      if (!chosen) return;
      if (chosen.size > 512 * 1024) { say('That file is too large to be a backup.', true); return; }
      try {
        const result = await store.importBackup(await chosen.text());
        if (SGYR.accountMenu && (result.tiles || result.list)) SGYR.accountMenu.setLayout({ tiles: result.tiles || undefined, list: result.list || undefined });
        say('Backup restored.');
      } catch (err) {
        say(err.message || 'Couldn’t restore that file.', true);
      }
    });

    const restore = h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost' }, 'Restore…');
    const confirm = h('div', { class: 'sgyr-qs-backup__confirm', hidden: true },
      h('span', null, 'Replace your current setup?'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => { confirm.hidden = true; restore.hidden = false; restore.focus(); } } }, 'Cancel'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary', on: { click: () => { confirm.hidden = true; restore.hidden = false; file.click(); } } }, 'Choose file'));
    restore.addEventListener('click', () => {
      restore.hidden = true;
      confirm.hidden = false;
      confirm.querySelector('button').focus();
    });

    return card('Backup',
      h('p', { class: 'sgyr-qs__hint' }, 'Save or restore settings, schedule, and menu layout.'),
      h('div', { class: 'sgyr-qs-backup' },
        h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost', on: { click: () => save().catch(() => say('Couldn’t save a backup.', true)) } }, icon('download', { size: 14 }), 'Save backup'),
        restore),
      confirm, file, note);
  }

  /** The settings view: { head, tabs, body, foot } elements, bound to the store. */
  function render(onBack, opts) {
    if (binding) binding.unsubscribe();
    const optionsObj = opts || {};
    const minimal = !!(SGYR.minimal && SGYR.minimal());
    const explicitTab = TABS.some((t) => t.id === optionsObj.tab) ? optionsObj.tab : null;
    let activeTab = explicitTab || lastTab || 'look';
    let userPicked = false;

    const head = h('div', { class: 'sgyr-qs__head' },
      h('button', { type: 'button', class: 'sgyr-icon-button sgyr-qs__back', 'aria-label': 'Back to menu', on: { click: onBack } }, icon('arrowLeft', { size: 18 })),
      h('h2', { id: 'sgyr-qs-title', class: 'sgyr-qs__title' }, 'Redesign settings'));

    const curSettings = SGYR.state.settings || {};
    const perfHint = h('p', { class: 'sgyr-qs__hint sgyr-qs__perf-hint' },
      perfHintText(curSettings.performance));
    const todayHint = h('p', { class: 'sgyr-qs__hint' },
      todayHintText(curSettings.todayMode));
    const todayExtras = h('div', { class: 'sgyr-qs__today-extras', hidden: curSettings.todayMode === 'off' },
      h('div', { class: 'sgyr-qs__switches' },
        toggle('sgyr-qs-today-btn', 'todayButton', 'Today button in the top bar'),
        toggle('sgyr-qs-today-open', 'todayOnOpen', 'Open Today when Schoology opens', 'Once per browser session')),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-qs-today__open', on: { click: () => SGYR.today && SGYR.today.open() } }, 'Open Today'));

    const panels = {
      look: [
        card('Theme',
          segmented('sgyr-qs-theme', 'theme', 'Theme', [['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['contrast', 'Contrast']]),
          h('fieldset', { class: 'sgyr-qs__group sgyr-only-minimal' },
            h('legend', { class: 'sgyr-qs__label' }, 'Accent color'),
            macAccents('sgyr-qs-mac')),
          h('fieldset', { class: 'sgyr-qs__group sgyr-not-minimal' },
            h('legend', { class: 'sgyr-qs__label' }, 'Design theme'),
            h('div', { class: 'sgyr-qs__designs' },
              DESIGN_THEMES.map(([value, label, vibe, accent, bg]) => h('label', { class: 'sgyr-qs__design', title: label + ' — ' + vibe },
                h('input', { type: 'radio', name: 'sgyr-qs-design', 'data-setting': 'designTheme', value, 'aria-label': label + ': ' + vibe, 'data-label': 'Design theme' }),
                h('span', { class: 'sgyr-qs__design-dot', style: '--swatch:' + accent + ';--bg-swatch:' + bg, 'aria-hidden': 'true' }),
                h('span', { class: 'sgyr-qs__design-text' },
                  h('span', { class: 'sgyr-qs__design-name' }, label),
                  h('span', { class: 'sgyr-qs__design-vibe' }, vibe)))))),
          (() => { const r = select('sgyr-qs-surface', 'surfaceStyle', 'Background', SURFACES); r.classList.add('sgyr-not-minimal'); return r; })()),
        card('Text',
          h('div', { class: 'sgyr-qs__row' },
            h('span', { id: 'sgyr-qs-size', class: 'sgyr-qs__label' }, 'Text size'),
            h('div', { class: 'sgyr-qs__stepper', 'data-stepper': 'textScale', role: 'group', 'aria-labelledby': 'sgyr-qs-size' },
              h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Smaller text' }, '−'),
              h('output', { 'data-stepper-value': true, 'aria-live': 'polite' }, '100%'),
              h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Larger text' }, '+'))),
          select('sgyr-qs-font', 'font', 'Font', [['standard', 'Standard'], ['readable', 'Readable'], ['dyslexic', 'Dyslexia-friendly']]),
          segmented('sgyr-qs-lh', 'lineHeight', 'Line spacing', [['standard', 'Normal'], ['relaxed', 'Relaxed'], ['loose', 'Loose']]),
          select('sgyr-qs-width', 'readingWidth', 'Text width', [['narrow', 'Narrow'], ['standard', 'Standard'], ['wide', 'Wide'], ['full', 'Full']]))
      ],
      layout: [
        card('Pages',
          segmented('sgyr-qs-density', 'density', 'Density', [['comfortable', 'Roomy'], ['standard', 'Standard'], ['compact', 'Compact']]),
          h('div', { class: 'sgyr-qs__switches' },
            toggle('sgyr-qs-wide', 'wideCourses', 'Full-width course pages', 'Course and assignment pages fill the window'),
            toggle('sgyr-qs-instant', 'instantPages', 'Instant pages', 'Show the last saved view while a page loads'))),
        card('Top bar',
          h('div', { class: 'sgyr-qs__switches' },
            toggle('sgyr-qs-hide-grades', 'hideHeaderGrades', 'Hide Grades', 'It stays in this menu'),
            toggle('sgyr-qs-hide-resources', 'hideHeaderResources', 'Hide Resources', 'It stays in this menu')))
      ],
      features: [
        minimal ? null : card('Today',
          segmented('sgyr-qs-today', 'todayMode', 'Show Today', [['off', 'Off'], ['separate', 'On its own'], ['home', 'Instead of Home']]),
          todayHint,
          todayExtras),
        card('Helpers',
          h('div', { class: 'sgyr-qs__switches' },
            toggle('sgyr-qs-notes-btn', 'notesButton', 'Quick Notes button', 'Floating button, bottom right (also Alt+Shift+N)'),
            toggle('sgyr-qs-tab-timer', 'tabTimer', 'Class timer in the tab', '“12m · Chemistry” during class'),
            minimal ? null : toggle('sgyr-qs-feed-alerts', 'feedAlerts', 'New post alerts', 'A pop-out when Recent Activity has new posts'),
            toggle('sgyr-qs-badge', 'toolbarBadge', 'Toolbar badge', 'Count of work due today on the extension button')),
          minimal ? null : segmented('sgyr-qs-popouts', 'popouts', 'Pop-outs', [['all', 'All'], ['important', 'Important'], ['off', 'Off']])),
        SGYR.powerschool && SGYR.powerschool.available() ? powerschoolSection() : null
      ].filter(Boolean),
      menu: [
        h('section', { class: 'sgyr-qs__card sgyr-qs-menu' },
          h('h3', { class: 'sgyr-qs__section-title' }, 'Profile menu'),
          SGYR.menuEditor ? SGYR.menuEditor.create({ compact: true }) : menuSection())
      ],
      more: [
        card('Performance',
          segmented('sgyr-qs-perf', 'performance', 'Mode', [['auto', 'Auto'], ['full', 'Full'], ['lite', 'Balanced'], ['minimal', 'Minimal']]),
          perfHint),
        card('Accessibility',
          h('div', { class: 'sgyr-qs__switches' },
            toggle('sgyr-qs-motion', 'reduceMotion', 'Reduce motion'),
            toggle('sgyr-qs-focus', 'enhancedFocus', 'Stronger focus outline'),
            toggle('sgyr-qs-keys', 'shortcutsEnabled', 'Keyboard shortcuts'))),
        backupSection(),
        card('About',
          h('div', { class: 'sgyr-qs__row' },
            h('span', { class: 'sgyr-qs__label' }, 'Release notes'),
            h('button', { type: 'button', class: 'sgyr-button sgyr-button--ghost sgyr-qs__about-btn', on: { click: openChangelog } }, 'What’s new', icon('arrowRight', { size: 14 }))))
      ]
    };

    const panelEls = {};
    const tabEls = {};

    const body = h('div', { class: 'sgyr-qs__body' },
      TABS.map((t) => {
        const el = h('div', {
          id: 'sgyr-qs-panel-' + t.id,
          class: 'sgyr-qs__panel',
          role: 'tabpanel',
          'aria-labelledby': 'sgyr-qs-tab-' + t.id,
          hidden: t.id !== activeTab
        }, panels[t.id]);
        panelEls[t.id] = el;
        return el;
      }),
      h('p', { class: 'sgyr-visually-hidden', role: 'status', 'data-status': true }));

    function selectTab(id, focusTab, persist = true) {
      if (!panelEls[id]) return;
      activeTab = id;
      lastTab = id;
      for (const t of TABS) {
        const on = t.id === id;
        tabEls[t.id].setAttribute('aria-selected', String(on));
        tabEls[t.id].tabIndex = on ? 0 : -1;
        panelEls[t.id].hidden = !on;
      }
      body.scrollTop = 0;
      if (focusTab) tabEls[id].focus({ preventScroll: true });
      if (typeof optionsObj.onResize === 'function') optionsObj.onResize();
      if (persist) {
        SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => SGYR.settingsStore.kv.set(UI_KEY, Object.assign({}, ui, { qsTab: id }))).catch(() => {});
      }
    }

    if (!explicitTab) {
      SGYR.settingsStore.kv.get(UI_KEY, {}).then((ui) => {
        if (userPicked || !ui || !ui.qsTab || !TABS.some((t) => t.id === ui.qsTab)) return;
        lastTab = ui.qsTab;
        if (ui.qsTab !== activeTab && tabEls[ui.qsTab] && tabEls[ui.qsTab].isConnected) {
          selectTab(ui.qsTab, false, false);
        }
      }).catch(() => {});
    }

    const tabBar = h('div', { class: 'sgyr-qs__tabs', role: 'tablist', 'aria-label': 'Settings sections' },
      TABS.map((t) => {
        const on = t.id === activeTab;
        const btn = h('button', {
          type: 'button',
          id: 'sgyr-qs-tab-' + t.id,
          class: 'sgyr-qs__tab',
          role: 'tab',
          'aria-selected': String(on),
          'aria-controls': 'sgyr-qs-panel-' + t.id,
          tabindex: on ? '0' : '-1',
          on: { click: () => { userPicked = true; selectTab(t.id, false); } }
        }, t.label);
        tabEls[t.id] = btn;
        return btn;
      }));

    tabBar.addEventListener('keydown', (event) => {
      const idx = TABS.findIndex((t) => t.id === activeTab);
      if (idx < 0) return;
      let next = -1;
      if (event.key === 'ArrowRight') next = (idx + 1) % TABS.length;
      else if (event.key === 'ArrowLeft') next = (idx - 1 + TABS.length) % TABS.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = TABS.length - 1;
      if (next < 0) return;
      event.preventDefault();
      userPicked = true;
      selectTab(TABS[next].id, true);
    });

    const foot = h('div', { class: 'sgyr-qs__foot' },
      h('button', { type: 'button', class: 'sgyr-qs__link', on: { click: () => SGYR.settingsStore.save({ enabled: false }) } }, 'Turn off redesign'),
      h('button', { type: 'button', class: 'sgyr-button sgyr-button--primary sgyr-qs__all', on: { click: openOptions } }, 'All settings', icon('arrowRight', { size: 14 })));

    const view = h('div', { class: 'sgyr-qs', role: 'group', 'aria-labelledby': 'sgyr-qs-title' }, head, tabBar, body, foot);
    binding = SGYR.settingsUI.bind(view, {
      onRender: (settings) => {
        perfHint.textContent = perfHintText(settings.performance);
        todayHint.textContent = todayHintText(settings.todayMode);
        const wasHidden = todayExtras.hidden;
        todayExtras.hidden = settings.todayMode === 'off';
        if (wasHidden !== todayExtras.hidden && typeof optionsObj.onResize === 'function') optionsObj.onResize();
      }
    });
    return view;
  }

  function openChangelog() {
    if (SGYR.allSettings) SGYR.allSettings.open('whats-new');
  }

  function openOptions() {
    if (SGYR.allSettings) SGYR.allSettings.open();
  }

  function open(tab) {
    if (SGYR.accountMenu) SGYR.accountMenu.open('settings', tab);
  }

  function close() {
    if (SGYR.accountMenu && SGYR.accountMenu.view() === 'settings') SGYR.accountMenu.close(false);
  }

  function start() {}

  function stop() {
    if (binding) binding.unsubscribe();
    binding = null;
  }

  SGYR.quickSettings = Object.freeze({ start, stop, open, close, render, openChangelog, openAll: openOptions, menuEditor: menuSection });
})();
