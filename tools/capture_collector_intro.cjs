const {
  chromium,
} = require("C:/Users/Win/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright");
(async () => {
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--mute-audio", "--disable-features=LocalNetworkAccessChecks"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 932, height: 430 },
    });
    await page.route("**/multiplayer-config.json", (r) =>
      r.fulfill({ json: { signalingUrl: "http://127.0.0.1:8791" } }),
    );
    await page.route("**/card-assets.js", (r) =>
      r.fulfill({
        contentType: "text/javascript",
        body: "export const cardImages=new Map();export async function preloadCards(){}",
      }),
    );
    await page.goto("http://127.0.0.1:4393/");
    await page.waitForFunction(() => window.shadowTest, null, {
      timeout: 60000,
    });
    await page.evaluate(() => {
      const b = document.createElement("button");
      b.dataset.do = "collector";
      document.body.append(b);
      b.click();
      b.remove();
    });
    await page.waitForSelector(".collector-introduction");
    await page.screenshot({
      path: "C:/Users/Win/Documents/Codex/2026-09-16/bui/ultimate-collector-screens/introduction-landscape.png",
    });
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
