// What each mod file holds, as forms (form.js), and how the pages are grouped. The names and rules follow
// docs/modding/MODDING.md in the game. Pictures, sounds and code sit on the thing they belong to.
// This is the biggest file of the Maker: every page (EDITORS near the end) declares the fields of one mod file, and the
// field `key`s ARE the names written into mod.json, cards/cards.json, packs.json, characters.json, relics.json,
// curses.json, weights.json, run.json, bosses.json, challenges.json, achievements.json, events.json, menus.json,
// ui/layout.json and the others. The game's mod loader (android/web/mod-*.js) and Python modules (mod_*.py) read those
// names, so never rename a key here. Field kinds (text, number, select, list, map, custom, ...) are drawn by form.js.
// Imported by app.js and nearly every editor module; it imports the editors, so keep new shared helpers out of cycles.
import { project, followKey, renameDeck, deckUsers } from './store.js';
import { el } from './form.js';
import { folderField } from './folders.js';
import { assetURL, moveAsset } from './assets.js';
import { cardPicker } from './card-picker.js';
import { cardPacksField, pickPacks, packPicture, RARITIES, rarityOption } from './pack-pick.js';
import { duelistsField } from './duelist-grid.js';
import { SHOP_PAGE, setShopChange } from './pages/shop.js';
import { icon } from './icons.js';
import {
  relicChips,
  duelistOptions,
  loadoutOptions,
  namePicker,
  relicList,
  relicOptions,
  relicKind
} from './pickers.js';
import { ask, toast as say } from './ui.js';
import { allArchetypes, archetypeCode, cardArchetypes, knownArchetype } from './archetypes.js';
import { weightsSections, setWeightsChange, categoryOptions } from './weights-editor.js';
import { cosmeticEditors, COSMETIC_PAGES } from './pages/cosmetics.js';
import { RANDOMIZER_PAGES, setRandomizerChange } from './randomizer-editor.js';
import { eventsPlus } from './pages/events-plus.js';
import { modesEditor, modeOptions } from './pages/modes.js';
import { starterDeckFields } from './pages/starter-decks.js';
import { updateFields } from './pages/mod-updates.js';
import {
  deckRulesEditor,
  packShopFields,
  relicShopFields,
  unlockField,
  achievementUnlocksField,
  setDeckShopChange
} from './deck-shop-editor.js';

// The game's exported data (cards, packs, relics, blocks, opponents...) that the pickers list; set by app.js at start.
export let game = null;
// Called by app.js once the game's data has loaded.
export function setGame(data) {
  game = data;
}
// The Blockly editors (blocks-editor.js), set by app.js: open(...) opens one, text(...) describes a block effect in words.
let openBlocksFn = () => {},
  relicBlockText = () => '';
export function setBlockEditor(open, text) {
  openBlocksFn = open;
  relicBlockText = text;
}
// Opens the block editor for a card or relic effect.
export const openBlocks = (...a) => openBlocksFn(...a);
// "Test in a duel" (test-duel.js), set by app.js.
let duelTestFn = () => {};
export function setDuelTester(fn) {
  duelTestFn = fn;
}
// Opens "Test in a duel" for subject ({card: id} or {relic: key}).
export const testDuelFor = subject => duelTestFn(subject);

// ---- Lists to choose from (the game's own plus what this mod adds) --------------------------------------------------
// Card type names the game and the mod format use (cards.json "type"); "Token" counts as a monster here.
export const MONSTER_TYPES = [
  'Normal Monster',
  'Effect Monster',
  'Flip Effect Monster',
  'Fusion Monster',
  'Ritual Monster',
  'Ritual Effect Monster',
  'Spirit Monster',
  'Toon Monster',
  'Union Effect Monster',
  'Gemini Monster',
  'Token'
];
export const CARD_TYPES = [...MONSTER_TYPES, 'Spell Card', 'Trap Card'];
// Monster Types (cards.json "race"); for Spells and Traps "race" holds the kind (SPELL_KINDS / TRAP_KINDS) instead.
export const RACES = [
  'Warrior',
  'Spellcaster',
  'Fairy',
  'Fiend',
  'Zombie',
  'Machine',
  'Aqua',
  'Pyro',
  'Rock',
  'Winged Beast',
  'Plant',
  'Insect',
  'Thunder',
  'Dragon',
  'Beast',
  'Beast-Warrior',
  'Dinosaur',
  'Fish',
  'Sea Serpent',
  'Reptile',
  'Psychic',
  'Divine-Beast',
  'Creator God',
  'Wyrm',
  'Cyberse',
  'Illusion'
];
export const ATTRIBUTES = ['DARK', 'LIGHT', 'EARTH', 'WATER', 'FIRE', 'WIND', 'DIVINE'];
const SPELL_KINDS = ['Normal', 'Quick-Play', 'Continuous', 'Equip', 'Field', 'Ritual'],
  TRAP_KINDS = ['Normal', 'Continuous', 'Counter'];
// Relic categories (relics.json "tag").
const TAGS = ['offense', 'healing', 'draw', 'economy', 'other'];
// Game screens a mod's menus, buttons and screen styles can name.
const SCREENS = [
  'title',
  'characters',
  'draft',
  'routes',
  'shop',
  'duel',
  'ending',
  'collection',
  'achievements',
  'settings',
  'gallery',
  'stats',
  'relics',
  'cosmetics',
  'tutorial'
];
// The mod's JSON file at `path`, or {}.
const mine = path => project.files[path] || {};
// [id, label] option lists for pickers: the game's entries plus this mod's own (labelled "this mod").
const packs = () => [
  ...game.packs.map(p => [p.id, `${p.name} (${p.id})`]),
  ...(mine('packs.json').add || []).filter(p => p.id).map(p => [p.id, `${p.name || p.id} (this mod)`])
];
const characters = () => [
  ...game.characters.map(c => [String(c.id), `${c.name} (${c.id})`]),
  ...(mine('characters.json').add || []).filter(c => c.key).map(c => [c.key, `${c.name || c.key} (this mod)`])
];
// Opponents: the game's, plus this mod's duelists that are opponents (characters.json add[] with "opponent").
const opponents = () => [
  ...game.opponents.map(c => [String(c.id), `${c.name} (${c.id})`]),
  ...(mine('characters.json').add || [])
    .filter(c => c.key && c.opponent)
    .map(c => [c.key, `${c.name || c.key} (this mod)`])
];
// (relic options come from pickers.js)
const relics = () => relicOptions();
// The mod's own menus (Menus page), to pick instead of typing a menu ID (UX pass, Dec 10).
const menuIds = () =>
  Object.entries(project.files['menus.json']?.menus || {}).map(([k, m]) => [k, m?.title ? `${m.title} (${k})` : k]);
// Opponent decks by name (data/decks/index.json keys): "Tea Gardner · Tier 1", grouped by tier; tutorial-N are the
// Opening Duel decks (main deck only).
// Decks the game reads by file name (Tier 4, WCT 2004...) are named from game.gameDecks: "Aknadin · Tier 2".
const gameDeckOf = key => (game.gameDecks || []).find(d => d.name === key || d.file === key);
// Readable name of a deck key ("Tea Gardner · Tier 1").
export const deckLabel = key => {
  let m = /^opponent-(\d+)-tier-(\d+)$/.exec(key);
  if (m) return `${game.opponents.find(o => String(o.id) === m[1])?.name || 'Opponent ' + m[1]} · Tier ${m[2]}`;
  m = /^tutorial-(\d+)$/.exec(key);
  if (m) return `Opening Duel deck ${m[1]}`;
  const d = gameDeckOf(key);
  return d ? `${d.opponent} · Tier ${d.tier}` : key;
};
// The heading a deck is listed under in a picker.
const deckGroup = key => {
  const m = /-tier-(\d+)$/.exec(key);
  if (m) return `Tier ${m[1]}`;
  if (/^tutorial-/.test(key)) return 'Opening Duel (first duel of a run)';
  const d = gameDeckOf(key);
  return d ? `Tier ${d.tier}` : 'Other decks';
};
// [key, label, group] for every game deck, ordered by tier then name.
const decks = () =>
  game.decks
    .map(k => [k, deckLabel(k), deckGroup(k)])
    .sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1], undefined, { numeric: true }));
// The Opening Duel picks 1 of these decks at random, so a card meant for it goes in all of them.
const openingDecks = () =>
  game.decks.filter(k => /^tutorial-\d+$/.test(k)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
// A button that adds a card to every Opening Duel deck (card.decks = [{deck, copies}]).
const openingField = {
  key: '_opening',
  type: 'custom',
  show: c => c.type !== 'Token',
  render: (card, rerender) => {
    const all = openingDecks(),
      have = new Set((card.decks || []).map(d => d.deck)),
      missing = all.filter(k => !have.has(k));
    return el(
      'div',
      { class: 'row' },
      el(
        'button',
        {
          type: 'button',
          class: 'add',
          disabled: !missing.length,
          onclick: () => {
            (card.decks ??= []).push(...missing.map(deck => ({ deck, copies: 1 })));
            changed();
            rerender();
          }
        },
        icon('plus'),
        el('span', {
          text: missing.length
            ? `Put it in every Opening Duel deck (${missing.length} more)`
            : 'In every Opening Duel deck'
        })
      ),
      el('small', { class: 'hint', text: `The first duel of a run uses 1 of ${all.length} decks at random.` })
    );
  }
};
// [kind, label] of the game's effect kinds a relic's "effect" can name.
const effectKinds = () => game.effectKinds.map(k => [k.kind, `${k.kind}${k.sample ? ' — ' + k.sample : ''}`]);
// effectKinds plus effects only game relics use.
const relicEffects = () => [
  ...effectKinds(),
  ...[...new Set(game.relics.map(r => r.effect).filter(e => e && !game.effectKinds.some(k => k.kind === e)))]
    .sort()
    .map(e => [e, `${e} (a game relic's effect)`])
];
// Text -> lowercase id with "-" between words ("file" when empty), for suggested file names.
const slug = t =>
  String(t || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'file';

// ---- Pictures and sounds on the things they belong to ---------------------------------------------------------------
// Paths "under assets/" (duelist portraits, achievement pictures) are stored without the "assets/" part.
// Paths "under assets/" (duelist portraits, achievement pictures) are stored without the "assets/" part, because
// the game adds it itself; toPath/toValue convert between the stored value and the file path.
const underAssets = {
  toPath: v => 'assets/' + String(v).replace(/^assets\//, ''),
  toValue: p => p.replace(/^assets\//, '')
};
// A sound picker field; new files are suggested under `folder`.
const sound = (key, label, folder = 'assets/sfx/') => ({
  key,
  label,
  type: 'asset',
  kind: 'audio',
  placeholder: folder + 'my-sound.mp3',
  suggest: (o, f) => folder + f.name
});
// A picture picker field; new files are suggested under `folder`.
const picture = (key, label, folder) => ({
  key,
  label,
  type: 'asset',
  kind: 'image',
  placeholder: folder + 'my-picture.png',
  suggest: (o, f) => folder + f.name
});
// Preview URL of a mod file path, or null.
export const thumbOf = path => (path ? assetURL(path) : null);

// ---- Shared field kinds ---------------------------------------------------------------------------------------------
// A number that adds, or {"set": n} / {"multiply": f}: the way run rules change LP, coins, hands (run.json do.*).
const amount = (key, label) => ({
  key,
  label,
  type: 'custom',
  render: obj => {
    const v = obj[key],
      how = v && typeof v === 'object' ? ('set' in v ? 'set' : 'multiply' in v ? 'multiply' : 'add') : 'add',
      n = v && typeof v === 'object' ? (v.set ?? v.multiply ?? v.add) : v;
    const select = el(
        'select',
        { 'aria-label': label + ': how' },
        ...['add', 'set', 'multiply'].map(h =>
          el('option', { value: h, text: { add: 'add', set: 'set to', multiply: 'multiply by' }[h] })
        )
      ),
      input = el('input', { type: 'number', step: 'any', value: n ?? '', 'aria-label': label });
    select.value = how;
    // "add" stores the plain number; "set" and "multiply" store {set: n} or {multiply: n}.
    const update = () => {
      const x = input.value === '' ? undefined : Number(input.value);
      if (x === undefined) delete obj[key];
      else obj[key] = select.value === 'add' ? x : { [select.value]: x };
      changed();
    };
    select.onchange = update;
    input.oninput = update;
    return el(
      'div',
      { class: 'field field-amount' },
      el('label', { text: label }),
      el('div', { class: 'row' }, select, input)
    );
  },
  narrow: true
});
// A number, or a range {"min", "max"}.
const range = (key, label, hint) => ({
  key,
  label,
  type: 'custom',
  narrow: true,
  render: obj => {
    const v = obj[key],
      min = el('input', {
        type: 'number',
        placeholder: 'from',
        value: v && typeof v === 'object' ? (v.min ?? '') : (v ?? '')
      }),
      max = el('input', {
        type: 'number',
        placeholder: 'to',
        value: v && typeof v === 'object' ? (v.max ?? '') : (v ?? '')
      });
    // Equal ends store one number; otherwise {min, max} with either one missing.
    const update = () => {
      const a = min.value === '' ? undefined : Number(min.value),
        b = max.value === '' ? undefined : Number(max.value);
      if (a === undefined && b === undefined) delete obj[key];
      else if (a === b) obj[key] = a;
      else obj[key] = { ...(a !== undefined ? { min: a } : {}), ...(b !== undefined ? { max: b } : {}) };
      changed();
    };
    min.oninput = update;
    max.oninput = update;
    return el(
      'div',
      { class: 'field field-range' },
      el('label', { text: label }),
      el('div', { class: 'row' }, min, max),
      hint ? el('small', { class: 'hint', text: hint }) : null
    );
  }
});
// A tick box whose state is read with on(obj) and stored with off(obj, checked).
const checkbox = (key, label, on, off) => ({
  key,
  label,
  type: 'custom',
  narrow: true,
  render: o => {
    const b = el('input', { type: 'checkbox' });
    b.checked = on(o);
    b.onchange = () => {
      off(o, b.checked);
      changed();
    };
    return el('div', { class: 'field field-inline' }, b, el('label', { text: label }));
  }
});
// Marks the project changed; onSchemaChange hands in the real function.
let changed = () => {};
// The archetypes a card is in besides those picked: what its name says, and which of them do not fit (EDOPro keeps 4).
function archetypeNote(c) {
  const all = cardArchetypes(c),
    named = all.filter(x => x.how === 'name' && !x.dropped),
    dropped = all.filter(x => x.dropped);
  const q = list => list.map(x => `"${x.name}"`).join(', ');
  return [
    named.length ? `By its name, also in ${q(named)}.` : '',
    dropped.length ? `Left out (4 at most): ${q(dropped)}.` : ''
  ]
    .filter(Boolean)
    .join(' ');
}
// "New archetype…": a name EDOPro does not have becomes the mod's own archetype, saved by name. Every card of the mod
// whose name holds it joins it, and relics and card effects can name it.
async function newArchetype() {
  const input = el('input', {
    type: 'text',
    placeholder: 'Shadow Knight',
    'aria-label': 'Archetype name',
    spellcheck: 'false'
  });
  queueMicrotask(() => input.focus());
  input.onkeydown = e => {
    if (e.key === 'Enter') input.closest('.modal')?.querySelector('.primary')?.click();
  };
  const ok = await ask({
    title: 'New archetype',
    text: [
      'Its name, as cards write it in quotes: cards whose name holds it are in it (Shadow Knight: "Shadow Knight Captain").',
      input
    ],
    buttons: [
      { label: 'Cancel', value: false },
      { label: 'Make it', value: true, kind: 'primary' }
    ]
  });
  const name = input.value.trim().replace(/^"|"$/g, '');
  if (!ok || !name) return null;
  if (knownArchetype(name)) return archetypeCode(name); // EDOPro has it already: that one
  return name;
}
// After a rename followed into other settings, say so once.
const followed = n => {
  if (n) say(`Also changed it in ${n} other place${n > 1 ? 's' : ''}.`);
};
// app.js calls this once; it also passes the function on to the editors that keep their own copy.
export function onSchemaChange(fn) {
  changed = fn;
  setWeightsChange(fn);
  setRandomizerChange(fn);
  setDeckShopChange(fn);
  setShopChange(fn);
}

// Rewards, more moments, in-duel events, more conditions, options, feats, boss intros and curses (pages/events-plus.js).
const PLUS = eventsPlus({
  el,
  range,
  amount,
  picture,
  sound,
  changed: () => changed(),
  project,
  game: () => game,
  packs,
  relics: () => relics(),
  group: (...a) => group(...a)
});
// The "Only when" conditions of run.json rules, bosses and events (all must hold): duelist, opponent, loadout (stored
// as a number), Challenge Level range, duel number, boss duel, relic owned, mode, chance, plus those from events-plus.js.
const CONDITIONS = [
  { key: 'character', label: 'Character', type: 'select', options: characters, rerender: true },
  { key: 'opponent', label: 'Opponent', type: 'select', options: opponents },
  // The picked duelist's own loadout names, as the weights rules show them (UX pass, Dec 10).
  { key: 'loadout', label: 'Loadout', type: 'select', numeric: true, options: o => loadoutOptions(o.character) },
  range('challenge_level', 'Challenge Level', 'Same number twice for one level.'),
  range('duel', 'Duel number (1-9)'),
  {
    key: 'boss',
    label: 'Boss duel',
    type: 'custom',
    narrow: true,
    render: obj => {
      const s = el(
        'select',
        {},
        el('option', { value: '', text: '—' }),
        el('option', { value: 'true', text: 'Only boss duels' }),
        el('option', { value: 'false', text: 'Never boss duels' })
      );
      s.value = obj.boss === undefined ? '' : String(obj.boss);
      s.onchange = () => {
        if (s.value === '') delete obj.boss;
        else obj.boss = s.value === 'true';
        changed();
      };
      return el('div', { class: 'field' }, el('label', { text: 'Boss duel' }), s);
    }
  },
  { key: 'relic', label: 'Only if the player owns this relic', type: 'select', options: relics },
  ...PLUS.conditions,
  { key: 'mode', label: 'Mode', type: 'select', options: modeOptions },
  { key: 'chance', label: 'Chance (0-1)', type: 'number', min: 0, max: 1, step: 0.05 }
];
// form.js's form(), set by app.js (avoids an import cycle).
let formOf = null;
export function setForm(f) {
  formOf = f;
}
// A custom field editing obj[key] (created when missing) as a titled box of fields from make(obj).
const group = (title, make, iconName) => (obj, rerender, key) => {
  const box = el('fieldset', { class: 'list group' }, el('div', { class: 'list-head' }, el('strong', { text: title })));
  obj[key] ??= {};
  box.append(formOf(make(obj), obj[key], rerender));
  return box;
};
// The shared "Only when" box (stored as the object's "if").
const ifFields = {
  key: 'if',
  label: 'Only when',
  type: 'custom',
  render: (obj, rerender) => group('Only when (empty: always)', () => CONDITIONS)(obj, rerender, 'if')
};

// [trigger, label] of the moments a run rule can fire at (run.json rules[].when).
const WHEN = [
  ['run_start', 'A run starts'],
  ['duel_start', 'A duel starts'],
  ['duel_won', 'A duel is won'],
  ['duel_lost', 'A duel is lost'],
  ['boss_won', 'A boss is beaten'],
  ['run_won', 'A run is won'],
  ['run_lost', 'A run is lost'],
  ...PLUS.moments
];
// Starting text of a new Lua / Python file the author creates for a rule or menu (not part of the format).
const RULE_LUA = () =>
  '-- Runs at the start of the duels this rule applies to.\n-- Player 0 is the player, 1 the opponent.\nDuel.Recover(0,500,REASON_EFFECT)\n';
// A free file name rules/rule-<n>.lua (or .py) in the mod.
const ruleLuaPath = () => {
  let n = 1;
  while (project.text[`rules/rule-${n}.lua`] != null) n++;
  return `rules/rule-${n}.lua`;
};
// A rule's own Python (do.python): apply(run, info) runs at the rule's trigger in the game (mod_hooks.py _code).
const RULE_INFO = {
  run_start: "info: {'when': 'run_start'}",
  duel_start: "info: 'duel', 'boss', 'opponent', and 'lp', 'enemy_lp', 'hand', 'enemy_hand' (change these)",
  duel_won: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  duel_lost: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  boss_won: "info: 'when', 'duel', 'boss', 'opponent', 'won'",
  run_won: "info: 'when', 'won', 'profile' (the save: achievements and unlocks read 'mod:<name>' keys)",
  run_lost: "info: 'when', 'won', 'profile'"
};
// A one-line example body for each trigger's Python template.
const RULE_PY_EXAMPLE = {
  run_start: "    run['gold'] += 10  # 10 more coins\n",
  duel_start: "    info['enemy_lp'] -= 500  # the opponent starts with 500 LP less\n",
  duel_won: "    run['gold'] += 5\n",
  duel_lost: "    run['lp'] = max(1, run['lp'] - 500)\n",
  boss_won: "    run['gold'] += 25\n",
  run_won: "    info['profile']['mod:my_wins'] = info['profile'].get('mod:my_wins', 0) + 1\n",
  run_lost: '    pass\n'
};
// The Python template text for a trigger: explains what run and info hold.
const rulePy = when => () =>
  `# Runs when this rule's trigger happens (after the fields above).\n# run: the run (run['lp'], run['gold'] = coins, run['artifacts'] = relic keys, run['pool'] = card IDs, run['round']...)\n# ${RULE_INFO[when] || 'info: what the trigger knows'}\ndef apply(run, info):\n${RULE_PY_EXAMPLE[when] || '    pass\n'}`;
// The first free rules/rule-<n>.py path for a new rule's Python file.
const rulePyPath = () => {
  let n = 1;
  while (project.text[`rules/rule-${n}.py`] != null) n++;
  return `rules/rule-${n}.py`;
};
// Starting text of a menu's JavaScript file.
const MENU_JS = () =>
  `// Runs each time this menu opens. root is the menu's box: add anything to it.\n// Also: close(), actions([...]) (the same actions as buttons), asset(path), toast(text), go(screen).\nexport default function({root, close, toast}) {\n  const button = document.createElement('button');\n  button.textContent = 'Say hello';\n  button.onclick = () => { toast('Hello from my mod!'); close(); };\n  root.append(button);\n}\n`;
// ---- Card lists picked like a deck (card-picker.js) -------------------------------------------------------------------
// A plain list (a new pack's "common"), or a change to a game list: {"+": [...], "-": [...]} (a changed pack) or two keys
// (a shop category's add_cards / remove_cards). The picker shows the result either way.
// A card-picker group over a plain list (get() reads it, set(list) writes it; undefined removes it).
const listGroup = (label, short, get, set) => ({
  label,
  short,
  ids: () => get() || [],
  add: id => {
    const l = [...(get() || [])];
    if (!l.includes(id)) l.push(id);
    set(l);
  },
  remove: id => {
    const l = (get() || []).filter(x => Number(x) !== id);
    set(l.length ? l : undefined);
  }
});
// A card-picker group over "the game's list plus/minus this mod's changes": get() -> {plus, minus}, set({plus, minus}).
// Adding a card the mod removed earlier undoes the removal, and removing a game card records it in minus.
export function diffGroup(label, short, base, get, set) {
  base = (base || []).map(Number);
  const read = () => {
    const d = get() || {};
    return { plus: (d.plus || []).map(Number), minus: (d.minus || []).map(Number) };
  };
  return {
    label,
    short,
    ids: () => {
      const d = read(),
        minus = new Set(d.minus);
      return [...base.filter(i => !minus.has(i)), ...d.plus.filter(i => !base.includes(i))];
    },
    add: id => {
      const d = read();
      if (d.minus.includes(id)) d.minus = d.minus.filter(x => x !== id);
      else if (!base.includes(id) && !d.plus.includes(id)) d.plus.push(id);
      set(d);
    },
    remove: id => {
      const d = read();
      if (d.plus.includes(id)) d.plus = d.plus.filter(x => x !== id);
      else if (base.includes(id) && !d.minus.includes(id)) d.minus.push(id);
      set(d);
    }
  };
}
// Picker group for one zone (common or rare) of a pack: a plain list for a new pack, or {"+": [...], "-": [...]}
// against the game's list for a changed game pack.
const packZone = (p, zone, base, label, short) =>
  Array.isArray(p[zone]) || !base
    ? listGroup(
        label,
        short,
        () => p[zone],
        v => {
          if (v) p[zone] = v;
          else delete p[zone];
        }
      )
    : diffGroup(
        label,
        short,
        base[zone],
        () => ({ plus: p[zone]?.['+'], minus: p[zone]?.['-'] }),
        d => {
          const v = {};
          if (d.plus.length) v['+'] = d.plus;
          if (d.minus.length) v['-'] = d.minus;
          if (Object.keys(v).length) p[zone] = v;
          else delete p[zone];
        }
      );
// A pack's cards come from two places: the pack's own lists and each mod card's "In packs" (mod-merge.js addToPack:
// Common goes to common, every other rarity to rare). The pack's picker shows both, so both screens agree (UX pass,
// Dec 10); taking out a card placed from its own screen removes that placement.
const placedIn = (packId, zone) =>
  (project.files['cards/cards.json']?.add || [])
    .filter(c =>
      (c.packs || []).some(
        x => (x?.pack ?? x) === packId && ((x?.rarity || 'Common') === 'Common') === (zone === 'common')
      )
    )
    .map(c => Number(c.id));
// packId: a changed game pack's entry has no id of its own (its key is the id), so cards placed in a game pack from
// their own screen did not show on its page (player report, Dec 10).
const withPlacements = (g, p, zone, packId = p.id) => ({
  ...g,
  ids: () => [...new Set([...g.ids().map(Number), ...(packId ? placedIn(packId, zone) : [])])],
  remove: id => {
    if (packId && placedIn(packId, zone).includes(id)) {
      const c = project.files['cards/cards.json'].add.find(x => Number(x.id) === id);
      c.packs = c.packs.filter(x => (x?.pack ?? x) !== packId);
      if (!c.packs.length) delete c.packs;
    }
    g.remove(id);
  }
});
// The rarity of each card the mod puts in a pack's Rare slot: Rare, Super, Ultra or Secret Rare (player report, Dec 10:
// the pack page only offered Common and Rare). Pack-list cards keep it in the pack's "rarities" (mod-merge.js), cards
// placed from their own screen on the card. The game's own cards keep the game's rarities.
function rareRarities(p, base, packId, rerender) {
  const mine = Array.isArray(p.rare) ? p.rare.map(Number) : (p.rare?.['+'] || []).map(Number);
  const placed = (project.files['cards/cards.json']?.add || []).filter(c =>
    (c.packs || []).some(x => (x?.pack ?? x) === packId && (x?.rarity || 'Common') !== 'Common')
  );
  if (!mine.length && !placed.length) return el('span');
  const names = allCardNames();
  // A rarity select (every rarity above Common) that calls set on change.
  const pick = (value, set) => {
    const s = el('select', { 'aria-label': 'Rarity' }, ...RARITIES.slice(1).map(rarityOption));
    s.value = value || 'Rare';
    s.onchange = () => {
      set(s.value);
      changed();
    };
    return s;
  };
  const rows = [
    ...mine.map(id => [
      id,
      pick(p.rarities?.[String(id)]?.[0], r => {
        p.rarities ??= {};
        if (r === 'Rare') delete p.rarities[String(id)];
        else p.rarities[String(id)] = [r];
        if (!Object.keys(p.rarities).length) delete p.rarities;
      })
    ]),
    ...placed.map(c => {
      const e = c.packs.find(x => (x?.pack ?? x) === packId);
      return [
        Number(c.id),
        pick(e.rarity, r => {
          e.rarity = r;
        })
      ];
    })
  ];
  return el(
    'div',
    { class: 'field wide pack-rarities' },
    el('label', { text: 'Rarity of the Rare cards this mod adds' }),
    ...rows.map(([id, s]) => el('div', { class: 'row' }, el('span', { text: names.get(id) || `Card ${id}` }), s)),
    el('small', {
      class: 'hint',
      text: "Every rarity above Common comes from the pack's rare slot. The rarity is the card's label when the pack opens, sets its shine (Super, Ultra or Secret) and how often it is pulled: the % is its chance against a Rare card of the pack. Common cards go in the Common list above."
    })
  );
}
// Map(card id -> name) of the game's cards and this mod's.
const allCardNames = () =>
  new Map([
    ...game.cards.map(c => [c[0], c[1]]),
    ...(project.files['cards/cards.json']?.add || []).map(c => [Number(c.id), c.name || 'New card'])
  ]);
// The "Cards in the pack" picker.
function packCards(p, base) {
  const box = el(
    'div',
    { class: 'field' },
    el('label', { text: 'Cards in the pack' }),
    el('small', {
      class: 'hint',
      text: base
        ? "The game's cards are already in. Tap a card on the left to take it out; add others from All cards."
        : 'At least nine different cards, with Level 1-4 monsters a Duelist can Normal Summon. Rare cards come less often.'
    })
  );
  box.append(
    cardPicker({
      groups: [
        withPlacements(packZone(p, 'common', base, 'Common', 'C'), p, 'common', base?.id ?? p.id),
        withPlacements(packZone(p, 'rare', base, 'Rare', 'R'), p, 'rare', base?.id ?? p.id)
      ],
      onChange: () => changed()
    })
  );
  return box;
}
// ---- The game's shop categories (weights.json shop_categories, shop_category_boost; game: shop_rewards.py) --------------
// The category picked after a Duel features its cards in the shop, and its relics come shop_category_boost times as often.
const shopCat = k => game.shop?.categories.find(c => c.key === k);
function shopBoost(o) {
  const input = el('input', { type: 'number', min: '0', step: '0.5', placeholder: String(game.shop?.boost ?? 5) });
  if (o.shop_category_boost != null) input.value = o.shop_category_boost;
  input.onchange = () => {
    if (input.value === '') delete o.shop_category_boost;
    else o.shop_category_boost = Math.max(0, Number(input.value));
    changed();
  };
  return el(
    'div',
    { class: 'field' },
    el('label', { text: "After a Duel, the picked category's relics come this many times as often" }),
    input,
    el('small', { class: 'hint', text: `Empty: the game's ${game.shop?.boost ?? 5}. 1 turns the boost off.` })
  );
}
function shopCards(o, k) {
  const base = shopCat(k)?.cards;
  if (!base) o.only_cards = true;
  else delete o.only_cards;
  const group = diffGroup(
    'In this category',
    '',
    base,
    () => ({ plus: o.add_cards, minus: o.remove_cards }),
    d => {
      if (d.plus.length) o.add_cards = d.plus;
      else delete o.add_cards;
      if (d.minus.length) o.remove_cards = d.minus;
      else delete o.remove_cards;
    }
  );
  return el(
    'div',
    { class: 'field' },
    el('label', { text: 'Cards' }),
    el('small', {
      class: 'hint',
      text: base
        ? "Cards the shop can feature for this category. The game's are already in: tap one to take it out."
        : 'A new category holds exactly the cards you pick.'
    }),
    cardPicker({ groups: [group], onChange: () => changed(), empty: 'No cards: pick some from All cards.' })
  );
}
// Each relic of a category has a strength (game 2026-12-07): strong takes the whole boost, medium and light a share of it
// (x5 / x3 / x2 at the game's 5). A relic new to a category is strong; "relic_tiers" in the mod sets the others.
const TIER_NAMES = { strong: 'Strong', medium: 'Medium', light: 'Light' };
function shopRelics(o, k) {
  const base = shopCat(k)?.relics || [],
    baseTiers = shopCat(k)?.tiers || {};
  const shares = game.shop?.tier_shares || { strong: 1, medium: 0.5, light: 0.25 },
    boost = game.shop?.boost ?? 5;
  const times = t => Math.round((1 + (boost - 1) * (shares[t] ?? 1)) * 10) / 10;
  const name = r => relicList().find(x => x.key === r)?.name || r;
  const tiers = el('div');
  const drawTiers = () => {
    const list = o.relics || base;
    tiers.replaceChildren(
      ...list.map(r => {
        const s = el(
          'select',
          { 'aria-label': `${name(r)}: strength` },
          ...Object.keys(TIER_NAMES).map(t => el('option', { value: t, text: `${TIER_NAMES[t]} ×${times(t)}` }))
        );
        s.value = o.relic_tiers?.[r] || baseTiers[r] || 'strong';
        s.onchange = () => {
          const t = { ...(o.relic_tiers || {}) };
          if (s.value === (baseTiers[r] || 'strong')) delete t[r];
          else t[r] = s.value;
          if (Object.keys(t).length) o.relic_tiers = t;
          else delete o.relic_tiers;
          changed();
        };
        return el('div', { class: 'row' }, el('span', { text: name(r) }), s);
      })
    );
  };
  drawTiers();
  return el(
    'div',
    { class: 'field' },
    el('label', { text: 'Relics boosted after a Duel in this category' }),
    relicChips(
      () => o.relics || base,
      next => {
        if (JSON.stringify([...next].sort()) === JSON.stringify([...base].sort())) delete o.relics;
        else o.relics = next;
        delete o.add_relics;
        delete o.remove_relics;
        if (o.relic_tiers) {
          for (const r of Object.keys(o.relic_tiers)) if (!next.includes(r)) delete o.relic_tiers[r];
          if (!Object.keys(o.relic_tiers).length) delete o.relic_tiers;
        }
        drawTiers();
        changed();
      },
      { label: 'Add a relic…' }
    ),
    el('small', {
      class: 'hint',
      text: 'How strongly each relic is boosted: strong for relics about exactly this category, medium for close fits, light for loose ones.'
    }),
    tiers
  );
}
// One-line title of a weights rule (relic, card category, single card or group, plus the duelist and multiplier).
function ruleTitle(r) {
  const what = r.relic
    ? relicList().find(x => x.key === r.relic)?.name || r.relic
    : r.card_category
      ? `Cards: ${categoryOptions(project.files['weights.json']).find(x => x[0] === r.card_category)?.[1] || r.card_category}`
      : r.single
        ? `Card ${r.single}`
        : r.category
          ? `Group ${r.category}`
          : 'Rule';
  const who =
    r.character != null ? ` · ${duelistOptions().find(d => d[0] === String(r.character))?.[1] || r.character}` : '';
  return `${what}${who} · ×${r.multiplier ?? 1}`;
}
// The "Do" fields of a run rule for its trigger: what it changes (run.json rules[].do.*). "count" adds 1 to a mod
// counter that achievements and unlocks read as mod:<name>; "lua" and "python" name files of the mod that run code.
const doFields = when => [
  ...(when === 'run_start'
    ? [
        amount('lp', 'Life points'),
        amount('coins', 'Coins'),
        { key: 'relics', label: 'Relics to start with', type: 'chips', options: relics, addLabel: 'Add a relic…' },
        { key: 'cards', label: 'Cards added to the card pool', type: 'ids', list: 'dl-cards' }
      ]
    : []),
  ...(when === 'duel_start'
    ? [
        amount('lp', 'Your LP this duel'),
        amount('enemy_lp', 'Opponent LP'),
        amount('hand', 'Your opening hand'),
        amount('enemy_hand', 'Opponent opening hand'),
        { key: 'atk', label: 'Your monsters gain ATK', type: 'number' },
        { key: 'def', label: 'Your monsters gain DEF', type: 'number' },
        { key: 'enemy_atk', label: 'Opponent monsters gain ATK', type: 'number' },
        { key: 'enemy_def', label: 'Opponent monsters gain DEF', type: 'number' },
        {
          key: 'master_rule',
          label: 'Master Rule',
          type: 'select',
          numeric: true,
          options: [
            [1, "Master Rule 1 (the game's)"],
            [2, 'Master Rule 2']
          ]
        },
        {
          key: 'lua',
          label: 'Lua for this rule (code)',
          type: 'code',
          pathKey: 'lua',
          newPath: ruleLuaPath,
          template: RULE_LUA,
          placeholder: 'rules/storm.lua',
          hint: 'Runs at the start of each duel this rule applies to. Paste an EDOPro Lua snippet.'
        }
      ]
    : []),
  ...(['duel_won', 'duel_lost', 'boss_won'].includes(when)
    ? [amount('coins', 'Coins'), { key: 'heal', label: 'Heal LP', type: 'number' }, amount('lp', 'Life points')]
    : []),
  ...PLUS.ruleRewards(when),
  {
    key: 'count',
    label: 'Add 1 to the counter',
    type: 'text',
    placeholder: 'bosses_beaten',
    hint: 'Achievements and unlocks read it as mod:<name>.'
  },
  {
    key: 'python',
    label: when === 'duel_start' ? 'Python for this rule, before the duel (code)' : 'Python for this rule (code)',
    type: 'code',
    pathKey: 'python',
    ext: '.py',
    newPath: rulePyPath,
    template: rulePy(when),
    placeholder: 'rules/my-rule.py',
    hint:
      when === 'duel_start'
        ? 'Runs as the duel is set up (LP, opening hands), before the Lua above runs in the duel. Anything the fields above cannot do.'
        : 'Runs at this trigger, after the fields above: anything they cannot do. Players are asked to trust the mod.'
  }
];
// Fields of one run rule: when, only-when conditions ("if") and what to do ("do").
const RULE = [
  { key: 'when', label: 'When', type: 'select', options: WHEN, rerender: true },
  ifFields,
  {
    key: 'do',
    label: 'Do',
    type: 'custom',
    render: (obj, rerender) => group('Do', o => doFields(o.when))(obj, rerender, 'do')
  }
];

// ---- Cards (the Cards tab, card-studio.js) ----------------------------------------------------------------------------
// A card id from a typed id, "Name (id)" (from the datalist) or an exact game card name; null when unknown.
export const cardId = value => {
  const v = String(value || '').trim();
  if (/^\d+$/.test(v)) return Number(v);
  const m = /\((\d+)\)\s*$/.exec(v);
  if (m) return Number(m[1]);
  const c = game.cards.find(c => c[1].toLowerCase() === v.toLowerCase());
  return c ? c[0] : null;
};
// True for card types that are monsters.
const isMonster = c => MONSTER_TYPES.includes(c.type);
// A new card's art (cards/art-source/<id>.png or .jpg, kept in the Maker only): the card picture the game shows,
// cards/art/<id>.jpg, is made from it like the game's randomized cards (card-art.js). A changed game card's picture is
// a whole card picture that replaces the official one.
const ART_SOURCE = id => ['png', 'jpg'].map(x => `cards/art-source/${id}.${x}`);
// The stored art-source file of a mod card, if any (png or jpg).
export const artSourcePath = id => ART_SOURCE(id).find(p => project.assets[p]);
// The picture field of a card. With an id (a changed game card): the whole card picture, stored as cards/art/<id>.jpg or
// .png. Without (a new card): the illustration alone, stored as cards/art-source/<id>.* inside the Maker only; the exported
// cards/art/<id>.jpg is made from it (card-art.js). `uploaded` removes the other extension so only one file stays.
const cardArt = id =>
  id != null
    ? {
        key: '_art',
        label: 'Card picture (the whole card)',
        type: 'asset',
        kind: 'image',
        own: true,
        fixed: () =>
          ['jpg', 'png'].map(x => `cards/art/${id}.${x}`).find(p => project.assets[p]) || `cards/art/${id}.jpg`,
        suggest: (o, f, ext) => `cards/art/${id}.${ext === 'png' ? 'png' : 'jpg'}`,
        uploaded: (o, path) => {
          for (const x of ['jpg', 'png']) {
            const p = path.replace(/\.(jpg|png)$/, '.' + x);
            if (p !== path) delete project.assets[p];
          }
        },
        hint: 'A whole card picture (288 × 420 or larger) that replaces the official one.'
      }
    : {
        key: '_art',
        label: 'Card art',
        type: 'asset',
        kind: 'image',
        own: true,
        fixed: o => artSourcePath(o.id) || ART_SOURCE(o.id)[0],
        suggest: (o, f, ext) => (o.id ? `cards/art-source/${o.id}.${ext === 'png' ? 'png' : 'jpg'}` : null),
        need: 'Give the card an ID first.',
        uploaded: (o, path) => {
          for (const p of ART_SOURCE(o.id)) if (p !== path) delete project.assets[p];
        },
        hint: "Only the illustration: the card is drawn around it with the game's own frames, like its randomized cards. Until then the art box stays empty."
      };
// Field lists for the card studio's tabs (basics, stats, ...). renamed(old) is called when the id changes and
// retitled(old) when the name changes.
export const CARD_FIELDS = ({ renamed, retitled = () => {} }) => ({
  basics: [
    // The Archetypes note follows the name ("Red-Eyes ..." is a "Red-Eyes" card): its chips redraw (form.js box.redraw).
    {
      key: 'name',
      label: 'Name',
      type: 'text',
      placeholder: 'Skybound Dragon',
      after: (c, old) => {
        if (old && old !== c.name) retitled(old);
        document.querySelectorAll('.relic-chips').forEach(b => b.redraw?.());
      }
    },
    {
      key: 'id',
      label: 'Card ID',
      type: 'number',
      hint: 'Your own range: 201,000,000 to 299,999,999.',
      after: (c, old) => {
        if (old && old !== c.id) renamed(old);
      }
    },
    {
      key: 'type',
      label: 'Card type',
      type: 'select',
      options: CARD_TYPES,
      rerender: true,
      after: c => {
        // A Spell or Trap has no Attribute, Level or stats, and its "race" is its kind; a monster's is its Type.
        if (isMonster(c)) {
          if (!RACES.includes(c.race)) c.race = 'Warrior';
          c.attribute ??= 'DARK';
        } else {
          for (const k of ['attribute', 'level', 'atk', 'defense']) delete c[k];
          if (!(c.type === 'Spell Card' ? SPELL_KINDS : TRAP_KINDS).includes(c.race)) c.race = 'Normal';
        }
        // Summon settings that only fit the old type go with it (card-studio.js summonBox).
        if (!/Fusion/.test(c.type)) delete c.materials;
        if (c.type !== 'Spell Card' || c.race !== 'Ritual') delete c.ritual_for;
      }
    },
    { key: 'race', label: 'Type', type: 'select', options: RACES, show: isMonster },
    {
      key: 'race',
      label: 'Spell kind',
      type: 'select',
      options: SPELL_KINDS,
      show: c => c.type === 'Spell Card',
      rerender: true,
      after: c => {
        if (c.race !== 'Ritual') delete c.ritual_for;
      }
    },
    { key: 'race', label: 'Trap kind', type: 'select', options: TRAP_KINDS, show: c => c.type === 'Trap Card' },
    { key: 'attribute', label: 'Attribute', type: 'select', options: ATTRIBUTES, show: isMonster },
    { key: 'level', label: 'Level', type: 'number', min: 0, max: 12, show: isMonster },
    { key: 'atk', label: 'ATK', type: 'number', step: 50, show: isMonster },
    { key: 'defense', label: 'DEF', type: 'number', step: 50, show: isMonster },
    cardArt(),
    {
      key: 'desc',
      label: 'Card text',
      type: 'textarea',
      hint: 'Leave it empty when the effect is made of blocks: the game writes the text, in every language.'
    },
    // OCTO on Discord, Dec 11: "when you create a "Red-Eyes" Fusion card ... easily assign it to the "Red-Eyes" archetype".
    // Saved as set codes, or as names for the mod's own new archetypes (mod-merge.js normalizeCard). User, Dec 11:
    // "archetypes should work with names only ... it should also work with new archetypes": the name counts too (archetypes.js).
    {
      key: 'archetypes',
      label: 'Archetypes',
      type: 'chips',
      options: () => allArchetypes().map(([code, name]) => [code, name]),
      addLabel: 'Add an archetype…',
      empty: 'None picked',
      create: { label: 'New archetype…', run: newArchetype },
      note: archetypeNote,
      hint: 'Its name counts already ("Red-Eyes Inferno Dragon" is a "Red-Eyes" card): pick only what the name does not say.'
    },
    {
      ...checkbox(
        'archetypes_by_name',
        'Not in the archetypes its name says',
        c => c.archetypes_by_name === false,
        (c, v) => {
          if (v) c.archetypes_by_name = false;
          else delete c.archetypes_by_name;
        }
      ),
      show: c =>
        c.archetypes_by_name === false ||
        cardArchetypes({ ...c, archetypes: [], archetypes_by_name: true }).some(x => x.how === 'name')
    }
  ],
  where: [
    {
      key: '_token',
      type: 'custom',
      show: c => c.type === 'Token',
      render: c =>
        el('p', {
          class: 'hint wide',
          text: `A token is in no pack or deck: card effects make it, e.g. Duel.CreateToken(tp,${c.id || '<its ID>'}) in a card's Lua script. Give it the name, Type, Attribute, Level, ATK and DEF the token should have.`
        })
    },
    {
      key: '_packLists',
      type: 'custom',
      show: c => c.type !== 'Token',
      render: c => {
        const id = Number(c.id),
          inPacks = (project.files['packs.json']?.add || []).filter(p =>
            [...(Array.isArray(p.common) ? p.common : []), ...(Array.isArray(p.rare) ? p.rare : [])]
              .map(Number)
              .includes(id)
          );
        return inPacks.length
          ? el('p', {
              class: 'hint wide',
              text: `Also in ${inPacks.map(p => `${p.name || p.id} (${(p.rare || []).map(Number).includes(id) ? 'Rare' : 'Common'})`).join(', ')}: set on the Packs page.`
            })
          : el('span');
      }
    },
    // Several packs at once, picked by their pictures, each with its rarity (user, Dec 10; pack-pick.js).
    {
      key: 'packs',
      show: c => c.type !== 'Token',
      type: 'custom',
      render: (c, rerender) => cardPacksField(c, rerender, changed)
    },
    {
      key: 'decks',
      show: c => c.type !== 'Token',
      label: 'In opponent decks',
      icon: 'deck',
      type: 'list',
      itemLabel: 'Deck',
      addLabel: 'Put it in a deck',
      fields: [
        { key: 'deck', label: 'Deck', type: 'select', options: decks },
        { key: 'copies', label: 'Copies', type: 'number', min: 1, max: 3 },
        {
          key: 'section',
          label: 'Section',
          type: 'select',
          empty: 'Main Deck',
          options: [['extra', 'Extra Deck (Fusion Monsters only)']]
        }
      ],
      title: d =>
        d.deck ? `${deckLabel(d.deck)} × ${d.copies || 1}${d.section === 'extra' ? ' (Extra Deck)' : ''}` : 'Deck',
      copy: false
    },
    openingField
  ]
});
// A changed game card's "Only the artwork" (Discord, Dec 10: an uploaded picture replaced the whole card; "will add an
// option for just changing the card artwork"): the art is kept in the Maker (cards/art-source/<id>), and the card's
// picture, cards/art/<id>.jpg, is its own picture with that art in the art box (card-studio.js storeChangedArt, through
// onArt). A changed card uses one or the other: each field hides while the other one holds a picture.
// True when the card's picture was made from an art-only upload (so the whole-picture field hides).
const artOnly = id => project.assets[`cards/art/${id}.jpg`]?.artOnly;
// The "Only the artwork" field of a changed game card; onArt() redraws the card picture after an upload or removal.
const cardArtOnly = (id, onArt) => ({
  key: '_artonly',
  label: 'Only the artwork',
  type: 'asset',
  kind: 'image',
  own: true,
  fixed: () => artSourcePath(id) || ART_SOURCE(id)[0],
  show: () => !!artSourcePath(id) || !['jpg', 'png'].some(x => project.assets[`cards/art/${id}.${x}`]),
  suggest: (o, f, ext) => `cards/art-source/${id}.${ext === 'png' ? 'png' : 'jpg'}`,
  uploaded: (o, path) => {
    for (const p of ART_SOURCE(id)) if (p !== path) delete project.assets[p];
    onArt?.();
  },
  removed: () => onArt?.(true),
  hint: 'Art for the art box: the card keeps its own name, frame, stars and text, and only its artwork changes.'
});
// Fields of a changed game card (cards/cards.json "change"[id]): name, text, ATK/DEF text, its picture and raw EDOPro
// data. `base` is the game's card, shown as placeholders so an empty box means unchanged.
export const CHANGE_FIELDS = (base, id, { onArt } = {}) => [
  { key: 'name', label: 'Name', type: 'text', placeholder: base.name || '' },
  {
    key: 'atk',
    label: 'ATK (text)',
    type: 'number',
    placeholder: base.atk ?? '',
    show: () => MONSTER_TYPES.includes(base.type)
  },
  {
    key: 'defense',
    label: 'DEF (text)',
    type: 'number',
    placeholder: base.defense ?? '',
    show: () => MONSTER_TYPES.includes(base.type)
  },
  { ...cardArt(id), show: () => !artSourcePath(id) && !artOnly(id) },
  cardArtOnly(id, onArt),
  { key: 'desc', label: 'Text', type: 'textarea', rows: 4, placeholder: base.desc || '' },
  {
    key: 'data',
    label: 'What duels use (EDOPro data)',
    type: 'json',
    hint: 'Change it with the text and stats, e.g. {"attack": 500, "defense": 400, "level": 4}.'
  }
];
// The lowest free id from 201,000,001 (the range reserved for mod cards).
export function nextCardId() {
  const used = new Set((mine('cards/cards.json').add || []).map(c => Number(c.id)));
  let id = 201000001;
  while (used.has(id)) id++;
  return id;
}

// ---- Relics -----------------------------------------------------------------------------------------------------------
// A picker of card names for a relic's signature cards (stored under `key`).
const signatures = (key = 'cards', label = 'Signature cards') => ({
  key,
  label,
  type: 'custom',
  render: o =>
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: label }),
      namePicker(
        () => o[key],
        v => {
          if (v.length) o[key] = v;
          else delete o[key];
          changed();
        },
        { label }
      )
    )
});
// A new relic's Lua starts with a working "at the start of the duel, add a card" (Discord, Dec 12: a player's relic
// added its card with no animation, and ChatGPT's tries at a start-of-duel trigger failed). Relic.Show / Relic.Flash:
// the game's mod_hooks.relic_block; the guide's "Writing Lua relic scripts" has more.
// Starting text of a relic's Lua file (runs in every duel while the relic is owned; player 0 is the human).
const RELIC_LUA = key =>
  `-- Runs in every duel while the player owns the relic ${key} (the player is 0).\n-- Relic.Show(): this relic's picture appears over the field. Relic.Flash(): its icon flashes.\n-- Call one when the relic acts. Guide: "Writing Lua relic scripts".\n-- Example: at the start of the duel, add 1 "Dark Magician" (card ID 46986414) from your Deck to your hand.\nlocal e=Effect.GlobalEffect()\ne:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS)\ne:SetCode(EVENT_STARTUP)\ne:SetOperation(function(e)\n\te:Reset()\n\tlocal g=Duel.GetMatchingGroup(function(c) return c:IsCode(46986414) and c:IsAbleToHand() end,0,LOCATION_DECK,0,nil)\n\tif #g==0 then return end\n\tRelic.Show()\n\tDuel.SendtoHand(g:RandomSelect(0,1),nil,REASON_EFFECT)\n\tDuel.ShuffleDeck(0)\nend)\nDuel.RegisterEffect(e,0)\n`;
// A relic's picture: a file in assets/relics/ (stored as the file name) or a card's name to use that card's art.
const relicArt = {
  key: 'art',
  label: 'Picture (square)',
  type: 'asset',
  kind: 'image',
  own: true,
  square: true,
  toPath: v => (/\.(png|jpe?g|webp|gif)$/i.test(v) ? `assets/relics/${v}` : null),
  toValue: p => p.replace(/^assets\/relics\//, ''),
  suggest: (r, f, ext) => (r.key ? `assets/relics/${r.key}.${ext}` : null),
  need: 'Give the relic a key first.',
  placeholder: "storm-charm.png, or a card's name",
  list: 'dl-card-names',
  hint: "Upload a picture (assets/relics/), or write a card's name to use that card's art."
};
// Relic kinds (user, 2026-12-07): a shadow relic's key starts with "cursed_" (the game knows them by it); a fused relic
// lists the relics it is made of in "fused_from".
const kindOf = r =>
  r.shadow || String(r.key || '').startsWith('cursed_') ? 'shadow' : Array.isArray(r.fused_from) ? 'fused' : 'normal';
const KIND_HINT = {
  normal: 'Sold in shops and offered as rewards.',
  fused: "The player never buys it: once they own its pieces, the pieces fuse into it, like the game's fused relics.",
  shadow: "Offered after boss duels beside the game's shadow relics, never sold in shops. Its key starts with cursed_."
};
// A relic's picture and code files follow its key, and so does every use of the key (store.js followKey).
// Called when a relic's key changes.
function moveRelicFiles(r, old) {
  if (!old || old === r.key) return;
  followed(followKey(old, r.key, { skip: r }));
  for (const x of ['png', 'jpg', 'jpeg', 'webp', 'gif'])
    if (r.art === `${old}.${x}`) {
      moveAsset(`assets/relics/${old}.${x}`, `assets/relics/${r.key}.${x}`);
      r.art = `${r.key}.${x}`;
    }
  for (const x of ['lua', 'py'])
    if (project.text[`relics/${old}.${x}`] != null) {
      project.text[`relics/${r.key}.${x}`] = project.text[`relics/${old}.${x}`];
      delete project.text[`relics/${old}.${x}`];
    }
}
// The Kind buttons. Shadow adds the "cursed_" key prefix and drops the price (never sold); leaving shadow strips the
// prefix; fused starts an empty fused_from. The relic's files and every use of its key follow (moveRelicFiles).
const relicKindField = {
  key: '_kind',
  type: 'custom',
  render: (r, rerender) => {
    const now = kindOf(r);
    const set = k => {
      if (k === now) return;
      const old = r.key;
      delete r.shadow;
      delete r.needed;
      if (k === 'fused') r.fused_from ??= [];
      else delete r.fused_from;
      if (k === 'shadow') {
        r.shadow = true;
        delete r.price;
        if (r.key && !r.key.startsWith('cursed_')) r.key = 'cursed_' + r.key;
      } else if (r.key?.startsWith('cursed_') && r.key.length > 9) r.key = r.key.slice(7);
      moveRelicFiles(r, old);
      changed();
      rerender();
    };
    const b = (k, label, tip) =>
      el(
        'button',
        { type: 'button', class: 'kind-' + k, 'aria-pressed': String(now === k), title: tip, onclick: () => set(k) },
        el('span', { text: label })
      );
    return el(
      'div',
      { class: 'field wide' },
      el('label', { text: 'Kind' }),
      el(
        'div',
        { class: 'kind-switch', role: 'group', 'aria-label': 'Kind of relic' },
        b('normal', 'Normal relic', KIND_HINT.normal),
        b('fused', 'Fused relic', KIND_HINT.fused),
        b('shadow', 'Shadow relic', KIND_HINT.shadow)
      ),
      el('small', { class: 'hint', text: KIND_HINT[now] })
    );
  }
};
const fusedFields = [
  {
    key: '_pieces',
    type: 'custom',
    show: r => kindOf(r) === 'fused',
    render: (r, rerender) =>
      el(
        'div',
        { class: 'field wide' },
        el('label', { text: 'Made of (2 relics or more)' }),
        relicChips(
          () => r.fused_from || [],
          l => {
            r.fused_from = l;
            if (r.needed != null && !(r.needed >= 2 && r.needed < l.length)) delete r.needed;
            changed();
            rerender();
          },
          {
            label: 'Add a piece…',
            empty: 'No pieces yet: pick the relics it is made of.',
            filter: x => x.key !== r.key
          }
        ),
        el('small', {
          class: 'hint',
          text:
            (r.fused_from?.length || 0) < 2
              ? 'Pick at least 2 relics.'
              : "They leave the player's relics when they fuse."
        })
      )
  },
  {
    key: 'needed',
    label: 'Pieces needed (empty: all of them)',
    type: 'number',
    min: 2,
    show: r => kindOf(r) === 'fused' && (r.fused_from?.length || 0) > 2,
    hint: r =>
      r.needed
        ? `Any ${r.needed} of its ${r.fused_from.length} pieces fuse into it.`
        : `All ${r.fused_from.length} pieces are needed. 2 here lets any 2 of them fuse.`
  }
];
// What a relic's Python can do outside duels (mod_hooks.relic_moment and relic_amount in the game).
// Kinds of amount a relic's Python can add to (mod_hooks.relic_amount).
const amountKinds = () => [...new Set(game.relics.filter(r => r.amountKind).map(r => r.effect))].sort();
// Starting text of a relic's Python file; lists the optional hook functions the game calls.
const RELIC_PY = (name, base = null) => `# Runs outside duels while the player owns ${name}. run is the run's save:
# run['gold'] (coins), run['lp'] (Life Points), run['shop_rerolls']... Every function is optional.

def amount(run, kind):
    # Adds to the totals the game reads outside duels. kind is one of:
    # ${amountKinds().join(', ')}
${base?.amountKind ? `    return ${base.amount} if kind == '${base.effect}' else 0  # what ${base.name} itself gives` : "    return 20 if kind == 'discount' else 0  # e.g. 20% off in shops"}

def on_duel_won(run, info):
    # info['rng'] gives random numbers, info['relic'] is this relic's key. Also: on_boss_won, on_duel_lost.
    pass

def on_shop_opened(run, info):
    # Also: on_shop_rerolled, on_acquired (the moment the player gets it), on_item_bought, on_relic_bought,
    # on_pack_bought, on_single_bought (info['item'] is what was bought).
    pass
`;
// The code field for a relic's Python (relics/<key>.py).
const relicPyField = (path, name, base, hint) => ({
  key: '_py',
  label: 'Python outside duels (code)',
  type: 'code',
  path,
  template: r => RELIC_PY(name(r), base),
  need: 'Give the relic a key first.',
  hint
});
// Fields of a new relic (relics.json "add"): name, key (2-40 lowercase letters, digits or _), price, tag, picture, then
// the effect as blocks ("blocks"), or an effect kind ("effect" + "amount" + "filter"), or Lua / Python files in relics/.
const relicFields = [
  { key: 'name', label: 'Name', type: 'text', placeholder: 'Storm Charm' },
  relicKindField,
  folderField(() => project.files['relics.json']?.add || []),
  {
    key: 'key',
    label: 'Key',
    type: 'text',
    placeholder: r => (kindOf(r) === 'shadow' ? 'cursed_storm_charm' : 'storm_charm'),
    hint: r =>
      kindOf(r) === 'shadow'
        ? 'Starts with cursed_, then lowercase letters, digits or _.'
        : '2-40 lowercase letters, digits or _.',
    after: (r, old) => {
      if (!old || old === r.key) return;
      if (kindOf(r) !== 'shadow' && r.key.startsWith('cursed_')) r.shadow = true;
      moveRelicFiles(r, old);
      changed();
    }
  },
  ...fusedFields,
  {
    key: 'price',
    label: 'Price',
    type: 'number',
    min: 0,
    show: r => kindOf(r) !== 'shadow',
    placeholder: r => (kindOf(r) === 'fused' ? 'Empty: what its pieces cost' : '')
  },
  { key: 'tag', label: 'Group', type: 'select', options: TAGS },
  relicArt,
  { type: 'section', label: 'Effect', icon: 'event' },
  {
    key: '_blocks',
    type: 'custom',
    render: (relic, rerender) =>
      el(
        'div',
        { class: 'field' },
        el('p', {
          class: 'effect-preview' + (relic.blocks?.length ? '' : ' empty'),
          text: relic.blocks?.length
            ? relicBlockText(relic.blocks)
            : 'No block effect yet. Build one from "when", "if" and "do" blocks, or pick an effect kind below.'
        }),
        el(
          'div',
          { class: 'row wrap' },
          el('button', {
            type: 'button',
            class: 'primary',
            text: relic.blocks?.length ? 'Edit the blocks…' : 'Build the effect from blocks…',
            onclick: () =>
              openBlocks('relic', relic, blocks => {
                if (blocks.length) {
                  relic.blocks = blocks;
                  delete relic.effect;
                  delete relic.amount;
                  delete relic.filter;
                } else delete relic.blocks;
                changed();
                rerender();
              })
          }),
          el(
            'button',
            {
              type: 'button',
              title: 'Opens the game in a duel set up for this test',
              onclick: () => testDuelFor({ relic: relic.key })
            },
            icon('play'),
            el('span', { text: 'Test in a duel…' })
          )
        )
      )
  },
  {
    key: 'effect',
    label: 'Or an effect kind (no code)',
    type: 'select',
    options: relicEffects,
    show: r => !r.blocks?.length
  },
  { key: 'amount', label: 'Amount', type: 'number', show: r => !r.blocks?.length && !!r.effect },
  {
    key: 'filter',
    label: 'Only for (Type or Attribute)',
    type: 'text',
    list: 'dl-filters',
    show: r => !r.blocks?.length && !!r.effect
  },
  {
    key: '_lua',
    label: 'Or a Lua script (code)',
    type: 'code',
    path: r => (r.key ? `relics/${r.key}.lua` : null),
    template: r => RELIC_LUA(r.key),
    need: 'Give the relic a key first.',
    hint: 'Runs in every duel while the player owns the relic.'
  },
  relicPyField(
    r => (r.key ? `relics/${r.key}.py` : null),
    r => r.name || r.key,
    null,
    'Coins, Life Points and shop amounts outside duels, beside the effect above. Players are asked to trust the mod.'
  ),
  { key: 'description', label: 'Text (empty: written from the blocks or effect)', type: 'textarea' },
  ...relicShopFields
];

// ---- Curses (curses.json, user 2026-12-07): the same blocks or Lua as relics, for one duel ------------------------------
// Starting text of a curse's Lua file (runs in the boss duel the curse is on; player 0 is the human, 1 the boss).
const CURSE_LUA = name =>
  `-- Runs in the boss duel ${name} is on (the player is 0, the boss is 1).\n-- Example: the boss gains 1000 LP at the start of the duel.\nDuel.Recover(1,1000,REASON_EFFECT)\n`;
// The block-effect box of a curse (stored in curse.blocks); `empty` is the text shown before any block exists.
const curseBlocks = empty => ({
  key: '_blocks',
  type: 'custom',
  render: (curse, rerender) =>
    el(
      'div',
      { class: 'field' },
      el('p', {
        class: 'effect-preview' + (curse.blocks?.length ? '' : ' empty'),
        text: curse.blocks?.length ? relicBlockText(curse.blocks) : empty
      }),
      el(
        'div',
        { class: 'row wrap' },
        el('button', {
          type: 'button',
          class: 'primary',
          text: curse.blocks?.length ? 'Edit the blocks…' : 'Build the effect from blocks…',
          onclick: () =>
            openBlocks('curse', curse, blocks => {
              if (blocks.length) curse.blocks = blocks;
              else delete curse.blocks;
              changed();
              rerender();
            })
        })
      )
    )
});
// A curse's icon (mod_hooks.CURSE_ICONS): one of the game's curse icons (data/curse-icons/, picked from a grid) or the
// mod's own picture in assets/curses/.
// File names that count as a picture of the mod (otherwise an icon value is one of the game's icon names).
const PICTURE = /\.(png|jpe?g|webp|svg)$/i;
// Icon fields of a curse: a grid of the game's curse icons (stored as the icon name) or an own picture (stored as the
// file name in assets/curses/). `fallback` describes the default icon.
const curseIcon = fallback => [
  {
    key: '_icons',
    type: 'custom',
    render: (curse, rerender) =>
      el(
        'div',
        { class: 'field' },
        el('span', { class: 'label', text: 'Icon' }),
        el(
          'div',
          { class: 'icon-grid', role: 'radiogroup', 'aria-label': 'Curse icon' },
          el(
            'button',
            {
              type: 'button',
              class: 'icon-pick' + (!curse.icon ? ' on' : ''),
              role: 'radio',
              'aria-checked': String(!curse.icon),
              title: fallback,
              onclick: () => {
                delete curse.icon;
                changed();
                rerender();
              }
            },
            el('span', { class: 'icon-none', text: 'Default' })
          ),
          ...(game.curseIcons || []).map(name =>
            el(
              'button',
              {
                type: 'button',
                class: 'icon-pick' + (curse.icon === name ? ' on' : ''),
                role: 'radio',
                'aria-checked': String(curse.icon === name),
                title: name.replace(/-/g, ' '),
                onclick: () => {
                  curse.icon = name;
                  changed();
                  rerender();
                }
              },
              el('img', { src: `data/curse-icons/${name}.png`, alt: name.replace(/-/g, ' '), loading: 'lazy' })
            )
          )
        ),
        el('small', {
          class: 'hint',
          text: PICTURE.test(curse.icon || '')
            ? `Your picture: assets/curses/${curse.icon}.`
            : 'Pick one of the game’s icons, or upload your own picture below.'
        })
      )
  },
  {
    key: 'icon',
    label: 'Or your own picture (square)',
    type: 'asset',
    kind: 'image',
    own: true,
    square: true,
    toPath: v => (PICTURE.test(v || '') ? `assets/curses/${v}` : null),
    toValue: p => p.replace(/^assets\/curses\//, ''),
    suggest: (c, f, ext) => `assets/curses/${c.key || 'curse'}.${ext}`,
    placeholder: 'heavy-chains.png',
    hint: 'A picture in assets/curses/. Square pictures look best.'
  }
];
// Fields of a new curse (curses.json "add"); renaming the key moves its Lua file and picture along.
const curseFields = [
  { key: 'name', label: 'Name', type: 'text', placeholder: 'Heavy Chains' },
  {
    key: 'key',
    label: 'Key',
    type: 'text',
    placeholder: 'heavy_chains',
    hint: '2-40 lowercase letters, digits or _.',
    after: (c, old) => {
      if (!old || old === c.key) return;
      if (project.text[`curses/${old}.lua`] != null) {
        project.text[`curses/${c.key}.lua`] = project.text[`curses/${old}.lua`];
        delete project.text[`curses/${old}.lua`];
      }
      for (const x of ['png', 'jpg', 'jpeg', 'webp', 'svg'])
        if (c.icon === `${old}.${x}`) {
          moveAsset(`assets/curses/${old}.${x}`, `assets/curses/${c.key}.${x}`);
          c.icon = `${c.key}.${x}`;
        }
      changed();
    }
  },
  ...curseIcon('The game’s default curse icon'),
  { type: 'section', label: 'Effect', icon: 'event' },
  curseBlocks(
    'No effect yet. Build one from "when", "if" and "do" blocks (it is the player\'s, e.g. "you lose 500 LP"), or write Lua below.'
  ),
  {
    key: '_lua',
    label: 'Or a Lua script (code)',
    type: 'code',
    path: c => (c.key ? `curses/${c.key}.lua` : null),
    template: c => CURSE_LUA(c.name || c.key),
    need: 'Give the curse a key first.',
    hint: 'Runs in the duel the curse is on. Players are asked to trust the mod.'
  },
  { key: 'description', label: 'Text (empty: written from the blocks)', type: 'textarea' }
];

// The game's own code of a relic (data/relic-code.json, loaded the first time one is opened): read it, or edit a copy
// that replaces the relic's effect.
// Promise of data/relic-code.json ({relic key: Lua text}), fetched the first time it is needed.
let relicCode = null;
const loadRelicCode = () =>
  (relicCode ??= fetch('data/relic-code.json')
    .then(r => (r.ok ? r.json() : {}))
    .catch(() => ({})));
// Read-only view of a game relic's Lua, with a button that copies it into relics/<key>.lua and sets relic.replace so the
// mod's copy replaces the game's effect.
function gameRelicCode(k, relic, rerender) {
  const base = game.relics.find(r => r.key === k),
    path = `relics/${k}.lua`;
  const box = el(
    'details',
    { class: 'code-field' },
    el(
      'summary',
      {},
      icon('code'),
      el('span', { text: "The game's code (Lua)" }),
      el('span', { class: 'muted', text: 'read only' })
    )
  );
  // Loads the code the first time the box is opened.
  const fill = async () => {
    if (box.dataset.loaded) return;
    box.dataset.loaded = '1';
    const code = (await loadRelicCode())[k];
    if (!code) {
      box.append(
        el('p', {
          class: 'hint',
          text: base?.outside
            ? `${base.name} has no duel code: it works outside duels (shops, rewards, coins). Change that with the Python box below.`
            : `${base?.name || k} has no duel code of its own.`
        })
      );
      return;
    }
    // Copies the game's code into the mod's file, asking before replacing code already there.
    const edit = async () => {
      if (
        project.text[path]?.trim() &&
        (await ask({
          title: 'Replace your Lua?',
          icon: 'code',
          text: `${path} already has code. Put the game's code there instead?`,
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Replace it', value: true, kind: 'primary' }
          ]
        })) !== true
      )
        return;
      project.text[path] = code + '\n';
      relic.replace = true;
      changed();
      rerender();
      say(`The game's code is in ${path}: it now replaces ${base?.name || k}'s effect.`, { level: 'ok' });
    };
    box.append(
      el('small', {
        class: 'hint',
        text: 'What the game runs in every duel while the player owns it (the player is 0).'
      }),
      el('pre', { class: 'game-code', text: code }),
      el(
        'div',
        { class: 'row wrap' },
        el(
          'button',
          { type: 'button', class: 'primary', onclick: edit },
          icon('code'),
          el('span', { text: "Edit a copy (replaces the game's effect)" })
        )
      )
    );
  };
  box.addEventListener('toggle', () => {
    if (box.open) fill();
  });
  return box;
}

// ---- Duelists ---------------------------------------------------------------------------------------------------------
// The packs a loadout starts a run with, in order (user 2026-12-09: "you can only edit which packs characters start with
// in the duelist screen"). "character" is the duelist's own character pack (mod_hooks._own_pack), so the list follows
// it when it changes. base: the list the game would use; the mod keeps a list only when it differs.
// Special pack id meaning the duelist's own character pack (it follows the duelist when that pack changes).
const OWN_PACK = 'character';
// A pack's label in the lists.
const packLabel = id => (id === OWN_PACK ? "The duelist's character pack" : packs().find(([p]) => p === id)?.[1] || id);
// An ordered list of pack ids (at least one) edited with selects; get() is the mod's list or undefined, base() the
// game's. The list is stored only when it differs from the base.
export function packList(get, set, base) {
  const list = () => get() || base(),
    write = l => {
      set(JSON.stringify(l) === JSON.stringify(base()) ? undefined : l);
    };
  const options = () => [[OWN_PACK, "The duelist's character pack"], ...packs()];
  const box = el('div', { class: 'pack-list' });
  const draw = () => {
    const l = list();
    box.replaceChildren(
      el(
        'ol',
        { class: 'pack-order' },
        ...l.map((id, i) => {
          const s = el(
            'select',
            { 'aria-label': `Starting pack ${i + 1}` },
            ...options().map(([v, t]) => el('option', { value: v, text: t }))
          );
          if (!options().some(([v]) => v === id)) s.append(el('option', { value: id, text: id }));
          s.value = id;
          s.onchange = () => {
            const n = [...list()];
            n[i] = s.value;
            write(n);
            draw();
          };
          return el(
            'li',
            { class: 'row' },
            s,
            el(
              'button',
              {
                type: 'button',
                class: 'icon-button',
                title: 'Take this pack out',
                'aria-label': `Take out starting pack ${i + 1}`,
                disabled: l.length <= 1,
                onclick: () => {
                  const n = [...list()];
                  n.splice(i, 1);
                  write(n);
                  draw();
                }
              },
              icon('trash')
            )
          );
        })
      ),
      el(
        'div',
        { class: 'row wrap' },
        el(
          'button',
          {
            type: 'button',
            class: 'add',
            disabled: l.length >= 8,
            onclick: () => {
              write([...list(), OWN_PACK]);
              draw();
            }
          },
          icon('plus'),
          el('span', { text: 'Add a pack' })
        ),
        get()
          ? el(
              'button',
              {
                type: 'button',
                onclick: () => {
                  set(undefined);
                  draw();
                }
              },
              icon('undo'),
              el('span', { text: 'Back to the usual packs' })
            )
          : null
      ),
      el('small', {
        class: 'hint',
        text: "Opened in this order at the start of a run (the game's loadouts have 4: the character pack twice, then two supporting packs)."
      })
    );
  };
  draw();
  return box;
}
// A loadout's own list, from its old "supporting_packs" (the 2 after the character pack) when it has one.
const loadoutPacks = row =>
  row.supporting_packs?.length
    ? [OWN_PACK, OWN_PACK, ...row.supporting_packs]
    : [OWN_PACK, OWN_PACK, OWN_PACK, OWN_PACK];
// Mods made before 2026-12-09 gave packs to duelists from the pack ("starting": [{character, loadout, copies}] in
// packs.json). Opening one moves that to the duelist's starting packs, where the Maker now edits them.
// Returns how many were moved.
export function migrateStartingPacks() {
  const packsFile = project.files['packs.json'];
  let moved = 0;
  for (const pk of packsFile?.add || []) {
    for (const st of pk.starting || []) {
      const key = String(st.character),
        info = game.characters.find(x => String(x.id) === key);
      if (!info || !pk.id) continue;
      const v = Number(st.loadout) || 0,
        chars = (project.files['characters.json'] ??= {}),
        row = ((chars.change ??= {})[key] ??= {}),
        lo = ((row.loadouts ??= {})[v] ??= {});
      const base = (info.loadoutInfo?.[v]?.starting_packs || []).map(id => (id === info.pack ? OWN_PACK : id));
      lo.starting_packs = [
        ...(lo.starting_packs || base),
        ...Array(Math.max(1, Math.min(4, Number(st.copies) || 1))).fill(pk.id)
      ];
      moved++;
    }
    delete pk.starting;
  }
  return moved;
}
// The "Starting packs" field of a duelist or loadout: stored as starting_packs (pack ids in opening order, "character"
// meaning the duelist's own pack); an old "supporting_packs" is dropped when the list is edited.
const startingPacksField = (base, label = 'Starting packs') => ({
  key: '_starting_packs',
  label,
  type: 'custom',
  render: row =>
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: label }),
      packList(
        () => row.starting_packs,
        v => {
          if (v) row.starting_packs = v;
          else delete row.starting_packs;
          delete row.supporting_packs;
          changed();
        },
        () => (row.supporting_packs ? loadoutPacks(row) : base(row))
      )
    )
});
// More starting relics (Dennis on Discord, Dec 11; user: "fair point will do"): the run starts with them too
// (game: mod_hooks._starting_relics, campaign_expansion.start).
const MORE_RELICS = 'More starting relics';
const moreRelicsField = () => ({
  key: 'more_starting_relics',
  label: MORE_RELICS,
  type: 'custom',
  render: row =>
    el(
      'div',
      { class: 'field wide' },
      el('label', { text: MORE_RELICS }),
      relicChips(
        () => row.more_starting_relics,
        v => {
          if (v?.length) row.more_starting_relics = v;
          else delete row.more_starting_relics;
          changed();
        },
        { empty: 'Only the starting relic' }
      )
    )
});
// Fields of one extra loadout of a mod duelist (characters.json add[].loadouts).
function LOADOUT() {
  return [
    { key: 'name', label: 'Name', type: 'text' },
    { key: 'starting_relic', label: 'Starting relic', type: 'select', options: relics },
    moreRelicsField(),
    startingPacksField(row => loadoutPacks(row)),
    signatures(),
    {
      key: 'unlock_level',
      label: 'Unlocks at Challenge Level (0 = open)',
      type: 'number',
      min: 0,
      max: 6,
      show: l => !l.unlock
    },
    unlockField('Or locked until an achievement / condition (instead of a level)'),
    {
      key: 'background',
      label: 'Background',
      type: 'asset',
      kind: 'image',
      ...underAssets,
      placeholder: 'backgrounds/storm.jpg',
      suggest: (o, f) => `assets/backgrounds/${f.name}`
    }
  ];
}
// Fields of a new duelist (characters.json "add"): key (how other mod files name it), portrait and background under
// assets/, pack, starting packs and relic, and loadouts 2 and 3. Renaming the key follows through the mod (followKey).
const duelistFields = [
  { key: 'name', label: 'Name', type: 'text' },
  {
    key: 'key',
    label: 'Key (how mods name it)',
    type: 'text',
    placeholder: 'aria',
    after: (c, old) => {
      if (old && old !== c.key) {
        followed(followKey(old, c.key, { skip: c }));
        changed();
      }
    }
  },
  {
    key: 'sprite',
    label: 'Portrait',
    type: 'asset',
    kind: 'image',
    own: true,
    ...underAssets,
    placeholder: 'characters/aria.png',
    suggest: (c, f, ext) => (c.key ? `assets/characters/${c.key}.${ext}` : null),
    need: 'Give the duelist a key first.'
  },
  {
    key: 'background',
    label: 'Background',
    type: 'asset',
    kind: 'image',
    own: true,
    ...underAssets,
    placeholder: 'characters/aria-background.jpg',
    suggest: (c, f, ext) => (c.key ? `assets/characters/${c.key}-background.${ext}` : null),
    need: 'Give the duelist a key first.'
  },
  { key: 'race', label: 'Type', type: 'select', options: RACES },
  { key: 'attribute', label: 'Attribute', type: 'select', options: ATTRIBUTES },
  { key: 'theme', label: 'Theme', type: 'text' },
  { key: 'bonus', label: 'Description', type: 'text' },
  { type: 'section', label: 'Main loadout', icon: 'pack' },
  { key: 'loadout_name', label: 'Name', type: 'text' },
  {
    key: 'pack',
    label: 'Character pack',
    type: 'select',
    options: packs,
    hint: 'The duelist\'s own pack: their shop offers it, and "The duelist\'s character pack" in the starting packs below opens it. Left empty, the first pack the starting packs name is the character pack.'
  },
  startingPacksField(() => [OWN_PACK, OWN_PACK, OWN_PACK, OWN_PACK]),
  {
    key: 'starting_relic',
    label: 'Starting relic',
    type: 'select',
    options: () => [['random', 'A random relic'], ['none', 'No relic'], ...relics()]
  },
  moreRelicsField(),
  signatures(),
  {
    key: 'loadouts',
    label: 'Loadouts 2 and 3',
    icon: 'pack',
    type: 'list',
    itemLabel: 'Loadout',
    addLabel: 'Add a loadout',
    fields: LOADOUT(),
    title: l => l.name || 'Loadout',
    thumb: l => (l.background ? thumbOf('assets/' + l.background) : null)
  },
  { type: 'section', label: 'Unlock', icon: 'level' },
  unlockField('Locked until (empty: unlocked from the start)')
];

// A game duelist's loadouts, picked by name (characters.json change.<id>.loadouts.<n>; game: mod_hooks._change_loadout).
// Which loadout of each changed duelist is open in the editor.
const shownLoadout = new WeakMap();
// The editor of a changed game duelist's loadouts: pick a loadout, then change it (only differences are stored).
function changedLoadouts(c, key, rerender) {
  const info = game.characters.find(x => String(x.id) === key)?.loadoutInfo || [],
    names = loadoutOptions(key);
  const v = shownLoadout.get(c) ?? Number(Object.keys(c.loadouts || {})[0] ?? 0),
    base = info[v] || {};
  const which = el(
    'select',
    { 'aria-label': 'Loadout' },
    ...names.map(([i, n]) => el('option', { value: String(i), text: n + (c.loadouts?.[i] ? ' (changed)' : '') }))
  );
  which.value = String(v);
  which.onchange = () => {
    shownLoadout.set(c, Number(which.value));
    rerender();
  };
  const row = c.loadouts?.[v] || {},
    ensure = () => ((c.loadouts ??= {})[v] ??= {}),
    tidy = () => {
      if (c.loadouts?.[v] && !Object.keys(c.loadouts[v]).length) delete c.loadouts[v];
      if (c.loadouts && !Object.keys(c.loadouts).length) delete c.loadouts;
      changed();
    };
  const set = (k, val) => {
    if (val === undefined || val === '' || (Array.isArray(val) && !val.length)) delete ensure()[k];
    else ensure()[k] = val;
    tidy();
  };
  const name = el('input', { type: 'text', placeholder: base.name || '', value: row.name || '' });
  name.onchange = () => set('name', name.value.trim() || undefined);
  const relic = el(
    'select',
    {},
    el('option', {
      value: '',
      text: `Game's: ${relicList().find(r => r.key === base.starting_relic)?.name || base.starting_relic || '—'}`
    }),
    el('option', { value: 'random', text: 'A random relic' }),
    el('option', { value: 'none', text: 'No relic' }),
    ...relicList().map(r => el('option', { value: r.key, text: r.name }))
  );
  relic.value = row.starting_relic || '';
  relic.onchange = () => set('starting_relic', relic.value || undefined);
  const more = relicChips(
    () => c.loadouts?.[v]?.more_starting_relics,
    v => set('more_starting_relics', v),
    { empty: 'Only the starting relic' }
  );
  // The game's list with its character pack written as "character", so it follows a new character pack.
  const own = game.characters.find(x => String(x.id) === key)?.pack;
  const basePacks = () => (base.starting_packs || []).map(p => (p === own ? OWN_PACK : p));
  // Read live: a loadout with no change yet gets its row on the first pick (X0dia on Discord, Dec 10: a game duelist's
  // starting packs "reverts back to the default upon choosing a new option").
  const live = () => c.loadouts?.[v] || {};
  const startPacks = packList(
    () =>
      live().starting_packs || (live().supporting_packs ? [OWN_PACK, OWN_PACK, ...live().supporting_packs] : undefined),
    v => {
      delete ensure().supporting_packs;
      set('starting_packs', v);
    },
    basePacks
  );
  const cards = row.cards || base.cards || [];
  return el(
    'fieldset',
    { class: 'list group' },
    el('div', { class: 'list-head' }, el('strong', { text: 'Loadout' }), which),
    el(
      'div',
      { class: 'form' },
      el('div', { class: 'field' }, el('label', { text: 'Name' }), name),
      el('div', { class: 'field' }, el('label', { text: 'Starting relic' }), relic),
      el('div', { class: 'field wide' }, el('label', { text: MORE_RELICS }), more),
      el('div', { class: 'field wide' }, el('label', { text: 'Starting packs' }), startPacks),
      el(
        'div',
        { class: 'field wide' },
        el('label', { text: 'Signature cards' }),
        el('small', {
          class: 'hint',
          text: row.cards
            ? "Changed from the game's."
            : "The game's signature cards: change them to make the list this mod's."
        }),
        namePicker(
          () => cards,
          list => {
            set('cards', JSON.stringify(list) === JSON.stringify(base.cards || []) ? undefined : list);
            rerender();
          }
        )
      ),
      c.loadouts?.[v]
        ? el(
            'div',
            { class: 'row wide' },
            el(
              'button',
              {
                type: 'button',
                onclick: () => {
                  delete c.loadouts[v];
                  tidy();
                  rerender();
                }
              },
              icon('undo'),
              el('span', { text: "Back to the game's loadout" })
            )
          )
        : null
    )
  );
}

// ---- Challenge Levels ----------------------------------------------------------------------------------------------------
// The game's levels 0-6 to change, then new levels after the last one (user 2026-12-07: levels past 6). The game adds the
// new ones in order; a skipped number becomes a level with no new modifiers.
// Returns [level, label] options.
function levelOptions() {
  const mine = Object.keys(project.files['challenges.json']?.levels || {})
      .map(Number)
      .filter(Number.isInteger),
    top = Math.max(game.levels.length - 1, ...mine);
  return [
    ...game.levels.map((t, i) => [String(i), `Level ${i}: ${t}`]),
    ...Array.from({ length: top - game.levels.length + 2 }, (_, i) => {
      const n = game.levels.length + i;
      return [String(n), `Level ${n} (new)`];
    })
  ];
}
// A block-effect box stored under spec[key]; it reuses the relic block editor with a stand-in owner.
const levelBlocks = (key, label, hint) => ({
  key,
  type: 'custom',
  render: (spec, rerender) => {
    const owner = { name: label, blocks: spec[key] || [] };
    return el(
      'div',
      { class: 'field wide' },
      el('label', { text: label }),
      el('p', {
        class: 'effect-preview' + (spec[key]?.length ? '' : ' empty'),
        text: spec[key]?.length ? relicBlockText(spec[key]) : 'None yet.'
      }),
      el(
        'div',
        { class: 'row wrap' },
        el('button', {
          type: 'button',
          class: spec[key]?.length ? '' : 'primary',
          text: spec[key]?.length ? 'Edit the blocks…' : 'Build from blocks…',
          onclick: () =>
            openBlocks('relic', owner, blocks => {
              if (blocks.length) spec[key] = blocks;
              else delete spec[key];
              changed();
              rerender();
            })
        })
      ),
      el('small', { class: 'hint', text: hint })
    );
  }
});

// ---- Opponents and decks ------------------------------------------------------------------------------------------------
// A mod deck is a .ydk file at decks/<name>.ydk (project.text); opponents name decks by that name or a game deck's.
const DECK_RX = /^decks\/(.+)\.ydk$/;
// A deck whose file name is a game deck's (game.gameDecks[].file) replaces that deck (user 2026-12-07: edit existing
// opponent decks); every other one is a new deck of the mod.
// Map(file name -> game deck) for the decks the game reads by file name.
const gameDeckByFile = () => new Map((game.gameDecks || []).map(d => [d.file, d]));
// Names of every decks/<name>.ydk of the mod.
const allDeckFiles = () =>
  Object.keys(project.text)
    .map(p => DECK_RX.exec(p)?.[1])
    .filter(Boolean)
    .sort();
// Mod decks that are new (not named like a game deck).
export const modDecks = () => {
  const g = gameDeckByFile();
  return allDeckFiles().filter(d => !g.has(d));
};
// Mod decks that replace a game deck of the same file name.
export const changedGameDecks = () => {
  const g = gameDeckByFile();
  return allDeckFiles().filter(d => g.has(d));
};
// "Opponent · Tier n" for a game deck; deckOptions: [name, label] of this mod's decks, then the game's.
const gameDeckLabel = d => `${d.opponent} · ${d.tier === 4 ? 'Tier 4' : 'Tier ' + d.tier}`;
const deckOptions = () => [...modDecks().map(d => [d, `${d} (this mod)`]), ...game.decks.map(d => [d, d])];
// An opponent's three tier decks (characters.json add[].opponent.decks, one name per tier).
const tierDecks = {
  key: 'opponent',
  label: 'Decks',
  type: 'custom',
  render: c => {
    const box = el('div', { class: 'field' }, el('label', { text: 'Deck for each tier (1, 2 and 3)' }));
    const sels = [0, 1, 2].map(i => {
      const s = el(
        'select',
        { 'aria-label': `Tier ${i + 1} deck` },
        el('option', { value: '', text: `Tier ${i + 1}: —` }),
        ...deckOptions().map(([v, l]) => el('option', { value: v, text: `Tier ${i + 1}: ${l}` }))
      );
      s.value = c.opponent?.decks?.[i] || '';
      s.onchange = () => {
        const d = sels.map(x => x.value);
        if (d.every(x => !x)) delete c.opponent;
        else c.opponent = { ...(c.opponent || {}), decks: d };
        changed();
      };
      return s;
    });
    box.append(
      el('div', { class: 'row wrap' }, ...sels),
      el('small', { class: 'hint', text: 'Make decks of your own below, or pick a game deck.' })
    );
    return box;
  }
};
// Fields of a new opponent (characters.json "add" with an "opponent" part): key, portrait, Type, Attribute, character
// pack and the three tier decks.
const opponentFields = [
  { key: 'name', label: 'Name', type: 'text' },
  {
    key: 'key',
    label: 'Key (how mods name it)',
    type: 'text',
    placeholder: 'storm_mage',
    after: (c, old) => {
      if (old && old !== c.key) {
        followed(followKey(old, c.key, { skip: c }));
        changed();
      }
    }
  },
  {
    key: 'sprite',
    label: 'Portrait',
    type: 'asset',
    kind: 'image',
    own: true,
    ...underAssets,
    placeholder: 'characters/storm-mage.png',
    suggest: (c, f, ext) => (c.key ? `assets/characters/${c.key}.${ext}` : null),
    need: 'Give the opponent a key first.'
  },
  { key: 'race', label: 'Type', type: 'select', options: RACES },
  { key: 'attribute', label: 'Attribute', type: 'select', options: ATTRIBUTES },
  // The game needs a pack for every new character, opponents too (mod_hooks._add_character), and so does the check.
  {
    key: 'pack',
    label: 'Character pack',
    type: 'select',
    options: packs,
    hint: 'Every duelist has one, opponents too: a game pack or one of this mod.'
  },
  tierDecks
];
// Local copies of the .ydk helpers (deck-rules.js has the shared ones; these also read this mod's card names).
// .ydk text -> {main, extra, side} card id lists.
function parseYdk(text) {
  const out = { main: [], extra: [], side: [] };
  let part = 'main';
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.trim();
    if (l === '#main') part = 'main';
    else if (l === '#extra') part = 'extra';
    else if (l === '!side') part = 'side';
    else if (/^\d+$/.test(l)) out[part].push(Number(l));
  }
  return out;
}
// A card list as the game's deck editor exports it ("MAIN DECK (40)", "3x Dark Magician [46986414]", ... "CHANGES"), or
// any list of "3x Name", "3 Name" or "Name [id]" lines. Lines without a count or an ID (titles, notes) are skipped.
function parseCardList(text) {
  const out = { main: [], extra: [], side: [] },
    missing = [];
  let part = 'main';
  const byName = new Map(game.cards.map(c => [String(c[1]).toLowerCase(), c[0]]));
  for (const c of project.files['cards/cards.json']?.add || [])
    if (c.name && c.id) byName.set(String(c.name).toLowerCase(), Number(c.id));
  for (const raw of String(text || '').split(/\r?\n/)) {
    const l = raw.trim();
    if (!l) continue;
    if (/^changes\b/i.test(l)) break;
    if (/^#?\s*main\b/i.test(l)) {
      part = 'main';
      continue;
    }
    if (/^#?\s*extra\b/i.test(l)) {
      part = 'extra';
      continue;
    }
    if (/^[!#]?\s*side\b/i.test(l)) {
      part = 'side';
      continue;
    }
    if (/^\d{3,}$/.test(l)) {
      out[part].push(Number(l));
      continue;
    }
    const m = /^(?:(\d+)\s*x?\s+)?(.+?)(?:\s*\[(\d+)\])?$/i.exec(l);
    if (!m || (!m[1] && !m[3])) continue;
    const id = m[3] ? Number(m[3]) : byName.get(m[2].trim().toLowerCase());
    if (!id) {
      missing.push(m[2].trim());
      continue;
    }
    out[part].push(...Array(Math.max(1, Math.min(3, Number(m[1]) || 1))).fill(id));
  }
  return { deck: out, missing };
}
// {main, extra, side} -> .ydk text.
function writeYdk(d) {
  return ['#created by YGO Mod Maker', '#main', ...d.main, '#extra', ...d.extra, '!side', ...d.side].join('\n') + '\n';
}
// "Name (id)" for a card of the game or the mod.
const cardLabel = id => {
  const g = game.cards.find(c => c[0] === id),
    m = (project.files['cards/cards.json']?.add || []).find(c => Number(c.id) === id);
  return `${g?.[1] || m?.name || 'Card'} (${id})`;
};
// The editor for one deck file decks/<name>.ydk: main and extra card lists (1-3 copies each), rename and delete with
// Undo. A game deck (base given) goes through changedDeck instead. Renaming also updates opponents that use the deck.
function deckEditor(name, rerender, base = null) {
  const path = `decks/${name}.ydk`,
    deck = parseYdk(project.text[path]);
  // save writes the deck back to its .ydk; part(key) is the card list of "main" or "extra" with copy counts.
  const save = () => {
    project.text[path] = writeYdk(deck);
    changed();
  };
  const part = (key, title) => {
    const counts = new Map();
    for (const id of deck[key]) counts.set(id, (counts.get(id) || 0) + 1);
    const box = el(
      'div',
      { class: 'deck-part' },
      el(
        'div',
        { class: 'list-head' },
        el('strong', { text: title }),
        el('span', { class: 'count', text: String(deck[key].length) })
      )
    );
    for (const [id, n] of counts) {
      const card = el('input', { type: 'text', list: 'dl-cards', value: cardLabel(id), 'aria-label': 'Card' }),
        copies = el('input', { type: 'number', min: 1, max: 3, value: n, 'aria-label': 'Copies' });
      card.onchange = () => {
        const next = cardId(card.value);
        if (!next) {
          card.value = cardLabel(id);
          return;
        }
        deck[key] = deck[key].map(x => (x === id ? next : x));
        save();
        rerender();
      };
      copies.onchange = () => {
        const k = Math.max(1, Math.min(3, Number(copies.value) || 1));
        deck[key] = deck[key].filter(x => x !== id);
        const at = deck[key].length;
        deck[key].push(...Array(k).fill(id));
        save();
        rerender();
      };
      box.append(
        el(
          'div',
          { class: 'deck-row' },
          card,
          copies,
          el(
            'button',
            {
              type: 'button',
              class: 'danger',
              title: 'Take it out',
              onclick: () => {
                deck[key] = deck[key].filter(x => x !== id);
                save();
                rerender();
              }
            },
            '✕'
          )
        )
      );
    }
    const pick = el('input', {
      type: 'text',
      list: 'dl-cards',
      placeholder: 'Add a card: name or ID',
      'aria-label': 'Add a card'
    });
    const add = () => {
      const id = cardId(pick.value);
      if (!id) return;
      deck[key].push(id);
      save();
      rerender();
    };
    pick.onkeydown = e => {
      if (e.key === 'Enter') add();
    };
    pick.onchange = add;
    box.append(pick);
    return box;
  };
  if (base) return changedDeck(name, base, deck, part, path, rerender);
  const nameInput = el('input', { type: 'text', value: name, 'aria-label': 'Deck name' });
  nameInput.onchange = () => {
    const next = nameInput.value.trim().replace(/[^\w .-]/g, '');
    if (!next || next === name || project.text[`decks/${next}.ydk`] != null || gameDeckByFile().has(next)) {
      nameInput.value = name;
      return;
    }
    renameDeck(name, next);
    changed();
    rerender();
  };
  const users = deckUsers(name);
  // A Main Deck holds 40 to 60 cards.
  const main = deck.main.length,
    ok = main >= 40 && main <= 60;
  return el(
    'details',
    { class: 'item', open: true },
    el(
      'summary',
      {},
      el('span', {
        class: 'item-title',
        text: `${name} · main ${main}${deck.extra.length ? ' · extra ' + deck.extra.length : ''}`
      }),
      el('span', {
        class: ok ? 'chip chip-on' : 'chip chip-code',
        text: ok ? '40-60 cards' : 'needs 40-60 main cards'
      }),
      el(
        'span',
        { class: 'item-tools' },
        el(
          'button',
          {
            type: 'button',
            class: 'icon-button danger',
            title: 'Delete the deck',
            onclick: e => {
              e.preventDefault();
              const old = project.text[path];
              delete project.text[path];
              changed();
              rerender();
              toast?.(
                users.length ? `Deleted ${name}. Pick another deck for: ${users.join(', ')}.` : `Deleted ${name}.`,
                {
                  level: users.length ? 'warning' : '',
                  seconds: users.length ? 8 : 3.5,
                  action: {
                    label: 'Undo',
                    run: () => {
                      project.text[path] = old;
                      changed();
                      rerender();
                    }
                  }
                }
              );
            }
          },
          '✕'
        )
      )
    ),
    el(
      'div',
      { class: 'form' },
      el(
        'div',
        { class: 'field' },
        el('label', { text: 'Deck name' }),
        nameInput,
        el('small', {
          class: 'hint',
          text: users.length ? 'Used by: ' + users.join(', ') : 'Not used by an opponent yet.'
        })
      ),
      el('div', { class: 'wide deck-parts' }, part('main', 'Main deck'), part('extra', 'Extra deck'))
    )
  );
}
// A changed game deck: the same editor, named after the opponent, with what changed from the game's list.
function changedDeck(name, base, deck, part, path, rerender) {
  // {card id: copies} of a list.
  const count = l => {
    const m = new Map();
    for (const id of l) m.set(id, (m.get(id) || 0) + 1);
    return m;
  };
  const diff = [];
  for (const key of ['main', 'extra']) {
    const a = count(base[key] || []),
      b = count(deck[key]);
    for (const id of new Set([...a.keys(), ...b.keys()])) {
      const n = (b.get(id) || 0) - (a.get(id) || 0);
      if (n) diff.push(`${n > 0 ? '+' : '−'}${Math.abs(n)} ${cardLabel(id).replace(/ \(\d+\)$/, '')}`);
    }
  }
  const main = deck.main.length,
    ok = main >= 40 && main <= 60;
  // Back to the game's deck (deletes the mod's file), with Undo.
  const reset = e => {
    e.preventDefault();
    const old = project.text[path];
    delete project.text[path];
    changed();
    rerender();
    toast?.(`${gameDeckLabel(base)} is the game's deck again.`, {
      action: {
        label: 'Undo',
        run: () => {
          project.text[path] = old;
          changed();
          rerender();
        }
      }
    });
  };
  return el(
    'details',
    { class: 'item', open: true },
    el(
      'summary',
      {},
      el('span', {
        class: 'item-title',
        text: `${gameDeckLabel(base)} · main ${main}${deck.extra.length ? ' · extra ' + deck.extra.length : ''}`
      }),
      el('span', {
        class: ok ? 'chip chip-on' : 'chip chip-code',
        text: ok ? '40-60 cards' : 'needs 40-60 main cards'
      }),
      el(
        'span',
        { class: 'item-tools' },
        el(
          'button',
          { type: 'button', class: 'icon-button danger', title: "Back to the game's deck", onclick: reset },
          icon('undo')
        )
      )
    ),
    el(
      'div',
      { class: 'form' },
      el(
        'div',
        { class: 'field wide' },
        el('small', {
          class: 'hint',
          text: `Replaces the game's deck ${base.file}.ydk wherever ${base.opponent} plays it. ${diff.length ? 'Changed: ' + diff.slice(0, 12).join(', ') + (diff.length > 12 ? ` and ${diff.length - 12} more` : '') : "No change from the game's list yet."}`
        })
      ),
      el('div', { class: 'wide deck-parts' }, part('main', 'Main deck'), part('extra', 'Extra deck'))
    )
  );
}
// "Changed game decks": starts a decks/<game deck file>.ydk copy of a game deck; that file replaces the game's deck of
// the same name wherever the opponent plays it.
const changedDecksField = {
  key: '_gameDecks',
  type: 'custom',
  render: (obj, rerender) => {
    const byFile = gameDeckByFile(),
      mine = changedGameDecks();
    const box = el(
      'fieldset',
      { class: 'list' },
      el(
        'div',
        { class: 'list-head' },
        icon('deck'),
        el('strong', { text: 'Changed game decks' }),
        el('span', { class: 'count', text: String(mine.length || '') })
      )
    );
    for (const f of mine) box.append(deckEditor(f, rerender, byFile.get(f)));
    const free = (game.gameDecks || []).filter(d => !mine.includes(d.file));
    const who = el(
      'select',
      { 'aria-label': 'Game deck' },
      el('option', { value: '', text: "Pick an opponent's deck…" }),
      ...[...new Set(free.map(d => d.opponent))].map(o =>
        el(
          'optgroup',
          { label: o },
          ...free.filter(d => d.opponent === o).map(d => el('option', { value: d.file, text: gameDeckLabel(d) }))
        )
      )
    );
    // Copies the chosen game deck into decks/<file>.ydk, which then replaces the game's.
    const start = () => {
      const d = byFile.get(who.value);
      if (!d) return;
      project.text[`decks/${d.file}.ydk`] = writeYdk({ main: [...d.main], extra: [...d.extra], side: [] });
      changed();
      rerender();
      toast?.(`Editing ${gameDeckLabel(d)}: the mod's list replaces the game's.`, { level: 'ok' });
    };
    box.append(
      el(
        'div',
        { class: 'row' },
        who,
        el(
          'button',
          { type: 'button', class: 'add', onclick: start },
          icon('plus'),
          el('span', { text: 'Change this deck' })
        )
      ),
      el('small', {
        class: 'hint',
        text: "Starts from the game's list. The mod's list then replaces it in every run (Tiers 1-3, tier-only opponents and Tier 4)."
      })
    );
    return box;
  }
};
// toast() of ui.js, set by app.js (the deck editors call it with `toast?.(...)`).
let toast = null;
export function setDeckToast(fn) {
  toast = fn;
}
// "Decks of this mod": decks/<name>.ydk files; add by upload (.ydk or a .txt card list, also dropped on the box) or
// by pasting a card list. A name that clashes with a game deck's file name gets "-2", "-3"... so it stays a new deck.
const decksField = {
  key: '_decks',
  type: 'custom',
  render: (obj, rerender) => {
    const box = el(
      'fieldset',
      { class: 'list' },
      el(
        'div',
        { class: 'list-head' },
        el('strong', { text: 'Decks of this mod' }),
        el('span', { class: 'count', text: String(modDecks().length || '') })
      )
    );
    for (const d of modDecks()) box.append(deckEditor(d, rerender));
    // .ydk uploads (user 2026-12-07): EDOPro / YGOPro deck files, several at once, or dropped on this box.
    const upload = async files => {
      const added = [];
      for (const f of files) {
        if (/\.ydk$/i.test(f.name)) {
          const name = addDeck(f.name.replace(/\.ydk$/i, ''), parseYdk(await f.text()), f.name);
          if (name) added.push(name);
          continue;
        }
        if (/\.txt$/i.test(f.name)) {
          const { deck, missing } = parseCardList(await f.text());
          const name = addDeck(f.name.replace(/\.txt$/i, ''), deck, f.name, missing);
          if (name) added.push(name);
          continue;
        }
        toast?.(`${f.name} is not a .ydk deck file or a card list (.txt).`, { level: 'error' });
      }
      done(added);
    };
    // Card ids the Maker knows (the game's and this mod's).
    const known = () =>
      new Set([...game.cards.map(c => c[0]), ...(project.files['cards/cards.json']?.add || []).map(c => Number(c.id))]);
    // Writes a parsed deck under a free name (never a game deck's file name) and warns about unknown card ids;
    // returns the name, or null for a deck with no known cards.
    const addDeck = (stemRaw, deck, source, missing = []) => {
      if (!deck.main.length && !deck.extra.length) {
        toast?.(`${source} holds no cards the Maker knows.`, { level: 'error' });
        return null;
      }
      const stem =
        String(stemRaw)
          .replace(/[^\w .-]/g, '')
          .trim() || 'deck';
      const games = gameDeckByFile();
      let name = stem,
        n = 2;
      while (project.text[`decks/${name}.ydk`] != null || games.has(name)) name = `${stem}-${n++}`;
      project.text[`decks/${name}.ydk`] = writeYdk(deck);
      const have = known(),
        unknown = [...new Set([...deck.main, ...deck.extra])]
          .filter(id => !have.has(id))
          .map(String)
          .concat(missing);
      if (unknown.length)
        toast?.(
          `${name}: ${unknown.length} card${unknown.length === 1 ? ' was' : 's were'} not found (${unknown.slice(0, 5).join(', ')}${unknown.length > 5 ? '…' : ''}): fix or remove ${unknown.length === 1 ? 'it' : 'them'}.`,
          { level: 'warning', seconds: 9 }
        );
      return name;
    };
    // The toast after an upload or paste.
    const done = added => {
      if (added.length) {
        changed();
        rerender();
        toast?.(
          `Added ${added.length === 1 ? 'the deck ' + added[0] : added.length + ' decks'}. Pick ${added.length === 1 ? 'it' : 'them'} in an opponent's Decks above.`,
          { level: 'ok' }
        );
      }
    };
    // A pasted card list (user 2026-12-07): the list the game's deck editor exports, or any "3x Card name" list.
    const pasteName = el('input', { type: 'text', placeholder: 'Deck name', 'aria-label': 'Deck name' }),
      pasteText = el('textarea', {
        rows: 8,
        placeholder: 'MAIN DECK (40)\n3x Dark Magician [46986414]\n2x Mystical Elf\n…\nEXTRA DECK (1)\n1x Dark Paladin',
        'aria-label': 'Card list'
      });
    const paste = el(
      'div',
      { class: 'deck-paste', hidden: true },
      pasteName,
      pasteText,
      el(
        'div',
        { class: 'row' },
        el(
          'button',
          {
            type: 'button',
            class: 'primary',
            onclick: () => {
              const { deck, missing } = parseCardList(pasteText.value);
              const name = addDeck(pasteName.value.trim() || 'pasted-deck', deck, 'The list', missing);
              if (name) {
                pasteText.value = '';
                pasteName.value = '';
                paste.hidden = true;
                done([name]);
              }
            }
          },
          icon('plus'),
          el('span', { text: 'Add the deck' })
        ),
        el(
          'button',
          {
            type: 'button',
            onclick: () => {
              paste.hidden = true;
            }
          },
          el('span', { text: 'Cancel' })
        )
      )
    );
    const pick = el('input', { type: 'file', accept: '.ydk,.txt', multiple: true, hidden: true });
    pick.onchange = () => {
      upload([...pick.files]);
      pick.value = '';
    };
    box.addEventListener('dragover', e => {
      if ([...e.dataTransfer.items].some(i => i.kind === 'file')) {
        e.preventDefault();
        box.classList.add('drop');
      }
    });
    box.addEventListener('dragleave', () => box.classList.remove('drop'));
    box.addEventListener('drop', e => {
      e.preventDefault();
      box.classList.remove('drop');
      upload([...e.dataTransfer.files]);
    });
    box.append(
      el(
        'div',
        { class: 'row' },
        el(
          'button',
          { type: 'button', class: 'add', onclick: () => pick.click() },
          icon('upload'),
          el('span', { text: 'Upload .ydk files…' })
        ),
        el(
          'button',
          {
            type: 'button',
            class: 'add',
            onclick: () => {
              paste.hidden = false;
              pasteText.focus();
            }
          },
          icon('paste'),
          el('span', { text: 'Paste a card list…' })
        ),
        pick
      ),
      paste,
      el('small', {
        class: 'hint',
        text: 'Decks from EDOPro or YGOPro (.ydk), or the card list the game\'s deck editor exports ("3x Card name [ID]"). You can also drop .ydk and .txt files here.'
      })
    );
    return box;
  }
};
// Lets each playable mod duelist also be an opponent, by giving it tier decks (characters.json add[].opponent).
const playableAsOpponents = {
  key: '_asOpp',
  type: 'custom',
  render: (obj, rerender) => {
    const mine = (obj.add || []).filter(c => c.playable !== false);
    const box = el(
      'fieldset',
      { class: 'list' },
      el('div', { class: 'list-head' }, el('strong', { text: 'Your playable duelists as opponents too' }))
    );
    if (!mine.length) box.append(el('p', { class: 'muted', text: 'No playable duelists in this mod.' }));
    for (const c of mine)
      box.append(
        el(
          'div',
          { class: 'item' },
          el('strong', { text: c.name || c.key || 'Duelist' }),
          formOf([tierDecks], c, rerender)
        )
      );
    return box;
  }
};

// ---- Mod code ---------------------------------------------------------------------------------------------------------
// Starting text for the fixed code files of a mod (code/main.js, code/python/hooks.py, ui/style.css, code/lua/global.lua).
export const TEMPLATES = {
  'code/main.js':
    "export default function start(api) {\n  api.on('ready', () => api.showText(`${api.mod.name} is on`, 3));\n}\n",
  'code/python/hooks.py': 'def on_content_loaded(content):\n    pass\n',
  'ui/style.css': '/* Styles added to every screen */\n.title-version { color: #bcdff6; }\n',
  'code/lua/global.lua': '-- Runs in every duel.\n'
};
// A code field for one fixed path in the mod.
const fixedCode = (path, label, hint) => ({
  key: '_' + path,
  label,
  type: 'code',
  path: () => path,
  template: () => TEMPLATES[path] || '',
  hint
});

// ---- The pages, in groups -----------------------------------------------------------------------------------------------
// Every editor page, in the order the sidebar lists them: {id, title, icon, file (the mod file it edits), fields}. A page
// with `studio: true` is drawn by card-studio.js. Each field's key is the property written into `file`.
export const EDITORS = [
  {
    id: 'mod',
    title: 'Mod info',
    icon: 'info',
    file: 'mod.json',
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'version', label: 'Version', type: 'text', placeholder: '1.0.0' },
      {
        key: 'id',
        label: 'Mod ID',
        type: 'text',
        hint: '2-40 lowercase letters, digits, - or _. The same ID replaces an installed mod (an update).'
      },
      { key: 'author', label: 'Author', type: 'text' },
      {
        key: 'icon',
        label: 'Icon',
        type: 'asset',
        kind: 'image',
        own: true,
        noText: true,
        square: 256,
        maxBytes: 1048576,
        suggest: (m, f, ext) => `icon.${ext}`,
        hint: "Shown on the left of the mod in the game's Mod Manager. Square, 256 × 256 is plenty, up to 1 MB."
      },
      { key: 'description', label: 'Description', type: 'textarea' },
      ...PLUS.optionFields,
      ...updateFields({ changed: () => changed() }),
      { type: 'section', label: 'Saves and other mods', icon: 'save' },
      {
        key: 'separateSave',
        label: 'Suggest a separate save (players choose when they turn the mod on)',
        type: 'bool',
        wide: true
      },
      { key: 'requires', label: 'Needs these mods on (IDs)', type: 'strings' },
      { key: 'loadAfter', label: 'Loads after these mods (IDs)', type: 'strings' },
      { type: 'section', label: 'Code for the whole mod (optional)', icon: 'code' },
      fixedCode(
        'code/main.js',
        'JavaScript: runs when the game starts',
        'Can show texts, play sounds and react to events (Guide › Code).'
      ),
      fixedCode(
        'code/python/hooks.py',
        'Python: changes the run data',
        'Hooks into the campaign (cards, relics, rewards).'
      ),
      fixedCode('code/lua/global.lua', 'Lua: runs in every duel', 'EDOPro Lua, loaded at the start of every duel.')
    ]
  },
  // cards/cards.json ("add" and "change"), drawn by card-studio.js rather than a plain form.
  { id: 'cards', title: 'Cards', icon: 'card', file: 'cards/cards.json', studio: true },
  // packs.json: "add" (new packs; "draft_only" keeps one out of the shop) and "change" (game packs by id).
  {
    id: 'packs',
    title: 'Packs',
    icon: 'pack',
    file: 'packs.json',
    fields: [
      {
        key: 'add',
        label: 'New packs',
        icon: 'pack',
        type: 'list',
        itemLabel: 'Pack',
        addLabel: 'Add a pack',
        thumb: p => (p.id ? thumbOf(`assets/packs/${p.id}.jpg`) : null),
        itemIcon: 'pack',
        fields: [
          { key: 'name', label: 'Name', type: 'text' },
          {
            key: 'id',
            label: 'Pack ID',
            type: 'text',
            placeholder: 'MOD-SKY',
            after: (p, old) => {
              if (old && old !== p.id) {
                moveAsset(`assets/packs/${old}.jpg`, `assets/packs/${p.id}.jpg`);
                followed(followKey(old, p.id, { skip: p }));
                changed();
              }
            }
          },
          {
            key: '_pic',
            label: 'Pack picture',
            type: 'asset',
            kind: 'image',
            own: true,
            fixed: p => `assets/packs/${p.id || '?'}.jpg`,
            suggest: p => (p.id ? `assets/packs/${p.id}.jpg` : null),
            need: 'Give the pack an ID first.'
          },
          {
            key: 'shop_chance',
            label: 'Chance to be in each shop (0 to 1)',
            type: 'number',
            min: 0,
            max: 1,
            step: 0.05,
            placeholder: "Like the game's packs",
            hint: '1: every shop stocks it, in one of its random pack slots; 0.25: one shop in four; empty: it is just one of the ~90 packs a shop picks from at random. Not the same as card rarities (Super, Ultra, Secret…), which say how often a card comes out of the pack.'
          },
          { key: '_cards', label: 'Cards', type: 'custom', render: p => packCards(p, null) },
          { key: '_rarities', type: 'custom', render: (p, rerender) => rareRarities(p, null, p.id, rerender) },
          // Which duelist has the pack, and which packs a run starts with, are set on the duelist pages only (KooriJoufu on
          // Discord, Dec 10: giving a game duelist a pack was spread over two screens).
          {
            key: 'draft_only',
            label: 'Character pack only (not in the shop)',
            type: 'bool',
            rerender: true,
            hint: 'Only keeps the pack out of the shop. To give it to a duelist, or to make a run start with it, open the duelist on "Playable duelists" (Character pack, Loadouts).'
          },
          {
            key: 'reward_pack',
            label: 'Pack the shop gives instead',
            type: 'select',
            options: packs,
            show: p => p.draft_only
          },
          ...packShopFields
        ],
        title: p => `${p.name || 'New pack'} · ${p.id || 'no ID'}`
      },
      {
        key: 'change',
        label: 'Changed game packs',
        icon: 'rule',
        type: 'map',
        keyLabel: 'Pack',
        keyOptions: () => game.packs.map(p => [p.id, `${p.name} (${p.id})`]),
        addLabel: 'Change a game pack',
        title: () => '',
        thumb: ({ key }) => packPicture(key),
        pickKey: taken =>
          pickPacks({
            title: 'Change a game pack',
            confirm: 'Change this pack',
            exclude: [...taken, ...(project.files['packs.json']?.add || []).map(p => p.id)]
          }),
        fields: k => [
          { key: 'name', label: 'Name', type: 'text', placeholder: game.packs.find(p => p.id === k)?.name || '' },
          {
            key: 'shop_chance',
            label: 'Chance to be in each shop (0 to 1)',
            type: 'number',
            min: 0,
            max: 1,
            step: 0.05,
            placeholder: 'As in the game',
            hint: '1: every shop stocks it, in one of its random pack slots; 0.25: one shop in four; empty: it is just one of the ~90 packs a shop picks from at random. Not the same as card rarities (Super, Ultra, Secret…), which say how often a card comes out of the pack.'
          },
          {
            key: '_cards',
            label: 'Cards',
            type: 'custom',
            render: p =>
              packCards(
                p,
                game.packs.find(x => x.id === k)
              )
          },
          {
            key: '_rarities',
            type: 'custom',
            render: (p, rerender) =>
              rareRarities(
                p,
                game.packs.find(x => x.id === k),
                k,
                rerender
              )
          },
          ...packShopFields
        ]
      }
    ]
  },
  // Starter and Structure Decks (starter-decks.json; pages/starter-decks.js), 2026-12-09.
  // The shop (shop.json; pages/shop.js).
  SHOP_PAGE,
  {
    id: 'starters',
    title: 'Starter decks',
    icon: 'deck',
    file: 'starter-decks.json',
    fields: starterDeckFields({ gameStarterDecks: () => game?.starterDecks || [], changed: () => changed() })
  },
  // characters.json: "add" (new duelists and opponents, told apart by "playable": false for opponents), "change" (game
  // duelists by id), "loadouts" (extra loadouts for game duelists, by duelist id) and "roster" {order, hide}.
  {
    id: 'duelists',
    title: 'Playable duelists',
    icon: 'duelist',
    file: 'characters.json',
    fields: [
      {
        key: 'add',
        label: 'New playable duelists',
        icon: 'duelist',
        type: 'list',
        itemLabel: 'Duelist',
        addLabel: 'Add a playable duelist',
        itemIcon: 'duelist',
        filter: c => c.playable !== false,
        empty: 'No playable duelists yet. Opponents are on "Opponents & decks".',
        thumb: c => (c.sprite ? thumbOf('assets/' + c.sprite) : null),
        fields: duelistFields,
        title: c => `${c.name || 'New duelist'} · ${c.key || 'no key'}`
      },
      {
        key: 'change',
        label: 'Changed game duelists',
        icon: 'rule',
        type: 'map',
        keyLabel: 'Duelist',
        keyOptions: () => game.characters.map(c => [String(c.id), c.name]),
        addLabel: 'Change a game duelist',
        title: () => '',
        fields: key => [
          {
            key: 'name',
            label: 'Name',
            type: 'text',
            placeholder: game.characters.find(c => String(c.id) === key)?.name || ''
          },
          {
            key: 'sprite',
            label: 'Portrait',
            type: 'asset',
            kind: 'image',
            own: true,
            ...underAssets,
            suggest: (c, f, ext) => `assets/characters/duelist-${key}.${ext}`
          },
          {
            key: '_pack',
            label: 'Character pack',
            type: 'custom',
            render: (c, rerender) => {
              const own = game.characters.find(x => String(x.id) === key)?.pack;
              const s = el(
                'select',
                { 'aria-label': 'Character pack' },
                el('option', { value: '', text: `Game's: ${packLabel(own)}` }),
                ...packs().map(([id, l]) => el('option', { value: id, text: l }))
              );
              s.value = c.pack && c.pack !== own ? c.pack : '';
              s.onchange = () => {
                if (s.value) c.pack = s.value;
                else delete c.pack;
                changed();
                rerender();
              };
              return el(
                'div',
                { class: 'field' },
                el('label', { text: 'Character pack' }),
                s,
                el('small', {
                  class: 'hint',
                  text: "Their shop offers it, and it takes the old pack's places in every loadout's starting packs."
                })
              );
            }
          },
          {
            key: '_loadouts',
            label: 'Loadouts',
            type: 'custom',
            render: (c, rerender) => changedLoadouts(c, key, rerender)
          },
          // X0dia on Discord, Dec 10: "make it so that characters ... have only one loadout" (mod_hooks._hide_loadouts).
          {
            key: 'hide_loadouts',
            label: 'Loadouts taken away',
            type: 'chips',
            options: () => loadoutOptions(key).filter(([v]) => v !== 0),
            addLabel: 'Take away a loadout…',
            hint: 'Players can no longer pick them. The main loadout always stays.'
          }
        ]
      },
      {
        key: 'loadouts',
        label: 'Loadouts 3 and 4 for game duelists',
        type: 'custom',
        render: (obj, rerender) => {
          obj.loadouts ??= {};
          const box = el(
            'fieldset',
            { class: 'list' },
            el('div', { class: 'list-head' }, el('strong', { text: 'Loadouts 3 and 4 for game duelists' }))
          );
          for (const key of Object.keys(obj.loadouts).filter(k => !k.startsWith('_')))
            box.append(
              formOf(
                [
                  {
                    key,
                    label: `${game.characters.find(c => String(c.id) === key)?.name || 'Duelist ' + key}`,
                    type: 'list',
                    itemLabel: 'Loadout',
                    addLabel: 'Add a loadout',
                    fields: LOADOUT(),
                    title: l => l.name || 'Loadout'
                  }
                ],
                obj.loadouts,
                rerender
              )
            );
          const who = el(
            'select',
            { 'aria-label': 'Duelist' },
            ...characters().map(([v, l]) => el('option', { value: v, text: l }))
          );
          box.append(
            el(
              'div',
              { class: 'row' },
              who,
              el('button', {
                type: 'button',
                class: 'add',
                text: '+ Add loadouts for this duelist',
                onclick: () => {
                  obj.loadouts[who.value] ??= [{ name: 'New loadout', unlock_level: 2 }];
                  changed();
                  rerender();
                }
              })
            )
          );
          return box;
        }
      },
      {
        key: 'roster',
        label: 'Roster',
        type: 'custom',
        render: (obj, rerender) =>
          group('Character screen', () => [
            { key: 'order', label: 'Show first', type: 'chips', options: duelistOptions, addLabel: 'Add a duelist…' },
            { key: 'one_loadout', label: 'Every duelist has only its main loadout', type: 'bool' },
            duelistsField({
              key: 'hide',
              label: 'Hidden from the roster',
              empty: 'Nobody hidden',
              filter: t => t.ref !== '0' && t.ref !== '1',
              changed: () => changed(),
              hint: 'Takes the whole duelist off the character screen. Yami Yugi and Seto Kaiba always stay.'
            })
          ])(obj, rerender, 'roster')
      }
    ]
  },
  {
    id: 'opponents',
    title: 'Opponents & decks',
    icon: 'boss',
    file: 'characters.json',
    fields: [
      {
        key: 'add',
        label: 'New opponents',
        icon: 'boss',
        type: 'list',
        itemLabel: 'Opponent',
        addLabel: 'Add an opponent',
        itemIcon: 'boss',
        filter: c => c.playable === false,
        make: () => ({ playable: false }),
        empty: 'No opponents yet.',
        thumb: c => (c.sprite ? thumbOf('assets/' + c.sprite) : null),
        fields: opponentFields,
        title: c => `${c.name || 'New opponent'} · ${c.key || 'no key'}`
      },
      decksField,
      changedDecksField,
      playableAsOpponents
    ]
  },
  // relics.json: "add", "change" (game relics by key; "replace": true makes the mod's code and blocks replace the
  // relic's own effect) and "remove" (keys never offered).
  {
    id: 'relics',
    title: 'Relics',
    icon: 'relic',
    file: 'relics.json',
    fields: [
      {
        key: 'add',
        label: 'New relics',
        icon: 'relic',
        type: 'list',
        folders: true,
        itemLabel: 'Relic',
        addLabel: 'Add a relic',
        itemIcon: 'relic',
        thumb: r => (r.art ? thumbOf(`assets/relics/${r.art}`) : null),
        fields: relicFields,
        title: r => `${r.name || 'New relic'} · ${r.key || 'no key'}`,
        rowClass: r => 'kind-' + kindOf(r),
        badge: r => ({ shadow: ['Shadow', 'kind-shadow'], fused: ['Fused', 'kind-fused'] })[kindOf(r)] || null,
        copy: r => {
          const c = structuredClone(r);
          c.key = (r.key || 'relic') + '_copy';
          c.name = (r.name || 'Relic') + ' (copy)';
          delete c.art;
          return c;
        }
      },
      {
        key: 'change',
        label: 'Changed game relics',
        icon: 'rule',
        type: 'map',
        keyLabel: 'Relic',
        keyOptions: () => relicOptions(relicList().filter(r => !r.mod)),
        addLabel: 'Change a game relic',
        title: () => '',
        rowClass: k => 'kind-' + relicKind(game.relics.find(r => r.key === k)),
        badge: k => {
          const g = game.relics.find(r => r.key === k);
          return g?.shadow ? ['Shadow', 'kind-shadow'] : g?.fused ? ['Fused', 'kind-fused'] : null;
        },
        fields: k => [
          { key: 'name', label: 'Name', type: 'text', placeholder: game.relics.find(r => r.key === k)?.name || '' },
          {
            key: 'price',
            label: 'Price',
            type: 'number',
            placeholder: String(game.relics.find(r => r.key === k)?.price ?? '')
          },
          { key: 'amount', label: 'Amount', type: 'number' },
          {
            key: 'description',
            label: 'Text',
            type: 'textarea',
            placeholder: game.relics.find(r => r.key === k)?.description || ''
          },
          // Dennis on Discord, Dec 11: "I cant also see an option in the mod maker for a relic picture" (game: mod_hooks.relic_ui).
          {
            ...relicArt,
            suggest: (r, f, ext) => `assets/relics/${k}.${ext}`,
            need: undefined,
            placeholder: "The game's picture",
            hint: "Empty: the game's picture. Upload one (assets/relics/), or write a card's name to use that card's art."
          },
          { type: 'section', label: 'Code', icon: 'code' },
          {
            key: '_blocks',
            type: 'custom',
            render: (relic, rerender) =>
              el(
                'div',
                { class: 'field' },
                el('p', {
                  class: 'effect-preview' + (relic.blocks?.length ? '' : ' empty'),
                  text: relic.blocks?.length
                    ? relicBlockText(relic.blocks)
                    : 'No added blocks. Blocks run in duels while the player owns the relic, beside its own effect.'
                }),
                el(
                  'div',
                  { class: 'row wrap' },
                  el('button', {
                    type: 'button',
                    class: 'primary',
                    text: relic.blocks?.length ? 'Edit the blocks…' : 'Add an effect from blocks…',
                    onclick: () =>
                      openBlocks('relic', relic, blocks => {
                        if (blocks.length) relic.blocks = blocks;
                        else delete relic.blocks;
                        changed();
                        rerender();
                      })
                  }),
                  el(
                    'button',
                    {
                      type: 'button',
                      title: 'Opens the game in a duel set up for this test',
                      onclick: () => testDuelFor({ relic: k })
                    },
                    icon('play'),
                    el('span', { text: 'Test in a duel…' })
                  )
                )
              )
          },
          { key: '_game', type: 'custom', render: (relic, rerender) => gameRelicCode(k, relic, rerender) },
          {
            key: '_lua',
            label: 'Lua script (code)',
            type: 'code',
            path: () => `relics/${k}.lua`,
            template: () =>
              `-- Runs in every duel while the player owns ${game.relics.find(r => r.key === k)?.name || k} (the player is 0),\n-- beside the relic's own effect (or instead of it, with the box below).\n-- Relic.Show() shows the relic's picture over the field, Relic.Flash() flashes its icon: call one when it acts.\n`,
            hint: 'Players are asked to trust the mod.'
          },
          relicPyField(
            () => `relics/${k}.py`,
            () => game.relics.find(r => r.key === k)?.name || k,
            game.relics.find(r => r.key === k),
            game.relics.find(r => r.key === k)?.outside
              ? "This relic works outside duels: write what it does there. With the box below on, the game's own effect stops and only this runs."
              : 'Coins, Life Points and shop amounts outside duels. Players are asked to trust the mod.'
          ),
          {
            key: 'replace',
            label: "The code and blocks replace the relic's own effect",
            type: 'bool',
            wide: true,
            hint: "On: the game's effect stops, in duels and outside them, and only yours runs. Off: yours runs beside it."
          },
          ...relicShopFields
        ]
      },
      {
        key: 'remove',
        label: 'Never offered',
        type: 'custom',
        render: o =>
          el(
            'div',
            { class: 'field wide' },
            el('label', { text: 'Never offered' }),
            relicChips(
              () => o.remove || [],
              l => {
                if (l.length) o.remove = l;
                else delete o.remove;
                changed();
              },
              { label: 'Never offer a relic…' }
            )
          )
      }
    ]
  },
  // curses.json: "add" and "change" (game curses by key), the same blocks or Lua as relics, for one duel.
  {
    id: 'curses',
    title: 'Curses',
    icon: 'curse',
    file: 'curses.json',
    fields: [
      {
        key: '_about',
        type: 'custom',
        render: () =>
          el('p', {
            class: 'hint wide',
            text: "Curses come with boss duels, like the game's own: new curses join the same pool. An effect lasts the duel it is on, so curses take duel blocks only (no shop or after-duel blocks)."
          })
      },
      {
        key: 'add',
        label: 'New curses',
        icon: 'curse',
        type: 'list',
        itemLabel: 'Curse',
        addLabel: 'Add a curse',
        itemIcon: 'curse',
        rowClass: () => 'kind-curse',
        fields: curseFields,
        title: c => `${c.name || 'New curse'} · ${c.key || 'no key'}`,
        copy: c => {
          const x = structuredClone(c);
          x.key = (c.key || 'curse') + '_copy';
          x.name = (c.name || 'Curse') + ' (copy)';
          return x;
        }
      },
      {
        key: 'change',
        label: 'Changed game curses',
        icon: 'rule',
        type: 'map',
        keyLabel: 'Curse',
        keyOptions: () => game.curses.map(c => [c.key, c.name]),
        addLabel: 'Change a game curse',
        title: () => '',
        rowClass: () => 'kind-curse',
        fields: k => {
          const base = game.curses.find(c => c.key === k);
          return [
            { key: 'name', label: 'Name', type: 'text', placeholder: base?.name || '' },
            { key: 'description', label: 'Text', type: 'textarea', placeholder: base?.description || '' },
            ...curseIcon(`${base?.name || k}'s own icon`),
            { type: 'section', label: 'Added effect', icon: 'event' },
            curseBlocks("No added blocks. They run in the duel beside the curse's own effect."),
            {
              key: '_lua',
              label: 'Lua script (code)',
              type: 'code',
              path: () => `curses/${k}.lua`,
              template: () => CURSE_LUA(base?.name || k),
              hint: "Runs beside the curse's own effect. Players are asked to trust the mod."
            }
          ];
        }
      },
      {
        key: 'remove',
        label: 'Never given',
        type: 'custom',
        render: o => {
          const chips = () =>
            el(
              'div',
              { class: 'chips-edit' },
              ...(o.remove || []).map(k =>
                el(
                  'span',
                  { class: 'chip kind-curse' },
                  el('span', { text: game.curses.find(c => c.key === k)?.name || k }),
                  el(
                    'button',
                    {
                      type: 'button',
                      class: 'icon-button',
                      title: 'Give it again',
                      onclick: () => {
                        o.remove = o.remove.filter(x => x !== k);
                        if (!o.remove.length) delete o.remove;
                        changed();
                        draw();
                      }
                    },
                    icon('close')
                  )
                )
              ),
              o.remove?.length ? null : el('span', { class: 'muted', text: 'None' })
            );
          const box = el('div', { class: 'field wide' });
          const draw = () => {
            const pick = el(
              'select',
              { class: 'add-select', 'aria-label': 'Never give a curse' },
              el('option', { value: '', text: '+ Never give a curse…' }),
              ...game.curses
                .filter(c => !(o.remove || []).includes(c.key))
                .map(c => el('option', { value: c.key, text: c.name }))
            );
            pick.onchange = () => {
              if (!pick.value) return;
              (o.remove ??= []).push(pick.value);
              changed();
              draw();
            };
            box.replaceChildren(el('label', { text: 'Never given' }), chips(), pick);
          };
          draw();
          return box;
        }
      }
    ]
  },
  // weights.json: the shop weighting (relic and card weights by Deck and duelist); editors in weights-editor.js. "rules"
  // multiply a relic, a card category or a single card by a duelist and loadout.
  {
    id: 'weights',
    title: 'New weights',
    icon: 'odds',
    file: 'weights.json',
    fields: [
      { key: '_cats', type: 'custom', render: o => weightsSections.categoriesField(o) },
      { key: '_relics', type: 'custom', render: o => weightsSections.relicsField(o) },
      { key: '_loadouts', type: 'custom', render: o => weightsSections.loadoutsField(o) },
      { key: '_cards', type: 'custom', render: o => weightsSections.cardWeightsField(o) },
      { type: 'section', label: "The game's shop categories", icon: 'pack' },
      { key: '_boost', label: 'Category relic boost', type: 'custom', render: shopBoost },
      {
        key: 'shop_categories',
        label: 'Shop categories',
        icon: 'pack',
        type: 'map',
        keyLabel: 'Category (a game one, or a new name)',
        keyList: 'dl-shop',
        newKey: 'Warrior',
        addLabel: 'Change or add a shop category',
        title: k => (shopCat(k) ? shopCat(k).name : 'New category'),
        fields: k => [
          { key: 'name', label: 'Name', type: 'text', placeholder: shopCat(k)?.name || 'My category' },
          { key: '_cards', label: 'Cards', type: 'custom', render: o => shopCards(o, k) },
          { key: '_relics', label: 'Relics', type: 'custom', render: o => shopRelics(o, k) }
        ]
      },
      { type: 'section', label: 'Rules for duelists, loadouts and cards', icon: 'rule' },
      {
        key: 'rules',
        label: 'Rules',
        type: 'list',
        itemLabel: 'Rule',
        addLabel: 'Add a rule',
        title: ruleTitle,
        fields: [
          {
            key: 'relic',
            label: 'Relic',
            type: 'select',
            empty: '—',
            options: () => relicList().map(r => [r.key, r.name])
          },
          {
            key: 'card_category',
            label: 'or shop cards of a category',
            type: 'select',
            empty: '—',
            options: () => categoryOptions(project.files['weights.json'])
          },
          { key: 'single', label: 'or one shop card', type: 'text', list: 'dl-cards', numeric: true },
          {
            key: 'character',
            label: 'Only for duelist',
            type: 'select',
            empty: 'Anyone',
            options: duelistOptions,
            rerender: true
          },
          {
            key: 'loadout',
            label: 'Only with loadout',
            type: 'select',
            empty: 'Any',
            numeric: true,
            options: r => loadoutOptions(r.character)
          },
          { key: 'card', label: 'Only when the card pool has', type: 'text', list: 'dl-cards', numeric: true },
          { key: 'per_copy', label: 'More copies, more weight', type: 'bool' },
          { key: 'max', label: 'Up to copies', type: 'number' },
          { key: 'multiplier', label: 'Multiply by', type: 'number', step: 0.1 }
        ]
      },
      {
        key: 'categories',
        label: 'Relic groups (older format)',
        type: 'map',
        keyLabel: 'Group',
        newKey: 'group',
        show: o => !!o.categories,
        fields: [
          { key: 'name', label: 'Name', type: 'text' },
          { key: 'multiplier', label: 'Always multiply by', type: 'number', step: 0.1 },
          {
            key: '_relics',
            type: 'custom',
            render: c =>
              el(
                'div',
                { class: 'field wide' },
                el('label', { text: 'Relics' }),
                relicChips(
                  () => c.relics || [],
                  l => {
                    if (l.length) c.relics = l;
                    else delete c.relics;
                    changed();
                  }
                )
              )
          }
        ]
      },
      { key: '_tuning', type: 'custom', render: o => weightsSections.tuningField(o) }
    ]
  },
  deckRulesEditor,
  // run.json: "rules" (when / if / do, see RULE) and "duels" (who can come in duel 1-9 or "boss", with deck choices).
  {
    id: 'run',
    title: 'Run rules',
    icon: 'rule',
    file: 'run.json',
    fields: [
      {
        key: 'rules',
        label: 'Rules',
        type: 'list',
        itemLabel: 'Rule',
        addLabel: 'Add a rule',
        make: () => ({ when: 'duel_start', if: {}, do: {} }),
        fields: RULE,
        title: r => WHEN.find(w => w[0] === r.when)?.[1] || 'Rule',
        itemIcon: 'rule'
      },
      {
        key: 'duels',
        label: 'Who comes in which duel',
        type: 'map',
        keyLabel: 'Duel',
        keyOptions: () => [...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [String(n), `Duel ${n}`]), ['boss', 'Boss duel']],
        addLabel: 'Pick a duel',
        fields: [
          {
            key: 'opponents',
            label: 'Only these opponents',
            type: 'chips',
            options: opponents,
            addLabel: 'Add an opponent…',
            empty: 'Any'
          },
          { key: 'add', label: 'Add', type: 'chips', options: opponents, addLabel: 'Add an opponent…' },
          { key: 'remove', label: 'Remove', type: 'chips', options: opponents, addLabel: 'Take out an opponent…' },
          {
            key: 'decks',
            label: 'Decks in this duel',
            type: 'map',
            keyLabel: 'Opponent',
            keyOptions: opponents,
            addLabel: 'Give an opponent another deck',
            value: { label: 'Deck', type: 'select', options: () => deckOptions() }
          }
        ]
      }
    ]
  },
  // bosses.json: a map keyed by opponent; each holds the same "do" parts as a run rule, per trigger.
  {
    id: 'bosses',
    title: 'Boss rules',
    icon: 'boss',
    file: 'bosses.json',
    rootMap: {
      keyLabel: 'Opponent',
      keyOptions: opponents,
      addLabel: 'Change a boss',
      title: () => '',
      fields: [
        { key: 'only_boss', label: 'Only when they are the boss', type: 'bool', wide: true },
        ...['duel_start', 'duel_won', 'duel_lost', 'boss_won'].map(when => ({
          key: when,
          label: WHEN.find(w => w[0] === when)[1],
          type: 'custom',
          render: (obj, rerender) => group(WHEN.find(w => w[0] === when)[1], () => doFields(when))(obj, rerender, when)
        })),
        ...PLUS.bossFields
      ]
    }
  },
  // challenges.json "levels": levels 0-6 of the game can be changed and new ones added after them. "blocks" are effects for
  // the player, "opponent_blocks" for every opponent (as if they owned a relic made of those blocks).
  {
    id: 'levels',
    title: 'Challenge Levels',
    icon: 'level',
    file: 'challenges.json',
    fields: [
      {
        key: 'levels',
        label: 'Levels',
        type: 'map',
        keyLabel: 'Level',
        keyOptions: levelOptions,
        addLabel: 'Change or add a level',
        title: k => (Number(k) > 6 ? 'New level' : ''),
        fields: [
          { key: 'description', label: 'Text (what the level adds)', type: 'text', wide: true },
          levelBlocks(
            'blocks',
            'Your effects from this level up',
            'Effects for you in every duel and run at this level or higher, made of relic blocks (shop blocks too).'
          ),
          levelBlocks(
            'opponent_blocks',
            'Opponent effects from this level up',
            'Effects for every opponent at this level or higher, as if they owned a relic made of these blocks (duel blocks only).'
          ),
          PLUS.levelCurses,
          {
            key: 'rules',
            label: 'Rules from this level up',
            type: 'list',
            itemLabel: 'Rule',
            addLabel: 'Add a rule',
            make: () => ({ when: 'duel_start', if: {}, do: {} }),
            fields: RULE,
            title: r => WHEN.find(w => w[0] === r.when)?.[1] || 'Rule'
          }
        ]
      }
    ]
  },
  // Easy / Endless tuning and new modes (modes.json; pages/modes.js), 2026-12-09.
  modesEditor({ RULE, WHEN, levelBlocks, changed: () => changed() }),
  // achievements.json "add": metric is "mod:<counter>", "won_as:<duelist>" or a number the game keeps; target is the count
  // needed.
  {
    id: 'achievements',
    title: 'Achievements',
    icon: 'trophy',
    file: 'achievements.json',
    fields: [
      {
        key: 'add',
        label: 'New achievements',
        icon: 'trophy',
        type: 'list',
        itemLabel: 'Achievement',
        addLabel: 'Add an achievement',
        itemIcon: 'trophy',
        thumb: a => (a.image ? thumbOf('assets/' + a.image) : null),
        fields: [
          { key: 'name', label: 'Name', type: 'text' },
          {
            key: 'id',
            label: 'ID',
            type: 'text',
            after: (a, old) => {
              if (a.id) {
                followed(followKey(old || a.name, a.id, { skip: a }));
                changed();
              }
            }
          },
          { key: 'description', label: 'Description', type: 'text', wide: true },
          {
            key: 'metric',
            label: 'Counts',
            type: 'text',
            list: 'dl-metrics',
            hint: 'mod:<your counter>, won_as:<duelist>, or a game number (wins, runs...).'
          },
          { key: 'target', label: 'Target', type: 'number' },
          { key: 'reward', label: 'Reward text', type: 'text' },
          {
            key: 'image',
            label: 'Picture',
            type: 'asset',
            kind: 'image',
            ...underAssets,
            placeholder: 'achievements/storm.png',
            suggest: (a, f, ext) => `assets/achievements/${a.id ? slug(a.id) + '.' + ext : f.name}`
          },
          achievementUnlocksField
        ],
        title: a => a.name || 'Achievement'
      }
    ]
  },
  PLUS.featsEditor,
  // events.json: "events" (when something happens, do actions) and "emotes" (text or picture, with a sound).
  {
    id: 'events',
    title: 'Events & emotes',
    icon: 'event',
    file: 'events.json',
    fields: [
      {
        key: 'events',
        label: 'Events',
        icon: 'event',
        type: 'list',
        itemLabel: 'Event',
        addLabel: 'Add an event',
        itemIcon: 'event',
        fields: [
          { key: 'on', label: 'When', type: 'select', rerender: true, options: () => Object.entries(EVENT_NAMES) },
          ...PLUS.eventFields,
          { key: 'screen', label: 'Only on this screen', type: 'select', options: SCREENS },
          {
            key: 'once',
            label: 'How often',
            type: 'select',
            empty: 'Every time',
            options: [
              ['run', 'Once per run'],
              ['ever', 'Once ever']
            ]
          },
          ifFields,
          // The actions shown depend on the moment: duel effects for in-duel moments only (pages/events-plus.js actionFields).
          {
            key: 'do',
            label: 'Do',
            type: 'custom',
            render: (e, rerender) =>
              formOf(
                [
                  {
                    key: 'do',
                    label: 'Do',
                    type: 'list',
                    itemLabel: 'Action',
                    addLabel: 'Add an action',
                    fields: ACTION(PLUS.isDuelOn(e.on) ? 'duel' : 'event'),
                    title: actionTitle,
                    itemIcon: actionIcon
                  }
                ],
                e,
                rerender
              )
          }
        ],
        title: e => EVENT_NAMES[e.on] || 'Event'
      },
      {
        key: 'emotes',
        label: 'Emotes (duel emote picker)',
        icon: 'emote',
        type: 'list',
        itemLabel: 'Emote',
        addLabel: 'Add an emote',
        itemIcon: 'emote',
        thumb: e => (e.image ? thumbOf(e.image) : null),
        title: e => e.text || (e.image ? 'Picture emote' : 'Emote'),
        fields: [
          { key: 'text', label: 'Text', type: 'text' },
          picture('image', 'Or a picture', 'assets/emotes/'),
          sound('sound', 'Sound')
        ]
      }
    ]
  },
  // menus.json: "menus" {id: {title, items, code}} windows the game can open, and "main" (cards on the main menu).
  {
    id: 'menus',
    title: 'Menus',
    icon: 'menu',
    file: 'menus.json',
    fields: [
      {
        key: 'menus',
        label: 'Menus',
        icon: 'menu',
        type: 'map',
        keyLabel: 'Menu ID',
        newKey: 'menu',
        title: (k, m) => m?.title || '',
        fields: k => [
          { key: 'title', label: 'Title', type: 'text', wide: true },
          {
            key: 'items',
            label: 'Items',
            type: 'list',
            itemLabel: 'Item',
            addLabel: 'Add an item',
            title: menuItemTitle,
            itemIcon: i => (i.image ? 'image' : i.button ? 'play' : i.title ? 'text' : 'menu'),
            fields: [
              { key: 'title', label: 'Heading', type: 'text' },
              { key: 'button', label: 'Button label', type: 'text' },
              { key: 'text', label: 'Text', type: 'textarea' },
              picture('image', 'Picture', 'assets/menu/'),
              checkbox(
                'close',
                'The button keeps the window open',
                o => o.close === false,
                (o, on) => {
                  if (on) o.close = false;
                  else delete o.close;
                }
              ),
              {
                key: 'do',
                label: 'Button actions',
                type: 'list',
                itemLabel: 'Action',
                addLabel: 'Add an action',
                fields: ACTION('menu'),
                title: actionTitle,
                itemIcon: actionIcon
              }
            ]
          },
          {
            key: 'code',
            label: 'Code for this menu (JavaScript)',
            type: 'code',
            pathKey: 'code',
            ext: '.js',
            newPath: () => `menus/${String(k).replace(/[^\w-]/g, '-') || 'menu'}.js`,
            template: MENU_JS,
            placeholder: 'menus/my-menu.js',
            hint: 'Runs each time the menu opens, after its items. It can add its own buttons, texts and pictures, so a menu can be made entirely in code (leave Items empty). Players are asked to trust the mod.'
          }
        ]
      },
      {
        key: 'main',
        label: 'Main menu cards',
        icon: 'card',
        type: 'list',
        itemLabel: 'Card',
        addLabel: 'Add a main menu card',
        thumb: c => (c.art ? thumbOf(`assets/menu/${c.art}.jpg`) : null),
        title: c => c.label || 'Card',
        fields: [
          { key: 'label', label: 'Title', type: 'text' },
          { key: 'subtitle', label: 'Subtitle', type: 'text' },
          { key: 'menu', label: 'Opens menu', type: 'select', options: menuIds },
          {
            key: 'art',
            label: 'Picture',
            type: 'asset',
            kind: 'image',
            own: true,
            toPath: v => `assets/menu/${v}.jpg`,
            toValue: p => p.replace(/^assets\/menu\//, '').replace(/\.jpg$/, ''),
            suggest: c => `assets/menu/${slug(c.label || c.menu || 'card')}.jpg`,
            placeholder: 'storm-tips',
            hint: 'Saved as assets/menu/<name>.jpg.'
          }
        ]
      }
    ]
  },
  // ui/layout.json: a list of screen edits (CSS selector + new text / class / hide / style); ui/style.css holds CSS.
  {
    id: 'layout',
    title: 'Screen edits & style',
    icon: 'screen',
    file: 'ui/layout.json',
    rootList: {
      itemLabel: 'Edit',
      addLabel: 'Add a screen edit',
      title: e => `${e.screen || 'Every screen'} · ${e.selector || '?'}${e.hide ? ' · hidden' : ''}`,
      itemIcon: 'screen',
      fields: [
        { key: 'screen', label: 'Screen', type: 'select', empty: 'Every screen', options: SCREENS },
        { key: 'selector', label: 'Elements (CSS selector)', type: 'text', placeholder: '.title-version' },
        { key: 'text', label: 'New text', type: 'text' },
        { key: 'class', label: 'Add class', type: 'text' },
        { key: 'hide', label: 'Hide them', type: 'bool' },
        { key: 'style', label: 'Style', type: 'json', placeholder: '{"color": "#bcdff6"}' }
      ]
    },
    extra: [
      {
        ...fixedCode(
          'ui/style.css',
          'Styles for every screen (ui/style.css)',
          'CSS, not code: it installs without a question. New styles and screen changes go here; pictures in url(...) can be files of the mod.'
        ),
        optional: false,
        open: true
      }
    ]
  },
  // Card sleeves, music, opponent lines and Duel Looks (pages/cosmetics.js).
  ...cosmeticEditors({ changed: () => changed(), opponents: () => opponents(), characters: () => characters() }),
  // The card randomizer (randomizer.json; randomizer-editor.js), 2026-12-09.
  ...RANDOMIZER_PAGES
];
// [event, label] of the moments an events.json event can fire at ("on").
const EVENT_NAMES = {
  title: 'The game has started',
  screen: 'A screen opens',
  run_start: 'A run starts',
  duel_start: 'A duel starts',
  duel_won: 'A duel is won',
  duel_lost: 'A duel is lost',
  boss_won: 'A boss is beaten',
  shop: 'The shop opens',
  run_won: 'A run is won',
  run_lost: 'A run is lost',
  ...PLUS.eventNames
};
// Fields of one action (events.json do[], menu button actions): text, toast, bubble, sound, picture, menu, go...
function ACTION(where) {
  return [
    { key: 'text', label: 'Banner text', type: 'text' },
    { key: 'toast', label: 'Small message', type: 'text' },
    { key: 'bubble', label: 'Speech bubble', type: 'text' },
    {
      key: 'side',
      label: 'Bubble side',
      type: 'select',
      options: [
        ['own', 'Your portrait'],
        ['opponent', 'Opponent portrait']
      ]
    },
    sound('sound', 'Sound'),
    picture('image', 'Picture', 'assets/events/'),
    { key: 'menu', label: 'Open menu', type: 'select', options: menuIds },
    {
      key: 'go',
      label: 'Go to screen',
      type: 'select',
      options: ['title', 'characters', 'collection', 'achievements', 'settings', 'gallery', 'stats']
    },
    { key: 'seconds', label: 'Seconds', type: 'number', min: 1, max: 15 },
    { key: 'delay', label: 'Wait first (ms)', type: 'number', min: 0 },
    ...PLUS.actionFields(where)
  ];
}
// One-line summary of an action for the list.
function actionTitle(a) {
  return (
    PLUS.actionTitle(a) ||
    (a.text
      ? `Banner: ${a.text}`
      : a.toast
        ? `Message: ${a.toast}`
        : a.bubble
          ? `Bubble: ${a.bubble}`
          : a.menu
            ? `Open menu ${a.menu}`
            : a.go
              ? `Go to ${a.go}`
              : a.image
                ? `Picture ${a.image}`
                : a.sound
                  ? `Sound ${a.sound}`
                  : 'Action')
  );
}
// Icon for an action row.
function actionIcon(a) {
  return a.bubble ? 'emote' : a.image ? 'image' : a.sound ? 'sound' : a.menu ? 'menu' : a.go ? 'play' : 'text';
}
// One-line summary of a menu item.
function menuItemTitle(i) {
  return i.title
    ? `Heading: ${i.title}`
    : i.button
      ? `Button: ${i.button}`
      : i.image
        ? `Picture ${i.image}`
        : i.text
          ? `Text: ${String(i.text).slice(0, 40)}`
          : 'Item';
}

// The sidebar: groups of pages. "home", "assets", "texts", "code" and "check" are drawn by app.js.
export const CATEGORIES = [
  { title: 'Start', pages: [{ id: 'home', title: 'Overview', icon: 'home' }, 'mod'] },
  { title: 'Cards & packs', pages: ['cards', 'packs', 'shop', 'starters', 'deckrules'] },
  { title: 'Duelists', pages: ['duelists', 'opponents', { id: 'decks', title: 'Deck builder', icon: 'deck' }] },
  { title: 'Relics', pages: ['relics', 'curses', 'weights'] },
  { title: 'Runs & rules', pages: ['run', 'modes', 'bosses', 'levels', 'achievements', 'feats'] },
  { title: 'Randomizer', pages: RANDOMIZER_PAGES.map(p => p.id) },
  { title: 'Screens & events', pages: ['events', 'menus', 'layout'] },
  { title: 'Looks & sound', pages: COSMETIC_PAGES },
  {
    title: 'Files',
    pages: [
      { id: 'assets', title: 'Pictures & sounds', icon: 'image' },
      { id: 'texts', title: 'Translations', icon: 'globe' },
      { id: 'code', title: 'All code files', icon: 'code' }
    ]
  },
  { title: 'Finish', pages: [{ id: 'check', title: 'Test & export', icon: 'export' }] }
].map(c => ({ ...c, pages: c.pages.map(p => (typeof p === 'string' ? EDITORS.find(e => e.id === p) : p)) }));
