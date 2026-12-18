// Shadow Betting debug money (user, 2026-12-01: "make it so that if you have the cheat menu unlocked it also unlocks an
// infinite money option for shadowbetting. I need it for debugging"). The full game passes debug:true only while its secret
// cheat mode (profile.cheat_mode) is on; Settings then show a Debug section with Infinite money. Infinite money pays for
// everything, never adds to lifetime earnings, and marks the save debugUsed for good, so it never reports toward the
// Solid Gold sleeve (100T earned).
import assert from "node:assert/strict";
import fs from "node:fs";
// From the branch worktree, the game's own files (mobile.js, translations, patch notes) are the main checkout's.
const main = (p) => {
  const root = new URL("../../../../" + p, import.meta.url);
  return fs.existsSync(root) ? root : new URL("../" + p, import.meta.url);
};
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
  removeEventListener() {},
  documentElement: { classList: { contains: () => false } },
  createElement: () => ({}),
};
if (!globalThis.navigator) globalThis.navigator = {};
const M = await import("./web/idle-bets-model.js");
const { DuelBets } = await import("./web/idle-bets.js");
const game = (extra = {}) => {
  const g = Object.create(DuelBets.prototype);
  Object.assign(
    g,
    {
      state: M.newState(),
      links: [],
      languages: null,
      cloud: null,
      audio: null,
      saveInfo: null,
    },
    extra,
  );
  return g;
};
const heads = (html) =>
  [...html.matchAll(/<section class="db-set-sec"><h3>([^<]+)<\/h3>/g)].map(
    (m) => m[1],
  );

// ---- hidden without cheat mode, shown with it ----
assert.equal(
  M.DEV_TOOLS,
  false,
  "the old branch switch stays off in every build",
);
{
  assert.equal(M.allowDebug(false), false);
  const html = game().settingsBody();
  assert.ok(
    !heads(html).includes("Debug"),
    "no Debug section without cheat mode",
  );
  assert.doesNotMatch(
    html,
    /data-infinite|Infinite money/,
    "no Infinite money without cheat mode",
  );
}
{
  assert.equal(M.allowDebug(true), true);
  const html = game().settingsBody();
  assert.ok(heads(html).includes("Debug"), "cheat mode: a Debug section");
  assert.match(html, /<input type="checkbox" data-infinite > Infinite money/);
  assert.ok(
    heads(html).indexOf("Debug") < heads(html).indexOf("Records"),
    "Debug sits before Records",
  );
}
// The full game passes its cheat mode; the click handler ignores the box unless debug is allowed.
{
  const mobile = fs.readFileSync(main("android/web/mobile.js"), "utf8");
  assert.match(
    mobile,
    /new DuelBets\(\{[^]*?debug:!!state\.profile\?\.cheat_mode,/,
  );
  const src = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.match(
    src,
    /if\(inf&&M\.debugOn\(\)\)\{s\.infinite=inf\.checked;if\(s\.infinite\)this\.state\.debugUsed=true;/,
  );
  assert.match(src, /M\.allowDebug\(debug\)/);
}

// ---- a saved Infinite money switch comes back only while cheat mode is on ----
{
  const raw = {
    ...M.newState(),
    lifetime: 5,
    settings: { fx: "full", infinite: true, off: {} },
  };
  M.allowDebug(false);
  const off = M.sanitize(JSON.parse(JSON.stringify(raw)));
  assert.equal(off.settings.infinite, false, "no cheat mode: never infinite");
  assert.equal(off.debugUsed, true, "but the save stays marked");
  M.allowDebug(true);
  const on = M.sanitize(JSON.parse(JSON.stringify(raw)));
  assert.equal(on.settings.infinite, true);
  assert.equal(on.debugUsed, true);
  assert.equal(
    M.sanitize(M.newState()).debugUsed,
    false,
    "a clean save is not marked",
  );
}

// ---- infinite money: nothing paid, nothing added to lifetime, no sleeve ----
{
  M.allowDebug(true);
  const s = M.newState();
  s.lifetime = 1e14 - 1;
  s.coins = 10;
  s.settings.infinite = true;
  assert.ok(M.canAfford(s, 1e30));
  assert.ok(M.spend(s, 1e30));
  assert.equal(s.coins, 10, "purchases cost nothing");
  M.earn(s, 5e13);
  assert.equal(s.lifetime, 1e14 - 1, "earnings never reach lifetime");
  assert.equal(s.debugUsed, true, "the save is marked");
  assert.equal(
    s.earned,
    5e13,
    "this run still grows, so the shop reveals and Regress can be tested",
  );
  assert.equal(M.sleeveLifetime(s), 0, "nothing to report while on");
  const g = game({
    state: s,
    onLifetime: () => {
      throw Error("must not report");
    },
  });
  assert.equal(g.lifetimeDue(), false);
  // Turned off again: the save stays marked, so even real earnings past 100T never report.
  s.settings.infinite = false;
  M.earn(s, 10);
  assert.equal(s.lifetime, 1e14 + 9);
  assert.equal(M.sleeveLifetime(s), 0);
  assert.equal(g.lifetimeDue(), false, "a debug save never unlocks the sleeve");
  // The mark survives saving, loading, Regress and a cloud/link round trip.
  const back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.debugUsed, true);
  assert.equal(M.startRun(back).debugUsed, true, "kept through Regress");
}
// Destiny Duels never start on debug money.
{
  const s = M.newState();
  s.settings.infinite = true;
  s.coins = 1e9;
  assert.equal(M.destinyDue(s), 0);
}

// ---- a clean save reports at 100T, not below ----
{
  M.allowDebug(false);
  const s = M.newState();
  s.lifetime = M.SLEEVE_LIFETIME - 1;
  const sent = [];
  const g = game({
    state: s,
    onLifetime: (v) => {
      sent.push(v);
      return Promise.resolve();
    },
  });
  assert.equal(g.lifetimeDue(), false, "below 100T: nothing");
  s.lifetime = M.SLEEVE_LIFETIME;
  assert.equal(g.lifetimeDue(), true, "exactly 100T");
  g.reportLifetime();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(sent, [1e14]);
  assert.equal(g.lifetimeDue(), false, "once per session");
  // A failed call is tried again after the next minute's save.
  const h = game({
    state: s,
    onLifetime: () => Promise.reject(Error("offline")),
  });
  h.reportLifetime();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(h.lifetimeSent, false);
  assert.equal(h.lifetimeRetry, true);
  assert.equal(h.lifetimeDue(), false, "not every frame");
  h.lifetimeRetry = false;
  assert.equal(h.lifetimeDue(), true);
}

// ---- secret: no player text names it (0.2.50's notes said the old branch-only option was removed) ----
{
  const notes = fs.readFileSync(
    new URL("./web/idle-bets-notes.json", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(
    notes,
    /Infinite money|debug/i,
    "never in the update notes",
  );
  for (const lang of ["en", "de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
    const dir = main("android/web/patch-notes/");
    for (const v of fs.readdirSync(dir)) {
      const f = new URL(`${v}/${lang}.html`, dir);
      if (fs.existsSync(f) && /^0\.2\.(5[1-9]|[6-9]\d)$/.test(v))
        assert.ok(
          !/Infinite money/i.test(fs.readFileSync(f, "utf8")),
          `${v}/${lang}`,
        );
    }
  }
  for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"])
    assert.ok(
      !(
        "Infinite money" in
        JSON.parse(fs.readFileSync(main(`data/i18n/ui/${lang}.json`), "utf8"))
      ),
      `${lang}: not in the translation tables`,
    );
}

console.log(
  "PASS Shadow Betting debug money: hidden without cheat mode, Debug › Infinite money with it, nothing paid, lifetime untouched, save marked debugUsed for good, never reports for the Solid Gold sleeve, a clean save reports at exactly 100T",
);
