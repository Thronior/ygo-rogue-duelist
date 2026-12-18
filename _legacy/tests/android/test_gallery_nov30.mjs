// Gallery portraits, backgrounds and sub tabs (user, 2026-11-30).
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, "");
const mobile = read("android/web/mobile.js"),
  css = read("android/web/mobile.css"),
  content = JSON.parse(read("android/web/content.json"));
const { duelScenes } = await import("./web/opponent-backgrounds.js");
const grab = (re) => {
  const m = re.exec(mobile);
  assert(m, "missing " + re);
  return m[0];
};
const src = [
  /const GALLERY_SUBTABS=[^\n]*/,
  /function galleryPortraitGroups\(c\)\{[\s\S]*?\n\}/,
  /const GALLERY_SCENE_NAMES=[^\n]*/,
  /function galleryBackgroundGroups\(c,scenes\)\{[\s\S]*?\n\}/,
]
  .map(grab)
  .join("\n");
const {
  GALLERY_SUBTABS,
  galleryPortraitGroups,
  GALLERY_SCENE_NAMES,
  galleryBackgroundGroups,
} = new Function(
  src +
    ";return {GALLERY_SUBTABS,galleryPortraitGroups,GALLERY_SCENE_NAMES,galleryBackgroundGroups}",
)();
const exists = (p) => fs.existsSync(root + "android/web/" + p);

// 1. Portraits: every playable character in select-screen order, every opponent portrait once, no Ultimate Collector deck.
const p = galleryPortraitGroups(content),
  opponents = p.tiers.flatMap(([, list]) => list),
  all = [...p.characters, ...opponents, ...p.others];
assert.deepEqual(
  p.characters.map((x) => x.name),
  content.playable.map((i) => content.characters[i].name),
  "characters follow content.playable",
);
assert.equal(
  new Set(all.map((x) => x.src)).size,
  all.length,
  "each picture shows once",
);
for (const x of all) assert(exists(x.src), "missing portrait file " + x.src);
const tierOpponents = JSON.parse(
  read("data/tier-exclusive-opponents.json"),
).opponents;
const shown = new Set(all.map((x) => x.src));
for (const o of tierOpponents.filter((o) => !o.retired))
  assert(shown.has("assets/" + o.sprite), "tier opponent missing: " + o.name);
// A retired id (2026-12-15) has no picture and no tile.
assert(
  tierOpponents.filter((o) => o.retired).every((o) => !o.sprite && !o.name) &&
    all.every((x) => x.name && x.src !== "assets/"),
  "no empty tile for a retired id",
);
for (const f of fs
  .readdirSync(root + "android/web/assets/opponents")
  .filter((f) => f.endsWith(".png")))
  assert(
    shown.has("assets/opponents/" + f),
    "opponent portrait not in the Gallery: " + f,
  );
const ucSprites = new Set(
  (content.ultimateCollectors || []).map((i) => content.characters[i].sprite),
);
assert(
  opponents.every(
    (o) =>
      !ucSprites.has(o.src.slice(7)) ||
      content.playable.some(
        (i) => "assets/" + content.characters[i].sprite === o.src,
      ),
  ),
  "no Ultimate Collector-only portrait",
);
assert(opponents.length >= 40, "opponents listed: " + opponents.length);
// Tiers in order, names sorted within a tier, labels "Tier N".
const tierNums = p.tiers.map(([label]) => +label.replace("Tier ", ""));
assert.deepEqual(
  tierNums,
  [...tierNums].sort((a, b) => a - b),
);
for (const [label, list] of p.tiers) {
  assert.match(label, /^Tier [1-4]$/);
  assert.deepEqual(
    list.map((x) => x.name),
    list.map((x) => x.name).sort((a, b) => a.localeCompare(b)),
    label + " sorted",
  );
}
assert.deepEqual(
  p.others.map((x) => x.name),
  ["Shopkeeper", "Time Wizard"],
);

// 2. Backgrounds: every duel backdrop's still frame and each playable character's select background (plus the alternate's).
const b = galleryBackgroundGroups(content, duelScenes);
assert.equal(b.duel.length, duelScenes.length);
for (const s of duelScenes)
  assert(GALLERY_SCENE_NAMES[s], "scene name for " + s);
const alternates = content.playable.filter(
  (i) => content.characters[i].alternate?.background,
).length;
assert.equal(b.characters.length, content.playable.length + alternates);
for (const x of [...b.duel, ...b.characters])
  assert(exists(x.src), "missing background file " + x.src);

// 3. Sub tabs use the existing .duel-set-tabs style; only the open sub tab is built; every image is lazy.
assert.deepEqual(
  Object.fromEntries(
    Object.entries(GALLERY_SUBTABS).map(([k, v]) => [k, v.map(([id]) => id)]),
  ),
  {
    audio: ["soundtrack", "voices"],
    images: ["portraits", "sleeves", "backgrounds"],
  },
);
assert.match(
  mobile,
  /<nav class="duel-set-tabs gallery-subtabs" role="tablist" aria-label="Gallery categories">\$\{GALLERY_SUBTABS\[galleryTab\]\.map/,
);
assert.match(
  mobile,
  /if\(a==='gallery-sub'\)\{if\(GALLERY_SUBTABS\[galleryTab\]\.some\(\(\[k\]\)=>k===el\.dataset\.sub\)\)gallerySub\[galleryTab\]=el\.dataset\.sub;renderGallery\(\);return\}/,
);
const pane = grab(/function galleryImagesPane\(\)\{[\s\S]*?\n\}/);
assert.equal(
  (pane.match(/<img /g) || []).length,
  (pane.match(/<img [^>]*loading="lazy" decoding="async"/g) || []).length,
  "every Gallery image loads lazily",
);
// duelBackgroundOf joined the import with per-opponent mod duel backgrounds (3fc19453, Dec 15).
assert.match(
  mobile,
  /import \{opponentScene,duelScenes(,[\w,]+)?\} from '\.\/opponent-backgrounds\.js';/,
);
for (const c of [
  ".gallery-portraits{",
  ".gallery-backdrops{",
  ".gallery-portrait-art{aspect-ratio:1}",
  ".gallery-pane .gallery-subtabs{top:-15px;",
])
  assert(css.includes(c), "css " + c);
assert(
  !/\.gallery-(portrait|backdrop)[^{]*\{[^}]*(box-shadow|filter)/.test(css),
  "no shadow or filter on the many new tiles (low-end Android)",
);

// 4. Every new label is translated in all 8 languages and listed in the catalog.
const labels = [
  ...Object.values(GALLERY_SUBTABS)
    .flat()
    .map(([, l]) => l),
  "Characters",
  "Opponents",
  "Other",
  "Duel backgrounds",
  "Character backgrounds",
  "Duelist sleeves",
  "Card sleeves",
  "Gallery categories",
  ...p.tiers.map(([l]) => l),
  ...p.others.map((x) => x.name),
  ...Object.values(GALLERY_SCENE_NAMES),
  "Boss duels",
  "Legendary summons",
  "Finishers",
  "Defeat taunts",
];
const catalog = new Set(
  JSON.parse(read("data/i18n/catalog.json")).map((r) => r.en),
);
for (const lang of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const ui = JSON.parse(read(`data/i18n/ui/${lang}.json`));
  for (const l of labels) assert(ui[l], `${lang} lacks "${l}"`);
}
for (const l of labels) assert(catalog.has(l), "catalog lacks " + l);
console.log(
  `PASS gallery nov30: ${p.characters.length} characters, ${opponents.length} opponents in ${p.tiers.length} tiers, ${b.duel.length}+${b.characters.length} backgrounds, sub tabs, lazy images, 8 languages`,
);
