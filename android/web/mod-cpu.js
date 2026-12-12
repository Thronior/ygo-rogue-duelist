// CPU hints from mods (cpu.json, user 2026-12-09: "CPU hints for mod cards"): how the CPU plays a card, without code.
// Pure data work: read every mod's cpu.json, check it, and put each card's hint on its engine data (data[id].cpu), so
// every duel engine (campaign, Watch CPU Duel, Tag, the Mod Maker's deck test, Node tests) reads it with one property
// lookup. cpu-hints.js uses them inside the CPU's decisions (smart_policy.js).
//   cpu.json: {"cards": {"<id>": {hint}}, "combos": [{"with": [ids], "play": [ids]}]}
//   hint: activate (auto | always | when | never), when ([conditions], all must hold), priority (1-10), set (auto |
//   always | never), targets (auto | strongest | weakest | face_down | face_up | spell_trap | monster), summon (auto |
//   attack | defense | set), keep (true: stays in hand until "when" holds), fodder (auto | first | never).
//   While the other side controls it face-up (Sairox, Discord Dec 2026: the CPU attacked Yubel as a 0/0): attack_it (auto |
//   never | first) and remove_it (auto | never | first), read in smart_policy.js attackScore and targetValue.
// Imported by mod-merge.js.
import { readJSON } from './mod-format.js';

export const CPU_FILE = 'cpu.json';
export const ACTIVATE = ['auto', 'always', 'when', 'never'];
export const SET = ['auto', 'always', 'never'];
export const TARGETS = ['auto', 'strongest', 'weakest', 'face_down', 'face_up', 'spell_trap', 'monster'];
export const SUMMON = ['auto', 'attack', 'defense', 'set'];
export const FODDER = ['auto', 'first', 'never'];
export const AGAINST = ['auto', 'never', 'first'];
// Conditions ("when"): k plus its numbers. Every condition takes "not": true to mean the opposite.
export const CONDITIONS = {
  opp_monsters: ['min', 'max'],
  own_monsters: ['min', 'max'],
  opp_backrow: ['min', 'max'],
  own_backrow: ['min', 'max'],
  hand: ['min', 'max'],
  lp_below: ['n'],
  lp_above: ['n'],
  opp_lp_below: ['n'],
  turn_min: ['n'],
  can_win: [],
  opp_stronger: [],
  my_turn: [],
  their_turn: [],
  being_attacked: [],
  on_field: ['card', 'side'],
  in_grave: ['card', 'side']
};
const SIDES = ['you', 'opponent', 'any'];
// Priority 1-10 (5 when left out) becomes the activation score the CPU ranks plays by: 84-120. 80 and up is a
// "planned" play (duel.js), played before the CPU's generic guesses.
const PLANNED_SCORE = 80; // where "planned" plays start
const SCORE_PER_PRIORITY = 4; // score added per priority step
const MAX_PRIORITY = 10;
const DEFAULT_PRIORITY = 5; // a hint without "priority"
export const priorityScore = priority =>
  PLANNED_SCORE +
  SCORE_PER_PRIORITY * Math.max(1, Math.min(MAX_PRIORITY, Math.round(Number(priority) || DEFAULT_PRIORITY)));
// Longest combo name kept, in characters.
const COMBO_NAME_LIMIT = 80;

// A plain object (not null, not a list).
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
// A positive whole card ID, or null.
const ID = value => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

// One condition, checked. Returns [condition, problem].
function condition(raw, where) {
  if (!plain(raw) || !(raw.k in CONDITIONS))
    return [
      null,
      `${where}: "${plain(raw) ? raw.k : raw}" is not a condition (${Object.keys(CONDITIONS).join(', ')}).`
    ];
  const out = { k: raw.k };
  if (raw.not === true) out.not = true;
  for (const key of CONDITIONS[raw.k]) {
    if (raw[key] === undefined) continue;
    if (key === 'side') {
      if (!SIDES.includes(raw.side)) return [null, `${where}: side must be you, opponent or any.`];
      out.side = raw.side;
      continue;
    }
    if (key === 'card') {
      const id = ID(raw.card);
      if (!id) return [null, `${where}: "card" must be a card ID.`];
      out.card = id;
      continue;
    }
    const number = Number(raw[key]);
    if (!Number.isFinite(number) || number < 0) return [null, `${where}: ${key} must be a number.`];
    out[key] = number;
  }
  if (['lp_below', 'lp_above', 'opp_lp_below', 'turn_min'].includes(raw.k) && out.n === undefined)
    return [null, `${where}: ${raw.k} needs "n".`];
  if (['on_field', 'in_grave'].includes(raw.k) && !out.card) return [null, `${where}: ${raw.k} needs "card".`];
  return [out, null];
}

// A hint as cpu-hints.js reads it, plus the problems found. Unknown values are reported and left at "auto".
export function normalizeHint(raw, where, problems = []) {
  if (!plain(raw)) {
    problems.push(`${where}: a CPU hint must be an object.`);
    return null;
  }
  const out = {};
  // Copies an enum field when it is one of `list`; "auto" means the CPU decides, so it is left out.
  const pick = (key, list) => {
    if (raw[key] === undefined) return;
    if (list.includes(raw[key])) {
      if (raw[key] !== 'auto') out[key] = raw[key];
    } else problems.push(`${where}: ${key} "${raw[key]}" is not one of ${list.join(', ')}.`);
  };
  pick('activate', ACTIVATE);
  pick('set', SET);
  pick('targets', TARGETS);
  pick('summon', SUMMON);
  pick('fodder', FODDER);
  pick('attack_it', AGAINST);
  pick('remove_it', AGAINST);
  if (raw.keep === true) out.keep = true;
  if (raw.priority !== undefined) {
    const priority = Number(raw.priority);
    if (!Number.isFinite(priority) || priority < 1 || priority > MAX_PRIORITY)
      problems.push(`${where}: priority must be 1 to 10.`);
    else out.priority = Math.round(priority);
  }
  out.score = priorityScore(out.priority);
  if (raw.when !== undefined) {
    if (!Array.isArray(raw.when)) problems.push(`${where}: "when" must be a list of conditions.`);
    else {
      const when = [];
      for (const [i, entry] of raw.when.entries()) {
        const [checked, problem] = condition(entry, `${where}, condition ${i + 1}`);
        if (problem) problems.push(problem);
        else when.push(checked);
      }
      if (when.length) out.when = when;
    }
  }
  if (out.activate === 'when' && !out.when)
    problems.push(`${where}: activate "when" needs at least one condition in "when".`);
  for (const key of Object.keys(raw))
    if (
      ![
        'activate',
        'when',
        'priority',
        'set',
        'targets',
        'summon',
        'keep',
        'fodder',
        'attack_it',
        'remove_it',
        'note'
      ].includes(key)
    )
      problems.push(`${where}: "${key}" is not a CPU hint field.`);
  return out;
}
// One combo, checked: {name, with: [ids], play: [ids in order]}, or null with the problem pushed.
function normalizeCombo(raw, where, problems) {
  if (!plain(raw)) {
    problems.push(`${where}: a combo must be an object.`);
    return null;
  }
  const play = (Array.isArray(raw.play) ? raw.play : []).map(ID),
    withs = (raw.with === undefined ? [] : Array.isArray(raw.with) ? raw.with : [raw.with]).map(ID);
  if (play.length < 1 || play.some(id => !id)) {
    problems.push(`${where}: "play" must list the card IDs to play, in order.`);
    return null;
  }
  if (withs.some(id => !id)) {
    problems.push(`${where}: "with" must list card IDs.`);
    return null;
  }
  if (play.length + withs.length < 2) {
    problems.push(`${where}: a combo needs at least two cards (a "with" card or two to play).`);
    return null;
  }
  return { name: String(raw.name || '').slice(0, COMBO_NAME_LIMIT), with: withs, play };
}

// Every mod's cpu.json in load order: {cards: Map(id -> hint), combos: [combo]}. A later mod's hint fields win.
export function modCpuHints(mods, problems = []) {
  const cards = new Map(),
    combos = [];
  for (const mod of mods) {
    let file;
    try {
      file = readJSON(mod.files, CPU_FILE);
    } catch (error) {
      problems.push(`${mod.manifest.name}: ${error.message}`);
      continue;
    }
    if (!file) continue;
    const who = `${mod.manifest.name}: cpu.json`;
    if (!plain(file)) {
      problems.push(`${who} must be an object.`);
      continue;
    }
    for (const [key, raw] of Object.entries(file.cards || {})) {
      const id = ID(key);
      if (!id) {
        problems.push(`${who}: "${key}" is not a card ID.`);
        continue;
      }
      const hint = normalizeHint(raw, `${who}, card ${id}`, problems);
      if (!hint) continue;
      const old = cards.get(id);
      cards.set(
        id,
        old
          ? { ...old, ...hint, when: hint.when || old.when, score: priorityScore(hint.priority ?? old.priority) }
          : hint
      );
    }
    for (const [i, raw] of (Array.isArray(file.combos) ? file.combos : []).entries()) {
      const combo = normalizeCombo(raw, `${who}, combo ${i + 1}`, problems);
      if (combo) combos.push(combo);
    }
    for (const key of Object.keys(file))
      if (!['cards', 'combos', 'note'].includes(key))
        problems.push(`${who}: "${key}" is not a cpu.json field (cards, combos).`);
  }
  return { cards, combos };
}
// Only the mistakes in the mods' cpu.json files (mod-merge.js lists them in the Mods window).
export function cpuHintProblems(mods) {
  const problems = [];
  modCpuHints(mods, problems);
  return problems;
}

// The hints on the duel data: data[id].cpu = hint, and each combo on every card it plays (hint.combos). A card the
// data does not hold (a typo, a card of a mod that is off) is skipped.
export function attachCpuHints(data, mods) {
  const { cards, combos } = modCpuHints(mods);
  if (!cards.size && !combos.length) return data;
  // The hint object on data[id], given a default score first when the card has none (combos attach to it).
  const hintOf = id => {
    const card = data[String(id)];
    if (!card) return null;
    if (!card.cpu) {
      data[String(id)] = { ...card, cpu: { score: priorityScore() } };
    }
    return data[String(id)].cpu;
  };
  for (const [id, hint] of cards) if (data[String(id)]) data[String(id)] = { ...data[String(id)], cpu: { ...hint } };
  for (const combo of combos)
    for (const id of new Set(combo.play)) {
      const hint = hintOf(id);
      if (hint) (hint.combos ??= []).push(combo);
    }
  return data;
}
