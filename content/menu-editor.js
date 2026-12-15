/*
 * Redesign for Schoology — profile menu editor.
 *
 * Used by Settings → Menu (in the profile menu) and All settings → Profile
 * menu. It looks like the menu it edits:
 *   Tiles  the four big buttons, drawn like the real tiles. Click one to
 *          pick what goes there from a searchable picker (picking one that
 *          is already a tile swaps the two).
 *   List   the rows under the tiles, drawn like the real rows. Drag to
 *          reorder (or use the arrow buttons), × to remove. Settings always
 *          stays so you can get back here.
 *   Add    the same picker, plus a Custom link tab (label, address, icon).
 * Saves through SGYR.accountMenu.setLayout(), so the menu and the live
 * preview update at once.
 */
(() => {
  'use strict';

  const SGYR = (globalThis.SGYR = globalThis.SGYR || {});
  if (SGYR.menuEditor) return;

  const { h, icon } = SGYR.dom;
  const GROUPS = [['Menu', 'Menu'], ['Pages', 'Pages'], ['Quick actions', 'Quick actions'], ['Courses', 'Your courses']];

  const norm = (text) => String(text || '').toLowerCase();

  function create(opts) {
    const AM = SGYR.accountMenu;
    const root = h('div', { class: 'sgyr-me' + (opts && opts.compact ? ' is-compact' : '') });
    if (!AM || !AM.layout) return root;

    let picking = null; // { kind: 'tile', index } | { kind: 'add', tab: 'items' | 'link' }
    let query = '';
    let dragKey = null;
    let shownSig = '';

    const entry = (key) => (AM.entry ? AM.entry(key) : null) || { label: AM.labelFor(key), icon: 'link', tone: 'slate' };

    function chip(e, size) {
      if (e && e.subject) return h('span', { class: 'sgyr-subject-chip sgyr-me__chip', 'data-sgyr-subject': e.subject, 'aria-hidden': 'true' });
      return h('span', { class: 'sgyr-am__icon sgyr-am__icon--' + ((e && e.tone) || 'slate') + ' sgyr-me__chip', 'aria-hidden': 'true' }, e && e.icon ? AM.glyph(e.icon, size || 16) : null);
    }

    function catalog() {
      const { tiles, list } = AM.layout();
      const all = AM.catalog();
      const known = new Set(all.map((e) => e.key));
      for (const k of tiles.concat(list)) if (!known.has(k)) all.push({ key: k, label: AM.labelFor(k), group: k.startsWith('course:') ? 'Courses' : 'Menu' });
      return all;
    }

    function save(next, focusKey) {
      AM.setLayout(next);
      render(focusKey);
    }

    /* Tiles ------------------------------------------------------------------ */

    function tilesBlock(tiles) {
      return h('div', { class: 'sgyr-me__tiles', role: 'list', 'aria-label': 'Tiles' }, tiles.map((key, i) => {
        const e = entry(key);
        const on = picking && picking.kind === 'tile' && picking.index === i;
        return h('div', { role: 'listitem' }, h('button', {
          type: 'button',
          class: 'sgyr-me__tile' + (on ? ' is-picking' : ''),
          'data-k': 'tile-' + i,
          'aria-expanded': String(!!on),
          'aria-label': 'Tile ' + (i + 1) + ': ' + e.label + '. Change',
          on: { click: () => { picking = on ? null : { kind: 'tile', index: i }; query = ''; render(on ? 'tile-' + i : 'search'); } }
        }, chip(e, 18), h('span', { class: 'sgyr-me__tile-label' }, e.label), h('span', { class: 'sgyr-me__tile-edit', 'aria-hidden': 'true' }, 'Change')));
      }));
    }

    /* List ------------------------------------------------------------------- */

    function listBlock(tiles, list) {
      const locked = (k) => k === 'settings' && !tiles.includes('settings');
      const move = (i, d) => {
        const next = list.slice();
        const [k] = next.splice(i, 1);
        next.splice(i + d, 0, k);
        save({ list: next }, 'row-' + k + (d < 0 ? '-up' : '-down'));
      };
      const ol = h('ol', { class: 'sgyr-me__list', 'aria-label': 'Menu list' }, list.map((key, i) => {
        const e = entry(key);
        const li = h('li', { class: 'sgyr-me__row', draggable: 'true', 'data-key': key },
          h('span', { class: 'sgyr-me__grip', 'aria-hidden': 'true', title: 'Drag to reorder' }, h('span'), h('span'), h('span')),
          chip(e, 14),
          h('span', { class: 'sgyr-me__row-label' }, e.label),
          h('span', { class: 'sgyr-me__row-actions' },
            h('button', { type: 'button', class: 'sgyr-me__icon-btn is-up', 'data-k': 'row-' + key + '-up', 'aria-label': 'Move ' + e.label + ' up', disabled: i === 0, on: { click: () => move(i, -1) } }, icon('chevronDown', { size: 14 })),
            h('button', { type: 'button', class: 'sgyr-me__icon-btn is-down', 'data-k': 'row-' + key + '-down', 'aria-label': 'Move ' + e.label + ' down', disabled: i === list.length - 1, on: { click: () => move(i, 1) } }, icon('chevronDown', { size: 14 })),
            locked(key)
              ? h('span', { class: 'sgyr-me__lock', title: 'Settings stays so you can always get back here' }, 'Always here')
              : h('button', { type: 'button', class: 'sgyr-me__icon-btn is-remove', 'aria-label': 'Remove ' + e.label, on: { click: () => { const next = list.slice(); next.splice(i, 1); save({ list: next }, 'add'); } } }, icon('close', { size: 13 }))));
        li.addEventListener('dragstart', (event) => {
          dragKey = key;
          li.classList.add('is-dragging');
          try { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', e.label); } catch (err) { /* old browser */ }
        });
        li.addEventListener('dragend', () => {
          dragKey = null;
          for (const el of ol.children) el.classList.remove('is-dragging', 'is-before', 'is-after');
        });
        li.addEventListener('dragover', (event) => {
          if (!dragKey || dragKey === key) return;
          event.preventDefault();
          const r = li.getBoundingClientRect();
          const after = event.clientY > r.top + r.height / 2;
          li.classList.toggle('is-after', after);
          li.classList.toggle('is-before', !after);
        });
        li.addEventListener('dragleave', () => li.classList.remove('is-before', 'is-after'));
        li.addEventListener('drop', (event) => {
          if (!dragKey || dragKey === key) return;
          event.preventDefault();
          const after = li.classList.contains('is-after');
          const next = list.filter((k) => k !== dragKey);
          const at = next.indexOf(key) + (after ? 1 : 0);
          next.splice(at, 0, dragKey);
          const moved = dragKey;
          dragKey = null;
          save({ list: next }, 'row-' + moved + '-up');
        });
        return li;
      }));
      return ol;
    }

    /* Picker ----------------------------------------------------------------- */

    function picker(tiles, list) {
      const forTile = picking.kind === 'tile';
      const title = forTile ? 'Choose tile ' + (picking.index + 1) : 'Add to the list';
      const search = h('input', { type: 'search', class: 'sgyr-me__search', placeholder: 'Search pages, actions and courses', 'aria-label': 'Search', 'data-k': 'search', value: query, autocomplete: 'off', spellcheck: 'false' });
      const close = () => { const back = forTile ? 'tile-' + picking.index : 'add'; picking = null; query = ''; render(back); };

      const grid = h('div', { class: 'sgyr-me__options' });
      const paintOptions = () => {
        const q = norm(query).trim();
        const items = catalog().filter((e) => (forTile ? true : !list.includes(e.key)) && (!q || norm(e.label + ' ' + e.group).includes(q)));
        const groups = GROUPS.map(([g, name]) => {
          const inGroup = items.filter((e) => e.group === g);
          if (!inGroup.length) return null;
          return h('div', { class: 'sgyr-me__group' },
            h('p', { class: 'sgyr-me__group-name' }, name),
            h('div', { class: 'sgyr-me__option-grid' }, inGroup.map((it) => {
              const e = entry(it.key);
              const current = forTile && tiles[picking.index] === it.key;
              const otherTile = forTile && !current && tiles.includes(it.key);
              return h('button', {
                type: 'button',
                class: 'sgyr-me__option' + (current ? ' is-current' : ''),
                'aria-label': it.label + (current ? ' (current)' : otherTile ? ' (swaps with tile ' + (tiles.indexOf(it.key) + 1) + ')' : ''),
                on: { click: () => choose(it.key) }
              }, chip(e, 15), h('span', { class: 'sgyr-me__option-label' }, it.label),
              current ? h('span', { class: 'sgyr-me__badge' }, icon('check', { size: 12 })) : otherTile ? h('span', { class: 'sgyr-me__badge is-swap' }, 'Swap') : null);
            })));
        }).filter(Boolean);
        grid.replaceChildren(...(groups.length ? groups : [h('p', { class: 'sgyr-me__empty' }, 'Nothing matches “' + query + '”.')]));
      };
      search.addEventListener('input', () => { query = search.value; paintOptions(); });
      search.addEventListener('keydown', (event) => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (search.value) { search.value = ''; query = ''; paintOptions(); } else close(); }
        if (event.key === 'Enter') { event.preventDefault(); const first = grid.querySelector('.sgyr-me__option'); if (first) first.click(); }
      });

      function choose(key) {
        if (forTile) {
          const next = tiles.slice();
          const at = next.indexOf(key);
          if (at >= 0) next[at] = next[picking.index];
          next[picking.index] = key;
          const back = 'tile-' + picking.index;
          picking = null;
          query = '';
          save({ tiles: next }, back);
        } else {
          picking = null;
          query = '';
          save({ list: list.concat(key) }, 'row-' + key + '-up');
        }
      }

      const tabs = forTile ? null : h('div', { class: 'sgyr-me__tabs', role: 'tablist' },
        ['items', 'link'].map((t) => h('button', { type: 'button', role: 'tab', class: 'sgyr-me__tab', 'aria-selected': String(picking.tab === t), on: { click: () => { picking.tab = t; render(t === 'link' ? 'link-label' : 'search'); } } }, t === 'items' ? 'Pages & actions' : 'Custom link')));

      const body = !forTile && picking.tab === 'link' ? linkForm(list, close) : h('div', { class: 'sgyr-me__picker-body' }, h('label', { class: 'sgyr-me__search-wrap' }, icon('search', { size: 14 }), SGYR.dom.fieldForm(search)), grid);
      if (forTile || picking.tab !== 'link') paintOptions();

      return h('div', { class: 'sgyr-me__picker', role: 'group', 'aria-label': title },
        h('div', { class: 'sgyr-me__picker-head' },
          h('strong', null, title),
          h('button', { type: 'button', class: 'sgyr-me__icon-btn', 'aria-label': 'Close', on: { click: close } }, icon('close', { size: 14 }))),
        tabs, body);
    }

    function linkForm(list, close) {
      let pickedIcon = 'link';
      const label = h('input', { type: 'text', class: 'sgyr-me__input', placeholder: 'Label, e.g. Google Drive', 'aria-label': 'Link label', maxlength: '40', 'data-k': 'link-label' });
      const url = h('input', { type: 'url', class: 'sgyr-me__input', placeholder: 'Address: /course/… or https://…', 'aria-label': 'Link address' });
      const msg = h('p', { class: 'sgyr-me__msg', 'aria-live': 'polite' });
      const icons = h('div', { class: 'sgyr-me__icons', role: 'radiogroup', 'aria-label': 'Icon' }, AM.LINK_ICONS.map((name) => {
        const b = h('button', { type: 'button', role: 'radio', class: 'sgyr-me__icon-pick' + (name === pickedIcon ? ' is-on' : ''), 'aria-checked': String(name === pickedIcon), 'aria-label': name, title: name,
          on: { click: () => { pickedIcon = name; for (const x of icons.children) { const on = x === b; x.classList.toggle('is-on', on); x.setAttribute('aria-checked', String(on)); } } } }, AM.glyph(name, 16));
        return b;
      }));
      const add = h('button', { type: 'button', class: 'sgyr-me__primary', on: { click: () => {
        const text = label.value.trim();
        let address = url.value.trim();
        if (!text || !address) { msg.textContent = 'Add a label and an address.'; return; }
        if (address.startsWith('//')) address = 'https:' + address;
        else if (!address.startsWith('/') && !/^https?:\/\//i.test(address)) address = 'https://' + address;
        address = AM.safeLinkUrl(address);
        if (!address) { msg.textContent = 'That address doesn’t look right.'; return; }
        const key = AM.linkKey(text, address, pickedIcon);
        picking = null;
        save({ list: list.concat(key) }, 'add');
      } } }, icon('link', { size: 14 }), 'Add link');
      return h('div', { class: 'sgyr-me__picker-body sgyr-me__link' }, SGYR.dom.fieldForm(label), SGYR.dom.fieldForm(url), h('p', { class: 'sgyr-me__group-name' }, 'Icon'), icons, h('div', { class: 'sgyr-me__link-foot' }, msg, h('button', { type: 'button', class: 'sgyr-me__ghost', on: { click: close } }, 'Cancel'), add));
    }

    /* Render ----------------------------------------------------------------- */

    function render(focusKey) {
      const { tiles, list, defaults } = AM.layout();
      shownSig = JSON.stringify([tiles, list]);
      const pick = picking ? picker(tiles, list) : null;
      root.replaceChildren(
        h('section', { class: 'sgyr-me__block' },
          h('div', { class: 'sgyr-me__head' }, h('h4', null, 'Tiles'), h('p', null, 'The four big buttons at the top. Click one to change it.')),
          tilesBlock(tiles),
          picking && picking.kind === 'tile' ? pick : null),
        h('section', { class: 'sgyr-me__block' },
          h('div', { class: 'sgyr-me__head' }, h('h4', null, 'List'), h('p', null, 'Rows under the tiles. Drag to reorder.')),
          listBlock(tiles, list),
          picking && picking.kind === 'add'
            ? pick
            : h('button', { type: 'button', class: 'sgyr-me__add', 'data-k': 'add', on: { click: () => { picking = { kind: 'add', tab: 'items' }; query = ''; render('search'); } } }, h('span', { class: 'sgyr-me__plus', 'aria-hidden': 'true' }, '+'), 'Add an item')),
        h('div', { class: 'sgyr-me__foot' },
          h('button', { type: 'button', class: 'sgyr-me__ghost', on: { click: () => { picking = null; save({ tiles: defaults.tiles, list: defaults.list }); } } }, 'Reset to default')));
      if (focusKey) {
        const target = root.querySelector('[data-k="' + CSS.escape(focusKey) + '"]');
        if (target && !target.disabled) target.focus({ preventScroll: true });
        else if (focusKey.startsWith('row-')) { const a = root.querySelector('[data-k="add"]'); if (a) a.focus({ preventScroll: true }); }
      }
    }

    // Changes made elsewhere (another tab, a backup restore) redraw it.
    const onStorage = (changes, area) => {
      if (!root.isConnected) { try { chrome.storage.onChanged.removeListener(onStorage); } catch (err) { /* gone */ } return; }
      if (area !== 'local' || !(changes.sgyrTiles || changes.sgyrMenuList)) return;
      const { tiles, list } = AM.layout();
      if (JSON.stringify([tiles, list]) !== shownSig && !root.contains(document.activeElement)) render();
    };
    try { chrome.storage.onChanged.addListener(onStorage); } catch (err) { /* context gone */ }

    render();
    return root;
  }

  SGYR.menuEditor = Object.freeze({ create });
})();
