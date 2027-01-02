// The block editor's search box (user, Dec 31: "the search function still works well"): finds blocks by everyday words.
// "can't attack", "graveyard", "gain life" and "kill monster" reach the blocks whose texts say "cannot attack", "GY",
// "gain LP" and "destroy". Word order, plurals and endings do not matter, a word may be half typed, and the best match
// comes first. Used by blocks-editor.js.

import { choiceText, familyOf, familyWords } from "./block-families.js";
import { editorSpec } from "./mod-block-text.js";

// Said in several words, or with a sign: rewritten before the search splits into words.
const PHRASES = [
  [/[’`]/g, "'"],
  [/\b(can not|can'?t|cannot be able to|unable to)\b/g, "cannot"],
  [/\b(don'?t|doesn'?t|won'?t|do not|does not)\b/g, "no"],
  [/'s?\b/g, " "],
  [/\blife ?points?\b/g, "lp"],
  [/\battack (points?|power)\b/g, "atk"],
  [/\b(defen[sc]e) points?\b/g, "def"],
  [/\bremoved? from (play|the game)\b/g, "banish"],
  [/\b(search|tutor)( from)?( (your|the))? deck\b/g, "deck to hand"],
  [/\btop decks?\b/g, "top deck"],
  [/\bcoin ?flips?\b|\bflip (a )?coins?\b/g, "toss coin"],
  [/\b(attacks?|attacking) (twice|again|two times)\b/g, "multiattack"],
  [/\b(double|extra|multiple|second) attacks?\b/g, "multiattack"],
  [/\bdeal(s|ing)? (?=(\w+ )?damage\b)/g, "inflict "],
  [/\balternat(e|ive) win( condition)?\b/g, "win duel"],
  [/\bnormal summons? (twice|again|2 times)\b/g, "more normal summon"],
  [/\bone turn\b/g, "1 turn"],
  [/\b(hard )?(once|1 time|one time) (per|a|each) turn\b/g, "onceperturn"],
  [/\bhopt\b|\bopt\b/g, "onceperturn"],
  [/\b(without|no) tributes?\b|\btributeless\b/g, "notributes"],
  [/\b(indestructible|cannot( be)? destroy(ed)?)\b/g, "nodestroy"],
  [/\b(cannot( be)? target(ed)?|untargetable)\b/g, "notarget"],
  [/\bspell ?speed 2\b/g, "quick"],
  [/\b(delay(ed|s)?|wait(s|ing)?|after \w+ turns?|in \w+ turns?)\b/g, "later"],
  [/\bstart(ing)? hand\b/g, "opening hand"],
];
// A word of the search also finds these; words joined by "+" must all be there, and
// "=" stands before words that must follow each other.
const SAME_WORDS = {
  graveyard: ["gy"],
  grave: ["gy"],
  cemetery: ["gy"],
  life: ["lp"],
  health: ["lp"],
  hp: ["lp"],
  heal: ["gain+lp"],
  recover: ["gain+lp"],
  lifegain: ["gain+lp"],
  burn: ["inflict+damage"],
  deal: ["inflict"],
  kill: ["destroy"],
  remove: ["destroy", "banish"],
  exile: ["banish"],
  sacrifice: ["tribute"],
  bounce: ["return+hand"],
  spin: ["return+deck"],
  mill: ["top+deck+gy"],
  tutor: ["deck+hand"],
  search: ["add+deck+hand"],
  fetch: ["add+deck+hand"],
  revive: ["special+summon+gy"],
  reborn: ["special+summon+gy"],
  resurrect: ["special+summon+gy"],
  steal: ["take+control"],
  boost: ["gain"],
  buff: ["gain"],
  increase: ["gain", "change"],
  raise: ["gain", "change"],
  debuff: ["lose"],
  weaken: ["lose"],
  reduce: ["lose", "change"],
  decrease: ["lose", "change"],
  immune: ["unaffected"],
  immunity: ["unaffected"],
  piercer: ["piercing"],
  dice: ["die"],
  double: ["twice"],
  halve: ["half"],
  polymerization: ["fusion+summon"],
  play: ["activate"],
  use: ["activate"],
  cast: ["activate"],
  stop: ["cannot", "negate"],
  block: ["cannot", "negate"],
  prevent: ["cannot", "negate"],
  lock: ["cannot"],
  copy: ["same"],
  redirect: ["instead"],
  choose: ["target"],
  enemy: ["opponent"],
  rearrange: ["order", "reorder"],
  reorder: ["order"],
  peek: ["look"],
  facedown: ["face+down", "set"],
  faceup: ["face+up"],
  untap: ["position"],
  quick: ["either"],
  turn: ["phase"],
  every: ["each", "all"],
  each: ["every"],
  multiattack: ["second+attack", "attack+twice", "several+attack"],
  onceperturn: ["once+turn", "often"],
  notributes: ["no+tribute", "without+tribute", "instead+tribute"],
  nodestroy: ["cannot+destroyed", "not+destroyed"],
  notarget: ["=cannot be target", "cannot+targeted"],
};
// Little words that say nothing about a block.
const SKIPPED = new Set(
  "a an the to of from on in at when whenever if your you my me i for with by be is are it its and or as that this their his any do does get have has card cards".split(
    " ",
  ),
);
const SCORES = { name: 4, family: 3, text: 2, key: 1, choices: 1 };
const FAMILY_BONUS = 0.5;
// The block its family starts with is the plainest one.
const START_BONUS = 0.75;
const PHRASE_BONUS = 4;
// "when destroyed", "if summoned": the moments and conditions come before the actions.
const MOMENT = /^\s*(when|whenever|if|on|after|during)\b/i;
const MOMENT_BONUS = 2;
const MOMENT_LISTS = ["conds", "relic_when", "relic_if"];
// A typed number also finds a block with a number to set, a little lower.
const ANY_NUMBER = "n";
const SAME_WORD_LOSS = 0.5;
// Longer names say more than was asked for: this much less per word.
const LONG_NAME_LOSS = 0.04;
// The whole effect of one real card rarely is what a general word means.
const ONE_CARD_LOSS = 3;
const TYPO_MIN_LENGTH = 5;
const PARTIAL_MIN_WORDS = 3;

// "destroys", "destroyed" and "destroying" -> "destroy"; "negates", "negated" -> "negat".
function stem(word) {
  if (word.length < 4) return word;
  const short = word.replace(/(?:ies|ing|ed|es|s)$/, "");
  return (short.length < 3 ? word : short).replace(/(?<=\w{3})[ey]$/, "");
}
const plain = (text) =>
  PHRASES.slice(0, 4)
    .reduce((out, [from, to]) => out.replace(from, to), text.toLowerCase())
    // "[[who=you: gain]]" keeps its words, "{n}" goes
    .replace(/\[\[[^:\]]*:|\]\]|\{\w+\}/g, " ");
const wordsOf = (text) =>
  plain(String(text || ""))
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

// The words of the search, each with the other words that count for it.
export function searchWords(query) {
  const text = PHRASES.reduce(
    (out, [from, to]) => out.replace(from, to),
    ` ${query.toLowerCase()} `,
  );
  const all = text.split(/[^a-z0-9]+/).filter(Boolean),
    telling = all.filter((word) => !SKIPPED.has(word));
  return (telling.length ? telling : all).map((word) => ({
    word: stem(word),
    // A word made up above ("multiattack") stands in no block itself.
    others: (SAME_WORDS[word] || SAME_WORDS[stem(word)] || []).map((other) =>
      other.startsWith("=") ? [other] : other.split("+").map(stem),
    ),
  }));
}

// What a search can find a block by. name: what its menu calls it; family: its family's words; choices: its own menus.
export function searchEntry({ name, family, text, key, choices, ...marks }) {
  const fields = {
    name: wordsOf(name),
    family: wordsOf(family),
    text: wordsOf(text),
    key: wordsOf(key),
    choices: wordsOf(choices),
  };
  return {
    fields,
    ...marks,
    joined: ` ${fields.name.map(stem).join(" ")} | ${fields.text.map(stem).join(" ")} `,
  };
}

// Whether two words differ in one letter (added, lost, changed or swapped with its neighbour).
function oneTypo(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const [x, y] = [a.slice(i), b.slice(i)];
  return (
    x.slice(1) === y.slice(1) ||
    x.slice(1) === y ||
    x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2))
  );
}
// How well one word fits a block: 0 when it is not there.
function wordScore(entry, word, typos) {
  if (word.startsWith("="))
    return entry.joined.includes(` ${word.slice(1)}`) ? SCORES.name : 0;
  let best = 0;
  for (const [field, words] of Object.entries(entry.fields)) {
    if (SCORES[field] <= best) continue;
    const there = words.some(
      (each) =>
        (word.length < 3
          ? each === word || stem(each) === word
          : each.startsWith(word)) ||
        (typos &&
          word.length >= TYPO_MIN_LENGTH &&
          oneTypo(word, stem(each).slice(0, word.length + 1))),
    );
    if (there) best = SCORES[field];
  }
  if (!best && /^\d+$/.test(word))
    return wordScore(entry, ANY_NUMBER, false) && SCORES.name - SAME_WORD_LOSS;
  const inFamily = entry.fields.family.some((each) => each.startsWith(word));
  return best > SCORES.family && inFamily ? best + FAMILY_BONUS : best;
}
function searchScore(entry, words, { typos, missing = 0, moment }) {
  let sum = 0,
    lacking = 0;
  for (const { word, others } of words) {
    const other = others.map((all) => {
      const each = all.map((one) => wordScore(entry, one, false));
      return Math.min(...each) && Math.min(...each) - SAME_WORD_LOSS;
    });
    const score = Math.max(wordScore(entry, word, typos), ...other);
    if (!score && ++lacking > missing) return 0;
    sum += score;
  }
  if (words.length > 1) {
    const asTyped = words.map(({ word }) => word).join(" ");
    if (entry.joined.includes(` ${asTyped}`)) sum += PHRASE_BONUS;
  }
  return Math.max(
    sum / words.length -
      LONG_NAME_LOSS * entry.fields.name.length -
      (entry.oneCard ? ONE_CARD_LOSS : 0) +
      (entry.start ? START_BONUS : 0) +
      (moment && entry.moment ? MOMENT_BONUS : 0),
    // Found is found: however far down the list, never lost.
    Number.MIN_VALUE,
  );
}

// The search of one text: pickMode(entries) looks how loosely it must match to find anything, score(entry) rates a block.
export function blockSearch(query, entries) {
  const words = searchWords(query),
    moment = MOMENT.test(query);
  const modes = [
    { moment },
    { moment, typos: true },
    ...(words.length >= PARTIAL_MIN_WORDS
      ? [{ moment, typos: true, missing: 1 }]
      : []),
  ];
  const mode =
    modes.find((each) =>
      entries.some((entry) => searchScore(entry, words, each)),
    ) || modes[0];
  return {
    // Only blocks with most of the words were found.
    partial: Boolean(mode.missing),
    score: (entry) => searchScore(entry, words, mode),
  };
}

// What a block's own menus offer ("either field"), as one text.
const menuWords = (key) =>
  Object.values(editorSpec(key)?.params || {})
    .flatMap(({ options }) => (Array.isArray(options) ? options : []))
    .map((option) => (Array.isArray(option) ? option[1] : option))
    .join(" ");
// What a block of game-data.json can be found by.
export const blockSearchEntry = (category, row) => {
  const family = familyOf(category, row.key);
  return searchEntry({
    name: family ? choiceText(category, row.key) : row.label || row.text,
    family: familyWords(category, row.key),
    text: `${row.tclause || ""} ${row.text || ""} ${row.label || ""}`,
    key: row.key,
    choices: menuWords(row.key),
    oneCard: family?.id === "one_card" || family?.id === "c_one_card",
    start: family?.start === row.key,
    moment: MOMENT_LISTS.includes(category),
  });
};
// The search over an editor's lists [{category, blocks, ...}]: a function of the typed text that gives the same lists,
// each with only the blocks it finds (best first) and "best", its highest score.
export function sectionSearch(sections) {
  let entries = null,
    last = null;
  return (query) => {
    if (last?.query === query) return last;
    entries ??= new Map(
      sections.flatMap(({ category, blocks }) =>
        blocks.map((row) => [row, blockSearchEntry(category, row)]),
      ),
    );
    const { partial, score } = blockSearch(query, [...entries.values()]);
    last = sections.map((section) => {
      const found = section.blocks
        .map((row) => [score(entries.get(row)), row])
        .filter(([points]) => points)
        .sort(([a], [b]) => b - a);
      return {
        ...section,
        blocks: found.map(([, row]) => row),
        best: found[0]?.[0] || 0,
      };
    });
    return Object.assign(last, { query, partial });
  };
}
