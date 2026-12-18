// Dual screens (Dec 15): the Copy snapshot icon in the solo draft, shop and route headers must leave room for the title
// and every other header item. The patch's first version was a text button that squeezed "Build your deck" to nothing on
// a 412 px phone, so the title ran over the LP counter. The headers below are the game's own markup (copied from the
// running game, icons left out) with the real runSnapshotButton() from mobile.js, drawn with the game's CSS in Chrome at
// 412 x 915 (portrait) and 915 x 412 (landscape), in English and Arabic (the longest Life Points word; i18n.js adds
// arabic.css for it).
//   runtime/ai/node.exe android/test_dual_screen_header_dec15.cjs
const { chromium } = require("../tools/require-module.cjs").requireModule(
  "playwright",
);
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
process.env.TEMP = process.env.TMP = path.resolve("temp");
const web = path.resolve(__dirname, "web"),
  source = fs.readFileSync(path.join(web, "mobile.js"), "utf8");
const start = source.indexOf("function runSnapshotButton(){");
assert(start >= 0, "runSnapshotButton is in mobile.js");
const snapshotButton = (screen, tagUI, sandbox, lesson, dualActive = true) =>
  new Function(
    "screen",
    "tagUI",
    "sandbox",
    "lesson",
    "dualActive",
    source.slice(start, source.indexOf("\n", start)) +
      ";return runSnapshotButton()",
  )(screen, tagUI, sandbox, lesson, dualActive);
const copy = snapshotButton("draft", null, null, null);
assert.match(copy, /aria-label="Copy snapshot" title="Copy snapshot"/);
const icon = (action, label) =>
  `<button class="navigation-icon-button" data-do="${action}" aria-label="${label}" title="${label}"><svg class="navigation-icon" viewBox="0 0 24 24"></svg></button>`;
const tail = `${icon("relic-ledger", "Relics")}${icon("settings", "Settings")}${icon("title", "Menu")}`;
const TEXT = {
  en: {
    deck: "Build your deck",
    route: "Loop 1 · Duel 1 / 9",
    short: "L1·D2/9",
    lp: "LP",
  },
  ar: {
    deck: "بناء المجموعة الخاص بك",
    route: "الحلقة 1 · المبارزة 1 / 9",
    short: "L1·D2/9",
    lp: "نقاط الحياة",
  },
};
const PAGES = {
  draft: (t, b) =>
    `<div class="page  has-deck-slots${b ? " has-run-snapshot" : ""}"><header><h2>${t.deck}</h2><div class="tools"><span class="route-lp deck-lp"><b>8,000</b> ${t.lp}</span>${b ? copy : ""}${icon("deck-slots", "Saved decks")}${tail}</div></header><div class="scroll draft-scroll"></div></div>`,
  shop: (t, b) =>
    `<div class="page shop shop-compact${b ? " has-run-snapshot" : ""}"><header><div class="run-strip compact has-boss-preview"><span class="run-strip-label">VICTORIES</span><span class="run-strip-track" style="--n:9;--done:0">${'<i class="ahead"></i>'.repeat(9)}</span><b class="run-strip-count">0 / 9</b></div><h2></h2><div class="tools"><span class="shop-header-lp">8,000 ${t.lp}</span>${b ? copy : ""}${icon("settings", "Settings")}${icon("title", "Menu")}</div></header><div class="shop-layout"></div></div>`,
  routes: (t, b) =>
    `<div class="page route-page${b ? " has-run-snapshot" : ""}"><header><h2>${t.route}</h2><div class="tools"><span class="route-stats"><span class="route-lp"><b>8,000</b> ${t.lp}</span><span class="route-coins"><img alt="Coins"><b>40</b></span></span>${icon("draft", "Edit deck")}${b ? copy : ""}${tail}</div></header><div class="run-strip has-boss-preview"></div><div class="routes"></div></div>`,
  routesShort: (t, b) =>
    `<div class="page route-page${b ? " has-run-snapshot" : ""}"><header><h2>${t.short}</h2><div class="tools"><span class="route-stats"><span class="route-lp"><b>8,000</b> ${t.lp}</span><span class="route-coins"><img alt="Coins"><b>40</b></span></span>${icon("draft", "Edit deck")}${b ? copy : ""}${t.lp === "LP" ? '<button class="cheat-button" aria-label="Cheat mode"><b>C</b></button>' : ""}${tail}</div></header><div class="run-strip has-boss-preview"></div><div class="routes"></div></div>`,
};
const html = (lang, body) =>
  `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="mobile.css"><link rel="stylesheet" href="dual-screen.css">${lang === "ar" ? '<link rel="stylesheet" href="arabic.css">' : ""}</head><body><div id="app">${body}</div></body></html>`;
const TYPES = {
  ".css": "text/css",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};
const measure = () => {
  const h = document.querySelector(".page > header"),
    h2 = h.querySelector("h2"),
    hb = h.getBoundingClientRect(),
    t = h2.getBoundingClientRect();
  const items = [...h.querySelectorAll(".run-strip,.tools > *")]
    .map((e) => e.getBoundingClientRect())
    .filter((b) => b.width);
  const lp = h.querySelector(".deck-lp,.route-lp,.shop-header-lp");
  return {
    title: h2.textContent
      ? {
          lines:
            Math.round(
              t.height /
                parseFloat(getComputedStyle(h2).lineHeight || t.height),
            ) || 1,
          width: t.width,
          cut: h2.scrollWidth > h2.clientWidth + 1,
          overlap: items.some(
            (b) =>
              b.left < t.right - 0.5 &&
              b.right > t.left + 0.5 &&
              b.top < t.bottom - 0.5 &&
              b.bottom > t.top + 0.5,
          ),
        }
      : null,
    outside: items.filter(
      (b) => b.right > hb.right + 0.5 || b.left < hb.left - 0.5,
    ).length,
    lpCut: lp.scrollWidth > lp.clientWidth + 1,
    rows: new Set(items.map((b) => Math.round((b.top + b.height / 2) / 12)))
      .size,
    height: hb.height,
    copy: !!h.querySelector("[data-copy-run-snapshot]"),
  };
};
(async () => {
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  let checks = 0;
  try {
    for (const [width, height] of [
      [412, 915],
      [915, 412],
    ]) {
      const page = await browser.newPage({
        viewport: { width, height },
        deviceScaleFactor: 1,
      });
      let current = "";
      await page.route("http://dual.test/**", (route) => {
        const name = decodeURIComponent(
          new URL(route.request().url()).pathname.slice(1),
        );
        if (name === "page.html")
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body: current,
          });
        const file = path.join(web, name);
        if (!file.startsWith(web) || !fs.existsSync(file))
          return route.fulfill({ status: 404, body: "" });
        return route.fulfill({
          contentType: TYPES[path.extname(file)] || "application/octet-stream",
          body: fs.readFileSync(file),
        });
      });
      for (const lang of ["en", "ar"])
        for (const [name, build] of Object.entries(PAGES)) {
          const look = async (withCopy) => {
            current = html(lang, build(TEXT[lang], withCopy));
            await page.goto("http://dual.test/page.html");
            await page.evaluate(() => document.fonts.ready);
            return page.evaluate(measure);
          };
          const before = await look(false),
            after = await look(true),
            where = `${lang} ${name} ${width}x${height}`;
          assert(after.copy, `${where}: Copy snapshot is in the header`);
          if (after.title) {
            assert(
              !after.title.overlap,
              `${where}: the title does not run into the header items`,
            );
            assert(!after.title.cut, `${where}: the title is not cut off`);
            assert(
              after.title.width >= Math.min(60, before.title.width),
              `${where}: the title keeps room (${after.title.width} px, ${before.title.width} without the icon)`,
            );
          }
          // Discord Dec 16: the short route title broke into one letter per line next to the snapshot button (the player also had
          // the developer's Cheat Mode C button; English only, Arabic's long LP word leaves no room for that extra icon at 412 px).
          if (name === "routesShort")
            assert.ok(
              after.title.lines <= 1,
              `${where}: the short route title stays on one line (${after.title.lines})`,
            );
          assert.equal(
            after.outside,
            0,
            `${where}: every header item stays inside the header`,
          );
          assert(
            !after.lpCut,
            `${where}: the Life Points counter is not cut off`,
          );
          if (name === "shop")
            assert.equal(
              after.rows,
              1,
              `${where}: the shop's top bar stays on one row`,
            );
          assert(
            after.height <= before.height + 16,
            `${where}: the header grows at most one short line (${before.height} -> ${after.height} px)`,
          );
          checks += 6;
        }
      await page.close();
    }
    // The button is an icon (no visible text) and only shows on the solo draft, shop and route screens.
    assert.equal(
      copy.replace(/<[^>]+>/g, "").trim(),
      "",
      "an icon, no visible text",
    );
    for (const screen of ["draft", "shop", "routes"])
      assert.equal(snapshotButton(screen, null, null, null), copy);
    for (const screen of ["duel", "title", "settings", "reward"])
      assert.equal(snapshotButton(screen, null, null, null), "", screen);
    assert.equal(
      snapshotButton("draft", {}, null, null),
      "",
      "not in Tag Duel",
    );
    assert.equal(
      snapshotButton("shop", null, {}, null),
      "",
      "not in Free Duels",
    );
    assert.equal(
      snapshotButton("routes", null, null, {}),
      "",
      "not in the tutorial",
    );
    // Discord Dec 16: only while dual screens runs.
    for (const screen of ["draft", "shop", "routes"])
      assert.equal(
        snapshotButton(screen, null, null, null, false),
        "",
        screen + " without dual screens",
      );
    checks += 13;
    console.log(
      `PASS ${checks} checks: Copy snapshot fits the draft, shop and route headers at 412x915 and 915x412 (English, Arabic).`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
