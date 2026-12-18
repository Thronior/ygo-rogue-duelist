// Read-only projection. No save, engine, network, or storage access in this module.
export const asList = (value) => (Array.isArray(value) ? value : []);
const faceUp = (card) => !!(Number(card?.position) & 5);
const number = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);

export function localArt(src) {
  // Deliberately excludes remote URLs, blob URLs (mod/localized art), and traversal.
  if (typeof src !== "string") return "";
  const clean = src
    .replace(/^https:\/\/appassets\.androidplatform\.net\//, "")
    .replace(/^\//, "");
  return /^(assets|textures)\/[\w./ -]+\.(png|jpe?g|webp|gif)$/i.test(clean) &&
    !clean.split("/").some((p) => p === ".." || p === ".")
    ? "/" + clean
    : "";
}
export function archetypeNames(c, catalog) {
  const codes = asList(c?.data?.setcodes).map(Number);
  return [
    ...new Set(
      asList(catalog)
        .filter(([code]) =>
          codes.some(
            (x) =>
              (x & 0xfff) === (code & 0xfff) &&
              (x & code & 0xf000) === (code & 0xf000),
          ),
        )
        .map(([, name]) => name),
    ),
  ];
}
export function cardRecord(
  c,
  { stats, art, names = [], limit = null, live } = {},
) {
  if (!c?.data || !c.name || !Number.isFinite(Number(c.id))) return null;
  const type = Number(c.data.type),
    monster = !!(type & 1);
  return {
    id: Number(c.id),
    name: String(c.name),
    type: String(c.type || ""),
    text: String(c.desc || ""),
    art: localArt(art),
    archetypes: names,
    extra: !!(type & (0x40 | 0x2000 | 0x800000 | 0x4000000)),
    alias: Number(c.data.alias) || Number(c.id),
    copyLimit: limit,
    ...(monster
      ? {
          level: number(live?.level ?? c.level),
          race: String(c.race || ""),
          attribute: String(c.attribute || ""),
          atk: number(live?.attack ?? stats?.[0] ?? c.atk),
          def: number(live?.defense ?? stats?.[1] ?? c.defense),
        }
      : {}),
    ...(live ? { position: faceUp(live) ? "face-up" : "face-down" } : {}),
    count: 1,
  };
}
// Separate variants with different effective stats; identical cards aggregate by count.
export function groupCards(rows) {
  const grouped = new Map();
  for (const row of rows.filter(Boolean)) {
    const { count, ...spec } = row,
      key = JSON.stringify(spec);
    if (grouped.has(key)) grouped.get(key).count += count;
    else grouped.set(key, { ...row });
  }
  return [...grouped.values()];
}

// Online/Tag/Hotseat: only mirror the already-rendered stock inspection. Do
// not touch the engine, inventory, actions, hidden zones, or export in this mode.
export function visibleInspection(root) {
  const pane = root?.querySelector(".duel > .inspection");
  if (
    !pane ||
    pane.hidden ||
    pane.getAttribute("aria-hidden") === "true" ||
    pane.closest("[hidden]")
  )
    return null;
  const name = pane.querySelector("h3")?.textContent?.trim();
  if (!name) return null;
  return {
    name,
    type: pane.querySelector(".badges")?.textContent?.trim() || "",
    text:
      pane.querySelector(".card-text")?.textContent?.trim() ||
      pane.textContent.trim(),
    art: localArt(pane.querySelector("img")?.getAttribute("src") || ""),
  };
}
export function duelProjection(
  s,
  { describe, selected, logs, phase, identity },
) {
  if (!s || s.tag || s.players?.length !== 2) return null;
  const [own, enemy] = s.players;
  const cards = (entries) => asList(entries).filter(Boolean);
  const show = (entries) =>
    cards(entries)
      .map((x) => describe(x.code, x))
      .filter(Boolean);
  const field = (p) => [...cards(p.monsters), ...cards(p.spells)];
  const visibleEnemy = field(enemy).filter(faceUp);
  const effects = [];
  for (const [side, label] of [
    [own, "You"],
    [enemy, "Opponent"],
  ]) {
    for (const x of field(side).filter(faceUp)) {
      const raw = describe(x.code, x);
      if (
        raw &&
        (/continuous|field spell|equip spell/i.test(raw.type) || x.is_disabled)
      )
        effects.push({
          name: raw.name,
          owner: label,
          text: x.is_disabled ? "Effect negated." : raw.text,
        });
    }
  }
  // Opponent hand/deck/extra and face-down cards are intentionally not serialized.
  return {
    screen: "duel",
    duelIdentity: identity,
    turn: s.turn,
    player: s.player,
    lp: s.lp?.[0],
    enemyLp: s.lp?.[1],
    phase,
    selected,
    hand: show(own.hand),
    ownField: show(field(own)),
    enemyField: show(visibleEnemy),
    enemyFacedown: field(enemy).filter((x) => !faceUp(x)).length,
    ownGrave: show(own.grave),
    enemyGrave: show(enemy.grave),
    activeEffects: effects,
    duelLog: asList(logs)
      .filter((x) => typeof x === "string")
      .slice(0, 60)
      .map((text) => ({ text }))
      .reverse(),
  };
}
export function formatSnapshot(c) {
  const row = (x) =>
    [
      x.name,
      x.id != null && "#" + x.id,
      x.count > 1 && "×" + x.count,
      x.type,
      x.extra === true && "Extra Deck",
      x.level != null && "Level " + x.level,
      x.atk != null && "ATK " + x.atk,
      x.def != null && "DEF " + x.def,
      x.race,
      x.attribute,
      x.position,
      asList(x.archetypes).join("/"),
      x.copyLimit != null && "Copy limit " + x.copyLimit,
      x.alias && x.alias !== x.id && "Alias #" + x.alias,
      x.price != null && "Cost " + x.price + " " + (x.currency || "coins"),
      x.price != null && (x.affordable ? "Affordable" : "Not affordable"),
      x.text,
    ]
      .filter((x) => x !== false && x != null && x !== "")
      .map((x) => String(x).replace(/\s+/g, " "))
      .join(" | ");
  const section = (name, values, fmt = row) =>
    values?.length ? name + ":\n" + values.map(fmt).join("\n") : "";
  return [
    "Rogue Duelist — visible game snapshot (not Master Duel).",
    "Screen: " +
      c.screen +
      (c.character ? " | Duelist: " + c.character : "") +
      (c.gold != null ? " | Coins: " + c.gold : "") +
      (c.lp != null ? " | LP: " + c.lp : "") +
      (c.enemyLp != null ? " | Opponent LP: " + c.enemyLp : "") +
      (c.phase ? " | " + c.phase + " | Turn " + c.turn : ""),
    c.minimum != null
      ? "Main Deck: " +
        c.minimum +
        "–" +
        c.maximum +
        " | Extra limit: " +
        c.extraLimit +
        " | " +
        (c.readOnlyDeck ? "Fixed deck" : "Editable deck")
      : "",
    c.copyRules,
    section("Relics", c.relics, (x) => x.name + (x.text ? " | " + x.text : "")),
    section("Current deck", c.deck),
    section("Owned card inventory (totals, not additions)", c.inventory),
    section("Visible shop offers", c.offers),
    section("Visible reward choices", c.rewards, String),
    section("Your hand", c.hand),
    section("Your field", c.ownField),
    section("Opponent face-up field", c.enemyField),
    section("Your graveyard", c.ownGrave),
    section("Opponent graveyard", c.enemyGrave),
    c.enemyFacedown != null
      ? "Opponent face-down cards: " + c.enemyFacedown
      : "",
    c.selected ? "Highlighted card: " + row(c.selected) : "",
    "Use only this snapshot; do not assume unlisted offers or owned cards. Card quantities are totals, and modified copies may appear separately.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// The second screen's own texts (dual-screen-panel.html/.js). The game sends their translations with each update
// (dual-screen-host.js), so the panel needs no dictionary of its own. _legacy/tests/android/test_dual_screen_web.mjs checks this list
// against the panel's L()/F() calls and data-label attributes.
export const PANEL_TEXT = [
  "Second screen",
  "Companion views",
  "Cards",
  "Run",
  "Battle",
  "Copy snapshot",
  "Waiting for the game…",
  "{0} LP",
  "{0} coins",
  "Highlight a card on the main screen, or choose one below.",
  "Card details",
  "Level {0}",
  "ATK {0}",
  "DEF {0}",
  "No card text available.",
  "No cards to display.",
  "unavailable",
  "Back to card list",
  "Highlight a card on the main screen. Online mode mirrors the game’s visible card reader only.",
  "Companion is not available for this game mode. Use the main screen.",
  "Highlight a card on the main screen for full artwork and effect text.",
  "Your hand",
  "Shop offers",
  "Current deck",
  "Open a deck, shop, or duel to get started.",
  "Run reference",
  "Open a solo campaign run.",
  "Main {0} / {1}–{2} · Extra {3} / {4}",
  "Deck",
  "Archetypes",
  "Relics",
  "Shop",
  "Currently available stock",
  "Track cards by their actual game set codes. This is not a deck recommendation.",
  "Large inventory: panel shows a partial list. Copy snapshot for all copies.",
  "{0} owned · {1} in deck",
  "Owned · {0}",
  "Matching shop singles",
  "No set-coded archetypes in view.",
  "Battle hub",
  "Overview",
  "Graveyards",
  "Effects",
  "History",
  "Open a solo duel.",
  "Your LP",
  "Turn",
  "Opponent LP",
  "Your turn",
  "Opponent turn",
  "Your field",
  "Opponent face-up cards",
  "{0} face-down card(s).",
  "Your graveyard",
  "Opponent graveyard",
  "Visible continuous / equip / field cards and negated cards; follow the actual game prompt.",
  "No actions yet.",
  "Route",
  "Reward",
  "Duel",
  "Online · card reader only",
  "Companion could not read the game state. Use the main screen.",
];

// Card names, texts, relics and the duel log as the game shows them in its language (i18n.js t). Only for the panel:
// the copied snapshot stays English. Records from the run cache are translated once per language (cache).
const RECORD_LISTS = [
  "deck",
  "inventory",
  "offers",
  "hand",
  "ownField",
  "enemyField",
  "ownGrave",
  "enemyGrave",
];
export function localizeSnapshot(
  c,
  translate,
  cache = new WeakMap(),
  lang = "",
) {
  if (!c || typeof c !== "object") return c;
  const tr = (x) => (typeof x === "string" && x ? (translate(x) ?? x) : x);
  const record = (r) => {
    if (!r || typeof r !== "object") return r;
    const hit = cache.get(r);
    if (hit?.lang === lang) return hit.value;
    const value = { ...r };
    for (const key of ["name", "text", "type", "race", "attribute", "position"])
      if (typeof r[key] === "string") value[key] = tr(r[key]);
    if (Array.isArray(r.archetypes)) value.archetypes = r.archetypes.map(tr);
    cache.set(r, { lang, value });
    return value;
  };
  const out = { ...c };
  for (const key of RECORD_LISTS)
    if (Array.isArray(c[key])) out[key] = c[key].map(record);
  if (c.selected) out.selected = record(c.selected);
  if (Array.isArray(c.relics))
    out.relics = c.relics.map((r) => ({
      ...r,
      name: tr(r?.name),
      text: tr(r?.text),
    }));
  if (Array.isArray(c.activeEffects))
    out.activeEffects = c.activeEffects.map((e) => ({
      ...e,
      name: tr(e?.name),
      text: tr(e?.text),
      owner: tr(e?.owner),
    }));
  if (Array.isArray(c.duelLog))
    out.duelLog = c.duelLog.map((e) => ({ ...e, text: tr(e?.text) }));
  if (Array.isArray(c.rewards)) out.rewards = c.rewards.map(tr);
  for (const key of ["phase", "character"])
    if (typeof c[key] === "string") out[key] = tr(c[key]);
  return out;
}
