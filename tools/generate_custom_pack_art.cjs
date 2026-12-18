// Custom pack covers: the character pack template without a portrait, so the boss art stays at full strength.
// A pack with art:'poop' shows the drawn poop instead of a card.
const fs = require("node:fs"),
  path = require("node:path"),
  http = require("node:http");
const { chromium } = require("./require-module.cjs").requireModule(
  "playwright",
);
const root = path.resolve(__dirname, "..");
const packs = JSON.parse(
  fs.readFileSync(path.join(root, "data/custom-pack-art.json"), "utf8"),
).packs;
const poop = `<svg class="poop" viewBox="0 0 300 300"><defs><linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a0683a"/><stop offset="1" stop-color="#5c3417"/></linearGradient></defs><path fill="url(#b)" stroke="#3d220e" stroke-width="6" d="M150 18c10 18 34 26 42 44 6 14-2 24-8 30 26 2 48 18 46 44-1 10-6 18-12 24 34 2 60 24 60 56 0 40-40 64-128 64S22 256 22 216c0-32 26-54 60-56-6-6-11-14-12-24-2-26 20-42 46-44-8-14-6-34 10-44 12-8 20-14 24-30z"/><path fill="none" stroke="#c48a55" stroke-width="7" stroke-linecap="round" opacity=".7" d="M112 112c18 8 50 8 72 0M72 176c40 12 112 12 152 0"/></svg>`;
const css = `.poop{position:absolute;left:20px;right:20px;top:230px;width:320px;height:320px;filter:drop-shadow(0 8px 10px #0006)}*{box-sizing:border-box}html,body{margin:0;background:#fff}#pack{width:360px;height:720px;position:relative;overflow:hidden;background:var(--tint);border:1px solid #666}.signature{position:absolute;inset:22px 0;overflow:hidden}.signature svg{width:100%;height:100%;display:block}.logo{position:absolute;top:55px;left:14px;width:330px;height:auto;filter:drop-shadow(0 1px 0 white) drop-shadow(0 2px 6px #0008)}.seal{position:absolute;left:0;right:0;height:22px;background:linear-gradient(#333 0%,#a5a5a5 16%,#f9f9f9 32%,#858585 48%,#dedede 65%,#fff 78%,#888 100%);box-shadow:0 1px 2px #0005}.top{top:0}.bottom{bottom:0;transform:rotate(180deg)}`;
(async () => {
  const server = http.createServer((req, res) => {
    if (req.url === "/") {
      res.setHeader("Content-Type", "text/html");
      res.end("<style>" + css + '</style><div id="pack"></div>');
      return;
    }
    const f = path.resolve(root, "." + decodeURIComponent(req.url));
    if (!f.startsWith(root + path.sep)) {
      res.writeHead(403);
      res.end();
      return;
    }
    try {
      res.end(fs.readFileSync(f));
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  let browser;
  try {
    browser = await chromium.launch({ headless: true, channel: "chrome" });
    const page = await browser.newPage({
      viewport: { width: 360, height: 720 },
      deviceScaleFactor: 2,
    });
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    for (const p of packs) {
      await page.evaluate(
        async ({ p, poop }) => {
          if (p.art === "poop") {
            const pack = document.querySelector("#pack");
            pack.style.setProperty("--tint", p.tint);
            pack.innerHTML = `${poop}<img class="logo" src="/assets/rogue-duelist-logo.png"><div class="seal top"></div><div class="seal bottom"></div>`;
            await Promise.all([...document.images].map((i) => i.decode()));
            return;
          }
          const im = new Image();
          im.src = "/assets/cards/" + p.card + ".jpg";
          await im.decode();
          const w = im.naturalWidth,
            h = im.naturalHeight,
            cropH = h * 0.508,
            cropW = cropH * (360 / 676),
            cropX = (w - cropW) / 2,
            cropY = h * 0.192,
            pack = document.querySelector("#pack");
          pack.style.setProperty("--tint", p.tint);
          pack.innerHTML = `<div class="signature"><svg viewBox="${cropX} ${cropY} ${cropW} ${cropH}" preserveAspectRatio="xMidYMid slice"><image href="${im.src}" x="0" y="0" width="${w}" height="${h}"/></svg></div><img class="logo" src="/assets/rogue-duelist-logo.png"><div class="seal top"></div><div class="seal bottom"></div>`;
          await Promise.all([...document.images].map((i) => i.decode()));
        },
        { p, poop },
      );
      await page
        .locator("#pack")
        .screenshot({
          path: path.join(root, "assets/packs", p.id + ".jpg"),
          type: "jpeg",
          quality: 92,
        });
    }
    console.log("Rendered " + packs.length + " custom pack covers.");
  } finally {
    await browser?.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
