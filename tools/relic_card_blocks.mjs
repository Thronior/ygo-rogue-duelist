// Which card blocks work in a mod relic (mod_relic_blocks.py "c:<key>" blocks; user, Dec 12: "add a lot more blocks to
// the relic maker, reuse a lot of the card blocks that can be reused for it"). A relic has no card of its own and no
// chain, so each card action and condition is played from a relic's global effect in the real duel engine, on a board with
// cards in every zone (randomizer.lua Randomizer.RelicAct / RelicState, the same calls a relic makes), and kept when:
//   - it runs without a script error and leaves the duel playable, and (actions) it ran, changed the board or found
//     nothing to act on here (many act only in some situations);
//   - its text does not speak of a card it would need: "this card", the equipped or attacking monster, the card of an
//     event ("that monster", "the Summoned monster"...), a relic has none of these.
// Writes data/relic-card-blocks.json ({acts, conds}), which mod_relic_blocks.py and the Mod Maker read.
//   runtime/ai/node.exe tools/relic_card_blocks.mjs        (run tools/build_android.py --sync-only first)
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../android/web/src/engine/duel.js";
import { M, L } from "../android/web/src/engine/engine.js";
import { testDuelSetup } from "../android/web/src/mods/mod-test-duel.js";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  WEB = path.join(ROOT, "android/web");
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));

// Every card action (not the always-on ones) and state condition, with values the randomizer would deal.
const DUMP = `import sys,os,json,random
os.chdir(sys.argv[1]);sys.path.insert(0,sys.argv[1]);sys.path.insert(0,sys.argv[1]+'/game')
import game_path;game_path.install()
import randomizer as R
out=[]
for cat in ('acts','conds'):
  for key,meta in sorted(R.CATEGORIES[cat].items()):
    if cat=='acts' and key in R.AURAS:continue
    if cat=='conds' and meta.get('kind')=='event':continue
    fits=meta.get('fits') or ['s_normal']
    try:p=R._roll_block(random.Random(5),cat,key,{'slot':'s_normal' if 's_normal' in fits else sorted(fits)[0]})
    except Exception:p={'k':key}
    text=meta.get('text',meta.get('tclause',''))
    if '{n}' in text and p.get('n') is None:p['n']=1
    if any(x in text for x in ('{name}','{names}','{names_or}')) and not p.get('names'):p.update(names=['Dark Magician'],codes=[46986414],name='Dark Magician',code=46986414)
    q=json.loads(json.dumps(p))
    for f in ('race','exclude_race','tk_race'):
      if isinstance(q.get(f),str):q[f]=R.RACES.get(q[f],0)
    if isinstance(q.get('races'),list):q['race']=sum(R.RACES.get(x,0) for x in q.pop('races'))
    for f in ('attr','tk_attr'):
      if isinstance(q.get(f),str):q[f]=R.ATTRIBUTES.get(q[f],0)
    if isinstance(q.get('attrs'),list):q['attr']=sum(R.ATTRIBUTES.get(x,0) for x in q.pop('attrs'))
    try:words=R._act_text(p,{'slot':'s_normal','name':'X'}) if cat=='acts' else R._piece_text(cat,p,'s_normal')
    except Exception:words=text
    out.append(dict(cat=cat,k=key,lua=R._lua(q),text=(meta.get('tclause','')+' '+words).strip(),raw=meta.get('text',''),target=bool(meta.get('tclause'))))
print(json.dumps(out))`;
const blocks = JSON.parse(
  execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", DUMP, ROOT], {
    encoding: "utf8",
    maxBuffer: 1 << 28,
  })
    .trim()
    .split("\n")
    .pop(),
);

const content = readJson(path.join(WEB, "public", "content.json")),
  cards = [...content.cards, ...(content.tokenCards || [])];
const resources = [
  readJson(path.join(WEB, "public", "engine-data.json")),
  readJson(path.join(WEB, "public", "scripts.json")),
];
// Cards in every zone of both players: hand, monsters (Attack and Defense), Set Spells/Traps, GY, banished, Deck.
const s = testDuelSetup(
  {
    you: {
      hand: [46986414, 55144522, 5318639, 4206964],
      monsters: [89631139, 91152256],
      spells: [44095762],
      gy: [46986414, 70781052],
      banished: [15025844],
      deck: [46986414, 89631139, 55144522, 4206964],
    },
    opponent: {
      hand: [46986414, 55144522, 5318639],
      monsters: [46986414, 40640057],
      monsters_def: [15025844],
      spells: [4206964],
      gy: [89631139],
      banished: [70781052],
    },
  },
  cards,
  7,
);
const relic = (
  b,
) => `if not Randomizer then Duel.LoadScript("randomizer.lua") end
do local done=false local p=${b.lua}
local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD+EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_ADJUST)
e:SetCondition(function() return not done and Duel.GetTurnCount()>=3 and Duel.GetCurrentPhase()==PHASE_MAIN1 end)
e:SetOperation(function(e,tp,eg,ep,ev,re,r,rp) done=true ${
  b.cat === "acts"
    ? 'Debug.Message("PROBE:"..tostring(Randomizer.RelicAct(e,0,eg,ep,ev,re,r,rp,p)))'
    : 'Debug.Message("PROBE:"..tostring(Randomizer.RelicState(e,0,p)))'
} end) Duel.RegisterEffect(e,0) end`;
const board = (e) => {
  const out = [];
  for (const p of [0, 1])
    for (const loc of [
      L.HAND,
      L.MZONE,
      L.SZONE,
      L.GRAVE,
      L.REMOVED,
      L.DECK,
      L.EXTRA,
    ])
      out.push(
        (e.query(p, loc) || [])
          .map((c) =>
            c ? [c.code, c.position, c.attack, c.defense].join(":") : "-",
          )
          .join(","),
      );
  return out.join("|") + "|" + (e.lp || []).join(",");
};
async function play(b) {
  const e = await new MobileDuel(cards).init(resources);
  try {
    let st = e.start(
      s.you.deck.main,
      s.opponent.deck.main,
      8000,
      8000,
      0,
      7,
      s.you.deck.extra,
      s.opponent.deck.extra,
      (b ? relic(b) : "") + "\n" + s.lua,
      0,
    );
    e.replayRecord = null;
    for (
      let i = 0;
      i < 300 &&
      !st.finished &&
      e.pending &&
      !(e.pending.type === M.SELECT_IDLECMD && e.pending.player === 0);
      i++
    )
      st = e.respond(e.auto());
    const msgs = e.errors.map(String);
    return {
      probe: msgs.filter((x) => x.startsWith("PROBE:")).map((x) => x.slice(6)),
      errors: msgs.filter((x) => !x.startsWith("PROBE:") && !/^\d+$/.test(x)),
      board: board(e),
      idle: e.pending?.type === M.SELECT_IDLECMD && !st.finished,
    };
  } catch (error) {
    return { crash: String(error) };
  } finally {
    try {
      e.destroy();
    } catch {}
  }
}
const NEEDS_A_CARD =
  /this (face-up )?card|this monster|equipped|that monster|that card|that target|that attack|that effect|the attacking|attacking monster|attack target|the destroyed|the summoned|battling|the target|it was|the activation|the card that|their effect|negate the|it is destroyed|the drawn|the discarded|that player|the sent|the tributed|instead of that|the excavated|the revealed/i;
const before = await play(null);
const acts = [],
  conds = [],
  dropped = {};
let i = 0;
for (const b of blocks) {
  if (++i % 100 === 0) console.error(i, "/", blocks.length);
  if (NEEDS_A_CARD.test(b.text)) {
    dropped[b.k] = "needs a card";
    continue;
  }
  if (!b.text.trim()) {
    dropped[b.k] = "no text";
    continue;
  }
  // The words the Mod Maker shows (the block's own text): an action with no target of its own that speaks of "it",
  // "those monsters", "this effect", the card's activator... acts on a card a relic does not have (user, Dec 12: "make
  // sure that the blocks make sense with where they are").
  if (
    !b.target &&
    /\b(it|its|those|them|they|their)\b/i.test(b.raw) &&
    b.cat === "acts" &&
    !/\b(your opponent|each player)\b[^;]*\b(their|they)\b/i.test(b.raw)
  ) {
    dropped[b.k] = "needs a card";
    continue;
  }
  if (
    /this effect|the player who|that player|Normal Spell Card's|your other|Spell Counter|as your own card|this turn's|the same number|the activat|the chain|you took|battle damage you|was destroyed|were destroyed/i.test(
      b.raw,
    )
  ) {
    dropped[b.k] = "needs a card";
    continue;
  }
  // Actions on the card of an event ("the drawn card", "the equipped monster") whose text does not say so.
  if (
    b.cat === "acts" &&
    /event|drawn|equipped|this_battle|negator|destroyed_mon|special_summoned$/.test(
      b.k,
    )
  ) {
    dropped[b.k] = "needs a card";
    continue;
  }
  const r = await play(b);
  if (r.crash || r.errors.length || !r.idle) {
    dropped[b.k] = r.crash || r.errors.at(-1) || "the duel stopped";
    continue;
  }
  if (b.cat === "conds") {
    if (["true", "false"].includes(r.probe[0])) conds.push(b.k);
    else dropped[b.k] = "no answer";
    continue;
  }
  // "false": the action found nothing to act on (no target, check failed); kept unless it never could here.
  if (!r.probe.length) {
    dropped[b.k] = "did not run";
    continue;
  }
  if (
    r.probe[0] === "false" &&
    r.board === before.board &&
    /^(?:cannot|can only|must|it can|you can only)/i.test(b.text)
  ) {
    dropped[b.k] = "a rule of a card";
    continue;
  }
  acts.push(b.k);
}
const out = {
  note: "Card blocks that work in mod relics (tools/relic_card_blocks.mjs). Do not edit by hand.",
  acts: acts.sort(),
  conds: conds.sort(),
};
fs.writeFileSync(
  path.join(ROOT, "data/relic-card-blocks.json"),
  JSON.stringify(out, null, 1) + "\n",
);
fs.writeFileSync(
  path.join(os.tmpdir(), "relic-card-blocks-dropped.json"),
  JSON.stringify(dropped, null, 1),
);
console.log(
  `${acts.length} actions and ${conds.length} conditions work in relics; ${Object.keys(dropped).length} left out (${path.join(os.tmpdir(), "relic-card-blocks-dropped.json")}).`,
);
