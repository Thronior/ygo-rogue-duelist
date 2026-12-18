// flag Dec 10 (783c080d, 0.2.55): "enemy LP drops to 0, an effect activated, enemy gets 1000 LP, game freezes". Relic
// Mirror had copied Phoenix Feather to the CPU: a 1300 hit on 700 LP took them to 0, the relic set 1000 LP, and the duel
// went on. The blow still counted as the finishing blow: overkill / exact_lethal were recorded (coins if the player won
// later), the OVERKILL / PERFECT finisher played and the CPU's portrait stayed tipped over and faded (fill forwards).
// User, 2026-12-10: a blow only counts when it ends the duel; no finisher or KO pose when the opponent survives it.
// duel.js zeroBlows takes the records and the lethal-hit cue back and marks the LP cue survived; juice.hit skips the KO
// pose and finisher for it, and any LP gain stands a KO'd portrait back up. Normal finishing blows are unchanged.
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

// A small DOM for juice.js: portraits and banners record their animations.
const made = [];
function el(cls = "") {
  const e = {
    className: cls,
    style: { setProperty() {}, removeProperty() {} },
    dataset: {},
    animations: [],
    removed: false,
    innerHTML: "",
    classList: { contains: () => false, add() {}, remove() {}, toggle() {} },
    setAttribute() {},
    removeAttribute() {},
    append() {},
    prepend() {},
    remove() {
      e.removed = true;
    },
    querySelector: () => el(),
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: 100,
      height: 40,
      right: 100,
      bottom: 40,
      x: 0,
      y: 0,
    }),
    animate(frames, opts) {
      const a = {
        frames,
        opts,
        cancelled: false,
        cancel() {
          a.cancelled = true;
        },
        finished: new Promise(() => {}),
      };
      e.animations.push(a);
      return a;
    },
  };
  made.push(e);
  return e;
}
const portraits = [el("own"), el("enemy")];
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.matchMedia = () => ({
  matches: false,
  addEventListener() {},
  removeEventListener() {},
});
globalThis.document = {
  documentElement: {
    classList: {
      contains: (c) => c === "performance-mode",
      add() {},
      remove() {},
      toggle() {},
    },
    style: { setProperty() {} },
    dataset: {},
  },
  body: el("body"),
  createElement: () => el(),
  addEventListener() {},
  querySelectorAll: () => [],
  querySelector: (s) =>
    s === ".duel .field-character.own"
      ? portraits[0]
      : s === ".duel .field-character:not(.own)"
        ? portraits[1]
        : null,
};

const { MobileDuel, M } = await import("./web/duel.js");
const juice = await import("./web/juice.js");
const { compactLifeBursts } = await import("./web/lp-cue-burst.js");
const { parse } = await import("./web/replays.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const same = (a, b, why) => {
  assert.deepEqual(a, b, why);
  checks++;
};

const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const duel = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([data, scripts]);
try {
  // Messages fed as engine.advance does: onMessage first (it sees the LP before the change), then the LP.
  const feed = (m) => {
    duel.onMessage(m);
    if (m.type === M.DAMAGE)
      duel.lp[m.player] = Math.max(0, duel.lp[m.player] - m.amount);
    if (m.type === M.RECOVER) duel.lp[m.player] += m.amount;
    if (m.type === M.LPUPDATE) duel.lp[m.player] = m.lp;
  };
  const fresh = (lp = [8000, 8000]) => {
    duel.start(
      Array(40).fill(46986414),
      Array(40).fill(46986414),
      8000,
      8000,
      5,
      3,
    );
    duel.lp = [...lp];
    duel.events = [];
    duel.visuals = [];
  };
  const kinds = () =>
    duel.events
      .map((e) => e.kind)
      .filter((k) => k === "exact_lethal" || k === "overkill");
  const lpCues = (p) =>
    duel.visuals.filter((v) => v.kind === "lp" && v.player === p);

  // A normal exact lethal win: recorded, the lethal-hit cue, an LP cue without the survived mark (unchanged).
  fresh([8000, 1500]);
  feed({ type: M.DAMAGE, player: 1, amount: 1500 });
  same(kinds(), ["exact_lethal"], "exact lethal is recorded");
  same(
    duel.visuals.map((v) => v.kind),
    ["lethal-hit", "lp"],
    "lethal-hit, then its LP cue",
  );
  ok(!("survived" in lpCues(1)[0]), "a finishing blow has no survived mark");
  // A normal overkill: recorded.
  fresh([8000, 700]);
  feed({ type: M.DAMAGE, player: 1, amount: 1300 });
  same(
    duel.events.filter((e) => e.kind === "overkill"),
    [{ kind: "overkill", amount: 600 }],
    "overkill 600 is recorded",
  );

  // Phoenix Feather on the CPU (Relic Mirror): exact lethal, then Duel.SetLP(1,1000).
  fresh([8000, 1500]);
  feed({ type: M.DAMAGE, player: 1, amount: 1500 });
  feed({ type: M.LPUPDATE, player: 1, lp: 1000 });
  same(
    kinds(),
    [],
    "exact_lethal taken back when the CPU comes back to 1000 LP",
  );
  ok(!duel.visuals.some((v) => v.kind === "lethal-hit"), "no lethal-hit cue");
  same(
    lpCues(1).map((v) => [v.amount, v.before, !!v.survived]),
    [
      [-1500, 1500, true],
      [1000, 0, false],
    ],
    "the hit is marked survived, then the +1000",
  );
  same(duel.lp[1], 1000, "CPU at 1000 LP");
  // ... and the player finishes them later with a real exact lethal: counted once, with its cue.
  feed({ type: M.DAMAGE, player: 1, amount: 1000 });
  same(kinds(), ["exact_lethal"], "the real finishing blow counts");
  ok(
    duel.visuals.at(-2).kind === "lethal-hit" && !lpCues(1).at(-1).survived,
    "and plays as a finishing blow",
  );
  // Overkill then Phoenix Feather (the flagged duel's case).
  fresh([8000, 700]);
  feed({ type: M.DAMAGE, player: 1, amount: 1300 });
  feed({ type: M.LPUPDATE, player: 1, lp: 1000 });
  same(kinds(), [], "overkill taken back too");
  ok(lpCues(1)[0].survived === true, "its LP cue is survived");
  // The other "damage' events stay (damage totals, effect damage...).
  ok(
    duel.events.some((e) => e.kind === "damage" && e.amount === 1300),
    "the damage itself still counts",
  );
  // Any gain at 0 LP (a RECOVER message) is a survival too.
  fresh([8000, 500]);
  feed({ type: M.DAMAGE, player: 1, amount: 500 });
  feed({ type: M.RECOVER, player: 1, amount: 800 });
  same(kinds(), [], "a RECOVER at 0 LP takes the blow back");
  // The player's own Phoenix Feather: their LP cue is survived (no KO pose on their portrait).
  fresh([300, 8000]);
  feed({ type: M.DAMAGE, player: 0, amount: 2000 });
  feed({ type: M.LPUPDATE, player: 0, lp: 1000 });
  ok(lpCues(0)[0].survived === true, "the player's own survived hit is marked");
  // A gain later at 1+ LP does not reach back to an older blow; a new duel forgets it.
  fresh([8000, 1000]);
  feed({ type: M.DAMAGE, player: 1, amount: 400 });
  feed({ type: M.RECOVER, player: 1, amount: 400 });
  ok(!lpCues(1)[0].survived, "a hit that left LP is never marked");
  fresh([8000, 1000]);
  feed({ type: M.DAMAGE, player: 1, amount: 1000 });
  duel.start(
    Array(40).fill(46986414),
    Array(40).fill(46986414),
    8000,
    8000,
    5,
    3,
  );
  same(duel.zeroBlows, null, "start() clears the blow");

  // The flagged replay: the CPU's Phoenix Feather (hint 1800000065) answers the 1300 blow in the same engine batch, so
  // the UI never sees the blow unmarked.
  const folder = "D:/Codex Exports/Replays/flags-20261210/replays/";
  if (fs.existsSync(folder)) {
    const rec = parse(
      gunzipSync(
        fs.readFileSync(
          folder + fs.readdirSync(folder).find((f) => f.startsWith("783c080d")),
        ),
      ).toString(),
    );
    duel.start(...rec.start);
    let batch = null;
    for (let i = 0; i < rec.responses.length && duel.pending; i++) {
      const m = duel.pending,
        r = rec.responses[i];
      if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
        continue;
      if (m.type === M.SELECT_CHAIN && r.type !== 8) {
        duel.respond({ type: 8, index: null });
        i--;
        continue;
      }
      const before = duel.lp[1];
      duel.visuals = [];
      duel.respond(r);
      if (
        before > 0 &&
        before < 1300 &&
        duel.visuals.some(
          (v) => v.kind === "lp" && v.player === 1 && v.amount === -1300,
        )
      ) {
        batch = duel.visuals.slice();
        break;
      }
    }
    ok(batch, "783c080d: the 1300 blow on 700 LP is found");
    same(
      batch
        .filter((v) => v.kind === "lp" && v.player === 1)
        .map((v) => [v.amount, v.before, !!v.survived]),
      [
        [-1300, 700, true],
        [1000, 0, false],
      ],
      "783c080d: blow and Phoenix Feather in one batch, the blow marked survived",
    );
    ok(
      !batch.some((v) => v.kind === "lethal-hit"),
      "783c080d: no lethal-hit cue",
    );
    ok(
      !duel
        .summary()
        .some((e) => e.kind === "overkill" || e.kind === "exact_lethal"),
      "783c080d: no overkill / exact_lethal in the duel summary",
    );
    same(
      [duel.lp[1], !!duel.finished],
      [1000, false],
      "783c080d: the duel goes on at 1000 LP",
    );
  } else console.log("SKIP replay checks: flags-20261210 folder not present");
} finally {
  try {
    duel.destroy();
  } catch {}
}

// juice.js: a finishing blow tips the portrait over and starts the finisher; a survived blow does neither; a heal at 0
// stands a KO'd portrait back up.
{
  const ko = (p) =>
    portraits[p].animations.filter(
      (a) => a.opts?.fill === "forwards" && !a.cancelled,
    );
  const banners = () => made.filter((e) => /fx-banner/.test(e.className));
  const n = banners().length;
  juice.hit(1, 1300, 700, true);
  same(
    [ko(1).length, banners().length, juice.finisherPlaying()],
    [0, n, false],
    "survived hit: no KO pose, no OVERKILL banner",
  );
  juice.hit(1, 700, 700, true);
  same(
    [ko(1).length, banners().length, juice.finisherPlaying()],
    [0, n, false],
    "survived exact hit: no KO pose, no PERFECT banner",
  );
  juice.hit(1, 700, 700);
  ok(
    ko(1).length === 1 &&
      banners().length === n + 1 &&
      /fx-perfect/.test(banners().at(-1).className) &&
      juice.finisherPlaying(),
    "a real exact lethal: KO pose and PERFECT, as before",
  );
  juice.heal(1, 1000);
  same(ko(1).length, 0, "a heal after the KO stands the portrait back up");
  juice.hit(0, 2000, 300);
  ok(ko(0).length === 1, "the player at 0 LP tips over");
  juice.heal(0, 1000);
  same(ko(0).length, 0, "and gets back up on their own Phoenix Feather");
}

// LP bursts (lp-cue-burst.js) keep the mark on the combined loss; plain bursts are unchanged.
{
  const run = (mark) =>
    [...Array(6)]
      .map(() => ({ kind: "lp", player: 1, amount: -100, before: 1000 }))
      .concat([
        {
          kind: "lp",
          player: 1,
          amount: -700,
          before: 700,
          ...(mark ? { survived: true } : {}),
        },
        { kind: "lp", player: 1, amount: 1000, before: 0 },
      ]);
  ok(
    compactLifeBursts(run(true)).find((c) => c.amount < 0).survived === true,
    "a burst keeps survived",
  );
  ok(
    !("survived" in compactLifeBursts(run(false)).find((c) => c.amount < 0)),
    "a plain burst has no survived key",
  );
}

// mobile.js passes the mark to juice.hit and drops the exact-lethal shake rule for it.
{
  const mobile = read("android/web/mobile.js");
  ok(
    mobile.includes("juice.hit(cue.player,damage,cue.before,!!cue.survived)"),
    "playLifeCue passes survived",
  );
  ok(
    mobile.includes("damage===cue.before&&!cue.survived"),
    "a survived exact hit is not treated as PERFECT",
  );
}

console.log(`test_exact_lethal_phoenix_dec10: ${checks} checks passed`);
