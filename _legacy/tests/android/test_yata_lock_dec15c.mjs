// LittleFadeleaf / Xaddgx, Discord Dec 15: the CPU surrenders after 3 of its turns under a Yata-Garasu lock, and a hidden
// coin feat pays for it (duel_rewards.SECRET 'yata_lock').
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { yataLocked, yataSurrender, YATA_LOCK_TURNS } from "./web/yata-lock.js";
import { sleeveMetricsEvent } from "./web/sleeve-metrics.js";
import { L } from "./web/engine.js";
let fail = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fail++;
};
const YATA = 3078576;
function duel() {
  const z = {};
  const d = {
    turn: 1,
    phase: 4,
    player: 1,
    finished: null,
    zones: z,
    query: (p, l) => z[p + ":" + l] || [],
    name: (code) => (code === YATA ? "Yata-Garasu" : "Other"),
    data: {},
    core: null,
  };
  return d;
}
const d = duel();
d.zones["0:" + L.HAND] = [{ code: YATA }];
ok(
  yataLocked(d, 1),
  "no CPU cards + Yata-Garasu in the player's hand = locked",
);
d.zones["1:" + L.SZONE] = [null, { code: 5 }];
ok(!yataLocked(d, 1), "a Set card of its own: not locked");
d.zones["1:" + L.SZONE] = [];
d.zones["0:" + L.HAND] = [];
d.zones["0:" + L.MZONE] = [{ code: YATA }];
ok(yataLocked(d, 1), "Yata-Garasu on the field counts too");
// Turns 2, 4, 6 are the CPU's: the third locked turn gives up, once per turn counted.
const play = (turns) => {
  const x = duel();
  x.zones["0:" + L.HAND] = [{ code: YATA }];
  const out = [];
  for (const [turn, locked] of turns) {
    x.turn = turn;
    x.zones["1:" + L.HAND] = locked ? [] : [{ code: 7 }];
    out.push(yataSurrender(x, 1), yataSurrender(x, 1));
  }
  return [out, x];
};
let [r, x] = play([
  [2, 1],
  [4, 1],
  [6, 1],
]);
ok(
  r.join() === "false,false,false,false,true,true",
  "gives up on its third locked turn",
);
ok(x.sleeveMetrics?.yataSurrender === true, "the duel summary carries it");
[r] = play([
  [2, 1],
  [4, 0],
  [6, 1],
  [8, 1],
]);
ok(!r.includes(true), "a turn with a card breaks the count");
const y = duel();
y.zones["0:" + L.HAND] = [{ code: YATA }];
y.phase = 2;
ok(!yataSurrender(y, 1), "only in its Main Phase 1");
y.phase = 4;
y.player = 0;
ok(!yataSurrender(y, 1), "only on its own turn");
ok(YATA_LOCK_TURNS === 3, '3 turns (Thronior: "check for 3 turns of lock")');
const m = fs.readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
ok(
  /function cpuGivesUp\(\)\{if\(screen!=='duel'\|\|!engine\|\|sandbox\|\|tagUI\|\|lesson\|\|engine\.pending\?\.player!==1\|\|!yataSurrender\(engine,1\)\)return false;/.test(
    m,
  ),
  "run duels only (no Free Duels, Tag, tutorial)",
);
ok(
  m.includes(
    "if(sandbox?.tag&&engine?.partnerActs)return schedulePartner();if(cpuGivesUp())return;",
  ),
  "checked before the CPU acts",
);
ok(m.includes("completeDuel(0)"), "ends the duel as a win");
// Python: the feat.
const py = String.raw`
import sys;sys.path.insert(0,'.');sys.path.insert(0,'game')
import duel_rewards as d
m={};d.secret_metrics(m,{'yataSurrender':True},{},{'lp':8000});a=m['yata_lock']
m={};d.secret_metrics(m,{},{},{'lp':8000});b=m['yata_lock']
print(a,b,d.SECRET_COINS['yata_lock'],'yata_lock' in d.VICTORY_ONLY,'yata_lock' in d.SECRET_HINTS)`;
const out = execFileSync("python/python.exe", ["-c", py], {
  cwd: new URL("..", import.meta.url),
  encoding: "utf8",
}).trim();
ok(out === "1 0 40 True True", "hidden feat yata_lock: " + out);
process.exit(fail ? 1 : 0);
