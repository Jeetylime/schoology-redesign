/*
 * Redesign for Schoology — group icons.
 *
 * Every group gets an icon from the subject-icon library
 * (styles/subject-icons.css, dev/build-subject-icons.py):
 *   - automatically, from the group's name (DECA → briefcase, Library → book,
 *     Class of 2028 → graduation cap, Volleyball → ball, Drama → mask…),
 *   - or the one you pick in the Group icons window (kv 'sgyrGroupIcons',
 *     { groupId: iconId }), which wins.
 * get(id, title) is synchronous (custom choices are kept in memory and
 * follow storage changes from other tabs).
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.groupIcons) return;

  const { h, icon } = SGYR.dom;
  const KEY = 'sgyrGroupIcons';

  /** The library you can pick from: [iconId, name]. */
  const LIBRARY = [
    ['group', 'People'], ['sports', 'Sports'], ['ball', 'Ball'], ['trophy', 'Trophy'],
    ['music', 'Music'], ['mic', 'Microphone'], ['theater', 'Drama'], ['art', 'Art'],
    ['camera', 'Photo'], ['film', 'Film'], ['library', 'Library'], ['english-2', 'Reading'],
    ['study', 'Study'], ['learn', 'Idea'], ['graduation', 'Class'], ['planning', 'Planning'],
    ['business', 'Business'], ['computing', 'Code'], ['robot', 'Robotics'], ['cyber', 'Shield'],
    ['science', 'Science'], ['math', 'Math'], ['globe', 'Globe'], ['language', 'Languages'],
    ['history', 'School'], ['heart', 'Service'], ['star', 'Star'], ['megaphone', 'Announcements'],
    ['leaf', 'Environment'], ['gamepad', 'Gaming'], ['flag', 'Flag'], ['lunch', 'Food']
  ];
  const KNOWN = new Set(LIBRARY.map(([id]) => id));

  // Activity words first; then the course-subject words (courseNames.subjectOf).
  const AUTO = [
    ['ball', /volleyball|basketball|soccer|football|baseball|softball|lacrosse|tennis|hockey|golf|field hockey/],
    ['sports', /track|cross.?country|swim|wrestl|athlet|sport|intramural|cheer|dance|fitness|gym/],
    ['theater', /drama|theat|musical|play\b|thespian|improv/],
    ['mic', /choir|chorus|a cappella|vocal|singers|podcast|speech|debate|forensics team/],
    ['music', /band|orchestra|jazz|music|ensemble|marching/],
    ['camera', /photo|yearbook/],
    ['film', /film|video|broadcast|\btv\b|media|news|journal/],
    ['robot', /robot|engineer|stem\b|maker/],
    ['gamepad', /e-?sports|gaming|game/],
    ['globe', /model un|\bmun\b|international|global|world|travel|exchange/],
    ['heart', /service|volunteer|key club|interact|red cross|charity|kindness|best buddies|mentor/],
    ['star', /honor society|\bnhs\b|honors club|gifted|leadership/],
    ['megaphone', /student council|government|class officers|\bsga\b|announcement|spirit/],
    ['leaf', /environment|green|garden|ecology|sustainab|outdoor/],
    ['flag', /club\b/]
  ];

  let custom = {};
  let loaded = null;
  const listeners = new Set();

  function load() {
    if (!loaded) {
      loaded = SGYR.settingsStore.kv.get(KEY, {}).then((v) => { custom = v && typeof v === 'object' ? v : {}; }).catch(() => {});
      try {
        chrome.storage.onChanged.addListener((changes, area) => {
          if (area !== 'local' || !changes[KEY]) return;
          custom = changes[KEY].newValue || {};
          listeners.forEach((fn) => SGYR.safe('group icons', fn));
        });
      } catch (err) { /* context gone */ }
    }
    return loaded;
  }

  function auto(title) {
    const name = String(title || '').toLowerCase();
    for (const [id, re] of AUTO) if (re.test(name)) return id;
    const subject = SGYR.courseNames ? SGYR.courseNames.subjectOf(name, 'group') : 'group';
    return KNOWN.has(subject) ? subject : 'group';
  }

  /** The icon for a group: your pick, else the automatic one. */
  function get(id, title) {
    const mine = custom[String(id)];
    return mine && KNOWN.has(mine) ? mine : auto(title);
  }

  function isCustom(id) {
    return !!(custom[String(id)] && KNOWN.has(custom[String(id)]));
  }

  async function set(id, iconId) {
    await load();
    const next = Object.assign({}, custom);
    if (iconId && KNOWN.has(iconId)) next[String(id)] = iconId;
    else delete next[String(id)];
    custom = next;
    await SGYR.settingsStore.kv.set(KEY, next);
    listeners.forEach((fn) => SGYR.safe('group icons', fn));
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  /** Your groups: [{ id, title }] (Schoology's groups feed, else the saved directory). */
  async function groups() {
    try {
      const r = await fetch('/iapi2/site-navigation/groups', { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      const json = r.ok ? await r.json() : null;
      const list = json && json.data && json.data.groups;
      if (Array.isArray(list)) return list.filter((g) => g && g.nid && g.groupTitle).map((g) => ({ id: String(g.nid), title: String(g.groupTitle).trim() }));
    } catch (err) { /* offline: use the saved list */ }
    const dir = SGYR.destinations && SGYR.destinations.snapshot();
    return (dir && dir.groups ? dir.groups : []).map((g) => ({ id: String(g.id), title: g.title || g.name || 'Group' }));
  }

  const chip = (iconId, size) => h('span', { class: 'sgyr-subject-chip sgyr-gi__chip', 'data-sgyr-subject': iconId, style: size ? 'width:' + size + 'px;height:' + size + 'px' : null, 'aria-hidden': 'true' });

  /* Picker -------------------------------------------------------------------- */

  let dialog = null;
  let modal = null;
  let returnFocus = null;

  async function open() {
    if (!SGYR.state.active) return;
    await load();
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (SGYR.accountMenu) SGYR.accountMenu.close(false);
    if (SGYR.allSettings) SGYR.allSettings.close();
    const list = h('div', { class: 'sgyr-gi__list' }, h('p', { class: 'sgyr-gi__muted' }, 'Loading your groups…'));
    dialog = SGYR.dom.owned(h('dialog', { class: 'sgyr-gi', 'aria-labelledby': 'sgyr-gi-title' },
      h('div', { class: 'sgyr-gi__head' },
        h('div', null,
          h('h2', { id: 'sgyr-gi-title', class: 'sgyr-gi__title' }, 'Group icons'),
          h('p', { class: 'sgyr-gi__muted' }, 'Each group gets an icon from its name. Pick a different one for any group.')),
        h('button', { type: 'button', class: 'sgyr-gi__close', 'aria-label': 'Close', on: { click: close } }, icon('close', { size: 16 }))),
      list));
    document.body.append(dialog);
    modal = SGYR.dom.lightModal(dialog, close);
    modal.show();
    const mine = await groups();
    if (!dialog) return;
    paint(list, mine, null);
  }

  function paint(list, mine, openId) {
    if (!mine.length) { list.replaceChildren(h('p', { class: 'sgyr-gi__muted' }, 'You’re not in any groups.')); return; }
    list.replaceChildren(...mine.map((g) => {
      const current = get(g.id, g.title);
      const expanded = openId === g.id;
      const row = h('button', { type: 'button', class: 'sgyr-gi__row' + (expanded ? ' is-open' : ''), 'aria-expanded': String(expanded),
        on: { click: () => paint(list, mine, expanded ? null : g.id) } },
        chip(current, 32),
        h('span', { class: 'sgyr-gi__name' }, g.title),
        h('span', { class: 'sgyr-gi__tag' + (isCustom(g.id) ? ' is-custom' : '') }, isCustom(g.id) ? 'Custom' : 'Auto'),
        icon('chevronDown', { size: 14 }));
      if (!expanded) return h('div', { class: 'sgyr-gi__item' }, row);
      const grid = h('div', { class: 'sgyr-gi__grid', role: 'radiogroup', 'aria-label': 'Icon for ' + g.title },
        LIBRARY.map(([id, name]) => h('button', { type: 'button', role: 'radio', class: 'sgyr-gi__pick' + (id === current ? ' is-on' : ''), 'aria-checked': String(id === current), title: name,
          on: { click: async () => { await set(g.id, id === auto(g.title) ? null : id); paint(list, mine, g.id); } } },
        chip(id, 30), h('span', null, name))));
      const reset = isCustom(g.id)
        ? h('button', { type: 'button', class: 'sgyr-gi__reset', on: { click: async () => { await set(g.id, null); paint(list, mine, g.id); } } }, 'Use automatic (' + (LIBRARY.find(([id]) => id === auto(g.title)) || [, 'People'])[1] + ')')
        : null;
      return h('div', { class: 'sgyr-gi__item is-open' }, row, grid, reset);
    }));
    const focus = list.querySelector('.sgyr-gi__row.is-open') || list.querySelector('.sgyr-gi__row');
    if (focus) focus.focus({ preventScroll: true });
  }

  function close() {
    if (modal) modal.hide();
    if (dialog) dialog.remove();
    dialog = null;
    modal = null;
    if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
    returnFocus = null;
  }

  SGYR.groupIcons = Object.freeze({ LIBRARY, load, get, auto, set, isCustom, onChange, groups, open, close });
})();
