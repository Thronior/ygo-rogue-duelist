// Small pickers shared by the pages (user, 2026-12-07: pick duelists, loadouts and relics from dropdowns of names, never
// by typing an ID or key; signature cards picked like a deck). Used by schemas.js, test-duel.js, weights-editor.js,
// deck-shop-editor.js, pages/modes.js and pages/shop.js. Values they store: relic keys (mod keys, or the game's), duelist
// refs (game id as text, or the mod duelist's key), loadout index.
import { project } from './store.js';
import { el } from './form.js';
import { icon } from './icons.js';
import { cardPicker, allCards } from './card-picker.js';
import { game } from './schemas.js';

// ---- Relics -------------------------------------------------------------------------------------------------------------
// Every relic a mod can name: the game's (game-data.json) plus this mod's relics.json "add" entries ({key, name, mod, shadow, fused, ...}), by name.
export function relicList() {
  const mine = (project.files['relics.json']?.add || [])
    .filter(r => r.key)
    .map(r => ({
      key: r.key,
      name: r.name || r.key,
      mod: true,
      shadow: r.key.startsWith('cursed_'),
      fused: Array.isArray(r.fused_from)
    }));
  const out = [
    ...game.relics.map(r => ({ key: r.key, name: r.name, fused: !!r.fused, shadow: !!r.shadow, outside: !!r.outside })),
    ...mine
  ];
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
// A relic's name from its key (falls back to the key).
export const relicName = key => relicList().find(r => r.key === key)?.name || key;
// Normal, fused and shadow relics look different everywhere (user, 2026-12-07): a group per kind in dropdowns, a tinted
// chip and row. Shadow relics are known by their key ("cursed_"), like in the game.
// 'shadow' | 'fused' | 'normal'; a mod relic is shadow when its key starts with "cursed_" (the game's id prefix), fused when it has fused_from.
export const relicKind = r => (r?.shadow ? 'shadow' : r?.fused ? 'fused' : 'normal');
export const KIND_GROUP = { normal: 'Relics', fused: 'Fused relics', shadow: 'Shadow relics' };
// Kind of the relic with this key; unknown keys count as normal.
export const kindOfKey = key => relicKind(relicList().find(r => r.key === key));
// [[key, label, group]] for a dropdown with a group per kind (form.js makes optgroups of the third value).
export const relicOptions = (list = relicList()) =>
  list.map(r => [r.key, r.name + (r.mod ? ' (this mod)' : ''), KIND_GROUP[relicKind(r)]]);
// <option>s grouped by kind, normal relics first.
// Builds <option>/<optgroup> elements from [value, label, group] triples, groups in the order Relics, Fused, Shadow.
export function groupedOptions(opts) {
  const groups = new Map();
  for (const o of opts) {
    const g = o[2] || '';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(o);
  }
  const order = [...groups.keys()].sort(
    (a, b) => Object.values(KIND_GROUP).indexOf(a) - Object.values(KIND_GROUP).indexOf(b)
  );
  return order.flatMap(g => {
    const os = groups.get(g).map(([v, l]) => el('option', { value: String(v), text: l }));
    return g ? [el('optgroup', { label: g }, ...os)] : os;
  });
}
// A dropdown of relics by name; onPick(key) after a choice. exclude: keys not to list.
// `exclude`: keys not to list; `list`: relics to offer instead of all.
export function relicSelect(onPick, { exclude = [], label = 'Add a relic…', list = relicList() } = {}) {
  const skip = new Set(exclude);
  const s = el(
    'select',
    { class: 'add-select', 'aria-label': label },
    el('option', { value: '', text: '+ ' + label }),
    ...groupedOptions(relicOptions(list.filter(r => !skip.has(r.key))))
  );
  s.onchange = () => {
    if (s.value) onPick(s.value);
    s.value = '';
  };
  return s;
}
// Relic chips with a remove button each and a dropdown to add more. get() -> keys, set(keys).
export function relicChips(get, set, { empty = 'None', label, filter = null } = {}) {
  const box = el('div', { class: 'relic-chips' });
  const draw = () => {
    const list = get() || [];
    box.replaceChildren(
      el(
        'div',
        { class: 'chips-edit' },
        ...list.map(key =>
          el(
            'span',
            { class: 'chip kind-' + kindOfKey(key) },
            el('span', { text: relicName(key) }),
            el(
              'button',
              {
                type: 'button',
                class: 'icon-button',
                title: `Take ${relicName(key)} out`,
                onclick: () => {
                  set(list.filter(x => x !== key));
                  draw();
                }
              },
              icon('close')
            )
          )
        ),
        list.length ? null : el('span', { class: 'muted', text: empty })
      ),
      relicSelect(
        key => {
          set([...list, key]);
          draw();
        },
        { exclude: list, label, list: filter ? relicList().filter(filter) : relicList() }
      )
    );
  };
  draw();
  return box;
}

// ---- Duelists and loadouts --------------------------------------------------------------------------------------------
// Every duelist with its loadouts by name: the game's (id) and this mod's new ones (key).
// Each duelist with ref (game id as text, or mod key) and its loadout names. A duelist's loadouts are stored in the mod's characters.json: "loadouts" (by game id) for the game's duelists, "add" entries for new ones.
export function duelists() {
  const extra = project.files['characters.json']?.loadouts || {};
  const out = game.characters.map(c => ({
    ref: String(c.id),
    name: c.name,
    loadouts: [...(c.loadouts || ['Standard']), ...(extra[String(c.id)] || []).map(l => l.name || 'Loadout')]
  }));
  for (const c of project.files['characters.json']?.add || [])
    if (c.key && c.playable !== false)
      out.push({
        ref: c.key,
        name: (c.name || c.key) + ' (this mod)',
        loadouts: [c.loadout_name || 'Standard', ...(c.loadouts || []).map(l => l.name || 'Loadout')]
      });
  return out;
}
// [ref, name] options of every duelist (the game's and this mod's).
export const duelistOptions = () => duelists().map(d => [d.ref, d.name]);
// [[index, loadout name]]; falls back to four generic names when the duelist is unknown. The loadout is stored as its index.
export const loadoutOptions = ref =>
  (
    duelists().find(d => d.ref === String(ref))?.loadouts || ['Standard', 'Second loadout', 'Loadout 3', 'Loadout 4']
  ).map((n, i) => [i, n]);

// ---- Cards by name ------------------------------------------------------------------------------------------------------
// Signature cards are stored by name (the game's format); the picker works with ids.
// `get`/`set` read and write an array of card names; unknown names stay listed with a warning.
export function namePicker(
  get,
  set,
  { label = 'Signature cards', empty = 'No signature cards: add some from All cards.' } = {}
) {
  const cards = allCards(),
    byName = new Map();
  for (const c of cards.values()) if (!byName.has(c.name)) byName.set(c.name, c.id);
  // Up to 3 copies of a card, like the game's own lists (Kaiba's two Blue-Eyes; X0dia on Discord, Dec 11).
  const group = {
    label,
    short: '',
    copies: 3,
    ids: () => (get() || []).map(n => byName.get(n)).filter(x => x != null),
    add: id => {
      const n = cards.get(id)?.name;
      if (n) set([...(get() || []), n]);
    },
    remove: id => {
      const n = cards.get(id)?.name,
        l = [...(get() || [])],
        i = l.indexOf(n);
      if (i >= 0) l.splice(i, 1);
      set(l);
    }
  };
  const unknown = (get() || []).filter(n => !byName.has(n));
  return el(
    'div',
    {},
    cardPicker({ groups: [group], empty }),
    unknown.length ? el('p', { class: 'warning', text: `Unknown card names: ${unknown.join(', ')}` }) : null
  );
}
