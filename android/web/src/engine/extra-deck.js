// One Extra Deck rule for the whole game (user, Dec 15: "make them all match for the mod maker and modders' ease"):
// Fusion, Synchro, Xyz and Link Monsters go in the Extra Deck; every other card, a Pendulum Monster included, goes in the
// Main Deck. Deck counts, the deck editors, deck checks, mods and the Mod Maker all read it from here (Python:
// campaign.EXTRA_DECK_TYPES; the Draft Worker: draft-pool.mjs). Before, most counts took Fusion only, so a mod's Synchro
// counted toward the 40 Main Deck cards and then went to the Extra Deck in the duel (CrazinAsian, Discord Dec 15).
export const EXTRA_DECK_TYPES = 0x40 | 0x2000 | 0x800000 | 0x4000000;
export const EXTRA_DECK_KINDS = ["Fusion", "Synchro", "Xyz", "Link"];
export const isExtraType = (type) => !!(Number(type || 0) & EXTRA_DECK_TYPES);
export const isExtraDeckCard = (c) => isExtraType(c?.data?.type);
// A card type written in words, as mods and the Mod Maker do ("Synchro Monster", "Fusion Effect Monster"...).
export const isExtraTypeName = (name) =>
  new RegExp(`\\b(${EXTRA_DECK_KINDS.join("|")})\\b`).test(String(name || ""));
