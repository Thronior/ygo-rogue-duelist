// The Mod Maker's own effect blocks and the settings the older blocks gained (assets/data/mod-blocks.json, exported as
// game-data.json "modBlocks"): defaults, card text and what the block helper (mod-blocks.lua) reads.
// The same as game/cards/mod_blocks.py: change both together (tests/js/mod_maker_blocks.test.mjs compares them).
// Used by card-studio.js (text), blocks-editor.js (fields, splits) and edopro.js (scripts).

const HELD_KINDS = ["acts", "conds", "costs"];
const BRANCH_LISTS = [...HELD_KINDS, "limits"];
// How the CPU rates a branch of the "or" block (mod_blocks.py _score).
const CARD_SCORE = 10;
const AMOUNT_PER_POINT = 100;
const SMALLEST_AMOUNT = 50;
const ACTION_SCORE_MAX = 40;
const ALL_IN_SEQUENCE = "Activate all of these effects, in sequence";
// An action whose text starts with one of these needs "You can activate this effect; ..." before it. So does one that
// starts with the cards it is about ("no_verb" in mod-blocks.json).
const NO_VERB_FIRST = ["if", "during", "at", "randomly"];
// Older blocks whose amount was a setting before: an amount alone does not make them "changed".
const OLD_AMOUNT = ["banish_gy"];
const STYPES = {
  normal: "Normal",
  quick: "Quick-Play",
  continuous: "Continuous",
  equip: "Equip",
  field: "Field",
  ritual: "Ritual",
  counter: "Counter",
};
// Settings that only a monster has: a filter with one of them is about monsters.
const MONSTER_ONLY = [
  "frame",
  "race",
  "attr",
  "level_eq",
  "level_min",
  "level_max",
  "atk_eq",
  "atk_min",
  "atk_max",
  "def_eq",
  "def_min",
  "def_max",
  "pos",
  "non_effect",
  "tribute_summoned",
  "special",
];
const NOUNS = {
  monster: ["monster", "monsters"],
  spell: ["Spell", "Spells"],
  trap: ["Trap", "Traps"],
  st: ["Spell/Trap", "Spells/Traps"],
  card: ["card", "cards"],
};
const ONCE = {
  opt: "once per turn",
  hopt: "once per turn",
  once_duel: "once per Duel",
};

let data = null,
  blocks = {},
  changedBlocks = {};
// What this file needs from its users: words(category, piece, field) writes any block's text as the card text does.
let helpers = { words: () => "", races: {}, attributes: {} };

// Called once with game-data.json's modBlocks; helpers can come later, from the file that writes card texts.
export function setModBlocks(modBlocks) {
  data = modBlocks;
  blocks = Object.assign({}, ...Object.values(data.blocks));
  changedBlocks = Object.assign({}, ...Object.values(data.changed));
}
export const modBlocks = () => data;
export function setModBlockHelpers(given) {
  helpers = { ...helpers, ...given };
}

// ---- settings
const isSet = (value) => value !== undefined && value !== null && value !== "";
// Whether a setting was filled in: 0 is a value ("0 ATK"), an unticked box is not.
const isGiven = (value) => isSet(value) && value !== false;
export const selectorNames = () => [
  ...Object.keys(data.selector),
  "setname",
  "mentions_name",
];

// How an older block plays and reads when the piece has one of the settings it gained, else null.
function changed(piece) {
  const spec = changedBlocks[piece?.k];
  if (!spec) return null;
  const news = new Set([
    ...(spec.sel ? [...selectorNames(), "codes"] : []),
    ...Object.keys(spec.params),
  ]);
  if (OLD_AMOUNT.includes(piece.k)) news.delete("n");
  return [...news].some((name) => isGiven(piece[name])) ? spec : null;
}
// The piece's definition in mod-blocks.json: a new block's, or an older block's new settings; else null.
export const specOf = (piece) =>
  data ? blocks[piece?.k] || changed(piece) : null;
export const isModBlock = (key) => key in blocks;
// Whether "You can" cannot come right before a block's text.
export const startsWithoutVerb = (key, firstWord) =>
  isModBlock(key) &&
  (NO_VERB_FIRST.includes(firstWord) || Boolean(blocks[key].no_verb));
// The settings a block shows in the editor: {params, sel} of a new block, or those an older block gained.
export const editorSpec = (key) => blocks[key] || changedBlocks[key] || null;

// The piece with every setting it leaves out at its default, and what its block fixes (an Equip Spell...).
export function filled(piece) {
  const spec = specOf(piece),
    out = {};
  for (const [name, setting] of Object.entries(spec.params))
    if ("default" in setting) out[name] = setting.default;
  const named = selectorNames().some((name) => {
    const value = piece[name];
    return Array.isArray(value) ? value.length : isGiven(value);
  });
  if (!named) Object.assign(out, spec.which);
  for (const [name, value] of Object.entries(piece))
    if (isSet(value)) out[name] = value;
  Object.assign(out, spec.fixed);
  if (spec.sel === "monster") out.kind = "monster";
  else if (spec.sel === "st" && !["spell", "trap"].includes(out.kind))
    out.kind = "st";
  return out;
}

// Every list of pieces this piece holds, as [category, list]: its own slots and its branches' ones.
export function heldLists(piece) {
  const out = [];
  for (const [name, setting] of Object.entries(
    blocks[piece?.k]?.params || {},
  )) {
    if (HELD_KINDS.includes(setting.type))
      out.push([setting.type, piece[name] || []]);
    else if (setting.type === "branches")
      for (const branch of piece[name] || [])
        for (const category of BRANCH_LISTS)
          out.push([category, branch[category] || []]);
  }
  return out;
}
// Whether any piece of these effects (or of what they hold) needs mod-blocks.lua.
export function usesModBlocks(effects) {
  const waiting = effects.flatMap((effect) =>
    Object.values(effect).filter(Array.isArray).flat(),
  );
  while (waiting.length) {
    const piece = waiting.pop();
    if (!piece || typeof piece !== "object") continue;
    if (specOf(piece)) return true;
    waiting.push(...(piece.tails_acts || []));
    for (const band of piece.bands || [])
      for (const category of BRANCH_LISTS)
        waiting.push(...(band[category] || []));
    for (const [, pieces] of heldLists(piece)) waiting.push(...pieces);
  }
  return false;
}

// How much one action does, for the CPU's choice between branches.
function score(piece) {
  const given = piece.n ?? piece.amount ?? 1,
    amount = typeof given === "number" ? given : 1;
  const points = Math.max(
    1,
    Math.min(
      ACTION_SCORE_MAX,
      Math.round(
        amount >= SMALLEST_AMOUNT
          ? amount / AMOUNT_PER_POINT
          : amount * CARD_SCORE,
      ),
    ),
  );
  return data.selfHarm.includes(piece.k) ? -points : points;
}
// The piece as mod-blocks.lua reads it: settings filled in, held pieces too, and an "or" block's choice texts. asBits
// turns a piece's Types and Attributes into engine numbers.
export function enginePiece(piece, asBits) {
  const spec = specOf(piece);
  if (!spec) return asBits({ ...piece });
  const out = asBits(filled(piece));
  out.k = spec.to || piece.k;
  for (const [name, setting] of Object.entries(spec.params)) {
    if (HELD_KINDS.includes(setting.type))
      out[name] = (piece[name] || []).map((held) => enginePiece(held, asBits));
    else if (setting.type === "race")
      out[name] = helpers.races[out[name]] ?? (out[name] || 0);
    else if (setting.type === "attr")
      out[name] = helpers.attributes[out[name]] ?? (out[name] || 0);
    else if (setting.type === "branches") {
      const branches = piece[name] || [];
      out[name] = branches.map((branch) => {
        const made = Object.fromEntries(
          BRANCH_LISTS.map((category) => [
            category,
            (branch[category] || []).map((held) => enginePiece(held, asBits)),
          ]),
        );
        made.score = made.acts.reduce((total, act) => total + score(act), 0);
        return made;
      });
      out.texts = branches.map((branch) => capital(branchText(branch)));
      out.both_text = ALL_IN_SEQUENCE;
    }
  }
  return out;
}

// ---- text
const capital = (text) => text.slice(0, 1).toUpperCase() + text.slice(1);
const orList = (items) =>
  items.length === 1
    ? items[0]
    : `${items.slice(0, -1).join(", ")} or ${items.at(-1)}`;
function levelWords(piece) {
  if (piece.level_eq) return `Level ${piece.level_eq}`;
  const { level_min: low, level_max: high } = piece;
  if (low && high) return `Level ${low} to ${high}`;
  if (high) return `Level ${high} or lower`;
  return low ? `Level ${low} or higher` : "";
}
// " with 1500 or more ATK and 1000 DEF", or nothing.
function statWords(piece) {
  const parts = [];
  for (const stat of ["atk", "def"]) {
    const low = piece[`${stat}_min`],
      high = piece[`${stat}_max`],
      exact = piece[`${stat}_eq`];
    if (isSet(exact)) parts.push(`${exact} ${stat.toUpperCase()}`);
    if (isSet(low)) parts.push(`${low} or more ${stat.toUpperCase()}`);
    if (isSet(high)) parts.push(`${high} or less ${stat.toUpperCase()}`);
  }
  return parts.length ? " with " + parts.join(" and ") : "";
}
// The cards a filter names: "face-up Level 4 or lower WATER Warrior monster(s) with 1500 or less ATK".
// The kinds of monster that are kinds of card too: real cards write these "Normal Monster".
const CARD_FRAMES = [
  "normal",
  "effect",
  "fusion",
  "ritual",
  "synchro",
  "xyz",
  "pendulum",
  "link",
];
export function noun(piece, many = false) {
  if (piece.names?.length)
    return orList(piece.names.map((name) => `"${name}"`));
  // only monsters stand in the Monster Zones: "1 card you control" there would also count a Spell
  const kind =
    piece.kind ||
    (MONSTER_ONLY.some((name) => isGiven(piece[name])) || piece.zone === "mzone"
      ? "monster"
      : "card");
  const words = [
    piece.faceup ? "face-up" : "",
    piece.facedown ? "face-down" : "",
    { attack: "Attack Position", defense: "Defense Position" }[piece.pos] || "",
    piece.tribute_summoned ? "Tribute Summoned" : "",
    piece.special ? "Special Summoned" : "",
    levelWords(piece),
    piece.non_effect ? "non-Effect" : "",
    piece.attr || "",
    piece.race || "",
    piece.setname ? `"${piece.setname}"` : "",
    capital(piece.frame || ""),
    STYPES[piece.stype] || "",
    (NOUNS[kind] || NOUNS.card)[many ? 1 : 0],
  ];
  let text = words.filter(Boolean).join(" ");
  if (CARD_FRAMES.includes(piece.frame))
    text = text.replace(" monster", " Monster");
  text += statWords(piece);
  if (piece.mentions)
    text += ` that ${many ? "mention" : "mentions"} "${piece.mentions_name || piece.mentions}"`;
  return text + (piece.not_token ? " (except Tokens)" : "");
}
// "a" or "an" before a noun ("a Union monster", "an Aqua monster").
export function article(text) {
  const first = text.replace(/^"+/, "");
  return (
    (/^[aeiou]/i.test(first) && !first.startsWith("Uni") ? "an " : "a ") + text
  );
}
// 1st, 2nd, 3rd, 4th, 11th.
function ordinal(number) {
  const teen = [11, 12, 13].includes(number % 100);
  return (
    number + ((!teen && { 1: "st", 2: "nd", 3: "rd" }[number % 10]) || "th")
  );
}
// "1 card", "up to 2 Dragon monsters".
export function countWords(piece, upTo = false) {
  const amount = piece.n ?? 1,
    lead = (upTo || piece.up_to) && amount !== 1 ? "up to " : "";
  return `${lead}${amount} ${noun(piece, amount !== 1)}`;
}
// Where a piece's cards are: "you control", "in either GY".
export const whereWords = (piece) =>
  (data.where[piece.zone] || data.where.mzone)[
    { opp: 1, both: 2 }[piece.side] || 0
  ];
// "you control at least 2 Warrior monsters", "there is exactly 1 card in your GY".
function countWhere(piece) {
  const how = word(piece, "how", blocks.count_cards.params.how),
    counted = `${how} ${piece.n} ${noun(piece, piece.n !== 1)}`,
    owner = { you: "you control", opp: "your opponent controls" }[piece.side];
  if (owner && ["mzone", "field"].includes(piece.zone))
    return `${owner} ${counted}`;
  return `there ${piece.n === 1 ? "is" : "are"} ${counted} ${whereWords(piece)}`;
}
// "from your Deck or GY"; another player's place, or the field, reads as where the cards are.
export function fromWords(piece) {
  if (
    (piece.side || "you") !== "you" ||
    ["mzone", "field", "st"].includes(piece.zone)
  )
    return whereWords(piece);
  return data.from[piece.zone] || "";
}
// Actions in order ("a, b, then c"), with ", and if you do," before one that needs the one before it
// (randomizer._chain).
export function joinSteps(list, texts) {
  const needsBefore = (i) => list[i].link === "if_done";
  const someNeed = texts.some((_, i) => i > 0 && needsBefore(i));
  return texts.reduce((out, text, i) => {
    if (i === 0) return text;
    if (someNeed)
      return out + (needsBefore(i) ? ", and if you do, " : ", then ") + text;
    return out + (i < texts.length - 1 ? ", " : ", then ") + text;
  }, "");
}
// Held blocks in words. A held action picks its card as it resolves, so it reads "choose", not "target".
function heldText(category, pieces) {
  if (category === "acts")
    return joinSteps(
      pieces,
      pieces.map((piece) => actionText(piece, "choose")),
    );
  return pieces
    .map((piece) => helpers.words(category, piece, "text").trim())
    .join(" and ");
}
function actionText(piece, verb = "target") {
  const target = helpers.words("acts", piece, "tclause"),
    text = helpers.words("acts", piece, "text");
  // A chosen move ("destroy 1 monster") is one text for both.
  return target && target !== text
    ? target.replace(/^target\b/, verb) + "; " + text
    : text;
}
// A block of a relic in words: an action names its target first ("target 1 monster you control; destroy it").
export const pieceWords = (category, piece) =>
  category === "acts"
    ? actionText(piece)
    : helpers.words(category, piece, "text").trim();
// One effect of an "or" block: "If (conditions): (cost and target); (effect) (once per turn)".
function branchText(branch) {
  const acts = branch.acts || [];
  let text = joinSteps(
    acts,
    acts.map((piece) => actionText(piece)),
  );
  if (branch.costs?.length)
    text = heldText("costs", branch.costs) + "; " + text;
  if (branch.conds?.length)
    text = `if ${heldText("conds", branch.conds)}: ${capital(text)}`;
  const once = (branch.limits || []).find((limit) => limit.k in ONCE);
  return text + (once ? ` (${ONCE[once.k]})` : "");
}
// A setting as the text says it: a choice's own words, held blocks written out, a card's name.
function word(piece, name, setting) {
  const value = piece[name];
  if (!setting) return isSet(value) ? String(value) : "";
  if (setting.type === "choice")
    return (
      setting.options.find((option) => option[0] === value)?.[2] ??
      String(value)
    );
  if (HELD_KINDS.includes(setting.type))
    return heldText(setting.type, value || []);
  if (setting.type === "branches")
    return (value || [])
      .map((branch) => `\n● ${capital(branchText(branch))}.`)
      .join("")
      .replace(/\.$/, "");
  return isSet(value) ? String(value) : "";
}
// Whether a [[test: ...]] part of a text is said (see _about in mod-blocks.json).
function says(piece, test) {
  const [, denied, names, sign, values] = test.match(
    /^(!?)([\w/]+)(?:(!?=)(.+))?$/,
  );
  if (sign)
    return values.split("|").includes(String(piece[names])) === (sign === "=");
  const said = names.split("/").some((name) => {
    const value = piece[name];
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
  });
  return said !== Boolean(denied);
}
// The text with its [[test: words]] parts said or left out.
function saidParts(text, piece) {
  let out = "",
    end = 0;
  for (const part of text.matchAll(/\[\[([^:\]]+):(.*?)\]\]/g)) {
    out += text.slice(end, part.index);
    end = part.index + part[0].length;
    if (says(piece, part[1]))
      out += !out || /[ \n]$/.test(out) ? part[2].trimStart() : part[2];
  }
  return out + text.slice(end);
}
const getWords = (piece, what, among = "") =>
  piece.get === "summon"
    ? `Special Summon ${what}${among}`
    : `add ${what}${among} to your hand`;

// The text of a new block, or of an older block with a new setting. field: "text" or "tclause".
export function say(piece, field = "text") {
  const spec = specOf(piece),
    full = filled(piece),
    amount = full.n ?? 1;
  const made = {
    cards: () => countWords(full),
    noun: () => noun(full),
    nouns: () => noun(full, true),
    noun_n: () => noun(full, amount !== 1),
    count_where: () => countWhere(full),
    a_noun: () => article(noun(full)),
    where: () => whereWords(full),
    in_zone: () =>
      data.where[full.zone][0].replace("you control", "on your field"),
    from_zone: () => fromWords(full),
    from_zone_side: () => fromWords(full),
    s: () => (amount === 1 ? "" : "s"),
    turns_nth: () => ordinal(Number(full.turns)),
    get_up_to: () => getWords(full, countWords(full, true), " among them"),
    get_it: () => getWords(full, "it"),
  };
  return saidParts(spec[field] || "", full).replace(/\{(\w+)\}/g, (_, name) =>
    made[name] ? made[name]() : word(full, name, spec.params[name]),
  );
}
// An older block's text with the time its change lasts, when the piece gives one.
export function withDuration(text, piece) {
  const lasts = data?.durations.words[piece?.duration];
  if (
    lasts === undefined ||
    !data.durations.blocks.includes(piece.k) ||
    (lasts && text.includes(lasts))
  )
    return text;
  const usual = data.durations.usual.find((words) =>
    text.includes(` ${words}`),
  );
  return usual ? text.replace(` ${usual}`, lasts) : text;
}

// ---- "Split into smaller blocks"
export const canSplit = (effect, modBlocks = data) =>
  (effect.acts || []).some((act) => act.k in modBlocks.splits);
// The effect with each older block that does several things replaced by its smaller blocks, its own settings put in.
export function splitEffect(modBlocks, effect) {
  const out = { ...effect, acts: [] };
  for (const act of effect.acts || []) {
    const split = modBlocks.splits[act.k];
    if (!split) {
      out.acts.push(act);
      continue;
    }
    // "{n}" stands for the older block's own setting, with its kind (a number stays a number)
    const made = JSON.parse(
      JSON.stringify(split).replace(/"\{(\w+)\}"/g, (_, name) =>
        JSON.stringify(act[name]),
      ),
    );
    out.acts.push(...(made.acts || []));
    out.conds = [...(out.conds || []), ...(made.conds || [])];
    out.others = [...(out.others || []), ...(made.others || [])];
  }
  return out;
}
