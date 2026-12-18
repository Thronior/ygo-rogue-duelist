// Draft Duels "Starter relics" room option (user, 2026-12-01: "It just adds the starter relic to the characters. Non duel
// relics should be replaced with duel relics that make sense for the character pack and archetypes").
// Shared by the rooms Worker (multiplayer/cloudflare/collector.mjs deals the relics when the draft starts) and the client
// (character select and lobby previews). Each player's loadout keeps its starter relic (content `starting_relic`, or the
// alternate loadout's) when it works in a duel. A starter that only acts outside duels (shop stock, coins, rewards,
// healing between duels) is swapped for the duel relic below. Replacements come from the Draft relic list
// (draft-relics.json), never a shadow relic, a fused relic or one of the hidden loadout relics (data/loadout-relics.json).
// Tests: _legacy/tests/android/test_draft_starter_relics_dec1.mjs (table, both seats in the engine) and
// multiplayer/cloudflare/draft-starters.test.mjs (the room option).
export const STARTER_RANDOM = "random";
// Ryou Bakura's Fortune's Favorite draws one of these when the draft starts (the Worker draws it once for the room).
export const STARTER_RANDOM_POOL = [
  "pendulum",
  "menagerie",
  "kindred_bond",
  "village_banner",
  "solo",
  "desperate",
  "stand_tall",
  "fire_extinguisher",
  "sacrifice_the_weak",
  "token_defender",
];
// "character:variant" -> [replacement, starter it replaces, reason]
export const STARTER_REPLACEMENTS = {
  "3:1": [
    "kindred_bond",
    "amazoness_standard",
    "Amazoness is a Warrior team that grows stronger together, like Amazoness Paladin.",
  ],
  "4:1": [
    "token_defender",
    "machine_duplication",
    "Lamb Tokens stand in for Machine Duplication's Clone Tokens: Tributes for Perfect Machine King and Fiendish Engine Ω.",
  ],
  "6:1": [
    "sealed_fate",
    "destiny_hourglass",
    "Keeps Destiny Board and the Spirit Messages, the loadout's win condition, safe from targeting.",
  ],
  "7:1": [
    "toon_premiere",
    "toon_world",
    "Starts every duel with Toon World face-up, the Toon loadout's key card.",
  ],
  "12:1": [
    "village_banner",
    "ninja_scroll",
    "Strike Ninja, Ninja Grandmaster Sasuke and the pack's Warriors are Level 4.",
  ],
  "13:1": [
    "swordsman_oath",
    "evolution_tablet",
    "LV monsters gain 400 ATK: Silent Swordsman LV3/LV5 and the other LV lines.",
  ],
  "14:1": [
    "village_banner",
    "necrovalley_tablet",
    "Almost every Gravekeeper's monster is Level 4.",
  ],
  "16:0": [
    "traps_no_more",
    "mind_reader",
    "Jinzo's effect as a relic, for the Psychic Units Jinzo deck.",
  ],
  "23:0": [
    "token_defender",
    "bargain",
    "The Exodia deck stalls: a Lamb Token on an empty field buys turns to draw the pieces.",
  ],
  "24:0": [
    "echo_glass",
    "satchel",
    "The Thunder Thief takes a copy of an opponent's monster, like his Snatch Steal.",
  ],
  "29:0": [
    "kindred_bond",
    "fusion_chamber",
    "Her Fairies (St. Joan, The Forgiving Maiden, Darklord Marie) share one Type.",
  ],
  "33:1": [
    "sun_judgment",
    "archfiend_contract",
    "Archfiends pay LP to stay on the field; each payment burns the opponent.",
  ],
  "36:0": [
    "menagerie",
    "duelist_catalogue",
    "Random packs bring many different Types.",
  ],
  "36:1": [
    STARTER_RANDOM,
    "random_pack_archetype",
    "Fortune's Favorite stays random: one of STARTER_RANDOM_POOL, drawn when the draft starts.",
  ],
  "37:1": [
    "echo_glass",
    "absolute_random",
    "Copycat's own Mirror Match relic.",
  ],
};
// Duel starters outside the Draft offer list only because their shop tag is "economy"; they act in the duel and are
// checked on both seats in _legacy/tests/android/test_draft_starter_relics_dec1.mjs.
export const DUEL_STARTERS_OUTSIDE_DRAFT_POOL = [
  "ritual_vestment",
  "trap_weaver",
  "burn_proficiency",
  "patient_guardian",
  "grave_lantern",
];
// The relic this loadout brings to a Starter relics room: a relic key, STARTER_RANDOM, or null (no starter).
// startingRelic: the loadout's own starting_relic (alternate loadout's for variant 1).
export function draftStarter(character, variant, startingRelic) {
  const swap = STARTER_REPLACEMENTS[`${character}:${variant === 1 ? 1 : 0}`];
  if (swap) return swap[0];
  return typeof startingRelic === "string" &&
    startingRelic &&
    startingRelic !== "none" &&
    !startingRelic.startsWith("random")
    ? startingRelic
    : null;
}
// The loadout's starting relic from a content/catalog character (variant 1 reads the alternate loadout's).
export const loadoutStarter = (c, variant) =>
  variant === 1 && c?.alternate
    ? (c.alternate.starting_relic ?? c.starting_relic)
    : c?.starting_relic;
// The relic actually dealt: STARTER_RANDOM draws from the pool.
export function dealStarter(key, random = Math.random) {
  return key === STARTER_RANDOM
    ? STARTER_RANDOM_POOL[
        Math.min(
          STARTER_RANDOM_POOL.length - 1,
          Math.floor(random() * STARTER_RANDOM_POOL.length),
        )
      ]
    : key;
}
