// Four 50K-survey features from Dec 10 that stayed uncommitted until Dec 15 (user: "yes"): the browser Fullscreen switch,
// the music crossfade between screens, the shop pack's ★ count and the Card Picker filters.
import fs from "node:fs";
let fail = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fail++;
};
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
const m = read("./web/mobile.js"),
  css = read("./web/mobile.css"),
  pick = read("./web/choice-relics-ui.js");
ok(
  /const fullscreenOffered=\(\)=>!!document\.fullscreenEnabled&&!window\.ShadowNative;/.test(
    m,
  ),
  "Fullscreen only in browsers (not the Android app)",
);
ok(
  m.includes(
    "(fullscreenOffered()?settingToggle('Fullscreen','Hides the browser bars. F11 works too.','data-fullscreen',!!document.fullscreenElement):'')",
  ),
  "Fullscreen switch in Settings",
);
ok(
  m.includes("document.addEventListener('fullscreenchange'"),
  "the switch follows F11 and Esc",
);
ok(
  /let currentPick='',musicLevel=1,musicFade=0;\s*function fadeMusic\(to,ms,done\)/.test(
    m,
  ),
  "music fades between screens",
);
ok(
  m.includes("packStar(x.id,name,'shop-pack-fav')+packStarBadge(x.id)") &&
    /function packStarBadge\(pid\)/.test(m) &&
    css.includes(".shop-pack-stars{"),
  "shop packs show the ★ count",
);
ok(
  pick.includes("searchButton('card-pick')") &&
    pick.includes("(!searches['card-pick']||matchesSearch(c,'card-pick'))") &&
    m.includes('data-effect-search="card-pick"'),
  "Card Picker has the deck editor filters",
);
ok(
  pick.includes('<div class="card-pick-text" aria-live="polite"></div>') &&
    css.includes(".card-pick-text:not(:empty)"),
  "the chosen card's text under the list",
);
for (const lang of [
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "ja",
  "ko",
  "zh",
  "zh-tw",
  "ar",
]) {
  const t = JSON.parse(read(`../data/i18n/ui/${lang}.json`));
  ok(
    t["Fullscreen"] && t["Hides the browser bars. F11 works too."],
    "Fullscreen texts in " + lang,
  );
}
process.exit(fail ? 1 : 0);
