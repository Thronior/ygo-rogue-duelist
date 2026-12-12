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
const namesCards = block => NAME_KEYS.some(key => String(block.text || '').includes(`{${key}}`));
// True for a block whose text has the {board} slot (one card, see above).
const boardCard = block => String(block.text || '').includes('{board}');
// True when the slot names exactly one card: {name} or {board}, and no {names}/{names_or}.
const oneCard = block =>
  (String(block.text || '').includes('{name}') || boardCard(block)) &&
  !/\{names(_or)?\}/.test(String(block.text || ''));
// Lower-cased card name -> [id, name], and id -> name, for the game's cards and this mod's own.
function cardLookup() {
  const byName = new Map(),
    byId = new Map();
  for (const card of game.cards || []) {
    byName.set(String(card[1]).toLowerCase(), [card[0], card[1]]);
    byId.set(card[0], card[1]);
  }
  for (const card of project.files['cards/cards.json']?.add || [])
    if (card.id && card.name) {
      byName.set(String(card.name).toLowerCase(), [Number(card.id), card.name]);
      byId.set(Number(card.id), card.name);
    }
  return { byName, byId };
}
// Turns the text in a "cards" box (names or ids, comma separated) into the {codes, names} arrays the block stores; throws a readable error for an unknown name.
function readCards(text, key) {
  const { byName, byId } = cardLookup(),
    codes = [],
    names = [];
  for (const raw of String(text || '').split(/[,;\n]+/)) {
    const name = raw.trim().replace(/^"|"$/g, '');
    if (!name) continue;
    const hit =
      /^\d+$/.test(name) && byId.has(Number(name))
        ? [Number(name), byId.get(Number(name))]
        : byName.get(name.toLowerCase());
    if (!hit) throw Error(`${key}: no card is named "${name}" (use the card's exact name or its ID).`);
    codes.push(hit[0]);
    names.push(hit[1]);
  }
  return { codes, names };
}
// Blockly is loaded as a global by vendor/blockly (not imported); null before it has loaded.
const blockly = () => globalThis.Blockly;
// The five groups of card effect blocks, as keys of game-data.json blocks and of an effect ({conds, costs, acts, limits, others}): [key, toolbox label, Blockly colour hue].
const CATS = [
  ['conds', 'Conditions', 200],
  ['costs', 'Costs', 20],
  ['acts', 'Actions', 120],
  ['limits', 'Limits', 290],
  ['others', 'Others', 60]
];
// Which card slot (s_/t_/m_ ids in the game's randomizer) a card of this type and sub-type belongs in.
const SLOTS_BY_TYPE = card =>
  card.type === 'Spell Card'
    ? {
        Normal: 's_normal',
        'Quick-Play': 's_quick',
        Continuous: 's_cont',
        Equip: 's_equip',
        Field: 's_field',
        Ritual: 's_ritual'
      }[card.race] || 's_normal'
    : card.type === 'Trap Card'
      ? { Normal: 't_normal', Continuous: 't_cont', Counter: 't_counter' }[card.race] || 't_normal'
      : /Fusion/.test(card.type)
        ? 'm_fusion'
        : /Ritual/.test(card.type)
          ? 'm_ritual'
          : 'm_main';
// Parameter names that are numbers: typed as text fields but saved as numbers.
const NUMBER =
  /^(n|atk|def|atk_min|atk_max|def_min|def_max|level|lvl|level_min|level_max|amount|count|cap|turns|value|lp)$/;
// Module state: block types registered once; `game` = game-data.json; `paramInfo` = what values each parameter takes (collectParams).
// A setting whose values the catalogue lists (24 at most) becomes a dropdown; more stays a text box.
const MAX_DROPDOWN_VALUES = 24;
// A block's effect text is cut to 72 characters on the block (at a word end, with "…").
const MAX_BLOCK_TEXT = 72;
// Spacing of the loaded effects on the workspace: 20 px from the corner, each card effect 260 px below the last (a
// relic effect 220 px).
const WORKSPACE_MARGIN = 20;
const CARD_EFFECT_SPACING = 260;
const RELIC_EFFECT_SPACING = 220;
// A category shows at most 80 matching card blocks; "Found" shows 40 of each category.
const MAX_CATEGORY_BLOCKS = 80;
const MAX_FOUND_BLOCKS = 40;
// The toolbox is filtered this long after the last keystroke.
const SEARCH_DELAY_MS = 120;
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
  const add = (key, value) => {
    const info = (seen[key] ??= { values: new Set(), types: new Set() });
    info.types.add(Array.isArray(value) ? 'list' : typeof value);
    if (typeof value === 'string') info.values.add(value);
    if (Array.isArray(value) && value.every(item => typeof item === 'string'))
      value.forEach(item => info.values.add(item));
  };
  // A block's "params" lists the values each setting may take; its "example" is one filled-in use.
  for (const [cat] of CATS)
    for (const block of game.blocks[cat]) {
      for (const [key, value] of Object.entries(block.example || {})) add(key, value);
      for (const [key, values] of Object.entries(block.params || {}))
        for (const value of Array.isArray(values) ? values : [values]) add(key, value);
    }
  // The game's real cards as blocks hold every value the blocks really take ("field", "deck", "banish"...).
  for (const recreation of Object.values(game.recreations || {}))
    for (const effect of recreation.effects || [])
      for (const [cat] of CATS)
        for (const block of effect[cat] || [])
          for (const [key, value] of Object.entries(block)) if (key !== 'k') add(key, value);
  return seen;
}
// Blockly type name of a block: ygo_<category>__<block key>. The key part is what the effect JSON stores as `k` (readChain splits on '__').
const blockType = (cat, key) => `ygo_${cat}__${key}`;
// The list or object settings a block takes, with one example value each (for the "extra settings" tooltip).
function extrasOf(block) {
  const out = {};
  for (const [key, value] of Object.entries(block.example || {}))
    if (value && typeof value === 'object') out[key] = value;
  for (const [key, value] of Object.entries(block.params || {}))
    if (!(key in out) && paramInfo[key] && (paramInfo[key].types.has('list') || paramInfo[key].types.has('object')))
      out[key] = Array.isArray(value) ? value[0] : value;
  return out;
}
// Parameters that become their own fields on the block (everything but lists, objects and card names).
function paramsOf(block) {
  const keys = new Set([...Object.keys(block.params || {}), ...Object.keys(block.example || {})]);
  for (const match of String(block.text || '').matchAll(/\{(\w+)\}/g))
    if (!['s', 'verb', 'summon_side'].includes(match[1]) && paramInfo[match[1]]) keys.add(match[1]);
  // Lists and objects (names, codes, methods...) go in the "extra settings" box as JSON.
  return [...keys].filter(
    key =>
      paramInfo[key] &&
      !paramInfo[key].types.has('list') &&
      !paramInfo[key].types.has('object') &&
      !(namesCards(block) && NAME_KEYS.includes(key)) &&
      !(boardCard(block) && key === 'board_name')
  );
}
// Fields start empty: an empty field (or an unticked box, or "—") means the parameter is not set, so loading and saving
// never adds a value the effect did not have. Numbers are typed as text for the same reason.
function fieldFor(key) {
  const info = paramInfo[key],
    name = 'P_' + key;
  // An archetype (user, Dec 11): typed as its name, the game's or the mod's own; saved as its set code.
  if (key === 'setcode') return { type: 'field_input', name, text: '', spellcheck: false };
  // How long an ATK/DEF change lasts (randomizer.STAT_DURATIONS), in words; empty is the game's default, the End Phase.
  if (key === 'duration' && game.statDurations)
    return {
      type: 'field_dropdown',
      name,
      options: Object.entries(game.statDurations).map(([value, text]) => [
        text.trim() || 'permanently',
        value === 'end_phase' ? '' : value
      ])
    };
  if (info?.types.has('boolean')) return { type: 'field_checkbox', name, checked: false };
  if (
    !NUMBER.test(key) &&
    !info?.types.has('number') &&
    info &&
    info.values.size &&
    info.values.size <= MAX_DROPDOWN_VALUES &&
    key !== 'filter'
  )
    return {
      type: 'field_dropdown',
      name,
      options: [
        ['—', ''],
        ...[...info.values]
          .filter(Boolean)
          .sort()
          .map(value => [value, value])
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
      {
        type: 'field_dropdown',
        name: 'LO',
        options: [1, 2, 3, 4, 5, 6].map(result => [String(result), String(result)])
      },
      {
        type: 'field_dropdown',
        name: 'HI',
        options: [1, 2, 3, 4, 5, 6].map(result => [String(result), String(result)])
      }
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
function toolboxBlock(cat, block) {
  const out = { kind: 'block', type: blockType(cat, block.key), fields: exampleFields(block) };
  if (cat === 'others' && block.key === 'dice_branch') out.inputs = { BANDS: { block: band(1, 3, band(4, 6)) } };
  return out;
}
// Registers one Blockly block type per card effect block in game-data.json.
function defineCardBlocks() {
  const defs = [];
  for (const [cat, label, colour] of CATS)
    for (const block of game.blocks[cat]) {
      if (cat === 'others' && WRAP_KEYS.includes(block.key)) continue;
      // The block reads as its effect text (shortened), with each setting where the text names it; the rest follow it.
      const params = paramsOf(block),
        args = [],
        placed = new Set();
      let text = (String(block.text || '').trim() || block.label || block.key.replace(/_/g, ' ')).replace(
        '{duration_text}',
        ' {duration}'
      );
      if (text.length > MAX_BLOCK_TEXT) text = text.slice(0, MAX_BLOCK_TEXT).replace(/\s+\S*$/, '') + '…';
      let message = text.replace(/%/g, '%%').replace(/\{(\w+)\}/g, (all, key) => {
        if (params.includes(key) && !placed.has(key)) {
          placed.add(key);
          args.push(fieldFor(key));
          return `%${args.length}`;
        }
        if (NAME_KEYS.includes(key) && !placed.has('CARDS')) {
          placed.add('CARDS');
          args.push({ type: 'field_input', name: 'CARDS', text: '' });
          return `%${args.length}`;
        }
        return key === 's' ? '' : `[${key.replace(/_/g, ' ')}]`;
      });
      // A text cut short above can lose the placeholder: the box still comes.
      if (namesCards(block) && !placed.has('CARDS')) {
        args.push({ type: 'field_input', name: 'CARDS', text: '' });
        message += ` · cards %${args.length}`;
      }
      for (const param of params)
        if (!placed.has(param)) {
          args.push(fieldFor(param));
          message += ` · ${param === 'setcode' ? 'archetype' : param.replace(/_/g, ' ')} %${args.length}`;
        }
      const extras = extrasOf(block);
      let tooltip = `${block.label ? block.label + ' (' + block.key + ')' : block.key}: ${block.text || ''}`;
      if (params.includes('setcode'))
        tooltip += `\n\nArchetype (optional): only cards of that archetype, by its name: one of the game's ("Red-Eyes") or this mod's own ("New archetype…" on a card). The card text then names it unless you write your own.`;
      if (namesCards(block)) {
        delete extras.names;
        delete extras.codes;
        tooltip += `\n\nCards: ${oneCard(block) ? "the card's name or ID" : 'card names or IDs, separated by commas'} (the game's cards or this mod's).`;
      }
      if (Object.keys(extras).length) {
        args.push({ type: 'field_input', name: 'MORE', text: '' });
        message += ` · extra settings %${args.length}`;
        tooltip += `

Extra settings (optional) are JSON, for example ${JSON.stringify(extras)}. Leave the box empty for the usual behaviour.`;
      }
      defs.push({
        type: blockType(cat, block.key),
        message0: message,
        args0: args,
        previousStatement: 'ygo_' + cat,
        nextStatement: 'ygo_' + cat,
        colour,
        tooltip: tooltip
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
  blockly().defineBlocksWithJsonArray(defs);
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
const monsterWord = monster => (String(monster).startsWith('set:') ? `"${monster.slice(4)}"` : monster);
// The archetypes a relic's monster menu offers: the mod's own, those its cards are in (by name too), those its relics
// already name, then the game's list. mod_relic_blocks.py knows every EDOPro archetype and the mods' own.
function relicArchetypes() {
  const names = [...ownArchetypes().map(archetype => archetype[1])];
  for (const card of project.files['cards/cards.json']?.add || [])
    for (const archetype of cardArchetypes(card)) if (!archetype.dropped) names.push(archetype.name);
  for (const match of JSON.stringify(project.files['relics.json'] || {}).matchAll(/"set:([^"]+)"/g))
    names.push(match[1]);
  return [...new Set([...names, ...(game.relicBlocks.archetypes || [])])];
}
function relicMonsters() {
  return [
    ['any', 'any'],
    ...game.relicBlocks.races.map(race => [race, race]),
    ...game.relicBlocks.attributes.map(attribute => [attribute, attribute]),
    ...relicArchetypes().map(name => [`"${name}" archetype`, `set:${name}`])
  ];
}
// Blockly field definition for one relic block setting `k` described by `spec` (game-data.json relicBlocks).
function relicField(key, spec) {
  const name = 'P_' + key;
  if (spec.kind === 'number') return { type: 'field_number', name, value: spec.min ?? 0, min: spec.min, max: spec.max };
  // A card name (summon procedures and their costs; DwayneHardt, Dec 10: Blue-Eyes Radiance from blocks). The Check page and
  // the game report a name no card has.
  if (spec.kind === 'card') return { type: 'field_input', name, text: 'Blue-Eyes White Dragon', spellcheck: false };
  const options = {
    from: FROM.map(([value, label]) => [label, value]),
    from_field: FROM_FIELD.map(([value, label]) => [label, value]),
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
    for (const block of game.relicBlocks[part]) {
      const args = [];
      const message = block.text.replace(/%/g, '%%').replace(/\{(\w+)\}/g, (all, key) => {
        if (key === 's') return '';
        const spec = block.params[key];
        if (!spec) return '';
        args.push(relicField(key, spec));
        return `%${args.length}`;
      });
      defs.push({
        type: `ygo_relic_${part}__${block.key}`,
        message0: message,
        args0: args,
        previousStatement: 'relic_' + part,
        nextStatement: part === 'when' ? null : 'relic_' + part,
        colour,
        tooltip: block.text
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
  blockly().defineBlocksWithJsonArray(defs);
  // Blocks that make a token get a token picker (tokens.js): the mod's Token cards, then the game's.
  const options = () =>
    [['— its own token', '']].concat(
      tokenList().map(token => [
        `${token.name}${token.mod ? ' (this mod)' : ''} · ${[token.race, token.attr].filter(Boolean).join('/')} ${token.atk}/${token.defense}`,
        String(token.id)
      ])
    );
  for (const key of Object.keys(game.tokenBlocks || {})) {
    const def = blockly().Blocks[blockType('acts', key)] || blockly().Blocks[blockType('others', key)];
    if (!def) continue;
    const init = def.init;
    def.init = function () {
      init.call(this);
      this.appendDummyInput('TOKEN_ROW')
        .appendField('token')
        .appendField(new (blockly().FieldDropdown)(options), 'TOKEN');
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
function exampleFields(block) {
  const fields = {};
  for (const param of paramsOf(block)) {
    const allowed = (block.params || {})[param],
      value = (block.example || {})[param] ?? (Array.isArray(allowed) ? allowed[0] : allowed);
    if (value === undefined || value === false || value === '' || typeof value === 'object') continue;
    fields['P_' + param] = typeof value === 'boolean' ? 'TRUE' : String(value);
  }
  return fields;
}

// ---- JSON <-> workspace ----------------------------------------------------------------------------------------------
// Field text -> value: numbers and true/false become real numbers/booleans, everything else stays text.
const parse = text => {
  if (text === '' || text == null) return undefined;
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  if (text === 'true' || text === 'false') return text === 'true';
  return text;
};
// Builds a chain of Blockly blocks (connected top to bottom) from a list of effect JSON blocks.
function chain(items, typeOf, fieldsOf, inputsOf = () => null) {
  let head = null,
    tail = null;
  for (const item of items) {
    const type = typeOf(item);
    if (!type || !blockly().Blocks[type]) continue;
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
const actChain = list => chain(list || [], block => blockType('acts', block.k), cardFields);
// The statement inputs of one die range (ygo_band): its actions, costs and limits.
const bandInputs = band => {
  const out = {},
    acts = actChain(band.acts),
    costs = chain(band.costs || [], block => blockType('costs', block.k), cardFields),
    limits = chain(band.limits || [], block => blockType('limits', block.k), cardFields);
  if (acts) out.ACTS = acts;
  if (costs) out.COSTS = costs;
  if (limits) out.LIMITS = limits;
  return out;
};
// The nested statement inputs of a loaded block: TAILS (a coin or call block's Tails actions) and BANDS (a die block's
// ranges, one ygo_band each).
function wrapInputs(item) {
  const out = {};
  if (['coin', 'call'].includes(item.k) && item.tails_acts?.length) {
    const nested = actChain(item.tails_acts);
    if (nested) out.TAILS = nested;
  }
  if (item.k === 'dice_branch' && item.bands?.length) {
    const nested = chain(
      item.bands,
      () => 'ygo_band',
      band => ({ LO: String(band.lo), HI: String(band.hi) }),
      bandInputs
    );
    if (nested) out.BANDS = nested;
  }
  return out;
}
// A block keeps to an archetype and says nothing of it: its text names it ("Shadow Knight" monsters), which the player
// can still change in the block's filter setting.
function archetypeFilter(item) {
  const spec = Object.values(game.blocks)
      .flat()
      .find(block => block.key === item.k),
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
    token = tokenOf(item),
    picked = new Set(token ? tokenKeys(item.k) : []);
  if (token) {
    fields.TOKEN = String(token.id);
    picked.forEach(key => known.add(key));
  }
  if (blockArgs(type).includes('CARDS')) {
    const board = item.board_name || (item.board != null && item.board !== '' ? String(item.board) : '');
    const names = item.names || (item.name ? [item.name] : board ? [board] : []);
    if (names.length) fields.CARDS = names.join(', ');
    ['names', 'codes', 'name', 'code', 'board', 'board_name'].forEach(key => known.add(key));
  }
  for (const input of blockly().Blocks[type] && blockArgs(type))
    if (input.startsWith('P_')) {
      const key = input.slice(2),
        value = item[key],
        options = dropdowns.get(type)?.get(input);
      if (picked.has(key)) continue;
      // A value a dropdown does not offer stays in "extra settings" (or the hidden data), so nothing is lost on save.
      if (
        value === undefined ||
        value === false ||
        value === '' ||
        typeof value === 'object' ||
        (options && !options.includes(String(value)))
      )
        continue;
      known.add(key);
      fields[input] =
        key === 'setcode'
          ? archetypeName(value) || String(value)
          : typeof value === 'boolean'
            ? value
              ? 'TRUE'
              : 'FALSE'
            : value;
    }
  // A coin's Tails and a die's ranges are blocks inside the coin or die block, not settings.
  const nested = WRAP_KEYS.includes(item.k) && type === blockType('others', item.k);
  const more = Object.fromEntries(
      Object.entries(item).filter(([key]) => key !== 'k' && !known.has(key) && !(nested && NESTED.includes(key)))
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
    const workspace = new (blockly().Workspace)(),
      block = workspace.newBlock(type),
      names = [],
      choices = new Map();
    for (const input of block.inputList)
      for (const field of input.fieldRow) {
        if (!field.name) continue;
        names.push(field.name);
        if (field instanceof blockly().FieldDropdown)
          choices.set(
            field.name,
            field.getOptions(false).map(option => String(option[1]))
          );
      }
    workspace.dispose();
    argCache.set(type, names);
    dropdowns.set(type, choices);
  }
  return argCache.get(type);
}
// Reads a chain of Blockly blocks back into effect JSON: [{k, ...settings}]. Settings not shown as fields come back from the block's hidden data.
function readChain(block, prefix) {
  const out = [];
  for (let current = block; current; current = current.getNextBlock()) {
    const key = current.type.split('__')[1],
      item = { k: key };
    if (current.data)
      try {
        Object.assign(item, JSON.parse(current.data));
      } catch {}
    for (const input of current.inputList)
      for (const field of input.fieldRow) {
        if (!field.name) continue;
        if (field.name === 'CARDS') {
          delete item.names;
          delete item.codes;
          delete item.name;
          delete item.code;
          delete item.board;
          delete item.board_name;
          const text = String(field.getValue() || '').trim();
          if (!text) continue;
          const { codes, names } = readCards(text, key);
          item.codes = codes;
          item.names = names;
          const spec =
            game.blocks[prefix]?.find(candidate => candidate.key === key) ||
            Object.values(game.blocks)
              .flat()
              .find(candidate => candidate.key === key);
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
        if (field.name === 'MORE') {
          const text = String(field.getValue() || '').trim();
          if (text)
            try {
              Object.assign(item, JSON.parse(text));
            } catch {
              throw Error(`The "extra settings" box of ${key} is not valid JSON.`);
            }
          continue;
        }
        if (field.name === 'P_setcode') {
          delete item.setcode;
          const value = readArchetype(field.getValue());
          if (value !== undefined) item.setcode = value;
          continue;
        }
        if (field.name.startsWith('P_')) {
          const raw = field.getValue();
          // A checkbox's value is the text TRUE / FALSE; an unticked box leaves the parameter out.
          if (field instanceof blockly().FieldCheckbox) {
            if (raw === 'TRUE') item[field.name.slice(2)] = true;
            continue;
          }
          const value = typeof raw === 'string' ? parse(raw) : raw;
          if (value !== undefined) item[field.name.slice(2)] = value;
        }
      }
    const token = current.getField('TOKEN')?.getValue();
    if (token) applyToken(item, token);
    if (item.setcode != null && !String(item.filter ?? '').trim()) archetypeFilter(item);
    if (current.getInput('TAILS')) {
      const tails = readChain(current.getInputTargetBlock('TAILS'));
      if (tails.length) item.tails_acts = tails;
      else delete item.tails_acts;
    }
    if (current.getInput('BANDS')) {
      const bands = [];
      for (let bandBlock = current.getInputTargetBlock('BANDS'); bandBlock; bandBlock = bandBlock.getNextBlock()) {
        const band = {
          lo: Number(bandBlock.getFieldValue('LO')),
          hi: Number(bandBlock.getFieldValue('HI')),
          acts: readChain(bandBlock.getInputTargetBlock('ACTS'))
        };
        const costs = readChain(bandBlock.getInputTargetBlock('COSTS')),
          limits = readChain(bandBlock.getInputTargetBlock('LIMITS'));
        if (costs.length) band.costs = costs;
        if (limits.length) band.limits = limits;
        bands.push(band);
      }
      // A die result's own costs and limits (mod_hooks.band_extras_problem): only what works while the effect resolves.
      const dieRules = game.dieResults || { costs: [], once: {}, locks: {} },
        okLimits = [...Object.keys(dieRules.once), ...Object.keys(dieRules.locks)];
      for (const band of bands) {
        const where = `The die's ${band.lo}${band.lo === band.hi ? '' : '-' + band.hi}`,
          label = (cat, key) => game.blocks[cat].find(spec => spec.key === key)?.text || key;
        const cost = (band.costs || []).find(block => !dieRules.costs.includes(block.k));
        if (cost)
          throw Error(
            `${where} cannot pay "${label('costs', cost.k)}" when it comes up. It can pay LP, discard, send from the hand, banish, mill or Tribute.`
          );
        const limit = (band.limits || []).find(block => !okLimits.includes(block.k));
        if (limit)
          throw Error(
            `${where} cannot use the limit "${label('limits', limit.k)}". It can use once per turn, once per Duel, no Battle Phase, no Special Summons or "this card cannot attack".`
          );
        if ((band.limits || []).filter(block => block.k in dieRules.once).length > 1)
          throw Error(`${where} has both once per turn and once per Duel.`);
      }
      for (const band of bands)
        if (band.lo > band.hi) throw Error(`A die range reads ${band.lo} to ${band.hi}: put the lower result first.`);
      const seen = bands.flatMap(band => Array.from({ length: band.hi - band.lo + 1 }, (_, i) => band.lo + i));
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
    (owner.effects || []).forEach((effect, i) => {
      const inputs = {};
      for (const [cat] of CATS) {
        const nested = chain(
          effect[cat] || [],
          block => blockType(cat, block.k),
          cardFields,
          cat === 'others' ? wrapInputs : undefined
        );
        if (nested) inputs[cat] = nested;
      }
      state.blocks.blocks.push({
        type: 'ygo_effect',
        x: WORKSPACE_MARGIN,
        y: WORKSPACE_MARGIN + i * CARD_EFFECT_SPACING,
        fields: { KIND: effect.kind || 'activated' },
        inputs
      });
    });
  else
    (owner.blocks || []).forEach((effect, i) => {
      const inputs = {};
      // A relic block's settings become its Blockly fields P_<setting>; `k` is the block type itself.
      const relicFields = block =>
        Object.fromEntries(
          Object.entries(block)
            .filter(([key]) => key !== 'k')
            .map(([key, value]) => ['P_' + key, value])
        );
      const when = chain(effect.when ? [effect.when] : [], block => `ygo_relic_when__${block.k}`, relicFields),
        conditions = chain(effect.if || [], block => `ygo_relic_if__${block.k}`, relicFields),
        actions = chain(effect.do || [], block => `ygo_relic_do__${block.k}`, relicFields);
      if (when) inputs.when = when;
      if (conditions) inputs.if = conditions;
      if (actions) inputs.do = actions;
      state.blocks.blocks.push({
        type: 'ygo_relic_effect',
        x: WORKSPACE_MARGIN,
        y: WORKSPACE_MARGIN + i * RELIC_EFFECT_SPACING,
        inputs
      });
    });
  return state;
}
// Effects read back from a workspace, top to bottom.
function readWorkspace(kind, workspace) {
  const tops = workspace.getTopBlocks(true);
  if (kind === 'card')
    return tops
      .filter(top => top.type === 'ygo_effect')
      .map(top => {
        const effect = { kind: top.getFieldValue('KIND') };
        for (const [cat] of CATS) effect[cat] = readChain(top.getInputTargetBlock(cat), cat);
        return effect;
      });
  return tops
    .filter(top => top.type === 'ygo_relic_effect')
    .map(top => {
      const when = readChain(top.getInputTargetBlock('when'))[0];
      return { when, if: readChain(top.getInputTargetBlock('if')), do: readChain(top.getInputTargetBlock('do')) };
    });
}
// For tests: load a value into a workspace without a window, and read it back.
export function roundTrip(kind, owner) {
  ensureDefined();
  const workspace = new (blockly().Workspace)();
  try {
    blockly().serialization.workspaces.load(buildState(kind, owner), workspace);
    return readWorkspace(kind, workspace);
  } finally {
    workspace.dispose();
  }
}

// ---- The editor window -----------------------------------------------------------------------------------------------
// kind: 'card' (value = card), 'relic' (value = relic) or 'curse' (value = curse: relic blocks that last one duel, so no
// shop or after-duel blocks, mod_hooks._curse_lua). onSave(newValue) gets effects / blocks.
export function openBlockEditor(kind, owner, onSave) {
  if (!blockly()) {
    toast('The block editor could not load (vendor/blockly).', { level: 'error' });
    return;
  }
  ensureDefined();
  // The relic blocks of one part (when/if/do); a curse's editor leaves out those a curse cannot take (curseOnly below).
  const relicBlocksOf = part => game.relicBlocks[part].filter(block => kind !== 'curse' || !curseOnly(part, block.key));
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
  const words = query => query.replace(/_/g, ' ').split(/\s+/).filter(Boolean);
  const match = (block, query) => {
    if (!query) return true;
    const hay = `${block.key} ${block.label || ''} ${block.text || ''}`.toLowerCase().replace(/_/g, ' ');
    return words(query).every(word => hay.includes(word));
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
  const workspace = blockly().inject(area, {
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
    workspace.registerToolboxCategoryCallback('YGO_' + cat, () => {
      const query = search.value.trim().toLowerCase();
      const list = game.blocks[cat]
        .filter(block => (!block.fits?.length || block.fits.includes(slot)) && match(block, query))
        .slice(0, MAX_CATEGORY_BLOCKS);
      const blocks = list.map(block => toolboxBlock(cat, block));
      if (cat === 'others' && list.some(block => block.key === 'dice_branch'))
        blocks.push({ kind: 'block', type: 'ygo_band', fields: { LO: '1', HI: '6' } });
      return blocks.length ? blocks : [{ kind: 'label', text: 'No block matches the search.' }];
    });
  for (const [part] of RELIC_PARTS)
    workspace.registerToolboxCategoryCallback('RELIC_' + part, () => {
      const query = search.value.trim().toLowerCase();
      return relicBlocksOf(part)
        .filter(block => match(block, query))
        .map(block => ({ kind: 'block', type: `ygo_relic_${part}__${block.key}` }));
    });
  // "Found": the blocks of every category that match the search, with a label per category (user 2026-12-07: the
  // search bar did nothing until a category was open).
  workspace.registerToolboxCategoryCallback('YGO_FOUND', () => {
    const query = search.value.trim().toLowerCase();
    if (!query) return [{ kind: 'label', text: 'Type in the search box to find blocks.' }];
    const out = [];
    if (kind === 'card')
      for (const [cat, label] of CATS) {
        const list = game.blocks[cat]
          .filter(block => (!block.fits?.length || block.fits.includes(slot)) && match(block, query))
          .slice(0, MAX_FOUND_BLOCKS);
        if (list.length) out.push({ kind: 'label', text: label }, ...list.map(block => toolboxBlock(cat, block)));
      }
    else
      for (const [part, label] of RELIC_PARTS) {
        const list = relicBlocksOf(part).filter(block => match(block, query));
        if (list.length)
          out.push(
            { kind: 'label', text: label },
            ...list.map(block => ({ kind: 'block', type: `ygo_relic_${part}__${block.key}` }))
          );
      }
    return out.length ? out : [{ kind: 'label', text: 'No block matches the search.' }];
  });
  // The toolbox is filtered 120 ms after the last keystroke, by selecting the "Found" category again.
  let typing = 0;
  search.oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      const shownToolbox = workspace.getToolbox(),
        query = search.value.trim(),
        selected = shownToolbox.getSelectedItem(),
        foundItem = shownToolbox.getToolboxItemById('ygo-found');
      if (query && foundItem) {
        shownToolbox.clearSelection();
        shownToolbox.setSelectedItem(foundItem);
      } else if (selected) {
        shownToolbox.clearSelection();
        if (selected !== foundItem) shownToolbox.setSelectedItem(selected);
      }
      search.focus();
    }, SEARCH_DELAY_MS);
  };
  search.onkeydown = e => {
    if (e.key === 'Escape' && search.value) {
      e.stopPropagation();
      search.value = '';
      search.oninput();
    }
  };
  blockly().serialization.workspaces.load(buildState(kind, owner), workspace);
  const read = () => readWorkspace(kind, workspace);
  // The line under the workspace: the relic's text, or for a card how many effects will be saved; a block error shows
  // instead.
  const update = () => {
    try {
      const effects = read();
      preview.textContent =
        kind !== 'card'
          ? relicText(effects)
          : `${effects.length} effect${effects.length === 1 ? '' : 's'}. Blocks not inside an Effect block are not saved.`;
      preview.classList.remove('error');
    } catch (error) {
      preview.textContent = error.message;
      preview.classList.add('error');
    }
  };
  workspace.addChangeListener(event => {
    if (!event.isUiEvent) update();
  });
  update();
  const close = () => {
    workspace.dispose();
    overlay.remove();
  };
  cancel.onclick = close;
  save.onclick = () => {
    let effects;
    try {
      effects = read();
    } catch (error) {
      toast(error.message, { level: 'error' });
      return;
    }
    if (kind !== 'card' && effects.some(effect => !effect.do?.length)) {
      toast(`Every ${kind} effect needs at least one "do" block.`, { level: 'error' });
      return;
    }
    const bad =
      kind === 'card'
        ? null
        : effects.flatMap(effect =>
            !effect.when || effect.when.k === 'always'
              ? (effect.do || []).filter(block => !game.relicBlocks.always.includes(block.k))
              : []
          )[0];
    if (bad) {
      toast(
        `An effect with no "when" block is always active, and "${
          relicBlocksOf('do')
            .find(block => block.key === bad.k)
            ?.text.replace(/\{(\w+)\}/g, '…') || bad.k
        }" cannot be always active: give that effect a "when" block.`,
        { level: 'error', seconds: 8 }
      );
      return;
    }
    if (
      kind === 'curse' &&
      effects.some(
        effect => curseOnly('when', effect.when?.k) || (effect.do || []).some(block => curseOnly('do', block.k))
      )
    ) {
      toast('A curse lasts one duel: take out the shop and after-duel blocks.', { level: 'error' });
      return;
    }
    onSave(effects);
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
  const whoseWord = { you: 'your', opponent: "your opponent's", each: 'each' },
    textsOf = part => Object.fromEntries(game.relicBlocks[part].map(block => [block.key, block.text]));
  // Fills one block's text template ({card}, {from}, {whose}, {n}...) with the block's settings.
  const fill = (text, block, always) =>
    text
      .replace('{card}', `"${block.card || ''}"`)
      .replace(
        '{from_field}',
        (FROM_FIELD.find(entry => entry[0] === (block.from_field || 'hand_field')) || FROM_FIELD[0])[1]
      )
      .replace('{from}', (FROM.find(entry => entry[0] === (block.from || 'hand')) || FROM[0])[1])
      .replace('{whose}', whoseWord[block.whose || 'you'])
      .replace('{side} draws', (block.side || 'you') === 'you' ? 'you draw' : 'your opponent draws')
      .replace('{side}', (block.side || 'you') === 'you' ? 'your' : "your opponent's")
      .replace(
        '{monster} monsters',
        !block.monster || block.monster === 'any' ? 'Monsters' : `${monsterWord(block.monster)} monsters`
      )
      .replace(
        ' {monster} monster',
        !block.monster || block.monster === 'any' ? ' monster' : ` ${monsterWord(block.monster)} monster`
      )
      .replace('{duration}', '')
      .replace('{n}', Number(block.n ?? 0).toLocaleString('en-US'))
      .replace('{s}', block.n === 1 ? '' : 's')
      .replace(block.n === 1 ? /1 (additional )?coins/ : /$^/, '1 $1coin')
      .replace('1 undefinedcoin', '1 coin');
  const whenTexts = textsOf('when'),
    ifTexts = textsOf('if'),
    doTexts = textsOf('do');
  return (effects || [])
    .map(effect => {
      // "Once per turn: You can send 3 ... to the GY; Special Summon 1 ..." (mod_relic_blocks._procedure_text).
      if (PROCEDURES.includes(effect.when?.k)) {
        const ifs = effect.if || [],
          limit = ifs.some(block => block.k === 'once_per_turn')
            ? 'Once per turn'
            : ifs.some(block => block.k === 'once_per_duel')
              ? 'Once per duel'
              : '';
        // Blocks named cost_* in `if` are the procedure's costs, written apart from its conditions.
        const isCost = block => block.k.startsWith('cost_'),
          conds = ifs
            .filter(block => !isCost(block) && !['once_per_turn', 'once_per_duel', 'chance'].includes(block.k))
            .map(block => fill(ifTexts[block.k] || block.k, block)),
          costs = ifs.filter(isCost).map(block => fill(ifTexts[block.k] || block.k, block));
        const summon = fill(whenTexts[effect.when.k], effect.when).replace(/^You can /, ''),
          head = [limit, conds.length ? (limit ? 'if ' : 'If ') + conds.join(' and ') : ''].filter(Boolean).join(', ');
        let sentence =
          (head ? head + ': ' : '') + 'You can ' + (costs.length ? costs.join(' and ') + '; ' + summon : summon) + '.';
        for (const block of effect.do || []) {
          const action = fill(doTexts[block.k] || block.k, block);
          sentence +=
            ' ' +
            (block.k.startsWith('it_') ? action.charAt(0).toUpperCase() + action.slice(1) : 'Then, ' + action) +
            '.';
        }
        return sentence;
      }
      const always = !effect.when || effect.when.k === 'always',
        limits = (effect.if || []).filter(block => ['once_per_turn', 'once_per_duel', 'chance'].includes(block.k)),
        conds = (effect.if || [])
          .filter(block => !limits.includes(block))
          .map(block => fill(ifTexts[block.k] || block.k, block));
      const acts = (effect.do || []).map(block => fill(doTexts[block.k] || block.k, block, always));
      let body = acts.join(', then ');
      // Lasting effects are separate statements ("Shop prices are 10% lower. Shops offer 1 additional relic").
      let sentence = always
        ? conds.length
          ? 'While ' + conds.join(' and ') + ', ' + acts.join(', and ')
          : acts.map(action => action.charAt(0).toUpperCase() + action.slice(1)).join('. ')
        : `${fill(whenTexts[effect.when.k] || effect.when.k, effect.when)}: ${conds.length ? 'if ' + conds.join(' and ') + ', ' : ''}${body}`;
      if (limits.length) sentence += ` (${limits.map(block => fill(ifTexts[block.k], block)).join(', ')})`;
      return sentence + '.';
    })
    .join(' ');
}
