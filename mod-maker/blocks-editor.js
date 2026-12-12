// Block editors (Blockly, vendor/blockly, Apache 2.0): drag-and-drop views of the same JSON the forms edit.
import { toast } from './ui.js';
//   Card effects: the randomizer's effect blocks (game-data.json "blocks"), saved as card.effects.
//   Relic effects: the relic blocks (game-data.json "relicBlocks", mod_relic_blocks.py in the game), saved as relic.blocks.
// Nothing here makes code: the game turns these blocks into its own Lua.
// Imported by app.js, which opens the editor from the card, relic and curse forms.
import { el } from './form.js';
import { setTokenGame, tokenSpec, tokenList, tokenOf, applyToken, tokenKeys } from './tokens.js';
import { project } from './store.js';
import { archetypeName, cardArchetypes, ownArchetypes, readArchetype } from './archetypes.js';
// Blocks whose text names cards ({name}, {names}, {names_or}: "you control face-up {names}") get a "cards" box: names or
// IDs, comma separated, saved as the codes and names the game reads (randomizer.py _fmt, randomizer.lua p.codes; one-card
// blocks also p.code / p.name). Player feedback, Dec 10 (Sleepy 567, Spyroking): control_named could not take a name.
// "{board}" (Must be Special Summoned by "{board}") names one card too, saved as p.board (its code) and p.board_name, which
// randomizer.lua and randomizer.py read (Leeeeecher on Discord, Dec 11: the box took text, so the card read "" and could
// never be Summoned).
const NAME_KEYS = ['name', 'names', 'names_or', 'board'];
// True for a block whose text has a {name}/{names}/{names_or} slot: it gets the "cards" box.
const namesCards = b => NAME_KEYS.some(k => String(b.text || '').includes(`{${k}}`));
// True for a block whose text has the {board} slot (one card, see above).
const boardCard = b => String(b.text || '').includes('{board}');
// True when the slot names exactly one card: {name} or {board}, and no {names}/{names_or}.
const oneCard = b =>
  (String(b.text || '').includes('{name}') || boardCard(b)) && !/\{names(_or)?\}/.test(String(b.text || ''));
// Lower-cased card name -> [id, name], and id -> name, for the game's cards and this mod's own.
function cardLookup() {
  const byName = new Map(),
    byId = new Map();
  for (const c of game.cards || []) {
    byName.set(String(c[1]).toLowerCase(), [c[0], c[1]]);
    byId.set(c[0], c[1]);
  }
  for (const c of project.files['cards/cards.json']?.add || [])
    if (c.id && c.name) {
      byName.set(String(c.name).toLowerCase(), [Number(c.id), c.name]);
      byId.set(Number(c.id), c.name);
    }
  return { byName, byId };
}
// Turns the text in a "cards" box (names or ids, comma separated) into the {codes, names} arrays the block stores; throws a readable error for an unknown name.
function readCards(text, key) {
  const { byName, byId } = cardLookup(),
    codes = [],
    names = [];
  for (const raw of String(text || '').split(/[,;\n]+/)) {
    const t = raw.trim().replace(/^"|"$/g, '');
    if (!t) continue;
    const hit = /^\d+$/.test(t) && byId.has(Number(t)) ? [Number(t), byId.get(Number(t))] : byName.get(t.toLowerCase());
    if (!hit) throw Error(`${key}: no card is named "${t}" (use the card's exact name or its ID).`);
    codes.push(hit[0]);
    names.push(hit[1]);
  }
  return { codes, names };
}
// Blockly is loaded as a global by vendor/blockly (not imported); null before it has loaded.
const B = () => globalThis.Blockly;
// The five groups of card effect blocks, as keys of game-data.json blocks and of an effect ({conds, costs, acts, limits, others}): [key, toolbox label, Blockly colour hue].
const CATS = [
  ['conds', 'Conditions', 200],
  ['costs', 'Costs', 20],
  ['acts', 'Actions', 120],
  ['limits', 'Limits', 290],
  ['others', 'Others', 60]
];
// Which card slot (s_/t_/m_ ids in the game's randomizer) a card of this type and sub-type belongs in.
const SLOTS_BY_TYPE = c =>
  c.type === 'Spell Card'
    ? {
        Normal: 's_normal',
        'Quick-Play': 's_quick',
        Continuous: 's_cont',
        Equip: 's_equip',
        Field: 's_field',
        Ritual: 's_ritual'
      }[c.race] || 's_normal'
    : c.type === 'Trap Card'
      ? { Normal: 't_normal', Continuous: 't_cont', Counter: 't_counter' }[c.race] || 't_normal'
      : /Fusion/.test(c.type)
        ? 'm_fusion'
        : /Ritual/.test(c.type)
          ? 'm_ritual'
          : 'm_main';
// Parameter names that are numbers: typed as text fields but saved as numbers.
const NUMBER =
  /^(n|atk|def|atk_min|atk_max|def_min|def_max|level|lvl|level_min|level_max|amount|count|cap|turns|value|lp)$/;
// Module state: block types registered once; `game` = game-data.json; `paramInfo` = what values each parameter takes (collectParams).
let defined = false,
  game = null,
  paramInfo = null;

// ---- Card effect blocks: one Blockly type per randomizer block ----------------------------------------------------
// Each parameter seen in the catalogue's examples becomes a field: numbers, true/false, a choice when the catalogue only
// ever uses a few values, text otherwise. Settings that are lists (which Summons a trigger counts, card names...) go in
// an "extra settings" box as JSON, shown only on blocks that take such settings (Deds on Discord, 2026-12-07: "what
// goes in the more part?"). Anything else a loaded block holds is kept in the block's hidden data, so nothing is lost.
function collectParams() {
  const seen = {};
  const add = (k, v) => {
    const s = (seen[k] ??= { values: new Set(), types: new Set() });
    s.types.add(Array.isArray(v) ? 'list' : typeof v);
    if (typeof v === 'string') s.values.add(v);
    if (Array.isArray(v) && v.every(x => typeof x === 'string')) v.forEach(x => s.values.add(x));
  };
  // A block's "params" lists the values each setting may take; its "example" is one filled-in use.
  for (const [cat] of CATS)
    for (const b of game.blocks[cat]) {
      for (const [k, v] of Object.entries(b.example || {})) add(k, v);
      for (const [k, vs] of Object.entries(b.params || {})) for (const v of Array.isArray(vs) ? vs : [vs]) add(k, v);
    }
  // The game's real cards as blocks hold every value the blocks really take ("field", "deck", "banish"...).
  for (const rec of Object.values(game.recreations || {}))
    for (const e of rec.effects || [])
      for (const [cat] of CATS)
        for (const b of e[cat] || []) for (const [k, v] of Object.entries(b)) if (k !== 'k') add(k, v);
  return seen;
}
// Blockly type name of a block: ygo_<category>__<block key>. The key part is what the effect JSON stores as `k` (readChain splits on '__').
const blockType = (cat, key) => `ygo_${cat}__${key}`;
// The list or object settings a block takes, with one example value each (for the "extra settings" tooltip).
function extrasOf(b) {
  const out = {};
  for (const [k, v] of Object.entries(b.example || {})) if (v && typeof v === 'object') out[k] = v;
  for (const [k, v] of Object.entries(b.params || {}))
    if (!(k in out) && paramInfo[k] && (paramInfo[k].types.has('list') || paramInfo[k].types.has('object')))
      out[k] = Array.isArray(v) ? v[0] : v;
  return out;
}
// Parameters that become their own fields on the block (everything but lists, objects and card names).
function paramsOf(b) {
  const keys = new Set([...Object.keys(b.params || {}), ...Object.keys(b.example || {})]);
  for (const m of String(b.text || '').matchAll(/\{(\w+)\}/g))
    if (!['s', 'verb', 'summon_side'].includes(m[1]) && paramInfo[m[1]]) keys.add(m[1]);
  // Lists and objects (names, codes, methods...) go in the "extra settings" box as JSON.
  return [...keys].filter(
    k =>
      paramInfo[k] &&
      !paramInfo[k].types.has('list') &&
      !paramInfo[k].types.has('object') &&
      !(namesCards(b) && NAME_KEYS.includes(k)) &&
      !(boardCard(b) && k === 'board_name')
  );
}
// Fields start empty: an empty field (or an unticked box, or "—") means the parameter is not set, so loading and saving
// never adds a value the effect did not have. Numbers are typed as text for the same reason.
function fieldFor(k) {
  const info = paramInfo[k],
    name = 'P_' + k;
  // An archetype (user, Dec 11): typed as its name, the game's or the mod's own; saved as its set code.
  if (k === 'setcode') return { type: 'field_input', name, text: '', spellcheck: false };
  // How long an ATK/DEF change lasts (randomizer.STAT_DURATIONS), in words; empty is the game's default, the End Phase.
  if (k === 'duration' && game.statDurations)
    return {
      type: 'field_dropdown',
      name,
      options: Object.entries(game.statDurations).map(([v, t]) => [
        t.trim() || 'permanently',
        v === 'end_phase' ? '' : v
      ])
    };
  if (info?.types.has('boolean')) return { type: 'field_checkbox', name, checked: false };
  if (
    !NUMBER.test(k) &&
    !info?.types.has('number') &&
    info &&
    info.values.size &&
    info.values.size <= 24 &&
    k !== 'filter'
  )
    return {
      type: 'field_dropdown',
      name,
      options: [
        ['—', ''],
        ...[...info.values]
          .filter(Boolean)
          .sort()
          .map(v => [v, v])
      ]
    };
  return { type: 'field_input', name, text: '' };
}
// Coin tosses and die rolls (user 2026-12-08: "blocks for dice rolls and coin tosses that then trigger a new effect
// block"): the game's wrap pieces (mod_hooks.WRAPS) as blocks that hold more actions. The effect's own actions are what
// Heads or a right call does; the coin's "Tails" slot holds what Tails or a wrong call does (tails_acts); a die holds
// ranges of results, each with its own actions (bands).
// Blockly definitions of the four blocks that hold other actions: coin, call, dice_mult, dice_branch (WRAP_KEYS).
const WRAP_DEFS = () => [
  {
    type: blockType('others', 'coin'),
    message0: 'Toss %1 coin(s) · Heads needed %2',
    args0: [
      { type: 'field_input', name: 'P_coins', text: '' },
      { type: 'field_input', name: 'P_heads', text: '' }
    ],
    message1: 'Heads runs the actions. Tails (or too few Heads) does %1',
    args1: [{ type: 'input_statement', name: 'TAILS', check: 'ygo_acts' }],
    previousStatement: 'ygo_others',
    nextStatement: 'ygo_others',
    colour: 60,
    tooltip:
      "Toss a coin. The effect's actions run on Heads; the actions in this block run on Tails (leave it empty for nothing). Coins: 1 to 5 (empty = 1). Heads needed: how many must land on Heads (empty = all of them)."
  },
  {
    type: blockType('others', 'call'),
    message0: 'Toss a coin and call it',
    message1: 'a right call runs the actions. A wrong call does %1',
    args1: [{ type: 'input_statement', name: 'TAILS', check: 'ygo_acts' }],
    previousStatement: 'ygo_others',
    nextStatement: 'ygo_others',
    colour: 60,
    tooltip:
      "Like Time Wizard: you call Heads or Tails. The effect's actions run on a right call; the actions in this block run on a wrong one."
  },
  {
    type: blockType('others', 'dice_mult'),
    message0: "Roll a six-sided die and multiply the actions' amounts by the result",
    previousStatement: 'ygo_others',
    nextStatement: 'ygo_others',
    colour: 60,
    tooltip: 'Every action with an amount (damage, LP, ATK...) uses that amount times the die result.'
  },
  {
    type: blockType('others', 'dice_branch'),
    message0: 'Roll a six-sided die',
    message1: 'results %1',
    args1: [{ type: 'input_statement', name: 'BANDS', check: 'ygo_band' }],
    previousStatement: 'ygo_others',
    nextStatement: 'ygo_others',
    colour: 60,
    tooltip:
      'Put "On a roll of" blocks inside: each range of results runs its own actions (the effect\'s own actions are then not needed). A result no range covers does nothing. Without ranges, 1-3 runs the first action and 4-6 the second.'
  },
  {
    type: 'ygo_band',
    message0: 'On a roll of %1 to %2',
    args0: [
      { type: 'field_dropdown', name: 'LO', options: [1, 2, 3, 4, 5, 6].map(n => [String(n), String(n)]) },
      { type: 'field_dropdown', name: 'HI', options: [1, 2, 3, 4, 5, 6].map(n => [String(n), String(n)]) }
    ],
    message1: 'do %1',
    args1: [{ type: 'input_statement', name: 'ACTS', check: 'ygo_acts' }],
    message2: 'costs %1',
    args2: [{ type: 'input_statement', name: 'COSTS', check: 'ygo_costs' }],
    message3: 'limits %1',
    args3: [{ type: 'input_statement', name: 'LIMITS', check: 'ygo_limits' }],
    previousStatement: 'ygo_band',
    nextStatement: 'ygo_band',
    colour: 60,
    tooltip:
      'The actions that run when the die lands in this range. Ranges must not share a result.\n\nCosts (optional) are paid when this result comes up ("Pay 500 LP, and if you do, ..."): if they cannot be paid, nothing happens. Only some costs work here: paying LP, discarding, sending from the hand, banishing, milling and Tributing.\n\nLimits (optional): once per turn or once per Duel (counted per card name; a result already used does nothing), and the locks "no Battle Phase", "no Special Summons" and "this card cannot attack", which last for the rest of the turn.'
  }
];
// Keys of those wrapper blocks; they are defined by WRAP_DEFS and skipped by defineCardBlocks.
const WRAP_KEYS = ['coin', 'call', 'dice_mult', 'dice_branch'];
// A die from the toolbox starts with two ranges, 1-3 and 4-6.
const band = (lo, hi, next) => ({
  type: 'ygo_band',
  fields: { LO: String(lo), HI: String(hi) },
  ...(next ? { next: { block: next } } : {})
});
// The toolbox entry of a block: starts with the catalogue's example values.
function toolboxBlock(cat, b) {
  const out = { kind: 'block', type: blockType(cat, b.key), fields: exampleFields(b) };
  if (cat === 'others' && b.key === 'dice_branch') out.inputs = { BANDS: { block: band(1, 3, band(4, 6)) } };
  return out;
}
// Registers one Blockly block type per card effect block in game-data.json.
function defineCardBlocks() {
  const defs = [];
  for (const [cat, label, colour] of CATS)
    for (const b of game.blocks[cat]) {
      if (cat === 'others' && WRAP_KEYS.includes(b.key)) continue;
      // The block reads as its effect text (shortened), with each setting where the text names it; the rest follow it.
      const params = paramsOf(b),
        args = [],
        placed = new Set();
      let text = (String(b.text || '').trim() || b.label || b.key.replace(/_/g, ' ')).replace(
        '{duration_text}',
        ' {duration}'
      );
      if (text.length > 72) text = text.slice(0, 72).replace(/\s+\S*$/, '') + '…';
      let msg = text.replace(/%/g, '%%').replace(/\{(\w+)\}/g, (all, k) => {
        if (params.includes(k) && !placed.has(k)) {
          placed.add(k);
          args.push(fieldFor(k));
          return `%${args.length}`;
        }
        if (NAME_KEYS.includes(k) && !placed.has('CARDS')) {
          placed.add('CARDS');
          args.push({ type: 'field_input', name: 'CARDS', text: '' });
          return `%${args.length}`;
        }
        return k === 's' ? '' : `[${k.replace(/_/g, ' ')}]`;
      });
      // A text cut short above can lose the placeholder: the box still comes.
      if (namesCards(b) && !placed.has('CARDS')) {
        args.push({ type: 'field_input', name: 'CARDS', text: '' });
        msg += ` · cards %${args.length}`;
      }
      for (const p of params)
        if (!placed.has(p)) {
          args.push(fieldFor(p));
          msg += ` · ${p === 'setcode' ? 'archetype' : p.replace(/_/g, ' ')} %${args.length}`;
        }
      const extras = extrasOf(b);
      let tip = `${b.label ? b.label + ' (' + b.key + ')' : b.key}: ${b.text || ''}`;
      if (params.includes('setcode'))
        tip += `\n\nArchetype (optional): only cards of that archetype, by its name: one of the game's ("Red-Eyes") or this mod's own ("New archetype…" on a card). The card text then names it unless you write your own.`;
      if (namesCards(b)) {
        delete extras.names;
        delete extras.codes;
        tip += `\n\nCards: ${oneCard(b) ? "the card's name or ID" : 'card names or IDs, separated by commas'} (the game's cards or this mod's).`;
      }
      if (Object.keys(extras).length) {
        args.push({ type: 'field_input', name: 'MORE', text: '' });
        msg += ` · extra settings %${args.length}`;
        tip += `

Extra settings (optional) are JSON, for example ${JSON.stringify(extras)}. Leave the box empty for the usual behaviour.`;
      }
      defs.push({
        type: blockType(cat, b.key),
        message0: msg,
        args0: args,
        previousStatement: 'ygo_' + cat,
        nextStatement: 'ygo_' + cat,
        colour,
        tooltip: tip
      });
    }
  defs.push(...WRAP_DEFS());
  defs.push({
    type: 'ygo_effect',
    message0: 'Effect %1',
    args0: [
      {
        type: 'field_dropdown',
        name: 'KIND',
        options: [
          ['activated (or a trigger)', 'activated'],
          ['always on', 'continuous'],
          ['a rule of the card', 'rule']
        ]
      }
    ],
    message1: 'conditions %1',
    args1: [{ type: 'input_statement', name: 'conds', check: 'ygo_conds' }],
    message2: 'costs %1',
    args2: [{ type: 'input_statement', name: 'costs', check: 'ygo_costs' }],
    message3: 'actions %1',
    args3: [{ type: 'input_statement', name: 'acts', check: 'ygo_acts' }],
    message4: 'limits %1',
    args4: [{ type: 'input_statement', name: 'limits', check: 'ygo_limits' }],
    message5: 'others %1',
    args5: [{ type: 'input_statement', name: 'others', check: 'ygo_others' }],
    colour: 230,
    tooltip: 'One effect of the card. Effects are read top to bottom.'
  });
  B().defineBlocksWithJsonArray(defs);
}

// ---- Relic blocks ----------------------------------------------------------------------------------------------------
const RELIC_PARTS = [
  ['when', 'When', 260],
  ['if', 'If', 200],
  ['do', 'Do', 120]
];
// mod_relic_blocks.FROM and FROM_FIELD: where a summon procedure summons from, where a cost takes cards from.
const FROM = [
  ['hand', 'your hand'],
  ['deck', 'your Deck'],
  ['hand_deck', 'your hand or Deck'],
  ['gy', 'your GY'],
  ['hand_gy', 'your hand or GY']
];
const FROM_FIELD = [
  ['hand_field', 'your hand and/or field'],
  ['hand', 'your hand'],
  ['field', 'your field']
];
const PROCEDURES = ['summon_procedure', 'summon_procedure_ignoring'];
// An archetype reads as the card text writes it: "Harpie" monsters (mod_relic_blocks._monster_name).
const monsterWord = m => (String(m).startsWith('set:') ? `"${m.slice(4)}"` : m);
// The archetypes a relic's monster menu offers: the mod's own, those its cards are in (by name too), those its relics
// already name, then the game's list. mod_relic_blocks.py knows every EDOPro archetype and the mods' own.
function relicArchetypes() {
  const names = [...ownArchetypes().map(r => r[1])];
  for (const c of project.files['cards/cards.json']?.add || [])
    for (const x of cardArchetypes(c)) if (!x.dropped) names.push(x.name);
  for (const m of JSON.stringify(project.files['relics.json'] || {}).matchAll(/"set:([^"]+)"/g)) names.push(m[1]);
  return [...new Set([...names, ...(game.relicBlocks.archetypes || [])])];
}
function relicMonsters() {
  return [
    ['any', 'any'],
    ...game.relicBlocks.races.map(r => [r, r]),
    ...game.relicBlocks.attributes.map(a => [a, a]),
    ...relicArchetypes().map(n => [`"${n}" archetype`, `set:${n}`])
  ];
}
// Blockly field definition for one relic block setting `k` described by `spec` (game-data.json relicBlocks).
function relicField(k, spec) {
  const name = 'P_' + k;
  if (spec.kind === 'number') return { type: 'field_number', name, value: spec.min ?? 0, min: spec.min, max: spec.max };
  // A card name (summon procedures and their costs; DwayneHardt, Dec 10: Blue-Eyes Radiance from blocks). The Check page and
  // the game report a name no card has.
  if (spec.kind === 'card') return { type: 'field_input', name, text: 'Blue-Eyes White Dragon', spellcheck: false };
  const options = {
    from: FROM.map(([v, t]) => [t, v]),
    from_field: FROM_FIELD.map(([v, t]) => [t, v]),
    whose: [
      ['your', 'you'],
      ["your opponent's", 'opponent'],
      ['each', 'each']
    ],
    side: [
      ['your', 'you'],
      ["your opponent's", 'opponent']
    ],
    // Archetypes (player question, Dec 10: "all Harpie monsters gain XX"): "set:<name>", checked by set code in the game.
    // A menu made each time it opens: the mod's own archetypes and those its cards are in come first (user, Dec 11).
    monster: relicMonsters
  }[spec.kind];
  return { type: 'field_dropdown', name, options };
}
// Registers one Blockly block type per relic block (when / if / do parts, mod_relic_blocks.py in the game).
function defineRelicBlocks() {
  const defs = [];
  for (const [part, , colour] of RELIC_PARTS)
    for (const b of game.relicBlocks[part]) {
      const args = [];
      const msg = b.text.replace(/%/g, '%%').replace(/\{(\w+)\}/g, (all, k) => {
        if (k === 's') return '';
        const spec = b.params[k];
        if (!spec) return '';
        args.push(relicField(k, spec));
        return `%${args.length}`;
      });
      defs.push({
        type: `ygo_relic_${part}__${b.key}`,
        message0: msg,
        args0: args,
        previousStatement: 'relic_' + part,
        nextStatement: part === 'when' ? null : 'relic_' + part,
        colour,
        tooltip: b.text
      });
    }
  defs.push({
    type: 'ygo_relic_effect',
    message0: 'Effect',
    message1: 'when %1',
    args1: [{ type: 'input_statement', name: 'when', check: 'relic_when' }],
    message2: 'if %1',
    args2: [{ type: 'input_statement', name: 'if', check: 'relic_if' }],
    message3: 'do %1',
    args3: [{ type: 'input_statement', name: 'do', check: 'relic_do' }],
    colour: 230,
    tooltip: 'One effect. Leave "when" empty for an effect that is always active during duels.'
  });
  B().defineBlocksWithJsonArray(defs);
  // Blocks that make a token get a token picker (tokens.js): the mod's Token cards, then the game's.
  const options = () =>
    [['— its own token', '']].concat(
      tokenList().map(t => [
        `${t.name}${t.mod ? ' (this mod)' : ''} · ${[t.race, t.attr].filter(Boolean).join('/')} ${t.atk}/${t.defense}`,
        String(t.id)
      ])
    );
  for (const key of Object.keys(game.tokenBlocks || {})) {
    const def = B().Blocks[blockType('acts', key)] || B().Blocks[blockType('others', key)];
    if (!def) continue;
    const init = def.init;
    def.init = function () {
      init.call(this);
      this.appendDummyInput('TOKEN_ROW').appendField('token').appendField(new (B().FieldDropdown)(options), 'TOKEN');
    };
  }
}

// Called once by app.js with game-data.json; also hands it to tokens.js.
export function setupBlocks(data) {
  game = data;
  setTokenGame(data);
}
// Registers all block types on first use (needs game data and Blockly).
function ensureDefined() {
  if (defined) return;
  paramInfo = collectParams();
  defineCardBlocks();
  defineRelicBlocks();
  defined = true;
}

// A new block from the toolbox starts with the catalogue's example values (blocks loaded from a mod keep exactly theirs).
function exampleFields(b) {
  const fields = {};
  for (const p of paramsOf(b)) {
    const allowed = (b.params || {})[p],
      v = (b.example || {})[p] ?? (Array.isArray(allowed) ? allowed[0] : allowed);
    if (v === undefined || v === false || v === '' || typeof v === 'object') continue;
    fields['P_' + p] = typeof v === 'boolean' ? 'TRUE' : String(v);
  }
  return fields;
}

// ---- JSON <-> workspace ----------------------------------------------------------------------------------------------
// Field text -> value: numbers and true/false become real numbers/booleans, everything else stays text.
const parse = v => {
  if (v === '' || v == null) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (v === 'true' || v === 'false') return v === 'true';
  return v;
};
// Builds a chain of Blockly blocks (connected top to bottom) from a list of effect JSON blocks.
function chain(items, typeOf, fieldsOf, inputsOf = () => null) {
  let head = null,
    tail = null;
  for (const item of items) {
    const type = typeOf(item);
    if (!type || !B().Blocks[type]) continue;
    const { _data, ...fields } = fieldsOf(item, type),
      block = { type, fields };
    if (_data) block.data = _data;
    const inputs = inputsOf(item, type);
    if (inputs && Object.keys(inputs).length) block.inputs = inputs;
    if (tail) tail.next = { block };
    else head = block;
    tail = block;
  }
  return head ? { block: head } : undefined;
}
// The actions a coin or die block holds, as nested chains (Tails; each range of the die).
const actChain = list => chain(list || [], x => blockType('acts', x.k), cardFields);
// The statement inputs of one die range (ygo_band): its actions, costs and limits.
const bandInputs = b => {
  const out = {},
    a = actChain(b.acts),
    c = chain(b.costs || [], x => blockType('costs', x.k), cardFields),
    l = chain(b.limits || [], x => blockType('limits', x.k), cardFields);
  if (a) out.ACTS = a;
  if (c) out.COSTS = c;
  if (l) out.LIMITS = l;
  return out;
};
// The nested statement inputs of a loaded block: TAILS (a coin or call block's Tails actions) and BANDS (a die block's
// ranges, one ygo_band each).
function wrapInputs(item) {
  const out = {};
  if (['coin', 'call'].includes(item.k) && item.tails_acts?.length) {
    const c = actChain(item.tails_acts);
    if (c) out.TAILS = c;
  }
  if (item.k === 'dice_branch' && item.bands?.length) {
    const c = chain(
      item.bands,
      () => 'ygo_band',
      b => ({ LO: String(b.lo), HI: String(b.hi) }),
      bandInputs
    );
    if (c) out.BANDS = c;
  }
  return out;
}
// A block keeps to an archetype and says nothing of it: its text names it ("Shadow Knight" monsters), which the player
// can still change in the block's filter setting.
function archetypeFilter(item) {
  const spec = Object.values(game.blocks)
      .flat()
      .find(x => x.key === item.k),
    text = String(spec?.text || '');
  if (!text.includes('{filter}')) return;
  const kind = item.kind,
    monster = kind === 'monster' || (!kind && /monster|summon|ATK|DEF|attack|Level|Tribut/i.test(text));
  const noun =
    kind === 'spell' ? 'Spell' : kind === 'trap' ? 'Trap' : kind === 'st' ? 'Spell/Trap' : monster ? 'monster' : 'card';
  const many =
    /\ball (other )?\{filter\}|\{filter\} (are|must)|any number of \{filter\}|up to \{n\} \{filter\}|\bother \{filter\}/.test(
      text
    ) ||
    (/\{n\} \{filter\}/.test(text) && Number(item.n) > 1);
  item.filter = `"${archetypeName(item.setcode) || item.setcode}" ${noun}${many ? 's' : ''}`;
}
// Settings that hold nested block lists (coin Tails actions, die ranges) and are read from inputs, not fields.
const NESTED = ['tails_acts', 'bands'];
// Field values for a loaded effect block: the picked token, and the "cards" text rebuilt from names/codes. `known` lists the keys already shown as fields; the rest go to the "extra settings" box (MORE) or, on blocks without one, to the block's hidden data (_data).
function cardFields(item, type) {
  const fields = {},
    known = new Set(),
    tok = tokenOf(item),
    picked = new Set(tok ? tokenKeys(item.k) : []);
  if (tok) {
    fields.TOKEN = String(tok.id);
    picked.forEach(k => known.add(k));
  }
  if (blockArgs(type).includes('CARDS')) {
    const board = item.board_name || (item.board != null && item.board !== '' ? String(item.board) : '');
    const names = item.names || (item.name ? [item.name] : board ? [board] : []);
    if (names.length) fields.CARDS = names.join(', ');
    ['names', 'codes', 'name', 'code', 'board', 'board_name'].forEach(k => known.add(k));
  }
  for (const input of B().Blocks[type] && blockArgs(type))
    if (input.startsWith('P_')) {
      const k = input.slice(2),
        v = item[k],
        options = dropdowns.get(type)?.get(input);
      if (picked.has(k)) continue;
      // A value a dropdown does not offer stays in "extra settings" (or the hidden data), so nothing is lost on save.
      if (
        v === undefined ||
        v === false ||
        v === '' ||
        typeof v === 'object' ||
        (options && !options.includes(String(v)))
      )
        continue;
      known.add(k);
      fields[input] =
        k === 'setcode' ? archetypeName(v) || String(v) : typeof v === 'boolean' ? (v ? 'TRUE' : 'FALSE') : v;
    }
  // A coin's Tails and a die's ranges are blocks inside the coin or die block, not settings.
  const nested = WRAP_KEYS.includes(item.k) && type === blockType('others', item.k);
  const more = Object.fromEntries(
      Object.entries(item).filter(([k]) => k !== 'k' && !known.has(k) && !(nested && NESTED.includes(k)))
    ),
    json = Object.keys(more).length ? JSON.stringify(more) : '';
  // Blocks without an "extra settings" box keep such values in the block's hidden data.
  if (blockArgs(type).includes('MORE')) fields.MORE = json;
  else if (json) fields._data = json;
  return fields;
}
// Per block type: its field names and each dropdown's allowed values, found by making one throw-away block.
const argCache = new Map(),
  dropdowns = new Map();
function blockArgs(type) {
  if (!argCache.has(type)) {
    const ws = new (B().Workspace)(),
      b = ws.newBlock(type),
      names = [],
      choices = new Map();
    for (const input of b.inputList)
      for (const f of input.fieldRow) {
        if (!f.name) continue;
        names.push(f.name);
        if (f instanceof B().FieldDropdown)
          choices.set(
            f.name,
            f.getOptions(false).map(o => String(o[1]))
          );
      }
    ws.dispose();
    argCache.set(type, names);
    dropdowns.set(type, choices);
  }
  return argCache.get(type);
}
// Reads a chain of Blockly blocks back into effect JSON: [{k, ...settings}]. Settings not shown as fields come back from the block's hidden data.
function readChain(block, prefix) {
  const out = [];
  for (let b = block; b; b = b.getNextBlock()) {
    const key = b.type.split('__')[1],
      item = { k: key };
    if (b.data)
      try {
        Object.assign(item, JSON.parse(b.data));
      } catch {}
    for (const input of b.inputList)
      for (const f of input.fieldRow) {
        if (!f.name) continue;
        if (f.name === 'CARDS') {
          delete item.names;
          delete item.codes;
          delete item.name;
          delete item.code;
          delete item.board;
          delete item.board_name;
          const t = String(f.getValue() || '').trim();
          if (!t) continue;
          const { codes, names } = readCards(t, key);
          item.codes = codes;
          item.names = names;
          const spec =
            game.blocks[prefix]?.find(x => x.key === key) ||
            Object.values(game.blocks)
              .flat()
              .find(x => x.key === key);
          if (spec && boardCard(spec)) {
            item.board = codes[0];
            item.board_name = names[0];
            delete item.codes;
            delete item.names;
          } else if (spec && oneCard(spec)) {
            item.code = codes[0];
            item.name = names[0];
            delete item.codes;
            delete item.names;
          }
          continue;
        }
        if (f.name === 'MORE') {
          const t = String(f.getValue() || '').trim();
          if (t)
            try {
              Object.assign(item, JSON.parse(t));
            } catch {
              throw Error(`The "extra settings" box of ${key} is not valid JSON.`);
            }
          continue;
        }
        if (f.name === 'P_setcode') {
          delete item.setcode;
          const v = readArchetype(f.getValue());
          if (v !== undefined) item.setcode = v;
          continue;
        }
        if (f.name.startsWith('P_')) {
          const raw = f.getValue();
          // A checkbox's value is the text TRUE / FALSE; an unticked box leaves the parameter out.
          if (f instanceof B().FieldCheckbox) {
            if (raw === 'TRUE') item[f.name.slice(2)] = true;
            continue;
          }
          const v = typeof raw === 'string' ? parse(raw) : raw;
          if (v !== undefined) item[f.name.slice(2)] = v;
        }
      }
    const token = b.getField('TOKEN')?.getValue();
    if (token) applyToken(item, token);
    if (item.setcode != null && !String(item.filter ?? '').trim()) archetypeFilter(item);
    if (b.getInput('TAILS')) {
      const t = readChain(b.getInputTargetBlock('TAILS'));
      if (t.length) item.tails_acts = t;
      else delete item.tails_acts;
    }
    if (b.getInput('BANDS')) {
      const bands = [];
      for (let r = b.getInputTargetBlock('BANDS'); r; r = r.getNextBlock()) {
        const x = {
          lo: Number(r.getFieldValue('LO')),
          hi: Number(r.getFieldValue('HI')),
          acts: readChain(r.getInputTargetBlock('ACTS'))
        };
        const costs = readChain(r.getInputTargetBlock('COSTS')),
          limits = readChain(r.getInputTargetBlock('LIMITS'));
        if (costs.length) x.costs = costs;
        if (limits.length) x.limits = limits;
        bands.push(x);
      }
      // A die result's own costs and limits (mod_hooks.band_extras_problem): only what works while the effect resolves.
      const dr = game.dieResults || { costs: [], once: {}, locks: {} },
        okLimits = [...Object.keys(dr.once), ...Object.keys(dr.locks)];
      for (const x of bands) {
        const where = `The die's ${x.lo}${x.lo === x.hi ? '' : '-' + x.hi}`,
          label = (cat, k) => game.blocks[cat].find(g => g.key === k)?.text || k;
        const cost = (x.costs || []).find(c => !dr.costs.includes(c.k));
        if (cost)
          throw Error(
            `${where} cannot pay "${label('costs', cost.k)}" when it comes up. It can pay LP, discard, send from the hand, banish, mill or Tribute.`
          );
        const lim = (x.limits || []).find(c => !okLimits.includes(c.k));
        if (lim)
          throw Error(
            `${where} cannot use the limit "${label('limits', lim.k)}". It can use once per turn, once per Duel, no Battle Phase, no Special Summons or "this card cannot attack".`
          );
        if ((x.limits || []).filter(c => c.k in dr.once).length > 1)
          throw Error(`${where} has both once per turn and once per Duel.`);
      }
      for (const x of bands)
        if (x.lo > x.hi) throw Error(`A die range reads ${x.lo} to ${x.hi}: put the lower result first.`);
      const seen = bands.flatMap(x => Array.from({ length: x.hi - x.lo + 1 }, (_, i) => x.lo + i));
      if (new Set(seen).size !== seen.length) throw Error('Two ranges of the die share a result.');
      if (bands.length) item.bands = bands;
      else delete item.bands;
    }
    out.push(item);
  }
  return out;
}

// A workspace state for a card's effects or a relic's block effects.
function buildState(kind, owner) {
  const state = { blocks: { languageVersion: 0, blocks: [] } };
  if (kind === 'card')
    (owner.effects || []).forEach((e, i) => {
      const inputs = {};
      for (const [cat] of CATS) {
        const c = chain(e[cat] || [], x => blockType(cat, x.k), cardFields, cat === 'others' ? wrapInputs : undefined);
        if (c) inputs[cat] = c;
      }
      state.blocks.blocks.push({
        type: 'ygo_effect',
        x: 20,
        y: 20 + i * 260,
        fields: { KIND: e.kind || 'activated' },
        inputs
      });
    });
  else
    (owner.blocks || []).forEach((e, i) => {
      const inputs = {};
      // A relic block's settings become its Blockly fields P_<setting>; `k` is the block type itself.
      const rf = x =>
        Object.fromEntries(
          Object.entries(x)
            .filter(([k]) => k !== 'k')
            .map(([k, v]) => ['P_' + k, v])
        );
      const w = chain(e.when ? [e.when] : [], x => `ygo_relic_when__${x.k}`, rf),
        c = chain(e.if || [], x => `ygo_relic_if__${x.k}`, rf),
        d = chain(e.do || [], x => `ygo_relic_do__${x.k}`, rf);
      if (w) inputs.when = w;
      if (c) inputs.if = c;
      if (d) inputs.do = d;
      state.blocks.blocks.push({ type: 'ygo_relic_effect', x: 20, y: 20 + i * 220, inputs });
    });
  return state;
}
// Effects read back from a workspace, top to bottom.
function readWorkspace(kind, ws) {
  const tops = ws.getTopBlocks(true);
  if (kind === 'card')
    return tops
      .filter(b => b.type === 'ygo_effect')
      .map(b => {
        const e = { kind: b.getFieldValue('KIND') };
        for (const [cat] of CATS) e[cat] = readChain(b.getInputTargetBlock(cat), cat);
        return e;
      });
  return tops
    .filter(b => b.type === 'ygo_relic_effect')
    .map(b => {
      const when = readChain(b.getInputTargetBlock('when'))[0];
      return { when, if: readChain(b.getInputTargetBlock('if')), do: readChain(b.getInputTargetBlock('do')) };
    });
}
// For tests: load a value into a workspace without a window, and read it back.
export function roundTrip(kind, owner) {
  ensureDefined();
  const ws = new (B().Workspace)();
  try {
    B().serialization.workspaces.load(buildState(kind, owner), ws);
    return readWorkspace(kind, ws);
  } finally {
    ws.dispose();
  }
}

// ---- The editor window -----------------------------------------------------------------------------------------------
// kind: 'card' (value = card), 'relic' (value = relic) or 'curse' (value = curse: relic blocks that last one duel, so no
// shop or after-duel blocks, mod_hooks._curse_lua). onSave(newValue) gets effects / blocks.
export function openBlockEditor(kind, owner, onSave) {
  if (!B()) {
    toast('The block editor could not load (vendor/blockly).', { level: 'error' });
    return;
  }
  ensureDefined();
  // The relic blocks of one part (when/if/do); a curse's editor leaves out those a curse cannot take (curseOnly below).
  const RB = part => game.relicBlocks[part].filter(b => kind !== 'curse' || !curseOnly(part, b.key));
  const search = el('input', {
    type: 'search',
    placeholder: kind === 'card' ? 'Search blocks (e.g. draw, destroy, flip)' : 'Search blocks'
  });
  const preview = el('p', { class: 'block-preview' }),
    area = el('div', { class: 'blockly-area' });
  const save = el('button', { type: 'button', class: 'primary', text: 'Save' }),
    cancel = el('button', { type: 'button', text: 'Cancel' });
  const overlay = el(
    'div',
    { class: 'block-editor' },
    el(
      'div',
      { class: 'block-editor-bar' },
      el('strong', {
        text:
          kind === 'card'
            ? `Effects of ${owner.name || 'the card'}`
            : `Effect of ${owner.name || (kind === 'curse' ? 'the curse' : 'the relic')}`
      }),
      search,
      cancel,
      save
    ),
    area,
    preview
  );
  document.body.append(overlay);
  const slot = kind === 'card' ? SLOTS_BY_TYPE(owner) : null;
  // Every word of the search must be in the block's key, label or text ("lp gain" finds "gain {n} LP"); "_" counts as a space.
  const words = q => q.replace(/_/g, ' ').split(/\s+/).filter(Boolean);
  const match = (b, q) => {
    if (!q) return true;
    const hay = `${b.key} ${b.label || ''} ${b.text || ''}`.toLowerCase().replace(/_/g, ' ');
    return words(q).every(w => hay.includes(w));
  };
  const found = { kind: 'category', name: 'Found', colour: '#bcdff6', custom: 'YGO_FOUND', toolboxitemid: 'ygo-found' };
  const toolbox = {
    kind: 'categoryToolbox',
    contents:
      kind === 'card'
        ? [
            found,
            { kind: 'category', name: 'Effect', colour: '230', contents: [{ kind: 'block', type: 'ygo_effect' }] },
            ...CATS.map(([cat, label, colour]) => ({
              kind: 'category',
              name: label,
              colour: String(colour),
              custom: 'YGO_' + cat
            }))
          ]
        : [
            found,
            {
              kind: 'category',
              name: 'Effect',
              colour: '230',
              contents: [{ kind: 'block', type: 'ygo_relic_effect' }]
            },
            ...RELIC_PARTS.map(([part, label, colour]) => ({
              kind: 'category',
              name: label,
              colour: String(colour),
              custom: 'RELIC_' + part
            }))
          ]
  };
  const ws = B().inject(area, {
    toolbox,
    sounds: false,
    media: 'vendor/blockly/media/',
    trashcan: true,
    zoom: { controls: true, wheel: true, startScale: 0.85 },
    move: { scrollbars: true, drag: true, wheel: false },
    grid: { spacing: 24, length: 2, colour: '#24414e', snap: false }
  });
  // Category contents follow the search box; card blocks show only those that fit the card (at most 80 at a time).
  for (const [cat] of CATS)
    ws.registerToolboxCategoryCallback('YGO_' + cat, () => {
      const q = search.value.trim().toLowerCase();
      const list = game.blocks[cat].filter(b => (!b.fits?.length || b.fits.includes(slot)) && match(b, q)).slice(0, 80);
      const blocks = list.map(b => toolboxBlock(cat, b));
      if (cat === 'others' && list.some(b => b.key === 'dice_branch'))
        blocks.push({ kind: 'block', type: 'ygo_band', fields: { LO: '1', HI: '6' } });
      return blocks.length ? blocks : [{ kind: 'label', text: 'No block matches the search.' }];
    });
  for (const [part] of RELIC_PARTS)
    ws.registerToolboxCategoryCallback('RELIC_' + part, () => {
      const q = search.value.trim().toLowerCase();
      return RB(part)
        .filter(b => match(b, q))
        .map(b => ({ kind: 'block', type: `ygo_relic_${part}__${b.key}` }));
    });
  // "Found": the blocks of every category that match the search, with a label per category (user 2026-12-07: the
  // search bar did nothing until a category was open).
  ws.registerToolboxCategoryCallback('YGO_FOUND', () => {
    const q = search.value.trim().toLowerCase();
    if (!q) return [{ kind: 'label', text: 'Type in the search box to find blocks.' }];
    const out = [];
    if (kind === 'card')
      for (const [cat, label] of CATS) {
        const list = game.blocks[cat]
          .filter(b => (!b.fits?.length || b.fits.includes(slot)) && match(b, q))
          .slice(0, 40);
        if (list.length) out.push({ kind: 'label', text: label }, ...list.map(b => toolboxBlock(cat, b)));
      }
    else
      for (const [part, label] of RELIC_PARTS) {
        const list = RB(part).filter(b => match(b, q));
        if (list.length)
          out.push(
            { kind: 'label', text: label },
            ...list.map(b => ({ kind: 'block', type: `ygo_relic_${part}__${b.key}` }))
          );
      }
    return out.length ? out : [{ kind: 'label', text: 'No block matches the search.' }];
  });
  // The toolbox is filtered 120 ms after the last keystroke, by selecting the "Found" category again.
  let typing = 0;
  search.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const tb = ws.getToolbox(),
        q = search.value.trim(),
        sel = tb.getSelectedItem(),
        foundItem = tb.getToolboxItemById('ygo-found');
      if (q && foundItem) {
        tb.clearSelection();
        tb.setSelectedItem(foundItem);
      } else if (sel) {
        tb.clearSelection();
        if (sel !== foundItem) tb.setSelectedItem(sel);
      }
      search.focus();
    }, 120);
  };
  search.onkeydown = e => {
    if (e.key === 'Escape' && search.value) {
      e.stopPropagation();
      search.value = '';
      search.oninput();
    }
  };
  B().serialization.workspaces.load(buildState(kind, owner), ws);
  const read = () => readWorkspace(kind, ws);
  // The line under the workspace: the relic's text, or for a card how many effects will be saved; a block error shows
  // instead.
  const update = () => {
    try {
      const v = read();
      preview.textContent =
        kind !== 'card'
          ? relicText(v)
          : `${v.length} effect${v.length === 1 ? '' : 's'}. Blocks not inside an Effect block are not saved.`;
      preview.classList.remove('error');
    } catch (e) {
      preview.textContent = e.message;
      preview.classList.add('error');
    }
  };
  ws.addChangeListener(e => {
    if (!e.isUiEvent) update();
  });
  update();
  const close = () => {
    ws.dispose();
    overlay.remove();
  };
  cancel.onclick = close;
  save.onclick = () => {
    let v;
    try {
      v = read();
    } catch (e) {
      toast(e.message, { level: 'error' });
      return;
    }
    if (kind !== 'card' && v.some(e => !e.do?.length)) {
      toast(`Every ${kind} effect needs at least one "do" block.`, { level: 'error' });
      return;
    }
    const bad =
      kind === 'card'
        ? null
        : v.flatMap(e =>
            !e.when || e.when.k === 'always' ? (e.do || []).filter(b => !game.relicBlocks.always.includes(b.k)) : []
          )[0];
    if (bad) {
      toast(
        `An effect with no "when" block is always active, and "${
          RB('do')
            .find(b => b.key === bad.k)
            ?.text.replace(/\{(\w+)\}/g, '…') || bad.k
        }" cannot be always active: give that effect a "when" block.`,
        { level: 'error', seconds: 8 }
      );
      return;
    }
    if (kind === 'curse' && v.some(e => curseOnly('when', e.when?.k) || (e.do || []).some(b => curseOnly('do', b.k)))) {
      toast('A curse lasts one duel: take out the shop and after-duel blocks.', { level: 'error' });
      return;
    }
    onSave(v);
    close();
  };
}

// Blocks a curse cannot take: shop and after-duel moments, run coins and LP, and shop amounts.
const curseOnly = (part, key) =>
  part === 'when'
    ? game.relicBlocks.campaignWhens.includes(key)
    : part === 'do' && (game.relicBlocks.campaignActions.includes(key) || game.relicBlocks.passive.includes(key));
// The relic's text, as the game writes it (mod_relic_blocks.text).
export function relicText(effects) {
  const W = { you: 'your', opponent: "your opponent's", each: 'each' },
    cat = part => Object.fromEntries(game.relicBlocks[part].map(b => [b.key, b.text]));
  // Fills one block's text template ({card}, {from}, {whose}, {n}...) with the block's settings.
  const fill = (text, b, always) =>
    text
      .replace('{card}', `"${b.card || ''}"`)
      .replace('{from_field}', (FROM_FIELD.find(x => x[0] === (b.from_field || 'hand_field')) || FROM_FIELD[0])[1])
      .replace('{from}', (FROM.find(x => x[0] === (b.from || 'hand')) || FROM[0])[1])
      .replace('{whose}', W[b.whose || 'you'])
      .replace('{side} draws', (b.side || 'you') === 'you' ? 'you draw' : 'your opponent draws')
      .replace('{side}', (b.side || 'you') === 'you' ? 'your' : "your opponent's")
      .replace(
        '{monster} monsters',
        !b.monster || b.monster === 'any' ? 'Monsters' : `${monsterWord(b.monster)} monsters`
      )
      .replace(
        ' {monster} monster',
        !b.monster || b.monster === 'any' ? ' monster' : ` ${monsterWord(b.monster)} monster`
      )
      .replace('{duration}', '')
      .replace('{n}', Number(b.n ?? 0).toLocaleString('en-US'))
      .replace('{s}', b.n === 1 ? '' : 's')
      .replace(b.n === 1 ? /1 (additional )?coins/ : /$^/, '1 $1coin')
      .replace('1 undefinedcoin', '1 coin');
  const W2 = cat('when'),
    I = cat('if'),
    D = cat('do');
  return (effects || [])
    .map(e => {
      // "Once per turn: You can send 3 ... to the GY; Special Summon 1 ..." (mod_relic_blocks._procedure_text).
      if (PROCEDURES.includes(e.when?.k)) {
        const ifs = e.if || [],
          limit = ifs.some(b => b.k === 'once_per_turn')
            ? 'Once per turn'
            : ifs.some(b => b.k === 'once_per_duel')
              ? 'Once per duel'
              : '';
        // Blocks named cost_* in `if` are the procedure's costs, written apart from its conditions.
        const isCost = b => b.k.startsWith('cost_'),
          conds = ifs
            .filter(b => !isCost(b) && !['once_per_turn', 'once_per_duel', 'chance'].includes(b.k))
            .map(b => fill(I[b.k] || b.k, b)),
          costs = ifs.filter(isCost).map(b => fill(I[b.k] || b.k, b));
        const summon = fill(W2[e.when.k], e.when).replace(/^You can /, ''),
          head = [limit, conds.length ? (limit ? 'if ' : 'If ') + conds.join(' and ') : ''].filter(Boolean).join(', ');
        let s =
          (head ? head + ': ' : '') + 'You can ' + (costs.length ? costs.join(' and ') + '; ' + summon : summon) + '.';
        for (const b of e.do || []) {
          const a = fill(D[b.k] || b.k, b);
          s += ' ' + (b.k.startsWith('it_') ? a.charAt(0).toUpperCase() + a.slice(1) : 'Then, ' + a) + '.';
        }
        return s;
      }
      const always = !e.when || e.when.k === 'always',
        limits = (e.if || []).filter(b => ['once_per_turn', 'once_per_duel', 'chance'].includes(b.k)),
        conds = (e.if || []).filter(b => !limits.includes(b)).map(b => fill(I[b.k] || b.k, b));
      const acts = (e.do || []).map(b => fill(D[b.k] || b.k, b, always));
      let body = acts.join(', then ');
      // Lasting effects are separate statements ("Shop prices are 10% lower. Shops offer 1 additional relic").
      let s = always
        ? conds.length
          ? 'While ' + conds.join(' and ') + ', ' + acts.join(', and ')
          : acts.map(a => a.charAt(0).toUpperCase() + a.slice(1)).join('. ')
        : `${fill(W2[e.when.k] || e.when.k, e.when)}: ${conds.length ? 'if ' + conds.join(' and ') + ', ' : ''}${body}`;
      if (limits.length) s += ` (${limits.map(b => fill(I[b.k], b)).join(', ')})`;
      return s + '.';
    })
    .join(' ');
}
