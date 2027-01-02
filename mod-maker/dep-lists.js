// What a dependency (deps.js) adds to the Maker's lists besides cards: its relics, packs, curses, duelists, opponents and
// shop categories, as rows of data/game-data.json. Every picker and check then treats them like the game's own (user,
// 2027-01-01: "let mods use everything from the mods they depend on"). The game loads the dependency first and finds
// these by the same IDs and keys.

const list = (value) =>
  (Array.isArray(value) ? value : []).filter(
    (entry) => entry && typeof entry === "object",
  );

// textOf(blocks): the text written from a relic's or curse's blocks, for one without its own.
function described(entry, textOf) {
  if (entry.description) return String(entry.description);
  try {
    return entry.blocks?.length ? textOf(entry.blocks) : "";
  } catch {
    return "";
  }
}
const relicRow = (relic, textOf) => ({
  key: relic.key,
  name: relic.name || relic.key,
  price: Number(relic.price) || 0,
  description: described(relic, textOf),
  effect: relic.effect || "",
  tag: relic.tag || "",
  amount: Number(relic.amount) || 0,
  shadow: String(relic.key).startsWith("cursed_"),
  fused: Array.isArray(relic.fused_from),
});
// cards: the dependency's own cards, which can name their packs themselves ("packs": [{pack, rarity}]).
function packRow(pack, cards) {
  const common = [...(pack.common || [])],
    rare = [...(pack.rare || [])];
  for (const card of cards)
    for (const { pack: id, rarity } of list(card.packs))
      if (id === pack.id)
        (rarity === "Common" ? common : rare).push(Number(card.id));
  return {
    id: pack.id,
    name: pack.name || pack.id,
    draft_only: !!pack.draft_only,
    cards: new Set([...common, ...rare]).size,
    common,
    rare,
  };
}
const loadoutRow = (loadout, name) => ({
  name,
  starting_relic: loadout.starting_relic,
  starting_packs: loadout.starting_packs || [],
});
function duelistRow(duelist) {
  const loadoutInfo = [
    loadoutRow(duelist, duelist.loadout_name || "Standard"),
    ...list(duelist.loadouts).map((loadout) =>
      loadoutRow(loadout, loadout.name || "Loadout"),
    ),
  ];
  return {
    id: duelist.key,
    name: duelist.name || duelist.key,
    sprite: duelist.sprite,
    pack: duelist.pack,
    starting_relic: duelist.starting_relic,
    loadouts: loadoutInfo.map((loadout) => loadout.name),
    loadoutInfo,
  };
}
const categoryRow = ([key, category]) => ({
  key,
  name: category?.name || key,
  offered: true,
  relics: [...(category?.relics || []), ...(category?.add_relics || [])],
  tiers: category?.relic_tiers || {},
  cards: (category?.add_cards || []).map(Number),
});

// read(path): a JSON file of the dependency, or null.
export function depLists(read, textOf) {
  const keyed = (path) => list(read(path)?.add).filter((entry) => entry.key),
    cards = list(read("cards/cards.json")?.add),
    duelists = keyed("characters.json");
  return {
    relics: keyed("relics.json").map((relic) => relicRow(relic, textOf)),
    packs: list(read("packs.json")?.add)
      .filter((pack) => pack.id)
      .map((pack) => packRow(pack, cards)),
    curses: keyed("curses.json").map((curse) => ({
      key: curse.key,
      name: curse.name || curse.key,
      description: described(curse, textOf),
    })),
    characters: duelists
      .filter((duelist) => duelist.playable !== false)
      .map(duelistRow),
    opponents: duelists
      .filter((duelist) => duelist.opponent)
      .map(({ key, name }) => ({ id: key, name: name || key })),
    categories: Object.entries(read("weights.json")?.shop_categories || {})
      .filter(([key]) => !key.startsWith("_"))
      .map(categoryRow),
  };
}

// base with every row of added whose ID (or key) it does not have yet.
export function withRows(base, added, id) {
  const have = new Set(base.map((row) => String(row[id])));
  return [
    ...base,
    ...added.filter((row) => {
      const name = String(row[id]);
      if (have.has(name)) return false;
      have.add(name);
      return true;
    }),
  ];
}
