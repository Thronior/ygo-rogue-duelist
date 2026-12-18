// The Solid Gold card sleeve (user, 2026-12-01: "Add a full gold sleeve and lock it behind making 100T in shadowbetting").
// The stat is Shadow Betting's lifetime earnings (money earned across every run, regresses included). The client reports it
// once it reaches 100T (idle-bets.js lifetimeDue/reportLifetime → mobile.js command('sleeve-shadow-betting')); the server
// rule (sleeve_progress.py, tests/game/test_gold_sleeve_nov30.py) unlocks the sleeve. It shows in Cosmetics and the Gallery's
// Sleeves tab like every card sleeve (content.cardSleeves).
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
const root = new URL("../", import.meta.url);
const read = (p) => fs.readFileSync(new URL(p, root), "utf8");
const M = await import("./web/idle-bets-model.js");
const S = await import("./web/sleeves.js");
const rows = JSON.parse(read("data/card-sleeves.json")).sleeves,
  row = rows.find((s) => s.id === "solid-gold");

// ---- the row: Shadow Betting's lifetime, 100T in Shadow Betting's own number format ----
assert.deepEqual(row.rule, {
  kind: "shadow_betting",
  key: "lifetime",
  min: 1e14,
});
assert.equal(row.rule.min, M.SLEEVE_LIFETIME, "client threshold = server rule");
assert.equal(M.fmt(M.SLEEVE_LIFETIME), "100T");
assert.equal(row.text, `Earn ${M.fmt(M.SLEEVE_LIFETIME)} in Shadow Betting.`);
assert.equal(row.art, "Solid Gold");
assert.equal(row.tier, "gold", "the picker sheen");
assert.equal(row.prebuilt, true, "generate_card_sleeves.cjs skips it");
assert.deepEqual(
  rows.slice(-2).map((s) => s.id),
  ["solid-gold", "rainbow"],
);

// ---- the picture: a 214x307 JPEG like every card sleeve, in both asset folders, mostly gold ----
const jpegSize = (buf) => {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) {
      i++;
      continue;
    }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xc3)
      return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
};
for (const dir of ["assets", "android/web/assets"]) {
  const buf = fs.readFileSync(
    new URL(`${dir}/sleeves/cards/solid-gold.jpg`, root),
  );
  assert.deepEqual(jpegSize(buf), [214, 307], dir);
}
assert.ok(
  fs.existsSync(new URL("tools/generate_gold_sleeve.py", root)),
  "the art can be rebuilt (plain gold gradient, user 2026-12-01)",
);

// ---- the picker and Gallery see it; locked until earned ----
const content = {
  playable: [0, 1],
  characters: [{ name: "A" }, { name: "B" }],
  cardSleeves: rows.map((s) => ({
    id: s.id,
    art: s.art,
    text: s.text,
    ...(s.tier ? { tier: s.tier } : {}),
  })),
};
assert.ok(S.allSleeves(content).includes("solid-gold"));
assert.equal(
  S.sleeveImage(content, "solid-gold"),
  "assets/sleeves/cards/solid-gold.jpg",
);
assert.equal(S.sleeveName(content, "solid-gold"), "Solid Gold");
assert.equal(
  S.sleeveCondition(content, "solid-gold"),
  "Earn 100T in Shadow Betting.",
);
assert.equal(S.sleeveTier(content, "solid-gold"), "gold");
assert.equal(S.sleeveUnlocked({ sleeves_earned: [] }, "solid-gold"), false);
assert.equal(
  S.sleeveUnlocked({ sleeves_earned: ["solid-gold"] }, "solid-gold"),
  true,
);
assert.equal(
  S.chosenSleeve({ sleeve: "solid-gold" }, { sleeves_earned: [] }, content),
  null,
  "a locked choice falls back to the normal back",
);
assert.equal(
  S.chosenSleeve(
    { sleeve: "solid-gold" },
    { sleeves_earned: ["solid-gold"] },
    content,
  ),
  "solid-gold",
);
// build_android copies the row (id, art, text, tier) into content.json's cardSleeves.
assert.ok(
  has(
    read("tools/build_android.py"),
    "meta['cardSleeves']=[{k:s[k] for k in ('id','art','text','tier') if k in s}",
  ),
);

// ---- the client reports at exactly 100T, not below, and only clean saves ----
{
  const s = M.newState();
  s.lifetime = 1e14 - 1;
  assert.ok(M.sleeveLifetime(s) < M.SLEEVE_LIFETIME, "below");
  s.lifetime = 1e14;
  assert.ok(M.sleeveLifetime(s) >= M.SLEEVE_LIFETIME, "exactly 100T");
  s.debugUsed = true;
  assert.equal(M.sleeveLifetime(s), 0, "debug money: never");
}
// Earned money counts toward lifetime across a Regress.
{
  const s = M.newState();
  M.earn(s, 6e13);
  const n = M.startRun(s);
  M.earn(n, 4e13);
  assert.equal(n.lifetime, 1e14);
  assert.ok(M.sleeveLifetime(n) >= M.SLEEVE_LIFETIME);
}
{
  const mobile = read("android/web/mobile.js");
  assert.match(
    mobile,
    /onLifetime:SB_MODE\?null:lifetime=>command\('sleeve-shadow-betting',\{lifetime\}\)/,
    "the full game reports; the standalone has no sleeves",
  );
  assert.ok(
    has(
      read("android/mobile_backend.py"),
      "elif action=='sleeve-shadow-betting':",
      "sleeve_progress.shadow_betting(p,value)",
    ),
  );
}

// ---- 8 languages ----
{
  const catalog = JSON.parse(read("data/i18n/catalog.json")),
    list = Array.isArray(catalog)
      ? catalog
      : catalog.strings || catalog.entries,
    known = new Set(list.map((r) => r.en));
  for (const t of ["Solid Gold", "Earn 100T in Shadow Betting."]) {
    assert.ok(known.has(t), `catalog: ${t}`);
    for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
      const v = JSON.parse(read(`data/i18n/ui/${lang}.json`))[t];
      assert.ok(typeof v === "string" && v.length, `${lang}: ${t}`);
      if (t.includes("100T"))
        assert.ok(v.includes("100T"), `${lang} keeps 100T`);
    }
  }
}

console.log(
  "PASS Solid Gold sleeve: 100T of Shadow Betting lifetime earnings, 214x307 art in both folders, picker/Gallery row, reported at exactly 1e14 and never by a debug save, 8 languages",
);
