// Discord fixes, 2026-11-27 evening: known fused relics open their card from a fusion hint (ExFlow), Cancel attack,
// Duel Music setting (Yoshi), Buy all in endless shops (ExFlow), and the difficulty dialog's level badge starting a run.
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
globalThis.document ??= {
  addEventListener() {},
  removeEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({
    style: {},
    setAttribute() {},
    append() {},
    classList: { add() {}, toggle() {} },
  }),
  documentElement: {
    style: { setProperty() {} },
    classList: { toggle() {}, add() {} },
    lang: "en",
  },
  head: { append() {} },
  body: { append() {} },
};
const { fusionHint, setFusionState } = await import("./web/relic-inspect.js");
const content = {
  artifacts: {
    a: ["Piece A", "", ""],
    b: ["Piece B", "", ""],
    fused: ["Fused One", "", "Text"],
  },
  artifactInfo: { fused: { art: "x.png" } },
  fusionMaterials: { fused: { pieces: ["a", "b"], needed: 2 } },
};
setFusionState(() => ({ found: ["fused"], owned: ["a"] }));
let html = fusionHint(content, "a");
assert.match(
  html,
  /<button type="button" class="fusion-hint" data-do="fusion-info" data-relic="fused">/,
  "a known fused relic is a button",
);
assert.match(html, /You own 1 of 2/);
setFusionState(() => ({ found: [], owned: ["a"] }));
html = fusionHint(content, "a");
assert.match(
  html,
  /<div class="fusion-hint fusion-unknown">/,
  "an undiscovered recipe stays closed",
);
assert.doesNotMatch(
  html,
  /Fused One|data-relic="fused"/,
  "and never names the fused relic",
);

const src = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
// Dec 15: it opens over the material's window, with Back (test_fusion_missing_materials_dec15.mjs).
assert.match(
  src,
  /if\(a==='fusion-info'\)\{const id=el\.dataset\.relic;if\(!content\.artifacts\[id\]\|\|!\(state\.profile\?\.fused_relics\|\|\[\]\)\.includes\(id\)\)return;/,
);
// Nov 30: hidden while a drag onto a monster still owes its target tap (attackDrag.owesTarget).
assert.match(
  src,
  /attackTargetSelection\(m\)&&m\.can_cancel(?:&&!attackDrag\.owesTarget)?\?duelCancel\('Cancel attack','cancel-target'\)/,
  "an attack can be called off",
);
assert.match(
  src,
  /data-do="difficulty-level"/,
  "the Normal button level badge opens the level list",
);
assert.match(
  src,
  /if\(a==='choose-level-start'\)\{[^\n]*newRunEasy=false;(?:newRunMode='';)?return showRunSlots\(true\)\}/,
  "picking a level there starts the run at Normal",
);
assert.match(src, /data-do="\$\{start\?'choose-level-start':'choose-level'\}"/);
// Dec 1: with Boss Duel Music off (Settings > Effects), boss duels use your picks too, else the normal duel music.
assert.match(
  src,
  /yours=state\.settings\?\.characterMusic\?\.\[run\?\.character\],mine=state\.settings\?\.opponentMusic\?\.\[musicKey\(opponent\)\];const bossDuel=!!run&&isBossRound\(run\);if\(!bossDuel\|\|!effectOn\('bossMusic'\)\)\{if\(has\(yours\)\)return yours;if\(has\(mine\)\)return mine\}/,
  "your duelist's track, then the opponent's pick, except in boss duels (unless Boss Duel Music is off)",
);
assert.match(
  src,
  /function screenMusic\(\)\{if\(musicPreview\)return musicPreview;/,
  "previews play over everything",
);
for (const a of [
  "music-roster",
  "music-opponent",
  "music-play",
  "music-pick",
  "music-all",
  "music-reset",
  "character-music",
])
  assert.match(src, new RegExp(`if\\(a==='${a}'\\)`), a);
assert.doesNotMatch(
  src,
  /data-duel-music|data-music-opponent/,
  "the old dropdowns are gone",
);
assert.match(
  src,
  /opponent\?btn\('Back','music-roster'\)/,
  "a track menu goes back to the roster from its header",
);
assert.doesNotMatch(src, />All opponents</, "no separate All opponents button");
assert.match(
  src,
  /musicKey=c=>c\?\.ultimate_collector\?UC_MUSIC:c\?\.name/,
  "every Ultimate Collector shares one entry",
);
assert.match(
  src,
  /opponentMusic\?\.\[musicKey\(opponent\)\]/,
  "and one pick in duels",
);
assert.match(
  fs.readFileSync(
    new URL("./web/character-settings.js", import.meta.url),
    "utf8",
  ),
  /data-do="character-music"/,
  "character settings pick a track",
);
assert.match(
  src,
  /if\(a==='buy-all-stock'\)\{const r=state\.run;if\(!\(r\?\.loop>0\)/,
  "Buy all only in endless loops",
);
assert.match(
  src,
  /\$\{btn\('Relics','relic-ledger'\)\}\$\{r\.loop>0&&!restockOne\(r\)&&!character\(\)\.copycat&&!character\(\)\.engine_deck\?`<button class="shop-buy-all"/,
  "Buy all sits in the shop button row",
);
const storage = fs.readFileSync(
  new URL("../game/storage.py", import.meta.url),
  "utf8",
);
assert.ok(
  has(storage, "duelMusic=(lambda v:(v if isinstance(v,str)"),
  "the setting is saved",
);
assert.ok(
  has(storage, "opponentMusic=(lambda v:({str(k)[:60]:t"),
  "per-opponent picks are saved",
);
assert.ok(
  has(storage, "characterMusic=(lambda v:({str(k):t"),
  "per-duelist picks are saved",
);
console.log(
  "PASS Nov 27 evening fixes: fusion hint button, Cancel attack, level badge start, Duel Music, Buy all",
);
