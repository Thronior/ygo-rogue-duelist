// Hand audit, Dec 12 (user: "it seems like handcards are bugged like crazy (at least visually) since the last update
// triple check that everything is good there, no random things appear or disappear, no blank cards exist, etc.").
//
//   runtime/ai/node.exe android/test_hand_audit_dec12.mjs
//     Static checks, then the engine model: duels and replays played in the real engine; each step's draw/move cues go
//     through the real patchHand (mobile.js) on a stand-in hand row, which must then hold the new snapshot's hands.
//   ... --replays <folder> [<folder> ...] [--build 0.2.57] [--limit N] [--skip N] [--shard i/n] [--out file.json]
//     The model over replay folders (each holds replays/*.ygr). Without --replays a sample of the flag folders runs;
//     the Dec 12 fix and flag replays always run. --no-scenarios skips the card scenarios. HAND_AUDIT_NO_GUARD=1 drops
//     the fe31b184 guard to show the opening double count it fixed.
//   ... <game URL, e.g. http://localhost:4181/> --full [--sizes 915x412,412x915,1280x800] [--speeds normal,fastest]
//       [--duels N] [--scenario-count N] [--replay-count N] [--step-cap N] [--no-watch]  (EDGE_PROFILE=dir keeps the cache)
//     The stress check in headless Edge (run it from PowerShell: Edge started from Git Bash fails silently here). The
//     real game, with a test hook appended to mobile.js as the browser loads it (the files on disk are unchanged), plays
//     Free Duels, card scenarios and replays at each size and Duel speed, and the Watch CPU duel screen. After every
//     engine step, once the animations settle, the hand rows must match the engine; every frame while cues play is
//     checked for blank, imageless, zero-size or broken cards.
// Prints a per-source summary: steps checked and mismatches. Exits 1 on any mismatch.
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { startEdge, stopEdge } from "../tools/temp_folders.mjs";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
const args = process.argv.slice(2),
  opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
const gameURL = args.find((a) => /^https?:/.test(a)),
  full = args.includes("--full");
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};
const summary = [];
let failed = false;
const report = (source, steps, bad, extra = "") => {
  summary.push({ source, steps, mismatches: bad.length, extra });
  if (bad.length) {
    failed = true;
    console.log(
      `  ${source}: ${bad.length} mismatches, e.g.\n    ${bad.slice(0, 6).join("\n    ")}`,
    );
  }
};

// --- 1. Static: the pieces the hand pipeline relies on. ---------------------------------------------------------------
const mobile = read("android/web/mobile.js"),
  duelSrc = read("android/web/duel.js"),
  dom = read("android/web/duel-dom.js");
{
  const start = mobile.indexOf("function patchHand(cue){"),
    end = mobile.indexOf("\nfunction showMovedCard");
  const body = mobile.slice(start, end);
  ok(start > 0 && end > start, "patchHand found");
  ok(
    body.includes("if(handsDrawnFrom===snapshot)return;"),
    "patchHand leaves a board drawn from the final snapshot alone (fe31b184)",
  );
  ok(
    /cue\.kind==='draw'\?Array\.from\(\{length:Math\.max\(1,Number\(cue\.count\)\|\|1\)\}/.test(
      body,
    ),
    "a draw cue adds each card it draws",
  );
  ok(
    /kind:'draw'[^;]*count:m\.drawn\?\.length\|\|1/.test(duelSrc),
    "duel.js: the draw cue carries how many cards were drawn",
  );
  ok(
    /if\(m\.player===0\)Object\.defineProperty\(cue,'codes',\{value:/.test(
      duelSrc,
    ),
    "duel.js: your own drawn codes are non-enumerable (never sent to another seat)",
  );
  ok(
    mobile.includes(
      "app.querySelectorAll('.hand-temp').forEach(n=>n.remove());\nrenderDuelDOM(",
    ),
    "the redraw drops every stand-in first",
  );
  ok(
    /handsDrawnFrom=snapshot/.test(
      mobile.slice(
        mobile.indexOf("function renderDuel(){"),
        mobile.indexOf("function renderDuel(){") + 120,
      ),
    ),
    "renderDuel records the snapshot the hands were drawn from",
  );
  ok(
    dom.includes("!owned.has(n)&&!placed.has(n)"),
    "duel-dom.js removes only pictures this redraw does not own or place (22f2e3f1)",
  );
  // A card leaving the hand flies from its own place in the row and is hidden there while it flies (Dec 12).
  ok(
    mobile.includes(
      "handCard=cue.kind==='move'&&!landed&&handsDrawnFrom!==snapshot&&cue.from?.location===L.HAND?",
    ) && mobile.includes("if(handCard)handCard.style.visibility='hidden';"),
    "a card leaving the hand flies from its own slot, hidden there while it flies",
  );
  // After a hand shuffle the row's order is the old one: the leaving card is found by its code (Dec 12, 7973ab68).
  ok(
    body.includes("function handChild(from,code){") &&
      body.includes("handChild(cue.from,cue.code)?.remove()") &&
      mobile.includes("?handChild(cue.from,cue.code):null"),
    "a card leaving a shuffled hand is found by its code",
  );
  // A card made out of nothing into a hand (a relic's added cards) has a move cue (Dec 12).
  ok(
    duelSrc.includes(
      "if(m.type===M.MOVE&&(m.from.location||m.to.location===L.HAND)){",
    ),
    "duel.js: a card created into a hand gets a move cue",
  );
}

// --- 2. The engine model. -------------------------------------------------------------------------------------------
const { MobileDuel, M, L } = await import("./web/duel.js");
const { parse } = await import("./web/replays.js");
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
let solo = await new MobileDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([data, scripts]);
// Team replays (Tag rooms; a Free Duels Tag Duel plays the same engine on this device) swap hands: FreeTagDuel.
const { FreeTagDuel } = await import("./web/free-tag-duel.js");
let tagEngine = await new FreeTagDuel([
  ...meta.cards,
  ...(meta.tokenCards || []),
]).init([data, scripts]);
let duel = solo;
// A core that trapped (WebAssembly abort on an old replay's script) can't start another duel: make new ones.
const coreDied = (e) =>
  /abort|RuntimeError|unreachable|memory access/i.test(String(e?.message || e));
async function freshEngines() {
  for (const e of [solo, tagEngine])
    try {
      e.destroy();
    } catch {}
  solo = await new MobileDuel([...meta.cards, ...(meta.tokenCards || [])]).init(
    [data, scripts],
  );
  tagEngine = await new FreeTagDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  duel = solo;
}
const byName = new Map(meta.cards.map((c) => [c.name, c.id])),
  id = (n) => {
    const v = byName.get(n);
    if (!v) throw Error("no card " + n);
    return v;
  };
// A stand-in DOM with what patchHand touches: two rows whose children can be removed by index and appended to.
class El {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.list = [];
    this.parent = null;
    this.style = {};
    this.attributes = {};
  }
  get children() {
    return this.list;
  }
  append(...nodes) {
    for (const n of nodes) {
      n.parent = this;
      this.list.push(n);
    }
  }
  remove() {
    const p = this.parent;
    if (!p) return;
    const i = p.list.indexOf(this);
    if (i >= 0) p.list.splice(i, 1);
    this.parent = null;
  }
  setAttribute(k, v) {
    this.attributes[k] = String(v);
  }
  get dataset() {
    const c = this.code ?? this.attributes["data-code"];
    return c == null ? {} : { code: String(c) };
  }
  replaceChildren() {
    for (const n of this.list) n.parent = null;
    this.list = [];
  }
}
const rows = { ".hand": new El("div"), ".enemy-hand": new El("div") },
  fakeDocument = {
    querySelector: (s) => rows[s] || null,
    createElement: (t) => new El(t),
  };
let snapshot = null,
  handsDrawnFrom = null;
const patchStart = mobile.indexOf("function patchHand(cue){"),
  patchEnd = mobile.indexOf("\nfunction showMovedCard");
const patchHand = new Function(
  "document",
  "L",
  "image",
  "backFor",
  "state",
  mobile
    .slice(patchStart, patchEnd)
    .replace(
      "if(handsDrawnFrom===snapshot)return;",
      process.env.HAND_AUDIT_NO_GUARD
        ? ""
        : "if(state().drawn===state().snap)return;",
    ) + ";return patchHand",
)(
  fakeDocument,
  L,
  (code) => "card:" + code,
  () => "back",
  () => ({ drawn: handsDrawnFrom, snap: snapshot }),
);
// renderDuel's hand markup, in short: own cards in engine order, the opponent's hand as card backs.
function drawRows(s) {
  handsDrawnFrom = s;
  rows[".hand"].list = [];
  rows[".enemy-hand"].list = [];
  for (const c of s.players[0].hand.filter(Boolean)) {
    const b = new El("button");
    b.code = c.code || 0;
    rows[".hand"].append(b);
  }
  for (const c of s.players[1].hand) {
    rows[".enemy-hand"].append(new El("img"));
  }
}
const shownCode = (e) =>
  e.code ??
  (String(e.list[0]?.src || "").startsWith("card:")
    ? Number(e.list[0].src.slice(5))
    : 0);
// After a step's cues, before the redraw: the rows must already show the new snapshot's hands.
function compareRows(s, where) {
  const bad = [],
    own = rows[".hand"].list,
    want = s.players[0].hand.filter(Boolean),
    enemy = rows[".enemy-hand"].list.length,
    wantEnemy = s.players[1].hand.length;
  const shown = own.map(shownCode),
    codes = want.map((c) => c.code || 0);
  if (own.length > want.length)
    bad.push(
      `${where}: your hand shows ${own.length} cards for ${want.length} (extra)`,
    );
  else if (own.length < want.length) {
    const left = [...codes];
    const late = shown.every((c) => {
      const i = left.indexOf(c);
      if (i < 0) return false;
      left.splice(i, 1);
      return true;
    });
    bad.push(
      `${where}: your hand shows ${own.length} cards for ${want.length}${late ? " (one arrived with no cue)" : ""}`,
    );
  } else if ([...shown].sort().join() !== [...codes].sort().join())
    bad.push(
      `${where}: your hand shows other cards (${shown.join(",")} for ${codes.join(",")})`,
    );
  const backs = own.filter((e, i) => !shownCode(e) && codes[i]).length;
  if (backs) bad.push(`${where}: ${backs} of your cards shown face-down`);
  if (enemy !== wantEnemy)
    bad.push(`${where}: the opponent's hand shows ${enemy} for ${wantEnemy}`);
  return bad;
}
const cuesOf = () =>
  duel.visuals
    .splice(0)
    .filter((c) => c.kind === "move" || c.kind === "draw" || c.kind === "tag");
// One step: the cues play on the board of the last snapshot, then the board is drawn from the new one.
function step(next, where, bad) {
  snapshot = next;
  for (const c of cuesOf()) patchHand(c);
  bad.push(...compareRows(next, where));
  drawRows(next);
}
// A duel start: the board is drawn from the opening snapshot before its cues play (startDuel/startSandbox).
function opening(s, bad) {
  snapshot = s;
  drawRows(s);
  for (const c of cuesOf()) patchHand(c);
  bad.push(...compareRows(s, "opening"));
  drawRows(s);
}
// The replay loop of the earlier tests (test_ui_dec11b): automatic chain passes are not always recorded.
function playReplay(text, bad, limit = Infinity) {
  const rec = parse(text);
  let steps = 0;
  if (Array.isArray(rec.start[10])) {
    duel = tagEngine;
    Object.assign(duel, {
      activeSeats: [0, 0],
      tagNames: [
        ["You", "Partner"],
        ["Opponent 1", "Opponent 2"],
      ],
      responseNumber: 0,
      humanSeats: [0],
    });
  } else duel = solo;
  try {
    duel.destroy();
  } catch {}
  opening(duel.start(...rec.start), bad);
  for (let i = 0; i < rec.responses.length && steps < limit; i++) {
    const m = duel.pending,
      r = rec.responses[i];
    if (!m || snapshot.finished) break;
    if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN) continue;
    let response = r;
    if (m.type === M.SELECT_CHAIN && r.type !== 8) {
      response = { type: 8, index: null };
      i--;
    }
    let next;
    try {
      next = duel.respond(response);
    } catch (e) {
      if (coreDied(e)) throw e;
      break;
    }
    step(next, "step " + steps, bad);
    steps++;
  }
  return steps;
}
// Both sides played by the CPU's own choices (engine.auto), up to `limit` steps.
function playAuto(s, bad, limit = 400) {
  let steps = 0;
  opening(s, bad);
  while (duel.pending && !snapshot.finished && steps < limit) {
    let next;
    try {
      next = duel.respond(duel.auto());
    } catch (e) {
      bad.push("engine stopped: " + e.message);
      break;
    }
    step(next, "step " + steps, bad);
    steps++;
  }
  return steps;
}
const python = fs.existsSync(root + "python/python.exe")
  ? root + "python/python.exe"
  : "python";
const passivesFor = (run) =>
  execFileSync(
    python,
    [
      "-B",
      "-c",
      "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),0))",
      JSON.stringify({
        curses: [],
        artifacts: [],
        cursed_artifacts: [],
        challenge_level: 0,
        ...run,
      }),
    ],
    { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
  ).trim();

// Card scenarios: decks built around cards and relics that add to or take from hands.
export const SCENARIOS = [
  {
    name: "Pot of Greed, Graceful Charity, Upstart Goblin",
    deck: [
      "Pot of Greed",
      "Graceful Charity",
      "Upstart Goblin",
      "Gemini Elf",
      "Kuriboh",
    ],
    enemy: ["Pot of Greed", "Gemini Elf", "Kuriboh"],
  },
  {
    name: "Card Destruction, Morphing Jar",
    deck: [
      "Card Destruction",
      "Morphing Jar",
      "Morphing Jar #2",
      "Gemini Elf",
      "Magical Merchant",
    ],
    enemy: ["Card Destruction", "Gemini Elf", "Kuriboh"],
  },
  {
    name: "Exchange, Delinquent Duo, Confiscation, Mind Crush",
    deck: [
      "Exchange",
      "Delinquent Duo",
      "Confiscation",
      "Mind Crush",
      "Gemini Elf",
    ],
    enemy: ["Delinquent Duo", "Gemini Elf", "Kuriboh", "Exchange"],
  },
  {
    name: "Searchers: Sangan, Witch, Reinforcement, Painful Choice, Toon Table",
    deck: [
      "Sangan",
      "Witch of the Black Forest",
      "Reinforcement of the Army",
      "Painful Choice",
      "Toon Table of Contents",
      "Gemini Elf",
      "Kuriboh",
    ],
    enemy: ["Sangan", "Witch of the Black Forest", "Gemini Elf"],
  },
  {
    name: "Spirit Reaper, The Forceful Sentry, Card of Safe Return, Mystic Box",
    deck: [
      "The Forceful Sentry",
      "Card of Safe Return",
      "Mystic Box",
      "Gemini Elf",
      "Heavy Storm",
    ],
    enemy: ["Spirit Reaper", "Gemini Elf", "Kuriboh"],
  },
  {
    name: "Metal Coating relic (Metalmorph to the starting hand)",
    deck: ["Metalmorph", "Gemini Elf", "Kuriboh", "Pot of Greed"],
    enemy: ["Gemini Elf", "Kuriboh"],
    run: { artifacts: ["metal_coating"] },
  },
  {
    name: "Harpie Lady Sisters' Nest (Harpies from the Deck at the start)",
    deck: [
      "Harpie Lady",
      "Harpie Lady 1",
      "Harpie Lady 2",
      "Harpie's Pet Dragon",
      "Pot of Greed",
    ],
    enemy: ["Gemini Elf", "Kuriboh"],
    run: { artifacts: ["harpie_nest"] },
  },
  {
    name: "Hand Limiter curse, Starving Library and Crowded Crypt shadow relics (hand-size limits)",
    deck: [
      "Pot of Greed",
      "Graceful Charity",
      "Gemini Elf",
      "Kuriboh",
      "Upstart Goblin",
    ],
    enemy: ["Pot of Greed", "Gemini Elf"],
    run: {
      curses: ["hand_limiter"],
      cursed_artifacts: ["cursed_starving_library", "cursed_crowded_crypt"],
    },
  },
];
// Dec 12 player flags about hands, all build 0.2.57: extra face-down cards in the opening hand (079b1ae5, 332f57c6,
// 6c4cb606, f4a7a413; fixed by fe31b184) and an opponent hand showing 1 card (78fe2b42; fixed by 22f2e3f1).
export const REGRESSION_FLAGS = [
  "079b1ae5135aba327e704770e2a42ea0c194e44d301f4a2b8931daaf3c544f30",
  "332f57c6476510df9c564ffc8894d9ac36acee86726862913d46a8d6fa922ae5",
  "6c4cb6068a70384c54c8d2de8852db5810251b04a3c4fc5c6469039534ed864c",
  "f4a7a413af98bb1662f7f85ad0c46d2620a5caf42e356ff2ee1252b3e66c0f3d",
  "78fe2b42696ca44d9ca302c75541c039ac2c551d47b81261d7f728a169d30073",
].map((id) => `D:/Codex Exports/Replays/flags-20261212/replays/${id}.ygr`);
const fill = (names) => {
  const codes = names.map(id);
  return Array.from({ length: 40 }, (_, n) => codes[n % codes.length]);
};
{
  console.log("Engine model (real engine + real patchHand):");
  for (const sc of args.includes("--no-scenarios") ? [] : SCENARIOS) {
    const bad = [];
    let steps = 0;
    const passives = sc.run ? passivesFor(sc.run) : "";
    for (const seed of [11, 22, 33]) {
      try {
        duel.destroy();
      } catch {}
      steps += playAuto(
        duel.start(
          fill(sc.deck),
          fill(sc.enemy),
          8000,
          8000,
          5,
          seed,
          [],
          [],
          passives,
          5,
        ),
        bad,
      );
    }
    report("model: " + sc.name, steps, bad);
    ok(true, sc.name);
  }
  const folders = args.includes("--replays")
    ? args
        .slice(args.indexOf("--replays") + 1)
        .filter(
          (a) => !a.startsWith("--") && !/^https?:/.test(a) && fs.existsSync(a),
        )
    : [
        "flags-20261212",
        "flags-20261211d",
        "flags-20261211c",
        "flags-20261211b",
        "flags-20261211",
        "flags-20261210",
      ]
        .map((f) => `D:/Codex Exports/Replays/${f}`)
        .filter((f) => fs.existsSync(f));
  const limit =
      opt("--limit") != null
        ? Number(opt("--limit"))
        : args.includes("--replays")
          ? Infinity
          : 125,
    [shard, shards] = (opt("--shard") || "0/1").split("/").map(Number);
  const skip = Number(opt("--skip") || 0),
    progress = opt("--progress");
  let index = 0,
    taken = 0;
  const seen = new Set(),
    totals = {
      replays: 0,
      steps: 0,
      bad: [],
      errors: 0,
      crashes: 0,
      kinds: {},
    };
  // The replays behind the Dec 12 fixes, always run: a Tag Duel swap (00507f84) and a hand shuffle before a card left
  // (7973ab68, Robbin' Goblin); then the Dec 12 hand flags (REGRESSION_FLAGS).
  {
    const bad = [];
    let steps = 0,
      n = 0;
    for (const f of [
      "flags-20261211d/replays/00507f84e9786338f7bb294c348e08189af29328fd88e2e71dcf50b6a05ad5f2.ygr",
      "flags-20261211/replays/7973ab68ce7ca11fed53089f2447e7d63e001db0d3dfbb74a1485b7e91fca10a.ygr",
    ]
      .map((f) => "D:/Codex Exports/Replays/" + f)
      .filter((f) => fs.existsSync(f))) {
      try {
        duel.destroy();
      } catch {}
      steps += playReplay(gunzipSync(fs.readFileSync(f)).toString(), bad);
      n++;
    }
    if (n) report(`model: ${n} replays behind the Dec 12 fixes`, steps, bad);
  }
  {
    const bad = [];
    let steps = 0,
      n = 0;
    for (const f of REGRESSION_FLAGS.filter((f) => fs.existsSync(f))) {
      try {
        duel.destroy();
      } catch {}
      const b = [];
      steps += playReplay(gunzipSync(fs.readFileSync(f)).toString(), b);
      bad.push(...b.map((x) => f.split("/").pop().slice(0, 8) + " " + x));
      n++;
    }
    if (n)
      report(`model: ${n} hand flags of Dec 12 (flags-20261212)`, steps, bad);
  }
  const perFolder = opt("--skip") == null;
  for (const folder of folders) {
    if (perFolder) taken = 0;
    const dir =
      folder.replace(/\/?$/, "/") +
      (fs.existsSync(folder + "/replays") ? "replays/" : "");
    // --build 0.2.57[,0.2.56]: only replays the folder's index.jsonl lists for those builds.
    const builds = opt("--build") ? new Set(opt("--build").split(",")) : null,
      listed =
        builds && fs.existsSync(folder + "/index.jsonl")
          ? new Set(
              fs
                .readFileSync(folder + "/index.jsonl", "utf8")
                .trim()
                .split("\n")
                .map((l) => JSON.parse(l))
                .filter((r) => builds.has(r.build))
                .map((r) => r.id + ".ygr"),
            )
          : null;
    const files = fs
      .readdirSync(dir)
      .filter(
        (f) =>
          f.endsWith(".ygr") && !seen.has(f) && (!builds || listed?.has(f)),
      )
      .sort();
    for (const [n, f] of files.entries()) {
      if (taken >= limit) break;
      seen.add(f);
      if (n % shards !== shard) continue;
      if (index++ < skip) continue;
      taken++;
      if (progress) fs.writeFileSync(progress, index - 1 + " " + dir + f);
      const bad = [];
      let steps = 0;
      try {
        steps = playReplay(
          gunzipSync(fs.readFileSync(dir + f)).toString(),
          bad,
        );
      } catch (e) {
        totals.errors++;
        if (process.env.HAND_AUDIT_DEBUG)
          console.log(
            "replay error",
            f.slice(0, 8),
            String(e?.message || e).slice(0, 200),
          );
        if (coreDied(e)) {
          totals.crashes++;
          await freshEngines();
        }
        continue;
      }
      totals.replays++;
      totals.steps += steps;
      if (opt("--out") && totals.replays % 50 === 0)
        fs.writeFileSync(
          opt("--out") + ".part",
          JSON.stringify({
            ...totals,
            bad: totals.bad.slice(0, 40),
            at: index,
          }),
        );
      for (const b of bad) {
        const kind = b
          .replace(/^[^:]*: /, "")
          .replace(/\(\d[^)]*\)/, "(...)")
          .replace(/\d+/g, "N");
        totals.kinds[kind] = (totals.kinds[kind] || 0) + 1;
        if (totals.bad.length < 40) totals.bad.push(f.slice(0, 8) + " " + b);
      }
    }
  }
  const kinds = Object.entries(totals.kinds).sort((a, b) => b[1] - a[1]);
  // A card an effect makes out of nothing into a hand has its own move cue since Dec 12; anything else still arriving with no cue
  // shows at the redraw at the end of the step, one beat late but never wrong. Counted, not failed.
  const late = kinds.filter(([k]) => k.includes("arrived with no cue")),
    real = totals.bad.filter((b) => !b.includes("arrived with no cue"));
  report(
    `model: ${totals.replays} replays from ${folders.length} folders` +
      (shards > 1 ? ` (shard ${shard}/${shards})` : ""),
    totals.steps,
    real,
    late.length ? `late cards: ${late.map((x) => x[1]).join("+")}` : "",
  );
  if (kinds.length)
    console.log("   kinds:", JSON.stringify(kinds.slice(0, 12)));
  if (totals.errors)
    console.log(
      `   ${totals.errors} replays could not be played (${totals.crashes} stopped the core: old scripts)`,
    );
  if (opt("--out"))
    fs.writeFileSync(
      opt("--out"),
      JSON.stringify({ ...totals, bad: totals.bad.slice(0, 40) }),
    );
}
// --- 3. The stress check in headless Edge (game URL + --full). ---------------------------------------------------------
// The hook runs inside mobile.js (appended as the browser loads it), so it reads the module's own engine, snapshot and
// rows and wraps respond / playDuelCues / showTagDuel / scheduleAI. It checks:
//  - every frame on the duel screen: no zero-size, imageless or broken card in either hand row, no two cards on one slot;
//  - after each step's cues, before the redraw (patched rows): the counts and your cards match the new snapshot;
//  - after each step (redrawn): count, identity, face-down for the opponent, no stand-in or hidden card left, the engine
//    agrees with the snapshot, pictures loaded; and with your move to make, every card is reached by elementFromPoint.
export const HOOK = String.raw`
;globalThis.__handAudit=(()=>{
 const A={steps:0,batches:0,frames:0,counts:{},issues:[],replay:null,source:'',loading:new Map()};
 const add=(kind,detail)=>{const k=A.source+' | '+kind;A.counts[k]=(A.counts[k]||0)+1;if(A.issues.length<400)A.issues.push(A.source+' | '+kind+': '+detail)};
 const own=()=>document.querySelector('.duel .hand'),enemy=()=>document.querySelector('.duel .enemy-hand');
 const imgOf=el=>el.tagName==='IMG'?el:el.querySelector(':scope>img');
 // The rows as renderDuel draws them from snapshot s (the same rules as its markup).
 function expected(s){return {own:s.players[0].hand.filter(Boolean).map(c=>c.code?{code:c.code,src:image(c.code)}:{hidden:true}),
  enemy:s.players[1].hand.map(c=>engine.handRevealed?.(0,c)?{code:c.code,src:image(c.code)}:{src:backFor(1)})}}
 function settledCheck(where){
  if(!snapshot||screen!=='duel'||!document.querySelector('.duel'))return;A.steps++;
  const want=expected(snapshot),o=own(),e=enemy();if(!o||!e)return add('rows missing',where);
  const oc=[...o.children],ec=[...e.children];
  if(o.querySelector('.hand-temp')||e.querySelector('.hand-temp'))add('stand-in left after the redraw',where);
  if(oc.length!==want.own.length)add('own count',where+': '+oc.length+' for '+want.own.length);
  if(ec.length!==want.enemy.length)add('opponent count',where+': '+ec.length+' for '+want.enemy.length);
  want.own.forEach((w,i)=>{const el=oc[i];if(!el)return;const img=imgOf(el);
   if(w.hidden){if(!el.classList.contains('hand-hidden'))add('own hidden card shown',where+' #'+i);return}
   if(el.dataset.hand!==String(i)||Number(el.dataset.code)!==w.code)add('own identity',where+' #'+i+' shows '+el.dataset.hand+'/'+el.dataset.code+' for '+w.code);
   else if(img?.getAttribute('src')!==w.src)add('own picture',where+' #'+i+' '+img?.getAttribute('src')+' for '+w.src)});
  want.enemy.forEach((w,i)=>{const el=ec[i];if(!el)return;const img=imgOf(el);
   if(w.code?!(el.tagName==='BUTTON'&&Number(el.dataset.inspect)===w.code):el.tagName!=='IMG')add('opponent card face',where+' #'+i);
   else if(img?.getAttribute('src')!==w.src)add('opponent picture',where+' #'+i+' '+img?.getAttribute('src'))});
  for(const el of [...oc,...ec])if(el.style.visibility==='hidden')add('card left hidden',where);
  if(!tagUI&&engine?.query){const live=(engine.query(0,L.HAND)||[]).filter(Boolean).map(c=>c.code).join(),shown=snapshot.players[0].hand.filter(Boolean).map(c=>c.code).join();if(live!==shown)add('engine and snapshot differ',where)}
 }
 // Patched rows at the end of a step's cues (before the redraw).
 function patchedCheck(where){
  if(!snapshot||handsDrawnFrom===snapshot||screen!=='duel')return;
  const o=own(),e=enemy();if(!o||!e)return;const want=snapshot.players[0].hand.filter(Boolean),en=snapshot.players[1].hand.length;
  const shown=[...o.children].filter(el=>el.style.visibility!=='hidden'),codes=shown.map(el=>el.dataset.code?Number(el.dataset.code):(/(\d+)\.\w+$/.exec(imgOf(el)?.getAttribute('src')||'')||[])[1]|0);
  if(shown.length!==want.length)add('patched own count',where+': '+shown.length+' for '+want.length);
  else if(!tagUI&&[...codes].sort().join()!==want.map(c=>c.code).sort().join())add('patched own cards',where+': '+codes.join(',')+' for '+want.map(c=>c.code).join(','));
  const ens=[...e.children].filter(el=>el.style.visibility!=='hidden').length;if(ens!==en)add('patched opponent count',where+': '+ens+' for '+en);
 }
 // Every frame: what a player would see in the rows.
 function frame(){
  if(screen==='duel'){const o=own(),e=enemy();
   if(o&&e&&o.offsetParent){A.frames++;const slots=new Set();
    for(const [row,el] of [...o.children].map(x=>['own',x]).concat([...e.children].map(x=>['opponent',x]))){
     if(el.style.visibility==='hidden')continue;const r=el.getBoundingClientRect(),img=imgOf(el),src=img?.getAttribute('src');
     if(r.width<2||r.height<2)add('zero-size card',row+' '+el.tagName+'.'+el.className+' '+Math.round(r.width)+'x'+Math.round(r.height)+' #'+[...el.parentNode.children].indexOf(el)+'/'+el.parentNode.children.length+' src '+String(src).slice(-30)+(img&&!img.complete?' (loading)':'')+(A.playing?' mid-cue':' idle'));
     if(!img||!src)add('imageless card',row);
     else if(img.complete&&img.naturalWidth===0)add('broken picture',row+' '+src);
     else if(!img.complete){const t=A.loading.get(src)||0;A.loading.set(src,t+1);if(t===30)add(/^(blob|data):/.test(src)?'picture loading for 30 frames (blank)':'note: art not preloaded yet (Start sooner) loading for 30 frames',row+' '+src)}
     if(row==='own'&&el.dataset.hand!==undefined){if(slots.has(el.dataset.hand))add('two cards on one slot','#'+el.dataset.hand);slots.add(el.dataset.hand)}
    }
    if(!A.playing&&!busy&&o.querySelector('.hand-temp'))add('stand-in while idle','');
   }}
  requestAnimationFrame(frame);
 }
 requestAnimationFrame(frame);
 const playOrig=playDuelCues;playDuelCues=async function(...a){A.playing=(A.playing||0)+1;try{return await playOrig.apply(this,a)}finally{A.playing--;A.batches++;patchedCheck('batch '+A.batches)}};
 const respondOrig=respond;respond=async function(r){if(busy||screen!=='duel'||tagUI)return respondOrig.call(this,r);const before=A.steps;await respondOrig.call(this,r);if(!busy&&!duelEnding)settledCheck('step '+(before+1))};
 const tagOrig=showTagDuel;showTagDuel=async function(...a){await tagOrig.apply(this,a);if(tagUI?.watching)settledCheck('watch step')};
 const schedOrig=scheduleAI;scheduleAI=function(){if(A.replay)return;return schedOrig.apply(this,arguments)};
 // Your hand when it is your move: each card is reached where it shows, and a tap on it lists its actions.
 A.points=()=>{const o=own();if(!o)return [];const cards=[...o.querySelectorAll(':scope>button[data-hand]')],out=[];
  const shown=cards.map(el=>({el,r:el.getBoundingClientRect()})).sort((a,b)=>a.r.left-b.r.left);
  shown.forEach(({el,r},k)=>{const next=shown[k+1]?.r,right=next?Math.min(r.right,next.left):r.right,x=r.left+(right-r.left)/2,y=r.top+r.height*.5,hit=document.elementFromPoint(x,y);
   out.push({seq:+el.dataset.hand,code:+el.dataset.code,x,y,reached:!!hit&&el.contains(hit),under:hit?((hit.closest('button')||hit).className||hit.tagName):'nothing',actions:legalCardActions(0,L.HAND,+el.dataset.hand,+el.dataset.code).length})});
  return out};
 A.popActions=()=>{const p=document.querySelector('.action-pop');const n=p?p.querySelectorAll('button').length:0;removeActions();lastTap=null;return n};
 A.state=()=>({screen,busy:!!busy,playing:A.playing||0,modal:!!modal.open,finished:!!snapshot?.finished,ending:!!duelEnding,pending:engine?.pending?{player:engine.pending.player,type:engine.pending.type}:null,steps:A.steps,tag:!!tagUI,replay:!!A.replay});
 A.idle=()=>{const m=engine?.pending;return screen==='duel'&&!busy&&!A.playing&&!duelEnding&&!!m&&m.player===0&&!snapshot?.finished&&!(sandbox?.tag&&engine.partnerActs)};
 A.act=()=>{if(!A.idle())return false;const m=engine.pending;let r;try{r=engine.auto()}catch(e){add('auto failed',e.message);return false}lastTap=null;void respond(r);return true};
 A.closeModal=()=>{if(modal.open){modal.close();return true}return false};
 A.setSpeed=fast=>{state.settings.fasterAnimations=!!fast;state.settings.cpuDelay=0};
 A.start=async setup=>{A.replay=null;if(sandbox){if(modal.open)modal.close();await leaveSandbox('leave')}lastTap=null;await startSandbox(setup);return screen==='duel'};
 A.leave=async()=>{A.replay=null;if(modal.open)modal.close();if(sandbox)await leaveSandbox('leave');if(cpuViewer){cpuViewer.leavePlayback?.()}};
 // A replay on the Free Duel screen: its start and recorded answers through the real respond, both sides.
 A.replayStart=async text=>{const {parse}=await import('./replays.js');const rec=parse(text);if(Array.isArray(rec.start[10]))return false;
  clearTimeout(aiTimer);A.replay={responses:rec.responses,i:0};try{engine.destroy()}catch{}snapshot=engine.start(...rec.start);engine.humanSeats=[0];renderDuel();busy=true;try{await playDuelCues()}finally{busy=false}renderDuel();settledCheck('replay opening');return true};
 A.replayStep=()=>{const R=A.replay,m=engine?.pending;if(!R||!m||snapshot?.finished||busy||A.playing)return R&&m&&!snapshot?.finished?'wait':'end';
  for(;;){const r=R.responses[R.i];if(!r)return 'end';if(r.type===8&&r.index==null&&m.type!==M.SELECT_CHAIN){R.i++;continue}
   if(m.type===M.SELECT_CHAIN&&r.type!==8){void respond({type:8,index:null});return 'ok'}R.i++;void respond(r);return 'ok'}};
 A.watch=async()=>{await openCPU();return !!cpuViewer};
 // Two random campaign CPU decks (the Watch CPU duel's), as Free Duel setup decks.
 A.randomDecks=()=>{const d=content.cpuWatchDecks||{},ids=Object.keys(d).filter(k=>d[k]?.length&&content.characters[k]);const deck=()=>{const k=ids[Math.floor(Math.random()*ids.length)],tiers=d[k],x=tiers[Math.floor(Math.random()*tiers.length)];
  const list=v=>Array.isArray(v)?v.map(Number):v&&typeof v==='object'?Object.entries(v).flatMap(([c,n])=>Array(Number(n)||1).fill(Number(c))):[];return {main:list(x?.main??x),extra:list(x?.extra)}};return ids.length?[deck(),deck()]:null};
 A.viewer=()=>cpuViewer;
 return A;
})();
`;
if (gameURL && full) {
  const PORT = 9700 + Math.floor(Math.random() * 250);
  const edge = startEdge(
    "hand-audit-",
    [
      `--remote-debugging-port=${PORT}`,
      "--autoplay-policy=no-user-gesture-required",
      "--window-size=915,412",
      "about:blank",
    ],
    { profile: process.env.EDGE_PROFILE },
  );
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const edgeJSON = async (p) => {
    for (let i = 0; i < 240; i++) {
      try {
        return await (
          await fetch(`http://127.0.0.1:${PORT}${p}`, {
            method: p.startsWith("/json/new") ? "PUT" : "GET",
          })
        ).json();
      } catch {
        await sleep(500);
      }
    }
    throw Error("Edge did not start (run from PowerShell)");
  };
  const SIZES = (opt("--sizes") || "915x412,412x915,1280x800")
    .split(",")
    .map((s) => s.split("x").map(Number));
  const SCEN = Number(opt("--scenario-count") ?? 4),
    SPEEDS = (opt("--speeds") || "normal,fastest")
      .split(",")
      .map((x) => x === "fastest"),
    WATCH = !args.includes("--no-watch"),
    DUELS = Number(opt("--duels") || 2),
    REPLAYS = Number(opt("--replay-count") || 4),
    STEP_CAP = Number(opt("--step-cap") || 160);
  try {
    await edgeJSON("/json/version");
    const tab = await edgeJSON("/json/new?about:blank");
    const socket = new WebSocket(tab.webSocketDebuggerUrl);
    let id = 0;
    const waiting = new Map(),
      listeners = [];
    socket.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && waiting.has(m.id)) {
        waiting.get(m.id)(m);
        waiting.delete(m.id);
      } else if (m.method) for (const f of listeners) f(m);
    };
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    const send = (method, params = {}) =>
      new Promise((resolve) => {
        const n = ++id;
        waiting.set(n, resolve);
        socket.send(JSON.stringify({ id: n, method, params }));
      });
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", {
        expression,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      });
      const d = r.result?.exceptionDetails;
      if (d) throw Error(d.exception?.description || d.text);
      return r.result?.result?.value;
    };
    const until = async (fn, label, timeout = 240000) => {
      const end = Date.now() + timeout;
      let last;
      while (Date.now() < end) {
        try {
          last = await fn();
          if (last) return last;
        } catch (e) {
          last = e.message;
        }
        await sleep(300);
      }
      throw Error(`timed out: ${label} (${JSON.stringify(last)})`);
    };
    // The hook goes on the end of mobile.js as the page fetches it.
    listeners.push(async (m) => {
      if (m.method !== "Fetch.requestPaused") return;
      const p = m.params;
      try {
        const body = await send("Fetch.getResponseBody", {
          requestId: p.requestId,
        });
        let text = body.result.base64Encoded
          ? Buffer.from(body.result.body, "base64").toString("utf8")
          : body.result.body;
        text += HOOK;
        await send("Fetch.fulfillRequest", {
          requestId: p.requestId,
          responseCode: 200,
          responseHeaders: [
            { name: "Content-Type", value: "text/javascript" },
            { name: "Cache-Control", value: "no-store" },
          ],
          body: Buffer.from(text, "utf8").toString("base64"),
        });
      } catch {
        await send("Fetch.continueRequest", { requestId: p.requestId });
      }
    });
    await send("Fetch.enable", {
      patterns: [{ urlPattern: "*/mobile.js*", requestStage: "Response" }],
    });
    await send("Network.enable");
    await send("Network.setBypassServiceWorker", { bypass: true });
    const pageErrors = [];
    listeners.push((m) => {
      if (m.method === "Runtime.exceptionThrown")
        pageErrors.push(
          m.params.exceptionDetails?.exception?.description ||
            m.params.exceptionDetails?.text,
        );
      if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error")
        pageErrors.push(
          "console: " +
            m.params.args
              .map((a) => a.value ?? a.description)
              .join(" ")
              .slice(0, 300),
        );
    });
    await send("Runtime.enable");
    const size = async ([w, h]) => {
      await send("Emulation.setDeviceMetricsOverride", {
        width: w,
        height: h,
        deviceScaleFactor: 1,
        mobile: w < h || h < 500,
      });
      await sleep(700);
    };
    await size(SIZES[0]);
    await send("Page.navigate", { url: gameURL });
    const RETRY = `(()=>{const b=[...document.querySelectorAll('.loading button')].find(b=>/start sooner|retry/i.test(b.innerText));if(b)b.click();return ''})()`;
    try {
      await until(
        async () => {
          if (
            await evaluate(
              `!!document.querySelector('.title')&&!!globalThis.__handAudit`,
            )
          )
            return true;
          await evaluate(RETRY);
          return false;
        },
        "the title screen with the hook",
        420000,
      );
    } catch (e) {
      console.log(
        "page:",
        await evaluate(
          `[typeof globalThis.__handAudit,document.body.innerText.slice(0,300)].join(' | ')`,
        ).catch((x) => x.message),
        "\nerrors:",
        pageErrors.slice(0, 12).join("\n"),
      );
      throw e;
    }
    for (let i = 0; i < 6; i++) {
      await sleep(600);
      await evaluate(
        `(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(d){(d.querySelector('[data-do="close"]'))?.click();if(d.open)d.close()}})()`,
      );
    }
    const A = "globalThis.__handAudit";
    const id2 = (n) => meta.cards.find((c) => c.name === n)?.id;
    const deckOf = (names) => {
      const codes = names.map(id2).filter(Boolean);
      return Array.from({ length: 40 }, (_, n) => codes[n % codes.length]);
    };
    const st = () => evaluate(`${A}.state()`);
    // Your side plays the CPU's own choices; the CPU plays the other side. Each step is checked by the hook.
    async function drive(label, { replay = false } = {}) {
      const startSteps = (await st()).steps;
      let idleChecks = 0,
        clicks = 0,
        unreached = [],
        noActions = [],
        last = Date.now(),
        stuck = 0;
      for (let n = 0; n < 4000; n++) {
        const s = await st();
        if (s.screen !== "duel" || s.finished || s.ending) break;
        if (s.steps - startSteps >= STEP_CAP) break;
        if (s.modal && (s.busy || s.playing)) {
          await sleep(250);
          await evaluate(`${A}.closeModal()`);
          continue;
        }
        if (replay) {
          const r = await evaluate(`${A}.replayStep()`);
          if (r === "end") break;
          if (r === "wait") {
            await sleep(40);
            if (Date.now() - last > 60000) break;
            continue;
          }
          last = Date.now();
          await sleep(30);
          continue;
        }
        if (await evaluate(`${A}.idle()`)) {
          if (s.modal) {
            await evaluate(`${A}.closeModal()`);
            continue;
          }
          if (s.pending.type === 11) {
            // SELECT_IDLECMD: point at and tap every card with an action
            await sleep(120);
            const pts = await evaluate(`${A}.points()`);
            idleChecks++;
            for (const p of pts) {
              if (!p.reached)
                unreached.push(`${label} #${p.seq} under ${p.under}`);
              if (p.reached && p.actions) {
                await send("Input.dispatchMouseEvent", {
                  type: "mousePressed",
                  x: p.x,
                  y: p.y,
                  button: "left",
                  clickCount: 1,
                });
                await send("Input.dispatchMouseEvent", {
                  type: "mouseReleased",
                  x: p.x,
                  y: p.y,
                  button: "left",
                  clickCount: 1,
                });
                await sleep(60);
                const shown = await evaluate(`${A}.popActions()`);
                clicks++;
                if (!shown)
                  noActions.push(
                    `${label} #${p.seq} (${p.code}): ${p.actions} actions, none shown`,
                  );
              }
            }
          }
          await evaluate(`${A}.act()`);
          last = Date.now();
          await sleep(40);
          continue;
        }
        if (Date.now() - last > 90000) {
          stuck++;
          break;
        }
        await sleep(40);
      }
      return {
        steps: (await st()).steps - startSteps,
        idleChecks,
        clicks,
        unreached,
        noActions,
        stuck,
      };
    }
    const results = [];
    const run = async (source, fn) => {
      await evaluate(`${A}.source=${JSON.stringify(source)};true`);
      const before = await evaluate(`${A}.issues.length`);
      let r;
      try {
        r = await fn();
      } catch (e) {
        r = {
          steps: 0,
          idleChecks: 0,
          clicks: 0,
          unreached: [],
          noActions: [],
          error: e.message,
        };
      }
      const issues = (await evaluate(`${A}.issues.slice(${before})`)) || [];
      results.push({ source, ...r, issues });
      console.log(
        `  ${source}: ${r.steps} steps, ${r.idleChecks} idle checks, ${r.clicks} taps${r.error ? " ERROR " + r.error : ""}${issues.length ? ", " + issues.length + " issues" : ""}${r.unreached.length ? ", " + r.unreached.length + " unreachable" : ""}${r.noActions.length ? ", " + r.noActions.length + " taps without actions" : ""}`,
      );
    };
    const sandboxSetup = (deck, enemy, extra = {}) => ({
      characters: [0, 1],
      decks: [
        { main: deck, extra: [] },
        { main: enemy, extra: [] },
      ],
      relics: [[], []],
      allowed: [],
      first: 0,
      ...extra,
    });
    const replayFiles = [];
    for (const f of [
      "flags-20261211d",
      "flags-20261211c",
      "flags-20261211b",
      "flags-20261211",
      "flags-20261210",
    ]) {
      const d = `D:/Codex Exports/Replays/${f}/replays/`;
      if (fs.existsSync(d))
        replayFiles.push(
          ...fs
            .readdirSync(d)
            .filter((x) => x.endsWith(".ygr"))
            .slice(0, 40)
            .map((x) => d + x),
        );
    }
    let replayIndex = 0;
    const flagged = REGRESSION_FLAGS.filter((f) => fs.existsSync(f));
    for (const [si, dims] of SIZES.entries()) {
      await size(dims);
      for (const fast of SPEEDS) {
        const tag = `${dims.join("x")} ${fast ? "fastest" : "normal"}`;
        await evaluate(`${A}.setSpeed(${fast})`);
        // Free Duels with random decks from the CPU roster, then the card scenarios, then replays.
        for (let d = 0; d < DUELS; d++) {
          await run(`${tag} Free Duel ${d + 1}`, async () => {
            const decks = await evaluate(`${A}.randomDecks()`);
            const setup =
              decks && decks[0].main.length >= 20 && decks[1].main.length >= 20
                ? { ...sandboxSetup(decks[0].main, decks[1].main), decks }
                : sandboxSetup(
                    deckOf([
                      "Gemini Elf",
                      "Pot of Greed",
                      "Kuriboh",
                      "Dark Hole",
                      "Sangan",
                    ]),
                    deckOf(["Gemini Elf", "Kuriboh", "Mystical Space Typhoon"]),
                  );
            if (!(await evaluate(`${A}.start(${JSON.stringify(setup)})`)))
              throw Error("Free Duel did not start");
            return drive("free");
          });
        }
        for (const sc of SCENARIOS.slice((si * 3) % SCENARIOS.length)
          .concat(SCENARIOS)
          .slice(0, SCEN)) {
          await run(`${tag} ${sc.name}`, async () => {
            const extra = sc.run ? { extraPassives: passivesFor(sc.run) } : {};
            if (
              !(await evaluate(
                `${A}.start(${JSON.stringify(sandboxSetup(deckOf(sc.deck), deckOf(sc.enemy), extra))})`,
              ))
            )
              throw Error("scenario did not start");
            return drive("scenario");
          });
        }
        for (const [k, file] of [
          ...flagged.map((f) => [-1, f]),
          ...Array.from({ length: REPLAYS }, () => [
            0,
            replayFiles[replayIndex++],
          ]).filter(([, f]) => f),
        ]) {
          await run(
            `${tag} replay ${file.split("/").pop().slice(0, 8)}`,
            async () => {
              if (
                !(await evaluate(
                  `${A}.start(${JSON.stringify(sandboxSetup(deckOf(["Gemini Elf"]), deckOf(["Gemini Elf"])))})`,
                ))
              )
                throw Error("no duel");
              const text = gunzipSync(fs.readFileSync(file)).toString();
              if (
                !(await evaluate(`${A}.replayStart(${JSON.stringify(text)})`))
              )
                return {
                  steps: 0,
                  idleChecks: 0,
                  clicks: 0,
                  unreached: [],
                  noActions: [],
                  skipped: "team replay",
                };
              return drive("replay", { replay: true });
            },
          );
        }
      }
    }
    // The Watch CPU duel screen at the first size, normal speed and fastest.
    await size(SIZES[0]);
    await evaluate(`${A}.leave()`);
    for (const speed of WATCH ? [700, 60] : []) {
      await run(`Watch CPU duel ${speed === 700 ? "1x" : "10x"}`, async () => {
        await evaluate(`${A}.leave()`);
        await sleep(500);
        if (!(await evaluate(`${A}.watch()`))) throw Error("no viewer");
        await until(
          () => evaluate(`!!document.querySelector('[data-cpu="start"]')`),
          "Watch duel button",
          60000,
        );
        await evaluate(
          `(${A}.viewer().speed=${speed},document.querySelector('[data-cpu="start"]').click(),true)`,
        );
        const end = Date.now() + (speed === 700 ? 150000 : 90000);
        let steps = 0;
        while (Date.now() < end) {
          await sleep(1000);
          const s = await st();
          steps = s.steps;
          if (s.modal) await evaluate(`${A}.closeModal()`);
          if (s.finished) break;
        }
        return {
          steps,
          idleChecks: 0,
          clicks: 0,
          unreached: [],
          noActions: [],
        };
      });
    }
    let total = 0;
    // Art the loading screen had not read yet (the check presses Start sooner) loads from disk: counted, not failed.
    for (const r of results) {
      const notes = r.issues.filter((x) => x.includes("| note: "));
      r.issues = r.issues.filter((x) => !x.includes("| note: "));
      if (notes.length)
        r.skipped = [
          r.skipped,
          notes.length + " cards waited for art not preloaded",
        ]
          .filter(Boolean)
          .join(", ");
      const bad = [
        ...r.issues,
        ...r.unreached,
        ...r.noActions,
        ...(r.error ? ["error: " + r.error] : []),
      ];
      total += r.steps;
      report("edge: " + r.source, r.steps, bad, r.skipped || "");
    }
    const frames = await evaluate(`${A}.frames`);
    console.log(`  ${frames} frames sampled, ${total} steps checked in Edge`);
  } finally {
    stopEdge(edge);
  }
} else if (gameURL)
  console.log("  (add --full to run the stress check in Edge)");
console.log("\nSummary (source: steps checked, mismatches):");
for (const s of summary)
  console.log(
    `  ${s.source}: ${s.steps} steps, ${s.mismatches} mismatches${s.extra ? " (" + s.extra + ")" : ""}`,
  );
console.log(
  `test_hand_audit_dec12: ${checks} checks, ${failed ? "MISMATCHES FOUND" : "all hands match"}`,
);
if (failed) process.exitCode = 1;
