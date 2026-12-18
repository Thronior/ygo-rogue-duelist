const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  path = require("node:path");
const { chromium } = require("../tools/require-module.cjs").requireModule(
  "playwright",
);
process.env.TEMP = process.env.TMP = path.resolve("temp");
(async () => {
  const b = await chromium.launch({
    channel: "chrome",
    headless: true,
    args: ["--mute-audio"],
  });
  try {
    const p = await b.newPage({ viewport: { width: 924, height: 416 } });
    await p.route("**/mobile.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body:
          fs.readFileSync("android/web/mobile.js", "utf8") +
          `\nwindow.testRevealDialog=async()=>{screen='duel';busy=true;engine={visuals:[{kind:'reveal',text:'Revealed opponent hand',cards:[{code:46986414}]}]};app.innerHTML='<div class="field-wrap"></div>';await playDuelCues();busy=false;window.revealClosed=true;};`,
      }),
    );
    await p.goto("http://127.0.0.1:4197/?tagtest=1");
    await p.locator("[data-menu]").first().waitFor({ timeout: 120000 });
    await p.evaluate(() => {
      testRevealDialog();
    });
    await p.locator("dialog[open] [data-inspect]").click();
    await p.locator('dialog[open] [data-do="close"]').click();
    assert(await p.locator("dialog[open]").count());
    await p.locator('dialog[open] [data-do="close"]').click();
    await p.waitForFunction(() => window.revealClosed);
    console.log(
      "PASS revealed-hand dialog: inspect, return, close and continue while duel input is busy",
    );
  } finally {
    await b.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
