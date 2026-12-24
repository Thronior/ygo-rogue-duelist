// "Test in a duel" (user 2026-12-07): a card or relic tested in a duel set up here. The game (mod-test-duel.js) opens a
// Free Duel on turn 3 in your Main Phase 1, with these hands, fields, relics and LP; both Decks are random Level 4 Normal
// Monsters, plus any cards put in a Deck here (to test search effects: Dragunfire on Discord, Dec 10). "Skip setup"
// sends the card alone (or the relic) and fills both hands with random Level 4 monsters.
// Dec 10 (user: "allow the player to control both the cpu and the player when testing their cards. Also allow players
// to create a board state for testing custom cards and relics"; "also allow players to decide what the deck should be"):
// monsters in Defense Position or Set, Spells/Traps face-up, cards in the GY or banished; each side's Deck is random
// monsters (as before), only the cards put in it, or a whole deck of the mod or the game; "Play both sides" gives you
// the opponent's choices too (the game's hotseat-duel.js).
import { el } from "./form.js";
import { ask } from "./ui.js";
import { cardPicker } from "./card-picker.js";
import { relicChips } from "./pickers.js";
import { project } from "./store.js";
import { game } from "./schemas.js";
import { parseYdk } from "./deck-rules.js";

// The zones of each side of a test scenario. These key names are what the game's mod-test-duel.js reads: they must
// stay.
const ZONES = [
  "hand",
  "monsters",
  "monsters_def",
  "monsters_set",
  "spells",
  "spells_up",
  "gy",
  "banished",
  "deck",
];
// Starting LP of a side, and the most a side can be given.
const DEFAULT_LP = 8000;
const MAX_LP = 1000000;
// An empty side: no cards or relics, 8000 LP, the random Deck.
const blank = () => ({
  ...Object.fromEntries(ZONES.map((zone) => [zone, []])),
  relics: [],
  lp: DEFAULT_LP,
  deck_pick: "",
});
// A deck file of the mod: decks/<name>.ydk.
const DECK_RX = /^decks\/(.+)\.ydk$/;
// The Deck choice: '' random monsters, 'only' the cards put in it, 'mod:<name>', 'game:<file>' or 'starter:<id>'.
function deckChoice(pick) {
  if (pick === "only") return { deck_mode: "only" };
  const [kind, key] = [
    pick.slice(0, pick.indexOf(":")),
    pick.slice(pick.indexOf(":") + 1),
  ];
  if (kind === "mod") {
    const deck = parseYdk(project.text[`decks/${key}.ydk`] || "");
    return { deck_full: { main: deck.main, extra: deck.extra } };
  }
  if (kind === "game") {
    const deck = (game.gameDecks || []).find(
      (gameDeck) => gameDeck.file === key,
    );
    if (deck)
      return { deck_full: { main: deck.main, extra: deck.extra || [] } };
  }
  if (kind === "starter") {
    const deck = (game.starterDecks || []).find(
      (starter) => starter.id === key,
    );
    if (deck) return { deck_full: { main: deck.cards, extra: [] } };
  }
  return {};
}
// The Deck select of one side; its value is kept in sideSetup.deck_pick (see deckChoice).
function deckSelect(sideSetup) {
  const mods = Object.keys(project.text)
    .map((path) => DECK_RX.exec(path)?.[1])
    .filter(Boolean)
    .sort();
  const games = game.gameDecks || [],
    owners = [...new Set(games.map((deck) => deck.opponent))];
  const select = el(
    "select",
    { "aria-label": "Deck" },
    el("option", {
      value: "",
      text: "Random Level 4 monsters + the cards put in it",
    }),
    el("option", { value: "only", text: "Only the cards put in it" }),
    ...(mods.length
      ? [
          el(
            "optgroup",
            { label: "This mod's decks" },
            ...mods.map((name) =>
              el("option", { value: "mod:" + name, text: name }),
            ),
          ),
        ]
      : []),
    el(
      "optgroup",
      { label: "Starter decks" },
      ...(game.starterDecks || []).map((deck) =>
        el("option", { value: "starter:" + deck.id, text: deck.name }),
      ),
    ),
    ...owners.map((owner) =>
      el(
        "optgroup",
        { label: owner },
        ...games
          .filter((deck) => deck.opponent === owner)
          .map((deck) =>
            el("option", {
              value: "game:" + deck.file,
              text: `${owner} · Tier ${deck.tier}`,
            }),
          ),
      ),
    ),
  );
  // A saved pick the list no longer has goes back to random monsters.
  select.value = sideSetup.deck_pick || "";
  if (select.value !== (sideSetup.deck_pick || "")) sideSetup.deck_pick = "";
  select.onchange = () => {
    sideSetup.deck_pick = select.value;
  };
  return select;
}
let last = null; // the last setup, kept while the Maker is open

// subject: {card: id} or {relic: key}. Returns the scenario to send, or null when cancelled.
export async function testDuelSetup(subject) {
  const setup = structuredClone(last || { you: blank(), opponent: blank() });
  for (const sideKey of ["you", "opponent"])
    setup[sideKey] = { ...blank(), ...setup[sideKey] };
  // True when the card is already in your hand or on your field.
  const placed = (id) =>
    ["hand", "monsters", "spells"].some((zone) => setup.you[zone].includes(id));
  if (subject.card && !placed(subject.card))
    setup.you.hand.unshift(subject.card);
  if (subject.relic && !setup.you.relics.includes(subject.relic))
    setup.you.relics.unshift(subject.relic);
  // Copies (Discord, 2026-12-07; more zones since): up to 10 in a hand, 5 per field row, 30 in the GY or banished,
  // 60 in the Deck. The game drops cards that do not fit the zones still free (5 monster zones in all, 5 Spell & Trap
  // zones in all). Zone -> [label, badge, most cards].
  const ZONE = {
    hand: ["hand", "H", 10],
    monsters: ["monsters (Attack)", "M", 5],
    monsters_def: ["monsters (face-up Defense)", "Df", 5],
    monsters_set: ["Set monsters", "St", 5],
    spells: ["Set Spells & Traps", "S", 5],
    spells_up: ["face-up Spells & Traps", "Su", 5],
    gy: ["GY", "G", 30],
    banished: ["banished cards", "B", 30],
    deck: ["Deck", "D", 60],
  };
  // Zone -> the short name on the picker's buttons.
  const SHORT = {
    hand: "Hand",
    monsters: "Atk",
    monsters_def: "Def",
    monsters_set: "Set",
    spells: "S/T",
    spells_up: "S/T↑",
    gy: "GY",
    banished: "Ban.",
    deck: "Deck",
  };
  // A card-picker group for one zone of one side (badge: the mark on a placed card; max: cards the zone takes).
  const group = (side, key) => {
    const [what, badge, max] = ZONE[key];
    return {
      label: (side === "you" ? "Your " : "Opponent ") + what,
      badge: (side === "you" ? "" : "o") + badge,
      max,
      row: side === "you" ? "You" : "Opp.",
      short: SHORT[key],
      hideEmpty: key !== "hand",
      ids: () => setup[side][key],
      add: (id) => setup[side][key].push(id),
      remove: (id) => {
        const i = setup[side][key].indexOf(id);
        if (i >= 0) setup[side][key].splice(i, 1);
      },
    };
  };
  const picker = cardPicker({
    groups: [
      ...ZONES.map((zone) => group("you", zone)),
      ...ZONES.map((zone) => group("opponent", zone)),
    ],
    empty: "None.",
  });
  // The LP box of a side (1 to 1,000,000; 8000 when the box holds no number).
  const lp = (side) => {
    const input = el("input", {
      type: "number",
      min: 1,
      max: MAX_LP,
      step: 500,
      value: setup[side].lp,
      "aria-label": side === "you" ? "Your LP" : "Opponent LP",
    });
    input.onchange = () => {
      setup[side].lp = Math.max(
        1,
        Math.min(MAX_LP, Number(input.value) || DEFAULT_LP),
      );
      input.value = setup[side].lp;
    };
    return input;
  };
  // One side's column: LP, Deck and relics.
  const side = (key, title) =>
    el(
      "div",
      { class: "td-side" },
      el("strong", { text: title }),
      el("label", {}, el("span", { text: "LP" }), lp(key)),
      el("label", {}, el("span", { text: "Deck" }), deckSelect(setup[key])),
      el(
        "div",
        {},
        el("span", { class: "muted", text: "Relics" }),
        relicChips(
          () => setup[key].relics,
          (relics) => {
            setup[key].relics = relics;
          },
          { empty: "None", label: "Add a relic" },
        ),
      ),
    );
  const both = el("input", {
    type: "checkbox",
    checked: !!setup.both,
    onchange: () => {
      setup.both = both.checked;
    },
  });
  const answer = await ask({
    title: "Test in a duel",
    icon: "play",
    text: [
      "The game opens a Free Duel on turn 3, in your Main Phase 1, with the board you set here: under each card, add it to a hand, the field (Atk: face-up Attack Position, Def: face-up Defense Position, Set: face-down), the Spell & Trap Zone (Set or face-up; Field Spells always face-up), the GY, banished, or the Deck (to test cards that search). Choose each Deck below.",
      el(
        "div",
        { class: "td-sides" },
        side("you", "You"),
        side("opponent", "Opponent"),
      ),
      el(
        "label",
        { class: "td-both" },
        both,
        el("span", {
          text: "Play both sides: you make the opponent's choices too, and the board turns around whenever they act (no CPU).",
        }),
      ),
      picker,
    ],
    buttons: [
      { label: "Cancel", value: null },
      { label: "Skip setup (random Level 4 monsters)", value: "skip" },
      { label: "Start the test duel", value: "start", kind: "primary" },
    ],
  });
  if (!answer) return null;
  if (answer === "skip") {
    const you = blank();
    you.relics = subject.relic ? [subject.relic] : [];
    if (subject.card) you.hand = [subject.card];
    return { you, opponent: blank(), fill: true };
  }
  // The scenario sent to the game: {you, opponent, both}, each side's deck_pick turned into deck_mode or deck_full.
  last = setup;
  const out = structuredClone(setup);
  for (const sideKey of ["you", "opponent"]) {
    const pick = out[sideKey].deck_pick;
    delete out[sideKey].deck_pick;
    Object.assign(out[sideKey], deckChoice(pick || ""));
  }
  out.both = !!setup.both;
  return out;
}
