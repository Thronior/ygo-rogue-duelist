// Nov 28 game-logic fixes, in the real engine and client modules:
// 1. Thousand Energy (Badaaron on Discord): a boosted Level 2 Normal Monster that can't be destroyed loses the +1000 at
//    the End Phase instead of keeping it forever. The same for the randomizer's Thousand Energy block.
// 2. Final Message (fused relic, reworked by the dev): Destiny Board goes from the Deck to the hand; Destiny Board and
//    Spirit Messages can't be targeted, but card effects can destroy them again.
// 3. A Dueling Engine's victory deck window can be refreshed (Tag view updates called refresh() on it and threw).
// 4. Cloud save: typing this device's own code before its first upload explains that instead of "No cloud save matches".
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const { MobileDuel, M, R, I, L } = await import("./web/duel.js");
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const relicScript = (artifacts) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.script(json.loads(sys.argv[1]),telemetry=False))",
      JSON.stringify({
        artifacts,
        curses: [],
        round: 1,
        character: 0,
        lp: 8000,
        challenge_level: 0,
      }),
    ],
    { cwd: root, encoding: "utf8" },
  );
let checks = 0;

// 1. Thousand Energy, in the shipped scripts and the randomizer block.
const ENERGY = 5703682,
  FLOWER = 40387124,
  FILLER = 89631139;
assert.match(
  scripts["c5703682.lua"],
  /RESETS_STANDARD\|RESET_PHASE\|PHASE_END/,
  "scripts.json carries the fixed Thousand Energy",
);
checks++;
const block = scripts["randomizer.lua"].slice(
  scripts["randomizer.lua"].indexOf("R.Act.thousand_energy"),
);
for (const n of [1, 2])
  assert.ok(
    block
      .slice(0, 2500)
      .includes(
        `RESETS_STANDARD|RESET_PHASE|PHASE_END) tc:RegisterEffect(e${n})`,
      ),
    "the randomizer Thousand Energy ends its boost too",
  );
checks++;
{
  const e = await new MobileDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  // A face-up Level 2 Normal Monster that card effects can't destroy (as with Tenacity of the Weak), and Thousand Energy.
  const setup = `
local m=Debug.AddCard(${FLOWER},0,0,LOCATION_MZONE,2,POS_FACEUP_ATTACK)
local x=Effect.CreateEffect(m) x:SetType(EFFECT_TYPE_SINGLE) x:SetCode(EFFECT_INDESTRUCTABLE_EFFECT) x:SetValue(1) m:RegisterEffect(x)
Debug.AddCard(${ENERGY},0,0,LOCATION_HAND,0,POS_FACEDOWN)
`;
  let s = e.start(
    Array(40).fill(FILLER),
    Array(40).fill(FILLER),
    8000,
    8000,
    5,
    7,
    [],
    [],
    relicScript([]) + setup,
    5,
    null,
    null,
  );
  let activated = false,
    boosted = null,
    turn = null;
  for (
    let i = 0;
    i < 600 && !s.finished && (turn === null || e.turn === turn);
    i++
  ) {
    const m = e.pending;
    if (!m) break;
    if (m.player === 0 && m.type === M.SELECT_IDLECMD) {
      const k = (m.activates || []).findIndex((c) => c.code === ENERGY);
      if (!activated && k >= 0) {
        activated = true;
        turn = e.turn;
        s = e.respond({
          type: R.SELECT_IDLECMD,
          action: I.SELECT_ACTIVATE,
          index: k,
        });
        continue;
      }
      if (activated && boosted === null) {
        e.core.loadScript(
          e.h,
          "probe-boost.lua",
          `local c=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_MZONE,0,nil,${FLOWER}) Debug.Message('boost='..c:GetAttack())`,
        );
        boosted = e.errors.find((x) => /^boost=/.test(x)) || "none";
      }
      s = e.respond({ type: R.SELECT_IDLECMD, action: I.TO_EP, index: null });
      continue;
    }
    if (m.player === 0 && m.type === M.SELECT_BATTLECMD) {
      s = e.respond({ type: R.SELECT_BATTLECMD, action: 3, index: null });
      continue;
    }
    s = e.respond(e.auto());
  }
  assert.ok(activated, "Thousand Energy was activated");
  checks++;
  assert.equal(boosted, "boost=1750", "the boost applies during the turn");
  checks++;
  e.core.loadScript(
    e.h,
    "probe-after.lua",
    `local c=Duel.GetFirstMatchingCard(Card.IsCode,0,LOCATION_MZONE,0,nil,${FLOWER}) Debug.Message('after='..(c and c:GetAttack()..'/'..c:GetDefense() or 'gone'))`,
  );
  const after = e.errors.find((x) => /^after=/.test(x));
  assert.equal(
    after,
    "after=750/" + meta.cards.find((c) => c.id === FLOWER).defense,
    "the monster survived and its ATK/DEF are back after the End Phase",
  );
  checks++;
  e.destroy();
}

// 2. Final Message: hand, not field; untargetable but destructible.
{
  const BOARD = 94212438;
  const e = await new MobileDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  // Destiny Board at the bottom-most position of a 40-card deck still reaches the hand.
  let s = e.start(
    [...Array(39).fill(FILLER), BOARD],
    Array(40).fill(FILLER),
    8000,
    8000,
    5,
    7,
    [],
    [],
    relicScript(["final_message"]),
    5,
    null,
    null,
  );
  for (let i = 0; i < 60 && !s.finished; i++) {
    const m = e.pending;
    if (!m || (m.player === 0 && m.type === M.SELECT_IDLECMD)) break;
    s = e.respond(e.auto());
  }
  assert.ok(
    e
      .query(0, L.HAND)
      .filter(Boolean)
      .some((c) => c.code === BOARD),
    "Destiny Board is in the hand",
  );
  checks++;
  assert.ok(
    !e
      .query(0, L.SZONE)
      .filter(Boolean)
      .some((c) => c.code === BOARD),
    "and not placed on the field",
  );
  checks++;
  e.core.loadScript(
    e.h,
    "probe-fm.lua",
    `local b=Debug.AddCard(${BOARD},0,0,LOCATION_SZONE,1,POS_FACEUP) local m=Debug.AddCard(31893528,0,0,LOCATION_SZONE,3,POS_FACEDOWN)
Debug.Message('fm='..tostring(b:IsHasEffect(EFFECT_CANNOT_BE_EFFECT_TARGET)~=nil)..','..tostring(m:IsHasEffect(EFFECT_CANNOT_BE_EFFECT_TARGET)~=nil)..','..tostring(b:IsHasEffect(EFFECT_INDESTRUCTABLE_EFFECT)~=nil)..','..tostring(m:IsHasEffect(EFFECT_INDESTRUCTABLE_EFFECT)~=nil))`,
  );
  assert.ok(
    e.errors.includes("fm=true,true,false,false"),
    e.errors.join(" | "),
  );
  checks++;
  e.destroy();
}

// 3. The deck reward window has refresh() like the card reward window.
{
  const source = fs.readFileSync(
    root + "android/web/engine-rewards.js",
    "utf8",
  );
  assert.match(
    source,
    /refresh\(\)\{[^}]*controller\.refresh\(\)/,
    "mountDeckRewards returns refresh()",
  );
  checks++;
  const mobile = fs.readFileSync(root + "android/web/mobile.js", "utf8");
  assert.match(
    mobile,
    /rewardPresentation\?\.refresh\(\)/,
    "Tag view updates refresh the open reward window",
  );
  checks++;
}

// 4. Cloud save, own code before the first upload.
{
  globalThis.window ??= { addEventListener() {} };
  globalThis.document ??= { hidden: false, addEventListener() {} };
  globalThis.location ??= {
    hostname: "example.com",
    href: "https://example.com/",
  };
  globalThis.localStorage ??= {
    getItem: () => null,
    setItem() {},
    removeItem() {},
  };
  const { createBackupClient, NOT_UPLOADED } =
    await import("./web/device-backup.js");
  const values = new Map(),
    storage = {
      getItem: (k) => (values.has(k) ? values.get(k) : null),
      setItem: (k, v) => values.set(k, String(v)),
      removeItem: (k) => values.delete(k),
    };
  const request = async (url) =>
    String(url).endsWith("multiplayer-config.json")
      ? {
          ok: true,
          json: async () => ({ signalingUrl: "https://worker.test" }),
        }
      : {
          ok: false,
          status: 404,
          json: async () => ({ error: "No cloud save matches this code." }),
        };
  const client = createBackupClient({
    storage,
    request,
    enabled: true,
    setTimer: () => 1,
    clearTimer: () => {},
  });
  const own = client.setEnabled(true);
  await assert.rejects(client.fetchSave(own), { message: NOT_UPLOADED });
  checks++;
  await assert.rejects(client.fetchSave("K7QXM-4TB9R"), {
    message: "No cloud save matches this code. Check it and try again.",
  });
  checks++;
}
console.log(
  `PASS Nov 28 logic: Thousand Energy ends at the End Phase, Final Message hand/untargetable, deck rewards refresh, cloud save own code (${checks} checks)`,
);
