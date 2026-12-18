import assert from "assert";
import fs from "fs";
import path from "path";
import url from "url";

const { readFileSync } = fs;
const { resolve, dirname } = path;
const { fileURLToPath } = url;

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const langs = [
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
  "tr",
];
const catalog = JSON.parse(
  readFileSync(resolve(root, "data/i18n/catalog.json"), "utf8"),
);
const catalogKeys = [...new Set(catalog.map((row) => row.en))];
const slots = (value) => (String(value).match(/\{\d+\}/g) || []).sort();

for (const lang of langs) {
  const bundle = JSON.parse(
    readFileSync(resolve(root, `android/web/i18n/${lang}.json`), "utf8"),
  );
  for (const key of catalogKeys) {
    assert.ok(
      Object.prototype.hasOwnProperty.call(bundle.ui, key),
      `${lang}: missing catalog key ${key}`,
    );
    assert.deepEqual(
      slots(bundle.ui[key]),
      slots(key),
      `${lang}: placeholder mismatch for ${key}`,
    );
  }
}

const local = {
  data: new Map(),
  getItem(k) {
    return this.data.get(k) ?? null;
  },
  setItem(k, v) {
    this.data.set(k, String(v));
  },
};
globalThis.localStorage = local;
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { languages: ["fr-FR", "en-US"], language: "fr-FR" },
});
const observers = [];
class MockMutationObserver {
  constructor(callback) {
    this.callback = callback;
    this.observed = false;
    observers.push(this);
  }
  observe() {
    this.observed = true;
  }
  disconnect() {
    this.observed = false;
  }
}
globalThis.MutationObserver = MockMutationObserver;
globalThis.NodeFilter = { SHOW_TEXT: 4 };
const body = {
  nodeType: 1,
  tagName: "BODY",
  closest() {
    return null;
  },
  getAttribute() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
};
globalThis.document = {
  documentElement: { lang: "", dir: "ltr" },
  body,
  title: "Test title",
  createTreeWalker() {
    return {
      nextNode() {
        return null;
      },
    };
  },
};
globalThis.window = {
  alert() {},
  confirm() {
    return true;
  },
};
globalThis.fetch = async (path) => {
  const match = /i18n\/([a-z]{2}(?:-[a-z]{2})?)\.json/.exec(String(path));
  if (!match) return { ok: false, status: 404 };
  const data = JSON.parse(
    readFileSync(resolve(root, `android/web/i18n/${match[1]}.json`), "utf8"),
  );
  return { ok: true, json: async () => data };
};

const source = readFileSync(resolve(root, "android/web/i18n.js"), "utf8");
const i18n = await import(
  `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`
);
assert.equal(i18n.browserLanguage(), "fr");
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { languages: ["zh-Hant-TW"], language: "en-US" },
});
assert.equal(
  i18n.browserLanguage(),
  "zh-tw",
  "Traditional Chinese variants select zh-tw",
);
for (const tag of ["zh-TW", "zh_HK", "zh-MO", "zh-Hant"])
  (Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: [tag] },
  }),
    assert.equal(i18n.browserLanguage(), "zh-tw", tag));
for (const tag of ["zh-CN", "zh-Hans-SG", "zh"])
  (Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { languages: [tag] },
  }),
    assert.equal(i18n.browserLanguage(), "zh", tag));
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { languages: ["tr-TR"] },
});
assert.equal(
  i18n.browserLanguage(),
  "tr",
  "Turkish is a built-in browser language",
);
local.setItem("ygo-language", "it");
assert.equal(
  i18n.savedLanguage() ?? i18n.browserLanguage(),
  "it",
  "saved preference should beat browser language",
);
local.setItem("ygo-language", "not-a-language");
assert.equal(i18n.savedLanguage(), null);

await i18n.setLanguage("en", { remember: false });
assert.equal(
  observers.length,
  0,
  "English should not install a MutationObserver",
);
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { languages: ["fr-FR"], language: "fr-FR" },
});
await i18n.setLanguage("fr", { remember: false });
assert.equal(
  observers.length,
  1,
  "a non-English locale should install one observer",
);
assert.ok(observers[0].observed);
assert.equal(i18n.t("Cancel"), "Annuler", "exact UI translation");

const french = JSON.parse(
  readFileSync(resolve(root, "android/web/i18n/fr.json"), "utf8"),
);
const darkMagician = french.cards["46986414"];
assert.ok(
  darkMagician?.[0],
  "Dark Magician should have an official French card name",
);
i18n.attachContent({
  cards: [{ id: 46986414, name: "Dark Magician", desc: "", strings: [] }],
  tokenCards: [],
  archetypes: [],
});
assert.equal(
  i18n.t("Select Dark Magician"),
  `Sélectionner ${darkMagician[0]}`,
  "pattern lookup should translate captured card names",
);
const plural = "Uploaded {0} replay{1}. Thank you!";
const rendered = i18n.t("Uploaded 3 replays. Thank you!");
assert.equal(
  rendered,
  french.ui[plural].replace("{0}", "3").replace("{1}", ""),
  'empty and "s" captures should not leave a stray suffix',
);

// Discord 2026-11-09: duel action labels, card-kind lines built from parts, ALL-CAPS buttons, nested patterns.
assert.equal(
  i18n.t("Summon"),
  french.ui["Summon"],
  "duel action label from engine.js",
);
assert.equal(
  i18n.t("Normal Monster · Dragon ·"),
  `${french.ui["Normal Monster"]} · ${french.ui["Dragon"]} ·`,
  'a " · " line is translated part by part',
);
assert.equal(
  i18n.t("· Effect"),
  `· ${french.ui["Effect"]}`,
  "a run starting with the separator (subtype line)",
);
assert.equal(
  i18n.t("BUY"),
  french.ui["Buy"].toLocaleUpperCase("fr-FR"),
  "ALL-CAPS label uses its normal-case entry",
);
assert.equal(i18n.t("REROLL"), french.ui["Reroll"].toLocaleUpperCase("fr-FR"));
assert.equal(
  i18n.t("TURN"),
  french.ui["TURN"],
  "an explicit ALL-CAPS entry wins",
);
assert.equal(
  i18n.t("Unknown opponent. Reveal for 15 coins"),
  french.ui["Unknown opponent. Reveal for {0}"].replace(
    "{0}",
    french.ui["{0} coins"].replace("{0}", "15"),
  ),
  "captured values go through patterns too",
);
assert.equal(
  i18n.t("Pyro monsters"),
  french.ui["Pyro monsters"],
  "every shop boost label exists",
);
assert.equal(
  i18n.t("Some text the dictionary has never seen"),
  "Some text the dictionary has never seen",
  "unknown text is left alone",
);

// 2026-11-18 (itch.io, a Chinese player): duel option buttons and hover texts.
const content = JSON.parse(
  readFileSync(resolve(root, "android/web/content.json"), "utf8"),
);
i18n.attachContent(content);
const poison = french.cards["8842266"];
assert.equal(
  i18n.t("1: Gain 1200 Life Points."),
  `1: ${poison[2][0]}`,
  "a numbered SELECT_OPTION button keeps its number and uses the official string",
);
assert.equal(
  i18n.t(
    "Activate · Poison of the Old Man — Inflict 800 damage to your opponent.",
  ),
  `${french.ui["Activate"]} · ${poison[0]} — ${poison[2][1]}`,
  "a chain choice translates the card name and its effect string",
);
assert.equal(
  i18n.t("Equip this card to a face-up monster you control"),
  french.ui["Equip this card to a face-up monster you control"],
  "a misaligned official string (Kunai with Chain) is replaced by the ui entry",
);
assert.notEqual(
  i18n.t("Equip this card to a face-up monster you control"),
  french.cards["37390589"][2][1],
  'Kunai with Chain must not show "use both effects" for its equip option',
);
assert.equal(
  i18n.t("Make your opponent skip their next Draw Phase"),
  french.ui["Make your opponent skip their next Draw Phase"],
  'Yata-Garasu shows its own effect, not "Return to hand"',
);
assert.equal(
  i18n.t("You own 2 copies"),
  "Vous possédez 2 exemplaires",
  "shop badge hover text with its plural",
);
const ankh =
  content.artifacts.diamond_ankh ||
  Object.values(content.artifacts).find((a) => a?.[0] && a?.[2]);
assert.equal(
  i18n.t(`${ankh[0]}: ${ankh[2]}`),
  `${i18n.t(ankh[0])}: ${i18n.t(ankh[2])}`,
  'a "Name: text" relic hover text translates both parts',
);
// Title attributes are translated when rendered and when code changes them later (room-code.js sets el.title).
const element = (attrs) => ({
  nodeType: 1,
  tagName: "BUTTON",
  attrs: { ...attrs },
  getAttribute(a) {
    return this.attrs[a] ?? null;
  },
  setAttribute(a, v) {
    this.attrs[a] = String(v);
  },
  closest() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
});
const copy = element({
  title: "Copy room code",
  "aria-label": "Copy room code",
});
i18n.translateTree(copy);
assert.equal(
  copy.attrs.title,
  french.ui["Copy room code"],
  "a rendered title attribute is translated",
);
assert.equal(copy.attrs["aria-label"], french.ui["Copy room code"]);
copy.attrs.title = "Code copied";
observers[0].callback([
  { type: "attributes", target: copy, attributeName: "title" },
]);
assert.equal(
  copy.attrs.title,
  french.ui["Code copied"],
  "a title changed later is translated by the observer",
);
const counter = element({ title: "3 Spell Counters" });
i18n.translateTree(counter);
assert.equal(
  counter.attrs.title,
  french.ui["{0} Spell Counters"].replace("{0}", "3"),
  "a title built from a template uses its {0} pattern",
);

await i18n.setLanguage("en", { remember: false });
assert.equal(
  observers.length,
  1,
  "switching to English must not create an observer",
);
assert.equal(
  observers[0].observed,
  false,
  "English should disconnect the active observer",
);
assert.equal(
  document.documentElement.dir,
  "ltr",
  "English restores left-to-right layout",
);
await i18n.setLanguage("ar", { remember: false });
assert.equal(
  document.documentElement.dir,
  "ltr",
  "The layout stays left-to-right in Arabic; only the text is RTL",
);
assert.equal(
  document.documentElement.lang,
  "ar",
  "Arabic uses the correct document language",
);
assert.equal(i18n.t("Settings"), "الإعدادات", "Arabic UI translation");
// Card names, card text and duel option strings come from the Arabic card table and must win over the UI seed.
i18n.attachContent({
  cards: [
    {
      id: 7089711,
      name: "Hane-Hane",
      desc: "FLIP: Select 1 monster on the field and return it to its owner's hand.",
      strings: ["Special Summon this card from your hand"],
    },
  ],
  tokenCards: [],
  archetypes: [],
});
assert.equal(i18n.t("Hane-Hane"), "هين-هين", "Arabic card name");
assert.equal(
  i18n.t(
    "FLIP: Select 1 monster on the field and return it to its owner's hand.",
  ),
  "قلب: استهدف وحش 1 في الملعب وأعده إلى يد مالكه.",
  "Arabic card text",
);
assert.notEqual(
  i18n.t("Special Summon this card from your hand"),
  "Special Summon this card from your hand",
  "Arabic duel option string",
);
assert.equal(i18n.t("All your pulls"), "كل سحباتك", "Arabic pack screen label");
await i18n.setLanguage("en", { remember: false });
await i18n.setLanguage("tr", { remember: false });
assert.equal(document.documentElement.lang, "tr-TR");
assert.equal(i18n.t("Online"), "Çevrimiçi");
assert.equal(i18n.foldSearch("Işık"), "isik");
// Every reachable option string and hover text has a translation in every language (tools/i18n/check_coverage.mjs).
const { execFileSync } = await import("child_process");
const coverage = execFileSync(
  process.execPath,
  [resolve(root, "tools/i18n/check_coverage.mjs")],
  { encoding: "utf8", timeout: 240000 },
);
assert.match(coverage, /i18n coverage passed/, coverage);
console.log(
  `i18n checks passed: ${langs.length} bundles, ${catalogKeys.length} catalog keys, browser/saved preference, lookups, empty suffix, observer policy, option strings, hover texts`,
);
