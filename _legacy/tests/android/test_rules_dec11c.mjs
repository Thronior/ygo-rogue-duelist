// flag Dec 11 / Discord Dec 11 (evening review dec11c, export flags-20261211d and Discord 20261211T210436): rules items.
// 15a127e5  "Slifer keeps his attack though the opponent has no cards in hand": Slifer gains 1000 ATK/DEF for each card in
//           its controller's hand. The CPU controlled it with 5 cards (5000). Not a bug.
// 6ee2302b  "they keep holding a card that should return to the deck": Legacy Hunter shuffles 1 *random* card from the
//           hand into the Deck. It did so 3 times; United Resistance was never the one picked. Not a bug.
// 90bfe254  Machine Duplication's Clone Token "is Warrior": the engine makes it a Machine and the card window says Machine;
//           the token's picture (the real Clone Token card) prints [WARRIOR] / DARK. Art only.
// b1e0c845  Machine King's Coating: its written effects all work (tested); the run had the curse No Specials Allowed, so
//           neither the Clone Token nor the "mentions Metalmorph" summon could happen. Metal Coating's own "add 1
//           Metalmorph to your starting hand" is not part of the fused relic's text (user's call).
// d4386da2  Mist Archfiend Normal Summoned without Tributing is destroyed in the End Phase and its controller takes 1000
//           (its own text). Not a bug.
// 257291ed  2 extra face-down cards in the opening hand (v0.2.57): fixed by fe31b184 (see android/test_ui_dec11b.mjs);
//           the run had no Thousand-Hand Rite.
// ITranscendencEI (Discord) Thousand-Hand Rite: every Ritual Spell in the game Ritual Summons its monster from the relic's
//           Extra Deck; the Extra Deck pile now says how and lists the Ritual Spells you can activate (mobile.js).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { MobileDuel, M, L, I, B } from "./web/duel.js";
import { parse } from "./web/replays.js";
import { liveCardFacts } from "./web/duel-presentation.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const py = (code) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      `import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')\n${code}`,
    ],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 26 },
  );
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    if (typeof n === "number") return n;
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const duel = await new MobileDuel(allCards).init([data, scripts]);
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body) => {
  let s =
    "Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,8000,0,0)\nDebug.SetPlayerInfo(1,8000,0,0)\n";
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + body + "Debug.ReloadFieldEnd()\n";
};
const start = (body, lua = "") => {
  duel.start([], [], 8000, 8000, 0, 7, [], [], field(body) + lua, 0);
  duel.core.startDuel(duel.h);
  duel.advance();
};
const runTo = (until, answer, limit = 400) => {
  for (let i = 0; i < limit && duel.pending && !duel.finished; i++) {
    const m = duel.pending;
    if (until(m)) return m;
    duel.respond(answer(m));
  }
  return null;
};
const names = (p, loc) =>
  duel
    .query(p, loc)
    .filter(Boolean)
    .map((c) => duel.name(c.code));
const relicLua = (run) =>
  py(
    `import json,passives;print(passives.script(json.loads(${JSON.stringify(JSON.stringify({ curses: [], artifacts: [], round: 1, character: 0, lp: 8000, challenge_level: 0, ...run }))}),telemetry=False))`,
  );
const toIdle = () =>
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) => duel.auto(m),
    40,
  );

// b1e0c845: Machine King's Coating. End Phase: a Clone Token with the target's original ATK/DEF (a Machine, +600 like the
// target). A Machine that destroys a monster by battle Special Summons a monster that mentions "Metalmorph" from the Deck.
// Under No Specials Allowed (the flagged run's curse) neither happens.
for (const curses of [[], ["no_specials"]]) {
  start(
    add("Cannon Soldier", 0, "MZONE", "FACEUP_ATTACK", 0) +
      add("Red-Eyes Black Metal Dragon", 0, "DECK", "FACEDOWN") +
      add("Kuriboh", 1, "MZONE", "FACEUP_ATTACK", 0),
    relicLua({ artifacts: ["machine_kings_coating"], curses }),
  );
  let attacked = false;
  runTo(
    () => duel.turn >= 4,
    (m) => {
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
        const bp = duel.choices(m).find((c) => /battle phase/.test(c.label));
        return bp && !attacked && duel.turn >= 3
          ? bp.response
          : { type: 1, action: 7, index: null };
      }
      if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
        const a = duel.choices(m).find((c) => /^Attack/.test(c.label));
        if (a && !attacked) {
          attacked = true;
          return a.response;
        }
        return { type: 0, action: 3, index: null };
      }
      if (m.player === 0 && m.type === M.SELECT_CARD)
        return { type: duel.auto(m).type, indicies: [0] };
      if (m.type === M.SELECT_CHAIN)
        return { type: 8, index: m.forced ? 0 : null };
      if (m.player === 1 && m.type === M.SELECT_IDLECMD)
        return { type: 1, action: 7, index: null };
      return duel.auto(m);
    },
    600,
  );
  const mz = duel.query(0, L.MZONE).filter(Boolean),
    token = mz.find((c) => duel.name(c.code) === "Clone Token"),
    soldier = mz.find((c) => duel.name(c.code) === "Cannon Soldier");
  if (!curses.length) {
    ok(
      token && token.attack === soldier.attack && Number(token.race) === 0x20,
      `Machine King's Coating: Clone Token ${token?.attack} ATK = Cannon Soldier ${soldier?.attack}, a Machine`,
    );
    ok(
      names(1, L.GRAVE).includes("Kuriboh") &&
        names(0, L.MZONE).includes("Red-Eyes Black Metal Dragon"),
      "Machine King's Coating: battle destroy Special Summons Red-Eyes Black Metal Dragon from the Deck",
    );
  } else
    ok(
      !token && !names(0, L.MZONE).includes("Red-Eyes Black Metal Dragon"),
      "No Specials Allowed: no Clone Token and no Metalmorph monster (b1e0c845's run)",
    );
}

// 90bfe254: the Clone Token (Machine Duplication) is a Machine for the engine and for the card window.
{
  start(
    add("Cannon Soldier", 0, "MZONE", "FACEUP_ATTACK", 0),
    relicLua({ artifacts: ["machine_duplication"] }),
  );
  runTo(
    () => duel.turn >= 2,
    (m) =>
      m.player === 0 && m.type === M.SELECT_CARD
        ? { type: duel.auto(m).type, indicies: [0] }
        : m.player === 0 && m.type === M.SELECT_IDLECMD
          ? { type: 1, action: 7, index: null }
          : duel.auto(m),
  );
  const live = duel
    .query(0, L.MZONE)
    .find((c) => c && duel.name(c.code) === "Clone Token");
  ok(
    live && Number(live.race) === 0x20,
    "Machine Duplication: the Clone Token is a Machine in the engine",
  );
  ok(
    liveCardFacts(
      allCards.find((c) => c.id === live.code),
      live,
      meta.cards,
    ).race === "Machine",
    "the card window shows Machine",
  );
}

// d4386da2: Mist Archfiend Normal Summoned without Tributing: destroyed in the End Phase, its controller takes 1000.
{
  start(add("Mist Archfiend", 0, "HAND", "FACEDOWN"));
  toIdle();
  const c = duel
    .choices(duel.pending)
    .find((c) => /^Summon · Mist Archfiend/.test(c.label));
  ok(c, "Mist Archfiend can be Normal Summoned without Tributing");
  duel.respond(c.response);
  runTo(
    () => duel.turn >= 2,
    (m) =>
      m.player === 0 && m.type === M.SELECT_IDLECMD
        ? { type: 1, action: 7, index: null }
        : duel.auto(m),
  );
  ok(
    names(0, L.GRAVE).includes("Mist Archfiend") && duel.lp[0] === 7000,
    `Mist Archfiend destroyed in the End Phase, 1000 damage to its controller (LP ${duel.lp[0]})`,
  );
}

// ITranscendencEI (Discord Dec 11): Thousand-Hand Rite. Each Ritual Monster waits in the relic's Extra Deck; its Ritual
// Spell in hand is offered and Ritual Summons it with GY monsters banished (5 monsters on the field keep the opening summon
// from taking it).
const riteLua = relicLua({ artifacts: ["thousand_hand_rite"] });
const level = (l) =>
    meta.cards.find((c) => c.data.type === 0x11 && c.level === l).name,
  mats = [1, 2, 4, 8].map(level);
const spellOf = new Map(
  [
    ["Advanced Ritual Art", "Black Luster Soldier"],
    ["Contract with the Abyss", "Zera the Mant"],
  ].filter(([s]) => meta.cards.some((c) => c.name === s)),
);
for (const mon of meta.cards.filter((c) => (c.data.type & 0x81) === 0x81)) {
  const named = [...mon.desc.matchAll(/"([^"]+)"/g)]
    .map((x) => x[1])
    .find((n) =>
      meta.cards.some((c) => c.name === n && (c.data.type & 0x82) === 0x82),
    );
  if (named) spellOf.set(named, mon.name);
}
ok(
  spellOf.size >= 20,
  `${spellOf.size} Ritual Spells paired with a Ritual Monster`,
);
for (const [spell, mon] of spellOf) {
  start(
    add(mon, 0, "DECK", "FACEDOWN") +
      add(spell, 0, "HAND", "FACEDOWN") +
      mats.map((n) => add(n, 0, "GRAVE", "FACEUP")).join("") +
      [0, 1, 2, 3, 4]
        .map((i) => add("Kuriboh", 0, "MZONE", "FACEUP_ATTACK", i))
        .join(""),
    riteLua,
  );
  toIdle();
  ok(
    duel.riteVault?.[0]?.includes(id(mon)) && !names(0, L.DECK).includes(mon),
    `${mon} waits in Thousand-Hand Rite's Extra Deck`,
  );
  const c = duel
    .choices(duel.pending)
    .find((c) => c.label.startsWith("Activate") && c.label.includes(spell));
  ok(c, `${spell} can be activated for it`);
  duel.respond(c.response);
  let listed = false;
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) => {
      if (
        m.type === M.SELECT_CARD &&
        m.selects.some((x) => x.location === 0 && duel.name(x.code) === mon)
      )
        listed = true;
      return duel.auto(m);
    },
    40,
  );
  ok(
    listed && names(0, L.MZONE).includes(mon),
    `${spell} Ritual Summons ${mon} from the Extra Deck`,
  );
}
// The Extra Deck pile (mobile.js riteSpellsMarkup) says how, and offers the hand's Ritual Spell with the hand's Activate.
{
  const src = read("android/web/mobile.js"),
    from = src.indexOf("function riteSpellsMarkup("),
    to = src.indexOf("\nfunction showPile(");
  ok(
    from > 0 && to > from && /\$\{riteSpellsMarkup\(player,kind\)\}/.test(src),
    "riteSpellsMarkup is in the Extra Deck dialog",
  );
  const lca = src.slice(
    src.indexOf("function legalCardActions("),
    src.indexOf("\nfunction tapActivateOpponentChain"),
  );
  const esc = (s) => String(s),
    card = (x) => allCards.find((c) => c.id === Number(x)),
    cardButton = (x) => `<card ${x}>`;
  const make = new Function(
    "engine",
    "busy",
    "M",
    "L",
    "I",
    "B",
    "card",
    "esc",
    "cardButton",
    "riteExtra",
    "reactionChoices",
    `${lca}\n${src.slice(from, to)}\nreturn riteSpellsMarkup`,
  );
  start(
    add("Black Luster Soldier", 0, "DECK", "FACEDOWN") +
      add("Black Luster Ritual", 0, "HAND", "FACEDOWN") +
      mats.map((n) => add(n, 0, "GRAVE", "FACEUP")).join("") +
      [0, 1, 2, 3, 4]
        .map((i) => add("Kuriboh", 0, "MZONE", "FACEUP_ATTACK", i))
        .join(""),
    riteLua,
  );
  toIdle();
  const markup = (busy) =>
    make(
      duel,
      busy,
      M,
      L,
      I,
      B,
      card,
      esc,
      cardButton,
      (p) => (duel.riteVault?.[p] || []).map((code) => ({ code })),
      () => [],
    )(0, "extra");
  const html = markup(false),
    act = html.match(
      /data-address="0,(\d+),(\d+),(\d+)" data-action="(\d+)" data-index="(\d+)">Activate</,
    );
  ok(
    html.includes("Ritual Summon these with a Ritual Spell from your hand.") &&
      act &&
      +act[3] === id("Black Luster Ritual") &&
      +act[1] === L.HAND,
    "the pile lists Black Luster Ritual with Activate",
  );
  ok(
    !markup(true).includes("data-do") &&
      markup(true).includes("Ritual Summon these"),
    "while busy: only the note",
  );
  ok(
    make(
      duel,
      false,
      M,
      L,
      I,
      B,
      card,
      esc,
      cardButton,
      () => [],
      () => [],
    )(0, "extra") === "",
    "without Thousand-Hand Rite: nothing added",
  );
  duel.respond({ type: 1, action: +act[4], index: +act[5] });
  runTo(
    (m) => m.player === 0 && m.type === M.SELECT_IDLECMD,
    (m) => duel.auto(m),
    40,
  );
  ok(
    names(0, L.MZONE).includes("Black Luster Soldier"),
    "the pile's Activate Ritual Summons Black Luster Soldier",
  );
  const ui = json("data/i18n/ui/de.json"),
    zhtw = json("data/i18n/ui/zh-tw.json"),
    ar = json("data/i18n/ui/ar.json");
  ok(
    ["Ritual Summon these with a Ritual Spell from your hand."].every(
      (k) => ui[k] && zhtw[k] && ar[k],
    ),
    "the note is translated",
  );
}

const folder = "D:/Codex Exports/Replays/flags-20261211d/replays/";
if (fs.existsSync(folder)) {
  const load = (prefix) =>
    parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
        ),
      ).toString(),
    );
  const replay = (rec, stop) => {
    duel.start(...rec.start);
    for (let i = 0; i < rec.responses.length; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      assert(m, `no prompt at ${i}`);
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      if (i === stop) return m;
      duel.respond(r);
    }
    return duel.pending;
  };
  const ai = (rec) =>
    JSON.parse(
      rec.start
        .find((x) => typeof x === "string" && x.includes("SHADOW_RUN_AI"))
        .match(/-- SHADOW_RUN_AI (.+)/)[1],
    );
  // 15a127e5: step 220, the CPU's Slifer the Sky Dragon: 1000 x the 5 cards in the CPU's own hand.
  {
    replay(load("15a127e5"), 220);
    const slifer = duel
        .query(1, L.MZONE)
        .find((c) => c && duel.name(c.code) === "Slifer the Sky Dragon"),
      hand = names(1, L.HAND).length;
    ok(
      slifer &&
        hand === 5 &&
        slifer.attack === 1000 * hand &&
        names(0, L.HAND).length === 2,
      `15a127e5: Slifer ${slifer?.attack} ATK for ${hand} cards in its controller's hand`,
    );
  }
  // 6ee2302b: Legacy Hunter returned a random card 3 times (turns 3, 5, 7); United Resistance stayed each time.
  {
    const rec = load("6ee2302b");
    replay(rec, 77);
    const log = duel.logs.slice().reverse();
    ok(
      log.filter((l) => l === "Legacy Hunter activates.").length === 3 &&
        log.filter((l) => l === "Opponent · Random card selected").length ===
          3 &&
        names(1, L.HAND).join() === "United Resistance",
      "6ee2302b: 3 random cards returned, United Resistance left",
    );
  }
  // 90bfe254: the Clone Token at the flag is a Machine.
  {
    replay(load("90bfe254"), 125);
    const t = duel
      .query(0, L.MZONE)
      .find((c) => c && duel.name(c.code) === "Clone Token");
    ok(t && Number(t.race) === 0x20, "90bfe254: Clone Token is a Machine");
  }
  // b1e0c845: the run's curses include No Specials Allowed; Machine King's Coating is owned, Metal Coating is not.
  {
    const a = ai(load("b1e0c845"));
    ok(
      a.activeCurses.includes("no_specials") &&
        a.activeRelics[0].includes("machine_kings_coating") &&
        !a.activeRelics[0].includes("metal_coating"),
      "b1e0c845: No Specials Allowed; Machine King's Coating without Metal Coating",
    );
  }
  // d4386da2: the CPU's Mist Archfiend (turn 2) cost it 1000 LP in its End Phase.
  {
    replay(load("d4386da2"), 68);
    const log = duel.logs.slice().reverse(),
      i = log.indexOf("Opponent Normal Summons Mist Archfiend.");
    ok(
      i >= 0 &&
        log[i + 1] === "Mist Archfiend activates." &&
        log[i + 2] === "Opponent takes 1000 LP.",
      "d4386da2: Mist Archfiend destroyed by its own effect, 1000 to the CPU",
    );
  }
  // 257291ed: an opening with 6 / 5 cards and no Thousand-Hand Rite in the run.
  {
    const rec = load("257291ed");
    ok(
      !ai(rec).activeRelics[0].includes("thousand_hand_rite"),
      "257291ed: no Thousand-Hand Rite",
    );
    duel.start(...rec.start);
    ok(
      names(0, L.HAND).length === 6 && names(1, L.HAND).length === 5,
      "257291ed: opening hands 6 / 5",
    );
  }
} else console.log("SKIP replay checks: flags-20261211d folder not present");
try {
  duel.destroy();
} catch {}
console.log(`PASS rules dec11c: ${checks} checks`);
