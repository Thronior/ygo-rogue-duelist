// Text helpers for the pack inspection window. Imported by mobile.js.
import { cardFrame } from "../ai/cpu-deck-model.js";
// The Millennium Puzzle packs (content.py _fill_millennium_puzzles): Green every Spell, Red every Trap,
// Yellow every monster, Purple every card. Whole sentences so each translates as one string.
const ALL_CARD_PACKS = {
  "WC4-20": "This pack includes all Spell cards in the game.",
  "WC4-21": "This pack includes all Trap cards in the game.",
  "WC4-22": "This pack includes all Monster cards in the game.",
  "WC4-23": "This pack includes all cards in the game.",
};

// Description for the four "all cards" packs; "" for any other pack.
export function allCardsPackDescription(pack) {
  return pack && Object.hasOwn(ALL_CARD_PACKS, pack.id)
    ? ALL_CARD_PACKS[pack.id]
    : "";
}

// Pull chance (0..1) as a percent; a tiny but non-zero chance shows "<1%".
export function formatPackChance(chance) {
  const value = Number(chance) || 0;
  if (value > 0 && Math.round(value * 100) === 0) return "<1%";
  return `${Math.round(value * 100)}%`;
}

// Sorted copy of the pack entries. sort: "frame" (card frame order), "unregistered" (cards the player has not registered
// yet first), anything else by pull chance, lowest first, locked cards last. Ties fall back to name, then id.
export function sortPackCards(entries, sort, card, registered) {
  return [...entries].sort((a, b) => {
    const x = card(a.id),
      y = card(b.id);
    const primary =
      sort === "frame"
        ? cardFrame(x) - cardFrame(y)
        : sort === "unregistered"
          ? Number(registered(a.id)) - Number(registered(b.id))
          : (a.locked ? Infinity : a.chance) - (b.locked ? Infinity : b.chance);
    return primary || x.name.localeCompare(y.name) || a.id - b.id;
  });
}

// Dec 24: the pack window's search box (Discord Deksametazon, "search for a specific card in a pack to see if its in
// there before buying"). It filters the whole pack, not only the cards drawn so far: the list is cut to `shown` after
// this. `match` is the summary-link filter (or null); `query` is tested with `matchesQuery(card, query)`.
export function filterPackEntries(
  entries,
  card,
  { match = null, query = "", matchesQuery } = {},
) {
  const q = String(query || "").trim();
  if (!match && !q) return entries;
  return entries.filter((x) => {
    const c = card(x.id);
    return (!match || match(c)) && (!q || !!(c && matchesQuery(c, q)));
  });
}

// Dec 24: the rarest cards of a pack, for the hover card on the opponent screen (OGMagikarps: "you have to click and
// close every pack to see whats in it"). Read from the pack's printed rarities, rarest first, then the Rare slot.
const RARITY_RANK = [
  "Ultimate Rare",
  "Secret Rare",
  "Ultra Rare",
  "Super Rare",
  "Rare",
];
export function rarestPackCards(pack, limit = 8) {
  if (!pack) return [];
  const rank = (id) => {
    const names = pack.rarities?.[id] || [];
    let best = RARITY_RANK.length;
    for (const name of names) {
      const i = RARITY_RANK.indexOf(name);
      if (i >= 0 && i < best) best = i;
    }
    return best;
  };
  const ids = [...new Set([...(pack.rare || []), ...(pack.common || [])])];
  return ids
    .map((id, order) => [id, rank(id), order])
    .sort((a, b) => a[1] - b[1] || a[2] - b[2])
    .slice(0, limit)
    .map(([id]) => id);
}

// Dec 24: the card list windows' search box (pack window, shop boost list): `apply(text)` runs 300 ms after the last
// letter, only when the text changed, and not after the window is gone. The caller redraws only its grid, so the box
// keeps its focus and caret. Returns a function that cancels a pending search.
export const PACK_SEARCH_MS = 300;
export const packSearchInput = () =>
  `<input type="search" class="deck-bar-search pack-search" data-pack-search placeholder="Search cards" aria-label="Search names and effect text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">`;
export function watchPackSearch(input, apply, alive = () => true) {
  let timer = 0,
    last = "";
  input?.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!alive() || input.value === last) return;
      last = input.value;
      apply(last);
    }, PACK_SEARCH_MS);
  });
  return () => clearTimeout(timer);
}
