const { chromium } = require("../../tools/require-module.cjs").requireModule(
  "playwright",
);
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--mute-audio", "--disable-features=LocalNetworkAccessChecks"],
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => console.log("ERROR", e.message));
    await page.route("**/multiplayer-config.json", (r) =>
      r.fulfill({ json: { signalingUrl: "http://127.0.0.1:8791" } }),
    );
    await page.route("**/card-assets.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "export const cardImages=new Map(); export async function preloadCards(){}",
      }),
    );
    await page.goto("http://127.0.0.1:4393/");
    console.log("Loading main app");
    const progress = setInterval(
      () =>
        page
          .locator("#app")
          .innerText()
          .then((t) => console.log(t.slice(0, 400)))
          .catch(() => {}),
      10000,
    );
    await page.waitForFunction(() => window.shadowTest, null, {
      timeout: 180000,
    });
    clearInterval(progress);
    console.log("Main app booted");
    await page.evaluate(async () => {
      await shadowTest.command("new", { character: 0, slot: 1 });
      shadowTest.go("title");
    });
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.dataset.do = "collector";
      b.id = "qa-open-collector";
      b.textContent = "Open test Collector";
      b.style.position = "fixed";
      b.style.top = "0";
      b.style.zIndex = "99999";
      document.body.append(b);
    });
    await page.locator("#qa-open-collector").click();
    await page.locator("#qa-open-collector").evaluate((el) => el.remove());
    await page.waitForSelector(".collector-roster");
    assert.equal(await page.locator("[data-collector-slot]").count(), 9);
    assert.equal(await page.locator(".collector-introduction").count(), 1);
    assert.equal(await page.locator(".collector-guide-panel").count(), 6);
    for (const panel of await page.locator(".collector-guide-panel").all()) {
      const before = await panel.evaluate((el) => el.open);
      await panel.locator("summary").click();
      assert.equal(await panel.evaluate((el) => el.open), !before);
      await panel.locator("summary").click();
    }
    await page
      .locator(".collector-content")
      .evaluate((el) => (el.scrollTop = 0));
    await page.screenshot({ path: "temp/collector-roster-portrait.png" });
    await page.locator('[data-collector-slot="1"]').click();
    await page
      .locator('[data-collector="select-import"][data-source="1"]')
      .click();
    await page.locator("#collector-name").fill("QA imported duelist");
    await page.locator('[data-collector="move"]').click();
    await page.waitForSelector(".collector-home").catch(async (e) => {
      console.log("APP", await page.locator("#app").innerText());
      console.log("MODAL", await page.locator("#modal").innerText());
      throw e;
    });
    assert.equal(
      await page.locator(".collector-home button[disabled]").count(),
      3,
    );
    const slots = await page.evaluate(() => shadowTest.state().slots);
    assert.equal(slots[0].run, null);
    await page.locator('[data-collector="edit"]').click();
    await page.waitForSelector(".collector-deck-editor .cardbtn");
    await page.locator('[data-collector="toggle"]').first().click();
    await page.waitForFunction(
      () => shadowTest.collector().duelist.draftDeck?.main.length === 1,
    );
    const saved = await page.evaluate(
      () => shadowTest.collector().duelist.draftDeck,
    );
    assert.equal(saved.main.length, 1);
    await page.locator('[data-collector="back"]').click();
    await page.locator('[data-collector="edit"]').click();
    assert.equal(
      await page.evaluate(() => shadowTest.collector().draft.main.length),
      1,
    );
    assert.equal(await page.locator('[data-collector="save"]').count(), 0);
    await page.screenshot({ path: "temp/collector-editor-portrait.png" });
    await page.setViewportSize({ width: 932, height: 430 });
    await page.screenshot({ path: "temp/collector-editor-landscape.png" });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    console.log(
      "Main app import, nine-slot roster, tutorial introduction and deck gating passed.",
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
