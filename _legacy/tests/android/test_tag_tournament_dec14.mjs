// Tag tournaments (user, Dec 14: "allow for tag duel tournament in both free duel and watch cpu duel. The tag tournaments
// will have one AI companion and one player controlled deck"; "make tag a toggle when selecting how many duelists the
// tournament will have"). android/web/cpu-tournament.js (settings.tag, teams of two in each slot, the size screen's switch,
// team faces, the team picker), android/web/cpu-viewer.js (picking a team, watched and skipped Tag duels on the Tag
// engine), android/web/sandbox-setup.js (the player's team: their deck and a CPU partner, a Free Tag Duel), the duel
// screen wiring and the 10 languages. Ends with real Tag duels played out in the core and a watched-duel snapshot.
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
  S = await import("./web/sandbox-setup.js"),
  V = await import("./web/cpu-viewer.js");
const root = fileURLToPath(new URL("../", import.meta.url)),
  text = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""),
  json = (p) => JSON.parse(text(p));
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};
const labels = ["Tier 1", "Tier 2", "Tier 3", "Endless"];
const content = { characters: {}, cpuDecks: {} };
for (let i = 1; i <= 40; i++) {
  content.characters[i] = { name: "Duelist " + i, sprite: i + ".png" };
  content.cpuDecks[i] = [{ label: labels[i % 4], main: [1] }];
}
const ids = Object.keys(content.cpuDecks).map(Number),
  view = { ...content, watchIds: ids };
const TAG = { tag: true };

// --- Settings and the model ---------------------------------------------------------------------------------------------
ok(
  T.TOURNAMENT_DEFAULTS.tag === false &&
    T.cleanSettings({ tag: true }).tag === true &&
    T.cleanSettings({ tag: "yes" }).tag === false,
  "tag is a setting, off by default",
);
ok(
  T.readSettingsForm({ format: "double" }, true).tag === true &&
    T.readSettingsForm({ format: "double" }).tag === false,
  "the settings window keeps the size screen's Tag choice",
);
const t = T.newTournament(8, TAG);
ok(T.isTag(t) && !T.isTag(T.newTournament(8)), "isTag");
t.slots = t.slots.map((_, i) => ({ id: i + 1, tier: 0 }));
ok(!T.filled(t), "a Tag bracket is not filled while a team lacks its partner");
T.fillRandom(t, content, ids, () => 0.3);
ok(
  T.filled(t) && t.slots.every((s) => s.mate && content.cpuDecks[s.mate.id]),
  "Fill empty slots gives every team its partner",
);
const all = t.slots.flatMap((s) => [s.id, s.mate.id]);
ok(new Set(all).size === all.length, "no deck twice while enough remain");
const e = T.newTournament(4, TAG);
T.fillRandom(e, content, ids);
ok(
  e.slots.every((s) => s.mate) &&
    new Set(e.slots.flatMap((s) => [s.id, s.mate.id])).size === 8,
  "an empty Tag bracket fills both members of every team",
);
ok(
  T.entryName(content, { id: 1, tier: 0, mate: { id: 2, tier: 0 } }) ===
    "Duelist 1 & Duelist 2" &&
    T.entryName(content, { id: 1, you: true, mate: { id: 2 } }) ===
      "You & Duelist 2" &&
    T.entryName(content, { id: 3 }) === "Duelist 3",
  "team names",
);

// Player mode: opponents' partners roll their own tier (25% each); the player's partner is left to the player.
{
  const counts = {},
    you = {
      id: 1,
      tier: 0,
      you: true,
      title: "Mine",
      mate: { id: 2, tier: 0 },
    };
  let rolls = 0;
  for (let k = 0; k < 1500; k++) {
    const b = T.newTournament(4, TAG);
    b.slots[0] = { ...you };
    T.fillRandomTiers(b, content, ids);
    ok(
      b.slots[0].mate.id === 2 &&
        b.slots.slice(1).every((s) => s && s.mate && !T.isYou(s.mate)),
      "every opponent team has a partner; yours stays",
    );
    for (const s of b.slots.slice(1))
      for (const m of [s, s.mate]) {
        const l = content.cpuDecks[m.id][m.tier].label;
        counts[l] = (counts[l] || 0) + 1;
        rolls++;
      }
  }
  for (const l of labels)
    ok(
      Math.abs(counts[l] / rolls - 0.25) < 0.03,
      `${l}: ${((counts[l] / rolls) * 100).toFixed(1)}% of Tag draws`,
    );
  const half = T.newTournament(4, TAG);
  half.slots = [{ ...you }, { id: 5, tier: 0 }, null, null];
  T.fillRandomTiers(half, content, ids);
  ok(
    half.slots[1].id === 5 && half.slots[1].mate,
    "a team drawn before Tag was on gets a partner",
  );
}

// Saved Free Duels bracket: teams and the player's partner deck survive.
{
  const b = T.newTournament(4, TAG);
  b.slots = [
    {
      id: 1,
      tier: 0,
      you: true,
      title: "Mine",
      deck: { main: [5], extra: [] },
      mate: {
        id: 3,
        tier: 0,
        key: "custom:1",
        title: "Pal",
        deck: { main: [6], extra: [] },
      },
    },
    { id: 2, tier: 0, mate: { id: 4, tier: 0 } },
    { id: 5, tier: 0, mate: { id: 6, tier: 0 } },
    { id: 7, tier: 0, mate: { id: 8, tier: 0 } },
  ];
  T.saveTournament(b);
  const back = T.loadTournament(() => true);
  ok(
    T.isTag(back) &&
      back.slots[1].mate.id === 4 &&
      back.slots[0].mate.deck.main[0] === 6 &&
      back.slots[0].mate.title === "Pal" &&
      T.filled(back),
    "a saved Tag bracket loads with every team",
  );
  b.slots[2] = { id: 5, tier: 0 };
  T.saveTournament(b);
  ok(
    T.loadTournament(() => true).slots[2] === null,
    "a team saved without its partner is drawn again",
  );
  T.saveTournament(b);
  ok(
    T.loadTournament((e) => e.id !== 8).slots[3]?.mate == null,
    "a partner whose deck is gone is dropped",
  );
  T.saveTournament(null);
}

// --- Markup -------------------------------------------------------------------------------------------------------------
{
  const off = T.tournamentMarkup(null, view, { settings: T.cleanSettings() }),
    on = T.tournamentMarkup(null, view, { settings: T.cleanSettings(TAG) });
  ok(
    off.includes('data-cpu="t-tag" role="switch" aria-checked="false"') &&
      off.includes(">8 duelists<") &&
      !off.includes("teams<"),
    "the size screen has a Tag Duel switch, off: duelists",
  );
  ok(
    on.includes('aria-checked="true"') &&
      on.includes(">8 teams<") &&
      !on.includes("Teams of two share their LP.") &&
      !on.includes("<i>Tag Duel</i>"),
    "on: teams, no note or rules line (user, Dec 14)",
  );
  const pl = T.tournamentMarkup(null, view, {
    settings: T.cleanSettings(TAG),
    player: true,
  });
  ok(
    !pl.includes("A CPU partner duels beside you.") &&
      pl.includes(">16 teams<") &&
      !pl.includes(">32 teams<"),
    "player mode: no note, sizes up to 16",
  );
  const b = T.newTournament(4, TAG);
  b.slots = [
    { id: 1, tier: 0, mate: { id: 2, tier: 0 } },
    { id: 3, tier: 0 },
    null,
    null,
  ];
  const html = T.tournamentMarkup(b, view);
  ok(
    html.includes("Tournament · 4 teams") &&
      html.includes("t-face-team") &&
      html.includes(
        '<span class="t-team"><span><img loading="lazy" decoding="async" src="assets/1.png" alt=""></span><span><img loading="lazy" decoding="async" src="assets/2.png" alt="">',
      ),
    "a team face shows both portraits",
  );
  ok(
    html.includes('title="Duelist 1 · Tier 2 &amp; Duelist 2 · Tier 3"'),
    "its hover text names both",
  );
  b.picking = 1;
  b.pickSeat = 0;
  let pick = T.tournamentMarkup(b, view);
  ok(
    pick.includes('data-cpu="t-seat" data-seat="0" class="active"') &&
      pick.includes('data-cpu="t-seat" data-seat="1"') &&
      !pick.includes('data-seat="1" class="" aria-pressed="false" disabled'),
    "the team picker switches between its two duelists",
  );
  b.picking = 2;
  ok(
    T.tournamentMarkup(b, view).includes(
      'data-seat="1" class="" aria-pressed="false" disabled',
    ),
    "the partner waits for the first duelist",
  );
  const you = T.newTournament(4, TAG);
  you.slots = [
    { id: 1, tier: 0, you: true, title: "Mine", mate: { id: 2, tier: 0 } },
    { id: 3, tier: 0, mate: { id: 4, tier: 0 } },
    { id: 5, tier: 0, mate: { id: 6, tier: 0 } },
    { id: 7, tier: 0, mate: { id: 8, tier: 0 } },
  ];
  you.picking = 0;
  you.pickSeat = 1;
  pick = T.tournamentMarkup(you, { ...view, ownDecks: [] }, { player: true });
  ok(
    pick.includes("<h3>Your partner</h3>") &&
      pick.includes(">You</button>") &&
      pick.includes(">Partner</button>") &&
      pick.includes('class="t-pick selected" data-cpu="t-pick" data-id="2"'),
    "your slot: You or Partner, the partner marked",
  );
  you.picking = null;
  ok(
    T.tournamentMarkup(you, view, { player: true }).includes(
      "Tap your own slot to change your deck or your partner.",
    ),
    "player status line",
  );
  you.started = true;
  for (let n; (n = T.nextMatch(you));) T.recordDuel(you, n.key, 0);
  you.celebrate = true;
  const champ = T.tournamentMarkup(you, view, { player: true });
  ok(
    champ.includes("<h2>You &amp; Duelist 2</h2>") &&
      champ.includes("t-champ-team") &&
      champ.includes("4 teams"),
    "the champion screen shows the team",
  );
  ok(
    champ.includes("You &amp; Duelist 2 wins the tournament!") ||
      champ.includes("You win the tournament!"),
    "the winner line",
  );
}

// --- Watch CPU duel: the switch and picking a team (stand-in viewer) ---------------------------------------------------
{
  let shown = 0;
  const fake = {
    content,
    ids,
    tournament: null,
    tSettings: T.cleanSettings(),
    tournamentKey: "tag-test",
    showTournament() {
      shown++;
    },
    tournamentSettings() {
      return this.tSettings;
    },
  };
  const act = (a, data = {}) =>
    V.CPUViewer.prototype.tournamentAction.call(fake, a, { dataset: data });
  await act("t-tag");
  ok(
    fake.tSettings.tag === true &&
      JSON.parse(store.get("tag-test")).tag === true &&
      shown === 1,
    "the switch turns Tag on and is remembered",
  );
  await act("t-size", { size: "4" });
  ok(T.isTag(fake.tournament), "the new bracket is a Tag bracket");
  const b = fake.tournament;
  await act("t-slot", { slot: "1" });
  ok(b.picking === 1 && b.pickSeat === 0, "a slot opens on its first duelist");
  await act("t-pick", { id: "9", tier: "0" });
  ok(
    b.slots[1].id === 9 &&
      !b.slots[1].mate &&
      b.picking === 1 &&
      b.pickSeat === 1,
    "then the picker moves to the partner",
  );
  await act("t-pick", { id: "10", tier: "0" });
  ok(
    b.slots[1].mate.id === 10 && b.picking == null,
    "the partner completes the team",
  );
  await act("t-slot", { slot: "1" });
  await act("t-pick", { id: "11", tier: "0" });
  ok(
    b.slots[1].id === 11 && b.slots[1].mate.id === 10 && b.picking == null,
    "changing the first duelist keeps the partner",
  );
  await act("t-slot", { slot: "1" });
  await act("t-seat", { seat: "1" });
  await act("t-pick", { id: "12", tier: "0" });
  ok(
    b.slots[1].mate.id === 12 && b.slots[1].id === 11,
    "the seat switch picks the partner",
  );
  await act("t-tag");
  ok(
    fake.tSettings.tag === true,
    "the switch does nothing once a bracket is open",
  );
  const viewer = text("android/web/cpu-viewer.js");
  ok(
    viewer.includes("readSettingsForm(values,this.tournamentSettings().tag)"),
    "the settings window keeps Tag",
  );
}

// --- Free Duels: the player's team -------------------------------------------------------------------------------------
{
  const t4 = T.newTournament(4, TAG);
  let duel = null;
  const fake = {
    tournament: t4,
    content: { ...content, cards: [] },
    ids,
    generation: 0,
    tournamentOpen: true,
    showTournament() {},
    options: {
      onDuel: (s) => {
        duel = s;
      },
    },
    savedPick: {
      characters: [1, 2, null, null],
      tiers: [0, 0, 0, 0],
      ownDecks: [null, null, null, null],
    },
    ownDeckList: () => [
      {
        key: "custom:9",
        title: "Pal deck",
        label: "Custom deck",
        deck: { main: [3, 4], extra: [] },
        character: null,
      },
    ],
  };
  const entry = S.SandboxSetup.prototype.yourEntry.call(fake);
  ok(
    entry.you &&
      entry.mate &&
      content.cpuDecks[entry.mate.id] &&
      fake.savedPick.characters[2] === entry.mate.id,
    "your team gets a random CPU partner until you choose one",
  );
  t4.slots = [
    entry,
    { id: 5, tier: 0, mate: { id: 6, tier: 0 } },
    { id: 7, tier: 0, mate: { id: 8, tier: 0 } },
    { id: 9, tier: 0, mate: { id: 10, tier: 0 } },
  ];
  const act = (a, data = {}) =>
    S.SandboxSetup.prototype.tournamentAction.call(fake, a, { dataset: data });
  Object.setPrototypeOf(fake, S.SandboxSetup.prototype);
  t4.picking = 0;
  t4.pickSeat = 1;
  await act("t-pick", { id: "20", tier: "0" });
  ok(
    fake.savedPick.characters[2] === 20 && fake.savedPick.characters[0] === 1,
    "the Partner seat takes the pick",
  );
  t4.picking = 0;
  t4.pickSeat = 1;
  await act("t-own", { key: "custom:9" });
  ok(
    fake.savedPick.ownDecks[2]?.title === "Pal deck" &&
      fake.savedPick.ownDecks[0] == null,
    "a saved deck for your partner",
  );
  const mine = S.SandboxSetup.prototype.yourEntry.call(fake);
  ok(
    mine.mate.deck.main.join() === "3,4" && mine.mate.title === "Pal deck",
    "your partner plays that deck",
  );
  t4.slots[0] = mine;
  t4.started = true;
  await S.SandboxSetup.prototype.playMatch.call(fake);
  ok(
    duel &&
      duel.tag === true &&
      duel.characters.join() === [mine.id, 5, mine.mate.id, 6].join() &&
      duel.decks.length === 4 &&
      duel.decks[2].main.join() === "3,4" &&
      duel.tournament.key === "0:0",
    "your match is a Free Tag Duel: you, opponent 1, your partner, opponent 2",
  );
  const one = T.newTournament(4);
  one.slots = [
    { id: 1, tier: 0, you: true, title: "x" },
    { id: 5, tier: 0 },
    { id: 7, tier: 0 },
    { id: 9, tier: 0 },
  ];
  one.started = true;
  fake.tournament = one;
  duel = null;
  await S.SandboxSetup.prototype.playMatch.call(fake);
  ok(
    duel && !duel.tag && duel.characters.length === 2,
    "a plain tournament stays a one-on-one duel",
  );
}

// --- Wiring ---------------------------------------------------------------------------------------------------------------
{
  const viewer = text("android/web/cpu-viewer.js"),
    mobile = text("android/web/mobile.js"),
    watch = text("android/web/watch-duel.js");
  ok(
    viewer.includes(
      "this.tagIds=isTag(t)&&n.a.mate&&n.b.mate?[[n.a.id,n.a.mate.id],[n.b.id,n.b.mate.id]]:null;",
    ) &&
      viewer.includes(
        "this.state=this.engine.startTag({teams:freeTagTeams(four,main)",
      ),
    "a watched Tag match runs on the Tag engine",
  );
  ok(
    viewer.includes("teams:tag?freeTagTeams(decks,main):null"),
    "a skipped Tag match is played out on the Tag engine",
  );
  ok(
    mobile.includes(
      "const shownIds=viewer=>viewer.tagIds&&viewer.engine?.activeSeats?[0,1].map(p=>viewer.actorId(p)):viewer.characters;",
    ) &&
      mobile.includes(
        "tag:viewer.tagIds?{names:viewer.tagNames(),activeSeats:viewer.engine.activeSeats||[0,0]}:null",
      ),
    "the duel screen shows each team's active duelist and the four names",
  );
  ok(
    watch.includes(
      "activeSeats:tag?[...tag.activeSeats]:[0,0],names:tag?tag.names:",
    ),
    "watchSnapshot takes the teams",
  );
  ok(
    mobile.includes("const name=e=>tournamentEntryName("),
    "the player's result lines name teams",
  );
  const css = text("android/web/mobile.css");
  ok(
    css.includes(".t-team{display:flex") &&
      css.includes(".t-seat-switch") &&
      !/\.t-(team|seat-switch|tag-toggle)[^}]*(gold|#f[0-9a-f]c|yellow)/i.test(
        css,
      ),
    "team faces and the switch are styled, no gold",
  );
}

// --- Translations -----------------------------------------------------------------------------------------------------------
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
  for (const k of [
    "{0} teams",
    "Tournament · {0} teams",
    "Teams of two share their LP.",
    "Teams of two share their LP. A CPU partner duels beside you.",
    "Tap your own slot to change your deck or your partner.",
    "Duelist 1",
    "Duelist 2",
    "Your partner",
    "Tag Duel",
    "Partner",
  ])
    ok(ui[k] && bundle[k] === ui[k], `${lang}: ${k}`);
}

// --- Real Tag duels in the core: played out like Skip, and one watched snapshot ------------------------------------------
const meta = json("android/web/content.json"),
  { freeTagTeams } = await import("./web/free-tag-duel.js"),
  { watchSnapshot } = await import("./web/watch-duel.js"),
  { shuffleCPUMainDecks } = await import("./web/cpu-deck-model.js");
const characters = {
    ...Object.fromEntries(meta.characters.map((c, i) => [i, c])),
    ...(meta.cpuWatchOpponents || {}),
  },
  cpuDecks = meta.cpuWatchDecks || meta.cpuDecks;
const real = Object.keys(cpuDecks)
  .map(Number)
  .filter(
    (id) =>
      characters[id] &&
      !characters[id].ultimate_collector &&
      cpuDecks[id]?.[0]?.main?.length,
  )
  .slice(0, 8);
const data = json("android/web/engine-data.json"),
  scripts = json("android/web/scripts.json"),
  rules = { lp: 8000, hand: 5, turnLimit: 20 };
let finished = 0,
  swaps = 0;
for (let k = 0; k < 3; k++) {
  const four = [real[k], real[k + 3], real[k + 1], real[k + 4]].map(
      (id) => cpuDecks[id][0],
    ),
    seed = 900 + k,
    main = shuffleCPUMainDecks(four, seed);
  const e = await new V.WatchTagDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  try {
    const names = [
      [0, 2],
      [1, 3],
    ].map((team) =>
      team.map(
        (i) =>
          characters[[real[k], real[k + 3], real[k + 1], real[k + 4]][i]].name,
      ),
    );
    const r = await T.playOutDuel(
      e,
      main,
      four.map((d) => d.extra),
      seed,
      rules,
      { teams: freeTagTeams(four, main), names },
    );
    ok(e.humanSeats.length === 0, "a watched Tag duel has no human seat");
    ok(
      r && (r.player === 0 || r.player === 1 || r.player === 2),
      "Tag duel " +
        k +
        " ends: " +
        JSON.stringify(r && { player: r.player, turnLimit: !!r.turnLimit }),
    );
    finished++;
    if (e.activeSeats.some(Boolean)) swaps++;
    if (k === 0) {
      const s = watchSnapshot(e, e.snapshot(), {
        names: ["", ""],
        tag: { names, activeSeats: e.activeSeats },
      });
      ok(
        s.tag.names[0][1] === names[0][1] &&
          s.tag.activeSeats.join() === e.activeSeats.join(),
        "the watched snapshot carries both teams",
      );
    }
  } finally {
    e.destroy();
  }
}
ok(swaps > 0, "partners took over during the duels");
console.log(
  `test_tag_tournament_dec14: ${checks} checks passed, ${finished} real Tag duels`,
);
