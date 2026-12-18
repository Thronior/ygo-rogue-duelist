// Free Duels tournaments (user, Dec 13: a tournament mode in Free Duels where the player enters a bracket against CPU
// duelists and plays their own matches; the CPU matches can be watched or played out at once, no relics, no reward, the
// bracket survives closing the app). android/web/cpu-tournament.js player mode, android/web/sandbox-setup.js (the
// player's slot, their duel and its result), android/web/cpu-viewer.js (Skip to my duel, Quit), the mobile.js wiring
// and the 10 languages. Ends with one real duel of the player's own deck played in the core.
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const el = () => ({
  style: {},
  classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
  setAttribute() {},
  addEventListener() {},
  removeEventListener() {},
  appendChild() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  dataset: {},
});
globalThis.window ??= globalThis;
globalThis.addEventListener ??= () => {};
globalThis.removeEventListener ??= () => {};
globalThis.document ??= {
  createElement: el,
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener() {},
  body: el(),
  documentElement: el(),
};
globalThis.Audio ??= class {
  play() {
    return Promise.resolve();
  }
  pause() {}
};
globalThis.Image ??= class {};
globalThis.navigator ??= {};
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
const store = new Map();
globalThis.localStorage ??= {
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const T = await import("./web/cpu-tournament.js"),
  S = await import("./web/sandbox-setup.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};
const content = { characters: {}, cpuDecks: {} };
for (let i = 1; i <= 16; i++) {
  content.characters[i] = { name: "Duelist " + i, sprite: i + ".png" };
  content.cpuDecks[i] = [{ label: "Tier 1", main: [1] }];
}
const view = {
  ...content,
  watchIds: Object.keys(content.cpuDecks).map(Number),
};
const you = {
  id: 1,
  tier: 0,
  you: true,
  title: "My Deck",
  deck: { main: [5, 6], extra: [7] },
};
const bracket = (size, settings, at = 0) => {
  const t = T.newTournament(size, settings);
  t.slots = t.slots.map((_, i) => ({ id: i + 1, tier: 0 }));
  t.slots[at] = { ...you };
  t.started = true;
  return t;
};

// --- The player in the bracket -------------------------------------------------------------------------------------------
{
  const t = bracket(8);
  const n = T.nextMatch(t);
  ok(
    T.playerSide(n) === 0 &&
      T.playerSide({ a: { id: 2 }, b: { ...you } }) === 1 &&
      T.playerSide({ a: { id: 2 }, b: { id: 3 } }) === -1,
    "the player's side of a match",
  );
  ok(T.playerLosses(t) === 0 && !T.playerOut(t), "nobody lost yet");
  T.recordDuel(t, n.key, 1);
  ok(
    T.playerLosses(t) === 1 && T.playerOut(t),
    "single elimination: one lost match and the player is out",
  );
}
{
  const t = bracket(8, { format: "double" });
  T.recordDuel(t, "0:0", 1);
  ok(
    T.playerLosses(t) === 1 && !T.playerOut(t),
    "double elimination: still in after one lost match",
  );
  for (let n; (n = T.nextMatch(t));) {
    const p = T.playerSide(n);
    T.recordDuel(t, n.key, p >= 0 ? 1 - p : 0);
  }
  ok(
    T.playerLosses(t) === 2 &&
      T.playerOut(t) &&
      T.champion(t) &&
      !T.isYou(T.champion(t)),
    "out after the second loss; a CPU wins",
  );
}
{
  const t = bracket(4, { format: "double" }, 3);
  for (let n; (n = T.nextMatch(t));) {
    const p = T.playerSide(n);
    T.recordDuel(t, n.key, p >= 0 ? p : 0);
  }
  ok(
    T.isYou(T.champion(t)) && T.playerLosses(t) === 0,
    "the player can win from any slot",
  );
}

// --- Result notes ----------------------------------------------------------------------------------------------------------
{
  const n = { a: { ...you }, b: { id: 4 } },
    name = (e) => (e?.you ? "You" : "Duelist " + e.id);
  ok(
    T.resultNote({ coin: true, winner: 0 }, 2, null, n, name) ===
      "After 3 draws in one match, a coin toss sent you through.",
    "coin toss for the player",
  );
  ok(
    T.resultNote({ coin: true, winner: 1 }, 2, null, n, name) ===
      "After 3 draws in one match, a coin toss sent Duelist 4 through.",
    "coin toss for a CPU",
  );
  ok(
    T.resultNote({ winner: null }, 0, { turnLimit: true }, n, name) ===
      "You win on LP at the turn limit.",
    "the player wins at the turn limit",
  );
  ok(
    T.resultNote({ winner: null }, 1, { turnLimit: true }, n, name) ===
      "Duelist 4 wins on LP at the turn limit.",
    "a CPU wins at the turn limit",
  );
  ok(
    T.resultNote({ winner: null }, 2, { turnLimit: true }, n, name).startsWith(
      "Equal LP",
    ) && T.resultNote({ winner: 0 }, 0, null, n, name) === "",
    "draws and plain wins",
  );
}

// --- Markup ----------------------------------------------------------------------------------------------------------------
{
  const size = T.tournamentMarkup(null, view, { player: true });
  ok(
    ["4", "8", "16"].every((n) => size.includes(`data-size="${n}"`)) &&
      !size.includes('data-size="32"'),
    "player mode offers 4, 8 and 16 duelists",
  );
  ok(
    !size.includes("t-player-note") &&
      !size.includes("t-rules") &&
      size.includes("t-player-mode"),
    'no notes or rules line on the size screen (user, Dec 14: "remove all of this text")',
  );
  ok(
    T.tournamentMarkup(null, view).includes('data-size="32"') &&
      !T.tournamentMarkup(null, view).includes("No relics"),
    "Watch CPU duel tournaments are unchanged",
  );
  const t = T.newTournament(8);
  t.slots[0] = { ...you };
  let html = T.tournamentMarkup(t, view, { player: true });
  ok(
    html.includes("t-you-tag") &&
      html.includes('data-slot="0"') &&
      html.includes('aria-label="Choose your deck"') &&
      !html.includes('data-slot="1"'),
    'the player\'s face has a "You" tag and picks the deck; opponents cannot be picked',
  );
  ok(
    html.includes('title="You · My Deck"'),
    "the player's face names their deck",
  );
  t.slots = t.slots.map((s, i) => s || { id: i + 1, tier: 0 });
  t.started = true;
  html = T.tournamentMarkup(t, view, { player: true });
  ok(
    html.includes('data-cpu="t-play"') &&
      !html.includes('data-cpu="t-next"') &&
      html.includes('data-cpu="t-quit"'),
    "the player's match: Play my duel, Quit tournament",
  );
  ok(
    html.includes("Quarterfinals: You vs Duelist 2"),
    "the status names the player",
  );
  T.recordDuel(t, "0:0", 0);
  html = T.tournamentMarkup(t, view, { player: true });
  ok(
    ["t-next", "t-skip", "t-ahead"].every((a) =>
      html.includes(`data-cpu="${a}"`),
    ) &&
      html.includes(">Skip to my duel<") &&
      html.includes(">Watch the duel<"),
    "a CPU match: watch, skip, skip to my duel",
  );
  ok(!html.includes("t-out"), "still in");
  T.recordDuel(t, "1:0", 1);
  html = T.tournamentMarkup(t, view, { player: true });
  ok(
    html.includes('class="t-out"') && html.includes(">Finish the tournament<"),
    "out: the note and Finish the tournament",
  );
  const won = bracket(4);
  for (let n; (n = T.nextMatch(won));)
    T.recordDuel(won, n.key, Math.max(0, T.playerSide(n)));
  won.celebrate = true;
  html = T.tournamentMarkup(won, view, { player: true });
  ok(
    html.includes("You win the tournament!") &&
      html.includes("<h2>You</h2>") &&
      html.includes("My Deck · 4 duelists") &&
      !html.includes("t-quit"),
    "the player as champion",
  );
  const bo3 = bracket(4, { bestOf: 3 });
  T.recordDuel(bo3, "0:0", 0);
  ok(
    T.tournamentMarkup(bo3, view, { player: true }).includes(
      'data-cpu="t-play"',
    ),
    "a best-of match goes on with Play my duel",
  );
  ok(
    !T.settingsMarkup(T.TOURNAMENT_DEFAULTS, false, true).includes(
      "autoNext",
    ) && T.settingsMarkup(T.TOURNAMENT_DEFAULTS).includes("autoNext"),
    "player mode has no auto-start setting",
  );
}

// --- Saved on the device -------------------------------------------------------------------------------------------------
{
  const fake = new Map(),
    st = {
      getItem: (k) => fake.get(k) ?? null,
      setItem: (k, v) => fake.set(k, v),
      removeItem: (k) => fake.delete(k),
    };
  const t = bracket(8, { bestOf: 3, turnLimit: 20 });
  T.recordDuel(t, "0:0", 0);
  T.recordDuel(t, "0:0", 0);
  T.recordDuel(t, "0:1", 2);
  t.note = "a note";
  t.fresh = { key: "0:0" };
  t.picking = 3;
  T.saveTournament(t, st);
  const back = T.loadTournament(() => true, st);
  ok(
    back &&
      back.size === 8 &&
      back.started &&
      back.won["0:0"] === 0 &&
      back.score["0:0"].join() === "2,0" &&
      back.drawn["0:1"] === 1 &&
      back.note === "a note",
    "the bracket comes back",
  );
  ok(
    back.settings.bestOf === 3 &&
      back.settings.turnLimit === 20 &&
      back.picking === null &&
      !back.fresh,
    "its settings; nothing on screen is kept",
  );
  ok(
    JSON.stringify(back.slots[0]) === JSON.stringify(you),
    "the player's own deck is kept",
  );
  ok(T.nextMatch(back).key === "0:1", "play goes on where it stopped");
  ok(
    T.loadTournament((e) => e.id !== 5, st) === null ||
      T.loadTournament((e) => e.id !== 5, st).started === false,
    "a deck that no longer exists leaves the bracket unstarted",
  );
  const raw = JSON.parse(fake.get(T.FREE_TOURNAMENT_KEY));
  for (const [label, bad] of [
    [
      "no player",
      { ...raw, slots: raw.slots.map((s) => ({ ...s, you: false })) },
    ],
    ["wrong size", { ...raw, size: 6 }],
    ["short", { ...raw, slots: raw.slots.slice(1) }],
    ["damaged", "{oops"],
  ]) {
    fake.set(
      T.FREE_TOURNAMENT_KEY,
      typeof bad === "string" ? bad : JSON.stringify(bad),
    );
    ok(T.loadTournament(() => true, st) === null, "refused: " + label);
  }
  fake.set(
    T.FREE_TOURNAMENT_KEY,
    JSON.stringify({ ...raw, won: { "0:0": 5, x: 1, "1:0": 1 } }),
  );
  ok(
    JSON.stringify(T.loadTournament(() => true, st).won) === '{"1:0":1}',
    "bad results are dropped",
  );
  T.saveTournament(null, st);
  ok(!fake.has(T.FREE_TOURNAMENT_KEY), "a quit tournament is forgotten");
  const broken = {
    getItem: () => {
      throw Error("denied");
    },
    setItem: () => {
      throw Error("full");
    },
    removeItem: () => {
      throw Error("x");
    },
  };
  T.saveTournament(t, broken);
  ok(
    T.loadTournament(() => true, broken) === null,
    "storage errors are harmless",
  );
  const store2 = new Map(),
    st2 = {
      getItem: (k) => store2.get(k) ?? null,
      setItem: (k, v) => store2.set(k, v),
    };
  T.saveSettings({ lp: 4000 }, st2, T.FREE_SETTINGS_KEY);
  ok(
    T.loadSettings(st2, T.FREE_SETTINGS_KEY).lp === 4000 &&
      T.loadSettings(st2).lp === 8000,
    "Free Duels tournament settings are kept apart from Watch CPU duel's",
  );
}

// --- The player's duel result (sandbox-setup.js recordFreeTournamentDuel) -------------------------------------------------
{
  const name = (e) => "Duelist " + e.id,
    put = (t) => T.saveTournament(t),
    get = () => T.loadTournament(() => true);
  let t = bracket(4);
  put(t);
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      0,
      { player: 0 },
      name,
    ).join() === "You win the match and move on." && get().won["0:0"] === 0,
    "a win: the player moves on",
  );
  ok(
    S.recordFreeTournamentDuel({ key: "0:0", side: 0 }, 0, { player: 0 }, name)
      .length === 0,
    "the same duel cannot be recorded twice",
  );
  ok(
    S.recordFreeTournamentDuel({ key: "0:1", side: 0 }, 0, { player: 0 }, name)
      .length === 0,
    "a match the player is not in is refused",
  );
  t = get();
  T.recordDuel(t, "0:1", 0);
  put(t);
  ok(
    S.recordFreeTournamentDuel(
      { key: "1:0", side: 0 },
      0,
      { player: 0 },
      name,
    ).join() === "You win the tournament!" && T.isYou(T.champion(get())),
    "the final: the player is champion",
  );
  t = bracket(4, {}, 1);
  put(t);
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 1 },
      1,
      { player: 1 },
      name,
    ).join() === "You are out of the tournament." && get().won["0:0"] === 0,
    "the player on side b loses: the other side wins the match",
  );
  t = bracket(4, { bestOf: 3 });
  put(t);
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      1,
      { player: 1 },
      name,
    ).join() === "Match score: 0–1",
    "best of 3: the score from the player's side",
  );
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      2,
      { player: 2, turnLimit: true },
      name,
    )
      .join()
      .startsWith("Equal LP at the turn limit"),
    "a draw at the turn limit is played again",
  );
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      0,
      { player: 0, turnLimit: true },
      name,
    ).join(" | ") === "You win on LP at the turn limit. | Match score: 1–1",
    "a turn-limit win",
  );
  t = bracket(8, { format: "double" });
  put(t);
  ok(
    S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      1,
      { player: 1 },
      name,
    ).join() === "You drop to the losers' bracket.",
    "double elimination: the losers' bracket",
  );
  T.saveTournament(null);
  ok(
    S.recordFreeTournamentDuel({ key: "0:0", side: 0 }, 0, { player: 0 }, name)
      .length === 0,
    "no saved tournament: nothing happens",
  );
}

// --- Wiring: Free Duels screen, the duel, Options, turn limit -------------------------------------------------------------
{
  const sandbox = text("android/web/sandbox-setup.js"),
    viewer = text("android/web/cpu-viewer.js"),
    mobile = text("android/web/mobile.js");
  ok(
    /get playerMode\(\)\{return true\}/.test(sandbox) &&
      /get playerMode\(\)\{return false\}/.test(viewer),
    "player mode only in Free Duels",
  );
  ok(
    sandbox.includes("relics:[[],[]],allowed:[]") &&
      sandbox.includes("tournament:{key:n.key,side,turnLimit:rules.turnLimit}"),
    "the player's duel: no relics, the tournament's rules",
  );
  ok(
    sandbox.includes("lp:[rules.lp,rules.lp],draw:[rules.hand,rules.hand]"),
    "starting LP and opening hand",
  );
  ok(
    /new SandboxSetup\(\{[^)]*presenter:watchPresenter/.test(mobile) &&
      mobile.includes("if(bracket)cpuViewer.openBracket()"),
    "CPU matches can be watched; back from a duel opens the bracket",
  );
  ok(
    mobile.includes("snapshot=engine.respond(response);freeTurnLimit();") &&
      /function freeTurnLimit\(\)\{const limit=sandbox\?\.setup\?\.tournament\?\.turnLimit/.test(
        mobile,
      ),
    "the turn limit ends the player's duel",
  );
  ok(
    mobile.includes("if(sandbox.setup.tournament){const name=") &&
      mobile.includes(
        "btn('Back to the bracket','sandbox-bracket','','primary')",
      ),
    "the result window leads back to the bracket",
  );
  ok(
    mobile.includes(
      "sandbox.setup.tournament?'':`${btn('Your relics','relic-ledger')}",
    ) && mobile.includes("${btn('Back to the bracket','sandbox-bracket')}"),
    "Options: no relic buttons, Back to the bracket",
  );
  ok(
    mobile.includes("if(next==='bracket')return openSandbox({bracket:true});"),
    "leaving goes back to the bracket",
  );
  ok(
    viewer.includes("if(action==='t-play')return this.playMatch();") &&
      viewer.includes("if(!this.playerMode&&this.tournamentOpen&&nextMatch(t)"),
    "the player starts each duel; nothing starts by itself",
  );
}

// --- Later Dec 13: random opponents, 25% per tier (user: "all opponents should be selected randomly with each Tier having an
// equal chance of appearing in each slot (25% chance for T1, T2, T3, T4)"), the player's own deck picker with My decks
// ("allow players to also use custom decks"), skipping a watched CPU duel, and Skip to my duel keeping the animations ----
{
  const many = { characters: {}, cpuDecks: {} };
  const tiers = ["Tier 1", "Tier 2", "Tier 3", "Endless"];
  // Uneven pools on purpose: 30 duelists with a Tier 1 deck, 20 with Tier 2, 10 with Tier 3, 5 with Endless. Duelists 21-30
  // list an Opening Duel deck first and 31-40 start at Tier 2, as in the game: the tier is the deck's name, not its place.
  for (let i = 1; i <= 30; i++) {
    many.characters[i] = { name: "D" + i, sprite: i + ".png" };
    many.cpuDecks[i] = tiers.map((label, tier) =>
      i <= [30, 20, 10, 5][tier] ? { label, main: [1] } : null,
    );
    if (i > 20) many.cpuDecks[i].unshift({ label: "Opening Duel", main: [1] });
  }
  for (let i = 41; i <= 50; i++) {
    many.characters[i] = { name: "D" + i, sprite: i + ".png" };
    many.cpuDecks[i] = [
      { label: "Tier 2", main: [1] },
      { label: "Tier 3", main: [1] },
    ];
  }
  for (let i = 31; i <= 34; i++) {
    many.characters[i] = {
      name: "UC" + i,
      sprite: "u.png",
      ultimate_collector: true,
    };
    many.cpuDecks[i] = tiers.map((label) => ({ label, main: [1] }));
  }
  const ids = Object.keys(many.cpuDecks).map(Number);
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const count = [0, 0, 0, 0],
    pools = [30, 30, 20, 5],
    tierOf = (e) => tiers.indexOf(many.cpuDecks[e.id][e.tier].label);
  let opening = 0;
  let uc = 0,
    kept = true,
    early = 0,
    slots = 0,
    real = true;
  for (let run = 0; run < 400; run++) {
    const t = T.newTournament(16);
    t.slots[0] = { ...you };
    T.fillRandomTiers(t, many, ids, random);
    kept &&= T.isYou(t.slots[0]);
    const seen = new Set(),
      per = [0, 0, 0, 0];
    for (const e of t.slots.slice(1)) {
      slots++;
      const tier = tierOf(e);
      if (tier < 0) {
        opening++;
        continue;
      }
      count[tier]++;
      if (many.characters[e.id].ultimate_collector) uc++;
      const k = e.id + ":" + e.tier;
      per[tier]++;
      if (seen.has(k) && per[tier] <= pools[tier]) early++;
      seen.add(k);
      real &&= !!many.cpuDecks[e.id][e.tier]?.main?.length;
    }
  }
  ok(real, "every drawn deck exists");
  ok(
    kept && slots === 6000 && uc === 0 && opening === 0,
    "every slot but the player's is filled; Opening Duel and Ultimate Collector decks are no tier",
  );
  ok(
    count.every((c) => Math.abs(c / slots - 0.25) < 0.02),
    "each tier fills about 25% of the slots whatever the pool sizes: " +
      count.map((c) => ((100 * c) / slots).toFixed(1) + "%").join(" "),
  );
  ok(
    early === 0,
    "no deck twice in one bracket until its tier has no other left",
  );
  const one = {
      characters: { 1: { name: "A" }, 2: { name: "B" } },
      cpuDecks: {
        1: [{ label: "Tier 1", main: [1] }],
        2: [{ label: "Tier 1", main: [1] }],
      },
    },
    small = T.newTournament(4);
  T.fillRandomTiers(small, one, [1, 2], () => 0.9);
  ok(
    small.slots.every((e) => e?.tier === 0),
    "a tier with no decks falls back to one that has them",
  );
  const keep = T.newTournament(4);
  keep.slots[2] = { id: 3, tier: 1 };
  T.fillRandomTiers(keep, many, ids, random);
  ok(
    keep.slots[2].id === 3 && keep.slots.every(Boolean),
    "only empty slots are drawn",
  );
}
{
  const t = T.newTournament(4);
  t.slots = [
    { ...you },
    { id: 2, tier: 0 },
    { id: 3, tier: 0 },
    { id: 4, tier: 0 },
  ];
  let html = T.tournamentMarkup(t, view, { player: true });
  ok(
    html.includes('data-cpu="t-random">New opponents<') &&
      !html.includes("Fill empty slots") &&
      html.includes('data-cpu="t-start"'),
    "before the start: New opponents and Start tournament",
  );
  ok(
    html.includes(
      "Tap your own slot to change your deck, saved decks from My decks included.",
    ),
    "the status says how to change the deck",
  );
  const size = T.tournamentMarkup(null, view, { player: true });
  ok(
    !size.includes(
      "Opponents are drawn at random, each tier equally likely.",
    ) && !size.includes("Choose your opponents"),
    "the size screen has no draw note",
  );
  t.slots[0] = { id: 1, tier: 0, you: true, title: "Duelist 1 · Tier 1" };
  t.picking = 0;
  const own = [
    {
      key: "custom:1",
      title: "Zombie Mix",
      label: "Custom deck",
      deck: { main: [1, 2] },
      picture: "cards/1.jpg",
    },
    {
      key: "custom:2",
      title: "Empty",
      label: "Custom deck",
      deck: { main: [] },
    },
  ];
  html = T.tournamentMarkup(t, { ...view, ownDecks: own }, { player: true });
  ok(
    html.includes('aria-label="Your deck"') &&
      html.includes('data-tab="My decks"') &&
      html.includes('data-tab="Tier 1"'),
    "your slot opens a picker with the tiers and My decks",
  );
  ok(
    html.includes(
      'class="t-pick selected" data-cpu="t-pick" data-id="1" data-tier="0"',
    ),
    "the current character deck is marked",
  );
  t.tab = "My decks";
  html = T.tournamentMarkup(t, { ...view, ownDecks: own }, { player: true });
  ok(
    html.includes('data-cpu="t-own" data-key="custom:1"') &&
      html.includes("Zombie Mix") &&
      !html.includes('data-key="custom:2"'),
    "My decks lists saved decks, custom ones included, not empty ones",
  );
  t.slots[0] = { ...you, key: "custom:1" };
  t.tab = null;
  ok(
    T.tournamentMarkup(
      t,
      { ...view, ownDecks: own },
      { player: true },
    ).includes("t-pick t-pick-own selected"),
    "the chosen saved deck is marked",
  );
  ok(
    T.tournamentMarkup(t, { ...view, ownDecks: [] }, { player: true }).includes(
      "No saved decks yet. Build one in the Deck editor.",
    ),
    "no saved decks: a hint",
  );
  t.picking = 1;
  ok(
    !T.tournamentMarkup(
      t,
      { ...view, ownDecks: own },
      { player: true },
    ).includes('aria-label="Your deck"'),
    "a CPU slot never opens the deck picker",
  );
}
// SandboxSetup's bracket actions, on a stand-in viewer.
{
  const t = T.newTournament(4);
  t.slots = [
    { ...you },
    { id: 2, tier: 0 },
    { id: 3, tier: 0 },
    { id: 4, tier: 0 },
  ];
  let shown = 0;
  const fake = {
    tournament: t,
    content: { ...content, cards: [] },
    ids: view.watchIds,
    savedPick: { characters: [1, 2], tiers: [0, 0], ownDecks: [null, null] },
    showTournament() {
      shown++;
    },
    ownDeckList: () => [
      {
        key: "custom:9",
        title: "Mine",
        label: "Custom deck",
        deck: { main: [3, 4], extra: [] },
        character: null,
      },
      {
        key: "5:Tier 1",
        title: "Duelist 5",
        label: "Tier 1",
        deck: { main: [8] },
        character: 5,
        tier: 0,
      },
    ],
  };
  const act = (a, data = {}) =>
    S.SandboxSetup.prototype.tournamentAction.call(fake, a, { dataset: data });
  await act("t-slot", { slot: "2" });
  ok(t.picking == null && shown === 0, "a CPU slot cannot be picked");
  await act("t-slot", { slot: "0" });
  ok(t.picking === 0, "your slot opens the picker");
  await act("t-pick", { id: "7", tier: "0" });
  ok(
    fake.savedPick.characters[0] === 7 &&
      fake.savedPick.ownDecks[0] === null &&
      t.picking == null,
    'a character deck becomes the Free Duel "You" seat',
  );
  t.picking = 0;
  await act("t-own", { key: "custom:9" });
  ok(
    fake.savedPick.ownDecks[0]?.title === "Mine" &&
      fake.savedPick.characters[0] === 7,
    "a custom deck keeps the portrait",
  );
  t.picking = 0;
  await act("t-own", { key: "5:Tier 1" });
  ok(
    fake.savedPick.ownDecks[0]?.key === "5:Tier 1" &&
      fake.savedPick.characters[0] === 5,
    "an edited deck takes its duelist",
  );
  await act("t-random");
  ok(
    T.isYou(t.slots[0]) && t.slots.slice(1).every((s) => s === null),
    "New opponents empties the CPU slots for a fresh draw",
  );
  const sandbox = text("android/web/sandbox-setup.js");
  ok(
    sandbox.includes("if(!filled(t))fillRandomTiers(t,this.content,this.ids)"),
    "the bracket draws its empty slots when shown",
  );
  ok(
    text("android/web/cpu-viewer.js").includes(
      "{...this.content,watchIds:this.ids,ownDecks:this.tournament?.picking!=null?this.tournamentOwnDecks?.():undefined}",
    ),
    "the picker gets My decks with the content",
  );
}
{
  const { watchBarMarkup } = await import("./web/watch-duel.js"),
    bar = (o) =>
      watchBarMarkup({
        paused: false,
        finished: false,
        status: "",
        speed: 700,
        reveal: false,
        canBack: false,
        canFlag: false,
        replay: false,
        ...o,
      });
  ok(
    bar({ bracket: true, skip: "Skip duel" }).includes(
      'data-cpu="t-skip-live">Skip duel<',
    ) &&
      !bar({ bracket: true, skip: "Skip duel", finished: true }).includes(
        "t-skip-live",
      ) &&
      !bar({}).includes("t-skip-live"),
    "a watched tournament duel can be skipped from the bar",
  );
  const viewer = text("android/web/cpu-viewer.js"),
    mobile = text("android/web/mobile.js");
  ok(
    viewer.includes("if(action==='t-skip-live'&&this.match)") &&
      viewer.includes("return this.skipMatch()}") &&
      mobile.includes("skip:viewer.match?viewer.skipLabel?.():''"),
    "skipping leaves the duel screen and plays the match out at once",
  );
  ok(
    viewer.includes(
      "skipLabel(){return settingsOf(this.tournament).bestOf>1?'Skip match':'Skip duel'}",
    ),
    "Skip match in a best-of",
  );
  ok(
    viewer.includes(
      "await this.skipMatch(`Playing the CPU matches… ${total} left`,more);",
    ) &&
      viewer.includes("setTimeout(r,1300)") &&
      viewer.includes("t.fresh=null}"),
    "Skip to my duel shows each result's animation before the next match",
  );
}

// --- Fallen collectors are tagged UC in the bracket (itch, dariken, Dec 14: "sometimes when I watch a CPU match one of the
// CPUs is replaced by MaronX"): each wears a regular duelist's portrait, and the bracket shows portraits only -------------
{
  const uc = {
    characters: {
      1: { name: "Solomon Muto", sprite: "dm16.png" },
      107: {
        name: "MarlonX Exodia",
        sprite: "dm16.png",
        ultimate_collector: true,
      },
    },
    cpuDecks: {
      1: [{ label: "Tier 1", main: [1] }],
      107: [{ label: "Tier 1", main: [1] }],
    },
  };
  const t = T.newTournament(4);
  t.slots = [
    { id: 1, tier: 0 },
    { id: 107, tier: 0 },
    { id: 107, tier: 0, you: true, title: "Mine" },
    { id: 1, tier: 0 },
  ];
  const parts = T.tournamentMarkup(t, uc).split('class="t-face').slice(1),
    find = (k) => parts.find((x) => x.includes(k)) || "",
    faces = [
      find("Solomon Muto · "),
      find("MarlonX Exodia · Ultimate"),
      find("t-you"),
      "",
    ];
  ok(
    !faces[0].includes("t-uc-tag") &&
      faces[1].includes('<i class="t-uc-tag" aria-hidden="true">UC</i>') &&
      faces[1].includes('title="MarlonX Exodia · Ultimate Collector"'),
    "an Ultimate Collector face carries the UC tag; a regular one does not",
  );
  ok(
    !faces[2].includes("t-uc-tag") && faces[2].includes("t-you-tag"),
    "the player's own face keeps only the You tag",
  );
  t.started = true;
  ok(
    T.tournamentMarkup(t, uc).includes("t-uc-tag"),
    "the tag stays once the tournament runs",
  );
  const meta = json("android/web/content.json"),
    all = { ...meta.characters, ...meta.cpuWatchOpponents },
    regular = new Set(
      Object.values(all)
        .filter((c) => !c.ultimate_collector)
        .map((c) => c.sprite),
    );
  const collectors = Object.values(all).filter((c) => c.ultimate_collector);
  ok(
    collectors.length && collectors.every((c) => regular.has(c.sprite)),
    "why: every fallen collector (" +
      collectors.length +
      ") wears a regular duelist's portrait",
  );
  ok(
    text("android/web/mobile.css").includes(
      ".t-uc-tag{position:absolute;top:2px;right:2px;",
    ),
    "the tag is drawn",
  );
}

// --- Every new text in 10 languages ------------------------------------------------------------------------------------------
{
  const texts = [
    "Quit tournament",
    "Play my duel",
    "Watch the match",
    "Watch the duel",
    "Finish the tournament",
    "Skip to my duel",
    "You are out of the tournament.",
    "You win the tournament!",
    "Back to the bracket",
    "You take the first slot with your Free Duel deck.",
    "Opponents are drawn at random, each tier equally likely.",
    "Tap your own slot to change your deck, saved decks from My decks included.",
    "New opponents",
    "Choose your deck",
    "Match score: {0}–{1}",
    "You win the match and move on.",
    "You drop to the losers' bracket.",
    "After {0} draws in one match, a coin toss sent you through.",
    "You win on LP at the turn limit.",
    "Playing the CPU matches… {0} left",
    "Quit this tournament? Its bracket will be lost.",
    "No relics",
    "You",
  ];
  const sources = [
    "cpu-tournament.js",
    "cpu-viewer.js",
    "sandbox-setup.js",
    "mobile.js",
  ]
    .map((f) => text("android/web/" + f))
    .join("\n");
  for (const s of texts
    .slice(0, 21)
    .filter(
      (s) =>
        !s.startsWith("You take the first slot") &&
        !s.startsWith("Opponents are drawn"),
    ))
    ok(
      sources.includes(s.replace("{0}", "${").split("${")[0]),
      "used in the code: " + s,
    );
  for (const lang of [
    "de",
    "es",
    "fr",
    "it",
    "pt",
    "ja",
    "ko",
    "zh",
    "zh-tw",
    "ar",
  ]) {
    const ui = json(`data/i18n/ui/${lang}.json`),
      bundle = json(`android/web/i18n/${lang}.json`).ui;
    for (const s of texts) ok(ui[s] && bundle[s] === ui[s], `${lang}: ${s}`);
    for (const s of [
      "Tournament",
      "Skip duel",
      "Fill empty slots",
      "Start tournament",
      "{0} duelists",
      "Leave Free Duels",
      "Restart duel",
    ])
      ok(ui[s], `${lang}: ${s}`);
  }
}

// --- One real duel: the player's own deck against a CPU deck, played in the core the way Skip does ------------------------
{
  const meta = json("android/web/content.json"),
    { MobileDuel } = await import("./web/duel.js"),
    cpuDecks = meta.cpuWatchDecks || meta.cpuDecks;
  const data = json("android/web/engine-data.json"),
    scripts = json("android/web/scripts.json");
  const ids = Object.keys(cpuDecks).filter(
    (id) => cpuDecks[id]?.[0]?.main?.length,
  );
  const own = cpuDecks[ids[0]][0],
    cpu = cpuDecks[ids[1]][0];
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  try {
    const r = await T.playOutDuel(
      e,
      [own.main, cpu.main],
      [own.extra || [], cpu.extra || []],
      4242,
      { lp: 4000, hand: 5, turnLimit: 6 },
    );
    ok(
      r && [0, 1, 2].includes(r.player),
      "the duel ends with a result: " + JSON.stringify(r),
    );
    const t = bracket(4, { lp: 4000, turnLimit: 6 });
    T.saveTournament(t);
    const lines = S.recordFreeTournamentDuel(
      { key: "0:0", side: 0 },
      r.player,
      r,
      (e2) => "Duelist " + e2.id,
    );
    ok(
      lines.length > 0 &&
        (T.loadTournament(() => true).won["0:0"] != null || r.player === 2),
      "its result goes on the bracket: " + lines.join(" | "),
    );
  } finally {
    e.destroy();
  }
}

console.log(`PASS Free Duels tournaments: ${checks} checks`);
