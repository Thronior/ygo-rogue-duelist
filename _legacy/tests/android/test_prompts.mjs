import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel, M, R, I, L } from "./web/duel.js";
const read = (n) =>
  JSON.parse(fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)));
const meta = read("content"),
  resources = [read("engine-data"), read("scripts")],
  id = (n) => {
    const c = meta.cards.find((c) => c.name === n);
    assert(c, n);
    return c.id;
  };
async function ritual(monster, spell) {
  const e = await new MobileDuel(meta.cards).init(resources);
  let sums = 0,
    started = false;
  try {
    let s = e.start(
      Array.from({ length: 15 }, () => [
        id(monster),
        id(spell),
        id("Battle Ox"),
        id("Battle Ox"),
      ]).flat(),
      Array(30).fill(id("Petit Dragon")),
      8000,
      8000,
      20,
      91,
    );
    for (let step = 0; step < 200 && !s.finished; step++) {
      if (s.players[0].monsters.some((c) => c?.code === id(monster))) {
        assert.equal(e.errors.length, 0);
        console.log("PASS ritual", monster, "material prompts", sums);
        return;
      }
      const m = e.pending;
      let r;
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
        const i = m.activates.findIndex((c) => c.code === id(spell));
        assert(i >= 0 || started, "Ritual spell must be available");
        if (i >= 0 && !started) {
          started = true;
          r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: i };
        } else r = e.auto();
      } else if (m.type === M.SELECT_SUM) {
        sums++;
        assert(m.selects.length > 0, "Material candidates decoded");
        r = { type: R.SELECT_SUM, indicies: e.sumSelection(m) };
        assert(e.sumValid(m, r.indicies));
      } else if (m.type === M.SELECT_UNSELECT_CARD)
        r = { type: R.SELECT_UNSELECT_CARD, index: m.can_finish ? null : 0 };
      else if (m.type === M.SELECT_CHAIN)
        r = { type: R.SELECT_CHAIN, index: m.forced ? 0 : null };
      else r = e.auto();
      s = e.respond(r);
    }
    throw Error(
      "Ritual did not finish: " +
        JSON.stringify(e.pending, (_, v) =>
          typeof v === "bigint" ? String(v) : v,
        ),
    );
  } finally {
    e.destroy();
  }
}
await ritual("Relinquished", "Black Illusion Ritual");
await ritual("Black Luster Soldier", "Black Luster Ritual");
await ritual("Dark Master - Zorc", "Contract with the Dark Master");
const e = await new MobileDuel(meta.cards).init(resources);
try {
  let s = e.start(
    Array.from({ length: 20 }, () => [
      id("Convulsion of Nature"),
      id("Battle Ox"),
      id("Battle Ox"),
    ]).flat(),
    Array(30).fill(id("Petit Dragon")),
    8000,
    8000,
    15,
    45,
  );
  let started = false;
  for (let i = 0; i < 80; i++) {
    if (e.deckReversed) {
      assert(s.players.every((p) => p.deckTop));
      console.log("PASS Convulsion of Nature reveals both top cards");
      break;
    }
    const m = e.pending;
    let r;
    if (m.type === M.SELECT_IDLECMD && m.player === 0 && !started) {
      const index = m.activates.findIndex(
        (c) => c.code === id("Convulsion of Nature"),
      );
      assert(index >= 0);
      r = { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index };
      started = true;
    } else if (m.type === M.SELECT_CHAIN)
      r = { type: R.SELECT_CHAIN, index: null };
    else r = e.auto();
    s = e.respond(r);
  }
  assert(e.deckReversed);
  assert.equal(e.errors.length, 0);
} finally {
  e.destroy();
}
const idTime = id("Time Wizard");
const coin = await new MobileDuel(meta.cards).init(resources);
try {
  let s = coin.start(
    Array(40).fill(idTime),
    Array(30).fill(id("Petit Dragon")),
    8000,
    8000,
    5,
    3,
  );
  let seen = false;
  for (let i = 0; i < 60 && !s.finished; i++) {
    if (coin.visuals.some((v) => v.kind === "coin")) {
      seen = true;
      break;
    }
    const m = coin.pending;
    let r;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      const a = m.activates.findIndex((c) => c.code === idTime);
      r =
        a >= 0
          ? { type: R.SELECT_IDLECMD, action: I.SELECT_ACTIVATE, index: a }
          : m.summons.length
            ? { type: R.SELECT_IDLECMD, action: I.SELECT_SUMMON, index: 0 }
            : coin.auto();
    } else if (m.type === M.SELECT_CHAIN)
      r = { type: R.SELECT_CHAIN, index: null };
    else r = coin.auto();
    s = coin.respond(r);
  }
  assert(seen, "Time Wizard must emit coin results");
  assert.equal(coin.errors.length, 0);
  console.log("PASS Time Wizard actual coin result cue");
} finally {
  coin.destroy();
}
const special = await new MobileDuel(meta.cards).init(resources);
try {
  const setup = `local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PREDRAW) e:SetCountLimit(1) e:SetOperation(function() local c=Duel.CreateToken(0,${id("Molten Zombie")}) Duel.SendtoGrave(c,REASON_EFFECT) end) Duel.RegisterEffect(e,0)`;
  let s = special.start(
    Array(40).fill(id("Spirit of Flames")),
    Array(30).fill(id("Petit Dragon")),
    8000,
    8000,
    5,
    3,
    [],
    [],
    setup,
  );
  let seen = false;
  for (let i = 0; i < 80 && !s.finished; i++) {
    if (s.players[0].monsters.some((c) => c?.code === id("Spirit of Flames"))) {
      seen = true;
      break;
    }
    const m = special.pending;
    let r;
    if (m.type === M.SELECT_IDLECMD && m.player === 0) {
      const a = m.special_summons.findIndex(
        (c) => c.code === id("Spirit of Flames"),
      );
      assert(a >= 0);
      r = { type: R.SELECT_IDLECMD, action: I.SELECT_SPECIAL_SUMMON, index: a };
    } else if (m.type === M.SELECT_UNSELECT_CARD) {
      assert.equal(special.materialSubject, id("Spirit of Flames"));
      r = { type: R.SELECT_UNSELECT_CARD, index: m.can_finish ? null : 0 };
    } else if (m.type === M.SELECT_CHAIN)
      r = { type: R.SELECT_CHAIN, index: null };
    else r = special.auto();
    s = special.respond(r);
  }
  assert(seen);
  assert.equal(special.errors.length, 0);
  console.log("PASS Spirit of Flames graveyard material and summon subject");
} finally {
  special.destroy();
}
