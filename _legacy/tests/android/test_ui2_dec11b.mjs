// Player review Dec 11 evening (ui2). Static checks always; with a game URL the run card and the hand row are checked in
// headless Edge, so run it from PowerShell (Edge started from Git Bash fails silently on this machine):
//   runtime/ai/node.exe android/test_ui2_dec11b.mjs [game URL, e.g. http://localhost:4181/] [--layout]
// SHOTS=<folder> saves a screenshot of each size with 10 cards.
// --layout also loads the game, starts a Free Duel and measures full hands at common screen sizes (a few minutes).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { startEdge, stopEdge } from "../tools/temp_folders.mjs";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(read(p));
const args = process.argv.slice(2),
  gameURL = args.find((a) => /^https?:/.test(a)),
  layout = args.includes("--layout");
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};
const LANGS = ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "zh-tw", "ar"];

// --- 1. Iceberg, Discord Dec 11: "Can the decklist be shown on the game loss screen?" -------------------------------
{
  const card = read("android/web/run-card.js"),
    mobile = read("android/web/mobile.js"),
    tag = read("android/web/tag-ui.js");
  ok(
    /\(d\.won\|\|d\.showDeck\?finalDeck:defeat\)/.test(card),
    "a lost card can draw the final deck with the win card's own finalDeck",
  );
  ok(
    /if\(!won&&ids\.length\)d\.lostDeck=deck/.test(card),
    "a lost run keeps its deck (only when it has one)",
  );
  ok(
    mobile.includes("${runCardDeckButton()}") &&
      /if\(a==='run-card-deck'\)\{void toggleRunCardDeck\(viewedRun\?modal:app\)/.test(
        mobile,
      ),
    "run end and past runs get the Decklist button",
  );
  ok(
    (mobile.match(/offerRunCardDeck\((app|modal)\)/g) || []).length === 2,
    "the button is offered once each card is drawn",
  );
  ok(
    tag.includes("runCardDeckButton('data-tag')") &&
      tag.includes("offerRunCardDeck(box)") &&
      /action==='run-card-deck'/.test(tag),
    "Tag run ends get it too",
  );
  for (const l of LANGS) {
    const ui = json(`data/i18n/ui/${l}.json`);
    ok(
      ui["Cause of defeat"] && ui.Decklist,
      `${l}: Decklist / Cause of defeat translated`,
    );
  }
}

// --- 2. Qetali, Discord Dec 11: Endless "Buy all" also buys structure decks, and its tooltip says so. -------------------
{
  const mobile = read("android/web/mobile.js"),
    catalog = json("data/i18n/catalog.json").map((r) => r.en);
  ok(
    mobile.includes(
      'title="Buy every card, pack and deck you can afford" aria-label="Buy every card, pack and deck you can afford">Buy all<',
    ),
    "Buy all tooltip names decks",
  );
  ok(
    catalog.includes("Buy every card, pack and deck you can afford") &&
      catalog.includes("Cause of defeat"),
    "catalog rows",
  );
  for (const l of LANGS) {
    const ui = json(`data/i18n/ui/${l}.json`);
    ok(
      ui["Buy every card, pack and deck you can afford"] &&
        ui["Buy every card and pack you can afford"],
      `${l}: new tooltip translated, old one kept`,
    );
  }
}

// --- 3. Hand row (Dec 11 review, ui): the last card of a full hand under the floating chain button (1280x800) and
//     under the Log button (portrait 412x915).
//     The chain control: the floating copy (mobile.js syncModalChain) was placed on resize before sizeModalViewport set
//     --app-viewport-height, so it kept its old place (128px off at 1280x800 after 915x412) and hung over the hand.
//     The Log button: in portrait it sat stacked above Options, over the last card's lower-right corner.
{
  const css = read("android/web/mobile.css"),
    mobile = read("android/web/mobile.js");
  ok(
    css.includes(
      "@media (orientation:portrait){.duel .duel-tools.duel-tools-right{flex-direction:row;align-items:flex-end}}",
    ),
    "portrait: Log and Options side by side under the hand",
  );
  ok(
    mobile.includes(
      "window.addEventListener('resize',()=>requestAnimationFrame(syncModalChain));",
    ) && !mobile.includes("window.addEventListener('resize',syncModalChain);"),
    "the floating chain control is placed after the resize handlers",
  );
}

if (gameURL) {
  const PORT = 9300 + Math.floor(Math.random() * 500);
  const edge = startEdge("ui2-dec11b-", [
    `--remote-debugging-port=${PORT}`,
    "--window-size=915,412",
    "about:blank",
  ]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const edgeJSON = async (p) => {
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
  };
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
      return r.result.result.value;
    };
    const until = async (expr, label, timeout = 420000) => {
      const end = Date.now() + timeout;
      while (Date.now() < end) {
        try {
          if (await evaluate(expr)) return;
        } catch {}
        await sleep(500);
      }
      throw Error("timed out: " + label);
    };

    // 1 in the browser: the run card module on a page of the game's own origin (the game itself is not started).
    await send("Page.navigate", { url: new URL("run-card.js", gameURL).href });
    await until('document.readyState==="complete"', "run-card.js page", 30000);
    const r =
      await evaluate(`(async()=>{const c=await (await fetch('content.json')).json(),m=await import('./run-card.js');
   const byId=new Map(c.cards.map(x=>[x.id,x])),card=id=>byId.get(+id),img=id=>'assets/cards/'+id+'.jpg';
   const ids=[...c.cards.filter(x=>x.data.type&1&&!(x.data.type&64)).slice(0,30),...c.cards.filter(x=>x.data.type&64).slice(0,3)].map(x=>x.id);
   const base={character:0,round:4,challenge_level:2,artifacts:[],timeline:[],stats:{},gold:30,started_at:1765400000,finished_at:1765403000,loss:{text:'Your life points reached 0'}};
   const mount=async run=>{const box=document.createElement('div');box.innerHTML='<canvas class="run-card-canvas" width="1080" height="1350"></canvas><div class="run-card-share">'+m.runCardDeckButton()+'</div>';document.body.append(box);
    const canvas=box.querySelector('canvas');await m.mountRunCard(canvas,run,{content:c,character:c.characters[0],card,cardImage:img,relicImage:x=>x,assetURL:p=>p});m.offerRunCardDeck(box);return {box,canvas,button:box.querySelector('.run-card-deck')}};
   // The panel where a lost card draws its cause of defeat (L=80, top 206+430, 356x336). Compared by mean pixel
   // difference: Chromium may move a canvas from the GPU to the CPU after a read, which shifts antialiasing a little.
   const panel=canvas=>canvas.getContext('2d').getImageData(80,636,356,336).data.slice(),diff=(a,b)=>{let s=0;for(let i=0;i<a.length;i++)s+=Math.abs(a[i]-b[i]);return s/a.length};
   const lost=await mount({...base,stage:'gameover',pool:ids,selected:ids.map((_,i)=>i)});
   const before=panel(lost.canvas),offered=!lost.button.hidden;
   await m.toggleRunCardDeck(lost.box);const shown=panel(lost.canvas),pressed=lost.button.getAttribute('aria-pressed'),label=lost.button.textContent,img2=lost.canvas.nextElementSibling?.className||'';
   await m.toggleRunCardDeck(lost.box);const back=panel(lost.canvas),label2=lost.button.textContent;
   const won=await mount({...base,stage:'complete',round:9,pool:ids,selected:ids.map((_,i)=>i)});
   const empty=await mount({...base,stage:'gameover',pool:[],selected:[]});
   return {offered,changed:diff(shown,before),pressed,label,back:diff(back,before),label2,img2,deck:lost.canvas.runCard.lostDeck.main.length+'+'+lost.canvas.runCard.lostDeck.extra.length,won:won.button.hidden,empty:empty.button.hidden}})()`);
    ok(
      r.offered && r.deck === "30+3",
      "Iceberg: a lost run with a deck offers the Decklist button (deck " +
        r.deck +
        ")",
    );
    ok(
      r.changed > 8 && r.pressed === "true" && r.label === "Cause of defeat",
      "Decklist swaps the cause of defeat for the deck",
    );
    ok(
      r.back < 1.5 && r.label2 === "Decklist",
      `and back again, drawn as before (mean difference ${r.back.toFixed(2)}, deck view ${r.changed.toFixed(1)})`,
    );
    ok(
      r.img2 === "run-card-image",
      "the shown image (what Copy image copies) is the card",
    );
    ok(
      r.won && r.empty,
      "a won run (deck already on its card) and a lost run without a deck show no button",
    );

    if (layout) {
      // --- 3 in the game: a Free Duel (unlocked with a testing code on a fresh profile), resized through common screens.
      //     The order matters: the floating chain control must follow a resize (it sat over the hand at 1280x800 after
      //     915x412 in the Dec 11 measurements).
      const page = { evaluate, send },
        untilFn = async (fn, label, timeout = 240000) => {
          const end = Date.now() + timeout;
          let last;
          while (Date.now() < end) {
            try {
              last = await fn();
              if (last) return last;
            } catch (e) {
              last = e.message;
            }
            await sleep(400);
          }
          throw Error(
            `Timed out waiting for ${label} (${JSON.stringify(last)})`,
          );
        };
      const RETRY = `(()=>{const sooner=[...document.querySelectorAll('.loading button')].find(b=>/start sooner/i.test(b.innerText));if(sooner){sooner.click();return 'sooner'}const r=[...document.querySelectorAll('.loading button')].find(b=>/retry/i.test(b.innerText)&&/could not|failed/i.test(document.querySelector('.loading')?.innerText||''));if(r){r.click();return 'retried'}return ''})()`;
      const title = async () => {
        await untilFn(
          async () => {
            if (await page.evaluate(`!!document.querySelector('.title')`))
              return true;
            await page.evaluate(RETRY);
            return false;
          },
          "the title",
          420000,
        );
        for (let i = 0; i < 8; i++) {
          await sleep(700);
          const open = await page.evaluate(
            `(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(!d)return false;(d.querySelector('[data-do="close"]')||[...d.querySelectorAll('button')].find(b=>/close|not now|later|no thanks|skip/i.test(b.innerText)))?.click();if(d.open)d.close();return true})()`,
          );
          if (!open && i > 2) break;
        }
        return true;
      };
      const sizes = [
        [915, 412],
        [800, 360],
        [1092, 984],
        [1000, 1000],
        [1280, 800],
        [412, 915],
        [360, 800],
        [1920, 1080],
        [768, 1024],
        [1280, 800],
      ];
      await send("Emulation.setDeviceMetricsOverride", {
        width: 915,
        height: 412,
        deviceScaleFactor: 1,
        mobile: true,
      });
      await send("Emulation.setTouchEmulationEnabled", {
        enabled: true,
        maxTouchPoints: 5,
      });
      await send("Page.navigate", { url: gameURL });
      await title();
      const openMenu = (name, done) =>
        untilFn(
          () =>
            page.evaluate(
              `(()=>{if(${done})return true;const b=[...document.querySelectorAll('.menu-card')].find(b=>new RegExp(${JSON.stringify(name)},'i').test(b.innerText));if(b)b.click();else document.querySelector('[data-do="menu-next"]')?.click();return false})()`,
            ),
          name,
          60000,
        );
      await openMenu(
        "^\\s*Settings",
        '!!document.querySelector("#cheat-code,[role=tab]")&&!document.querySelector(".title")',
      );
      await untilFn(
        () =>
          page.evaluate(
            `(()=>{if(document.querySelector('#cheat-code'))return true;document.querySelector('[data-tab="about"]')?.click();return false})()`,
          ),
        "the testing code field",
        30000,
      );
      await page.evaluate(
        `(()=>{const i=document.querySelector('#cheat-code');i.closest('details')&&(i.closest('details').open=true);i.value='heartofthecards';document.querySelector('[data-do="cheat"]').click();return true})()`,
      );
      await sleep(1500);
      await page.evaluate(
        `(document.querySelector('[data-do="settings-back"]')||document.querySelector('header [data-do="title"]'))?.click(),true`,
      );
      await untilFn(
        () => page.evaluate(`!!document.querySelector('.title')`),
        "back to title",
        30000,
      );
      await openMenu(
        "Free Duels",
        '!!document.querySelector("[data-cpu=start]")',
      );
      await untilFn(
        () =>
          page.evaluate(
            `(()=>{const s=document.querySelector('[data-cpu="start"]');if(s){s.click();return true}return false})()`,
          ),
        "Free Duel start",
        60000,
      );
      await untilFn(
        () =>
          page.evaluate(
            `document.querySelectorAll('.duel .hand [data-hand]').length>=4&&!document.querySelector('.encounter-cinematic,.loading')`,
          ),
        "the duel",
        240000,
      );
      await sleep(4000);
      for (let i = 0; i < 6; i++) {
        const open = await page.evaluate(
          `(()=>{const m=document.querySelector('#modal');if(!m?.open)return false;m.querySelector('[data-do="close"]')?.click();if(m.open)m.close();return true})()`,
        );
        if (!open && i > 1) break;
        await sleep(800);
      }

      // A full hand of n cards as renderDuel lays it out (same --hand-card-width / --hand-overlap), then for every card 9
      // points of its visible part: each must reach the card (elementFromPoint), not a button or the chain control above it.
      const MEASURE = (
        n,
      ) => `(()=>{const hand=document.querySelector('.duel .hand');hand.querySelectorAll('.probe').forEach(b=>b.remove());const real=[...hand.querySelectorAll(':scope>button[data-hand]')];
    for(let i=real.length;i<${n};i++){const b=real[0].cloneNode(true);b.classList.add('probe');b.dataset.hand=String(i);hand.append(b)}
    const all=[...hand.querySelectorAll(':scope>button[data-hand]')];all.forEach((b,i)=>b.style.display=i<${n}?'':'none');all.length=${n};
    const c=${n},w=Math.min(100/7,100/(c-.3*(c-1))),o=Math.max(0,(c*w-100)/Math.max(1,c-1));hand.removeAttribute('style');if(c>7){hand.style.setProperty('--hand-card-width',w.toFixed(4)+'%');hand.style.setProperty('--hand-overlap',o.toFixed(4)+'%')}
    const bad=[];let width=0;
    for(const [i,b] of all.entries()){const r=b.getBoundingClientRect(),next=all[i+1]?.getBoundingClientRect(),right=next?Math.min(r.right,next.left):r.right;width=Math.max(width,r.width);
     for(const fx of [.15,.5,.85])for(const fy of [.2,.5,.8]){const x=r.left+(right-r.left)*fx,y=r.top+r.height*fy,e=document.elementFromPoint(x,y);if(!e||!b.contains(e))bad.push('#'+i+' under '+(e?((e.closest('button')||e).className||e.tagName):'nothing'))}}
    // The floating chain control (a copy of #chain-toggle, mobile.js syncModalChain) must sit where the original is.
    const o2=document.getElementById('chain-toggle')?.getBoundingClientRect(),f=document.querySelector('.floating-chain-control')?.getBoundingClientRect();
    const chain=o2&&f?Math.round(Math.max(Math.abs(o2.left-f.left),Math.abs(o2.top-f.top))):0;
    return {width:Math.round(width*10)/10,bad,chain}})()`;
      const widths = {},
        fails = [];
      for (const [w, h] of sizes) {
        await send("Emulation.setDeviceMetricsOverride", {
          width: w,
          height: h,
          deviceScaleFactor: 1,
          mobile: true,
        });
        await sleep(1500);
        for (const n of [7, 8, 9, 10]) {
          const r = await evaluate(MEASURE(n));
          if (n === 7) widths[w + "x" + h] = r.width;
          if (r.bad.length)
            fails.push(
              `${w}x${h}, ${n} cards: ${r.bad.slice(0, 3).join("; ")}`,
            );
          if (r.chain > 2)
            fails.push(
              `${w}x${h}: the floating chain control is ${r.chain}px off its place`,
            );
          checks++;
          if (process.env.SHOTS && n === 10) {
            const { result } = await send("Page.captureScreenshot", {
              format: "png",
            });
            fs.writeFileSync(
              join(process.env.SHOTS, `${w}x${h}-10.png`),
              Buffer.from(result.data, "base64"),
            );
          }
        }
      }
      console.log("  hand card widths at 7 cards:", JSON.stringify(widths));
      ok(
        fails.length === 0,
        "every card of a 7-10 card hand can be reached at every size:\n   " +
          fails.join("\n   "),
      );
    }
  } finally {
    stopEdge(edge);
  }
} else console.log("  (no game URL: the browser checks were skipped)");
console.log(`test_ui2_dec11b: ${checks} checks passed`);
