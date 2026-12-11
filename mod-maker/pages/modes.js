// "Modes" page (modes.json; the game's mod_modes.py, user 2026-12-09): tune Easy mode and Endless Mode, and make new
// modes the player picks beside Normal and Easy when a run starts. The game's own numbers come from game.modes
// (tools/export_mod_maker_data.py); rules and blocks reuse the Run rules and Challenge Levels editors (schemas.js).
// Imported by schemas.js, which registers the page and passes in the shared rule/block field lists.
import { project, CHECKS } from '../store.js';
import { el, form } from '../form.js';
import { relicChips } from '../pickers.js';
import { game } from '../schemas.js';
// Opponents to pick from: the game's and this mod's (UX pass, Dec 10).
// [value, label] choices for opponent pickers. The value is the game's opponent id as text, or this mod's duelist key (characters.json add[] entries with playable: false).
const opponentChoices = () => [
  ...game.opponents.map(c => [String(c.id), `${c.name} (${c.id})`]),
  ...(project.files['characters.json']?.add || [])
    .filter(c => c.key && c.playable === false)
    .map(c => [c.key, `${c.name || c.key} (this mod)`])
];

// Fallback copy of the game's own numbers (used when game.modes is missing). `reserved` are mode ids the game already uses, so a new mode may not take them.
const DEFAULTS = {
  easy: {
    name: 'Easy mode',
    heal: 2000,
    boss_heal: 2000,
    coin_bonus: 25,
    removal: ['Mystical Space Typhoon', 'Dust Tornado', 'Fissure', 'Raigeki Break'],
    curses: 0,
    skip_shadow: true,
    unlocks: false
  },
  endless: { final_loop: 13, attack: 100, defense: 100, lp: 2000, curses_per_loop: 3 },
  reserved: ['normal', 'easy', 'endless', 'tag', 'solo', 'draft', 'sandbox']
};
// The game's numbers if the exporter supplied them, else DEFAULTS above.
const base = () => ({ ...DEFAULTS, ...(game?.modes || {}) });
// A number with thousands separators, for the game's values quoted in hints.
const num = n => Number(n).toLocaleString('en');

// A checkbox for a true/false key whose missing value means `def` (only the other value is written).
// Custom fields get a '_'-prefixed key of their own; the real key (without '_') is written on obj by the field itself.
function flag(key, label, def, hint, changed) {
  return {
    key: '_' + key,
    type: 'custom',
    render: obj => {
      const box = el('input', { type: 'checkbox' });
      box.checked = obj[key] ?? def;
      box.onchange = () => {
        if (box.checked === def) delete obj[key];
        else obj[key] = box.checked;
        changed();
      };
      return el(
        'div',
        { class: 'field field-bool field-inline' },
        box,
        el('label', { text: label }),
        hint ? el('small', { class: 'hint', text: hint }) : null
      );
    }
  };
}
// A comma list: parse(text part) -> value; keepEmpty keeps empty parts as null (the duel order).
// Text box holding a list. In modes.json: easy.removal, <mode>.cards and <mode>.order are written through this.
function commaList(key, label, { placeholder = '', hint = '', parse = v => v, keepEmpty = false, list = '' }, changed) {
  return {
    key: '_' + key,
    type: 'custom',
    render: obj => {
      const input = el('input', { type: 'text', placeholder });
      if (list) input.setAttribute('list', list);
      input.value = (obj[key] || []).map(v => (v == null ? '' : String(v))).join(', ');
      input.onchange = () => {
        let parts = input.value.split(',').map(s => s.trim());
        if (!keepEmpty) parts = parts.filter(Boolean);
        else while (parts.length && !parts[parts.length - 1]) parts.pop();
        const values = parts.map(p => (p ? parse(p) : null));
        if (values.length) obj[key] = values;
        else delete obj[key];
        changed();
      };
      return el(
        'div',
        { class: 'field wide' },
        el('label', { text: label }),
        input,
        hint ? el('small', { class: 'hint', text: hint }) : null
      );
    }
  };
}
// Card names in lists may carry an id in brackets ("Dark Hole (53129443)"); cardName strips it, cardRef keeps the id as a number (else the name).
const cardName = p => p.replace(/\s*\(\d+\)\s*$/, '');
const cardRef = p => {
  const m = /\((\d+)\)\s*$/.exec(p);
  return m ? Number(m[1]) : /^\d+$/.test(p) ? Number(p) : p;
};
// Opponent refs: a number for a game opponent id, otherwise the mod duelist's key.
const opponentRef = p => (/^\d+$/.test(p) ? Number(p) : p);
// Boss curses, stored as obj.curses: a whole number 0-10 for every boss, or a list with one number per boss
// ("0, 1, 2").
function cursesField(label, placeholder, changed) {
  return {
    key: '_curses',
    type: 'custom',
    render: obj => {
      const input = el('input', { type: 'text', placeholder });
      input.value = obj.curses == null ? '' : Array.isArray(obj.curses) ? obj.curses.join(', ') : String(obj.curses);
      const bad = el('small', { class: 'error' });
      input.onchange = () => {
        const parts = input.value
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);
        if (!parts.length) {
          delete obj.curses;
          bad.textContent = '';
          changed();
          return;
        }
        const n = parts.map(Number);
        if (n.some(x => !Number.isInteger(x) || x < 0 || x > 10)) {
          bad.textContent = 'Whole numbers from 0 to 10.';
          return;
        }
        bad.textContent = '';
        obj.curses = n.length === 1 ? n[0] : n;
        changed();
      };
      return el(
        'div',
        { class: 'field' },
        el('label', { text: label }),
        input,
        bad,
        el('small', {
          class: 'hint',
          text: "One number for every boss, or one per boss in order (0, 1, 2). Empty: the game's own."
        })
      );
    }
  };
}

// Fields of one mode achievement (modes.json modes[].achievements[]). "metric" names what is counted: a game number, mod:mode_<id>_runs / _wins, or a counter set by the mod's own rules.
const achievementFields = [
  { key: 'name', label: 'Name', type: 'text' },
  { key: 'id', label: 'ID', type: 'text' },
  { key: 'description', label: 'Description', type: 'text', wide: true },
  {
    key: 'metric',
    label: 'Counts',
    type: 'text',
    list: 'dl-metrics',
    placeholder: 'mod:mode_gauntlet_wins',
    hint: 'mod:mode_<id>_runs or mod:mode_<id>_wins, a counter of your rules (mod:<name>), or a game number.'
  },
  { key: 'target', label: 'Target', type: 'number' },
  { key: 'reward', label: 'Reward text', type: 'text' }
];
// helpers from schemas.js: {RULE, WHEN, levelBlocks, changed}
// The page definition for modes.json: { modes: [{id, name, description, challenge_level, lp, coins, relics, cards, heal, boss_heal, coin_bonus, curses, skip_shadow, unlocks, endless, order, duels, rules, blocks, opponent_blocks, achievements}], easy: {...}, endless: {...} }. The game reads it in mod_modes.py. Empty values are removed from the file.
export function modesEditor({ RULE, WHEN, levelBlocks, changed }) {
  const d = () => base();
  // Fields of modes.json "easy"; an empty box keeps the game's own value.
  const easyFields = () => [
    {
      key: '_about',
      type: 'custom',
      render: () =>
        el('p', {
          class: 'hint wide',
          text: "Easy mode is the game's own option beside Normal when a run starts. Leave a box empty to keep the game's value."
        })
    },
    { key: 'name', label: 'Name', type: 'text', placeholder: d().easy.name },
    {
      key: 'description',
      label: 'Text in the run start window',
      type: 'textarea',
      hint: 'Empty: the game writes it from the numbers below.'
    },
    { key: 'heal', label: 'Heal LP after every duel', type: 'number', min: 0, placeholder: String(d().easy.heal) },
    {
      key: 'boss_heal',
      label: 'Heal LP after a boss',
      type: 'number',
      min: 0,
      placeholder: String(d().easy.boss_heal),
      hint: 'The larger of the two applies after a boss.'
    },
    {
      key: 'coin_bonus',
      label: 'More coins (%)',
      type: 'number',
      min: -100,
      max: 1000,
      placeholder: String(d().easy.coin_bonus)
    },
    commaList(
      'removal',
      'Removal cards added to the starting deck',
      {
        placeholder: d().easy.removal.join(', '),
        list: 'dl-cards',
        parse: cardName,
        hint: "Card names. Empty: the game's four."
      },
      changed
    ),
    cursesField('Curses per boss', String(d().easy.curses), changed),
    flag('skip_shadow', 'The shadow relic after a boss can be skipped', true, '', changed),
    flag('unlocks', 'Easy runs count for achievements and unlocks', false, '', changed),
    flag('hidden', 'Hide Easy mode (only Normal and the new modes can be picked)', false, '', changed)
  ];
  // Fields of modes.json "endless" (loop count and the extra strength each loop adds to opponents).
  const endlessFields = () => [
    {
      key: '_about',
      type: 'custom',
      render: () =>
        el('p', {
          class: 'hint wide',
          text: `Endless Mode is offered after a won run: the run loops back to Duel 1 with stronger opponents. The game's own: ${d().endless.final_loop} loops, +${d().endless.attack} ATK, +${d().endless.defense} DEF and +${num(d().endless.lp)} LP for opponents per loop, ${d().endless.curses_per_loop} more curses per loop.`
        })
    },
    {
      key: 'final_loop',
      label: 'Last loop',
      type: 'number',
      min: 1,
      max: 99,
      placeholder: String(d().endless.final_loop)
    },
    { key: 'attack', label: 'Opponent ATK per loop', type: 'number', placeholder: String(d().endless.attack) },
    { key: 'defense', label: 'Opponent DEF per loop', type: 'number', placeholder: String(d().endless.defense) },
    { key: 'lp', label: 'Opponent LP per loop', type: 'number', placeholder: String(d().endless.lp) },
    {
      key: 'curses_per_loop',
      label: 'More boss curses per loop',
      type: 'number',
      min: 0,
      max: 10,
      placeholder: String(d().endless.curses_per_loop)
    }
  ];
  // Fields of one entry of modes.json "modes". "order" is the fixed opponent for each duel (empty place = the usual pick); "duels" maps a duel number (1-9 or boss) to {opponents, add, remove}.
  const modeFields = [
    { key: 'name', label: 'Name', type: 'text', placeholder: 'Gauntlet' },
    {
      key: 'id',
      label: 'Mode ID',
      type: 'text',
      placeholder: 'gauntlet',
      hint: `2-40 lowercase letters, digits, - or _. Not ${DEFAULTS.reserved.join(', ')}. Rules and events read it as "Only when: Mode".`
    },
    { key: 'description', label: 'Text in the run start window', type: 'textarea' },
    { type: 'section', label: 'Start', icon: 'play' },
    {
      key: 'challenge_level',
      label: 'Challenge Level',
      type: 'number',
      min: -1,
      max: 99,
      hint: 'Every run of this mode plays at this level, unlocked or not. Empty: the level the player picks.'
    },
    { key: 'lp', label: 'Starting LP', type: 'number', min: 1, placeholder: '8000' },
    { key: 'coins', label: 'Starting coins', type: 'number', min: 0, placeholder: '40' },
    {
      key: '_relics',
      type: 'custom',
      render: m =>
        el(
          'div',
          { class: 'field wide' },
          el('label', { text: 'Starting relics' }),
          relicChips(
            () => m.relics || [],
            l => {
              if (l.length) m.relics = l;
              else delete m.relics;
              changed();
            },
            { label: 'Add a starting relic…' }
          )
        )
    },
    commaList(
      'cards',
      'Cards added to the starting deck',
      { list: 'dl-cards', parse: cardRef, hint: 'Pick from the list (names or IDs).' },
      changed
    ),
    { type: 'section', label: 'During the run', icon: 'rule' },
    { key: 'heal', label: 'Heal LP after every duel', type: 'number', min: 0, placeholder: '0' },
    { key: 'boss_heal', label: 'Heal LP after a boss', type: 'number', min: 0, placeholder: '2000' },
    { key: 'coin_bonus', label: 'More coins (%)', type: 'number', min: -100, max: 1000, placeholder: '0' },
    cursesField('Curses per boss', "The game's own", changed),
    flag('skip_shadow', 'The shadow relic after a boss can be skipped', false, '', changed),
    flag(
      'unlocks',
      "Counts for the game's achievements and unlocks",
      true,
      "Off: like Easy mode. The mode's own counters and achievements below still count.",
      changed
    ),
    flag('endless', 'Endless Mode is offered after a won run', true, '', changed),
    commaList(
      'order',
      'Fixed opponents, one per duel',
      {
        placeholder: '5, , 12',
        keepEmpty: true,
        parse: opponentRef,
        hint: 'Opponent IDs or keys in duel order (up to 9). Leave a place empty for the usual choice.'
      },
      changed
    ),
    {
      key: 'duels',
      label: 'Who comes in which duel',
      type: 'map',
      keyLabel: 'Duel (1-9 or boss)',
      newKey: '1',
      fields: [
        {
          key: 'opponents',
          label: 'Only these opponents',
          type: 'chips',
          options: opponentChoices,
          addLabel: 'Add an opponent…',
          empty: 'Any'
        },
        { key: 'add', label: 'Add', type: 'chips', options: opponentChoices, addLabel: 'Add an opponent…' },
        { key: 'remove', label: 'Remove', type: 'chips', options: opponentChoices, addLabel: 'Take out an opponent…' }
      ]
    },
    { type: 'section', label: 'Rules and effects', icon: 'blocks' },
    {
      key: 'rules',
      label: 'Rules of this mode',
      type: 'list',
      itemLabel: 'Rule',
      addLabel: 'Add a rule',
      make: () => ({ when: 'duel_start', if: {}, do: {} }),
      fields: RULE,
      title: r => WHEN.find(w => w[0] === r.when)?.[1] || 'Rule',
      itemIcon: 'rule'
    },
    levelBlocks(
      'blocks',
      'Your effects in this mode',
      'Effects for the player in every duel and shop of this mode, made of relic blocks (shop blocks too).'
    ),
    levelBlocks(
      'opponent_blocks',
      'Opponent effects in this mode',
      'Effects for every opponent in this mode, as if they owned a relic made of these blocks (duel blocks only).'
    ),
    { type: 'section', label: 'Counters and achievements', icon: 'trophy' },
    {
      key: '_counters',
      type: 'custom',
      render: m =>
        el('p', {
          class: 'hint wide',
          text: `The game counts runs and wins of this mode as mod:mode_${m.id || '<id>'}_runs and mod:mode_${m.id || '<id>'}_wins, even when it earns no unlocks.`
        })
    },
    {
      key: 'achievements',
      label: 'Achievements of this mode',
      type: 'list',
      itemLabel: 'Achievement',
      addLabel: 'Add an achievement',
      itemIcon: 'trophy',
      fields: achievementFields,
      title: a => a.name || 'Achievement'
    }
  ];
  return {
    id: 'modes',
    title: 'Modes',
    icon: 'level',
    file: 'modes.json',
    fields: [
      {
        key: '_intro',
        type: 'custom',
        render: () =>
          el('p', {
            class: 'hint wide',
            text: 'New modes are picked beside Normal and Easy when a run starts, in solo and Tag runs. A run remembers its mode; rules and events can check it ("Only when: Mode").'
          })
      },
      {
        key: 'modes',
        label: 'New modes',
        icon: 'level',
        type: 'list',
        itemLabel: 'Mode',
        addLabel: 'Add a mode',
        itemIcon: 'level',
        fields: modeFields,
        title: m => `${m.name || 'New mode'} · ${m.id || 'no ID'}`,
        copy: m => {
          const c = structuredClone(m);
          c.id = (m.id || 'mode') + '-copy';
          c.name = (m.name || 'Mode') + ' (copy)';
          return c;
        }
      },
      {
        key: 'easy',
        label: 'Easy mode',
        type: 'custom',
        render: (obj, rerender) => section('Easy mode', obj, 'easy', easyFields(), rerender)
      },
      {
        key: 'endless',
        label: 'Endless Mode',
        type: 'custom',
        render: (obj, rerender) => section('Endless Mode', obj, 'endless', endlessFields(), rerender)
      }
    ]
  };
}
// One titled box that edits obj[key] (a sub-object of modes.json) with the given fields.
function section(title, obj, key, fields, rerender) {
  obj[key] ??= {};
  const box = el('fieldset', { class: 'list group' }, el('div', { class: 'list-head' }, el('strong', { text: title })));
  box.append(form(fields, obj[key], rerender));
  return box;
}
// The mode IDs for "Only when: Mode" (schemas.js CONDITIONS).
export const modeOptions = () => [
  ['normal', 'Normal'],
  ['easy', 'Easy'],
  ...(project.files['modes.json']?.modes || []).filter(m => m.id).map(m => [m.id, m.name || m.id])
];
// Checks before export (store.js CHECKS): ids, names, the order's length.
function checkModes(files, err, warn) {
  const data = project.files['modes.json'];
  if (!data) return;
  const seen = new Set();
  for (const m of data.modes || []) {
    const where = `Modes: "${m.name || m.id || 'a mode'}"`;
    if (!/^[a-z0-9][a-z0-9_-]{1,39}$/.test(m.id || '') || DEFAULTS.reserved.includes(m.id))
      err(`${where} needs an ID of 2-40 lowercase letters, digits, - or _ (not ${DEFAULTS.reserved.join(', ')}).`);
    else if (seen.has(m.id)) err(`${where}: two modes have the ID "${m.id}".`);
    seen.add(m.id);
    if (!String(m.name || '').trim()) err(`${where} needs a name.`);
    if ((m.order || []).length > 9) err(`${where}: the fixed opponents name at most 9 duels.`);
    if (!m.description) warn(`${where} has no text for the run start window.`);
  }
}
CHECKS.push(checkModes);
