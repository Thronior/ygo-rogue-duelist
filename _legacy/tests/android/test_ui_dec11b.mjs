// Player review Dec 11 evening (UI). Runs the duel board reconciler (duel-dom.js) and patchHand (mobile.js) in headless
// Edge, so run it from PowerShell (Edge started from Git Bash fails silently on this machine):
//   runtime/ai/node.exe android/test_ui_dec11b.mjs
// 1. Hand rows, flags 6e472203 (Tristan, turn 1: more cards shown than the 6 in hand), 91107651 ("I don't see the
//    opponent's hand cards") and dd9678d4 ("Hand is not displaying properly for both CPU and self"), all build 0.2.57.
//    6e472203 is the opening double count fixed in fe31b184. The other two also hit a second cause: when the CPU played
//    a card from the middle of its hand, patchHand took that card back out of the row, and the next redraw
//    (renderDuelDOM) wiped every card back beside the missing one (a rule meant for a single card picture in a zone),
//    so the opponent's hand showed 1 card from then on. Each replay is played in the engine; its cues and snapshots go
//    through the real patchHand and renderDuelDOM, and after every step the rows must hold the snapshot's hand sizes.
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { startEdge, stopEdge } from "../tools/temp_folders.mjs";
import { MobileDuel, M, L } from "./web/duel.js";
import { parse } from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// --- Edge --------------------------------------------------------------------------------------------------------------
const PORT = 9600 + Math.floor(Math.random() * 300);
const edge = startEdge("ui-dec11b-", [
  `--remote-debugging-port=${PORT}`,
  "about:blank",
]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function edgeJSON(p) {
  for (let i = 0; i < 60; i++) {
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
}
let evaluate;
try {
  await edgeJSON("/json/version");
  const tab = await edgeJSON("/json/new?about:blank");
  const socket = new WebSocket(tab.webSocketDebuggerUrl);
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      waiting.get(m.id)(m);
      waiting.delete(m.id);
    }
  };
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  evaluate = async (expression) => {
    const r = await new Promise((resolve) => {
      const n = ++id;
      waiting.set(n, resolve);
      socket.send(
        JSON.stringify({
          id: n,
          method: "Runtime.evaluate",
          params: { expression, returnByValue: true },
        }),
      );
    });
    const d = r.result?.exceptionDetails;
    if (d) throw Error(d.exception?.description || d.text);
    return r.result.result.value;
  };

  // The page gets the reconciler (current and HEAD, to show the test catches the bug) and patchHand as written.
  const domNow = read("android/web/duel-dom.js").replace(/^export /gm, "");
  let domHead = null;
  try {
    domHead = execFileSync(
      "git",
      ["-C", root, "show", "HEAD:android/web/duel-dom.js"],
      { encoding: "utf8" },
    ).replace(/^export /gm, "");
  } catch {}
  const src = read("android/web/mobile.js"),
    start = src.indexOf("function patchHand(cue){"),
    end = src.indexOf("\nfunction showMovedCard");
  ok(start > 0 && end > start, "patchHand found");
  await evaluate(`window.L=${JSON.stringify({ HAND: L.HAND, DECK: L.DECK, MZONE: L.MZONE, SZONE: L.SZONE, GRAVE: L.GRAVE })};
  window.board=(dom,guard=true)=>{const make=new Function(dom+';return renderDuelDOM')();let snapshot=null,handsDrawnFrom=null;
   const image=c=>'card-'+c+'.jpg',backFor=()=>'back.jpg';
   const patchHand=new Function('document','L','image','backFor','get','guard',${JSON.stringify("return " + src.slice(start, end).replace("if(handsDrawnFrom===snapshot)return;", "{const s=get();if(guard&&s.drawn===s.snap)return;}"))})(document,L,image,backFor,()=>({drawn:handsDrawnFrom,snap:snapshot}),guard);
   const app=document.createElement('div');document.body.append(app);
   const html=s=>'<div class="duel"><div class="enemy-hand">'+s.enemy.map(()=>'<img src="back.jpg" alt="Hidden card">').join('')+'</div><div class="mat"></div><div class="hand">'+s.own.map((c,i)=>c?'<button data-hand="'+i+'" data-code="'+c+'"><img src="card-'+c+'.jpg" alt=""></button>':'<button type="button" class="hand-hidden"><img src="back.jpg" alt=""></button>').join('')+'</div></div>';
   const rows=()=>[app.querySelectorAll('.hand>button').length,app.querySelectorAll('.enemy-hand>img').length];
   return {setSnapshot:s=>{snapshot=s},render(){handsDrawnFrom=snapshot;app.querySelectorAll('.hand-temp').forEach(n=>n.remove());make(app,html(snapshot))},patchHand:c=>patchHand(c),rows,remove(){app.remove()}}};true`);

  // --- 1a. The reconciler on its own: a card leaves the middle of a row of card backs. --------------------------------
  const middle = (dom) =>
    evaluate(`(()=>{const b=board(${JSON.stringify(dom)});const s=n=>({own:[],enemy:Array(n).fill(0)});b.setSnapshot(s(5));b.render();
  b.setSnapshot(s(4));b.patchHand({kind:'move',from:{controller:1,location:L.HAND,sequence:2},to:{controller:1,location:L.MZONE,sequence:0}});b.render();const after=b.rows()[1];b.render();const again=b.rows()[1];b.remove();return [after,again]})()`);
  const [after, again] = await middle(domNow);
  ok(
    after === 4 && again === 4,
    `flag 91107651: the CPU plays its 3rd of 5 hand cards, the opponent's row shows 4 (shows ${after}, then ${again})`,
  );
  if (domHead && domHead !== domNow) {
    const [was] = await middle(domHead);
    ok(was === 1, `before the fix the row showed 1 card (shows ${was})`);
  }
  // A cue's own picture in a zone is still dropped for the settled card (the rule's purpose).
  ok(
    await evaluate(`(()=>{const make=new Function(${JSON.stringify(domNow)}+';return renderDuelDOM')(),app=document.createElement('div');document.body.append(app);
  const z=a=>'<div class="mat"><div class="zone" data-zone="0,4,0"><img src="'+a+'"></div><div class="slot"><img src="'+a+'"></div></div>';make(app,z('a.jpg'));
  for(const box of app.querySelectorAll('.zone,.slot')){box.querySelector('img').remove();const cue=document.createElement('img');cue.src='cue.jpg';box.prepend(cue)}
  make(app,z('b.jpg'));const r=[...app.querySelectorAll('img')].map(i=>i.getAttribute('src')).join();app.remove();return r==='b.jpg,b.jpg'})()`),
    "a cue picture in a zone is replaced by the settled card, not kept beside it",
  );

  // Engine side: hand sizes after each step, and the draw/move cues the screen plays for it.
  const meta = json("android/web/content.json"),
    data = json("android/web/engine-data.json"),
    scripts = json("android/web/scripts.json");
  const duel = await new MobileDuel([
    ...meta.cards,
    ...(meta.tokenCards || []),
  ]).init([data, scripts]);
  const hands = (s) => ({
    own: s.players[0].hand.filter(Boolean).map((c) => c.code || 0),
    enemy: s.players[1].hand.filter(Boolean).map(() => 0),
  });
  const cuesOf = () =>
    duel.visuals
      .splice(0)
      .filter((c) => c.kind === "move" || c.kind === "draw")
      .map((c) => ({
        kind: c.kind,
        code: c.code || 0,
        from: c.from && {
          controller: c.from.controller,
          location: c.from.location,
          sequence: c.from.sequence,
        },
        to: c.to && {
          controller: c.to.controller,
          location: c.to.location,
          sequence: c.to.sequence,
        },
      }));
  // Solo duel (startDuel): the board is drawn from the opening snapshot, then the opening cues play; after each answer
  // the cues play on the old board and renderDuel draws the new snapshot.
  const run = (steps, dom, guard = true) =>
    evaluate(`(()=>{const b=board(${JSON.stringify(dom)},${guard}),steps=${JSON.stringify(steps)},bad=[];
  for(const [i,s] of steps.entries()){b.setSnapshot(s.snap);if(s.opening)b.render();for(const c of s.cues)b.patchHand(c);if(!s.opening)b.render();
   const [own,enemy]=b.rows();if(own!==s.snap.own.length||enemy!==s.snap.enemy.length)bad.push('step '+i+': shows '+own+'/'+enemy+' for '+s.snap.own.length+'/'+s.snap.enemy.length)}
  b.remove();return bad})()`);

  // --- 1b. The three flagged replays, step by step (when the review folder is present). --------------------------------
  const folder = "D:/Codex Exports/Replays/flags-20261211b/";
  if (fs.existsSync(folder)) {
    const flags = fs
      .readFileSync(folder + "behaviour-flags.jsonl", "utf8")
      .trim()
      .split("\n")
      .map(JSON.parse);
    for (const [prefix, who] of [
      ["6e472203", "Tristan, turn 1"],
      ["91107651", "turn 3"],
      ["dd9678d4", "turn 3"],
    ]) {
      const f = flags.find((f) => f.replay_id.startsWith(prefix));
      if (!f) continue;
      const rec = parse(
        gunzipSync(fs.readFileSync(folder + f.replay_file)).toString(),
      );
      const steps = [
        {
          snap: hands(duel.start(...rec.start)),
          cues: cuesOf(),
          opening: true,
        },
      ];
      for (
        let i = 0, n = 0;
        i < rec.responses.length && n < f.report.step;
        i++
      ) {
        const m = duel.pending,
          r = rec.responses[i];
        if (!m) break;
        if (r.type === 8 && r.index == null && m.type !== M.SELECT_CHAIN)
          continue;
        if (m.type === M.SELECT_CHAIN && r.type !== 8) {
          duel.respond({ type: 8, index: null });
          i--;
          continue;
        }
        steps.push({ snap: hands(duel.respond(r)), cues: cuesOf() });
        n++;
      }
      const bad = await run(steps, domNow),
        last = steps.at(-1).snap;
      ok(
        bad.length === 0,
        `flag ${prefix} (${who}): every step shows the hands as they are (${bad.join("; ")})`,
      );
      if (domHead && domHead !== domNow && prefix !== "6e472203") {
        const was = await run(steps, domHead);
        ok(
          was.length > 0,
          `flag ${prefix}: the old reconciler loses opponent hand cards (${was[0] || "no difference"})`,
        );
      }
      // Without fe31b184's guard the opening cues count twice (stand-in cards in the own hand until the first answer).
      if (prefix === "6e472203") {
        const was = await run(steps, domNow, false);
        ok(
          was.some((x) => x.startsWith("step 0")),
          `flag 6e472203: without the opening guard the hand shows too many (${was[0] || "no difference"})`,
        );
      }
      console.log(
        `  ${prefix}: ${steps.length - 1} answers, hands at the flag ${last.own.length}/${last.enemy.length}`,
      );
    }
  } else
    console.log(
      "  (flags-20261211b replays not found: the replay checks were skipped)",
    );

  // --- 3a. Qetali, Discord Dec 11: Harpie Lady Sisters' Nest's start "seems to duplicate all of the Harpies" in the hand
  //     for a moment. Its Harpie Ladies come from the Deck at the start of the Duel (move cues into the hand), and the
  //     board was already drawn with them in it: the same opening double count fe31b184 fixed.
  {
    const python = fs.existsSync(root + "python/python.exe")
      ? root + "python/python.exe"
      : "python";
    const passives = execFileSync(
      python,
      [
        "-B",
        "-c",
        "import sys,json;sys.path.insert(0,'.');sys.path.insert(0,'game');import passives;print(passives.multiplayer_script(json.loads(sys.argv[1]),0))",
        JSON.stringify({
          curses: [],
          artifacts: ["harpie_nest"],
          cursed_artifacts: [],
          challenge_level: 0,
        }),
      ],
      { cwd: root, encoding: "utf8", env: { ...process.env, PYTHONUTF8: "1" } },
    ).trim();
    const id = (n) => meta.cards.find((c) => c.name === n).id,
      fill = (codes) =>
        Array.from({ length: 40 }, (_, n) => codes[n % codes.length]);
    const deck = fill([id("Waboku")]);
    [
      id("Harpie Lady"),
      id("Harpie Lady 1"),
      id("Harpie Lady 2"),
      id("Harpie's Pet Dragon"),
    ].forEach((c, n) => (deck[20 + n] = c));
    const steps = [
      {
        snap: hands(
          duel.start(
            deck,
            fill([id("Waboku")]),
            8000,
            8000,
            5,
            7,
            [],
            [],
            passives,
          ),
        ),
        cues: cuesOf(),
        opening: true,
      },
    ];
    const ladies = steps[0].cues.filter(
      (c) =>
        c.from?.location === L.DECK &&
        c.to?.location === L.HAND &&
        c.to.controller === 0 &&
        c.kind === "move",
    );
    ok(
      ladies.length >= 1,
      `the Nest's opening adds Harpie Ladies from the Deck as move cues (${ladies.length})`,
    );
    ok(
      (await run(steps, domNow)).length === 0,
      "Qetali: the Nest's opening hand shows each Harpie Lady once",
    );
    const was = await run(steps, domNow, false);
    ok(
      was.length > 0,
      `without the opening guard they were shown twice (${was[0] || "no difference"})`,
    );
  }
} finally {
  stopEdge(edge);
}

// --- 2. Prunk44, Discord Dec 11 (unfolded phone, landscape): the last card of a full hand sat under the Log/Options buttons.
//     Measured in headless Edge with 7-10 cards: phones in landscape (915x412, 800x360) were never covered; 1092x984 and
//     1280x800 were. In landscape the hand row now stops before the corner button column.
{
  const css = read("android/web/mobile.css");
  ok(
    /@media \(orientation:landscape\)\{\.duel \.hand\{padding-inline-end:calc\(clamp\(34px,6\.4vmin,46px\) \+ 8px\)\}\}/.test(
      css,
    ),
    "landscape hand row leaves room for the corner buttons",
  );
  const i = css.indexOf("padding-inline-end:calc(clamp(34px,6.4vmin,46px)"),
    tools = css.indexOf(
      ".duel .duel-tools.duel-tools-right>.duel-square-button,",
    );
  ok(
    tools > 0 && i > tools,
    "the rule comes after the corner buttons get their size (same width)",
  );
}

// --- 3b. Qetali, Discord Dec 11: in Endless, "Buy all" skipped the shop's structure decks.
{
  const src = read("android/web/mobile.js"),
    branch = src.slice(
      src.indexOf("if(a==='buy-all-stock')"),
      src.indexOf("if(a==='buy-selected'||a==='confirm-deck-purchase')"),
    );
  ok(
    /\['single','pack','deck'\]\.includes\(x\.kind\)/.test(branch),
    "Buy all selects cards, packs and decks",
  );
  ok(
    !/'artifact'|'mod'/.test(branch.replace("stock.kind!=='artifact'", "")),
    "relics and mod specials stay out of Buy all",
  );
}
console.log(`test_ui_dec11b: ${checks} checks passed`);
