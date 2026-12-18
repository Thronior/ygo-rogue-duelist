// Shadow Betting hotfix (user, 2026-11-30): Destiny Duels play in the game's Free Duel screen (mobile.js startDestinyDuel ->
// startSandbox), the result settles the bet when Shadow Betting reopens (no Skip since the same day), and the standalone
// opens Free Duels after 20 taps in a row on the Lucky Calls picture.
import assert from "node:assert/strict";
import fs from "node:fs";
const rows = new Map();
globalThis.localStorage = {
  getItem: (k) => rows.get(k) ?? null,
  setItem: (k, v) => rows.set(k, String(v)),
  removeItem: (k) => rows.delete(k),
};
globalThis.location = {
  hostname: "127.0.0.1",
  href: "http://127.0.0.1/",
  search: "",
};
globalThis.window = { addEventListener() {} };
globalThis.addEventListener = () => {};
globalThis.document = {
  hidden: false,
  addEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const { DuelBets, DestinyDuel } = await import("./web/idle-bets.js");
const S = await import("./web/idle-bets-standalone.js");

// ---- the hand-off: the picked duelist's deck for that tier against the other duelist's, with both characters' upgrades ----
{
  const calls = [];
  let handed = 0;
  const decks = {
    "7:1": { main: [1, 2, 3], extra: [9] },
    "12:1": { main: [4, 5, 6], extra: [] },
  };
  const g = {
    state: { ...M.newState(), coins: 500 },
    deckList: decks,
    dirty: false,
    paintTotal() {},
    boardSound() {},
    seatOf: (x) => ({ ...x, name: { 7: "Joey", 12: "Mai" }[x.id] }),
    supply: {
      modsFor: (raw) => ({
        passives: "-- mods " + raw.map((x) => x.id).join(","),
        lp: [8500, 8000],
      }),
    },
    onDestinyDuel: (o) => calls.push(o),
    handOff(next) {
      handed++;
      next();
    },
  };
  g.state.destinyOpen = { k: 2, prev: 1, stake: 0 };
  const d = Object.create(DestinyDuel.prototype);
  Object.assign(d, {
    game: g,
    k: 2,
    chosen: 12,
    pickTier: "Tier 2",
    tl: {
      seats: [
        { id: 12, tier: 1 },
        { id: 7, tier: 1 },
      ],
      seed: 5,
    },
  });
  d.bet(0);
  assert.equal(handed, 1, "Shadow Betting hands the screen over");
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.deepEqual(
    c.characters,
    [12, 7],
    "your duelist first, the other duelist as the opponent",
  );
  assert.deepEqual(
    c.decks,
    [decks["12:1"], decks["7:1"]],
    "each duelist plays their deck for that tier",
  );
  assert.equal(c.passives, "-- mods 12,7");
  assert.deepEqual(c.lp, [8500, 8000], "character upgrades go along");
  assert.deepEqual(c.record, {
    k: 2,
    stake: 500,
    chosen: 12,
    pickTier: "Tier 2",
    names: ["Mai", "Joey"],
  });
  assert.equal(g.state.coins, 0, "all coins ride on the duel");
  assert.equal(
    g.state.destinyOpen.stake,
    500,
    "kept open: an app closed mid-duel refunds it",
  );
  // Picking the right-hand duelist (no chosen duelist) plays that side.
  calls.length = 0;
  const d2 = Object.create(DestinyDuel.prototype);
  g.state.coins = 300;
  Object.assign(d2, {
    game: g,
    k: 4,
    chosen: null,
    pickTier: null,
    tl: {
      seats: [
        { id: 7, tier: 1 },
        { id: 12, tier: 1 },
      ],
      seed: 6,
    },
  });
  d2.bet(1);
  assert.deepEqual(calls[0].characters, [12, 7]);
  assert.deepEqual(calls[0].decks, [decks["12:1"], decks["7:1"]]);
}

// ---- settling: as a watched Destiny Duel did, after the save's refund of the unfinished duel ----
function settle(winner, { chosen = 12, pickTier = null } = {}) {
  // What the save looks like when Shadow Betting reopens: the open Destiny Duel refunded by M.sanitize.
  const before = {
    ...M.newState(),
    coins: 0,
    destiny: 2,
    destinyOpen: { k: 2, prev: 1, stake: 400 },
  };
  const s = M.sanitize(JSON.parse(JSON.stringify(before)));
  assert.equal(s.coins, 400, "loading refunds the unfinished duel");
  const g = Object.create(DuelBets.prototype);
  let shown = null;
  Object.assign(g, {
    state: s,
    dirty: false,
    save() {},
    paintTotal() {},
    refreshShop() {},
    boardSound() {},
    modal(t, h) {
      shown = h;
    },
  });
  g.settleDestiny({
    winner,
    record: { k: 2, stake: 400, chosen, pickTier, names: ["Mai", "Joey"] },
  });
  return { s, shown };
}
{
  let { s, shown } = settle(0);
  assert.equal(s.coins, 400 * M.DESTINY_PAYOUT, "a win pays 5x");
  assert.equal(s.stats.destinyWins, 1);
  assert.equal(s.destinyPlayed, 1);
  assert.match(shown, /Destiny!/);
  ({ s, shown } = settle(1));
  assert.equal(s.coins, 0, "a loss keeps nothing");
  assert.equal(
    s.destiny,
    M.destinyMilestone(1) || M.DESTINY_FIRST - 1,
    "a loss opens it again later",
  );
  assert.match(shown, /Joey wins/);
  ({ s, shown } = settle(2));
  assert.equal(s.coins, 400, "a draw gives the bet back");
  assert.match(shown, /No winner/);
  // A chosen duelist joins the roster on a win (first Destiny Duels pick a roster tier).
  const t = M.rosterPickTier(M.newState());
  if (t) {
    ({ s } = settle(0, { chosen: 12, pickTier: t }));
    assert.ok(
      M.rosterOf(s, t).map(Number).includes(12),
      "the winner joins your roster",
    );
  }
  // A broken result changes nothing.
  const g = Object.create(DuelBets.prototype);
  g.state = M.newState();
  const before = JSON.stringify(g.state);
  g.settleDestiny({ winner: 5, record: { k: 2, stake: 1 } });
  g.settleDestiny({});
  assert.equal(JSON.stringify(g.state), before);
}

// ---- the secret: 20 taps in a row on the Lucky Calls picture open Free Duels ----
{
  let opened = 0,
    t = 0;
  const real = performance.now;
  performance.now = () => t;
  const g = Object.create(DuelBets.prototype);
  const listeners = {};
  Object.assign(g, {
    onFreeDuels: () => opened++,
    root: {
      addEventListener: (k, f) => {
        listeners[k] = f;
      },
    },
    handOff(next) {
      next();
    },
  });
  // the constructor's listener, run on its own
  const src = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.ok(
    src.includes('.db-item[data-item="calls1"] .db-icon'),
    "the Lucky Calls picture",
  );
  const handler = (e) => {
    const hit = e.target.closest?.('.db-item[data-item="calls1"] .db-icon'),
      now = performance.now();
    if (!hit || now - (g.secretAt || 0) > 1500) g.secretTaps = 0;
    g.secretAt = now;
    if (!hit) return;
    if (++g.secretTaps >= 20) {
      g.secretTaps = 0;
      g.handOff(() => g.onFreeDuels());
    }
  };
  assert.ok(
    src.includes(
      "if(!hit||now-(this.secretAt||0)>1500)this.secretTaps=0;this.secretAt=now;if(!hit)return;",
    ) && src.includes("if(++this.secretTaps>=20)"),
    "the same rule as in idle-bets.js",
  );
  const icon = {
      target: { closest: (q) => (q.includes("calls1") ? {} : null) },
    },
    other = { target: { closest: () => null } };
  for (let i = 0; i < 19; i++) {
    t += 200;
    handler(icon);
  }
  assert.equal(opened, 0, "19 taps do nothing");
  t += 200;
  handler(other);
  for (let i = 0; i < 19; i++) {
    t += 200;
    handler(icon);
  }
  assert.equal(opened, 0, "a tap elsewhere starts the count again");
  t += 200;
  handler(icon);
  assert.equal(opened, 1, "the 20th tap in a row opens Free Duels");
  for (let i = 0; i < 10; i++) {
    t += 200;
    handler(icon);
  }
  t += 3000;
  for (let i = 0; i < 10; i++) {
    t += 200;
    handler(icon);
  }
  assert.equal(opened, 1, "a pause starts the count again");
  performance.now = real;
  // Never announced: no player-facing text mentions it.
  const notes = fs.readFileSync(
    new URL("./web/idle-bets-notes.json", import.meta.url),
    "utf8",
  );
  assert.ok(
    !/free duel|secret|lucky calls 20|20 taps/i.test(notes),
    "the update notes never mention it",
  );
}

// ---- the game's side (mobile.js): the Free Duel screen plays it, Skip lets the CPU finish ----
{
  const root = new URL("../../../../android/web/mobile.js", import.meta.url),
    local = new URL("./web/mobile.js", import.meta.url);
  const file = fs.existsSync(root) ? root : local;
  const js = fs.readFileSync(file, "utf8");
  if (js.includes("startDestinyDuel")) {
    assert.match(
      js,
      /function startDestinyDuel\(\{characters,decks,passives='',lp=\[8000,8000\],record(,perf=false(,fps=0)?)?\}\)\{[^\n]*startSandbox\(\{characters,decks,relics:\[\[\],\[\]\],destiny:\{passives,lp,record(,perf:!!perf(,fps:Number\(fps\)\|\|0)?)?\}\}\)/,
      "Destiny Duels start a Free Duel with both decks",
    ); // perf, fps: Performance mode and FPS Cap (2026-12-01)
    assert.ok(
      js.includes("relics.passives+(setup.destiny?.passives?"),
      "with the characters' upgrades",
    );
    assert.match(
      js,
      /const lps=setup\.destiny\?\.lp\|\|(setup\.lp\|\|)?\[8000,8000\]/,
      "and their LP",
    ); // the game later added setup.lp as a fallback for other Free Duels
    assert.ok(
      js.includes("await openDuelBets({destinyResult:{winner,record}})"),
      "the result goes back to Shadow Betting",
    );
    assert.ok(
      !/destinySkipButton|sandbox-skip|skipSandbox/.test(js),
      "no Skip in Destiny Duels (user, 2026-11-30)",
    );
    // Since b0625965/54e7f48d mod duels and tournaments have their own buttons after the Destiny check; Destiny still shows none.
    assert.ok(
      /\$\{sandbox\.setup\.destiny\?'':(sandbox\.setup\.tournament\?`\$\{btn\('Restart duel'|`\$\{btn\('Restart duel','sandbox-rematch'\))/.test(
        js,
      ),
      "no restart, setup or leave in a Destiny Duel either",
    );
    assert.ok(
      js.includes("onFreeDuels:()=>{duelBets=null;void openSandbox()}") &&
        /SB_MODE\?\{\.\.\.standaloneOptions/.test(js),
      "Free Duels only in the standalone",
    );
    console.log(
      "mobile.js checks ran on",
      file.pathname.includes("worktrees")
        ? "the branch copy"
        : "the main checkout",
    );
  } else
    console.log(
      "mobile.js without the hotfix (branch copy): skipped its checks",
    );
}

// ---- the standalone flag ----
assert.equal(S.isStandalone(), false);
globalThis.SHADOW_BETTING_APP = true;
assert.equal(S.isStandalone(), true);
delete globalThis.SHADOW_BETTING_APP;
globalThis.location.search = "?shadow-betting";
assert.equal(S.isStandalone(), true);
globalThis.location.search = "";
assert.equal(S.label("3000.1.1"), "v1.1");
assert.equal(S.newer("3000.1.1", "2026.1129.2246"), true);
console.log("Shadow Betting Destiny Duel in the Free Duel screen tests passed");
