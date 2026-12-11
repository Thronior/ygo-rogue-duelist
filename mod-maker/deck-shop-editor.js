// Deck rules, pack and relic shop fields, and unlocks tied to achievements (game: mod_deck_rules.py, mod_shop.py,
// mod_unlocks.py; user 2026-12-09). schemas.js puts these fields on the Deck rules, Packs, Relics, Duelists and
// Achievements pages.
// Files and fields written: deck-rules.json {min, max, extra, copies, banlist, changes: [{every, if, add, set}],
// banlists: {<name>: {forbidden, limited, semi_limited: [card ids]}}} (read by mod_deck_rules.py); on packs.json rows
// price, cards_per_pack, slots [{from, count, rarity}], characters, unlock (mod_shop.py); on relics.json rows rarity,
// never_for, levels, level_up {when, every}, unlock; and "unlock" ({achievement} or {metric, target, description,
// name}) on packs, relics, duelists, loadouts and sleeves (mod_unlocks.py). Those names are what the game reads.
import { project } from './store.js';
import { el, form } from './form.js';
import { cardPicker } from './card-picker.js';
import { game } from './schemas.js';
import { loadoutOptions } from './pickers.js';
import { duelistsField } from './duelist-grid.js';
import { RARITIES as RARITY_NAMES } from './pack-pick.js';

// Marks the project changed (schemas.js hands in its function).
let changed = () => {};
export function setDeckShopChange(fn) {
  changed = fn;
}
// obj[key] as an object, created when missing.
const sub = (obj, key) => (obj[key] && typeof obj[key] === 'object' ? obj[key] : (obj[key] = {}));
// Deletes obj[key] when it is an empty object.
const prune = (obj, key) => {
  if (obj[key] && typeof obj[key] === 'object' && !Array.isArray(obj[key]) && !Object.keys(obj[key]).length)
    delete obj[key];
};
// [value, label] for every duelist: the game's by numeric id, this mod's by key.
const duelists = () => [
  ...game.characters.map(c => [String(c.id), `${c.name} (${c.id})`]),
  ...(project.files['characters.json']?.add || []).filter(c => c.key).map(c => [c.key, `${c.name || c.key} (this mod)`])
];

// ---- Unlocks tied to achievements (mod_unlocks.py) -----------------------------------------------------------------------
// The achievements an unlock can wait for: this mod's own, and a game duelist's unlock ("character:<id>").
// [value, label] for the "until an achievement" list; a game duelist's unlock is stored as "character:<id>" (the
// first two duelists are open from the start, so they are skipped).
export function achievementOptions() {
  // Only achievements with an ID: a link to a name would break as soon as the ID is typed (UX pass, Dec 10).
  const mine = (project.files['achievements.json']?.add || [])
    .filter(a => a.id)
    .map(a => [String(a.id), `${a.name || a.id} (this mod)`]);
  return [...mine, ...game.characters.slice(2).map(c => [`character:${c.id}`, `Unlock ${c.name}`])];
}
// A form field for "unlock": open from the start, when an achievement is done, or with its own condition (which makes an
// achievement of its own in the game, listed with the others).
export function unlockField(label = 'Locked until', key = 'unlock') {
  return {
    key,
    label,
    type: 'custom',
    render: (obj, rerender) => {
      const u = obj[key],
        mode = !u ? 'open' : u.achievement ? 'achievement' : 'condition';
      const pick = el(
        'select',
        { 'aria-label': label },
        el('option', { value: 'open', text: 'Open from the start' }),
        el('option', { value: 'achievement', text: 'Until an achievement is done' }),
        el('option', { value: 'condition', text: 'Until its own condition is met (makes a new achievement)' })
      );
      pick.value = mode;
      pick.onchange = () => {
        if (pick.value === 'open') delete obj[key];
        else if (pick.value === 'achievement') obj[key] = { achievement: achievementOptions()[0]?.[0] || '' };
        else obj[key] = { metric: 'mod:', target: 1, description: '' };
        changed();
        rerender();
      };
      const box = el('div', { class: 'field wide field-unlock' }, el('label', { text: label }), pick);
      if (mode === 'achievement') {
        const which = el(
          'select',
          { 'aria-label': 'Achievement' },
          ...achievementOptions().map(([v, t]) => el('option', { value: v, text: t }))
        );
        which.value = u.achievement;
        if (which.value !== u.achievement) {
          which.append(el('option', { value: u.achievement, text: u.achievement }));
          which.value = u.achievement;
        }
        which.onchange = () => {
          u.achievement = which.value;
          changed();
        };
        box.append(
          which,
          el('small', {
            class: 'hint',
            text: "Not offered (and shown locked with the achievement's text) until that achievement is done. Add achievements on the Achievements page."
          })
        );
      } else if (mode === 'condition') {
        box.append(
          form(
            [
              {
                key: 'metric',
                label: 'Counts',
                type: 'text',
                list: 'dl-metrics',
                hint: 'mod:<your counter>, won_as:<duelist>, or a game number (wins, runs...).'
              },
              { key: 'target', label: 'Target', type: 'number', min: 1 },
              { key: 'description', label: 'What the player must do (shown on the lock)', type: 'text', wide: true },
              { key: 'name', label: "Achievement name (empty: the thing's name)", type: 'text' }
            ],
            u,
            rerender
          ),
          el('small', {
            class: 'hint',
            text: 'The game adds an achievement for this condition; its reward says what it unlocks.'
          })
        );
      }
      return box;
    }
  };
}

// What each of this mod's achievements unlocks (shown on the Achievements page), from every "unlock" in the mod.
// Names of everything in this mod that waits for achievement `id` (a bare id, or "<kind>:<id>" ending in it).
export function unlocksOf(id) {
  const out = [],
    f = project.files,
    match = u => u?.achievement && (u.achievement === id || u.achievement.endsWith(':' + id));
  for (const p of f['packs.json']?.add || []) if (match(p.unlock)) out.push(`Pack ${p.name || p.id}`);
  for (const [k, p] of Object.entries(f['packs.json']?.change || {})) if (match(p?.unlock)) out.push(`Pack ${k}`);
  for (const r of f['relics.json']?.add || []) if (match(r.unlock)) out.push(`Relic ${r.name || r.key}`);
  for (const [k, r] of Object.entries(f['relics.json']?.change || {})) if (match(r?.unlock)) out.push(`Relic ${k}`);
  const chars = f['characters.json'] || {};
  for (const c of chars.add || []) {
    if (match(c.unlock)) out.push(`Duelist ${c.name || c.key}`);
    for (const l of c.loadouts || []) if (match(l.unlock)) out.push(`Loadout ${l.name}`);
  }
  for (const rows of Object.values(chars.loadouts || {}))
    for (const l of rows || []) if (match(l?.unlock)) out.push(`Loadout ${l.name}`);
  for (const s of f['sleeves.json']?.add || []) if (match(s.unlock)) out.push(`Sleeve ${s.name || s.id || s.key}`);
  return out;
}
// Read-only line on an achievement showing what it unlocks (computed by unlocksOf, never saved).
export const achievementUnlocksField = {
  key: '_unlocks',
  type: 'custom',
  render: a => {
    const list = unlocksOf(String(a.id || a.name || ''));
    return el(
      'div',
      { class: 'field wide' },
      el('label', { text: 'Unlocks' }),
      el('p', {
        class: list.length ? '' : 'muted',
        text: list.length
          ? list.join(', ')
          : "Nothing yet. Pick this achievement in a pack's, relic's, duelist's, loadout's or sleeve's \"Locked until\"."
      })
    );
  }
};

// ---- Deck rules (deck-rules.json) -----------------------------------------------------------------------------------------
// Names of this mod's banlists (keys starting with "_" are notes).
const banlistNames = () =>
  Object.keys(project.files['deck-rules.json']?.banlists || {}).filter(k => !k.startsWith('_'));
// Deck size fields shared by the start of a run (set), the "Set to" and "Add" parts of a change. Bounds follow the
// game's own limits (Main 1-60, Extra up to 15, copies 0 = no limit).
const SIZE_FIELDS = [
  { key: 'min', label: 'Main Deck minimum', type: 'number', min: 1, max: 60, placeholder: 'game: 20, 30, 40' },
  { key: 'max', label: 'Main Deck maximum', type: 'number', min: 1, max: 60, placeholder: '60' },
  { key: 'extra', label: 'Extra Deck at most', type: 'number', min: 0, max: 15, placeholder: '15' },
  { key: 'copies', label: 'Copies of a card (0: no limit)', type: 'number', min: 0, placeholder: '3' }
];
// A field choosing one of this mod's banlists by name.
const banlistSelect = (key, label) => ({
  key,
  label,
  type: 'select',
  empty: 'None (no list)',
  options: () => banlistNames().map(n => [n, n])
});
// How often a deck-rule change applies; '' (not stored) means once, when its "Only when" conditions hold.
const EVERY = [
  ['', 'Once (when "Only when" holds)'],
  ['duel', 'For every duel played'],
  ['boss', 'For every boss beaten'],
  ['level', 'For every Challenge Level'],
  ['loop', 'For every Endless loop']
];
// A "from / to" pair of boxes. Stored as one number when both match, or {min, max} (either may be missing).
const range = (key, label) => ({
  key,
  label,
  type: 'custom',
  narrow: true,
  render: obj => {
    const v = obj[key],
      a = el('input', {
        type: 'number',
        placeholder: 'from',
        value: v && typeof v === 'object' ? (v.min ?? '') : (v ?? '')
      }),
      b = el('input', {
        type: 'number',
        placeholder: 'to',
        value: v && typeof v === 'object' ? (v.max ?? '') : (v ?? '')
      });
    // Equal ends save one number, else {min, max} with the ends given; two empty boxes remove the key.
    const up = () => {
      const x = a.value === '' ? undefined : Number(a.value),
        y = b.value === '' ? undefined : Number(b.value);
      if (x === undefined && y === undefined) delete obj[key];
      else if (x === y) obj[key] = x;
      else obj[key] = { ...(x !== undefined ? { min: x } : {}), ...(y !== undefined ? { max: y } : {}) };
      changed();
    };
    a.oninput = up;
    b.oninput = up;
    return el('div', { class: 'field field-range' }, el('label', { text: label }), el('div', { class: 'row' }, a, b));
  }
});
// A custom field editing the sub-object obj[key] as a titled box of fields; the key is dropped again when it ends empty.
const group = (key, title, fields) => ({
  key,
  type: 'custom',
  render: (obj, rerender) => {
    const inner = sub(obj, key);
    const box = el(
      'fieldset',
      { class: 'list group' },
      el('div', { class: 'list-head' }, el('strong', { text: title })),
      form(fields, inner, rerender)
    );
    box.addEventListener('change', () => prune(obj, key));
    return box;
  }
});
// One change of the deck rules during a run: when it applies (every / if), what it adds to the numbers (add, e.g. +1
// or -1) and what it sets them to (set, with an optional banlist).
const STEP = [
  { key: 'every', label: 'How often', type: 'select', options: EVERY.slice(1), empty: EVERY[0][1] },
  group('if', 'Only when (empty: always)', [
    range('duel', 'Duel number (1-9)'),
    range('bosses', 'Bosses beaten'),
    range('challenge_level', 'Challenge Level'),
    range('loop', 'Endless loop'),
    { key: 'character', label: 'Duelist', type: 'select', options: duelists, rerender: true },
    { key: 'loadout', label: 'Loadout', type: 'select', numeric: true, options: o => loadoutOptions(o.character) }
  ]),
  group(
    'add',
    'Add (each time, with "How often")',
    SIZE_FIELDS.map(f => ({ ...f, min: undefined, placeholder: '+1 or -1' }))
  ),
  group('set', 'Set to', [...SIZE_FIELDS, banlistSelect('banlist', 'Banlist')])
];
// One-line summary of a change for the list.
const stepTitle = s => {
  const e = EVERY.find(x => x[0] === (s.every || ''))?.[1] || '',
    parts = [
      ...Object.entries(s.add || {}).map(([k, v]) => `${k} ${v >= 0 ? '+' : ''}${v}`),
      ...Object.entries(s.set || {}).map(([k, v]) => `${k} = ${v === '' ? 'none' : v}`)
    ];
  const d = s.if?.duel;
  return `${s.every ? e : 'Once'}${d !== undefined ? ` · duel ${typeof d === 'object' ? `${d.min ?? 1}-${d.max ?? 9}` : d}` : ''}${parts.length ? ' · ' + parts.join(', ') : ''}`;
};
// A banlist's cards, picked like a pack's (card-picker.js): Forbidden, Limited and Semi-Limited.
function banlistCards(list) {
  // A card is on at most one of the three lists: adding it to one takes it off the others.
  const zone = (key, label, short) => ({
    label,
    short,
    ids: () => (list[key] || []).map(Number).filter(Boolean),
    add: id => {
      for (const k of ['forbidden', 'limited', 'semi_limited']) {
        if (list[k]) {
          list[k] = list[k].filter(x => Number(x) !== id);
          if (!list[k].length) delete list[k];
        }
      }
      (list[key] ??= []).push(id);
    },
    remove: id => {
      list[key] = (list[key] || []).filter(x => Number(x) !== id);
      if (!list[key].length) delete list[key];
    }
  });
  const box = el(
    'div',
    { class: 'field wide' },
    el('label', { text: 'Cards on the list' }),
    el('small', {
      class: 'hint',
      text: 'Forbidden: 0 in the Deck. Limited: 1. Semi-Limited: 2. Cards treated as another card (Harpie Lady 1...) count as that card.'
    })
  );
  box.append(
    cardPicker({
      groups: [
        zone('forbidden', 'Forbidden', '0'),
        zone('limited', 'Limited', '1'),
        zone('semi_limited', 'Semi-Limited', '2')
      ],
      onChange: () => changed()
    })
  );
  return box;
}
// The Deck rules page definition (deck-rules.json); schemas.js lists it.
export const deckRulesEditor = {
  id: 'deckrules',
  title: 'Deck rules',
  icon: 'card',
  file: 'deck-rules.json',
  fields: [
    {
      key: '_about',
      type: 'custom',
      render: () =>
        el('p', {
          class: 'hint wide',
          text: "Deck size, copies and banlists for runs, and when they change. Empty fields keep the game's rules (minimum 20, then 30 and 40 after bosses; 60 cards at most; 15 in the Extra Deck; 3 copies). Relics still work on top: Collector's Burden +10, Deck Thinning -10, Singleton Pact 1 copy, Broken Limiter no copy limit (Forbidden cards stay forbidden). The deck editor shows the rules in force and marks listed cards."
        })
    },
    { type: 'section', label: 'From the start of a run', icon: 'card' },
    ...SIZE_FIELDS,
    banlistSelect('banlist', 'Banlist'),
    { type: 'section', label: 'Changes during the run', icon: 'rule' },
    {
      key: 'changes',
      label: 'Changes (in order)',
      type: 'list',
      itemLabel: 'Change',
      addLabel: 'Add a change',
      make: () => ({ every: 'duel', add: { min: 1 } }),
      fields: STEP,
      title: stepTitle,
      itemIcon: 'rule'
    },
    { type: 'section', label: 'Banlists', icon: 'card' },
    {
      key: 'banlists',
      label: 'Banlists',
      type: 'map',
      keyLabel: 'List name',
      newKey: 'my-list',
      addLabel: 'Add a banlist',
      title: () => '',
      fields: [{ key: '_cards', type: 'custom', render: l => banlistCards(l) }]
    }
  ]
};

// ---- Packs (packs.json) ----------------------------------------------------------------------------------------------------
// "Draws from" of a pack slot: 'common', 'rare', 'any' (any card of the pack) or a list of card ids (stored as an
// array, which is what the game treats as "these cards only").
const slotFrom = {
  key: 'from',
  label: 'Draws from',
  type: 'custom',
  render: (slot, rerender) => {
    const s = el(
      'select',
      { 'aria-label': 'Draws from' },
      ...[
        ['common', 'The common cards'],
        ['rare', 'The rare cards'],
        ['any', 'Any card of the pack'],
        ['list', 'These cards only']
      ].map(([v, t]) => el('option', { value: v, text: t }))
    );
    s.value = Array.isArray(slot.from) ? 'list' : slot.from || 'common';
    s.onchange = () => {
      slot.from = s.value === 'list' ? [] : s.value;
      changed();
      rerender();
    };
    const box = el('div', { class: 'field' }, el('label', { text: 'Draws from' }), s);
    if (Array.isArray(slot.from))
      box.append(
        cardPicker({
          groups: [
            {
              label: 'In this slot',
              short: '+',
              ids: () => slot.from.map(Number),
              add: id => {
                if (!slot.from.includes(id)) slot.from.push(id);
              },
              remove: id => {
                slot.from = slot.from.filter(x => Number(x) !== id);
              }
            }
          ],
          onChange: () => changed()
        })
      );
    return box;
  }
};
// Rarity weights of a slot, by rarity name (RARITY_NAMES from pack-pick.js); an empty box means any rarity.
const rarityOdds = {
  key: 'rarity',
  label: 'Rarity odds',
  type: 'custom',
  render: slot => {
    const box = el('div', { class: 'field wide' }, el('label', { text: 'Rarity odds (weights; empty: any rarity)' }));
    const row = el('div', { class: 'row wrap' });
    for (const name of RARITY_NAMES) {
      const i = el('input', {
        type: 'number',
        min: 0,
        step: 'any',
        placeholder: name,
        title: name,
        'aria-label': name,
        value: slot.rarity?.[name] ?? ''
      });
      i.oninput = () => {
        const r = slot.rarity || {};
        if (i.value === '') delete r[name];
        else r[name] = Number(i.value);
        if (Object.keys(r).length) slot.rarity = r;
        else delete slot.rarity;
        changed();
      };
      row.append(el('span', { class: 'stack' }, el('small', { text: name }), i));
    }
    box.append(
      row,
      el('small', {
        class: 'hint',
        text: "The rarity is picked first, then a card of that rarity (the pack's Common/Rare lists or your rarities)."
      })
    );
    return box;
  }
};
// Extra fields shown on a pack (price, size, slots, which duelists' shops sell it, unlock).
export const packShopFields = [
  { type: 'section', label: 'Shop and contents', icon: 'pack' },
  { key: 'price', label: 'Price (coins)', type: 'number', min: 0, placeholder: '35' },
  {
    key: 'cards_per_pack',
    label: 'Cards per pack',
    type: 'number',
    min: 1,
    max: 30,
    placeholder: '9',
    show: p => !p.slots?.length,
    hint: "1 from the rare cards, up to 3 Level 1-4 monsters, the rest commons, like the game's packs."
  },
  {
    key: 'slots',
    label: 'Slots (instead: what each part of the pack draws)',
    type: 'list',
    itemLabel: 'Slot',
    addLabel: 'Add a slot',
    make: () => ({ from: 'common', count: 1 }),
    fields: [slotFrom, { key: 'count', label: 'Cards', type: 'number', min: 1, max: 30 }, rarityOdds],
    title: s =>
      `${s.count || 1} × ${Array.isArray(s.from) ? 'chosen cards' : s.from || 'common'}${s.rarity ? ' · ' + Object.keys(s.rarity).join('/') : ''}`
  },
  duelistsField({
    key: 'characters',
    label: "Only in these duelists' shops",
    empty: 'Every duelist',
    changed: () => changed()
  }),
  unlockField('Locked until')
];

// ---- Relics (relics.json) --------------------------------------------------------------------------------------------------
// Extra fields shown on a relic for the shop. rarity is how rarely the shop offers it (uncommon half as often, rare a
// quarter, very_rare a tenth, legendary a twentieth); levels > 1 makes it buyable repeatedly; level_up adds a way to
// gain levels without buying.
export const relicShopFields = [
  { type: 'section', label: 'Shop', icon: 'odds' },
  {
    key: 'rarity',
    label: 'How often it is offered',
    type: 'select',
    empty: 'Normal',
    options: [
      ['uncommon', 'Uncommon (half as often)'],
      ['rare', 'Rare (a quarter)'],
      ['very_rare', 'Very rare (a tenth)'],
      ['legendary', 'Legendary (a twentieth)']
    ]
  },
  duelistsField({ key: 'never_for', label: 'Never offered to', empty: 'Nobody', changed: () => changed() }),
  unlockField('Locked until'),
  {
    key: 'levels',
    label: 'Levels (buy it again to level it up)',
    type: 'number',
    min: 2,
    max: 10,
    placeholder: '1: no levels',
    hint: "Each level adds the relic's effect once more; the shop offers it until its top level."
  },
  {
    key: 'level_up',
    label: 'Also levels up',
    type: 'custom',
    show: r => r.levels > 1,
    render: r => {
      const s = el(
        'select',
        { 'aria-label': 'Also levels up' },
        el('option', { value: '', text: 'Only when bought again' }),
        ...[
          ['duel_won', 'After winning duels'],
          ['boss_won', 'After beating bosses'],
          ['duel_lost', 'After losing duels']
        ].map(([v, t]) => el('option', { value: v, text: t }))
      );
      const n = el('input', { type: 'number', min: 1, value: r.level_up?.every ?? 1, 'aria-label': 'How many' });
      s.value = r.level_up?.when || '';
      // Writes level_up {when, every} (every at least 1), or removes it when no moment is picked.
      const up = () => {
        if (!s.value) delete r.level_up;
        else r.level_up = { when: s.value, every: Math.max(1, Number(n.value) || 1) };
        changed();
      };
      s.onchange = up;
      n.oninput = up;
      return el(
        'div',
        { class: 'field' },
        el('label', { text: 'Also levels up' }),
        el('div', { class: 'row' }, s, el('span', { text: 'every' }), n)
      );
    }
  }
];
