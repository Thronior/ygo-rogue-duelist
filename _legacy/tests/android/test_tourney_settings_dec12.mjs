// Tournament settings (user, Dec 12: "Add a settings icon to the tournaments that adds "tournament settings" where the
// players can edit various variable, including making the tournament single or double elimination and how many duels
// are in a match, Life points, a turn limit, etc."). android/web/cpu-tournament.js: the settings model, double
// elimination (losers' bracket, grand final, bracket reset), best-of matches with draws, the turn limit, the settings
// window and bracket markup; android/web/cpu-viewer.js: the wiring. Ends with a real 4-deck double-elimination
// tournament at 4000 LP with a turn limit, played in the core the way "Skip" does.
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const T = await import("./web/cpu-tournament.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^\uFEFF/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};
const content = { characters: {}, cpuDecks: {} };
for (let i = 1; i <= 32; i++) {
  content.characters[i] = { name: "Duelist " + i, sprite: i + ".png" };
  content.cpuDecks[i] = [{ label: "Tier 1", main: [1] }];
}
const ids = Object.keys(content.cpuDecks).map(Number),
  view = { ...content, watchIds: ids };
const fill = (t) => {
  t.slots = t.slots.map((_, i) => ({ id: i + 1, tier: 0 }));
  t.started = true;
  return t;
};

// --- Settings: defaults, cleaning, the device copy -----------------------------------------------------------------------
const D = T.TOURNAMENT_DEFAULTS;
ok(
  D.format === "single" &&
    D.bestOf === 1 &&
    D.lp === 8000 &&
    D.turnLimit === 0 &&
    D.hand === 5,
  "defaults are the old rules",
);
ok(
  JSON.stringify(T.newTournament(8).settings) === JSON.stringify(D),
  "a new tournament without settings gets the defaults",
);
const old = fill(T.newTournament(8));
delete old.settings; // a tournament made before Dec 12
ok(
  T.settingsOf(old) === D &&
    !T.isDouble(old) &&
    T.winsNeeded(old) === 1 &&
    T.losersRounds(old) === 0,
  "an older tournament plays single elimination, best of 1",
);
for (let n; (n = T.nextMatch(old));) T.recordDuel(old, n.key, n.m % 2);
ok(
  T.champion(old) && Object.keys(old.won).length === 7,
  "an older tournament still ends with a champion after 7 duels",
);
const c = T.cleanSettings({
  format: "triple",
  bestOf: 4,
  lp: "abc",
  turnLimit: 15,
  hand: 9,
  speed: 123,
  shuffle: "yes",
  autoNext: 0,
});
ok(
  JSON.stringify(c) === JSON.stringify(D),
  "bad values fall back to the defaults: " + JSON.stringify(c),
);
ok(
  T.cleanSettings({ lp: 5 }).lp === T.LP_MIN &&
    T.cleanSettings({ lp: 5e9 }).lp === T.LP_MAX &&
    T.cleanSettings({ lp: "4000" }).lp === 4000,
  "LP is clamped and read from text",
);
const f = T.readSettingsForm({
  format: "double",
  bestOf: "3",
  lp: "custom",
  lpCustom: "12345",
  turnLimit: "20",
  hand: "6",
  speed: "400",
  shuffle: true,
  autoNext: false,
});
ok(
  f.format === "double" &&
    f.bestOf === 3 &&
    f.lp === 12345 &&
    f.turnLimit === 20 &&
    f.hand === 6 &&
    f.speed === 400 &&
    f.shuffle &&
    !f.autoNext,
  "the window's controls become settings, custom LP from the number box",
);
ok(
  T.readSettingsForm({ lp: "16000", lpCustom: "777" }).lp === 16000,
  "a listed LP ignores the number box",
);
{
  const store = new Map(),
    fake = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, v),
    };
  ok(
    JSON.stringify(T.loadSettings(fake)) === JSON.stringify(D),
    "nothing saved: defaults",
  );
  T.saveSettings({ ...f }, fake);
  ok(
    JSON.stringify(T.loadSettings(fake)) === JSON.stringify(f),
    "saved settings come back",
  );
  const broken = {
    getItem: () => {
      throw Error("denied");
    },
    setItem: () => {
      throw Error("full");
    },
  };
  T.saveSettings(f, broken);
  ok(
    JSON.stringify(T.loadSettings(broken)) === JSON.stringify(D),
    "storage errors keep the defaults",
  );
  store.set("ygo-cpu-tournament-settings", "{not json");
  ok(T.loadSettings(fake).lp === 8000, "a damaged entry keeps the defaults");
}
const t8 = T.newTournament(8, f);
f.lp = 1;
ok(t8.settings.lp === 12345, "a tournament keeps its own copy of the settings");

// --- Double elimination -------------------------------------------------------------------------------------------------
// Every size, three result patterns: each duelist loses at most twice, everyone but the champion exactly twice, 2n-2
// matches (2n-1 with a bracket reset). Losers' round 2 meets the winners' round 2 losers crossed over.
for (const size of T.TOURNAMENT_SIZES)
  for (const pattern of [0, 1, 2]) {
    const t = fill(T.newTournament(size, { format: "double" }));
    ok(
      T.losersRounds(t) === 2 * (Math.log2(size) - 1),
      size + ": losers' rounds",
    );
    const losses = new Map(),
      last = new Map();
    let played = 0,
      lbFirst = false;
    for (let n; (n = T.nextMatch(t)); played++) {
      assert.ok(n.a && n.b && n.a !== n.b, "two different duelists");
      // pattern 0: the first-listed side wins; 1: the second; 2: mixed. In the grand final pattern 1 forces a reset.
      const side =
        pattern === 0
          ? 0
          : pattern === 1
            ? 1
            : (played * 7 + 3) % 5 < 2
              ? 1
              : 0;
      if (n.key === "G0:0") lbFirst = side === 1;
      T.recordDuel(t, n.key, side);
      const loser = side ? n.a : n.b;
      losses.set(loser, (losses.get(loser) || 0) + 1);
      assert.ok(
        losses.get(loser) <= 2 || n.stage === "g",
        "nobody plays on after a second loss",
      );
    }
    const champ = T.champion(t);
    ok(champ, `${size}/${pattern}: a champion`);
    ok(
      played === 2 * size - 2 + (lbFirst ? 1 : 0),
      `${size}/${pattern}: ${played} matches`,
    );
    const out = t.slots.filter((s) => s !== champ);
    ok(
      out.every((s) => losses.get(s) === 2),
      `${size}/${pattern}: every other duelist lost exactly twice`,
    );
    ok(
      (losses.get(champ) || 0) <= 1,
      `${size}/${pattern}: the champion lost at most once`,
    );
    ok(
      lbFirst === (t.won["G1:0"] != null),
      `${size}/${pattern}: a bracket reset only when the losers' side wins the grand final`,
    );
  }
// The order: a losers' round never waits on a match listed after it.
{
  const t = fill(T.newTournament(16, { format: "double" })),
    order = T.matchList(t).map((x) => x.key);
  ok(
    order.slice(0, 9).join() === "0:0,0:1,0:2,0:3,0:4,0:5,0:6,0:7,L0:0",
    "winners' round 1, then losers' round 1",
  );
  ok(
    order.indexOf("1:0") < order.indexOf("L1:0") &&
      order.indexOf("L1:0") < order.indexOf("L2:0") &&
      order.indexOf("L2:0") < order.indexOf("2:0"),
    "each losers' round after the winners' round that feeds it",
  );
  ok(order.at(-1) === "G0:0", "the grand final last");
  const names = [...new Set(T.matchList(t).map((n) => T.matchName(t, n)))];
  ok(
    names.includes("Winners' final") &&
      names.includes("Losers' final") &&
      names.includes("Losers' round 1") &&
      names.includes("Grand final") &&
      !names.includes("Final"),
    "match names: " + names.join(", "),
  );
  ok(
    T.matchName(t, { stage: "g", r: 1 }) === "Bracket reset",
    "bracket reset name",
  );
  ok(
    T.matchName(fill(T.newTournament(8)), { stage: "w", r: 2 }) === "Final",
    "single elimination still has a Final",
  );
}
// The first losers' rounds: round 1 pairs first-round losers, round 2 meets the winners' round 2 losers in reverse.
{
  const t = fill(T.newTournament(8, { format: "double" }));
  for (let m = 0; m < 4; m++) T.recordDuel(t, "0:" + m, 0);
  const l0 = T.losersEntries(t, 0);
  ok(
    l0.map((e) => e.id).join() === "2,4,6,8",
    "losers' round 1: the first-round losers",
  );
  T.recordDuel(t, "L0:0", 0);
  T.recordDuel(t, "L0:1", 1);
  T.recordDuel(t, "1:0", 0);
  T.recordDuel(t, "1:1", 1);
  const l1 = T.losersEntries(t, 1);
  ok(
    l1.map((e) => e.id).join() === "2,5,8,3",
    "losers' round 2: survivors against the winners' round 2 losers, crossed over: " +
      l1.map((e) => e.id),
  );
}

// --- Best of 3 / 5 and draws --------------------------------------------------------------------------------------------
{
  const t = fill(T.newTournament(4, { bestOf: 3 }));
  const n = T.nextMatch(t);
  ok(n.key === "0:0" && n.game === 1, "duel 1 of the first match");
  ok(
    T.recordDuel(t, n.key, 0).winner === null &&
      T.nextMatch(t).key === "0:0" &&
      T.nextMatch(t).game === 2,
    "1-0: the match goes on",
  );
  ok(
    T.recordDuel(t, n.key, 1).winner === null &&
      t.score["0:0"].join() === "1,1",
    "1-1",
  );
  ok(
    T.recordDuel(t, n.key, 2).winner === null && T.nextMatch(t).game === 4,
    "a draw counts for neither and adds a duel",
  );
  ok(
    T.recordDuel(t, n.key, 1).winner === 1 && t.won["0:0"] === 1,
    "2-1: the second duelist wins the match",
  );
  ok(T.nextMatch(t).key === "0:1", "the next match");
}
{
  const t = fill(T.newTournament(4, { bestOf: 5 }));
  for (const s of [0, 1, 0, 1])
    ok(
      T.recordDuel(t, "0:0", s).winner === null,
      "best of 5 goes on at " + t.score["0:0"].join("-"),
    );
  ok(T.recordDuel(t, "0:0", 0).winner === 0, "3 wins take a best of 5");
}
{
  const t = fill(T.newTournament(4));
  ok(
    T.recordDuel(t, "0:0", 2).winner === null &&
      T.recordDuel(t, "0:0", 2).winner === null,
    "two draws: played again",
  );
  const r = T.recordDuel(t, "0:0", 2, () => 0.9);
  ok(
    r.coin && r.winner === 1 && t.won["0:0"] === 1,
    "the third draw: a coin toss decides",
  );
}

// --- Turn limit ---------------------------------------------------------------------------------------------------------
ok(
  T.turnLimitResult({ turn: 20, lp: [1, 2] }, 20) === null,
  "turn 20 of 20 still plays",
);
ok(
  T.turnLimitResult({ turn: 21, lp: [3000, 5000] }, 20).player === 1,
  "past the limit: more LP wins",
);
ok(
  T.turnLimitResult({ turn: 31, lp: [6000, 500] }, 30).player === 0,
  "player 1 with more LP",
);
const tie = T.turnLimitResult({ turn: 11, lp: [4000, 4000] }, 10);
ok(tie.player === 2 && tie.turnLimit, "equal LP: a draw");
ok(
  T.turnLimitResult({ turn: 99, lp: [1, 2] }, 0) === null &&
    T.turnLimitResult({ turn: 99, lp: [1, 2], finished: { player: 0 } }, 10) ===
      null,
  "no limit, or a finished duel: nothing",
);

// --- Markup -------------------------------------------------------------------------------------------------------------
{
  const size = T.tournamentMarkup(null, view, {
    settings: T.cleanSettings({
      format: "double",
      bestOf: 3,
      lp: 4000,
      turnLimit: 20,
      hand: 6,
    }),
  });
  ok(
    size.includes('data-cpu="t-settings"') &&
      size.includes('aria-label="Tournament settings"') &&
      size.includes("navigation-icon"),
    "the gear on the size screen",
  );
  ok(
    !size.includes("<i>Double elimination</i>"),
    "no rules line on the size screen (user, Dec 14)",
  );
  {
    const b = T.tournamentMarkup(
      T.newTournament(8, {
        format: "double",
        bestOf: 3,
        lp: 4000,
        turnLimit: 20,
        hand: 6,
      }),
      view,
    );
    ok(
      [
        "Double elimination",
        "Best of 3",
        "Starting LP: 4000",
        "Turn limit: 20",
        "Opening hand: 6",
      ].every((p) => b.includes(`<i>${p}</i>`)),
      "the rules line on the bracket",
    );
  }
  ok(
    T.tournamentMarkup(T.newTournament(8), view).includes(
      "<i>Single elimination</i> · <i>Best of 1</i> · <i>Starting LP: 8000</i></p>",
    ),
    "the default rules line on the bracket",
  );
  const t = T.newTournament(8, { format: "double", bestOf: 3 });
  let html = T.tournamentMarkup(t, view);
  ok(
    html.includes('data-cpu="t-settings"') &&
      html.includes("t-double") &&
      html.includes("Losers' bracket") &&
      (html.match(/data-key="L\d:\d"/g) || []).length === 6,
    "double: the gear, a losers' bracket with 6 matches",
  );
  ok(
    html.includes('data-key="G0:0"') &&
      html.includes("Grand final") &&
      html.includes("Winners' final") &&
      !html.includes('data-key="G1:0"'),
    "the grand final, no reset yet",
  );
  ok(!/<strong>|<span>/.test(html), "portraits only, no name labels");
  fill(t);
  T.recordDuel(t, "0:0", 1);
  html = T.tournamentMarkup(t, view);
  ok(
    /<i class="t-score">0–1<\/i>/.test(html) &&
      html.includes(">Skip match<") &&
      /t-status-score">0–1</.test(html),
    "best of 3: score badge, Skip match, the next match's score",
  );
  for (let n; (n = T.nextMatch(t)) && n.key !== "G0:0";)
    (T.recordDuel(t, n.key, 0), T.recordDuel(t, n.key, 0));
  T.recordDuel(t, "G0:0", 1);
  T.recordDuel(t, "G0:0", 1);
  html = T.tournamentMarkup(t, view);
  ok(
    html.includes('data-key="G1:0"') &&
      html.includes("Bracket reset") &&
      html.indexOf("G1:0") < html.indexOf("G0:0"),
    "the bracket reset, above the grand final",
  );
  const intro = T.tournamentMarkup(t, view, { intro: T.nextMatch(t) });
  ok(
    intro.includes("<b>Bracket reset</b>") && intro.includes("<b>Duel 1</b>"),
    "the VS intro names the match and the duel",
  );
  T.recordDuel(t, "G1:0", 1);
  T.recordDuel(t, "G1:0", 1);
  ok(
    T.champion(t) === T.grandFinalEntries(t)[1] &&
      T.tournamentMarkup(t, view).includes("wins the tournament"),
    "the losers' side wins the reset and the tournament",
  );
  const single = T.tournamentMarkup(fill(T.newTournament(8)), view);
  ok(
    !single.includes("t-losers") &&
      !single.includes("t-score") &&
      single.includes(">Skip duel<"),
    "single elimination best of 1 looks as before",
  );
}
{
  const open = T.settingsMarkup(T.cleanSettings({ lp: 12345 }));
  ok(
    (open.match(/data-tset=/g) || []).length === 9 && !/ disabled/.test(open),
    "the window: 9 controls",
  );
  ok(
    /<option value="custom" selected>/.test(open) &&
      /data-tset="lpCustom"[^>]*value="12345"(?! hidden)/.test(open),
    "an unlisted LP shows Custom and the number box",
  );
  ok(
    /data-tset="lpCustom"[^>]*hidden/.test(T.settingsMarkup(D)),
    "a listed LP hides the number box",
  );
  ok(
    [
      "Format",
      "Match length",
      "Starting LP",
      "Turn limit",
      "Opening hand",
      "Duel speed",
      "Off",
      "After turn 10",
      "Best of 5",
      "Double elimination",
      "5 cards",
    ].every((s) => open.includes(">" + s + "<")),
    "labels and options",
  );
  const locked = T.settingsMarkup(D, true);
  ok(
    (locked.match(/ disabled/g) || []).length === 9 &&
      locked.includes("its settings can't change"),
    "a started tournament: read only",
  );
}

// --- Viewer wiring ------------------------------------------------------------------------------------------------------
const viewer = text("android/web/cpu-viewer.js");
ok(
  viewer.includes(
    "const rules=this.match?settingsOf(this.tournament):null,lp=rules?.lp??8000,hand=rules?.hand??5;",
  ) &&
    viewer.includes(
      "this.state=this.engine.start(main[0],main[1],lp,lp,hand,this.seed,decks[0].extra,decks[1].extra,PASSIVES,hand)",
    ) &&
    viewer.includes("lp,enemyLP:lp,draw:hand,enemyDraw:hand,seed:this.seed"),
  "a watched tournament duel starts with the tournament's LP and hand; other duels as before",
);
ok(
  viewer.includes(
    "const limit=this.match&&turnLimitResult(this.state,settingsOf(this.tournament).turnLimit);if(limit)this.state={...this.state,finished:limit}",
  ),
  "a watched duel stops at the turn limit",
);
ok(
  viewer.includes(
    "if(action==='t-settings')return this.openTournamentSettings();",
  ) &&
    viewer.includes(
      "newTournament(Number(button.dataset.size),this.tournamentSettings())",
    ),
  "the gear opens the window; a new bracket takes the device settings",
);
ok(
  /if\(rules\.shuffle\)shuffleSlots\(t\);if\(rules\.speed\)this\.speed=rules\.speed;t\.started=true/.test(
    viewer,
  ),
  "Start shuffles and sets the speed when asked",
);
ok(
  viewer.includes("&&settingsOf(t).autoNext)this.advance()"),
  "the next duel starts by itself only when that is on",
);
ok(
  /const box=document\.querySelector\('dialog\[open\] \.t-settings'\);if\(!box\|\|locked\)return;/.test(
    viewer,
  ) &&
    viewer.includes(
      "if(this.tournament&&!this.tournament.started)this.tournament.settings=next",
    ),
  "changes save and reach only a bracket that has not started",
);
ok(
  text("android/web/mobile.js").includes(
    "if(s.finished?.turnLimit)return s.finished.player<2?`${who[s.finished.player]} wins on LP at the turn limit.`:'Equal LP at the turn limit: a draw.';",
  ),
  "the playback bar says the turn limit ended it",
);
{
  const shuffled = fill(T.newTournament(8));
  const before = shuffled.slots.map((s) => s.id).join();
  T.shuffleSlots(
    shuffled,
    (() => {
      let x = 0.1;
      return () => (x = (x * 7.3) % 1);
    })(),
  );
  ok(
    shuffled.slots
      .map((s) => s.id)
      .sort((a, b) => a - b)
      .join() === before && shuffled.slots.map((s) => s.id).join() !== before,
    "shuffling keeps every duelist",
  );
}

// --- Strings are in the translation script --------------------------------------------------------------------------
const terms = text("tools/i18n/add_dec12_tourney_terms.py");
for (const key of [
  "Tournament settings",
  "Losers' round {0}",
  "Starting LP: {0}",
  "After turn {0}",
  "{0} wins on LP at the turn limit.",
  "After {0} draws in one match, a coin toss sent {1} through.",
])
  ok(
    has(terms, key.includes("'") ? `"${key}"` : `'${key}'`),
    "translated: " + key,
  );

// --- Real duels: a 4-deck double-elimination tournament at 4000 LP, opening hand 4, turn limit 10 ---------------------
const meta = json("android/web/content.json"),
  { MobileDuel } = await import("./web/duel.js");
const characters = {
    ...Object.fromEntries(meta.characters.map((c, i) => [i, c])),
    ...(meta.cpuWatchOpponents || {}),
  },
  cpuDecks = meta.cpuWatchDecks || meta.cpuDecks;
const realIds = Object.keys(cpuDecks)
  .map(Number)
  .filter((id) => characters[id] && cpuDecks[id]?.some((d) => d?.main?.length));
const tab = T.tierTabs({ characters, cpuDecks }, realIds)[0];
const data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json");
const real = T.newTournament(4, {
  format: "double",
  lp: 4000,
  turnLimit: 10,
  hand: 4,
});
real.slots = tab.entries.slice(0, 4);
real.started = true;
const rules = T.settingsOf(real);
let duels = 0,
  limited = 0;
for (let n; (n = T.nextMatch(real)) && duels < 16; duels++) {
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const start = e.start.bind(e);
  let first = null;
  e.start = (...args) => (first = structuredClone(start(...args)));
  const decks = [n.a, n.b].map((x) => cpuDecks[x.id][x.tier]);
  const result = await T.playOutDuel(
    e,
    decks.map((d) => d.main),
    decks.map((d) => d.extra),
    2000 + duels,
    rules,
  );
  // The second duelist has not drawn yet at the first prompt (the first may already have drawn for turn 1).
  if (duels === 0)
    ok(
      first.lp.join() === "4000,4000" &&
        first.players[1].hand.filter(Boolean).length === 4 &&
        first.players[0].hand.filter(Boolean).length <= 5,
      "the duel starts at 4000 LP with a 4-card opening hand: " +
        first.lp +
        " / " +
        first.players.map((p) => p.hand.filter(Boolean).length),
    );
  ok(result, "duel " + (duels + 1) + " has a result");
  if (result.turnLimit) limited++;
  T.recordDuel(
    real,
    n.key,
    result.player === 0 || result.player === 1 ? result.player : 2,
  );
  e.destroy();
}
ok(
  T.champion(real),
  "the real double-elimination tournament ends with a champion",
);
// A turn limit that is always reached: 2 turns at 16000 LP.
{
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const decks = [0, 1].map(
    (i) => cpuDecks[tab.entries[i].id][tab.entries[i].tier],
  );
  const r = await T.playOutDuel(
    e,
    decks.map((d) => d.main),
    decks.map((d) => d.extra),
    77,
    { lp: 16000, hand: 5, turnLimit: 2 },
  );
  ok(
    r?.turnLimit && [0, 1, 2].includes(r.player),
    "a 2-turn limit at 16000 LP stops the duel: " + JSON.stringify(r),
  );
  e.destroy();
}
console.log(
  `test_tourney_settings_dec12: ${checks} checks, ${duels} real duels (${limited} reached the turn limit), champion ${characters[T.champion(real).id].name}`,
);
