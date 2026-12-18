// Fusion materials (user, 2026-12-15): a material relic's fusion hint opens the discovered fused relic's own card over the
// window with a Back button, and that card (not the material's) marks which Fusion Materials this run owns. An undiscovered
// recipe never reaches the markup.
import fs from "node:fs";
import assert from "node:assert/strict";
const content = JSON.parse(
  fs
    .readFileSync(new URL("./web/content.json", import.meta.url), "utf8")
    .replace(/^﻿/, ""),
);
globalThis.document ??= { addEventListener() {} };
globalThis.localStorage ??= {
  getItem() {
    return null;
  },
  setItem() {},
};
const { fusionHint, setFusionState } = await import("./web/relic-inspect.js");
const html = (s) => String(s).replace(/&/g, "&amp;").replace(/'/g, "&#39;");
const fused = Object.keys(content.fusionMaterials).find(
  (k) =>
    content.fusionMaterials[k].pieces.length === 2 &&
    !content.fusionMaterials[k].required,
);
const [piece, other] = content.fusionMaterials[fused].pieces;

// The material's own hint names the fused relic but never lists the other materials (user: "only show it when inspecting
// the fused one").
setFusionState(() => ({ found: [fused], owned: [piece, other] }));
{
  const h = fusionHint(content, piece);
  assert(
    h.startsWith(
      '<button type="button" class="fusion-hint" data-do="fusion-info"',
    ),
    "the fused relic is a button",
  );
  assert(
    !h.includes(`>${html(content.artifacts[other][0])}<`) &&
      !h.includes("fusion-other"),
    h,
  );
}
// The shop's hover tip goes away on any click, so there it is text, not a button.
{
  const h = fusionHint(content, piece, { link: false });
  assert(
    h.startsWith('<div class="fusion-hint">') && !h.includes("data-do"),
    h,
  );
}

const app = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
// The app: the fused relic opens over the material's window (inspectParent), says Back, only for a discovered fusion,
// and works while a duel is busy.
const handler = app.match(/if\(a==='fusion-info'\)\{.*?return\}/)?.[0] || "";
assert(
  handler.includes("(state.profile?.fused_relics||[]).includes(id)") &&
    handler.includes("inspectParent=previous") &&
    handler.includes("textContent='Back'") &&
    handler.includes("relicInfoMarkup(id)"),
  handler,
);
assert.match(
  app,
  /'relic-detail','fusion-info','active-curses'/,
  "allowed while busy",
);
assert(
  app.includes("${fusionHint(content,item.id,{link:false})}"),
  "shop hover tip",
);

// fusionMaterialMarkup, run on its own with a stub app state.
const source = app.match(
  /function fusionMaterialMarkup\(id\)\{[\s\S]*?\n\}/,
)[0];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const relicImage = (art) => "assets/relics/" + art;
const markup = (profile, run) =>
  new Function(
    "content",
    "state",
    "tagUI",
    "esc",
    "relicImage",
    source + ";return fusionMaterialMarkup",
  )(content, { profile, run }, null, esc, relicImage);
const li = (id, cls) => `<li${cls ? ` class="${cls}"` : ""}><img`;
const name = (id) => html(content.artifacts[id][0]);
// Undiscovered: "???", even in a run that owns a piece.
assert.equal(
  markup({ fused_relics: [] }, { artifacts: [piece] })(fused),
  '<div class="fusion-material"><b>Fusion Material</b><p>???</p></div>',
);
// Discovered, in a run: owned ticked, missing dimmed.
{
  const m = markup({ fused_relics: [fused] }, { artifacts: [piece] })(fused);
  assert(
    m.includes(`<li class="owned">`) &&
      m.includes(`<span>${name(piece)}</span><i>Owned</i></li>`),
    m,
  );
  assert(
    m.includes(`<li class="missing">`) &&
      m.includes(`<span>${name(other)}</span></li>`),
    m,
  );
}
// Outside a run, or once fused this run: no marks.
for (const run of [null, { artifacts: [fused] }]) {
  const m = markup({ fused_relics: [fused] }, run)(fused);
  assert(!/owned|missing|Owned/.test(m), m);
}
// Any 3 of 6 (Attribute Mutation) keeps its "Any 3 of:" line, with marks.
{
  const m = markup(
    { fused_relics: ["attribute_mutation"] },
    { artifacts: ["attribute_light"] },
  )("attribute_mutation");
  assert(
    m.includes("<small>Any 3 of:</small>") &&
      (m.match(/class="owned"/g) || []).length === 1 &&
      (m.match(/class="missing"/g) || []).length === 5,
    m,
  );
}

const css = fs.readFileSync(
  new URL("./web/mobile.css", import.meta.url),
  "utf8",
);
assert.match(css, /\.fusion-material li\.missing img\{/);
assert.doesNotMatch(css, /fusion-others/, "the hint list is gone");
// Translated in every UI language.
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
  const t = JSON.parse(
    fs.readFileSync(
      new URL(`../data/i18n/ui/${lang}.json`, import.meta.url),
      "utf8",
    ),
  );
  for (const key of ["Owned", "Any {0} of:", "Back", "Fusion Material"])
    assert(t[key], `${lang}: ${key}`);
}
console.log(
  "PASS the fused relic opens with Back from a material, and its own window marks the materials owned",
);
