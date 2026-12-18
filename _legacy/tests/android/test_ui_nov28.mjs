// UI fixes agreed on Discord, 2026-11-28.
// 1. Encounter screen relic preview: a relic bought, locked or banished in the shop is re-rolled (Nori), and the preview's
//    window shows the relic's shop price (CodeKirin): shopRelicPrice mirrors campaign_expansion.restock.
// 2. The Extra Deck count keeps its label beside it and sits like the Main Deck chips.
// 3. Collection tiles keep their height on a tall window. 5. LP above 8,000 fills a second bar (CSS present).
// 7. Free Duels keep a replay in memory for Flag behaviour but never store it. 8. Controller Input off stops gamepad polling.
// 11. Every shadow relic half and Challenge LV2+ curse text has a translation in all 8 languages.
import fs from "node:fs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(read(p));
const content = json("android/web/content.json");

// 1. Shop price of a previewed relic.
const { shopRelicPrice } = await import("./web/relic-lock.js");
const id =
    Object.keys(content.artifacts).find(
      (k) => content.artifacts[k][1] === 100,
    ) ||
    Object.keys(content.artifacts).find((k) => content.artifacts[k][1] > 0),
  base = content.artifacts[id][1];
assert.equal(
  shopRelicPrice(content, { artifacts: [] }, id),
  base,
  "plain price",
);
const discount = Object.keys(content.artifactInfo).find(
  (k) => content.artifactInfo[k].effect === "discount",
);
if (discount) {
  const pct = content.artifactInfo[discount].amount;
  assert.equal(
    shopRelicPrice(content, { artifacts: [discount] }, id),
    Math.max(1, Math.round(base * (1 - pct / 100))),
    "discount relic",
  );
}
assert.equal(
  shopRelicPrice(content, { artifacts: ["cursed_wounded_merchant"] }, id),
  Math.max(1, Math.round(base * 0.5)),
  "Wounded Merchant halves",
);
assert.equal(
  shopRelicPrice(
    content,
    { artifacts: ["cursed_wounded_merchant"], challenge_level: -1 },
    id,
  ),
  base,
  "LVL -1 ignores relics",
);
assert.equal(shopRelicPrice(content, {}, "no_such_relic"), 0);
const mobile = read("android/web/mobile.js");
assert.match(
  mobile,
  /a==='route-relic'.*shopRelicPrice\(content,state\.run,id\)/,
  "the route relic window shows the price",
);

// 1. Python: buying, locking or banishing a previewed relic re-rolls that opponent's preview.
const py = String.raw`
import random,sys,tempfile
from pathlib import Path
ROOT=Path(sys.argv[1]);sys.path.insert(0,str(ROOT));sys.path.insert(0,str(ROOT/'game'))
import campaign as g,storage
(ROOT/'temp').mkdir(exist_ok=True)
base=Path(tempfile.mkdtemp(prefix='route-relic-nov28-',dir=ROOT/'temp'));storage.ROOT=base;g.SAVE=base/'run.json';g.RUNTIME=base/'runtime';g.RUNTIME.mkdir()
def shown(r):return [r['route_rewards'][str(k)].get('relic') for k in r['routes']]
for seed in range(6):
 r=g.new_run(seed%2,random.Random(seed));r['_save_slot']=1;g.auto_deck(r);r['round']=1;r['stage']='shop';g.routes(r,random.Random(seed));r['gold']=99999
 first=shown(r);assert all(first),first
 r['shop']=[dict(kind='artifact',id=first[0],price=1,sold=False),dict(kind='artifact',id=first[1],price=1,sold=False),dict(kind='artifact',id=first[2],price=1,sold=False)]
 g.buy(r,0,random.Random(seed))
 now=shown(r);assert first[0] not in now and all(now) and len(set(now))==len(now),('bought',first,now)
 assert now[1:]==first[1:],'other previews stay'
 g.lock_relic(r,1);now=shown(r);assert first[1] not in now and all(now),('locked',now)
 g.banish_relic(r,2,random.Random(seed));now=shown(r);assert first[2] not in now and all(now),('banished',now)
 assert not set(now)&set(r['relic_locks']),'no locked relic previewed'
print('ok')`;
const res = spawnSync(root + "python/python.exe", ["-B", "-c", py, root], {
  encoding: "utf8",
  cwd: root,
});
assert.equal(res.status, 0, res.stderr + res.stdout);
assert.match(res.stdout, /ok/);

// 2. Extra Deck count.
globalThis.document ??= { createElement: () => ({ style: {} }) };
const { extraDeckMarkup } = await import("./web/deck-counts.js");
assert.match(
  extraDeckMarkup(3),
  /^<span class="deck-kinds deck-extra-count">.*<b>3<\/b><\/span> Extra Deck<\/span>$/,
);

// 3 + 5. CSS.
const css = read("android/web/mobile.css");
assert.match(css, /\.collection-nav~\.cardgrid\{align-content:start\}/);
assert.match(css, /\.life>\.life-meter-over\{/);
assert.match(css, /\.deck-extra-count\{/);
const polish = read("android/web/presentation-polish.js");
assert.match(polish, /const LP_BAR=8000;/);
assert.match(polish, /\(v-LP_BAR\)\/LP_BAR/);

// 4 + 6. LP in the deck editor header, Log beside Options.
assert.match(mobile, /class="route-lp deck-lp"/);
// Nov 29: they became square icons stacked on top of each other (Log above Options).
assert.match(
  mobile,
  /\$\{squareBtn\('Log','log',logBoxIcon,'duel-log-button'\)\}\$\{squareBtn\('Options','duel-options',navigationIcons\.settings,'duel-options-button'\)\}/,
);

// 7. Flag behaviour in Free Duels and Watch CPU duels.
const replays = await import("./web/replays.js");
const engine = {
  replayRecord: {
    format: "ygo-replay",
    start: [1],
    responses: [{ type: 1 }],
    noStore: true,
  },
};
await replays.saveRecording(engine); // no indexedDB in node either way; must not throw
const capture = replays.captureBehaviour(engine.replayRecord, {
  mode: "sandbox",
});
assert.equal(
  capture.record.noStore,
  undefined,
  "the flag copy drops the marker",
);
assert.equal(capture.context.mode, "sandbox");
assert.match(
  read("android/web/replays.js"),
  /if\(!engine\.replayRecord\|\|engine\.replayRecord\.noStore\)return Promise\.resolve\(\)/,
);
// Nov 30: a Shadow Betting Destiny Duel (sandbox.setup.destiny) hides Restart / Change setup / Leave; Flag behaviour stays.
// Dec 11/13 (b0625965, 54e7f48d): mod duels and tournaments got their own buttons after the Destiny check.
assert.match(
  mobile,
  /btn\('Flag behaviour','flag-behaviour'\)\}\$\{btn\('Settings','duel-settings'\)\}\$\{sandbox\.setup\.destiny\?'':(sandbox\.setup\.tournament\?)?`\$\{btn\('Restart duel'/,
);
assert.match(read("android/web/cpu-viewer.js"), /data-cpu="flag"/);

// 8. Controller Input off: nothing polls, and turning it on again restarts.
let enabled = false,
  frames = 0;
const listeners = {};
globalThis.window = {
  addEventListener: (k, f) => {
    listeners[k] = f;
  },
  removeEventListener() {},
};
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: {
    getGamepads: () => [
      {
        connected: true,
        index: 0,
        id: "pad",
        mapping: "standard",
        buttons: [],
        axes: [],
      },
    ],
  },
});
globalThis.requestAnimationFrame = () => ++frames;
globalThis.cancelAnimationFrame = () => {};
Object.assign(globalThis.document, {
  documentElement: { classList: { add() {}, remove() {} } },
  querySelector: () => null,
  body: { append() {} },
});
const { installGamepad } = await import("./web/gamepad.js");
const stop = installGamepad({ enabled: () => enabled });
assert.equal(frames, 0, "disabled: no polling");
listeners.gamepadconnected?.();
assert.equal(frames, 0, "a pad connecting does not start it");
enabled = true;
stop.restart();
assert.equal(frames, 1, "turned back on: polling starts");
assert.match(mobile, /settingToggle\('Controller Input'/);

// 9. Draft Duels inspect window: Add/Remove.
assert.match(
  mobile,
  /tagUI instanceof DraftUI&&tagUI\.mode==='editor'.*ui\.action\('toggle'/,
);
// 10. PvP duels get both sides' relic numbers.
assert.match(
  mobile,
  /if\(s\.tag\.pvp&&!engine\.aiModifiers\)engine\.aiModifiers=pvpStatModifiers\(owner\.view\)/,
);

// 11. Translations.
const { cursedParts, curseDescription } =
  await import("./web/experience-ui.js");
const L = ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"],
  T = Object.fromEntries(
    L.map((l) => [l, json(`android/web/i18n/${l}.json`).ui]),
  );
// Bundle keys are whitespace-normalized like i18n.js's norm(): relic texts with "\n●" effect lines (1d02f810) are stored with spaces.
const norm = (s) => String(s).replace(/\s+/g, " ").trim();
const missing = [];
const need = (s, where) => {
  for (const l of L)
    if (!T[l][s] && !T[l][norm(s)]) missing.push(`${l} ${where}: ${s}`);
};
for (const [key, a] of Object.entries(content.artifacts)) {
  if ((content.retiredArtifacts || []).includes(key)) continue;
  need(a[0], key);
  need(a[2], key);
  if (/^cursed_/.test(key) || content.artifactInfo[key]?.parts?.length === 2)
    for (const p of cursedParts(key, a[2], content.artifactInfo[key]?.parts))
      need(p, key + " part");
}
for (const key of Object.keys(content.curses))
  for (const lv of [0, 2])
    need(curseDescription(content, key, lv), "curse " + key);
for (const s of [
  "Controller Input",
  "Turn off to ignore gamepads and controllers.",
])
  need(s, "setting");
assert.deepEqual(missing, [], missing.slice(0, 10).join("\n"));
assert.equal(
  T.zh[
    "Monsters you control can make 1 more attack during each Battle Phase than they otherwise could."
  ],
  "自己场上的怪兽在每次战斗阶段中可以比原本多作1次攻击。",
);
console.log(
  "PASS ui nov28: relic preview refresh + price, Extra Deck count, collection rows, LP bar, Log button, flags in Free/CPU duels, controller toggle, Draft inspect Add, PvP relic stats, translations",
);
