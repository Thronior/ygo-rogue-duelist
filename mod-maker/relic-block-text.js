// The settings the relic blocks gained, in words, for the text under the relic editor: which cards a moment is about,
// how many cards an action takes and from where, coins, limits, "and if you do". The same as
// game/modding/relic_options.py, which writes the text players read: change both together
// (tests/js/mod_maker_blocks.test.mjs compares them). Used by blocks-editor.js.
import { article, countWords, fromWords, noun } from "./mod-block-text.js";

const MONSTER = { kind: "monster" };
// The words of a moment that name its cards, the first one found being replaced.
const CARD_WORDS = [
  "a card",
  "monster effect",
  "Spell Card",
  "Trap Card",
  "monster",
  "card",
];
const WEAKENS = /^(weaken_|opponent_boost_)/;
const isFilter = (value) =>
  Boolean(value) && typeof value === "object" && Object.keys(value).length > 0;
const number = (value) => Number(value).toLocaleString("en-US");

// "either player's" for the moments that were only yours or your opponent's.
export const sideWords = (text, block) =>
  block.side === "either"
    ? text
        .replace("{side} draws", "either player draws")
        .replace("{side}", "either player's")
    : text;
export const phaseWords = (text, block) =>
  block.k === "phase" && block.phase === "battle_end"
    ? text.replace("At the start", "At the end")
    : text;

function momentWords(when, words, settings) {
  if (isFilter(when.cards)) {
    const monster = settings.when[when.k].cards.monster,
      named = noun({ ...(monster ? MONSTER : {}), ...when.cards });
    const plain = CARD_WORDS.find((word) => words.includes(word));
    if (when.k === "drawn") words += " " + article(named);
    else if (plain)
      words = words.replace(
        plain,
        { "a card": article(named), "monster effect": `${named}'s effect` }[
          plain
        ] || named,
      );
  }
  const by = { battle: "battle ", effect: "effect " }[when.by] || "",
    amount = when.amount ? `${number(when.amount)} or more ` : "";
  if (when.k === "lp_gained") return words.replace("LP", amount + "LP");
  return words
    .replace("battle damage", amount + "battle damage")
    .replace("take damage", `take ${amount}${by}damage`)
    .replace("takes damage", `takes ${amount}${by}damage`);
}

// An older one-choice monster setting ("Dragon", "set:Harpie", "kind:low") as a filter.
function oneChoice(monster, attributes) {
  if (monster.startsWith("set:")) return { setname: monster.slice(4) };
  if (monster.startsWith("kind:")) {
    const kind = monster.slice("kind:".length);
    return (
      { low: { level_max: 4 }, high: { level_min: 5 }, token: {} }[kind] || {
        frame: kind,
      }
    );
  }
  return attributes.includes(monster) ? { attr: monster } : { race: monster };
}
// relic_options._pick: a picking block as the general action it is.
function pickOf(block, relicBlocks) {
  const [to, side, zone, which, atRandom] = relicBlocks.picks[block.k],
    selector = { ...which };
  if (isFilter(block.monster)) Object.assign(selector, block.monster);
  else if (block.monster && block.monster !== "any")
    Object.assign(selector, oneChoice(block.monster, relicBlocks.attributes));
  if (block.k === "search_deck_choose") selector.level_max = block.n;
  Object.assign(selector, block.cards);
  const from = block.from || "hand",
    source = { hand_deck: "deck_hand" }[from] || from;
  return {
    ...selector,
    to: block.to || to,
    side: block.from_side || side,
    zone: block.zone || (block.k === "summon_choose" ? source : zone),
    n: block.many || (block.k === "gy_to_deck" ? block.n : 1),
    up_to: Boolean(block.up_to),
    random: block.pick ? block.pick === "random" : atRandom,
    position: block.position || "either",
  };
}
function pickWords(block, relicBlocks) {
  const piece = pickOf(block, relicBlocks),
    { n: amount, to } = piece;
  piece.kind ??= piece.zone === "mzone" ? "monster" : "card";
  if (piece.kind === "card") delete piece.kind;
  const upTo = piece.up_to && amount !== 1 ? "up to " : "",
    counted = `${upTo}${amount} ${piece.random ? "random " : ""}${noun(piece, amount !== 1)}`;
  if (to === "discard")
    return `${piece.side === "opp" ? "your opponent discards" : "discard"} ${counted}`;
  let [verb, after] = relicBlocks.destinations[to] || ["add", ""];
  if (to === "hand") {
    const owner = { both: " the", you: " your" }[piece.side] || " their";
    [verb, after] = ["mzone", "st", "field"].includes(piece.zone)
      ? ["return", " to the hand"]
      : ["add", ` to${owner} hand`];
  }
  const position =
    to === "summon" ? relicBlocks.positions[piece.position] || "" : "";
  return `${verb} ${counted} ${fromWords(piece)}${after}${position}`;
}
// Whether an action has one of the settings the picking blocks gained.
const isPick = (block, relicBlocks) =>
  block.k in relicBlocks.picks &&
  Object.keys(relicBlocks.settings.do[block.k] || {}).some((name) => {
    const value = block[name];
    return name === "cards"
      ? isFilter(value)
      : value !== undefined && value !== null && value !== "";
  });

// One relic block in words. plain(text, block): the block's usual text, for the parts that did not change.
export function relicPartWords(text, block, relicBlocks, plain) {
  const { settings } = relicBlocks;
  if (isPick(block, relicBlocks)) return pickWords(block, relicBlocks);
  if (isFilter(block.monster)) {
    const words = plain(
      text
        .replace("{monster} monsters", () =>
          noun({ ...MONSTER, ...block.monster }, true),
        )
        .replace("{monster} monster", () =>
          noun({ ...MONSTER, ...block.monster }),
        ),
      { ...block, monster: "any" },
    );
    return WEAKENS.test(block.k)
      ? words.replace("monsters", noun({ ...MONSTER, ...block.monster }, true))
      : words;
  }
  if (block.k === "cost_discard" && isFilter(block.cards))
    return "discard " + countWords({ ...block.cards, n: block.n });
  if (block.k === "phase") {
    const [label] = relicBlocks.when
      .find((row) => row.key === "phase")
      .params.phase.options.find((option) => option[1] === block.phase) || [
      "Draw Phase",
    ];
    return plain(text, block).replace("{phase}", label.replace(/ \(.*\)$/, ""));
  }
  const words = plain(text, block);
  return block.k in settings.when ? momentWords(block, words, settings) : words;
}

export function coinWords(block) {
  const count = block.coins || 1,
    heads = Math.min(count, block.heads || 1);
  if (count === 1) return "toss a coin, and if it is heads, ";
  const needed =
    heads === count ? "all are heads" : `${heads} or more are heads`;
  return `toss ${count} coins, and if ${needed}, `;
}
export const timesWords = (block, words) =>
  Number(block.times) > 1
    ? words.replace("once", `up to ${block.times} times`)
    : words;
export const joinRelicWords = (blocks, texts) =>
  texts.reduce(
    (out, text, i) =>
      i
        ? out +
          (blocks[i].link === "if_done" ? ", and if you do, " : ", then ") +
          text
        : text,
    "",
  );
