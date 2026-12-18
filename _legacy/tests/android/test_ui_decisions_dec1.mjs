// UI decisions from the developer (2026-12-01), in real-core duels where the engine is involved:
// 1. A mandatory effect that makes the player choose cards names its card first (prompt-sources.js forcedSourceRules):
//    an attack target and a card the player chose to activate (Monster Reborn) do not. The Unfriendly Amazon's Standby
//    Phase Tribute did until flag Dec 10 (798d3075): it now asks first (official ruling), and a Yes/No makes it a choice. The client shows the card in the board centre for about a second (selection-feedback.js forcedSourceArt).
// 2. The Battle Phase lock is known to the client (battleLockRules): Great Long Nose's skip, an EFFECT_CANNOT_BP lock,
//    and the first turn; mobile.js says why only when the Battle Phase button is tapped.
// 3. Ghost Destruction's banish has a Random button.
// 4. Stacked cards in the deck editor (Nori, Discord 2026-12-01): pips visible on and off, − with a visible border.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const { MobileDuel, M, R, I, B, L } = await import("./web/duel.js");
const {
  forcedSourceCode,
  battleLockState,
  FORCED_SOURCE_HINT,
  BATTLE_LOCK_HINT,
} = await import("./web/prompt-sources.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(read(p));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  id = (n) => meta.cards.find((c) => c.name === n).id;
const AMAZON = id("The Unfriendly Amazon"),
  OX = id("Battle Ox"),
  GLN = id("Great Long Nose"),
  ELF = id("Mystical Elf"),
  REBORN = id("Monster Reborn");
let checks = 0;
const ok = (v, why) => {
    assert(v, why);
    checks++;
  },
  same = (a, b, why) => {
    assert.deepEqual(a, b, why);
    checks++;
  };
const fill = (...codes) =>
  Array.from({ length: 40 }, (_, n) => codes[n % codes.length]);
// Lua that moves a Deck card to a zone at the first Draw Phase (MoveToField is refused while the script loads).
const put = (code, p = 0, loc = "LOCATION_MZONE") =>
  `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_DRAW) e:SetCountLimit(1) e:SetOperation(function() local c=Duel.GetFirstMatchingCard(Card.IsCode,${p},LOCATION_DECK,0,nil,${code}) if c then ${loc === "LOCATION_GRAVE" ? "Duel.SendtoGrave(c,REASON_RULE)" : `Duel.MoveToField(c,${p},${p},${loc},POS_FACEUP_ATTACK,true)`} end end) Duel.RegisterEffect(e,0) end`;
async function duel({ deck, enemy, lua = "", turns = 3, drive = () => null }) {
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  let s = e.start(deck, enemy, 8000, 8000, 5, 7, [], [], lua);
  for (let i = 0; i < 800 && !s.finished && e.turn <= turns; i++) {
    const m = e.pending;
    if (!m) break;
    const answer = drive(e, m);
    e.visuals.length = 0;
    s = e.respond(answer || e.auto());
  }
  same(e.errors || [], [], "no script errors");
  return e;
}
const forced = (e) => e.visuals.filter((v) => v.kind === "forced-source");

// --- hint encoding ----------------------------------------------------------------------------------------------------
same(
  forcedSourceCode(BigInt(FORCED_SOURCE_HINT + AMAZON)),
  AMAZON,
  "forced source decodes the card",
);
same(forcedSourceCode(1800000005), 0, "relic hints are not forced sources");
same(battleLockState(BATTLE_LOCK_HINT), { kind: null, code: 0 }, "no lock");
same(
  battleLockState(BATTLE_LOCK_HINT + 2 * 1e10 + GLN),
  { kind: "skip", code: GLN },
  "skip lock",
);
same(
  battleLockState(2100000000005),
  null,
  "misprinted-hand hints are something else",
);

// --- 1. The Unfriendly Amazon names itself before its Tribute; an attack target does not ------------------------------
{
  const seen = [];
  await duel({
    deck: fill(AMAZON, OX),
    enemy: fill(OX),
    lua: put(AMAZON) + "\n" + put(OX) + "\n" + put(OX),
    drive(e, m) {
      if (
        m.player === 0 &&
        [M.SELECT_CARD, M.SELECT_TRIBUTE, M.SELECT_YESNO].includes(m.type)
      )
        seen.push({
          phase: e.phase,
          turn: e.turn,
          attack: e.selectionHint === 549,
          cue: forced(e),
          ask: m.type === M.SELECT_YESNO,
        });
      return null;
    },
  });
  const standby = seen.filter((x) => x.phase === 2);
  ok(
    standby.filter((x) => x.ask).length >= 2,
    "Standby Phase: the Amazon asks on turns 1 and 3 (flag Dec 10)",
  );
  for (const x of standby)
    same(x.cue, [], "its Tribute is the player's choice: no forced-source cue");
  for (const x of seen.filter((x) => x.phase !== 2))
    same(x.cue, [], "other choices (attack targets) carry no forced source");
}
// A card the player chose to activate (Monster Reborn's target) is not a mandatory effect.
{
  let asked = 0;
  await duel({
    deck: fill(REBORN, OX),
    enemy: fill(OX),
    turns: 1,
    lua: put(OX, 0, "LOCATION_GRAVE"),
    drive(e, m) {
      if (m.player !== 0) return null;
      if (m.type === M.SELECT_IDLECMD) {
        const at = m.activates.findIndex((c) => c.code === REBORN);
        if (at >= 0 && !asked)
          return {
            type: R.SELECT_IDLECMD,
            action: I.SELECT_ACTIVATE,
            index: at,
          };
        return { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      }
      if (m.type === M.SELECT_CARD) {
        asked++;
        same(
          forced(e),
          [],
          "Monster Reborn's target is the player's own choice",
        );
      }
      return null;
    },
  });
  ok(asked > 0, "Monster Reborn asked for a target");
}

// --- 2. Battle Phase locks -------------------------------------------------------------------------------------------
async function locks(deck, enemy, lua, turns) {
  const out = [];
  await duel({
    deck,
    enemy,
    lua,
    turns,
    drive(e, m) {
      if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
        out.push({
          turn: e.turn,
          to_bp: !!m.to_bp,
          lock: e.battleLock || null,
        });
        return { type: R.SELECT_IDLECMD, action: I.TO_EP, index: null };
      }
      return null;
    },
  });
  return out;
}
{
  const gln = await locks(fill(ELF), fill(GLN), put(GLN, 1), 3);
  same(
    gln.find((x) => x.turn === 1),
    { turn: 1, to_bp: false, lock: null },
    "first turn: no Battle Phase, no card lock",
  );
  same(
    gln.find((x) => x.turn === 3),
    { turn: 3, to_bp: true, lock: { kind: "skip", code: GLN } },
    "Great Long Nose's battle damage skips the next Battle Phase",
  );
  const cannot = `do local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PHASE_START|PHASE_STANDBY) e:SetCondition(function() return Duel.GetTurnCount()==3 end) e:SetOperation(function() local c=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_DECK,0,nil,${OX}) local x=Effect.CreateEffect(c) x:SetType(EFFECT_TYPE_FIELD) x:SetCode(EFFECT_CANNOT_BP) x:SetProperty(EFFECT_FLAG_PLAYER_TARGET) x:SetTargetRange(1,0) x:SetReset(RESET_PHASE|PHASE_END) Duel.RegisterEffect(x,0) end) Duel.RegisterEffect(e,0) end`;
  const lock = await locks(fill(OX), fill(OX), cannot, 5);
  same(
    lock.find((x) => x.turn === 3),
    { turn: 3, to_bp: false, lock: { kind: "cannot", code: OX } },
    "EFFECT_CANNOT_BP names its card",
  );
  same(
    lock.find((x) => x.turn === 5),
    { turn: 5, to_bp: true, lock: null },
    "the lock ends with its turn",
  );
}

// --- client wiring (source checks) ------------------------------------------------------------------------------------
const mobile = read("android/web/mobile.js"),
  css = read("android/web/mobile.css"),
  feedback = read("android/web/selection-feedback.js"),
  engine = read("android/web/engine.js");
ok(
  /loadScript\(this\.h,'utility\.lua'|for\(const name of \['constant\.lua','utility\.lua'\]\)this\.core\.loadScript\(this\.h,name,this\.scripts\[name\]\);this\.core\.loadScript\(this\.h,"shadow-forced-source\.lua"/.test(
    engine,
  ),
  "the forced-source rules load before the cards",
);
ok(
  engine.includes('"shadow-battle-lock.lua",battleLockRules'),
  "the Battle Phase lock watcher loads with the duel",
);
ok(
  /cue\.kind==='forced-source'\)\{if\(cue\.player===0&&cue\.code\)void showForcedSource/.test(
    mobile,
  ),
  "the pop-up never holds up the presentation",
);
ok(
  /duration=1000/.test(feedback) &&
    /className='relic-ask forced-ask'/.test(feedback) &&
    /\.relic-ask\{[^}]*pointer-events:none/.test(css),
  "about a second in the board centre like relic art, no pointer events",
);
ok(
  /if\(!reduced\)el\.animate/.test(feedback),
  "reduced motion shows it without animation",
);
ok(
  /if\(n===8\)battlePhaseNotice\(a\)/.test(mobile),
  "a Battle Phase tap explains a skip",
);
ok(
  /\.phases button\[data-phase="8"\]:disabled[^{]*\{pointer-events:none\}/.test(
    css,
  ),
  "the locked Battle Phase button passes taps to its row",
);
for (const text of [
  "No Battle Phase on the first turn.",
  "The Battle Phase is over for this turn.",
  "You can't enter the Battle Phase right now.",
  ": you can't enter the Battle Phase this turn.",
  ": you skip this Battle Phase.",
])
  ok(mobile.includes(text), "Battle Phase reason: " + text);
ok(
  /RANDOM_PICK_RELICS=new Set\(\['ghost_destruction'\]\)/.test(mobile) &&
    /btn\('Random','random-target'/.test(mobile) &&
    /a==='random-target'\)return randomTarget\(\)/.test(mobile),
  "Ghost Destruction has a Random button",
);

// --- 3. Random picks one valid choice --------------------------------------------------------------------------------
{
  const body = mobile.slice(
    mobile.indexOf("const RANDOM_PICK_RELICS"),
    mobile.indexOf("function selectionControls"),
  );
  const pending = {
    player: 0,
    type: 15,
    relic: "ghost_destruction",
    min: 0,
    max: 1,
    selects: [{}, {}, {}],
  };
  let sent = null;
  const fn = new Function(
    "M",
    "R",
    "engine",
    "respond",
    body + ";return {randomPickAllowed,randomTarget}",
  )({ SELECT_CARD: 15 }, { SELECT_CARD: 5 }, { pending }, (r) => (sent = r));
  ok(fn.randomPickAllowed(pending), "Ghost Destruction prompt offers Random");
  ok(
    !fn.randomPickAllowed({ ...pending, relic: "omni_banishment" }),
    "other relics do not",
  );
  for (let i = 0; i < 20; i++) {
    fn.randomTarget();
    ok(
      sent.type === 5 &&
        sent.indicies.length === 1 &&
        sent.indicies[0] >= 0 &&
        sent.indicies[0] < 3,
      "one valid index",
    );
  }
}

// --- 4. Stacked cards ------------------------------------------------------------------------------------------------
const rule = (sel) =>
  css.match(
    new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{[^}]*\\}"),
  )?.[0] || "";
ok(
  !/border:1px solid transparent/.test(rule(".stack-pips i")),
  "off pips keep a visible ring",
);
ok(/background:[^;]+/.test(rule(".stack-pips i.on")), "on pips are filled");
ok(
  /border:1px solid var\(--ui-accent\)/.test(
    rule(".cardbtn.stacked .stack-minus"),
  ) && /top:3px;right:3px/.test(rule(".cardbtn.stacked .stack-minus")),
  "− top-right with a visible border",
);

// --- i18n --------------------------------------------------------------------------------------------------------------
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const t = json(`data/i18n/ui/${lang}.json`);
  for (const k of [
    "Mandatory effect",
    "Random",
    "Choose one at random",
    "You can't enter the Battle Phase right now.",
    "No Battle Phase on the first turn.",
    "The Battle Phase is over for this turn.",
    "You can only enter the Battle Phase during your turn.",
    "You skip this Battle Phase.",
    "{0}: you can't enter the Battle Phase this turn.",
    "{0}: you skip this Battle Phase.",
  ])
    ok(t[k], lang + " " + k);
}
console.log(`UI decisions Dec 1: ${checks} checks passed`);
