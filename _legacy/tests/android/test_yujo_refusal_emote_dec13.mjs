// Yu-Jo Friendship (the user, 2026-12-13: "make the cpu play the eggplant emote if the player denies yu-jo friendship").
// The CPU's Yu-Jo asks the player SelectOption(Stringid(id,0) shake hands, Stringid(id,1) refuse); mobile.js shows the
// CPU's eggplant when the player picks the refusal. Checks the two option ids map to those strings and that the hook
// matches only a refusal by the player.
//   runtime/ai/node.exe android/test_yujo_refusal_emote_dec13.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { MobileDuel, M } from "./web/duel.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) =>
    JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json");
const e = new MobileDuel([...meta.cards, ...(meta.tokenCards || [])]);
e.data = data;
const ID = 81332143,
  shake = ID * 16,
  refuse = ID * 16 + 1;
const lua = fs.readFileSync(
  root + "third_party/CardScripts/official/c81332143.lua",
  "utf8",
);
assert.match(
  lua,
  /Duel\.SelectOption\(1-tp,aux\.Stringid\(id,0\),aux\.Stringid\(id,1\)\)/,
  "Yu-Jo still asks the opponent shake (0) or refuse (1)",
);
const text = (v) => String(e.description(v) || "");
console.log("option 0:", text(shake), "| option 1:", text(refuse));
assert.notEqual(
  text(shake),
  text(refuse),
  "the two Yu-Jo options have their own strings",
);
const src = fs.readFileSync(root + "android/web/mobile.js", "utf8");
const def = /const YUJO_REFUSE=([^;]+);\s*const refusedYujo=([^;]+);/.exec(src);
assert(def, "mobile.js has the Yu-Jo refusal hook");
const refusedYujo = new Function(
  "M",
  `const YUJO_REFUSE=${def[1]};return ${def[2]}`,
)(M);
const ask = (player, options) => ({ type: M.SELECT_OPTION, player, options });
assert.equal(
  refusedYujo(ask(0, [shake, refuse]), { index: 1 }),
  true,
  "the player refusing the CPU's handshake",
);
assert.equal(
  refusedYujo(ask(0, [shake, refuse]), { index: 0 }),
  false,
  "shaking hands is not a refusal",
);
assert.equal(
  refusedYujo(ask(1, [shake, refuse]), { index: 1 }),
  false,
  "the CPU refusing the player's Yu-Jo is not this",
);
assert.equal(
  refusedYujo(ask(0, [60, 61]), { index: 1 }),
  false,
  "other option prompts (a coin call) are not this",
);
assert.match(
  src,
  /const yujoRefused=refusedYujo\(engine\.pending,response\);snapshot=engine\.respond\(response\);[^;]*;if\(yujoRefused\)showDuelEmote\('🍆',false\);/,
  "the eggplant plays as the CPU's emote right after the answer",
);
console.log("PASS Yu-Jo refusal eggplant emote: 6 checks");
