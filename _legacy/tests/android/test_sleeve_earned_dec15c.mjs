// itch Dec 15 (gab093lligth): "it would be nice to also know how you got one" (a card sleeve). The user: "I thought i
// already made it so that long pressing also shows it again in the cosmetics but i must have accidentally skipped it".
// The Dec 10 work for it was never committed. An unlocked sleeve in the picker (Cosmetics and Settings) now carries
// data-sleeve-earned, and a right-click or a long press (Android sends it as contextmenu) shows what earned it; a tap still
// picks it, a locked sleeve still says how to unlock it, and "Standard" has nothing to say.
//   runtime/ai/node.exe android/test_sleeve_earned_dec15c.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(HERE, "web/mobile.js"), "utf8");
const option = src.match(
  /const option=\(key,src,name,ok,checked,tier=''\)=>`[^\n]*`;/,
)?.[0];
assert.ok(option, "the sleeve option markup");
assert.match(
  option,
  /ok\?\(key===-1\?'':` data-sleeve-earned="\$\{esc\(String\(key\)\)\}"`\):` data-sleeve-locked=/,
  "unlocked sleeves (not Standard) carry data-sleeve-earned",
);
const handler = src.match(
  /document\.addEventListener\('contextmenu',e=>\{const earned=e\.target\.closest\?\.\('\[data-sleeve-earned\]'\)[^\n]*/,
)?.[0];
assert.ok(
  handler,
  "a contextmenu (right-click / long press) handler for earned sleeves",
);
assert.match(
  handler,
  /e\.preventDefault\(\)/,
  "no browser menu over the sleeve",
);
assert.match(
  handler,
  /sleeveCondition\(content,key\)/,
  "it shows the unlock condition",
);
assert.match(handler, /tr\('Earned'\)/);
assert.match(
  src,
  /renderCosmetics\(\)\{shell\('Cosmetics',`[^`]*\$\{sleeveSetting\(\)\}/,
  "the Cosmetics page uses the same picker",
);
// The text it shows: a character sleeve names its condition.
const S = await import("./web/sleeves.js");
const content = { characters: { 3: { name: "Joey Wheeler" } }, playable: [3] };
assert.match(
  S.sleeveCondition(content, 3),
  /Win a run on Challenge Level 6 with/,
);
console.log("test_sleeve_earned_dec15c: ok");
