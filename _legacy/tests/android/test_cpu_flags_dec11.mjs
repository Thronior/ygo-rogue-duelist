// CPU behaviour flags of 2026-12-11 (flag Dec 11 / Discord Dec 11). Each block names the flag or Discord report it covers;
// the fixes carry the same comments in android/web/deck_policy.js, smart_policy.js and duel.js. Hand-built boards ask the
// CPU's policy directly, a real duel checks Mind Crush's declaration, and the flagged replays are stepped when the review
// folder D:/Codex Exports/Replays/flags-20261211 is on this machine (skipped otherwise).
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
import { smartContext } from "./web/smart_policy.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  id = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const CPU = 1,
  YOU = 0;
function board({
  turn = 5,
  player = CPU,
  phase = 4,
  lp = [8000, 8000],
  relics = [[], []],
} = {}) {
  const e = new MobileDuel(allCards);
  Object.assign(e, {
    data,
    lp: [...lp],
    turn,
    player,
    phase,
    events: [],
    visuals: [],
    peak: { turns: 0 },
    pendingSummons: [],
    activeChain: [],
    battleProtected: [false, false],
    tributeSets: new Set(),
    releasedForSet: [0, 0],
    cancelledAttacks: new Map(),
    piercingTurn: {},
    piercingCards: new Map(),
    feedbackStats: new Map(),
    misprintedHands: [new Set(), new Set()],
    misprintedHandStats: [new Map(), new Map()],
    attackLocks: new Map(),
    attacksThisTurn: new Map(),
    aiModifiers: { activeRelics: relics, firstPlayer: 0 },
  });
  const zones = [{}, {}];
  e.query = (s, l) => {
    const z = zones[s][l] || [];
    return l === L.MZONE || l === L.SZONE
      ? Array.from(
          { length: l === L.MZONE ? 5 : 6 },
          (_, i) => z.find((c) => c.sequence === i) || null,
        )
      : z;
  };
  const put = (
    name,
    side,
    loc,
    {
      position = loc === L.MZONE ? 1 : loc === L.SZONE ? 10 : 0,
      sequence,
      ...more
    } = {},
  ) => {
    const list = zones[side][loc] || (zones[side][loc] = []);
    const code = id(name),
      d = data[code] || {};
    const c = {
      code,
      controller: side,
      owner: side,
      location: loc,
      sequence: sequence ?? list.length,
      position,
      attack: d.attack,
      defense: d.defense,
      level: d.level,
      status: 0,
      ...more,
    };
    list.push(c);
    return c;
  };
  return { e, put, ctx: (prompt) => smartContext(e, CPU, L, prompt) };
}
const deck = (put, side = CPU, n = 12) => {
  for (let i = 0; i < n; i++) put("Kuriboh", side, L.DECK);
};
const idle = (more = {}) => ({
  type: M.SELECT_IDLECMD,
  player: CPU,
  summons: [],
  special_summons: [],
  pos_changes: [],
  monster_sets: [],
  spell_sets: [],
  activates: [],
  to_bp: true,
  to_ep: true,
  ...more,
});
try {
  // c00c2501: Harpies' Hunting Ground's destruction when a Harpie Lady is summoned is not optional. With no Spell/Trap on
  // their side it was activated first and Cyber Harpie Lady's summon made it destroy itself: summon first, then the Field.
  {
    const make = (theirSet, summonable) => {
      const { e, put, ctx } = board();
      deck(put);
      deck(put, YOU);
      put("Kuriboh", YOU, L.MZONE);
      const hhg = put("Harpies' Hunting Ground", CPU, L.HAND),
        chl = put("Cyber Harpie Lady", CPU, L.HAND);
      if (theirSet) put("Mirror Force", YOU, L.SZONE, { sequence: 1 });
      return ctx(
        idle({ summons: summonable ? [chl] : [], activates: [hhg] }),
      ).activation(hhg);
    };
    ok(
      make(false, true) < 0,
      "c00c2501: nothing of theirs to destroy, so Cyber Harpie Lady is summoned before the Field Spell",
    );
    ok(
      make(true, true) > 0,
      "c00c2501: with their Set card, the Field Spell first (the summon destroys their card)",
    );
    ok(
      make(false, false) > 0,
      "c00c2501: once the summon is used, the Field Spell is played",
    );
  }
  // 9459cb3b: Non-Spellcasting Area: "All face-up monsters, except for Effect Monsters, are unaffected by other Spell
  // effects." Tribute to the Doomed was spent on their Luster Dragon (a Normal Monster) under it.
  {
    const make = (area, target) => {
      const { put, ctx } = board();
      deck(put);
      deck(put, YOU);
      const tribute = put("Tribute to the Doomed", CPU, L.HAND);
      put("Kuriboh", CPU, L.HAND);
      put(target, YOU, L.MZONE, { sequence: 2 });
      if (area)
        put("Non-Spellcasting Area", YOU, L.SZONE, {
          sequence: 5,
          position: 1,
        });
      return ctx(idle({ activates: [tribute] })).activation(tribute);
    };
    ok(
      make(true, "Summoned Skull") < 0,
      "9459cb3b: no Tribute to the Doomed on a Normal Monster under Non-Spellcasting Area",
    );
    ok(
      make(false, "Summoned Skull") > 0,
      "9459cb3b: without the Area it is a target",
    );
    ok(
      make(true, "Jinzo") > 0,
      "9459cb3b: an Effect Monster is still affected under the Area",
    );
  }
  // 556a5b17: Wasteland replaced the CPU's own Gaia Power: Giant Soldier of Stone fell from 1800 to 1500 ATK and its forced
  // attack (their Barbarian's Rage) lost to Mystic Tomato. A stat Field Spell that leaves us worse off is not played.
  {
    const make = (gaia) => {
      const { put, ctx } = board();
      deck(put);
      deck(put, YOU);
      put("Giant Soldier of Stone", CPU, L.MZONE, { sequence: 2 });
      put("Crass Clown", YOU, L.MZONE, { sequence: 1 });
      put("Mystic Tomato", YOU, L.MZONE, { sequence: 3 });
      if (gaia) put("Gaia Power", CPU, L.SZONE, { sequence: 5, position: 1 });
      const waste = put("Wasteland", CPU, L.HAND);
      return ctx(idle({ activates: [waste] })).activation(waste);
    };
    ok(
      make(true) < 0,
      "556a5b17: Wasteland does not replace our Gaia Power on an EARTH Rock",
    );
    ok(
      make(false) > 0,
      "556a5b17: with no Field Spell up, Wasteland still helps the Rock",
    );
  }
  // Discord Dec 11 (Aevis): "the CPU is cheating with Mind Crush". It names only cards it has seen. Blind (nothing public), it
  // never names the card filling their hidden hand; after its first Mind Crush showed it their hand, it names that card.
  {
    const e = await new MobileDuel(allCards).init([data, scripts]);
    try {
      const OX = id("Battle Ox"),
        MC = id("Mind Crush");
      const setTurn =
        "local e0=Effect.GlobalEffect() e0:SetType(EFFECT_TYPE_FIELD) e0:SetCode(EFFECT_TRAP_ACT_IN_SET_TURN) e0:SetProperty(EFFECT_FLAG_SET_AVAILABLE) e0:SetTargetRange(LOCATION_SZONE,LOCATION_SZONE) Duel.RegisterEffect(e0,0)";
      e.start(
        Array(40).fill(MC),
        Array(40).fill(OX),
        8000,
        8000,
        5,
        4242,
        [],
        [],
        setTurn,
      );
      const toIdle = () => {
        for (
          let i = 0;
          i < 40 &&
          (e.pending?.type !== M.SELECT_IDLECMD || e.pending?.player !== 0);
          i++
        )
          e.respond(e.auto());
      };
      toIdle();
      e.respond({
        type: R.SELECT_IDLECMD,
        action: I.SELECT_SPELL_SET,
        index: 0,
      });
      for (let i = 0; i < 4 && e.pending?.type === M.SELECT_PLACE; i++)
        e.respond(e.auto());
      toIdle();
      const k = e.pending.activates.findIndex((c) => c.code === MC);
      assert(k >= 0, "the Set Mind Crush can activate");
      e.respond({
        type: R.SELECT_IDLECMD,
        action: I.SELECT_ACTIVATE,
        index: k,
      });
      for (
        let i = 0;
        i < 8 && e.pending && e.pending.type !== M.ANNOUNCE_CARD;
        i++
      )
        e.respond(e.auto());
      assert.equal(e.pending?.type, M.ANNOUNCE_CARD);
      const ask = e.pending,
        blind = e.auto();
      ok(
        blind.card !== OX,
        "Discord Dec 11 (Aevis): a blind Mind Crush does not name the hidden Battle Ox",
      );
      e.respond(blind);
      for (
        let i = 0;
        i < 10 && e.pending && e.pending.type !== M.SELECT_IDLECMD;
        i++
      )
        e.respond(e.auto());
      // The miss showed their hand (CONFIRM_CARDS to the activating player): the same question now names what it saw.
      ok(
        e.knownHand(0, 1).sure.get(OX) > 0 &&
          e.handNamePick(ask, 0)?.card === OX,
        "Discord Dec 11 (Aevis): after Mind Crush showed their hand, the next one names what it saw",
      );
      ok(
        !e.knownHand(1, 0).sure.size,
        "Discord Dec 11 (Aevis): the other seat learned nothing of the activating player's hand",
      );
    } finally {
      try {
        e.destroy();
      } catch {}
    }
  }
  // Replays (when the review folder is present).
  const folder = "D:/Codex Exports/Replays/flags-20261211/replays/";
  if (fs.existsSync(folder)) {
    const duel = await new MobileDuel(allCards).init([data, scripts]);
    const load = (prefix) =>
      parse(
        gunzipSync(
          fs.readFileSync(
            folder + fs.readdirSync(folder).find((f) => f.startsWith(prefix)),
          ),
        ).toString(),
      );
    const play = (rec, stop) => {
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
    const label = (m, a) =>
      duel
        .choices(m)
        .find((c) => JSON.stringify(c.response) === JSON.stringify(a))?.label ||
      "";
    const playOn = (prefix, steps, from = Infinity) => {
      play(load(prefix), from);
      const done = [];
      for (let k = 0; k < steps && duel.pending && !duel.finished; k++) {
        const m = duel.pending,
          a = duel.auto();
        done.push(`P${m.player} ${label(m, a)}`);
        duel.respond(a);
      }
      return done;
    };
    const nameOf = (code) => allCards.find((c) => c.id === code)?.name;
    try {
      {
        const done = playOn("c00c2501", 3, 0);
        ok(
          /Summon · Cyber Harpie Lady/.test(done[0]) &&
            /Activate · Harpies' Hunting Ground/.test(done[2]),
          `c00c2501: Cyber Harpie Lady first, then Harpies' Hunting Ground (${done.join(" / ")})`,
        );
      }
      {
        const done = playOn("9459cb3b", 6, 165);
        ok(
          !done.some((x) => /Tribute to the Doomed/.test(x)),
          `9459cb3b: Tribute to the Doomed is kept (${done.join(" / ")})`,
        );
      }
      {
        const done = playOn("556a5b17", 4, 38);
        ok(
          !done.some((x) => /Wasteland/.test(x)),
          `556a5b17: Gaia Power stays (${done.join(" / ")})`,
        );
      }
      // 556a5b17, the replay's own board (Wasteland already up, Giant Soldier of Stone at 1500): the forced attack where every
      // target wins goes into Mystic Tomato (1600, 100 damage), not Crass Clown (2150, 650 damage).
      {
        const m = play(load("556a5b17"), 51),
          a = duel.auto();
        ok(
          a.indicies?.length === 1 &&
            nameOf(m.selects[a.indicies[0]].code) === "Mystic Tomato",
          "556a5b17: the losing forced attack takes the cheapest target",
        );
      }
      // 1b95f784 (0.2.56 "did not end turn"): the forced Panther Warrior cancel loop, fixed in 0.2.57 (flag Dec 10 3ac80e45).
      {
        const done = playOn("1b95f784", 3, 83);
        ok(
          /Attack · Panther Warrior/.test(done[0]) &&
            /Select · /.test(done[1]) &&
            !/Panther Warrior/.test(done[2]),
          `1b95f784: Panther Warrior pays and the duel moves on (${done.join(" / ")})`,
        );
      }
      // 52c806a0: not a bug. Blue-Eyes Ultimate Dragon came from the Extra Deck through Cyber-Stein, not a Fusion Summon, so it
      // was never properly summoned and Premature Burial cannot revive it: the core offered only Cyber-Tech Alligator and Cyber-Stein.
      {
        const m = play(load("52c806a0"), 41);
        ok(
          m.selects.length === 2 &&
            !m.selects.some(
              (c) => nameOf(c.code) === "Blue-Eyes Ultimate Dragon",
            ),
          "52c806a0: Blue-Eyes Ultimate Dragon was not a legal Premature Burial target",
        );
      }
      // cc0cc5d2: not a bug. The player's Sun and Moon Dial gave their monsters 200 DEF on the CPU's turn: Gamma the Magnet
      // Warrior had 2000 DEF, more than Toon Gemini Elf's 1900, so only Silent Magician LV4 (1900) could be destroyed by it.
      {
        const m = play(load("cc0cc5d2"), 268);
        const gamma = m.selects.find(
          (c) => nameOf(c.code) === "Gamma the Magnet Warrior",
        );
        ok(
          duel.query(0, L.MZONE)[gamma.sequence].defense === 2000,
          "cc0cc5d2: Gamma stood at 2000 DEF under the Dial",
        );
      }
    } finally {
      try {
        duel.destroy();
      } catch {}
    }
  } else console.log("SKIP replay checks: flags-20261211 folder not present");
  console.log(`PASS cpu flags dec11: ${checks} checks`);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
}
