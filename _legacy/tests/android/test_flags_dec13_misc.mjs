// Player reports of 2026-12-13 (flags-20261213b + Discord), the ones that are not CPU behaviour. Each block names its report;
// the fixes carry the same comments.
//   runtime/ai/node.exe android/test_flags_dec13_misc.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { MobileDuel, M } from "./web/duel.js";
import {
  parse,
  stringify,
  randomCardsUsed,
  installRandomCards,
} from "./web/replays.js";
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(text(p));
const meta = json("android/web/content.json"),
  data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const allCards = [...meta.cards, ...(meta.tokenCards || [])],
  byName = (n) => {
    const c = allCards.find((c) => c.name === n);
    assert(c, n);
    return c;
  };
let checks = 0;
const ok = (value, why) => {
  assert(value, why);
  checks++;
};
const quiet = console.error;
console.error = () => {}; // OCG script errors of the engine without the randomized card are expected
try {
  // 1. Flag 10b84ca9 (0.2.60, sent from the replay viewer: "Replay stopped suddenly") and Discord "the replay got stuck": a
  // run's randomized cards (ids 191000000+) were not in the replay, so the viewer's engine stopped at the first one used.
  // Replays now keep them (replays.js randomCardsUsed) and the viewer's engine learns them (installRandomCards).
  {
    const RANDOM = 191000001,
      greed = byName("Pot of Greed"),
      filler = byName("Kuriboh").id;
    const fake = {
      ...structuredClone(greed),
      id: RANDOM,
      name: "Randomized Greed",
      randomized: { kind: "spell" },
    };
    const engineFor = (withCard) =>
      new MobileDuel(allCards).init([{ ...data }, scripts]).then((e) => {
        if (withCard) {
          e.cards.set(RANDOM, fake);
          e.data[RANDOM] = { ...data[greed.id], code: RANDOM };
          e.scripts[`c${RANDOM}.lua`] = scripts[`c${greed.id}.lua`];
        }
        return e;
      });
    const deck = Array(40).fill(RANDOM),
      args = [
        deck,
        Array(40).fill(filler),
        8000,
        8000,
        5,
        12345,
        [],
        [],
        "",
        5,
      ];
    const live = await engineFor(true);
    live.start(...args);
    let used = 0;
    for (
      let i = 0;
      i < 300 && live.pending && !live.finished && live.turn < 6;
      i++
    ) {
      const m = live.pending,
        pick =
          m.player === 0 && m.type === M.SELECT_IDLECMD
            ? live
                .choices(m)
                .find(
                  (c) =>
                    /^Activate/.test(c.label) &&
                    c.label.includes("Randomized Greed"),
                )
            : null;
      if (pick) used++;
      live.respond(pick ? pick.response : live.auto());
    }
    ok(used > 0, "the randomized card was activated in the recorded duel");
    const record = parse(stringify(live.replayRecord)); // as stored and uploaded
    ok(
      record.randomCards?.length === 1 &&
        record.randomCards[0].card.id === RANDOM &&
        record.randomCards[0].script,
      "the replay keeps the randomized card it uses",
    );
    ok(
      randomCardsUsed(live, [
        [filler],
        [filler],
        8000,
        8000,
        5,
        1,
        [],
        [],
        "",
        5,
      ]).length === 0,
      "a duel without randomized cards keeps none",
    );
    const replay = async (install) => {
      const e = await engineFor(false);
      if (install)
        ok(
          installRandomCards(e, record),
          "the viewer installs the replay's randomized cards",
        );
      e.start(...record.start);
      try {
        for (const r of record.responses) e.respond(structuredClone(r));
        return { lp: [...e.lp], turn: e.turn, logs: e.logs.join("\n") };
      } catch (error) {
        return { error: error.message };
      } finally {
        e.destroy();
      }
    };
    const watched = await replay(true),
      before = await replay(false);
    ok(
      !watched.error &&
        watched.turn === live.turn &&
        watched.logs === live.logs.join("\n") &&
        String(watched.lp) === String(live.lp),
      `with the kept card the replay plays to its end the same (${watched.error || ""})`,
    );
    ok(
      before.error || before.logs !== live.logs.join("\n"),
      "without it the replay stops or goes elsewhere (the reported bug)",
    );
    ok(
      !(RANDOM in data),
      "the viewer learns the card on its own copy of the shared card table",
    );
    live.destroy();
    // The flagged replay itself was recorded before: its deck has randomized cards and the record has none of them, which
    // the viewer now says instead of "Replay stopped" (duel-replay-viewer.js fail).
    const file =
      "D:/Codex Exports/Replays/flags-20261213b/replays/10b84ca991ddde7bea5793f2f9e5017ffbe8e409ef088d373b9c5e13331c5843.ygr";
    if (fs.existsSync(file)) {
      const rec = parse(gunzipSync(fs.readFileSync(file)).toString());
      ok(
        !rec.randomCards &&
          rec.start[0].some((c) => c >= 191000000) &&
          rec.responses.length === 40,
        "10b84ca9: an old replay with randomized cards in the deck and none kept",
      );
    } else
      console.log("SKIP 10b84ca9 replay: flags-20261213b folder not present");
  }
  // 2. Discord: "Elegant Egotist never shows up in Mai Valentine's packs" (50+ opened). Not a bug: it is one of the 137
  // Commons of DRAFT-MAI-VALENTINE at the standard weight (pack_odds.inspect_pack: 3.97% a pack, 13% for none in 50).
  {
    const EGOTIST = 90219263,
      pack = json("data/packs.json").find(
        (p) => p.id === "DRAFT-MAI-VALENTINE",
      );
    ok(
      pack.common.includes(EGOTIST) &&
        !(String(EGOTIST) in (pack.rarity_weights || {})),
      "Elegant Egotist is a Common of Mai's pack at the standard weight",
    );
    const draft = json("multiplayer/cloudflare/draft-catalog.json").packs.find(
      (p) => p.id === "DRAFT-MAI-VALENTINE",
    );
    ok(
      !draft || draft.common.includes(EGOTIST),
      "and of the Draft rooms' copy of the pack",
    );
  }
  // 3. Discord: Mod Maker "card search doesn't work". The Cards tab's "Find a card" sets [hidden] on its rows, but the rows
  // are buttons and button{display:inline-flex} beat the browser's [hidden] rule, so every row stayed on screen.
  {
    const css = text("mod-maker/style.css");
    ok(
      /(^|[}\s])button\{[^}]*display:inline-flex/.test(css) &&
        /\.card-row\[hidden\]\{display:none\}/.test(css),
      "Mod Maker: a hidden card row is not shown",
    );
  }
  // 4. Discord, "Rogue Duelist Expanded": a won duel never reached the shop (Surrender got out of it). After 58aaa2ba, a
  // throw after the core finished the duel but before its result (in respond) still left it on screen: it now goes on.
  {
    const respond = text("android/web/mobile.js")
      .split("\n")
      .find((l) => l.startsWith("async function respond("));
    ok(
      respond && /toResult=true;await completeDuel/.test(respond),
      "respond notes when the result is reached",
    );
    const after = text("android/web/mobile.js")
      .split("async function respond(")[1]
      .split("\nasync function ")[0];
    ok(
      /catch\(e\)\{[\s\S]*engine\?\.finished&&!toResult[\s\S]*completeDuel\(snapshot\.finished\.player\)/.test(
        after,
      ),
      "a finished duel goes on to its result after an error",
    );
  }
  console.log(`PASS flags dec13 misc: ${checks} checks`);
} catch (error) {
  console.error = quiet;
  console.error(error);
  process.exitCode = 1;
}
