const fs = require("fs"),
  path = require("path"),
  http = require("http"),
  assert = require("assert/strict");
const { chromium } = require("../../tools/require-module.cjs").requireModule(
  "playwright",
);
process.env.TEMP = process.env.TMP = path.resolve("temp");
(async () => {
  const root = path.resolve("android/web");
  const server = http.createServer((req, res) => {
    const file = path.join(root, req.url === "/" ? "index.html" : req.url);
    if (!file.startsWith(root) || !fs.existsSync(file)) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.setHeader(
      "Content-Type",
      file.endsWith(".css")
        ? "text/css"
        : file.endsWith(".png")
          ? "image/png"
          : "text/html",
    );
    let data = fs.readFileSync(file);
    if (file.endsWith("index.html"))
      data = data.toString().replace(/<script[^>]*>[\s\S]*?<\/script>/g, "");
    res.end(data);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const browser = await chromium.launch({
    headless: true,
    channel: "chrome",
    args: ["--mute-audio"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 924, height: 416 },
    });
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.locator(".loading-wizard").evaluate((im) => im.decode());
    for (const selector of [
      ".loading-wizard",
      "#loading-count",
      "#loading-progress",
    ]) {
      const box = await page.locator(selector).boundingBox();
      assert(box && box.y >= 0 && box.y + box.height <= 416, selector);
    }
    await page.screenshot({
      path: path.resolve("temp/loading-time-wizard-phone.png"),
    });
    console.log(
      "PASS phone loading screen: artwork, live-count placeholder and progress fit 924x416",
    );
  } finally {
    await browser.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
