// Randomized cards: does each effect do what its text says? (user, 2026-12-13: "test every one ... does the written
// effect text match what the card actually does in a duel").
//
// Each card is played in the real duel engine (ocgcore + its generated Lua + data/randomizer/randomizer.lua, the path
// the game uses) in prepared duels: rich boards on both sides (every Type and Attribute, Fusion and Ritual Monsters,
// each Spell/Trap kind in the GY, banished cards, the cards its text names), with the card in the hand, on the field,
// Set face-down and in the GY. Its owner uses its effects whenever the engine offers them; the opponent is the game's
// CPU. Every activation of the card is logged: the cost (the messages between CHAINING and CHAINED) and the resolution
// (between CHAIN_SOLVING and CHAIN_SOLVED of its link), then compared with that effect's own text:
//   cost        the text's cost verbs (pay N LP, discard, Tribute, send/banish ...) against what was paid, both ways
//   result      each thing the resolution did (damage, LP, draw, destroy, banish, hand, Deck, GY, Summon, position,
//               control, equip, counters, coin/dice) must be in the text; amounts, sides and zones must agree
//   clauses     a text verb the resolution never did in any activation (when it resolved) is reported
//   timing      "During your Standby Phase", "if it is your turn", "Main Phase 1" ... hold at activation
//   conditions  LP, hand, GY, field counts the text asks for hold at activation
//   once        "Once per turn" / "only use this effect ... once per turn": never offered again in that turn
//   summoning   "Cannot be Normal Summoned/Set" matches whether the engine lets it be Normal Summoned or Set
//   equips      "The equipped monster gains/loses N ATK/DEF" matches the equipped monster's stats
//   never       an effect that was never activated in any duel
//   errors      Lua errors and stalled duels
//
//   runtime/ai/node.exe tests/frontend/test_randomizer_audit.mjs <cards.json> [--only id,id] [--report out.json] [--quiet]
// cards.json from tools/randomizer_audit_cards.py. Exit code 1 when any card has a mismatch (not counting "never").
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { M, L } from "../../android/web/engine.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android", "web");
const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const file = args.find(
  (a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--"),
);
const ONLY = new Set(
  (opt("--only", "") || "").split(",").filter(Boolean).map(Number),
);
const QUIET = args.includes("--quiet");
const { cards } = readJson(file);
const meta = readJson(path.join(WEB, "content.json"));
const data = readJson(path.join(WEB, "engine-data.json"));
const scripts = readJson(path.join(WEB, "scripts.json"));
scripts["randomizer.lua"] = fs.readFileSync(
  path.join(ROOT, "data", "randomizer", "randomizer.lua"),
  "utf8",
);
for (const { card, script } of cards) {
  data[card.id] = card.data;
  scripts[`c${card.id}.lua`] = script;
}
const all = [
  ...meta.cards,
  ...(meta.tokenCards || []),
  ...cards.map((c) => c.card),
];
const duel = await new MobileDuel(all).init([data, scripts]);
const byId = new Map(all.map((c) => [c.id, c]));
const batchById = new Map(cards.map((c) => [c.card.id, c]));
const realByName = new Map(meta.cards.map((c) => [c.name, c]));
const batchByName = new Map(cards.map((c) => [c.card.name, c.card]));
const named = (n) => realByName.get(n)?.id;

// ---------------------------------------------------------------- card pools for the boards
const T = {
  MONSTER: 1,
  SPELL: 2,
  TRAP: 4,
  NORMAL: 0x10,
  EFFECT: 0x20,
  FUSION: 0x40,
  RITUAL: 0x80,
  SPIRIT: 0x200,
  UNION: 0x400,
  FLIP: 0x200000,
  TOON: 0x400000,
  QUICK: 0x10000,
  CONT: 0x20000,
  EQUIP: 0x40000,
  FIELD: 0x80000,
  COUNTER: 0x100000,
  TOKEN: 0x4000,
};
const real = meta.cards.filter((c) => c.data && !(c.data.type & T.TOKEN));
const isMon = (c) => c.data.type & T.MONSTER;
const plainNormal = real.filter(
  (c) =>
    isMon(c) &&
    c.data.type & T.NORMAL &&
    !(c.data.type & (T.FUSION | T.RITUAL)) &&
    c.atk >= 0,
);
const RACES = {},
  ATTRS = {};
for (const c of real)
  if (isMon(c)) {
    RACES[c.race] = Number(c.data.race);
    ATTRS[c.attribute] = c.data.attribute;
  }
const RACE_WORD = Object.keys(RACES).sort((a, b) => b.length - a.length);
const ATTR_WORD = Object.keys(ATTRS);
const lowNormal = (race, attr, max = 4) =>
  plainNormal
    .filter(
      (c) =>
        (!race || c.race === race) &&
        (!attr || c.attribute === attr) &&
        c.level <= max,
    )
    .sort((a, b) => a.atk - b.atk || a.id - b.id);
const pickNormal = (race, attr, max = 4) =>
  lowNormal(race, attr, max)[0] ||
  lowNormal(race, null, 12)[0] ||
  lowNormal(null, attr, 12)[0];
const highNormal = plainNormal
  .filter((c) => c.level >= 7)
  .sort((a, b) => a.id - b.id);
const fusions = real
  .filter((c) => isMon(c) && c.data.type & T.FUSION)
  .sort((a, b) => a.id - b.id);
const rituals = real
  .filter((c) => isMon(c) && c.data.type & T.RITUAL)
  .sort((a, b) => a.id - b.id);
const toons = real.filter((c) => isMon(c) && c.data.type & T.TOON);
const flips = real.filter((c) => isMon(c) && c.data.type & T.FLIP);
const sub = (mask, extra = 0) =>
  real.filter(
    (c) => (c.data.type & mask) === mask && (!extra || c.data.type & extra),
  );
const firstOf = (list) => list.sort((a, b) => a.id - b.id)[0];
const S = {
  cont: named("Toon World"),
  contTrap: named("Infinite Cards"),
  equip: named("Axe of Despair"),
  field: named("Umi"),
  quick: named("Mystical Space Typhoon"),
  normalSpell: named("Monster Reborn"),
  ritualSpell: named("Black Luster Ritual"),
  trap: named("Reinforcements"),
  counter: firstOf(sub(T.TRAP | T.COUNTER))?.id,
  poly: named("Polymerization"),
  fissure: named("Fissure"),
  hinotama: named("Hinotama"),
  trapHole: named("Trap Hole"),
  heavy: named("Heavy Storm"),
};
const fusionLight = fusions.find((c) => c.attribute === "LIGHT") || fusions[0];
const fusionDark = fusions.find((c) => c.attribute === "DARK") || fusions[1];
const flameSwordsman = named("Flame Swordsman");

// Words of an effect text that ask for certain cards on the board.
function wanted(text) {
  const races = RACE_WORD.filter(
    (w) =>
      new RegExp(`\\b${w.replace(/[-]/g, "\\-")}(?:s)?\\b`).test(text) &&
      !/^(Warrior|Machine)$/.test(""),
  );
  const attrs = ATTR_WORD.filter((w) => new RegExp(`\\b${w}\\b`).test(text));
  const names = [];
  for (const m of text.matchAll(/"([^"]+)"/g)) {
    const n = m[1],
      id = batchByName.get(n)?.id ?? named(n);
    if (id && !names.includes(id)) names.push(id);
  }
  const levels = [...text.matchAll(/Level (\d+)/g)].map((m) => +m[1]);
  return { races, attrs, names, levels };
}

// ---------------------------------------------------------------- the prepared duels
const add = (code, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${code},${p},${p},LOCATION_${loc},${seq},POS_${pos},true)\n`;
const NEUTRAL = "-- SHADOW_RUN_RNG 2\n";
function board(entry, place, variant) {
  const { card } = entry,
    id = card.id,
    t = card.data.type,
    texts = (entry.texts || []).map((x) => x[0]).join(" ");
  // "You can only use this effect of "X" once per turn" names the card itself: no copy of it on the board (a copy took
  // the Monster Zone kept free, and the card could not be Normal Summoned)
  const w = wanted(
    (texts + " " + (card.desc || "")).replace(
      /You can only (?:use|activate)[^.]*\./g,
      "",
    ),
  );
  const lp0 = variant === 1 ? 1500 : 8000,
    lp1 = variant === 1 ? 8000 : variant === 2 ? 2500 : 8000;
  let s = `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp0},0,0)\nDebug.SetPlayerInfo(1,${lp1},0,0)\n`;
  const zones = [
    [[], []],
    [[], []],
  ]; // [player][mzone, szone] used sequences
  const put = (code, p, loc, pos) => {
    if (!code) return;
    if (loc === "MZONE" || loc === "SZONE") {
      const z = zones[p][loc === "MZONE" ? 0 : 1];
      // the owner keeps a Monster Zone free, so the card can always be Summoned
      const seq = [0, 1, 2, 3, 4].find(
        (i) =>
          !z.includes(i) &&
          !(p === 0 && loc === "MZONE" && i === 4 && code !== id),
      );
      if (seq === undefined) return;
      z.push(seq);
      s += add(code, p, loc, pos, seq);
    } else s += add(code, p, loc, pos);
  };
  const ownRace = w.races[0],
    ownAttr = w.attrs[0];
  const typed = [
    ...new Set(
      [
        ...w.races.map((r) => pickNormal(r, null)?.id),
        ...w.attrs.map((a) => pickNormal(null, a)?.id),
      ].filter(Boolean),
    ),
  ];
  const levelled = w.levels
    .map((n) => plainNormal.find((c) => c.level === n)?.id)
    .filter(Boolean);
  const needsFusion = /Fusion/.test(texts),
    needsRitual = /Ritual/.test(texts),
    needsToon = /Toon/.test(texts),
    needsFlip = /Flip|FLIP/.test(texts);
  for (const p of [0, 1]) {
    const mine = p === 0;
    // the card itself
    if (mine) {
      if (place === "hand") put(id, 0, "HAND", "FACEDOWN");
      if (place === "field") {
        if (t & T.MONSTER) put(id, 0, "MZONE", "FACEUP_ATTACK");
        else if (t & T.FIELD) s += add(id, 0, "FZONE", "FACEUP", 0);
        else put(id, 0, "SZONE", t & T.TRAP ? "FACEDOWN" : "FACEUP");
      }
      if (place === "set") {
        if (t & T.MONSTER) put(id, 0, "MZONE", "FACEDOWN_DEFENSE");
        else put(id, 0, "SZONE", "FACEDOWN");
      }
      if (place === "grave") put(id, 0, "GRAVE", "FACEUP");
      if (place === "defense") put(id, 0, "MZONE", "FACEUP_DEFENSE");
      // companions: a Ritual Monster's Ritual Spell, a Ritual Spell's monster, a Fusion Monster's Polymerization
      const ritualSpell = card.randomized?.ritual_spell,
        ritualFor = card.randomized?.ritual_for;
      if (ritualSpell && place !== "field") {
        put(ritualSpell, 0, "HAND", "FACEDOWN");
      }
      if (ritualFor) put(ritualFor, 0, "HAND", "FACEDOWN");
      if (t & T.FUSION && place === "hand") {
        s = s.replace(
          add(id, 0, "HAND", "FACEDOWN"),
          add(id, 0, "EXTRA", "FACEDOWN"),
        );
        put(S.poly, 0, "HAND", "FACEDOWN");
        for (const mat of card.randomized?.materials || []) {
          const fit =
            mat.k === "code"
              ? mat.v
              : mat.k === "race"
                ? pickNormal(Object.keys(RACES).find((r) => RACES[r] === mat.v))
                    ?.id
                : mat.k === "attr"
                  ? pickNormal(
                      null,
                      Object.keys(ATTRS).find((a) => ATTRS[a] === mat.v),
                    )?.id
                  : mat.k === "high"
                    ? highNormal[0]?.id
                    : mat.k === "normal"
                      ? pickNormal()?.id
                      : pickNormal()?.id;
          put(fit, 0, "HAND", "FACEDOWN");
        }
      }
    }
    // monsters on the field: the Types/Attributes the text names, then plain ones in each position
    const front = mine ? typed.slice(0, 2) : typed.slice(0, 1);
    for (const c of front) put(c, p, "MZONE", "FACEUP_ATTACK");
    put(
      pickNormal(mine ? "Warrior" : "Beast-Warrior", mine ? "EARTH" : "DARK")
        ?.id,
      p,
      "MZONE",
      "FACEUP_ATTACK",
    );
    put(
      pickNormal(mine ? "Spellcaster" : "Dragon", "LIGHT")?.id,
      p,
      "MZONE",
      "FACEUP_DEFENSE",
    );
    put(
      (mine ? flips[0] : pickNormal("Zombie"))?.id,
      p,
      "MZONE",
      "FACEDOWN_DEFENSE",
    );
    if (!mine && needsFusion) put(fusionLight?.id, 1, "MZONE", "FACEUP_ATTACK");
    // Spell & Trap Zones
    put(mine ? S.trap : S.trapHole, p, "SZONE", "FACEDOWN");
    put(S.cont, p, "SZONE", "FACEUP");
    put(S.contTrap, p, "SZONE", "FACEUP");
    // names the text asks for: on the field, in the hand, GY and Deck (own side)
    if (mine)
      for (const n of w.names) {
        const c = byId.get(n);
        if (!c?.data) continue;
        if (c.data.type & T.MONSTER && !(c.data.type & T.FUSION))
          put(n, 0, "MZONE", "FACEUP_ATTACK");
        else if (c.data.type & T.FIELD) s += add(n, 0, "FZONE", "FACEUP", 0);
        else if (!(c.data.type & T.FUSION)) put(n, 0, "SZONE", "FACEUP");
        if (c.data.type & T.FUSION) put(n, 0, "EXTRA", "FACEDOWN");
        else {
          put(n, 0, "HAND", "FACEDOWN");
          put(n, 0, "DECK", "FACEDOWN");
        }
        put(n, 0, "GRAVE", "FACEUP");
      }
    // hand
    put(pickNormal(mine ? "Machine" : "Fiend")?.id, p, "HAND", "FACEDOWN");
    put(highNormal[p]?.id, p, "HAND", "FACEDOWN");
    if (mine) {
      put(typed[0] || pickNormal("Dragon")?.id, 0, "HAND", "FACEDOWN");
      put(S.normalSpell, 0, "HAND", "FACEDOWN");
      put(S.trap, 0, "HAND", "FACEDOWN");
    } else {
      put(S.fissure, 1, "HAND", "FACEDOWN");
      put(S.quick, 1, "HAND", "FACEDOWN");
      put(S.hinotama, 1, "HAND", "FACEDOWN");
      put(pickNormal("Pyro")?.id, 1, "HAND", "FACEDOWN");
    }
    // GY: Types, Attributes, a Fusion and a Ritual Monster, each kind of Spell/Trap
    for (const c of [
      ...typed,
      ...levelled,
      pickNormal("Dragon", "DARK")?.id,
      pickNormal("Warrior", "LIGHT")?.id,
      pickNormal("Fiend", "DARK")?.id,
      pickNormal("Aqua", "WATER")?.id,
      pickNormal("Insect", "EARTH")?.id,
      pickNormal(null, "FIRE")?.id,
      pickNormal(null, "WIND")?.id,
      (mine ? fusionLight : fusionDark)?.id,
      rituals[p]?.id,
      needsToon ? toons[0]?.id : null,
      S.cont,
      S.equip,
      S.quick,
      S.field,
      S.contTrap,
      S.trap,
      S.counter,
    ])
      put(c, p, "GRAVE", "FACEUP");
    // banished
    for (const c of [
      pickNormal("Zombie", "DARK")?.id,
      pickNormal(null, "LIGHT")?.id,
      pickNormal("Machine")?.id,
      pickNormal("Fish")?.id,
      pickNormal("Aqua")?.id,
      pickNormal("Sea Serpent")?.id,
      S.normalSpell,
    ])
      put(c, p, "REMOVED", "FACEUP");
    // Extra Deck
    for (const c of [
      flameSwordsman,
      fusionLight?.id,
      fusionDark?.id,
      ...fusions.slice(0, 4).map((c) => c.id),
    ])
      put(c, p, "EXTRA", "FACEDOWN");
    // Deck: every Type at Level 4 or lower, high Levels, the named Types/Attributes, each Spell/Trap kind, Toons, Flips
    const deck = [
      ...typed,
      ...typed,
      ...levelled,
      ...RACE_WORD.map((r) => pickNormal(r)?.id),
      ...ATTR_WORD.map((a) => pickNormal(null, a)?.id),
      highNormal[2]?.id,
      highNormal[3]?.id,
      plainNormal.find((c) => c.level === 5)?.id,
      plainNormal.find((c) => c.level === 6)?.id,
      toons[1]?.id,
      flips[1]?.id,
      S.cont,
      S.equip,
      S.quick,
      S.field,
      S.ritualSpell,
      S.contTrap,
      S.trap,
      S.counter,
      S.normalSpell,
      named("Masaki the Legendary Swordsman"),
      named("Flame Manipulator"),
    ].filter(Boolean);
    for (const c of deck) put(c, p, "DECK", "FACEDOWN");
    if (needsRitual && mine) put(rituals[2]?.id, 0, "HAND", "FACEDOWN");
    if (needsFlip && !mine) put(flips[2]?.id, 1, "HAND", "FACEDOWN");
  }
  void ownRace;
  void ownAttr;
  return s + "Debug.ReloadFieldEnd()\n";
}

// ---------------------------------------------------------------- what happened
const REASON = {
  DESTROY: 0x1,
  RELEASE: 0x2,
  MATERIAL: 0x8,
  SUMMON: 0x10,
  BATTLE: 0x20,
  EFFECT: 0x40,
  COST: 0x80,
  RULE: 0x400,
  SPSUMMON: 0x800,
  DISCARD: 0x4000,
  RETURN: 0x20000,
};
const moveReason = (m) => {
  if (m.reason !== undefined) return Number(m.reason) >>> 0;
  if (!m.wire || m.wire.length < 29) return 0;
  return new DataView(Uint8Array.from(m.wire).buffer).getUint32(25, true) >>> 0;
};
function classifyMove(m) {
  const r = moveReason(m),
    from = m.from?.location || 0,
    to = m.to?.location || 0;
  const o = {
    kind: "move",
    card: m.card,
    fromLoc: from,
    toLoc: to,
    fromCtl: m.from?.controller,
    toCtl: m.to?.controller,
    reason: r,
  };
  if (from === to && from !== L.DECK) return { ...o, kind: "shift" };
  if (to & L.OVERLAY || from & L.OVERLAY) return { ...o, kind: "material" };
  // a card arriving on the field keeps the reason it last moved with (destroyed, used as material): not this move's
  if (to & L.MZONE) return { ...o, kind: from === 0 ? "token" : "tofield" };
  if (to & (L.SZONE | L.FZONE)) return { ...o, kind: "place" };
  if (r & REASON.MATERIAL) return { ...o, kind: "material" };
  if (r & REASON.DESTROY) return { ...o, kind: "destroy" };
  if (r & REASON.RELEASE) return { ...o, kind: "tribute" };
  if (to === L.REMOVED) return { ...o, kind: "banish" };
  if (to === L.HAND)
    return {
      ...o,
      kind: from & (L.MZONE | L.SZONE | L.FZONE) ? "bounce" : "tohand",
    };
  if (to === L.DECK) return { ...o, kind: "todeck" };
  if (to === L.EXTRA) return { ...o, kind: "toextra" }; // a Fusion Monster returned to the hand or Deck goes here (rules)
  if (to === L.GRAVE)
    return {
      ...o,
      kind:
        r & REASON.DISCARD || from === L.HAND
          ? "discard"
          : from === L.DECK
            ? "mill"
            : "togy",
    };
  if (to === 0) return { ...o, kind: "gone" };
  return o;
}

// ---------------------------------------------------------------- reading an effect's text
const VERBS = {
  damage: /\bdamage\b/i,
  recover:
    /\bgains? (?:\d+ |LP|that much|LP equal)|\bLP\b.*\bgain|\bgain\b[^.;]*\bLP\b|recover/i,
  draw: /\bdraws?\b|\bdrew\b/i,
  destroy: /\bdestroy|\bdestroyed\b/i,
  banish: /\bbanish|remove[sd]? from play/i,
  tohand: /\bhand\b/i,
  bounce: /\bhand\b/i,
  todeck: /\bDecks?\b|Extra Deck/i,
  toextra: /\bhand\b|\bDecks?\b|Extra Deck/i,
  mill: /\bGY\b|Graveyard|\bsend|\bmill/i,
  discard: /\bdiscard|\bGY\b|\bsend/i,
  togy: /\bGY\b|\bsend|Graveyard|\bTribute/i,
  tribute: /\bTribute/i,
  ss: /Special Summon|\bSummon/i,
  summon: /\bNormal Summon|\bSummon|\bSet\b/i,
  token: /\bToken/i,
  position: /\bposition|face-down|face-up|\bflip|\bSet\b|\bchange\b/i,
  control: /\bcontrol\b/i,
  equip: /\bequip/i,
  negate: /\bnegate|\bdestroy/i,
  coin: /\bcoin/i,
  dice: /\bdie\b|\bdice\b/i,
  counter: /\bcounters?\b/i,
  place: /\bplace|\bactivate|\bSet\b|Spell & Trap Zone|Field Zone|equip/i,
  tofield: /Special Summon|\bSummon|\bplace|\breturn|\bfield|\bcontrol/i,
  reveal: /\breveal|\blook|\bconfirm|\bexcavate|\bshow|\bdeclare|\bcall/i,
};
// cost words (the part before the first ";")
const COST_VERBS = {
  lp: /\bpay\b[^;]*\bLP\b/i,
  discard: /\bdiscard/i,
  tribute: /\bTribute/i,
  togy: /\bsend\b[^;]*\b(GY|Graveyard)\b|\bdiscard/i,
  banish: /\bbanish|\bremove[^;]*from play/i,
  bounce: /\breturn\b[^;]*\bhand\b/i,
  tohand: /\bhand\b/i,
  todeck: /\bDeck\b/i,
  counter: /\bremove\b[^;]*\bCounters?\b/i,
  destroy: /\bdestroy/i,
  mill: /\bsend\b[^;]*\bDeck\b/i,
  place: /\bplace|\bactivate/i,
  reveal: /\breveal|\bshow/i,
  position: /\bposition|face-down|\bSet\b/i,
};

function parseEffect(text, cardName) {
  let t = text || "";
  const hopt =
    /You can only (?:use|activate) [^.]*once per turn/i.test(t) ||
    /You can only activate 1 "/i.test(t);
  const opt = /^Once per turn\b/i.test(t) || /\bOnce per turn[,:]/i.test(t);
  // the trigger/condition part ends at the first ":" outside quotes
  let cond = "",
    body = t;
  // (not the ":" of a die result or coin side: "1: Nothing happens.", "Heads: ...")
  let colon = -1;
  for (const m of t.matchAll(/:/g)) {
    const before = t.slice(0, m.index);
    if ((before.match(/"/g) || []).length % 2) continue;
    if (
      /(?:\d|Heads|Tails|Otherwise|either result|both results?)\s*$/i.test(
        before,
      ) ||
      /\.\s*[^.]*(?:Heads|Tails)$/.test(before)
    )
      continue;
    colon = m.index;
    break;
  }
  if (colon >= 0 && colon < t.length - 1) {
    cond = t.slice(0, colon);
    body = t.slice(colon + 1);
  }
  // "Activate only if ..." sentences are conditions too
  const only =
    body.match(/Activate (?:this card )?only (?:if|during|while)[^.]*\./g) ||
    [];
  for (const o of only) {
    cond += " " + o;
    body = body.replace(o, "");
  }
  let cost = "";
  const semi = body.indexOf(";");
  if (semi >= 0) {
    cost = body.slice(0, semi);
    body = body.slice(semi + 1);
  }
  // "then target ..." is the target clause, not a cost
  const costOnly = cost
    .replace(/,? (?:then )?target[^;]*$/i, "")
    .replace(/^\s*(?:You can )?target[^;]*$/i, "")
    .replace(/^\s*You can activate this effect\s*$/i, "");
  body = body.replace(
    /You can only (?:use|activate)[^.]*once per turn\.?/gi,
    "",
  );
  return {
    cond,
    cost: costOnly,
    target: cost.slice(costOnly.length),
    body,
    hopt,
    opt,
    all: t,
  };
}

// ---------------------------------------------------------------- the run
const fails = []; // {id, name, eff, kind, detail}
const notes = []; // never activated etc.
const rows = [];
const PH = {
  DRAW: 1,
  STANDBY: 2,
  MAIN1: 4,
  BATTLE_START: 8,
  BATTLE_STEP: 0x10,
  DAMAGE: 0x20,
  DAMAGE_CAL: 0x40,
  BATTLE: 0x80,
  MAIN2: 0x100,
  END: 0x200,
};
const BATTLE =
  PH.BATTLE_START | PH.BATTLE_STEP | PH.DAMAGE | PH.DAMAGE_CAL | PH.BATTLE;

function snapshotOf() {
  const q = (p, l) => duel.query(p, l) || [];
  return [0, 1].map((p) => ({
    lp: duel.lp[p],
    hand: q(p, L.HAND).filter(Boolean),
    monsters: q(p, L.MZONE).slice(0, 5),
    mzone: q(p, L.MZONE).slice(0, 5).filter(Boolean),
    spells: q(p, L.SZONE).filter(Boolean),
    grave: q(p, L.GRAVE).filter(Boolean),
    banished: q(p, L.REMOVED).filter(Boolean),
    deck: duel.core.duelQueryCount(duel.h, p, L.DECK),
  }));
}

const LASTING = new Set(["s_cont", "t_cont", "s_field", "s_equip"]);
// Effects that are the card's own activation on a lasting card: "Activate this card by ...", "When this card is
// activated", an Equip Spell (equipping is its activation)
// ("Activate this card only while X is on the field." is a condition on an always-on card, not what its activation does)
const IS_ACTIVATION =
  /^(?:Activate this card(?! only while)|When this card is activated|Equip only|Activate only(?! while))|^[^.:]*\bwhen this card is activated\b/i;
function auditCard(entry) {
  const { card } = entry,
    id = card.id,
    t = card.data.type;
  const lasting = LASTING.has(entry.slot);
  const texts = entry.texts || [];
  const effects = texts.map((x, i) => ({
    i,
    text: x[0],
    kind: x[2],
    parsed: parseEffect(x[0], card.name),
    acts: [],
    offeredAfterUse: 0,
  }));
  const cardFails = [];
  const flag = (eff, kind, detail) => {
    const key = `${eff}|${kind}|${detail}`;
    if (!cardFails.some((f) => f.key === key))
      cardFails.push({ key, eff, kind, detail });
  };
  const effOf = (desc) => {
    const n = Number(BigInt(desc) & 0xfffffn);
    return n === 0 ? 0 : n >= 2 && n <= 15 ? n - 1 : -1;
  };
  const places =
    t & T.MONSTER
      ? t & T.FUSION
        ? ["field", "hand", "grave"]
        : ["hand", "field", "set", "grave", "defense"]
      : t & T.TRAP
        ? ["field", "hand", "grave"]
        : ["hand", "field", "grave"];
  let summonChecked = false;
  const cardActivations = [];
  for (const place of places)
    for (const variant of [0, 1, 2]) {
      if (variant && place !== "hand" && place !== "field" && place !== "set")
        continue;
      const links = new Map(); // chain link -> record
      let current = null,
        solving = null,
        lastSnap = null,
        lastPromptChoice = null,
        recent = [],
        lastUse = null;
      const usedThisTurn = new Map(); // eff -> count
      duel.errors = [];
      const prev = duel.onMessage;
      duel.onMessage = (m) => {
        // Debug.SetPlayerInfo sets the LP without an LP message: the field reload carries them
        if (m.type === M.RELOAD_FIELD)
          m.players?.forEach((pl, p) => {
            if (pl?.lp !== undefined) duel.lp[p] = pl.lp;
          });
        const before = recent.at(-1);
        if (process.env.AUDIT_MSGS && variant === +process.env.AUDIT_MSGS - 1) {
          if (m.type === M.CHAINING && m.code === id) globalThis.__log = 1;
          if (globalThis.__log)
            console.log(
              "MSG",
              place,
              Object.entries(M).find(([k, v]) => v === m.type)?.[0],
              JSON.stringify(m, (k, v) =>
                typeof v === "bigint"
                  ? String(v)
                  : k === "wire"
                    ? undefined
                    : v,
              ).slice(0, 220),
            );
          if (m.type === M.CHAIN_END) globalThis.__log = 0;
        }
        recent.push(m);
        if (recent.length > 60) recent.shift();
        if (m.type === M.NEW_TURN) usedThisTurn.clear();
        // a card that leaves its place or is turned face-down is a new card: its soft "Once per turn" starts again
        if (
          (m.type === M.MOVE &&
            m.card === id &&
            m.from?.location !== m.to?.location) ||
          (m.type === M.POS_CHANGE &&
            m.code === id &&
            m.position & 0xa &&
            !(m.prev_position & 0xa))
        )
          for (const e of effects)
            if (e.parsed.opt && !e.parsed.hopt) usedThisTurn.delete(e.i);
        if (m.type === M.CHAINING) {
          if (m.code === id) {
            let e = effOf(m.description);
            // the plain activation of a lasting card (no description, or right after it was placed or flipped face-up)
            const placed =
              before &&
              ((before.type === M.MOVE &&
                before.card === id &&
                before.to?.location & (L.SZONE | L.FZONE)) ||
                (before.type === M.POS_CHANGE && before.code === id));
            if (
              lasting &&
              (BigInt(m.description) === 0n || placed) &&
              !(effects[e] && IS_ACTIVATION.test(effects[e].text))
            )
              e = "card";
            // no description on a card that does not last: an effect one of its effects made ("send this card to the GY
            // during the End Phase" waits for the End Phase), part of that use and not a use of its own
            else if (!lasting && BigInt(m.description) === 0n) e = "sub";
            const rec = {
              eff: e,
              place: `${place}/${variant}`,
              desc: String(m.description),
              link: m.chain_size,
              turn: duel.turn,
              phase: duel.phase,
              turnPlayer: duel.player,
              controller: m.controller,
              location: m.location,
              cost: [],
              res: [],
              negated: false,
              snap: lastSnap,
              chosen: lastPromptChoice,
              events: recent
                .slice(-40, -1)
                .map((x) => ({
                  type: x.type,
                  code: x.code ?? x.card,
                  player: x.player,
                  controller: x.controller ?? x.to?.controller,
                })),
            };
            if (e === "sub" && lastUse)
              rec.res = lastUse.res; // what it does is the earlier use's
            else if (typeof e === "number") lastUse = rec;
            links.set(m.chain_size, rec);
            current = rec;
            if (e === "card") cardActivations.push(rec);
            else if (e !== "sub")
              usedThisTurn.set(e, (usedThisTurn.get(e) || 0) + 1);
            if (effects[e]) effects[e].acts.push(rec);
            if (
              e >= 0 &&
              effects[e] &&
              (effects[e].parsed.opt || effects[e].parsed.hopt) &&
              usedThisTurn.get(e) > 1
            )
              flag(
                e,
                "once",
                `activated ${usedThisTurn.get(e)} times in turn ${duel.turn}`,
              );
          } else current = null;
        } else if (m.type === M.CHAINED) current = null;
        else if (m.type === M.CHAIN_SOLVING) {
          // a later link resolved first (the opponent's Trap Hole destroyed the card): what this one does is not its own
          for (const [n, rec] of links)
            if (n < m.chain_size) rec.disrupted = true;
          solving = links.get(m.chain_size) || null;
        } else if (m.type === M.CHAIN_SOLVED) {
          if (solving) solving.solved = true;
          solving = null;
        } else if (m.type === M.CHAIN_NEGATED || m.type === M.CHAIN_DISABLED) {
          const rec = links.get(m.chain_size);
          if (rec) rec.negated = true;
          else if (solving) solving.res.push({ kind: "negate" });
        } else if (m.type === M.CHAIN_END) {
          links.clear();
          solving = null;
          current = null;
        }
        const into = current || solving;
        if (into && m.type !== M.CHAINING) {
          const o =
            m.type === M.MOVE
              ? classifyMove(m)
              : m.type === M.PAY_LPCOST
                ? { kind: "lp", player: m.player, amount: m.amount }
                : m.type === M.DAMAGE
                  ? { kind: "damage", player: m.player, amount: m.amount }
                  : m.type === M.RECOVER
                    ? { kind: "recover", player: m.player, amount: m.amount }
                    : m.type === M.DRAW
                      ? {
                          kind: "draw",
                          player: m.player,
                          amount: m.cards?.length ?? m.count,
                        }
                      : m.type === M.SPSUMMONING
                        ? {
                            kind: "ss",
                            code: m.code,
                            controller: m.controller,
                            position: m.position,
                          }
                        : m.type === M.SUMMONING
                          ? {
                              kind: "summon",
                              code: m.code,
                              controller: m.controller,
                            }
                          : m.type === M.POS_CHANGE
                            ? {
                                kind: "position",
                                code: m.code,
                                controller: m.controller,
                                from: m.prev_position,
                                to: m.position,
                              }
                            : m.type === M.EQUIP
                              ? { kind: "equip" }
                              : m.type === M.TOSS_COIN
                                ? { kind: "coin" }
                                : m.type === M.TOSS_DICE
                                  ? { kind: "dice" }
                                  : m.type === M.ADD_COUNTER
                                    ? { kind: "counter", amount: m.count }
                                    : m.type === M.REMOVE_COUNTER
                                      ? { kind: "counter-", amount: m.count }
                                      : m.type === M.CONFIRM_CARDS ||
                                          m.type === M.CONFIRM_DECKTOP
                                        ? { kind: "reveal" }
                                        : m.type === M.SET
                                          ? { kind: "set" }
                                          : m.type === M.LPUPDATE
                                            ? {
                                                kind: "lpset",
                                                player: m.player,
                                                lp: m.lp,
                                              }
                                            : null;
          if (o) (current ? current.cost : solving.res).push(o);
        }
        return prev?.call(duel, m);
      };
      let steps = 0,
        ok = true;
      try {
        duel.start(
          [],
          [],
          8000,
          8000,
          0,
          7 + variant,
          [],
          [],
          NEUTRAL + board(entry, place, variant),
          0,
        );
        duel.core.startDuel(duel.h);
        duel.advance();
        let lastTurnSeen = -1;
        while (
          duel.pending &&
          !duel.finished &&
          steps < 1500 &&
          duel.turn <= 6
        ) {
          const m = duel.pending;
          if (
            m.type === M.SELECT_IDLECMD ||
            m.type === M.SELECT_CHAIN ||
            m.type === M.SELECT_EFFECTYN ||
            m.type === M.SELECT_YESNO ||
            m.type === M.SELECT_BATTLECMD
          )
            lastSnap = {
              state: snapshotOf(),
              turn: duel.turn,
              phase: duel.phase,
              turnPlayer: duel.player,
            };
          let response = null;
          if (m.player === 0) {
            if (m.type === M.SELECT_IDLECMD) {
              // "Cannot be Normal Summoned/Set" against what the engine offers, the first time the card is in the hand
              if (
                place === "hand" &&
                !summonChecked &&
                duel.turn === 1 &&
                t & T.MONSTER &&
                !(t & (T.FUSION | T.RITUAL))
              ) {
                summonChecked = true;
                // "Cannot be Normal Summoned, but can be Normal Set": only the Summon is refused (second audit, Dec 14)
                const setOk = /but can be Normal Set/i.test(card.desc);
                const offered =
                  m.summons.some((c) => c.code === id) ||
                  (!setOk && m.monster_sets.some((c) => c.code === id));
                if (process.env.AUDIT_DEBUG)
                  console.log(
                    "DBG",
                    variant,
                    JSON.stringify(m.summons.map((c) => c.code)),
                    JSON.stringify(m.monster_sets.map((c) => c.code)),
                    JSON.stringify(
                      m.activates.map((c) => c.code + ":" + c.location),
                    ),
                    JSON.stringify(duel.query(0, L.HAND).map((c) => c?.code)),
                    JSON.stringify(duel.query(0, L.MZONE).map((c) => c?.code)),
                    id,
                  );
                const says =
                  /Cannot be (?:Normal )?Summoned|cannot be Normal Summoned|Must be Special Summoned|Cannot be Summoned unless|cannot be Normal Set|Requires \d+ Tributes/i.test(
                    card.desc,
                  );
                const unless =
                  /unless|Cannot be Summoned unless|Requires/i.test(card.desc);
                if (!offered && !says && card.level <= 10)
                  flag(
                    -1,
                    "summoning",
                    "cannot be Normal Summoned/Set, but the text does not say so",
                  );
                if (offered && says && !unless)
                  flag(
                    -1,
                    "summoning",
                    "text says it cannot be Normal Summoned/Set, but the engine allows it",
                  );
              }
              // once per turn: the effect must not be offered again in the turn it was used
              for (const a of m.activates)
                if (a.code === id) {
                  const e = effOf(a.description);
                  if (
                    effects[e] &&
                    (effects[e].parsed.opt || effects[e].parsed.hopt) &&
                    (usedThisTurn.get(e) || 0) >= 1
                  )
                    flag(
                      e,
                      "once",
                      `offered again in turn ${duel.turn} after it was used`,
                    );
                }
              const act = m.activates.findIndex(
                (c) =>
                  c.code === id &&
                  !(
                    (usedThisTurn.get(effOf(c.description)) || 0) >= 1 &&
                    effects[effOf(c.description)]?.parsed.opt
                  ),
              );
              const fresh = m.activates.findIndex(
                (c) => c.code === id && !usedThisTurn.get(effOf(c.description)),
              );
              const sp = m.special_summons.findIndex((c) => c.code === id);
              const sm = m.summons.findIndex((c) => c.code === id);
              const set =
                t & T.TRAP ||
                t & T.FLIP ||
                /FLIP:|flipped face-up|is flipped/i.test(card.desc)
                  ? m.monster_sets.findIndex((c) => c.code === id)
                  : -1;
              const sset =
                t & T.TRAP ? m.spell_sets.findIndex((c) => c.code === id) : -1;
              const rit = card.randomized?.ritual_spell
                ? m.activates.findIndex(
                    (c) => c.code === card.randomized.ritual_spell,
                  )
                : -1;
              const poly =
                t & T.FUSION
                  ? m.activates.findIndex((c) => c.code === S.poly)
                  : -1;
              const flipSummon = m.pos_changes?.findIndex(
                (c) =>
                  c.code === id &&
                  /FLIP|flipped|Flip Summoned/i.test(card.desc),
              );
              // in the hand: two duels try its hand effects first, one Summons it first (a step-based skip Summoned it before its
              // hand effect was ever offered)
              if (
                fresh >= 0 &&
                (place === "hand" ? variant !== 1 : steps % 3 !== 2)
              )
                response = { type: 1, action: 5, index: fresh };
              else if (act >= 0 && steps % 4 === 0)
                response = { type: 1, action: 5, index: act };
              else if (sp >= 0) response = { type: 1, action: 1, index: sp };
              else if (sm >= 0 && place === "hand" && variant === 1)
                response = { type: 1, action: 0, index: sm }; // one duel Normal Summons a card the others Set
              else if (set >= 0 && !(t & T.TRAP))
                response = { type: 1, action: 3, index: set };
              else if (sset >= 0)
                response = { type: 1, action: 4, index: sset };
              else if (sm >= 0) response = { type: 1, action: 0, index: sm };
              else if (rit >= 0) response = { type: 1, action: 5, index: rit };
              else if (poly >= 0)
                response = { type: 1, action: 5, index: poly };
              else if (flipSummon >= 0 && duel.turn >= 3)
                response = { type: 1, action: 2, index: flipSummon };
            } else if (m.type === M.SELECT_CHAIN) {
              const i = m.selects.findIndex((c) => c.code === id);
              if (i >= 0) response = { type: 8, index: i };
              else if (!m.forced) response = { type: 8, index: null };
            } else if (
              (m.type === M.SELECT_EFFECTYN || m.type === M.SELECT_YESNO) &&
              (m.code === id || m.card?.code === id)
            )
              response = { type: m.type === M.SELECT_YESNO ? 4 : 3, yes: true };
            lastPromptChoice = response ? "self" : "auto";
          }
          if (lastTurnSeen !== duel.turn) lastTurnSeen = duel.turn;
          if (process.env.AUDIT_RESP && variant === 0 && steps < 12)
            console.log(
              "RESP",
              place,
              duel.turn,
              Object.entries(M).find(([k, v]) => v === m.type)?.[0],
              m.player,
              JSON.stringify(response),
              JSON.stringify(m.activates?.map((c) => c.code)),
            );
          try {
            duel.respond(response || duel.auto());
          } catch (e) {
            try {
              duel.respond(duel.auto());
            } catch (e2) {
              throw e2;
            }
          }
          steps++;
        }
        if (steps >= 1500)
          flag(
            -1,
            "stall",
            `${place}/${variant}: duel stalled at turn ${duel.turn}`,
          );
      } catch (error) {
        ok = false;
        flag(
          -1,
          "crash",
          `${place}/${variant}: ${String(error.message || error).slice(0, 200)}`,
        );
      } finally {
        duel.onMessage = prev;
        for (const e of duel.errors || [])
          if (/c19\d{7}\.lua|randomizer\.lua/.test(e))
            flag(-1, "lua", String(e).slice(0, 240));
        try {
          duel.destroy();
        } catch {}
      }
      void ok;
    }
  // ------------------------------------------------ compare every activation with its effect's text
  for (const e of effects) {
    const p = e.parsed;
    if (!e.acts.length) {
      if (
        e.kind !== "continuous" &&
        e.kind !== "rule" &&
        /You can|:|;|^(?:Destroy|Special Summon|Draw|Inflict|Target|Banish|Add|Gain|Send|Return|Pay|Discard|Tribute|Negate|Change|Each|Your opponent|Toss|Roll)/.test(
          e.text,
        )
      )
        notes.push({
          id,
          name: card.name,
          eff: e.i,
          kind: "never",
          detail: e.text,
        });
      continue;
    }
    const resolved = e.acts.filter(
      (a) => a.solved && !a.negated && !a.disrupted,
    ); // undisturbed resolutions
    const costText = p.cost,
      bodyText = p.body + " " + p.target;
    const ctl = (r) => r.controller;
    // cost
    for (const a of e.acts) {
      for (const o of a.cost) {
        if (o.kind === "lp" && !/\bLP\b/.test(costText))
          flag(
            e.i,
            "cost",
            `pays ${o.amount} LP as a cost the text does not mention`,
          );
        if (
          o.kind === "lp" &&
          /\bpay (\d+) LP/i.test(costText) &&
          +costText.match(/\bpay (\d+) LP/i)[1] !== o.amount &&
          !/so that|half your LP|pay \d+ LP\b.*\bpay \d+ LP/.test(costText)
        )
          flag(
            e.i,
            "cost",
            `text pays ${costText.match(/\bpay (\d+) LP/i)[1]} LP, the engine took ${o.amount}`,
          );
        if (o.kind === "move" || o.kind === "lp" || !o.kind) continue;
        if (
          [
            "discard",
            "tribute",
            "togy",
            "banish",
            "bounce",
            "tohand",
            "todeck",
            "toextra",
            "destroy",
            "mill",
            "counter-",
          ].includes(o.kind) &&
          o.reason !== undefined &&
          !(o.reason & REASON.COST) &&
          o.kind !== "counter-"
        )
          continue;
        const k = o.kind === "counter-" ? "counter" : o.kind;
        if (
          COST_VERBS[k] &&
          !COST_VERBS[k].test(costText) &&
          !(k === "togy" && /\bsend|\bTribute|\bdiscard/i.test(costText)) &&
          !(
            k === "discard" && /\bsend\b[^;]*\bhand|\bdiscard/i.test(costText)
          ) &&
          !(k === "tribute" && /\bTribute|\brelease/i.test(costText))
        )
          flag(
            e.i,
            "cost",
            `cost does ${k} (${o.fromLoc ?? ""}->${o.toLoc ?? ""}) with no such cost in the text`,
          );
      }
    }
    if (costText.trim() && e.acts.some((a) => !a.negated || a.cost.length)) {
      const paid = e.acts.flatMap((a) =>
        a.cost.map((o) => (o.kind === "counter-" ? "counter" : o.kind)),
      );
      for (const [k, re] of Object.entries({
        lp: /\bpay\b[^;]*\bLP\b/i,
        discard: /\bdiscard/i,
        tribute: /\bTribute\b/i,
        banish: /\bbanish/i,
        counter: /\bremove\b[^;]*\bCounters?\b/i,
      }))
        if (
          re.test(costText) &&
          !paid.includes(k) &&
          !(k === "tribute" && paid.includes("togy")) &&
          !(k === "discard" && paid.includes("togy"))
        )
          flag(
            e.i,
            "cost",
            `text cost "${costText.trim().slice(0, 80)}" but the engine never paid ${k} (${e.acts.length} activations)`,
          );
    }
    // result: everything the resolution did must be in the text
    const doneKinds = new Set();
    for (const a of resolved)
      for (const o of a.res) {
        if (
          [
            "shift",
            "material",
            "reveal",
            "set",
            "lpset",
            "move",
            "place",
          ].includes(o.kind)
        )
          continue;
        doneKinds.add(o.kind);
        const re = VERBS[o.kind];
        const own =
          o.kind === "damage" || o.kind === "recover" || o.kind === "draw"
            ? o.player === ctl(a)
            : null;
        if (
          o.kind === "damage" &&
          /\bbattle|damage calculation|\battack/i.test(bodyText)
        )
          continue;
        if (
          re &&
          !re.test(bodyText) &&
          !(
            o.kind === "togy" && /\bdestroy|\bTribute|\bsend/i.test(bodyText)
          ) &&
          !(
            o.kind === "damage" &&
            /\bLP\b/.test(bodyText) &&
            /\bbecome|\bhalve|\blose/i.test(bodyText)
          )
        )
          flag(
            e.i,
            "extra",
            `resolution does ${o.kind}${own === null ? "" : own ? " (to its controller)" : " (to the opponent)"} with no such words in the text`,
          );
        // amounts and sides
        if (o.kind === "damage") {
          const toOpp = o.player !== ctl(a);
          // every damage clause of the text ("inflict 500 damage to your opponent and 300 damage to you"): the event must
          // match one of them in amount and side
          const claims = [
            ...bodyText.matchAll(
              /(\d+) damage to (your opponent|you\b(?!r)|each player|both players)|(you|your opponent|each player|both players|the turn player|its controller|its owner) takes? (\d+) damage/gi,
            ),
          ].map((m) => ({
            n: +(m[1] || m[4]),
            who: (m[2] || m[3]).toLowerCase(),
          }));
          const sideOk = (who) =>
            who === "your opponent" ? toOpp : who === "you" ? !toOpp : true;
          if (
            claims.length &&
            !claims.some((c) => c.n === o.amount && sideOk(c.who))
          ) {
            const sameAmount = claims.filter((c) => c.n === o.amount);
            if (sameAmount.length)
              flag(
                e.i,
                "side",
                `text gives ${o.amount} damage to ${sameAmount.map((c) => c.who).join("/")}, the engine damaged ${toOpp ? "the opponent" : "its controller"}`,
              );
            else if (
              !/for each|plus|equal|double|half|\bx\b|times|more damage/i.test(
                bodyText,
              ) &&
              !/fatal|bonus/i.test(e.text)
            )
              flag(
                e.i,
                "amount",
                `text inflicts ${claims.map((c) => c.n).join("/")} damage, the engine dealt ${o.amount} to ${toOpp ? "the opponent" : "its controller"}`,
              );
          }
        }
        if (o.kind === "recover") {
          const says =
            bodyText.match(
              /(?:^|[;:,.]\s*|\bthen\s+|\byou\s+)gain (\d+) LP/i,
            ) || bodyText.match(/^\s*Gain (\d+) LP/i);
          if (
            says &&
            o.player === ctl(a) &&
            +says[1] !== o.amount &&
            !/for each|plus|equal|per /i.test(bodyText)
          )
            flag(
              e.i,
              "amount",
              `text gains ${says[1]} LP, the engine gave ${o.amount}`,
            );
          if (
            o.player !== ctl(a) &&
            !/opponent gains|their opponent|each player|both players|its controller|turn player|owner|opponent .*gains?/i.test(
              bodyText,
            )
          )
            flag(
              e.i,
              "side",
              `the opponent gained ${o.amount} LP; the text gives LP to you`,
            );
          if (
            o.player === ctl(a) &&
            /your opponent gains/i.test(bodyText) &&
            !/\byou gain|then gain|\bgain \d+ LP|each player|both players/i.test(
              bodyText,
            )
          )
            flag(
              e.i,
              "side",
              `the controller gained LP; the text gives it to the opponent`,
            );
        }
        if (o.kind === "draw") {
          const says = bodyText.match(/\bdraw (\d+) cards?/i);
          if (
            says &&
            o.player === ctl(a) &&
            o.amount > +says[1] &&
            !/each player|both players|until/i.test(bodyText)
          )
            flag(
              e.i,
              "amount",
              `text draws ${says[1]}, the engine drew ${o.amount}`,
            );
          if (
            o.player !== ctl(a) &&
            !/opponent draws|each player|both players|their opponent|they draw|then draws|that player|its owner|its controller/i.test(
              bodyText,
            )
          )
            flag(e.i, "side", `the opponent drew; the text has you draw`);
        }
        if (
          ["destroy", "banish", "bounce"].includes(o.kind) &&
          o.fromLoc & (L.MZONE | L.SZONE | L.FZONE)
        ) {
          const mine = o.fromCtl === ctl(a),
            self = o.card === id;
          const verb =
            o.kind === "destroy"
              ? "destroy"
              : o.kind === "banish"
                ? "banish"
                : "return";
          const sentence =
            bodyText.split(/[.;]/).find((x) => new RegExp(verb, "i").test(x)) ||
            "";
          if (
            !self &&
            mine &&
            /your opponent controls|opponent's (?:monster|card|Spell)/i.test(
              sentence,
            ) &&
            !/you control|on the field|either|both|each|any|your|its controller|\bit\b|\bthem\b|that|this card|those|the targets?|equipped/i.test(
              sentence.replace(/your opponent controls|opponent's/gi, ""),
            )
          )
            flag(
              e.i,
              "side",
              `${verb}ed its controller's own card (${byId.get(o.card)?.name}); the text says the opponent's`,
            );
          if (
            !self &&
            !mine &&
            /\byou control\b/i.test(sentence) &&
            !/opponent|on the field|either|both|each|any|\bit\b|\bthem\b|that|those|the targets?/i.test(
              sentence.replace(/you control/gi, ""),
            )
          )
            flag(
              e.i,
              "side",
              `${verb}ed the opponent's card (${byId.get(o.card)?.name}); the text says yours`,
            );
        }
        if (o.kind === "tohand" || o.kind === "ss") {
          const from = o.kind === "tohand" ? o.fromLoc : null;
          if (from) {
            const zone =
              from === L.DECK
                ? /\bDeck\b/i
                : from === L.GRAVE
                  ? /\bGY\b|Graveyard/i
                  : from === L.REMOVED
                    ? /banish|removed/i
                    : null;
            if (
              zone &&
              !zone.test(bodyText) &&
              !/\bit\b|\bthem\b|that card|those cards|\bthe target|this card/i.test(
                bodyText,
              )
            )
              flag(
                e.i,
                "zone",
                `added a card to the hand from ${from === L.DECK ? "the Deck" : from === L.GRAVE ? "the GY" : "banishment"}; the text does not name that place`,
              );
          }
        }
      }
    // special summon zone (SPSUMMONING lacks the source; the MOVE before it has it)
    for (const a of resolved)
      for (let i = 0; i < a.res.length; i++) {
        const o = a.res[i];
        if (o.kind !== "tofield") continue;
        const from = o.fromLoc;
        const zone =
          from === L.DECK
            ? /\bDeck\b/i
            : from === L.GRAVE
              ? /\bGY\b|Graveyard/i
              : from === L.HAND
                ? /\bhand\b/i
                : from === L.REMOVED
                  ? /banish|removed/i
                  : from === L.EXTRA
                    ? /Extra Deck|Fusion/i
                    : null;
        if (
          zone &&
          /Special Summon/i.test(bodyText) &&
          !zone.test(bodyText) &&
          !(o.card === id) &&
          !/\bit\b|\bthem\b|that (?:monster|card|target)|those|the target|its|their|Tributed|destroyed|banished|returned/i.test(
            bodyText,
          )
        )
          flag(
            e.i,
            "zone",
            `Special Summoned ${byId.get(o.card)?.name} from ${from === L.DECK ? "the Deck" : from === L.GRAVE ? "the GY" : from === L.HAND ? "the hand" : from === L.EXTRA ? "the Extra Deck" : "banishment"}; the text does not name that place`,
          );
      }
    // clauses with no code: a verb in the text that no resolution ever did (only checked on plain verbs with amounts)
    if (resolved.length) {
      const did = (k) => resolved.some((a) => a.res.some((o) => o.kind === k));
      const checks = [
        [/\binflict (\d+) damage to your opponent\b/i, "damage"],
        [/^\s*(?:you )?gain (\d+) LP/i, "recover"],
        [/(?:^|;\s*|, then\s+)draw (\d+) cards?/i, "draw"],
      ];
      for (const [re, k] of checks)
        if (
          re.test(bodyText) &&
          !did(k) &&
          !/\bif\b|\bthen\b.*\bif\b|Heads|Tails|result|roll|toss|1:|2-/i.test(
            bodyText.split(re)[0] || "",
          ) &&
          !/Heads|Tails|toss|roll|\bif\b|for each/i.test(bodyText)
        )
          // "for each" can count none
          flag(
            e.i,
            "missing",
            `text "${bodyText.match(re)[0]}" but ${resolved.length} resolutions never did it`,
          );
      if (
        !resolved.some((a) =>
          a.res.some(
            (o) => !["shift", "reveal", "lpset", "set"].includes(o.kind),
          ),
        ) &&
        resolved.length >= 2 &&
        !/\ball\b|\bcontrol of\b|that can hold|Normal Summon|until|this turn|cannot|can make|can attack|gains?|loses?|becomes?|\bnegate|\bdeclare|\blook|\breveal|\bconfirm|\bmust|\bskip|\bswap|\bchoose|\bchange|\binstead|\bnext|\bactivate|\bunaffected|piercing|\bdouble|\bhalve|\bdirect/i.test(
          bodyText,
        )
      )
        flag(
          e.i,
          "missing",
          `the effect resolved ${resolved.length} times and never did anything visible`,
        );
    }
    // timing and conditions at activation
    for (const a of e.acts) {
      const tp = a.turnPlayer === a.controller;
      const c = p.cond + " " + (p.all.match(/Activate only[^.]*\./)?.[0] || "");
      const phaseName = Object.entries(PH).find(([, v]) => v === a.phase)?.[0];
      const bad = (why) =>
        flag(
          e.i,
          "timing",
          `${why} (activated in turn ${a.turn}, ${tp ? "own" : "opponent's"} ${phaseName})`,
        );
      if (
        /^\s*(?:Once per turn, )?During your Standby Phase/i.test(c) &&
        !(a.phase === PH.STANDBY && tp)
      )
        bad('"During your Standby Phase"');
      if (
        /^\s*(?:Once per turn, )?During your opponent's Standby Phase/i.test(
          c,
        ) &&
        !(a.phase === PH.STANDBY && !tp)
      )
        bad('"During your opponent\'s Standby Phase"');
      if (
        /^\s*(?:Once per turn, )?During (?:each|the) Standby Phase/i.test(c) &&
        a.phase !== PH.STANDBY
      )
        bad('"During each Standby Phase"');
      if (
        /^\s*(?:Once per turn, )?During (?:each|the) End Phase/i.test(c) &&
        a.phase !== PH.END
      )
        bad('"During the End Phase"');
      if (
        /^\s*(?:Once per turn, )?During your End Phase/i.test(c) &&
        !(a.phase === PH.END && tp)
      )
        bad('"During your End Phase"');
      if (
        /^\s*(?:Once per turn, )?During your opponent's End Phase/i.test(c) &&
        !(a.phase === PH.END && !tp)
      )
        bad('"During your opponent\'s End Phase"');
      if (/if it is your turn|Activate only during your turn/i.test(c) && !tp)
        bad('"if it is your turn"');
      if (
        /if it is your opponent's turn|during your opponent's turn/i.test(c) &&
        tp
      )
        bad('"your opponent\'s turn"');
      if (/Main Phase 1/i.test(c) && a.phase !== PH.MAIN1)
        bad('"Main Phase 1"');
      if (
        /during the Battle Phase|if it is the Battle Phase/i.test(c) &&
        !(a.phase & BATTLE)
      )
        bad('"during the Battle Phase"');
      if (/if it is not the Battle Phase/i.test(c) && a.phase & BATTLE)
        bad('"not the Battle Phase"');
      // state conditions, from the board at the prompt where it was activated
      const snap =
        a.chosen === "self" && a.snap && a.snap.turn === a.turn
          ? a.snap.state
          : null;
      if (!snap) continue;
      const me = snap[a.controller],
        op = snap[1 - a.controller];
      const cond = (why) =>
        flag(
          e.i,
          "condition",
          `${why} did not hold when it was activated (turn ${a.turn})`,
        );
      let mm;
      if (/if you control no monsters/i.test(c) && me.mzone.length)
        cond('"you control no monsters"');
      if (/if your opponent controls no monsters/i.test(c) && op.mzone.length)
        cond('"your opponent controls no monsters"');
      if ((mm = c.match(/your LP are (\d+) or less/i)) && me.lp > +mm[1])
        cond(`"your LP are ${mm[1]} or less" (LP ${me.lp})`);
      if (
        (mm = c.match(/your opponent's LP are higher than (\d+)/i)) &&
        !(op.lp > +mm[1])
      )
        cond(`"opponent's LP higher than ${mm[1]}"`);
      if (
        /if your LP are higher than your opponent's/i.test(c) &&
        !(me.lp > op.lp)
      )
        cond('"your LP are higher than your opponent\'s"');
      if (
        /if your LP are lower than your opponent's|you have less LP/i.test(c) &&
        !(me.lp < op.lp)
      )
        cond('"your LP are lower"');
      if (
        (mm = c.match(
          /if you have (\d+) or (?:fewer|less) cards in your hand/i,
        )) &&
        me.hand.length > +mm[1] + (a.location === L.HAND ? 1 : 0)
      )
        cond(`"${mm[0]}"`);
      if (
        (mm = c.match(
          /your opponent has (?:at least )?(\d+)(?: or more)? cards in their hand/i,
        )) &&
        op.hand.length < +mm[1]
      )
        cond(`"${mm[0]}" (${op.hand.length})`);
      if (
        (mm = c.match(
          /(?:there are|you have) (\d+) or more (?:cards )?(?:in your GY|cards in your GY)/i,
        )) &&
        me.grave.length < +mm[1]
      )
        cond(`"${mm[0]}" (${me.grave.length})`);
      if (/if there are no cards in your GY/i.test(c) && me.grave.length)
        cond('"no cards in your GY"');
      if (
        /if you have no cards in your hand/i.test(c) &&
        me.hand.length > (a.location === L.HAND ? 1 : 0)
      )
        cond('"no cards in your hand"');
    }
  }
  const summary = (a) => ({
    turn: a.turn,
    phase: a.phase,
    desc: a.desc,
    place: a.place,
    chosen: a.chosen,
    lp: a.snap?.state?.map((x) => x.lp),
    snapTurn: a.snap?.turn,
    cost: a.cost.map((o) => o.kind + (o.amount ? ":" + o.amount : "")),
    res: a.res.map(
      (o) =>
        o.kind +
        (o.amount ? ":" + o.amount : "") +
        (o.player !== undefined
          ? "@" + (o.player === a.controller ? "own" : "opp")
          : ""),
    ),
    negated: a.negated,
  });
  const row = {
    id,
    name: card.name,
    slot: entry.slot,
    cardActivations: cardActivations.length,
    effects: effects.map((e) => ({
      text: e.text,
      activations: e.acts.length,
      resolved: e.acts.filter((a) => a.solved && !a.negated).length,
      acts: e.acts.slice(0, 6).map(summary),
    })),
    fails: cardFails,
  };
  rows.push(row);
  for (const f of cardFails)
    fails.push({
      id,
      name: card.name,
      eff: f.eff,
      kind: f.kind,
      detail: f.detail,
      text: f.eff >= 0 ? effects[f.eff]?.text : card.desc,
    });
  return row;
}

let n = 0;
for (const entry of cards) {
  if (ONLY.size && !ONLY.has(entry.card.id)) continue;
  if (!entry.texts?.length) continue;
  const row = auditCard(entry);
  n++;
  if (args.includes("--trace"))
    for (const e of row.effects) console.log(JSON.stringify(e));
  if (QUIET && n % 25 === 0) process.stderr.write(`${n} cards\n`);
  if (!QUIET)
    process.stdout.write(
      `${row.fails.length ? "FAIL" : "ok  "} ${entry.card.id} ${entry.card.name.slice(0, 34).padEnd(34)} ${row.effects.map((e) => e.activations + "/" + e.resolved).join(" ")}${
        row.fails.length
          ? "  " +
            row.fails
              .map((f) => f.kind + ": " + f.detail)
              .join(" | ")
              .slice(0, 300)
          : ""
      }\n`,
    );
}
const kinds = {};
for (const f of fails) kinds[f.kind] = (kinds[f.kind] || 0) + 1;
const failedCards = new Set(fails.map((f) => f.id));
const report = {
  cards: n,
  passed: n - failedCards.size,
  failedCards: failedCards.size,
  kinds,
  fails,
  never: notes,
  rows,
};
const out = opt("--report", file.replace(/\.json$/, ".audit.json"));
fs.writeFileSync(out, JSON.stringify(report, null, 1));
console.log(
  `${n} cards with effects: ${n - failedCards.size} match their text, ${failedCards.size} do not (${
    Object.entries(kinds)
      .map(([k, v]) => `${k} ${v}`)
      .join(", ") || "none"
  }); ${notes.length} effects never activated`,
);
console.log("report:", out);
process.exit(failedCards.size ? 1 : 0);
