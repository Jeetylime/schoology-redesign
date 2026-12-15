/*
 * Redesign for Schoology — All settings.
 *
 * One pop-up over Schoology for every setting (it replaces the extension's
 * old options page):
 *   - a sidebar with search and the sections,
 *   - the settings themselves, bound by shared/settings-ui.js (every change
 *     saves at once and applies live to the page behind),
 *   - a live preview: a mock of your profile menu (your real tiles and list)
 *     and of a course page, drawn with the redesign's own styles, so the
 *     theme, design, density and reading settings show as you change them.
 *
 * SGYR.allSettings.open(section?) opens it, e.g. open('whats-new').
 * Search matches labels, hints and keywords; "/" jumps to the search box and
 * Escape clears it (a second Escape closes).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.allSettings) return;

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

  let dialog = null;
  let modal = null;
  let binding = null;
  let searchInput = null;
  let mainEl = null;
  let navEl = null;
  let previewEl = null;
  let resultsEl = null;
  let returnFocus = null;
  let previewMode = 'menu';
  let spy = null;
  let stopStorage = null;
  let shortcutsPaint = null;
  let changelogLoaded = false;
  let ids = 0;

  const uid = (base) => 'sgyr-as-' + base + '-' + (++ids);
  const norm = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

  /* Controls ----------------------------------------------------------------- */

  /** One setting row: label + hint on the left, control on the right. */
  function row({ label, hint, control, keys, id, stack }) {
    return h('div', { class: 'sgyr-as__row' + (stack ? ' is-stacked' : ''), 'data-find': norm([label, hint, keys].join(' ')) },
      h('div', { class: 'sgyr-as__row-text' },
        id ? h('label', { class: 'sgyr-as__row-label', for: id }, label) : h('span', { class: 'sgyr-as__row-label' }, label),
        hint ? h('span', { class: 'sgyr-as__row-hint' }, hint) : null),
      h('div', { class: 'sgyr-as__row-control' }, control));
  }

  function switchRow(setting, label, hint, keys) {
    const id = uid(setting);
    return row({ label, hint, keys, id, control: h('input', { type: 'checkbox', role: 'switch', id, class: 'sgyr-as__switch', 'data-setting': setting, 'data-label': label }) });
  }

  function segRow(setting, label, options, hint, keys) {
    const name = uid(setting);
    return row({ label, hint, keys: [keys, options.map((o) => o[1]).join(' ')].join(' '), stack: options.length > 3,
      control: h('div', { class: 'sgyr-as__seg', role: 'radiogroup', 'aria-label': label },
        options.map(([value, text]) => h('label', { class: 'sgyr-as__seg-item' },
          h('input', { type: 'radio', name, value, 'data-setting': setting, 'data-label': label }),
          h('span', null, text)))) });
  }

  function selectRow(setting, label, options, hint, keys) {
    const id = uid(setting);
    return row({ label, hint, id, keys: [keys, options.map((o) => o[1]).join(' ')].join(' '),
      control: h('select', { id, class: 'sgyr-as__select', 'data-setting': setting, 'data-label': label },
        options.map(([value, text]) => h('option', { value }, text))) });
  }

  function button(text, onClick, kind, iconName) {
    return h('button', { type: 'button', class: 'sgyr-as__btn' + (kind ? ' sgyr-as__btn--' + kind : ''), on: { click: onClick } },
      iconName ? icon(iconName, { size: 14 }) : null, text);
  }

  /** A small heading inside a section's card. */
  function sub(title) {
    return h('div', { class: 'sgyr-as__sub' }, title);
  }

  // Older section names (links, the toolbar popup) → where they live now.
  const ALIAS = { reading: 'appearance', grades: 'school', performance: 'accessibility', backup: 'about', 'whats-new': 'about' };

  function note(text) {
    return h('p', { class: 'sgyr-as__note' }, text);
  }

  const notMinimal = (el) => { el.classList.add('sgyr-not-minimal'); return el; };

  function macAccents() {
    const name = uid('mac');
    const colors = SGYR.menubar ? SGYR.menubar.ACCENTS : [];
    return h('div', { class: 'sgyr-mac-accents', role: 'radiogroup', 'aria-label': 'Accent color' },
      colors.map(([value, label, color]) => h('label', { class: 'sgyr-mac-accent', title: label, style: '--dot:' + color },
        h('input', { type: 'radio', name, value, 'data-setting': 'macAccent', 'data-label': 'Accent color', 'aria-label': label }),
        h('span', { 'aria-hidden': 'true' }))));
  }

  /* Sections ----------------------------------------------------------------- */

  function appearance() {
    return [
      segRow('theme', 'Theme', [['system', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['contrast', 'High contrast']], 'Auto follows your device.', 'color scheme dark mode light mode night'),
      h('div', { class: 'sgyr-as__row sgyr-only-minimal', 'data-find': norm('accent color minimal mac blue purple pink red orange yellow green graphite') },
        h('div', { class: 'sgyr-as__row-text' },
          h('span', { class: 'sgyr-as__row-label' }, 'Accent color'),
          h('span', { class: 'sgyr-as__row-hint' }, 'Minimal mode uses the macOS system colors.')),
        h('div', { class: 'sgyr-as__row-control' }, macAccents())),
      h('div', { class: 'sgyr-as__row is-stacked sgyr-not-minimal', 'data-find': norm('Design theme style personality ' + DESIGN_THEMES.map((d) => d[1] + ' ' + d[2]).join(' ')) },
        h('div', { class: 'sgyr-as__row-text' },
          h('span', { class: 'sgyr-as__row-label' }, 'Design theme'),
          h('span', { class: 'sgyr-as__row-hint' }, 'Colors and personality together. Watch the preview.')),
        h('div', { class: 'sgyr-as__designs', role: 'radiogroup', 'aria-label': 'Design theme' },
          DESIGN_THEMES.map(([value, label, vibe, accent, bg]) => h('label', { class: 'sgyr-as__design', style: '--swatch:' + accent + ';--swatch-bg:' + bg },
            h('input', { type: 'radio', name: 'sgyr-as-design', value, 'data-setting': 'designTheme', 'data-label': 'Design theme', 'aria-label': label + ': ' + vibe }),
            h('span', { class: 'sgyr-as__design-art', 'aria-hidden': 'true' }, h('span'), h('span'), h('span')),
            h('span', { class: 'sgyr-as__design-name' }, label),
            h('span', { class: 'sgyr-as__design-vibe' }, vibe))))),
      notMinimal(selectRow('surfaceStyle', 'Background', [['default', 'Default'], ['neutral', 'Neutral gray'], ['warm', 'Warm'], ['slate', 'Slate blue'], ['midnight', 'Midnight (dark)'], ['black', 'True black (dark)']], 'The page background behind cards.', 'surface color')),
      h('p', { class: 'sgyr-as__note sgyr-only-minimal' }, 'Design themes and backgrounds are paused in Minimal mode. They come back when you switch to Full or Balanced.')
    ];
  }

  function reading() {
    const fontStatus = h('span', { class: 'sgyr-as__row-hint', 'data-font-status': '' });
    return [
      row({ label: 'Text size', hint: 'Scales the redesign’s text. Browser zoom still works on top.', keys: 'font size bigger smaller zoom scale',
        control: h('div', { class: 'sgyr-as__stepper', 'data-stepper': 'textScale', role: 'group', 'aria-label': 'Text size' },
          h('button', { type: 'button', 'data-step': '-1', 'aria-label': 'Smaller text' }, '−'),
          h('output', { 'data-stepper-value': '', 'aria-live': 'polite' }, '100%'),
          h('button', { type: 'button', 'data-step': '1', 'aria-label': 'Larger text' }, '+')) }),
      (() => {
        const r = selectRow('font', 'Font', [['standard', 'Standard'], ['readable', 'Readable (Atkinson Hyperlegible)'], ['dyslexic', 'Dyslexia-friendly (OpenDyslexic)']], null, 'typeface dyslexia');
        r.querySelector('.sgyr-as__row-text').append(fontStatus);
        return r;
      })(),
      segRow('lineHeight', 'Line spacing', [['standard', 'Normal'], ['relaxed', 'Relaxed'], ['loose', 'Loose']], null, 'line height leading'),
      segRow('letterSpacing', 'Letter spacing', [['normal', 'Normal'], ['wide', 'Wide'], ['wider', 'Widest']], 'Widest meets WCAG text spacing.', 'tracking'),
      selectRow('readingWidth', 'Text width', [['narrow', 'Narrow · about 60 characters'], ['standard', 'Standard · about 72'], ['wide', 'Wide · about 90'], ['full', 'Full width']], 'How wide paragraphs can get.', 'measure line length')
    ];
  }

  function layout() {
    return [
      segRow('density', 'Density', [['comfortable', 'Roomy'], ['standard', 'Standard'], ['compact', 'Compact']], 'Spacing in lists and cards.', 'spacing padding compact'),
      switchRow('wideCourses', 'Full-width course pages', 'Course, assignment and material pages fill the window.'),
      switchRow('instantPages', 'Instant pages', 'While a page loads, show how it looked last time: Home, courses, Grades, Calendar and more. Saved on this device only; turning this off deletes the copies.', 'snapshot cache fast saved copy instant course pages'),
      instantExplainer(),
      switchRow('responsiveNav', 'Responsive navigation', 'On narrow windows, the top links fold into a menu button.', 'mobile hamburger'),
      switchRow('hideHeaderGrades', 'Hide Grades in the header', 'Grades is still in your profile menu.'),
      switchRow('hideHeaderResources', 'Hide Resources in the header', 'Resources is still in your profile menu.')
    ];
  }

  function profileMenu() {
    const editor = SGYR.menuEditor ? SGYR.menuEditor.create() : null;
    return [
      editor ? h('div', { class: 'sgyr-as__embed', 'data-find': norm('profile menu tiles list pinned custom link reorder avatar add remove') }, editor) : note('Open the profile menu to edit it.')
    ];
  }

  /** "How instant pages work", under its switch. */
  function instantExplainer() {
    const li = (title, text) => h('li', null, h('strong', null, title), ' ', text);
    return h('details', { class: 'sgyr-as__explain', 'data-find': norm('how instant pages work course saved copy snapshot cache storage privacy delete') },
      h('summary', null, 'How instant pages work'),
      h('p', null, 'Schoology takes a second or more to send a page. Instead of a blank screen, the redesign shows you the page as it looked last time while the real one loads. It works on Home, your courses, assignments and materials, My Courses, Grades, Calendar, Messages, Groups and Resources.'),
      h('ol', null,
        li('Saving.', 'About two seconds after a page has finished loading, and only if you haven’t clicked, typed or scrolled yet, the redesign saves a copy of what’s on screen. Scripts, videos and embedded frames are left out, so a copy is small, usually 25 to 45 KB.'),
        li('Showing.', 'The next time you open that page, the saved copy appears straight away. It’s only a picture of the page: you can’t click or type in it, and screen readers skip it.'),
        li('Swapping.', 'As soon as Schoology’s real page is ready, it replaces the copy in the same frame, usually within a second. Anything new, like a just-posted assignment, appears then.'),
        li('When it’s skipped.', 'A copy isn’t used if your window is a different width, or your theme, design, font or text size changed since it was saved. You see the normal loading screen instead, so the copy never looks different from the real page.')),
      h('ul', null,
        li('Limits:', 'up to 24 pages and 5 MB in all, each kept for 3 days; the oldest is replaced first. An unchanged page isn’t saved again.'),
        li('Time-based bits', '(minutes left, the clock) show as they were when saved, for the moment before the real page arrives.'),
        li('Privacy:', 'copies stay in this browser only. They aren’t in backups and are never sent anywhere.'),
        li('Pop-outs:', '“Page saved on this device” when a copy is saved, and “Loaded instantly” when one is used.'),
        li('Turning it off', 'deletes every saved copy right away.')));
  }

  function features() {
    const minimal = SGYR.minimal && SGYR.minimal();
    return [
      minimal ? null : segRow('popouts', 'Pop-outs', [['all', 'All'], ['important', 'Important'], ['off', 'Off']], 'The small messages beside your avatar.', 'island toast notifications popup'),
      switchRow('desktopNotify', 'Desktop notifications', 'New Schoology notifications, messages, Recent Activity posts and pop-outs from background tabs, as notifications from Brave. Works while a Schoology tab is open.', 'desktop notifications notify alerts messages posts system'),
      switchRow('notifyAlerts', 'Desktop: notifications', 'New unread Schoology notifications.', 'desktop notifications alerts'),
      switchRow('notifyMessages', 'Desktop: messages', 'New replies from other people.', 'desktop notifications messages inbox'),
      switchRow('notifyPosts', 'Desktop: posts', 'New Recent Activity posts.', 'desktop notifications posts feed'),
      switchRow('notifyPopouts', 'Desktop: pop-outs', 'Pop-outs raised while their tab is in the background.', 'desktop notifications popouts'),
      minimal ? null : switchRow('feedAlerts', 'New posts in Recent Activity', 'A pop-out when teachers or groups post something you haven’t seen on Home yet. Click it to see just the new posts.', 'recent activity feed posts updates announcements notification alert'),
      switchRow('notesButton', 'Quick Notes button', 'Floating button, bottom right. Notes are also in the profile menu and Alt+Shift+N.', 'fab notes'),
      switchRow('tabTimer', 'Class timer in the tab title', 'During class the tab shows “12m · Chemistry”, so you can see it from any other tab.', 'tab title timer countdown class minutes left'),
      switchRow('toolbarBadge', 'Badge on the toolbar button', 'The extension’s button shows how much is due today or overdue. Desktop reminders are in that button’s menu (they need permission to show notifications).', 'toolbar badge count icon reminders notifications desktop alert')
    ].concat(minimal ? [] : today()).filter(Boolean);
  }

  function today() {
    return [
      segRow('todayMode', 'Show Today', [['off', 'Off'], ['separate', 'On its own'], ['home', 'Instead of Home']], 'Your widget dashboard: grades, due work, calendar and more.', 'dashboard widgets'),
      switchRow('todayButton', 'Today button in the top bar'),
      switchRow('todayOnOpen', 'Open Today when Schoology opens', 'Once per browser session.'),
      row({ label: 'Arrange widgets', hint: 'Open Today and press Edit to add, resize and arrange.', keys: 'widgets edit layout', control: button('Open Today', () => { close(); if (SGYR.today) SGYR.today.open(); }, 'ghost', 'sunrise') })
    ];
  }

  function grades() {
    const PS = SGYR.powerschool;
    const status = h('span', { class: 'sgyr-as__row-hint', role: 'status', 'aria-live': 'polite' }, 'Checking…');
    async function paint() {
      if (!PS) { status.textContent = 'Not available.'; return; }
      const data = await PS.load();
      status.textContent = data && data.courses && data.courses.length
        ? 'Synced ' + (data.activeTerm ? data.activeTerm + ' · ' : '') + data.courses.length + ' courses (' + PS.ageText(data.syncedAt) + ').'
        : 'Not synced yet. Sign in to ps.wcasd.net, then press Sync now.';
    }
    paint().catch(() => {});
    const sync = button('Sync now', async () => {
      if (!PS) return;
      sync.disabled = true;
      const res = await PS.requestSync({ ask: true });
      sync.disabled = false;
      if (res.ok) await paint();
      else status.textContent = res.reason === 'signed-out' ? 'Not signed in on ps.wcasd.net. Open PowerSchool, sign in, then try again.' : res.reason === 'no-access' ? 'PowerSchool access wasn’t allowed.' : 'Couldn’t reach ps.wcasd.net right now.';
    }, 'ghost', 'restore');
    const clear = button('Clear saved grades', async () => { if (PS) { await PS.clear(); await paint(); } }, 'ghost');
    return [
      switchRow('powerschoolSync', 'Use PowerSchool for grades', 'Official grades, assignments and the What-if simulator from ps.wcasd.net. Read-only, stays on this device.', 'powerschool ps sync official'),
      row({ label: 'Sync status', keys: 'powerschool sync now clear', control: h('div', { class: 'sgyr-as__actions' }, sync, h('a', { class: 'sgyr-as__btn sgyr-as__btn--ghost', href: PS ? PS.HOME_URL : 'https://ps.wcasd.net/guardian/home.html', target: '_blank', rel: 'noopener' }, 'Open PowerSchool', icon('external', { size: 13 })), clear) }),
      (() => { const r = h('div', { class: 'sgyr-as__status', 'data-find': 'powerschool status synced' }, status); return r; })()
    ];
  }

  function school() {
    const store = SGYR.settingsStore;
    const id = uid('school');
    const schools = Object.values(store.SCHOOLS);
    const community = schools.filter((s) => s.community);
    const select = h('select', { id, class: 'sgyr-as__select' },
      schools.filter((s) => !s.community).map((s) => h('option', { value: s.id }, s.name)),
      community.length ? h('optgroup', { label: 'Community schools' }, community.map((s) => h('option', { value: s.id }, s.name + (s.place ? ' · ' + s.place : '')))) : null,
      h('option', { value: 'other' }, 'My school isn’t listed'));
    const rotationId = uid('rotation');
    const rotation = rotationSelect(rotationId);
    rotation.addEventListener('change', () => { SGYR.schedule.setCycle(Number(rotation.value)).catch(() => {}); });
    const paint = (settings) => {
      select.value = (settings.schoolSchedule && settings.schoolSchedule.school) || 'rustin';
      rotation.value = String((settings.schoolSchedule && settings.schoolSchedule.cycle) || 1);
    };
    select.addEventListener('change', () => { SGYR.schedule.setSchool(select.value).catch(() => {}); });
    schoolPaint = paint;
    return [
      row({ label: 'School', hint: 'Bell times and the Day rotation for Now / Next, the Day badge and pop-outs.', id, keys: 'bell schedule rotation day', control: select }),
      row({ label: 'Day rotation', hint: 'Schools that rotate classes count Day 1, Day 2… Choose None if your classes are the same every day.', id: rotationId, keys: 'rotation cycle day a b block', control: rotation }),
      row({ label: 'School schedule', hint: 'Bell times, rotation and days off.', keys: 'bells periods day rotation', control: button('Edit schedule', () => { close(); if (SGYR.scheduleUI) SGYR.scheduleUI.open(); }, 'ghost', 'clock') }),
      row({ label: 'Share your school', hint: 'Submit your bell times and days off so classmates can pick your school.', keys: 'submit community school share add', control: button('Submit my school', () => { close(); if (SGYR.schoolSubmit) SGYR.schoolSubmit.open(); }, 'ghost', 'users') }),
      row({ label: 'Courses', hint: 'Hide courses and set period labels.', keys: 'hide course period label customize', control: button('Customize courses', () => { close(); if (SGYR.courseEditor) SGYR.courseEditor.open(); }, 'ghost', 'book') }),
      row({ label: 'Group icons', hint: 'Icons are picked from each group’s name. Choose your own from the library.', keys: 'group club team icon logo picture', control: button('Choose icons', () => { close(); if (SGYR.groupIcons) SGYR.groupIcons.open(); }, 'ghost', 'users') })
    ];
  }
  let schoolPaint = null;

  /** None, A/B (2 days) … 10 days. */
  function rotationSelect(id) {
    return h('select', { id, class: 'sgyr-as__select' },
      h('option', { value: '1' }, 'None'),
      h('option', { value: '2' }, '2 days (A/B)'),
      Array.from({ length: 8 }, (_, i) => h('option', { value: String(i + 3) }, (i + 3) + ' days')));
  }

  function accessibility() {
    return [
      switchRow('reduceMotion', 'Reduce motion', 'Turns off animations and smooth scrolling.', 'animation'),
      switchRow('enhancedFocus', 'Stronger focus outline', 'A thick, high-contrast ring around the focused control.', 'keyboard focus ring'),
      switchRow('highContrast', 'High contrast', 'Same as choosing High contrast as the theme.', 'contrast'),
      switchRow('shortcutsEnabled', 'Keyboard shortcuts', 'Turn every shortcut on or off. Edit them under Shortcuts.', 'hotkeys keys')
    ];
  }

  function performanceSection() {
    const store = SGYR.settingsStore;
    const nav = navigator;
    const brave = !!(nav.brave && typeof nav.brave.isBrave === 'function');
    const why = brave
      ? [/\bCrOS\b/.test(nav.userAgent) ? 'ChromeOS' : '', 'Brave hides its hardware details'].filter(Boolean).join(', ')
      : [/\bCrOS\b/.test(nav.userAgent) ? 'ChromeOS' : '', nav.hardwareConcurrency ? nav.hardwareConcurrency + ' CPU cores' : '', nav.deviceMemory ? nav.deviceMemory + ' GB memory' : ''].filter(Boolean).join(', ');
    return [
      segRow('performance', 'Mode', [['auto', 'Auto'], ['full', 'Full'], ['lite', 'Balanced'], ['minimal', 'Minimal']],
        'Auto on this device' + (why ? ' (' + why + ')' : '') + ' uses ' + (store.deviceIsLowEnd() ? 'Balanced' : 'Full') + '. Minimal is a small Mac-style workspace with a menu bar.',
        'speed lite chromebook fast effects blur'),
      h('ul', { class: 'sgyr-as__facts', 'data-find': norm('full balanced minimal effects chromebook keyboard') },
        h('li', null, h('strong', null, 'Full'), ' · every effect, Today and pop-outs.'),
        h('li', null, h('strong', null, 'Balanced'), ' · no blur, shadows or decorative animation. Built for school Chromebooks.'),
        h('li', null, h('strong', null, 'Minimal'), ' · a small, Mac-style workspace: a menu bar that controls all of Schoology, light or dark, and a system accent color. Today and pop-outs off.'))
    ];
  }

  function shortcuts() {
    const store = SGYR.settingsStore;
    const sc = store.shortcuts;
    const list = h('div', { class: 'sgyr-as__keys' });
    const message = h('p', { class: 'sgyr-as__note', role: 'status', 'aria-live': 'polite' });
    let recording = null;

    function keys(combo) {
      if (!combo) return h('span', { class: 'sgyr-as__muted' }, 'Not set');
      return h('span', { class: 'sgyr-as__kbds' }, sc.comboKeys(combo).map((k) => h('kbd', null, k)), h('span', { class: 'sgyr-visually-hidden' }, ' (' + sc.comboSpoken(combo) + ')'));
    }

    function paint(settings) {
      if (recording) return;
      list.replaceChildren(...store.SHORTCUT_ACTIONS.map((action) => {
        const combo = settings.shortcuts[action.id];
        const change = h('button', { type: 'button', class: 'sgyr-as__btn sgyr-as__btn--ghost', 'aria-label': 'Change shortcut for ' + action.label }, 'Change');
        change.addEventListener('click', () => record(action, change));
        return h('div', { class: 'sgyr-as__key-row', 'data-find': norm(action.label + ' shortcut ' + (combo ? sc.comboText(combo) : '')) },
          h('span', { class: 'sgyr-as__key-name' }, action.label),
          keys(combo),
          h('span', { class: 'sgyr-as__key-actions' }, change,
            combo ? h('button', { type: 'button', class: 'sgyr-as__btn sgyr-as__btn--ghost', 'aria-label': 'Remove shortcut for ' + action.label, on: { click: () => store.save({ shortcuts: { [action.id]: '' } }).then(() => { message.textContent = 'Removed the shortcut for ' + action.label + '.'; }) } }, 'Clear') : null));
      }));
    }

    function stop(btn) {
      if (!recording) return;
      btn.removeEventListener('keydown', recording.onKey, true);
      btn.removeEventListener('blur', recording.onBlur);
      recording = null;
      paint(binding ? binding.settings : store.defaults());
    }

    function record(action, btn) {
      if (recording) stop(recording.btn);
      btn.textContent = 'Press keys…';
      btn.setAttribute('aria-pressed', 'true');
      btn.classList.add('is-recording');
      message.textContent = 'Press the new shortcut for “' + action.label + '”, or Escape to cancel.';
      const onKey = async (event) => {
        if (event.key === 'Tab') return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') { stop(btn); message.textContent = 'Cancelled.'; return; }
        const combo = sc.eventToCombo(event);
        if (!combo) return;
        const problem = sc.comboProblem(combo);
        if (problem.level === 'error') { message.textContent = problem.message; return; }
        const settings = binding ? binding.settings : store.defaults();
        const owner = store.SHORTCUT_ACTIONS.find((a) => a.id !== action.id && settings.shortcuts[a.id] === combo);
        if (owner) { message.textContent = sc.comboText(combo) + ' is already used for “' + owner.label + '”.'; return; }
        stop(btn);
        await store.save({ shortcuts: { [action.id]: combo } });
        message.textContent = action.label + ': ' + sc.comboSpoken(combo) + '.' + (problem.level === 'warning' ? ' Note: ' + problem.message : '');
      };
      const onBlur = () => { if (recording && recording.btn === btn) { stop(btn); message.textContent = 'Recording stopped.'; } };
      recording = { btn, onKey, onBlur };
      btn.addEventListener('keydown', onKey, true);
      btn.addEventListener('blur', onBlur);
    }

    shortcutsPaint = paint;
    return [
      list,
      message,
      h('div', { class: 'sgyr-as__actions', 'data-find': 'restore default shortcuts' },
        button('Restore default shortcuts', async () => {
          const defaults = {};
          for (const action of store.SHORTCUT_ACTIONS) defaults[action.id] = action.defaultCombo;
          await store.save({ shortcuts: defaults });
          message.textContent = 'Default shortcuts restored.';
        }, 'ghost', 'restore'))
    ];
  }

  function backup() {
    const store = SGYR.settingsStore;
    const say = h('p', { class: 'sgyr-as__note', role: 'status', 'aria-live': 'polite' });
    const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true });
    file.addEventListener('change', async () => {
      const chosen = file.files && file.files[0];
      file.value = '';
      if (!chosen) return;
      if (chosen.size > 512 * 1024) { say.textContent = 'That file is too large to be a backup.'; return; }
      try {
        const result = await store.importBackup(await chosen.text());
        if (SGYR.accountMenu && (result.tiles || result.list)) SGYR.accountMenu.setLayout({ tiles: result.tiles || undefined, list: result.list || undefined });
        say.textContent = 'Backup restored.';
      } catch (err) {
        say.textContent = err.message || 'Couldn’t restore that file.';
      }
    });
    const save = async () => {
      const data = await store.exportBackup();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = h('a', { href: url, download: store.backupFileName(), hidden: true });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      say.textContent = 'Backup saved to your downloads.';
    };
    const confirmReset = h('div', { class: 'sgyr-as__confirm', hidden: true },
      h('span', null, 'Reset every setting to its default? Your schedule, courses and notes stay.'),
      button('Cancel', () => { confirmReset.hidden = true; resetBtn.hidden = false; resetBtn.focus(); }, 'ghost'),
      button('Reset', async () => { confirmReset.hidden = true; resetBtn.hidden = false; await store.reset(); say.textContent = 'Settings reset to defaults.'; }, 'danger'));
    const resetBtn = button('Reset settings', () => { resetBtn.hidden = true; confirmReset.hidden = false; confirmReset.querySelector('button').focus(); }, 'danger');
    const confirmRestore = h('div', { class: 'sgyr-as__confirm', hidden: true },
      h('span', null, 'Replace your current setup with a backup file?'),
      button('Cancel', () => { confirmRestore.hidden = true; restoreBtn.hidden = false; restoreBtn.focus(); }, 'ghost'),
      button('Choose file', () => { confirmRestore.hidden = true; restoreBtn.hidden = false; file.click(); }, 'primary'));
    const restoreBtn = button('Restore…', () => { restoreBtn.hidden = true; confirmRestore.hidden = false; confirmRestore.querySelector('button').focus(); }, 'ghost', 'restore');
    return [
      row({ label: 'Backup', hint: 'Settings, school schedule, courses and profile menu, as a file.', keys: 'export import save restore file', control: h('div', { class: 'sgyr-as__actions' }, button('Save backup', () => save().catch(() => { say.textContent = 'Couldn’t save a backup.'; }), 'ghost', 'download'), restoreBtn) }),
      confirmRestore,
      row({ label: 'Reset', hint: 'Back to the defaults. Your data stays.', keys: 'defaults factory', control: resetBtn }),
      confirmReset,
      switchRow('debug', 'Developer logging', 'Logs page detection and missing Schoology elements to the console.', 'debug console'),
      say, file
    ];
  }

  function whatsNew() {
    const body = h('div', { class: 'sgyr-as__changelog', 'data-find': 'whats new changelog release notes version updates' }, h('p', { class: 'sgyr-as__muted' }, 'Loading…'));
    let version = '';
    try { const m = chrome.runtime.getManifest(); version = m.version_name || m.version; } catch (err) { /* context gone */ }
    const mode = (id, label) => h('button', { type: 'button', class: 'sgyr-as__pv-tab', 'data-cl-mode': id, 'aria-pressed': String(changelogMode === id), on: { click: () => setChangelogMode(id) } }, label);
    return [
      h('div', { class: 'sgyr-as__cl-bar', 'data-find': 'whats new changelog release notes version topics all releases' },
        h('span', { class: 'sgyr-as__muted' }, 'You have version ' + version + '.'),
        h('div', { class: 'sgyr-as__pv-tabs sgyr-as__cl-modes', role: 'group', 'aria-label': 'Show release notes' }, mode('topics', 'By topic'), mode('all', 'All releases'))),
      body];
  }

  /** "**bold** and `code`" as <strong>/<code> (text nodes only). */
  function inline(text) {
    return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).filter(Boolean).map((part) => {
      if (/^\*\*/.test(part)) return h('strong', null, part.slice(2, -2));
      if (/^`/.test(part)) return h('code', null, part.slice(1, -1));
      return document.createTextNode(part.replace(/\*([^*]+)\*/g, '$1'));
    });
  }

  function renderRelease(target, lines) {
    let list = null;
    let item = null;
    let sub = null;
    for (const raw of lines) {
      const line = raw.trimEnd();
      if (/^### /.test(line)) { target.append(h('h4', null, line.slice(4))); list = null; item = null; sub = null; }
      else if (/^- /.test(line)) {
        if (!list) { list = h('ul'); target.append(list); }
        item = h('li', null, inline(line.slice(2)));
        list.append(item);
        sub = null;
      } else if (/^\s+- /.test(raw) && item) {
        if (!sub) { sub = h('ul'); item.append(sub); }
        sub.append(h('li', null, inline(line.trim().slice(2))));
      }
    }
  }

  /**
   * CHANGELOG.md → [{ title, summary, releases: [{ title, lines }] }].
   * Topic groups are "# " headings (with a one-line summary under them);
   * releases are "## " headings inside them, newest first.
   */
  function parseChangelog(text) {
    const groups = [];
    let group = null;
    let release = null;
    let first = true;
    for (const raw of text.split('\n')) {
      if (/^# /.test(raw)) {
        if (first) { first = false; continue; } // "# Changelog"
        group = { title: raw.slice(2).trim(), summary: '', releases: [] };
        groups.push(group);
        release = null;
      } else if (/^## /.test(raw)) {
        if (!group) { group = { title: 'Releases', summary: '', releases: [] }; groups.push(group); }
        release = { title: raw.slice(3).trim(), lines: [] };
        group.releases.push(release);
      } else if (release) {
        release.lines.push(raw);
      } else if (group && raw.trim() && !group.summary) {
        group.summary = raw.trim();
      }
    }
    return groups.filter((g) => g.releases.length);
  }

  const versionOf = (title) => (/(\d+\.\d+\.\d+)/.exec(title) || [])[1] || '';

  /** A release: open and drawn now, or collapsed and drawn when opened. */
  function releaseEl(rel, open) {
    if (open) {
      const latest = h('div', { class: 'sgyr-as__release is-latest' }, h('h3', null, rel.title));
      renderRelease(latest, rel.lines);
      return latest;
    }
    const details = h('details', { class: 'sgyr-as__release' }, h('summary', null, rel.title));
    details.addEventListener('toggle', () => { if (details.open && details.childElementCount === 1) renderRelease(details, rel.lines); });
    return details;
  }

  let changelogGroups = null;
  let changelogMode = 'topics';

  function paintChangelog() {
    const body = dialog && dialog.querySelector('.sgyr-as__changelog');
    if (!body || !changelogGroups) return;
    for (const b of dialog.querySelectorAll('[data-cl-mode]')) b.setAttribute('aria-pressed', String(b.dataset.clMode === changelogMode));
    if (changelogMode === 'all') {
      const all = changelogGroups.flatMap((g) => g.releases);
      body.replaceChildren(...all.map((rel, i) => releaseEl(rel, i === 0)));
      return;
    }
    body.replaceChildren(...changelogGroups.map((g, gi) => {
      const newest = versionOf(g.releases[0].title);
      const oldest = versionOf(g.releases[g.releases.length - 1].title);
      const range = !newest ? '' : !oldest ? 'up to ' + newest : oldest === newest ? newest : oldest + ' – ' + newest;
      const group = h('details', { class: 'sgyr-as__topic', open: gi === 0 },
        h('summary', { class: 'sgyr-as__topic-head' },
          h('span', { class: 'sgyr-as__topic-title' }, g.title),
          h('span', { class: 'sgyr-as__topic-meta' }, [range, g.releases.length + (g.releases.length === 1 ? ' release' : ' releases')].filter(Boolean).join(' · ')),
          g.summary ? h('span', { class: 'sgyr-as__topic-summary' }, g.summary) : null),
        h('div', { class: 'sgyr-as__topic-body' }));
      const fill = () => {
        const inner = group.querySelector('.sgyr-as__topic-body');
        if (inner.childElementCount) return;
        inner.append(...g.releases.map((rel, ri) => releaseEl(rel, gi === 0 && ri === 0)));
      };
      if (gi === 0) fill();
      group.addEventListener('toggle', () => { if (group.open) fill(); });
      return group;
    }));
  }

  async function loadChangelog() {
    if (changelogLoaded || !dialog) return;
    const body = dialog.querySelector('.sgyr-as__changelog');
    if (!body) return;
    changelogLoaded = true;
    let text = '';
    try { text = await chrome.runtime.sendMessage({ type: 'sgyr:changelog' }); } catch (err) { text = ''; }
    if (typeof text !== 'string' || !text) { body.replaceChildren(h('p', { class: 'sgyr-as__muted' }, 'Couldn’t load the release notes.')); changelogLoaded = false; return; }
    changelogGroups = parseChangelog(text);
    const ui = await SGYR.settingsStore.kv.get('sgyrUi', {}).catch(() => ({}));
    if (ui && (ui.changelogMode === 'all' || ui.changelogMode === 'topics')) changelogMode = ui.changelogMode;
    paintChangelog();
  }

  function setChangelogMode(mode) {
    if (mode === changelogMode) return;
    changelogMode = mode;
    paintChangelog();
    SGYR.settingsStore.kv.get('sgyrUi', {}).then((ui) => SGYR.settingsStore.kv.set('sgyrUi', Object.assign({}, ui, { changelogMode: mode }))).catch(() => {});
  }

  function about() {
    return [
      h('ul', { class: 'sgyr-as__facts', 'data-find': norm('privacy tracking data storage network fonts') },
        h('li', null, 'Runs only on Schoology (schoology.wcasd.net and *.schoology.com), never on tests, quizzes, exams or sign-in pages.'),
        h('li', null, 'Everything it saves stays in this browser. No analytics, no tracking, no outside servers.'),
        h('li', null, 'In the background it only reads your own Schoology pages, the same ones Schoology’s pages use.')),
      h('div', { class: 'sgyr-as__fonts', 'data-find': norm('font readable dyslexic atkinson opendyslexic install') },
        h('h4', null, 'Readable and dyslexia-friendly fonts'),
        h('p', null, 'Install Atkinson Hyperlegible or OpenDyslexic on your device, or add their .woff2 files to the extension’s assets/fonts folder. Both are free (SIL Open Font License). Without them, a similar font on your device is used.'))
    ];
  }

  const SECTIONS = [
    { id: 'appearance', title: 'Appearance', icon: 'sun', desc: 'Theme, colors and how text reads.', build: () => [...appearance(), sub('Text'), ...reading()] },
    { id: 'layout', title: 'Layout', icon: 'grid', desc: 'Density, course pages and the top bar.', build: layout },
    { id: 'features', title: 'Features', icon: 'sparkle', desc: 'Today, Quick Notes and pop-outs.', build: features },
    { id: 'menu', title: 'Profile menu', icon: 'user', desc: 'What’s in the menu under your avatar. The preview updates as you go.', build: profileMenu },
    { id: 'school', title: 'School', icon: 'calendar', desc: 'Bell schedule, courses, groups and grades.', build: () => [...school()].concat(SGYR.powerschool && SGYR.powerschool.available() ? [sub('Grades'), ...grades()] : []) },
    { id: 'accessibility', title: 'Accessibility & speed', icon: 'eye', desc: 'Motion, focus, contrast and how much the redesign does.', build: () => [...accessibility(), sub('Performance'), ...performanceSection()] },
    { id: 'shortcuts', title: 'Shortcuts', icon: 'keyboard', desc: 'Change any keyboard shortcut.', build: shortcuts },
    { id: 'about', title: 'About & data', icon: 'book', desc: 'What’s new, backups, privacy and fonts.', build: () => [sub('What’s new'), ...whatsNew(), sub('Backup & reset'), ...backup(), sub('Privacy & fonts'), ...about()] }
  ];

  /* Preview ------------------------------------------------------------------ */

  function chip(opts, size) {
    if (opts && opts.subject) return h('span', { class: 'sgyr-subject-chip sgyr-as-mock__sub', 'data-sgyr-subject': opts.subject, 'aria-hidden': 'true' });
    const AM = SGYR.accountMenu;
    return h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + ((opts && opts.tone) || 'slate') + ' sgyr-as-mock__icon' }, AM && opts && opts.icon ? AM.glyph(opts.icon, size || 16) : null);
  }

  // Like the real menu: "Due" is left out of the list while the top bar
  // shows what's due (content/account-menu.js).
  const barShowsDue = () => document.documentElement.getAttribute('data-sgyr-topbar') === 'on' && matchMedia('(min-width: 48em)').matches;

  function mockMenu() {
    const AM = SGYR.accountMenu;
    const who = AM && AM.profile ? AM.profile() : { name: '', avatar: '' };
    const name = who.name || 'You';
    const avatar = who.avatar ? h('img', { class: 'sgyr-as-mock__avatar', src: who.avatar, alt: '' }) : h('span', { class: 'sgyr-as-mock__avatar is-blank' }, name.charAt(0));
    const lay = AM && AM.layout ? AM.layout() : { tiles: [], list: [] };
    const entry = (key) => (AM && AM.entry ? AM.entry(key) : null) || { label: AM ? AM.labelFor(key) : key, icon: 'link', tone: 'slate' };
    return h('div', { class: 'sgyr-as-mock sgyr-as-mock--menu' },
      h('div', { class: 'sgyr-as-mock__bar' },
        h('span', { class: 'sgyr-as-mock__logo' }, 'Schoology'),
        h('span', { class: 'sgyr-as-mock__trigger' }, avatar.cloneNode(true), icon('chevronDown', { size: 12 }))),
      h('div', { class: 'sgyr-as-mock__panel' },
        h('div', { class: 'sgyr-as-mock__who' }, avatar, h('span', null, h('strong', null, name), h('span', null, 'View profile'))),
        h('div', { class: 'sgyr-as-mock__search' }, icon('search', { size: 13 }), 'Search Schoology', h('kbd', null, '⌘K')),
        h('div', { class: 'sgyr-as-mock__tiles' }, lay.tiles.map((key) => { const e = entry(key); return h('div', { class: 'sgyr-as-mock__tile' }, chip(e, 18), h('span', null, e.label)); })),
        h('div', { class: 'sgyr-as-mock__list' }, lay.list.filter((key) => !(key === 'due' && barShowsDue())).map((key) => {
          const e = entry(key);
          // Same trailing mark as the real menu: › opens a view, ↗ a new tab.
          const trail = e.keepOpen && key !== 'theme' ? icon('chevronRight', { size: 12 }) : e.newTab ? icon('external', { size: 12 }) : null;
          return h('div', { class: 'sgyr-as-mock__item' }, chip(e, 14), h('span', null, e.label), trail);
        }))));
  }

  function mockCourse() {
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    const course = dir && dir.courses && dir.courses[0];
    const title = course ? SGYR.courseNames.simplify(course.title).name : 'Computer Science A';
    const subject = course ? SGYR.courseNames.subjectForId(course.id, course.title) : 'computing';
    const folder = (name, tone) => h('div', { class: 'sgyr-as-mock__row' }, h('span', { class: 'sgyr-as-mock__folder', style: '--folder:' + tone }), h('span', null, name));
    return h('div', { class: 'sgyr-as-mock sgyr-as-mock--course' },
      h('div', { class: 'sgyr-as-mock__bar' },
        h('span', { class: 'sgyr-as-mock__logo' }, 'Schoology'),
        h('span', { class: 'sgyr-as-mock__nav' }, h('span', null, 'Courses'), h('span', null, 'Groups'), h('span', { class: 'sgyr-as-mock__day' }, 'Day 1'))),
      h('div', { class: 'sgyr-as-mock__card' },
        h('div', { class: 'sgyr-as-mock__course-head' },
          h('span', { class: 'sgyr-subject-chip sgyr-as-mock__tile-icon', 'data-sgyr-subject': subject, 'aria-hidden': 'true' }),
          h('span', null, h('strong', null, title), h('span', { class: 'sgyr-as-mock__chips' }, h('span', null, 'Period 3'), h('span', { class: 'is-live' }, 'In class now')))),
        h('div', { class: 'sgyr-as-mock__filter' }, icon('search', { size: 12 }), 'Filter materials…'),
        folder('Unit 3: Class Creation', '#3b82f6'),
        folder('AP Exam Information', '#3b82f6'),
        folder('Past Work', '#9ca3af'),
        h('p', { class: 'sgyr-as-mock__text' }, 'Read chapter 4 before Friday. Bring your laptop charged — we’ll start the lab together and finish the write-up in class.'),
        h('div', { class: 'sgyr-as-mock__buttons' }, h('span', { class: 'sgyr-as-mock__btn is-primary' }, 'Submit'), h('span', { class: 'sgyr-as-mock__btn' }, 'Open'), h('span', { class: 'sgyr-as-mock__grade' }, '94%'))));
  }

  function paintPreview() {
    if (!previewEl) return;
    const stage = previewEl.querySelector('.sgyr-as__stage');
    if (!stage) return;
    stage.replaceChildren(previewMode === 'menu' ? mockMenu() : mockCourse());
    for (const b of previewEl.querySelectorAll('[data-preview]')) b.setAttribute('aria-pressed', String(b.dataset.preview === previewMode));
  }

  function previewPane() {
    const pick = (mode, label) => h('button', { type: 'button', class: 'sgyr-as__pv-tab', 'data-preview': mode, 'aria-pressed': String(mode === previewMode), on: { click: () => { previewMode = mode; paintPreview(); } } }, label);
    return h('aside', { class: 'sgyr-as__preview', 'aria-label': 'Live preview' },
      h('div', { class: 'sgyr-as__pv-head' },
        h('span', { class: 'sgyr-as__pv-title' }, h('span', { class: 'sgyr-as__live-dot', 'aria-hidden': 'true' }), 'Live preview'),
        h('div', { class: 'sgyr-as__pv-tabs' }, pick('menu', 'Profile menu'), pick('course', 'Course page'))),
      h('div', { class: 'sgyr-as__stage', 'aria-hidden': 'true' }),
      h('p', { class: 'sgyr-as__pv-foot' }, 'Changes save as you make them and apply to every Schoology tab.'));
  }

  /* Search ------------------------------------------------------------------- */

  function search(query) {
    const q = norm(query).trim();
    const tokens = q.split(/\s+/).filter(Boolean);
    let total = 0;
    for (const section of mainEl.querySelectorAll('.sgyr-as__section')) {
      const titleHit = tokens.length && tokens.every((t) => section.dataset.find.includes(t));
      let hits = 0;
      for (const item of section.querySelectorAll('[data-find]')) {
        const match = !tokens.length || titleHit || tokens.every((t) => item.dataset.find.includes(t));
        item.hidden = !match;
        if (match) hits += 1;
        mark(item, tokens);
      }
      section.hidden = !!tokens.length && !hits;
      const link = navEl.querySelector('[data-goto="' + section.dataset.section + '"]');
      if (link) {
        link.classList.toggle('is-dim', !!tokens.length && !hits);
        const count = link.querySelector('.sgyr-as__nav-count');
        count.textContent = tokens.length && hits ? String(hits) : '';
      }
      if (tokens.length) total += hits;
    }
    resultsEl.hidden = !tokens.length;
    resultsEl.textContent = tokens.length ? (total ? total + (total === 1 ? ' match' : ' matches') : 'No settings match “' + query.trim() + '”.') : '';
    mainEl.classList.toggle('is-searching', !!tokens.length);
    if (tokens.length) mainEl.scrollTop = 0;
  }

  /** Highlight the search words in a row's label. */
  function mark(item, tokens) {
    const label = item.querySelector(':scope > .sgyr-as__row-text > .sgyr-as__row-label, :scope > .sgyr-as__key-name');
    if (!label) return;
    if (!label.dataset.text) label.dataset.text = label.textContent;
    const text = label.dataset.text;
    if (!tokens.length) { if (label.childElementCount) label.textContent = text; return; }
    const lower = norm(text);
    const ranges = [];
    for (const t of tokens) {
      const at = lower.indexOf(t);
      if (at >= 0) ranges.push([at, at + t.length]);
    }
    if (!ranges.length) { label.textContent = text; return; }
    ranges.sort((a, b) => a[0] - b[0]);
    const parts = [];
    let pos = 0;
    for (const [a, b] of ranges) {
      if (a < pos) continue;
      if (a > pos) parts.push(document.createTextNode(text.slice(pos, a)));
      parts.push(h('mark', null, text.slice(a, b)));
      pos = b;
    }
    if (pos < text.length) parts.push(document.createTextNode(text.slice(pos)));
    label.replaceChildren(...parts);
  }

  /* Build -------------------------------------------------------------------- */

  function goto(id, smooth) {
    const target = mainEl && mainEl.querySelector('[data-section="' + id + '"]');
    if (!target) return;
    if (searchInput.value) { searchInput.value = ''; search(''); }
    const reduce = document.documentElement.getAttribute('data-sgyr-motion') === 'reduce' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    mainEl.scrollTo({ top: target.offsetTop - 12, behavior: smooth && !reduce ? 'smooth' : 'auto' });
    setActive(id);
    if (id === 'about') loadChangelog();
  }

  function setActive(id) {
    for (const link of navEl.querySelectorAll('[data-goto]')) {
      const on = link.dataset.goto === id;
      link.classList.toggle('is-active', on);
      if (on) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  }

  function build() {
    const sections = SECTIONS.filter((s) => !(s.skip && s.skip()));
    searchInput = h('input', { type: 'search', class: 'sgyr-as__search-input', placeholder: 'Search settings', 'aria-label': 'Search settings', autocomplete: 'off', spellcheck: 'false' });
    searchInput.addEventListener('input', () => search(searchInput.value));
    searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && searchInput.value) {
        event.preventDefault();
        event.stopPropagation();
        searchInput.value = '';
        search('');
      } else if (event.key === 'Enter') {
        event.preventDefault();
        const first = mainEl.querySelector('.sgyr-as__section:not([hidden]) [data-find]:not([hidden]) :is(input, select, button)');
        if (first) first.focus();
      }
    });

    navEl = h('nav', { class: 'sgyr-as__nav', 'aria-label': 'Settings sections' },
      sections.map((s) => h('button', { type: 'button', class: 'sgyr-as__nav-item', 'data-goto': s.id, on: { click: () => goto(s.id, true), mousedown: (event) => event.preventDefault() } },
        icon(s.icon, { size: 16 }), h('span', null, s.title), h('span', { class: 'sgyr-as__nav-count' }))));

    const enabledId = uid('enabled');
    const sidebar = h('div', { class: 'sgyr-as__side' },
      h('div', { class: 'sgyr-as__brand' },
        h('span', { class: 'sgyr-as__brand-mark', 'aria-hidden': 'true' }, icon('sliders', { size: 18 })),
        h('span', null, h('h2', { id: 'sgyr-as-title', class: 'sgyr-as__title' }, 'Settings'), h('span', { class: 'sgyr-as__subtitle' }, 'Redesign for Schoology'))),
      h('label', { class: 'sgyr-as__search' }, icon('search', { size: 15 }), SGYR.dom.fieldForm ? SGYR.dom.fieldForm(searchInput) : searchInput, h('kbd', { 'aria-hidden': 'true' }, '/')),
      navEl,
      h('label', { class: 'sgyr-as__master', for: enabledId },
        h('span', null, h('strong', null, 'Redesign'), h('span', null, 'Turn off to see original Schoology')),
        h('input', { type: 'checkbox', role: 'switch', id: enabledId, class: 'sgyr-as__switch', 'data-setting': 'enabled', 'data-label': 'Redesign' })));

    resultsEl = h('p', { class: 'sgyr-as__results', role: 'status', 'aria-live': 'polite', hidden: true });
    mainEl = h('div', { class: 'sgyr-as__main', tabindex: '-1' },
      resultsEl,
      sections.map((s) => h('section', { class: 'sgyr-as__section', 'data-section': s.id, 'data-find': norm(s.title + ' ' + s.desc), 'aria-labelledby': 'sgyr-as-h-' + s.id },
        h('header', { class: 'sgyr-as__section-head' },
          h('span', { class: 'sgyr-as__section-icon', 'aria-hidden': 'true' }, icon(s.icon, { size: 16 })),
          h('span', null, h('h3', { id: 'sgyr-as-h-' + s.id }, s.title), h('p', null, s.desc))),
        h('div', { class: 'sgyr-as__card' }, SGYR.safe('settings section ' + s.id, s.build) || []))),
      h('p', { class: 'sgyr-visually-hidden', 'data-status': '', role: 'status' }));

    previewEl = previewPane();

    dialog = SGYR.dom.owned(h('dialog', { id: 'sgyr-as', class: 'sgyr-as', 'aria-labelledby': 'sgyr-as-title' },
      h('button', { type: 'button', class: 'sgyr-as__close', 'aria-label': 'Close settings', on: { click: close } }, icon('close', { size: 18 })),
      sidebar, mainEl, previewEl));
    document.body.append(dialog);
    modal = SGYR.dom.lightModal(dialog, close);

    // "/" jumps to search (not while typing in a field).
    dialog.addEventListener('keydown', (event) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
      const t = event.target;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return;
      event.preventDefault();
      searchInput.focus();
    });

    // Scroll spy: the section nearest the top is active in the sidebar.
    spy = new IntersectionObserver((entries) => {
      if (mainEl.classList.contains('is-searching')) return;
      const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (seen.length) {
        setActive(seen[0].target.dataset.section);
        if (seen.some((e) => e.target.dataset.section === 'about')) loadChangelog();
      }
    }, { root: mainEl, rootMargin: '0px 0px -70% 0px' });
    for (const section of mainEl.querySelectorAll('.sgyr-as__section')) spy.observe(section);

    binding = SGYR.settingsUI.bind(dialog, {
      onRender: (settings) => {
        if (shortcutsPaint) shortcutsPaint(settings);
        if (schoolPaint) schoolPaint(settings);
        fontStatus(settings);
        paintPreview();
      }
    });

    // Profile menu edits (tiles / list) redraw the preview.
    const onStorage = (changes, area) => {
      if (area === 'local' && (changes.sgyrTiles || changes.sgyrMenuList)) paintPreview();
    };
    try { chrome.storage.onChanged.addListener(onStorage); } catch (err) { /* context gone */ }
    stopStorage = () => { try { chrome.storage.onChanged.removeListener(onStorage); } catch (err) { /* context gone */ } };
  }

  async function fontStatus(settings) {
    const el = dialog && dialog.querySelector('[data-font-status]');
    if (!el || !document.fonts) return;
    if (settings.font === 'standard') { el.textContent = ''; return; }
    const family = settings.font === 'readable' ? 'SGYR Readable' : 'SGYR Dyslexic';
    const name = settings.font === 'readable' ? 'Atkinson Hyperlegible' : 'OpenDyslexic';
    try {
      const faces = await document.fonts.load('16px "' + family + '"');
      el.textContent = faces.length ? name + ' is in use.' : name + ' isn’t installed, so a similar font is used. See Privacy & fonts.';
    } catch (err) { el.textContent = ''; }
  }

  /* Open / close ------------------------------------------------------------- */

  function open(section) {
    if (!SGYR.state.active) return;
    if (!dialog || !dialog.isConnected) build();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.palette) SGYR.palette.close();
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    if (!dialog.open) {
      modal.show();
      document.documentElement.setAttribute('data-sgyr-settings', 'open');
      paintPreview();
    }
    const wanted = ALIAS[section] || section;
    const target = SECTIONS.some((s) => s.id === wanted) ? wanted : null;
    requestAnimationFrame(() => {
      if (target) goto(target, false);
      else setActive((mainEl.querySelector('.sgyr-as__section') || { dataset: {} }).dataset.section);
      searchInput.focus({ preventScroll: true });
    });
  }

  function close() {
    if (!dialog || !dialog.open) return;
    modal.hide();
    document.documentElement.removeAttribute('data-sgyr-settings');
    if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  function stop() {
    close();
    if (binding) binding.unsubscribe();
    if (spy) spy.disconnect();
    if (stopStorage) stopStorage();
    binding = null;
    spy = null;
    stopStorage = null;
    shortcutsPaint = null;
    schoolPaint = null;
    changelogLoaded = false;
    changelogGroups = null;
    if (dialog) dialog.remove();
    dialog = null;
  }

  SGYR.allSettings = Object.freeze({ open, close, stop, isOpen: () => !!(dialog && dialog.open) });
})();
