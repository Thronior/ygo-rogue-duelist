// Optional DOM smoke test: npm install --no-save --no-package-lock jsdom@26
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { JSDOM } = require("jsdom");
const web = path.join(__dirname, "web");
(async () => {
  const model = await import("./web/dual-screen-model.js"),
    rules = await import("./web/deck-minimum.js");
  const makeCard = (id, name, type = 1) => ({
    id,
    name,
    desc: "Printed text",
    type: type === 65 ? "Fusion Monster" : "Effect Monster",
    atk: 1700,
    defense: 1000,
    level: 4,
    data: { type, setcodes: [221] },
  });
  const cards = new Map(
    [
      makeCard(1, "Visible Dragon"),
      makeCard(2, "Fusion", 65),
      makeCard(99, "SECRET"),
    ].map((c) => [c.id, c]),
  );
  const baseRun = {
    started_at: 1,
    slot: 0,
    character: 0,
    round: 3,
    loop: 0,
    pool: [1, 1, 2],
    selected: [0, 2],
    gold: 71,
    lp: 7800,
    artifacts: ["crest"],
    card_mods: { 1: [200, 0] },
    deck_rules: { min: 30, max: 60, extra: 15, copies: 2 },
    shop: [
      { kind: "single", id: 1, price: 15 },
      { kind: "single", id: 99, price: 5 },
      { kind: "single", id: 2, price: 25, sold: true },
    ],
  };
  const adapter = fs
    .readFileSync(path.join(web, "mobile.js"), "utf8")
    .split("// Optional dual-screen/read-only run export adapter.")[1]
    .split("\n")
    .slice(1)
    .join("\n");
  assert.ok(adapter);
  const dom = new JSDOM(
    '<main id="app"><div class="product-art" data-shop-item="0"></div><div class="product-art" data-shop-item="2"></div></main><dialog id="modal"></dialog>',
    {
      url: "https://appassets.androidplatform.net/",
      runScripts: "outside-only",
    },
  );
  const w = dom.window,
    document = w.document,
    app = document.querySelector("#app"),
    modal = document.querySelector("#modal");
  const data = {
    window: w,
    document,
    app,
    modal,
    screen: "shop",
    state: { run: baseRun },
    content: {
      artifacts: { crest: ["Crest", null, "Boost dragons"] },
      artifactInfo: {},
      archetypes: [{ setcode: 221, name: "Blue-Eyes" }],
    },
    tagUI: null,
    snapshot: null,
    engine: null,
    sandbox: null,
    lesson: null,
    card: (id) => cards.get(Number(id)),
    character: () => ({ name: "Kaiba" }),
    modifiedCard: (c, r, i) => ({
      ...c,
      atk: c.atk + (r.card_mods[i]?.[0] || 0),
    }),
    deckStats: (c, r, i) => [c.atk + (r.card_mods[i]?.[0] || 0), c.defense],
    deckStatsKey: () => JSON.stringify(baseRun.card_mods),
    displayCardText: String,
    shopOpen: () => true,
    restockLocked: () => false,
    payCost: (r, p) => p,
    lpPay: () => false,
    canPay: (r, p) => p <= r.gold,
    packInfo: () => null,
    packSummary: () => "",
    relicImage: () => "",
    previewLocation: null,
    preview: 1,
    L: { HAND: 2, MZONE: 4, SZONE: 8, GRAVE: 16, REMOVED: 32 },
    phaseName: () => "MAIN",
    copyText: async () => true,
    showSnapshotExport: () => {},
    installDualScreen: () => {},
    // Dec 15: the Dual screens switch and the game's language (mobile.js imports).
    tr: String,
    currentLanguage: () => "en",
    toast: () => {},
    settingToggle: () => "",
    createWebBridge: () => null,
    renderSettings: () => {},
    settingsTab: "gameplay",
    ...model,
    ...rules,
  };
  const read = (extra = {}) => {
    const args = { ...data, ...extra };
    return new Function(
      ...Object.keys(args),
      adapter + "\nreturn readDualSnapshot;",
    )(...Object.values(args));
  };
  const result = read()(true);
  assert.equal(
    result.inventory.reduce((a, c) => a + c.count, 0),
    3,
  );
  assert.equal(
    result.deck.reduce((a, c) => a + c.count, 0),
    2,
  );
  assert.equal(result.inventory.find((c) => c.atk === 1900).id, 1);
  assert.deepEqual(
    result.offers.map((c) => c.id),
    [1],
  ); // sold and unrendered stock excluded
  assert.equal(result.minimum, 30);
  assert.ok(!JSON.stringify(result).includes("SECRET"));
  assert.equal(read({ tagUI: {} })(true).screen, "unavailable");
  const ds = {
    turn: 2,
    phase: 4,
    player: 0,
    lp: [7800, 4000],
    players: [
      { hand: [{ code: 1, position: 8 }], monsters: [], spells: [], grave: [] },
      {
        hand: [{ code: 99, position: 1 }],
        monsters: [{ code: 99, position: 8 }],
        spells: [],
        grave: [],
      },
    ],
  };
  const duel = read({
    screen: "duel",
    snapshot: ds,
    previewLocation: [1, 2, 0],
    preview: 99,
    engine: { logs: ["Public log"] },
  })(true);
  assert.equal(duel.selected, null);
  assert.equal(duel.enemyFacedown, 1);
  assert.ok(!JSON.stringify(duel).includes("SECRET"));
  app.innerHTML =
    '<div class="duel"><aside class="inspection"><img src="assets/cards/1.jpg"><h3>Visible Dragon</h3><div class="card-text">Visible printed effect</div></aside></div>';
  const online = read({
    screen: "duel",
    snapshot: { ...ds, tag: { pvp: true } },
  })(true);
  assert.equal(online.screen, "online-duel");
  assert.equal(online.selected.name, "Visible Dragon");
  assert.deepEqual(Object.keys(online).sort(), ["screen", "selected"]);
  assert.ok(!JSON.stringify(online).includes("SECRET"));
  const largeRun = {
    ...baseRun,
    pool: Array.from({ length: 500 }, (_, i) => i + 1000),
    selected: [0],
  };
  largeRun.pool.forEach((id) => cards.set(id, makeCard(id, "Card " + id)));
  const largeRead = read({ state: { run: largeRun } });
  assert.equal(largeRead(false).inventory.length, 240);
  assert.equal(largeRead(true).inventory.length, 500);
  const panel = new JSDOM(
    fs.readFileSync(path.join(web, "dual-screen-panel.html"), "utf8"),
    {
      url: "https://appassets.androidplatform.net/dual-screen-panel.html",
      runScripts: "outside-only",
    },
  );
  let exported = 0,
    modes = [],
    loaded = 0;
  panel.window.RogueDualPanelNative = {
    loaded: () => loaded++,
    exportSnapshot: () => exported++,
    setMode: (m) => modes.push(m),
  };
  panel.window.eval(
    fs.readFileSync(path.join(web, "dual-screen-panel.js"), "utf8"),
  );
  const d = panel.window.document,
    render = (x) => panel.window.RogueDualPanel.render(JSON.stringify(x));
  const click = (text) =>
    [...d.querySelectorAll("button")]
      .find((b) => b.textContent === text)
      .click();
  assert.equal(loaded, 1);
  render(result);
  click("Run");
  click("Archetypes");
  click("Blue-Eyes");
  assert.match(
    d.getElementById("content").textContent,
    /Matching shop singles/,
  );
  render({ ...result, screen: "draft" });
  assert.match(d.getElementById("content").textContent, /Owned · Blue-Eyes/);
  click("Copy snapshot");
  assert.equal(exported, 1);
  render({ ...duel, selected: result.deck[0] });
  click("Battle");
  click("History");
  assert.match(d.getElementById("content").textContent, /Public log/);
  click("Cards");
  assert.match(d.getElementById("content").textContent, /Visible Dragon/);
  assert.equal(modes.at(-1), "card");
  click("Back to card list");
  assert.equal(modes.at(-1), "other");
  render(online);
  assert.equal(d.getElementById("copy").disabled, true);
  assert.match(d.getElementById("content").textContent, /Visible Dragon/);
  render({ screen: "unavailable" });
  assert.equal(d.getElementById("copy").disabled, true);
  assert.equal(modes.at(-1), "other");
  // Clipboard preview only invokes copy on the explicit button; full snapshot is used, not bounded UI data.
  const { showSnapshotExport } = await import("./web/dual-screen-host.js");
  let copied = null;
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event("close"));
  };
  showSnapshotExport(
    largeRead,
    async (text) => {
      copied = text;
      return true;
    },
    document,
  );
  assert.equal(copied, null);
  const dialog = document.querySelector("#dual-screen-export");
  assert.ok(dialog.querySelector("textarea").value.includes("Card 1499"));
  dialog.querySelector("button").click();
  await Promise.resolve();
  assert.ok(copied.includes("Card 1499"));
  dialog.querySelectorAll("button")[1].click();
  assert.equal(document.querySelector("#dual-screen-export"), null);
  dom.window.close();
  panel.window.close();
  console.log(
    "PASS: upstream adapter actual rendered shop filtering, per-copy stats, online/hidden-state exclusion, complete export, card/run/battle tabs and copy preview.",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
