// Behaviour flags and Discord CPU reports of 2026-11-28 (build 0.2.47). Replayed flags are skipped when the review folder
// is not on this machine; the Discord items run as engine duels with a Debug field.
// 103f01b2: Swarm of Locusts turned itself face-down in Main Phase 1 although its 1000 ATK direct attack was lethal.
// 14bf6880: Book of Moon was chained on the CPU's own Enemy Controller, both aimed at the same attacker.
// 362c3306: Ookazi healed the player 800 under Effect Reverser (jerichoholic on Discord: the shadow relic Reversed Remedy).
// e12df582: Fairy Box was activated against an attacker that the Sakuretsu Armor beside it destroyed.
// b715d560: Aqua Chorus boosted only the player's two X-Head Cannons.
// e6dec4c5: Mystical Space Typhoon on The Seal of Orichalcos while a Trap Hole was Set (fixed on Nov 27; kept here).
// Discord: Metalmorph into a face-down Blast Sphere, Scapegoat chained to Torrential Tribute, Snipe Hunter at a monster that
// Tenacity of the Weak keeps on the field, Poison Fangs never activated.
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  cards = [...meta.cards, ...(meta.tokenCards || [])];
const duel = await new MobileDuel(cards).init([
  json("android/web/engine-data.json"),
  json("android/web/scripts.json"),
]);
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const label = (c) =>
  c
    ? `${duel.name(c.code) || "Set card"}@${c.controller}/${c.location}/${c.sequence}`
    : "-";

// --- Replayed flags ---
const folder = "D:/Codex Exports/Replay exports/2026-11-28-review-1/replays/";
const replays = fs.existsSync(folder);
if (replays) {
  const file = (prefix) =>
    fs.readdirSync(folder).find((f) => f.startsWith(prefix));
  // Plays the recorded answers up to `step`; returns the prompt there and today's CPU answer.
  const answerAt = (prefix, step) => {
    const rec = parse(
      gunzipSync(fs.readFileSync(folder + file(prefix))).toString(),
    );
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
      if (i === step) {
        assert.equal(m.player, 1, "the CPU answers this prompt");
        return { prompt: m, answer: duel.auto() };
      }
      duel.respond(r);
    }
    throw Error(`step ${step} not reached`);
  };
  const chosen = ({ prompt, answer }) =>
    answer.index == null
      ? null
      : duel.name(
          prompt.selects?.[answer.index]?.code ??
            prompt.activates?.[answer.index]?.code,
        );

  // 103f01b2 step 113: Swarm of Locusts just Normal Summoned, Insect Princess 1900 and Ultimate Insect LV5 2300 beside it,
  // an empty field across at 5100 LP. The turn face-down waits; the attack is lethal.
  const locusts = answerAt("103f01b2", 113);
  ok(
    locusts.prompt.type === M.SELECT_CHAIN &&
      locusts.prompt.selects.some(
        (c) => duel.name(c.code) === "Swarm of Locusts",
      ),
    "the turn face-down is offered",
  );
  ok(
    chosen(locusts) !== "Swarm of Locusts",
    `Swarm of Locusts stays face-up to attack (answer ${JSON.stringify(locusts.answer)})`,
  );

  // 14bf6880 step 65: Enemy Controller (position change on Dark Magician Girl) is on the chain; Book of Moon and Negate
  // Attack are offered. Neither is added: the attack is answered.
  const moon = answerAt("14bf6880", 65);
  ok(
    moon.prompt.selects.some((c) => duel.name(c.code) === "Book of Moon"),
    "Book of Moon is offered",
  );
  ok(
    chosen(moon) == null,
    `nothing is chained on our own Enemy Controller (picked ${chosen(moon)})`,
  );
  // One step earlier, with nothing on the chain yet, one card still answers the attack.
  const first = chosen(answerAt("14bf6880", 61));
  ok(
    ["Enemy Controller", "Book of Moon"].includes(first),
    `one card still stops Dark Magician Girl (picked ${first})`,
  );

  // 362c3306 step 94: Effect Reverser (Challenge Level 0) turns Ookazi's 800 damage into 800 LP for the player.
  const ookazi = answerAt("362c3306", 94);
  ok(
    ookazi.prompt.activates.some((c) => duel.name(c.code) === "Ookazi"),
    "Ookazi is offered",
  );
  ok(
    chosen(ookazi) !== "Ookazi",
    `Ookazi is not cast while it would heal (answer ${JSON.stringify(ookazi.answer)})`,
  );

  // e12df582 step 132: Cliff the Trap Remover attacks the Set Needle Worm; Sakuretsu Armor and Fairy Box are offered.
  const box = answerAt("e12df582", 132);
  ok(
    chosen(box) === "Sakuretsu Armor",
    `Sakuretsu Armor answers the attack alone (picked ${chosen(box)})`,
  );

  // b715d560 step 102 (build 0.2.41, the rule is unchanged since): their two X-Head Cannons share a name, we have no monster.
  const chorus = answerAt("b715d560", 102);
  ok(
    chorus.prompt.selects.some((c) => duel.name(c.code) === "Aqua Chorus") &&
      chosen(chorus) == null,
    "Aqua Chorus is not flipped to boost only their monsters",
  );

  // e6dec4c5 step 8: Mystical Space Typhoon's target between the Set Trap Hole and the face-up Seal of Orichalcos.
  const typhoon = answerAt("e6dec4c5", 8);
  ok(
    duel.name(typhoon.prompt.selects[typhoon.answer.indicies[0]].code) ===
      "Trap Hole",
    `Typhoon takes the Trap Hole (picked ${label(typhoon.prompt.selects[typhoon.answer.indicies[0]])})`,
  );
} else console.log("SKIP replayed flags nov28: review folder not present");

// --- Engine duels (Discord items) ---
const id = (n) => {
  const c = cards.find((c) => c.name === n);
  assert(c, n);
  return c.id;
};
const add = (n, p, loc, pos, seq = 0) =>
  `Debug.AddCard(${id(n)},${p},${p},LOCATION_${loc},${seq},POS_${pos})\n`;
const field = (body, lp, ai) => {
  let s =
    (ai ? `-- SHADOW_RUN_AI ${JSON.stringify(ai)}\n` : "") +
    `Debug.ReloadFieldBegin(DUEL_MODE_MR1,1)\nDebug.SetPlayerInfo(0,${lp[0]},0,0)\nDebug.SetPlayerInfo(1,${lp[1]},0,0)\n` +
    body;
  for (const p of [0, 1])
    for (let i = 0; i < 10; i++) s += add("Kuriboh", p, "DECK", "FACEDOWN");
  return s + "Debug.ReloadFieldEnd()\n";
};
const pass = (m) =>
  m.type === M.SELECT_IDLECMD
    ? { type: 1, action: 7, index: null }
    : m.type === M.SELECT_CHAIN
      ? { type: 8, index: null }
      : m.type === M.SELECT_BATTLECMD
        ? { type: 0, action: 3, index: null }
        : duel.auto();
// player(m): the player's answer (null passes). cpu(m): the CPU's answer (null asks the CPU policy). stop(m): return this prompt.
function play(
  body,
  {
    lp = [8000, 8000],
    turns = 3,
    ai = null,
    player = null,
    cpu = null,
    stop = null,
  } = {},
) {
  duel.start([], [], lp[0], lp[1], 0, 7, [], [], field(body, lp, ai), 0);
  duel.core.startDuel(duel.h);
  duel.advance();
  const did = [];
  const seen = duel.onMessage.bind(duel);
  duel.onMessage = (m) => {
    if (m.type === M.CHAINING) did.push(["chain", duel.name(m.code)]);
    return seen(m);
  };
  try {
    for (
      let n = 0;
      n < 400 && duel.pending && !duel.finished && duel.turn < turns;
      n++
    ) {
      const m = duel.pending;
      if (stop?.(m)) return { did, stopped: m };
      if (m.player === 0) {
        duel.respond(player?.(m) ?? pass(m));
        continue;
      }
      duel.respond(cpu?.(m) ?? duel.auto(m));
    }
  } finally {
    duel.onMessage = seen;
  }
  return {
    did,
    chained: (n) => did.some((x) => x[0] === "chain" && x[1] === n),
  };
}
const remedy = { activeRelics: [["cursed_reversed_remedy"], []] };

// Burn under the player's shadow relic Reversed Remedy (jerichoholic): Ookazi and Hinotama stay in hand; with no relic they go.
{
  const body =
    add("Ookazi", 1, "HAND", "FACEDOWN") +
    add("Hinotama", 1, "HAND", "FACEDOWN");
  const plain = play(body, { lp: [8000, 8000] });
  ok(
    plain.chained("Ookazi") && plain.chained("Hinotama"),
    "with no reversal the CPU burns",
  );
  const reversed = play(body, { lp: [8000, 8000], ai: remedy });
  ok(
    !reversed.chained("Ookazi") && !reversed.chained("Hinotama"),
    "under Reversed Remedy no burn spell is cast",
  );
}

// Snipe Hunter at a Level 3 Normal Monster that Tenacity of the Weak keeps on the field (Badaaron).
{
  const body =
    add("Snipe Hunter", 1, "MZONE", "FACEUP_ATTACK", 2) +
    add("Kuriboh", 1, "HAND", "FACEDOWN") +
    add("Kuriboh", 1, "HAND", "FACEDOWN") +
    add("Mad Lobster", 0, "MZONE", "FACEUP_ATTACK", 2);
  const plain = play(body);
  ok(
    plain.chained("Snipe Hunter"),
    "Snipe Hunter shoots at Mad Lobster with no relic",
  );
  const tenacity = play(body, {
    ai: { activeRelics: [["tenacity_of_the_weak"], []] },
  });
  ok(
    !tenacity.chained("Snipe Hunter"),
    "under Tenacity of the Weak Snipe Hunter keeps its discards",
  );
}

// Scapegoat in answer to the player's Torrential Tribute (nayeemhi): the Tokens would go with the wipe.
{
  const body =
    add("Scapegoat", 1, "SZONE", "FACEDOWN", 2) +
    add("Torrential Tribute", 0, "SZONE", "FACEDOWN", 2) +
    add("Sonic Duck", 0, "HAND", "FACEDOWN");
  const player = (m) => {
    if (m.type === M.SELECT_IDLECMD && m.summons?.length)
      return {
        type: 1,
        action: 0,
        index: m.summons.findIndex((c) => duel.name(c.code) === "Sonic Duck"),
      };
    if (m.type === M.SELECT_CHAIN) {
      const i = m.selects.findIndex(
        (c) => duel.name(c.code) === "Torrential Tribute",
      );
      if (i >= 0) return { type: 8, index: i };
    }
    return null;
  };
  const at = play(body, {
    turns: 2,
    player,
    stop: (m) =>
      m.player === 1 &&
      m.type === M.SELECT_CHAIN &&
      (duel.activeChain || []).some(
        (l) => duel.name(l.code) === "Torrential Tribute",
      ) &&
      m.selects.some((c) => duel.name(c.code) === "Scapegoat"),
  });
  ok(
    at.stopped,
    "the CPU gets a chain window with Torrential Tribute on the chain",
  );
  ok(
    duel.auto().index == null,
    "Scapegoat waits for Torrential Tribute to resolve",
  );
  // The same window with the wipe off the chain: Scapegoat answers the 1700 ATK Sonic Duck.
  const chain = duel.activeChain;
  duel.activeChain = [];
  const control = duel.auto();
  duel.activeChain = chain;
  ok(
    control.index != null &&
      duel.name(at.stopped.selects[control.index].code) === "Scapegoat",
    "with no wipe on the chain Scapegoat is used",
  );
}

// Metalmorph on an attacker into a face-down Blast Sphere (nayeemhi): the Sphere equips itself before damage calculation.
{
  const body =
    add("The Judgement Hand", 1, "MZONE", "FACEUP_ATTACK", 2) +
    add("Metalmorph", 1, "SZONE", "FACEDOWN", 2) +
    add("Blast Sphere", 0, "MZONE", "FACEDOWN_DEFENSE", 2);
  // The CPU's attack is scripted: The Judgement Hand into the Set monster.
  const cpu = (m) =>
    m.type === M.SELECT_BATTLECMD && m.attacks?.length
      ? { type: 0, action: 1, index: 0 }
      : m.type === M.SELECT_IDLECMD && m.to_bp
        ? { type: 1, action: 6, index: null }
        : null;
  const offered = [];
  play(body, {
    cpu: (m) => {
      if (
        m.type === M.SELECT_CHAIN &&
        m.selects.some((c) => duel.name(c.code) === "Metalmorph") &&
        duel.inDamageStep
      )
        offered.push(duel.auto().index);
      return cpu(m);
    },
  });
  ok(offered.length > 0, "Metalmorph is offered in the Damage Step");
  ok(
    offered.every((i) => i == null),
    "Metalmorph is never spent on the battle with Blast Sphere",
  );
}

// Poison Fangs with a Beast on the field (MAGIKYLE): activated in Main Phase 1.
{
  const fangs = play(
    add("Alligator's Sword", 1, "MZONE", "FACEUP_ATTACK", 2) +
      add("Poison Fangs", 1, "HAND", "FACEDOWN"),
  );
  ok(fangs.chained("Poison Fangs"), "Poison Fangs is activated beside a Beast");
  const none = play(
    add("Mad Lobster", 1, "MZONE", "FACEUP_ATTACK", 2) +
      add("Poison Fangs", 1, "HAND", "FACEDOWN"),
  );
  ok(!none.chained("Poison Fangs"), "with no Beast it stays in hand");
}
console.log(
  `PASS cpu flags nov28 (${checks} checks): Locusts attack before turning face-down, no Book of Moon on our Enemy Controller, no burn that heals, Sakuretsu before Fairy Box, Typhoon skips the Seal, Aqua Chorus only for our twins, Tenacity of the Weak seen by Snipe Hunter, Scapegoat after Torrential, no Metalmorph into Blast Sphere, Poison Fangs`,
);
