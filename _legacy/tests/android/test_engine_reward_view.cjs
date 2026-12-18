const assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const { chromium } = require("../tools/require-module.cjs").requireModule(
  "playwright",
);
const root = path.resolve(__dirname, "web");
const server = http.createServer((req, res) => {
  let pathname = decodeURIComponent(
    new URL(req.url, "http://localhost").pathname,
  );
  if (pathname === "/test") {
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<link rel="stylesheet" href="/mobile.css"><dialog><div class="modal-head"><h2>Victory deck choice</h2></div><div id="fixture"></div></dialog>',
    );
    return;
  }
  let file = path.join(root, pathname);
  if (!file.startsWith(root + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  res.setHeader(
    "Content-Type",
    file.endsWith(".js")
      ? "text/javascript"
      : file.endsWith(".css")
        ? "text/css"
        : "application/octet-stream",
  );
  fs.createReadStream(file)
    .on("error", () => res.writeHead(404).end())
    .pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  try {
    for (const viewport of [
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      const page = await browser.newPage({ viewport });
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`http://127.0.0.1:${server.address().port}/test`);
      await page.evaluate(async () => {
        const { deckRewardMarkup, mountDeckRewards } =
          await import("/engine-rewards.js");
        const { openDeckPreview } = await import("/deck-preview.js");
        const choices = [0, 1, 2].map((i) => ({
          opponent: i,
          name: "Deck " + i,
          sprite: "time-wizard.png",
          tier: 1,
          main: [100 + i],
          extra: [200 + i],
        }));
        window.run = {
          gold: 100,
          lp: 8000,
          reward_slots: {
            source: choices,
            choices: choices.slice(),
            pending: true,
          },
        };
        const modal = document.querySelector("dialog");
        document.querySelector("#fixture").outerHTML = deckRewardMarkup(run, {
          esc: (x) => x,
        });
        modal.showModal();
        window.seen = [];
        window.ctrl = mountDeckRewards(modal.querySelector(".reward-screen"), {
          getRun: () => run,
          reduced: true,
          volume: () => 0,
          reroll: async (i) => {
            run.gold -= 15;
            run.reward_slots.choices[i] = run.reward_slots.source[2];
          },
          view: (d) => {
            seen.push(d.main[0]);
            window.preview = openDeckPreview(modal, d, {
              card: (id) => ({
                id,
                data: { type: id < 200 ? 1 : 2 },
                name: "Test card " + id,
              }),
              esc: (x) => x,
              cardButton: (id, extra) => `<button ${extra}>Card ${id}</button>`,
              details: (c) => `<p class="inspect">${c.name}</p>`,
            });
          },
        });
      });
      assert.equal(
        await page.locator("[data-reward-view]:disabled").count(),
        3,
      );
      await page.locator("[data-reward-spin-all]").click();
      await page.waitForFunction(() =>
        [...document.querySelectorAll("[data-reward-view]")].every(
          (b) => !b.disabled,
        ),
      );
      await page.locator('[data-reward-select="0"]').click();
      await page.locator("[data-reward-view]").nth(1).click();
      assert.deepEqual(
        await page.evaluate(() => ({
          seen,
          selected: ctrl.selected,
          gold: run.gold,
        })),
        { seen: [101], selected: 0, gold: 100 },
      );
      assert(await page.locator(".reward-screen").evaluate((el) => el.inert));
      await page.locator("[data-deck-inspect]").first().click();
      await page.locator("[data-preview-close]").click();
      await page.locator("[data-preview-close]").click();
      assert(
        !(await page.locator(".reward-screen").evaluate((el) => el.inert)),
      );
      await page.locator('[data-reward-reroll="1"]').click();
      await page.waitForFunction(
        () => !document.querySelectorAll("[data-reward-view]")[1].disabled,
      );
      await page.locator("[data-reward-view]").nth(1).click();
      assert.deepEqual(await page.evaluate(() => seen), [101, 102]);
      await page.locator("[data-preview-close]").click();
      const bounds = await page
        .locator("[data-reward-view]")
        .evaluateAll((bs) =>
          bs.map((b) => {
            const r = b.getBoundingClientRect();
            return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
          }),
        );
      assert(
        bounds.every(
          (r) =>
            r.x >= 0 &&
            r.y >= 0 &&
            r.right <= viewport.width &&
            r.bottom <= viewport.height,
        ),
        JSON.stringify(bounds),
      );
      await page.evaluate(() => ctrl.destroy());
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        "PASS deck preview, reroll freshness, selection preserved, layout",
        viewport,
      );
    }
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  server.close();
  process.exitCode = 1;
});
