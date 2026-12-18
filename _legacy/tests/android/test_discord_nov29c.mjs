// Player reports, 2026-11-29 (c), client side. The rule halves (Shadow Betting unlock, the Notch Space save) are in
// tests/game/test_discord_nov29c.py.
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixedDeck } from "./web/deck-minimum.js";

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
let checks = 0;
const ok = (value, message) => {
  assert.ok(value, message);
  checks++;
};
const mobile = read("./web/mobile.js"),
  tag = read("./web/tag-ui.js"),
  css = read("./web/mobile.css"),
  display = read("./web/display-options.js");

// 1. Dueling Engine (Eriko): the shop, the routes and the shadow relic offer open the deck editor read-only with
// "View deck". Copycat keeps none (its deck is copied from the next opponent); every other loadout keeps "Edit deck".
const source = mobile.match(/const deckButtonLabel=r=>[^\n]+/)?.[0];
ok(source, "deckButtonLabel exists");
const labelFor = (c, run = {}) =>
  new Function("character", "fixedDeck", `${source};return deckButtonLabel`)(
    () => c,
    fixedDeck,
  )(run);
assert.equal(labelFor({ engine_deck: true }), "View deck");
checks++;
assert.equal(
  labelFor({ engine_deck: true }, { variant: 1 }),
  "Edit deck",
  "Deck Assembler edits its deck",
);
checks++;
assert.equal(labelFor({ copycat: true }), "");
checks++;
assert.equal(labelFor({}), "Edit deck");
checks++;
ok(
  mobile.includes(
    '${deckButtonLabel(r)?`<button class="shop-edit-deck" data-do="draft">${deckButtonLabel(r)}</button>`:\'\'}',
  ),
  "the shop button",
);
ok(
  mobile.includes("+(fixed&&deckButtonLabel(r)?' deck-editing-shop':'')+"),
  "a relic-only shop shows the button, LVL -1 too",
);
ok(
  mobile.includes(
    "${r.stage==='shop'&&shopOpen(r)?btn('Back to shop','shop','','route-shop-back'):''}${deckIconButton(r)}",
  ),
  "the route screen",
);
// The shadow relic offer shows the decklist instead of the deck editor (9d9784b4, user, Dec 15).
ok(
  mobile.includes('aria-label="Run tools">${deckListIconButton(state.run)}'),
  "the shadow relic offer",
);
ok(
  !/fixedDeck\([^)]*\)\?'':`<button class="navigation-icon-button" data-do="draft"/.test(
    mobile,
  ),
  "no deck button is hidden for fixed decks any more",
);
// The read-only note names the starter deck only before the first victory deck can have replaced it.
ok(
  mobile.includes(
    "r.round||r.loop?'Fixed deck is read-only.':'Dueling Engine’s fixed starter deck is read-only.'",
  ),
);
// Tag: View deck opens the read-only deck tab over the shop for the Engine; Copycat keeps its note (it mirrors the teammate).
ok(
  tag.includes(
    "if(inShop){if(r.cursed_offer){this.cursed();return}if(this.tab!=='deck'||c.copycat){this.shop();return}}",
  ),
  "Tag shop deck tab",
);
ok(
  tag.includes(
    "button('View deck',c.copycat?'view-deck':'deck','class=\"shop-edit-deck\"')",
  ),
  "Tag shop button",
);
ok(
  tag.includes("+(fixed&&!c.copycat?' deck-editing-shop':'')+"),
  "Tag relic-only shop shows it",
);
ok(
  tag.includes(
    "button(fixed?'View deck':'Edit deck','deck','class=\"tag-edit-deck\"')",
  ),
  "Tag route footer",
);
ok(
  /if\(action==='card'\)\{\s*if\(fixedDeck\(this\.view\.run/.test(tag),
  "Tag card taps still ignore a fixed deck",
);
ok(
  tag.includes(
    "const body=this.tab==='deck'&&c.copycat?`<section class=\"tag-hidden-deck\">",
  ),
  "the Engine's deck tab lists its cards; only Copycat shows a card back",
);
ok(
  tag.includes(
    "<p class=\"draft-inspect-help\">${fixed?'Fixed deck is read-only.':locked?",
  ),
  "Tag says the fixed deck is read-only",
);

// 2. Notch Space (Hambone): every safe-area inset goes through --safe-*, which the setting's class zeroes.
const envUses = [...css.matchAll(/env\(safe-area-inset-[a-z]+[^)]*\)/g)].map(
  (m) => m[0],
);
assert.deepEqual(
  envUses,
  [
    "env(safe-area-inset-top,0px)",
    "env(safe-area-inset-bottom,0px)",
    "env(safe-area-inset-left,0px)",
    "env(safe-area-inset-right,0px)",
  ],
  "only the --safe-* definitions read env()",
);
checks++;
ok(
  css.includes(
    ":root.no-notch-space{--safe-top:0px;--safe-bottom:0px;--safe-left:0px;--safe-right:0px}",
  ),
);
ok(
  css.includes(":root{--screen-top:max(6px,var(--safe-top));"),
  "the page padding follows the setting",
);
ok(
  css.indexOf("--safe-top:env(") <
    css.indexOf("--screen-top:max(6px,var(--safe-top))"),
);
ok(
  display.includes("notchSpace=true}={}") &&
    display.includes(
      "document.documentElement.classList.toggle('no-notch-space',notchSpace===false)",
    ),
  "applyDisplayOptions sets the class",
);
ok(
  mobile.includes(
    "settingToggle('Notch Space','Keep buttons clear of a phone notch or camera cutout.','data-notch-space',state.settings.notchSpace!==false)",
  ),
  "Display setting, on by default",
);
ok(
  /matches\('\[data-notch-space\]'\)\)return;state\.settings\.notchSpace=e\.target\.checked;applyDisplayOptions\(state\.settings\);[^\n]*command\('settings',state\.settings\)/.test(
    mobile,
  ),
  "the toggle applies and saves",
);

// 3. Shadow Betting: the new hint is translated, the old one is no longer shown.
const achievements = read("../game/achievement_model.py");
ok(
  has(achievements, "description='Fall at the very first hurdle.'") &&
    !has(achievements, "description='Lose to the weakest"),
);
for (const lang of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh"]) {
  const bundle = read(`./web/i18n/${lang}.json`);
  for (const key of [
    "Fall at the very first hurdle.",
    "Notch Space",
    "Keep buttons clear of a phone notch or camera cutout.",
    "View deck",
  ])
    ok(bundle.includes(JSON.stringify(key).slice(1, -1)), `${lang}: ${key}`);
}
console.log(`discord nov29c: ${checks} checks ok`);
