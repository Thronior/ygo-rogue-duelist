// Duelists picked by their pictures (Discord, Dec 10: "how do i know which duelist belong to which number here?"; the
// user: "make it a grid with names and images you can click on (and select multiple)"). For fields that hold a list of
// duelists (game duelists by id as text, this mod's by key): relics' "Never offered to", packs' "Only in these
// duelists' shops", the roster's hidden duelists, shop items. Used by schemas.js, pages/shop.js and deck-shop-editor.js.
import { el } from './form.js';
import { project } from './store.js';
import { assetURL } from './assets.js';
import { game } from './schemas.js';
import { gameURL } from './test-in-game.js';

// Every duelist a mod can name: {ref, name, picture, mod}.
// Tile.ref is the game duelist's id as text, or the mod duelist's key (what the mod files store). `opponents` also offers opponent-only mod duelists (playable: false).
export function duelistTiles({ opponents = false } = {}) {
  // Full URL of a game duelist picture, resolved against the game page the Mod Maker tests in (test-in-game.js); '' when unknown.
  const pic = sprite => {
    if (!sprite) return '';
    try {
      return new URL('assets/' + sprite, gameURL()).href;
    } catch {
      return '';
    }
  };
  const out = game.characters.map(c => ({ ref: String(c.id), name: c.name, picture: pic(c.sprite) }));
  for (const c of project.files['characters.json']?.add || [])
    if (c.key && (opponents || c.playable !== false))
      out.push({
        ref: c.key,
        name: c.name || c.key,
        picture: c.sprite ? assetURL('assets/' + c.sprite) || pic(c.sprite) : '',
        mod: true
      });
  return out;
}

// A field: obj[key] is the list of chosen refs (left out when empty). filter(tile) limits the duelists offered.
// Mod Maker form field (type 'custom', schemas.js style) editing obj[key] = array of refs as strings; imported by pages/shop.js, deck-shop-editor.js and schemas.js.
export function duelistsField({ key, label, empty = 'Nobody', hint, filter = () => true, changed = () => {} }) {
  return {
    key,
    type: 'custom',
    render: obj => {
      const wrap = el('div', { class: 'field wide duelist-field' }),
        tiles = duelistTiles().filter(filter);
      // The refs currently stored on the object, as a Set of strings.
      const chosen = () => new Set((obj[key] || []).map(String));
      const summary = el('small', { class: 'muted' }),
        grid = el('div', { class: 'duelist-grid' });
      // Writes the chosen set back in tile order; an empty list removes the key from the file entirely.
      const save = set => {
        const list = tiles.map(t => t.ref).filter(r => set.has(r));
        // Refs no longer known (a removed mod duelist) stay until taken out by hand.
        const unknown = (obj[key] || []).map(String).filter(r => !tiles.some(t => t.ref === r));
        const next = [...list, ...unknown];
        if (next.length) obj[key] = next;
        else delete obj[key];
        changed();
        draw();
      };
      function draw() {
        const on = chosen();
        summary.textContent = on.size
          ? `${on.size} chosen: ${tiles
              .filter(t => on.has(t.ref))
              .map(t => t.name)
              .join(', ')}`
          : empty;
        grid.replaceChildren(
          ...tiles.map(t => {
            const img = el('img', { alt: '', loading: 'lazy', decoding: 'async', src: t.picture });
            img.onerror = () => img.classList.add('no-pic');
            const b = el(
              'button',
              {
                type: 'button',
                class: 'duelist-tile' + (on.has(t.ref) ? ' on' : ''),
                'aria-pressed': String(on.has(t.ref)),
                title: `${t.name} (${t.mod ? 'key ' : 'ID '}${t.ref})`
              },
              img,
              el('span', { text: t.name }),
              el('small', { class: 'muted', text: t.mod ? 'this mod' : '#' + t.ref })
            );
            b.onclick = () => {
              const s = chosen();
              if (s.has(t.ref)) s.delete(t.ref);
              else s.add(t.ref);
              save(s);
            };
            return b;
          })
        );
      }
      draw();
      wrap.append(
        el(
          'div',
          { class: 'row duelist-head' },
          el('label', { text: label }),
          el(
            'button',
            { type: 'button', class: 'small', onclick: () => save(new Set(tiles.map(t => t.ref))) },
            el('span', { text: 'All' })
          ),
          el('button', { type: 'button', class: 'small', onclick: () => save(new Set()) }, el('span', { text: 'None' }))
        ),
        summary,
        grid
      );
      if (hint) wrap.append(el('small', { class: 'hint', text: hint }));
      return wrap;
    }
  };
}
