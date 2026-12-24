// When "Chain sometimes" asks the player about this card (user, 2026-12-10: "add a setting to modify when the game asks
// to chain on chain sometimes to your custom cards (whenever possible, when a monster is summoned, when an attack is
// declared, etc.) Allow players to choose multiple. Default would be the default chain sometimes settings"). Stored as
// the card's "chain_ask" (a list) and "chain_ask_turn"; the game reads them in duel-presentation.js (CHAIN_MOMENTS).
// Nothing ticked (user, Dec 11): the game asks when a monster is Summoned, an attack is declared or an effect is activated
// (duel-presentation.js MOD_CARD_MOMENTS).
// Imported by card-studio.js (chainAskBox).
import { el } from "./form.js";
import { icon } from "./icons.js";

// [key, label, note] for each tickable moment. The keys are saved in the card's chain_ask list, so they must not be
// renamed (the game matches them in CHAIN_MOMENTS).
export const CHAIN_MOMENTS = [
  [
    "any",
    "Whenever possible",
    "asks in every window where the card can be activated, like Chain always",
  ],
  ["summon", "When a monster is Summoned", "Normal, Special or Flip Summon"],
  ["attack", "When an attack is declared", ""],
  ["damage_step", "In the Damage Step", "including damage calculation"],
  [
    "chain",
    "In answer to a chain",
    "when another card or effect was just activated",
  ],
  [
    "before_battle",
    "Before the opponent's Battle Phase",
    "the end of their Main Phase 1",
  ],
  ["battle_start", "At the start of the Battle Phase", ""],
  ["draw_phase", "In the Draw Phase", ""],
  ["standby", "In the Standby Phase", ""],
  ["end_phase", "In the End Phase", ""],
  ["set", "When a card is Set", ""],
  ["destroyed", "When a card is destroyed", ""],
  ["to_grave", "When a card is sent to the GY", ""],
  ["damage", "When a player takes damage", ""],
  ["recover", "When a player gains LP", ""],
  ["draw", "When a card is drawn", ""],
  ["position", "When a monster changes its battle position", ""],
];
// [value, label] for chain_ask_turn; '' means no restriction and the field is left out of the card.
const TURNS = [
  ["", "On either player's turn"],
  ["mine", "Only on my turn"],
  ["theirs", "Only on the opponent's turn"],
];

// Builds the "When Chain sometimes asks" panel for a card; changed() marks the mod dirty, rerender() redraws the panel.
// Not offered for Tokens and Normal Monsters (they have no effect to activate).
export function chainAskBox(card, rerender, changed) {
  if (card.type === "Token" || card.type === "Normal Monster")
    return el("span");
  const chosen = new Set(Array.isArray(card.chain_ask) ? card.chain_ask : []);
  // Writes the ticked moments back in list order; unticking everything removes both fields (the default behaviour).
  const save = () => {
    if (chosen.size)
      card.chain_ask = CHAIN_MOMENTS.map(([k]) => k).filter((k) =>
        chosen.has(k),
      );
    else {
      delete card.chain_ask;
      delete card.chain_ask_turn;
    }
    changed();
    rerender();
  };
  const boxes = CHAIN_MOMENTS.map(([key, label, note]) => {
    const input = el("input", { type: "checkbox" });
    input.checked = chosen.has(key);
    input.onchange = () => {
      if (input.checked) chosen.add(key);
      else chosen.delete(key);
      save();
    };
    return el(
      "label",
      { class: "chain-moment", title: note },
      input,
      el("span", { text: label }),
      note ? el("small", { class: "muted", text: note }) : null,
    );
  });
  const turn = el(
    "select",
    { "aria-label": "Which turns" },
    ...TURNS.map(([v, t]) => el("option", { value: v, text: t })),
  );
  turn.value = card.chain_ask_turn || "";
  turn.disabled = !chosen.size;
  turn.onchange = () => {
    if (turn.value) card.chain_ask_turn = turn.value;
    else delete card.chain_ask_turn;
    changed();
  };
  return el(
    "section",
    { class: "panel chain-ask" },
    el(
      "h4",
      { class: "section" },
      icon("event"),
      el("span", { text: 'When "Chain sometimes" asks' }),
    ),
    el("p", {
      class: "hint",
      text: chosen.size
        ? "On Chain sometimes the game asks about this card at any of the ticked moments (only when it can really be activated then). Chain always and No chain still work as usual."
        : "Nothing ticked: Chain sometimes asks about this card whenever it can be activated when a monster is Summoned, when an attack is declared and when an effect is activated. Tick one or more to choose other moments.",
    }),
    el("div", { class: "chain-moments" }, ...boxes),
    el(
      "label",
      { class: "row chain-turn" },
      el("span", { text: "Turns" }),
      turn,
    ),
  );
}
