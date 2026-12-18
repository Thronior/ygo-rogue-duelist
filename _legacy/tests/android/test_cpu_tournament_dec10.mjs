// Watch CPU duel tournaments (user, 2026-12-10): cpu-tournament.js brackets of 4/8/16/32 decks, single elimination,
// tier tabs with Ultimate Collector as its own tab, the bracket screen, and the viewer wiring in cpu-viewer.js. Plays a
// real 4-deck tournament in the core the way "Skip duel" does.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const T = await import("./web/cpu-tournament.js");
const { MobileDuel } = await import("./web/duel.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};

const meta = json("android/web/content.json");
const characters = {
  ...Object.fromEntries(meta.characters.map((c, i) => [i, c])),
  ...(meta.cpuWatchOpponents || {}),
};
const cpuDecks = meta.cpuWatchDecks || meta.cpuDecks,
  content = { characters, cpuDecks };
const ids = Object.keys(cpuDecks)
  .map(Number)
  .filter((id) => characters[id] && cpuDecks[id]?.some((d) => d?.main?.length));

// Sizes and bracket shape.
ok(T.TOURNAMENT_SIZES.join() === "4,8,16,32", "four sizes");
assert.throws(() => T.newTournament(6));
checks++;
for (const n of T.TOURNAMENT_SIZES) {
  const t = T.newTournament(n);
  ok(t.slots.length === n && !T.filled(t), n + " empty slots");
  ok(T.roundCount(t) === Math.log2(n), n + " rounds");
  ok(
    T.roundName(t, T.roundCount(t) - 1) === "Final",
    "last round is the Final",
  );
}
ok(
  T.roundName(T.newTournament(32), 0) === "Round of 32" &&
    T.roundName(T.newTournament(8), 0) === "Quarterfinals" &&
    T.roundName(T.newTournament(4), 0) === "Semifinals",
  "round names",
);

// Tabs: tiers in order, Ultimate Collector last and only Ultimate Collector duelists in it.
const tabs = T.tierTabs(content, ids);
ok(
  tabs[0].label === "Tier 1" && tabs.at(-1).label === "Ultimate Collector",
  "Tier 1 first, Ultimate Collector last",
);
ok(
  tabs.at(-1).entries.every((e) => characters[e.id].ultimate_collector) &&
    tabs
      .slice(0, -1)
      .every((t) =>
        t.entries.every((e) => !characters[e.id].ultimate_collector),
      ),
  "UC is its own tier",
);
ok(
  tabs.findIndex((t) => t.label === "Tier 2") <
    tabs.findIndex((t) => t.label === "Tier 3"),
  "Tier 2 before Tier 3",
);
ok(
  tabs.every((t) => t.entries.every((e) => cpuDecks[e.id][e.tier].main.length)),
  "every entry is a playable deck",
);

// The bracket screen: empty slots are buttons, Start is greyed until every slot is filled.
const t = T.newTournament(8);
let html = T.tournamentMarkup(t, { ...content, watchIds: ids });
ok((html.match(/data-cpu="t-slot"/g) || []).length === 8, "8 slot buttons");
ok(/data-cpu="t-start" disabled/.test(html), "Start greyed out while empty");
t.picking = 3;
html = T.tournamentMarkup(t, { ...content, watchIds: ids });
ok(
  html.includes("t-picker") && html.includes('data-tab="Ultimate Collector"'),
  "picker with tier tabs",
);
t.picking = null;
T.fillRandom(t, content, ids, () => 0.37);
ok(
  T.filled(t) && new Set(t.slots.map((s) => s.id + ":" + s.tier)).size === 8,
  "random fill, no deck twice",
);
html = T.tournamentMarkup(t, { ...content, watchIds: ids });
ok(
  /data-cpu="t-start"(?! disabled)/.test(html) &&
    !/data-cpu="t-start" disabled/.test(html),
  "Start clickable once filled",
);
ok(T.tournamentMarkup(null, content).includes('data-size="32"'), "size choice");

// Results move winners on, round by round, to a champion.
t.started = true;
let played = 0;
for (let n; (n = T.nextMatch(t)); played++) {
  ok(n.a && n.b, "match has two duelists");
  T.recordResult(t, n.key, played % 2);
}
ok(played === 7, "8 decks play 7 duels");
const champ = T.champion(t);
ok(
  champ && T.roundEntries(t, 2).includes(champ),
  "one champion from the final",
);
assert.throws(() => T.recordResult(t, "0:0", null));
checks++;
html = T.tournamentMarkup(t, { ...content, watchIds: ids });
ok(
  html.includes("wins the tournament") &&
    html.includes('data-cpu="t-new"') &&
    !html.includes('data-cpu="t-slot"') &&
    html.includes("t-crown has-champion"),
  "champion shown, slots locked",
);
ok(
  (html.match(/t-face[^"]*\blost\b/g) || []).length === 7,
  "every loser greyed",
);
ok(
  !/<strong>|<span>/.test(html.split("t-champion-screen")[0]),
  "portraits only in the bracket, no name labels",
);
ok(
  html.includes('data-place="l"') &&
    html.includes('data-place="r"') &&
    /t-center[\s\S]*t-final/.test(html),
  "two-sided bracket, Final in the centre",
);
t.celebrate = true;
ok(
  T.tournamentMarkup(t, { ...content, watchIds: ids }).includes(
    "t-champion-screen",
  ),
  "champion screen",
);
t.fresh = { key: "2:0", side: 0 };
const fx = T.tournamentMarkup(t, { ...content, watchIds: ids });
ok(
  /fresh-won/.test(fx) && /\bfall\b/.test(fx) && /arrive/.test(fx),
  "win animation classes",
);
ok(
  T.tournamentMarkup(
    {
      ...T.newTournament(4),
      slots: tabs[0].entries.slice(0, 4),
      started: true,
    },
    { ...content, watchIds: ids },
    { intro: { r: 0, m: 0, a: tabs[0].entries[0], b: tabs[0].entries[1] } },
  ).includes("t-intro-vs"),
  "VS intro before a duel",
);

// Viewer wiring.
const viewer = text("android/web/cpu-viewer.js"),
  bar = text("android/web/watch-duel.js");
ok(
  /presenter\?'<button data-cpu="tournament">Tournament<\/button>'/.test(
    viewer,
  ),
  "Tournament button next to Deck editor when watching",
);
ok(
  viewer.includes(
    "if(this.state.finished&&this.match)this.tournamentDuelOver()",
  ),
  "a finished duel reports to the bracket",
);
ok(
  /playbackExit\(\)\{return this\.match\|\|this\.tournament\?\.started\?this\.showTournament\(\)/.test(
    viewer,
  ),
  "leaving a tournament duel shows the bracket",
);
ok(
  bar.includes('data-cpu="setup">Bracket</button>') &&
    !bar.includes("Matchup</button>"),
  "a tournament duel has a Bracket button; no Matchup button (Dec 15)",
);
ok(
  /page\.matches\('\.boss,\.cpu-tournament'\)[^\n]*kind='embers'/.test(
    text("android/web/vector-backgrounds.js"),
  ),
  "fire background",
);
ok(
  /showTournament\('',\{intro:n\}\)/.test(viewer),
  "VS intro plays before each watched duel",
);

// A real 4-deck tournament played out like "Skip duel".
const data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const small = T.newTournament(4);
small.slots = tabs[0].entries.slice(0, 4);
small.started = true;
let duels = 0;
for (let n; (n = T.nextMatch(small)) && duels < 8; duels++) {
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const decks = [n.a, n.b].map((x) => cpuDecks[x.id][x.tier]);
  let s = e.start(
    decks[0].main,
    decks[1].main,
    8000,
    8000,
    5,
    1000 + duels,
    decks[0].extra || [],
    decks[1].extra || [],
    "",
  );
  for (let i = 0; !s.finished && e.pending && i < 8000; i++)
    s = e.respond(e.auto(e.pending));
  if (s.finished?.player === 0 || s.finished?.player === 1)
    T.recordResult(small, n.key, s.finished.player);
  e.destroy();
}
ok(T.champion(small), "a real tournament ends with a champion");
console.log(
  `cpu tournament: ${checks} checks, ${duels} real duels, champion ${characters[T.champion(small).id].name}`,
);
