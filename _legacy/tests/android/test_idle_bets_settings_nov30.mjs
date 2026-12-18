// Shadow Betting settings (user, 2026-11-30): "add a toggle in shadowbetting settings that can turn off destiny duels" (on by
// default; off, none starts and betting goes on) and "Generally organise the settings in shadowbetting better" (sections, in all
// 8 languages). Full screen (itch.io, 2026-11-29: "an ingame full screen button in settings") is under Display where the page
// can go full screen, an F11 hint in the desktop apps, and hidden in the Android apps.
import assert from "node:assert/strict";
import fs from "node:fs";
// From the branch worktree, the game's own files (mobile.js, translations, the Workers) are the main checkout's.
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

// ---- the Destiny Duels switch: on by default, saved, and off means none starts ----
{
  const s = M.newState();
  assert.equal(M.destinyOn(s), true, "on by default");
  s.coins = 150;
  assert.equal(
    M.destinyDue(s),
    M.DESTINY_FIRST,
    "100 coins: the first Destiny Duel is due",
  );
  s.settings.off.destiny = true;
  assert.equal(M.destinyDue(s), 0, "off: none starts");
  const back = M.sanitize(JSON.parse(JSON.stringify(s)));
  assert.equal(back.settings.off.destiny, true, "the choice is saved");
  assert.equal(M.destinyDue(back), 0);
  s.coins = 2e6;
  assert.equal(M.destinyDue(s), 0, "still none at 1M");
  delete s.settings.off.destiny;
  assert.equal(
    M.destinyDue(s),
    M.destinyMilestone(6),
    "back on: the milestone the coins have reached",
  );
  assert.equal(
    M.sanitize({ settings: { off: { nonsense: true } } }).settings.off.nonsense,
    undefined,
  );
}
// The game loop asks destinyDue before every Destiny Duel (it then waits for the ready bar), so betting just carries on.
{
  const src = fs.readFileSync(
    new URL("./web/idle-bets.js", import.meta.url),
    "utf8",
  );
  assert.match(
    src,
    /if\(!this\.destiny\)\{const k=M\.destinyDue\(this\.state\);if\(k&&k>\(this\.state\.destinyWait\|\|0\)\)/,
  );
}

// ---- the settings window: sections in order, empty ones left out ----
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
      renderShop() {
        g.shopRenders = (g.shopRenders || 0) + 1;
      },
    },
    extra,
  );
  return g;
};
const heads = (html) =>
  [...html.matchAll(/<section class="db-set-sec"><h3>([^<]+)<\/h3>/g)].map(
    (m) => m[1],
  );
const audio = {
  v: { music: 60, sound: 40, mute: false },
  get(k) {
    return this.v[k];
  },
  set(k, v) {
    this.v[k] = v;
  },
};
{
  document.fullscreenEnabled = false;
  const g = game(),
    html = g.settingsBody();
  assert.deepEqual(
    heads(html),
    ["Gameplay", "Display", "Records", "Progress"],
    "no sound, language, cloud or links section without them",
  );
  assert.match(
    html,
    /<input type="checkbox" data-destiny checked> Destiny Duels<\/label><p class="db-set-hint">When off, Destiny Duels never start and betting carries on as usual\.<\/p>/,
  );
  assert.ok(
    !html.includes("data-fullscreen") && !html.includes("F11"),
    "no full screen where the page cannot go full screen",
  );
  assert.ok(
    html.includes("Pause when tabbed out") && html.includes("Coin effects"),
  );
  g.state.settings.off.destiny = true;
  assert.match(
    g.settingsBody(),
    /data-destiny > Destiny Duels/,
    "unticked when off",
  );
}
{
  document.fullscreenEnabled = true;
  const cloud = {
    status: () => ({ on: false, code: null, updatedAt: 0, error: "" }),
    normalize: (x) => x,
  };
  const g = game({
    audio,
    languages: {
      list: [
        ["en", "English"],
        ["de", "Deutsch"],
      ],
      current: () => "de",
      set() {},
    },
    links: [{ label: "Join the Discord", href: "https://discord.gg/x" }],
    cloud,
  });
  const html = g.settingsBody();
  assert.deepEqual(
    heads(html),
    [
      "Gameplay",
      "Sound",
      "Display",
      "Language",
      "Cloud and devices",
      "Shadow Betting",
      "Records",
      "Progress",
    ],
    "the standalone: every section",
  );
  assert.ok(
    html.includes("data-fullscreen") && html.includes("> Full screen</label>"),
    "full screen under Display in a browser",
  );
  assert.ok(
    html.includes("Save to the cloud every minute") &&
      !html.includes("<h3>Cloud save</h3>"),
    "the cloud save sits in Cloud and devices",
  );
  assert.ok(
    html.indexOf('data-vol="music"') < html.indexOf("<h3>Display"),
    "volume under Sound",
  );
  assert.ok(
    !html.includes("Saved on this device only"),
    "the standalone has no game save notes",
  );
}
{
  globalThis.ShadowDesktop = { launcherBuild: 3 };
  const html = game().settingsBody();
  delete globalThis.ShadowDesktop;
  assert.ok(
    !html.includes("data-fullscreen") &&
      html.includes("Press F11 for full screen."),
    "the desktop apps: F11",
  );
}
{
  globalThis.matchMedia = (q) => ({
    matches: q === "(display-mode: fullscreen)",
  });
  const html = game().settingsBody();
  delete globalThis.matchMedia;
  assert.ok(
    !html.includes("data-fullscreen"),
    "an installed web app already full screen: no switch",
  );
}
// The full game: where the save goes.
{
  const where = (info) => game({ saveInfo: () => info }).settingsBody();
  assert.match(
    where({ cloud: false, linked: false }),
    /Cloud and devices<\/h3><p class="db-set-hint">Saved on this device only\. Cloud save and Link devices are in the game's Settings\.<\/p>/,
  );
  const both = where({ cloud: true, linked: true });
  assert.ok(
    both.includes("Saved in the game's cloud save.") &&
      both.includes("Synced with your linked devices.") &&
      !both.includes("device only"),
  );
  const linked = where({ cloud: false, linked: true });
  assert.ok(
    !linked.includes("cloud save.") &&
      linked.includes("Synced with your linked devices."),
  );
}

// ---- the switch works from the window ----
{
  const g = game();
  let handler, dialog;
  g.modal = (title, body, onClick) => {
    handler = onClick;
    dialog = { addEventListener() {}, querySelector: () => null };
    return dialog;
  };
  g.settings();
  const click = (attrs) => {
    const input = { dataset: {}, ...attrs };
    handler(
      {
        target: {
          closest: (sel) =>
            sel === "[data-destiny]" && attrs.destiny ? input : null,
          dataset: {},
        },
      },
      dialog,
    );
  };
  click({ destiny: true, checked: false });
  assert.equal(g.state.settings.off.destiny, true);
  assert.equal(g.dirty, true, "saved");
  assert.equal(g.shopRenders, 1, "the Characters tab updates");
  click({ destiny: true, checked: true });
  assert.equal(g.state.settings.off.destiny, undefined, "back on");
}

// ---- the Characters tab says why no Destiny Duel comes ----
{
  const g = game({ chars: {}, pool: [], rosterTier: M.ROSTER_TIERS[0] });
  g.state.rosterPicks = 0;
  const on = g.rosterTab();
  assert.match(on, /Your next Destiny Duel lets you choose your/);
  g.state.settings.off.destiny = true;
  assert.match(
    g.rosterTab(),
    /Destiny Duels are off\. Turn them on in Settings to choose your \S+ duelist\./,
  );
}

// ---- every new string in all 8 languages; the section headings too ----
{
  const terms = [
    "Destiny Duels",
    "When off, Destiny Duels never start and betting carries on as usual.",
    "Press F11 for full screen.",
    "Cloud and devices",
    "Saved in the game's cloud save.",
    "Synced with your linked devices.",
    "Saved on this device only. Cloud save and Link devices are in the game's Settings.",
    "Destiny Duels are off. Turn them on in Settings to choose your {0} duelist.",
    "Gameplay",
    "Sound",
    "Display",
    "Language",
    "Records",
    "Progress",
    "Coin effects",
    "Full screen",
    "Mute all sounds",
    "Auto Bet",
    "Pause when tabbed out",
  ];
  const catalog = JSON.parse(
      fs.readFileSync(main("data/i18n/catalog.json"), "utf8"),
    ),
    list = Array.isArray(catalog)
      ? catalog
      : catalog.strings || catalog.entries,
    known = new Set(list.map((r) => r.en));
  for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
    const table = JSON.parse(
      fs.readFileSync(main(`data/i18n/ui/${lang}.json`), "utf8"),
    );
    for (const t of terms) {
      assert.ok(
        typeof table[t] === "string" && table[t].length,
        `${lang}: ${t}`,
      );
      if (t.includes("{0}"))
        assert.ok(table[t].includes("{0}"), `${lang} keeps {0}`);
    }
  }
  for (const t of terms.slice(0, 8)) assert.ok(known.has(t), `catalog: ${t}`);
}

// ---- phone-friendly: sections wrap and nothing is wider than the window ----
{
  const css = fs.readFileSync(
    new URL("./web/idle-bets.css", import.meta.url),
    "utf8",
  );
  assert.match(css, /\.db-set-sec\{/);
  assert.match(css, /\.db-set-sec \.db-set-row\{flex-wrap:wrap/);
  assert.match(css, /@media \(max-width:520px\)\{\.db-set-sec/);
}

// ---- the update notes say so ----
{
  const notes = JSON.parse(
    fs.readFileSync(
      new URL("./web/idle-bets-notes.json", import.meta.url),
      "utf8",
    ),
  ).entries;
  const top = notes.find((e) =>
    e.notes.en.some((l) => /Destiny Duels can be turned off/.test(l)),
  );
  assert.ok(top, "a notes entry");
  for (const l of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh"])
    assert.equal(top.notes[l].length, top.notes.en.length, l);
}

console.log(
  "PASS Shadow Betting settings: Destiny Duels switch (on by default, off stops them, betting goes on), sections in order, full screen where it works and F11 in the desktop apps, where the save goes, 8 languages",
);
