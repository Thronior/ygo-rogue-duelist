// Randomized cards in every language (2026-11-29). Builds randomized cards with fixed seeds (tools/i18n/random_corpus.py)
// and shows them through android/web/i18n.js in every language, as the card window does.
//   runtime/ai/node.exe tests/frontend/test_i18n_random_cards_nov29.mjs
// Fails on:
//  - a clause of data/i18n/random/units.json that a language's table lacks, or whose placeholders differ;
//  - English left in a translation (Latin letters in ja/zh/ko beyond ATK/DEF/LP/LV; English function words elsewhere);
//  - any sentence of the fixed-seed cards (the first cards of the table's own corpus) left in English. When randomizer.py
//    changes its wording, this lists the new clauses: run tools/i18n/random_corpus.py and random_units.mjs, translate the
//    new clauses into data/i18n/random/<lang>.json and rebuild (tools/i18n/add_nov29_randomizer_terms.py);
//  - cards of other seeds below 98% of sentences translated in any language;
//  - a quoted card name left English when the card has an official name in that language.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android", "web");
globalThis.document = {
  documentElement: { lang: "en" },
  querySelectorAll: () => [],
  body: null,
};
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.MutationObserver = class {
  observe() {}
  disconnect() {}
};
console.debug = () => {}; // i18n.js names each clause a table lacks
globalThis.fetch = async (url) => {
  const file = path.join(WEB, url);
  return fs.existsSync(file)
    ? { ok: true, json: async () => JSON.parse(fs.readFileSync(file, "utf8")) }
    : { ok: false, status: 404 };
};
const i18n = await import(pathToFileURL(path.join(WEB, "i18n.js")).href);
const { clauses, placeholders } = await import(
  pathToFileURL(path.join(WEB, "random-text.js")).href
);
const content = JSON.parse(
  fs.readFileSync(path.join(WEB, "content.json"), "utf8"),
);
i18n.attachContent(content);

const python = process.env.PYTHON || path.join(ROOT, "python", "python.exe");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "random-i18n-"));
const sample = (count, seed) => {
  const out = path.join(tmp, `${seed}.json`);
  execFileSync(
    python,
    [
      "-B",
      path.join(ROOT, "tools/i18n/random_corpus.py"),
      String(count),
      out,
      String(seed),
    ],
    { cwd: ROOT, stdio: "pipe" },
  );
  return JSON.parse(fs.readFileSync(out, "utf8")).filter(
    (c) => !c.normal && c.desc,
  );
};
const fixed = sample(400, 20261129),
  other = sample(300, 4242);
const units = JSON.parse(
  fs.readFileSync(path.join(ROOT, "data/i18n/random/units.json"), "utf8"),
);
const realNames = new Set(content.cards.map((c) => c.name));

let failed = 0;
const fail = (msg) => {
  failed++;
  if (failed <= 400) console.log("FAIL " + msg);
};
const EN_WORDS =
  /\b(the|your|you|opponent|controls|this|that|with|from|then|and|when|monster|monsters|card|cards|destroy|target)\b/;
// Brazilian Portuguese prints "card" (official: "este card", "Card de Magia").
const EN_WORDS_PT = new RegExp(EN_WORDS.source.replace("|card|cards", ""));
const sentences = (line) => {
  const out = [];
  let cur = [];
  for (const c of clauses(line)) {
    cur.push(c);
    if (c.end) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  return out.map((s) => s.map((c) => c.text).join(" "));
};
const summary = [];
for (const [code] of i18n.LANGUAGES) {
  if (code === "en") continue;
  await i18n.setLanguage(code, { remember: false });
  i18n.keepEnglish("Once per turn: You can discard 1 card; destroy it."); // starts loading the table
  await i18n.randomTextReady();
  const table = JSON.parse(
    fs.readFileSync(path.join(WEB, `i18n/random/${code}.json`), "utf8"),
  );
  // 1. every clause, placeholders, English left
  let missing = 0;
  for (const { key } of units) {
    const v = table.units[key];
    if (v === undefined) {
      missing++;
      if (missing <= 5) fail(`${code}: no translation for "${key}"`);
      continue;
    }
    if (placeholders(v) !== placeholders(key))
      fail(`${code}: placeholders differ in "${key}" -> "${v}"`);
    const bare = v.replace(/\{[nqra]\d+\}/g, "");
    if (
      ["ja", "zh", "ko"].includes(code)
        ? /[A-Za-z]{3,}/.test(bare.replace(/\b(ATK|DEF|LP|LV|FLIP)\b/g, ""))
        : (code === "pt" ? EN_WORDS_PT : EN_WORDS).test(bare)
    )
      fail(`${code}: English left in "${key}" -> "${v}"`);
  }
  if (missing > 5)
    fail(`${code}: ${missing} clauses without a translation in all`);
  // 2. the cards as the screen shows them
  const show = (text) => {
    i18n.keepEnglish(text);
    return i18n.t(text);
  };
  let fixedLeft = 0,
    otherTotal = 0,
    otherLeft = 0,
    namesLeft = 0;
  for (const [set, cards] of [
    ["fixed", fixed],
    ["other", other],
  ]) {
    for (const c of cards) {
      const shown = show(c.desc);
      for (const line of c.desc.split("\n")) {
        for (const s of sentences(line)) {
          if (!/[A-Za-z]/.test(s)) continue;
          const left = shown.includes(s) && !s.match(/^"[^"]+"$/);
          if (set === "fixed") {
            if (left) {
              fixedLeft++;
              if (fixedLeft <= 5)
                fail(`${code}: sentence left in English: "${s}"`);
            }
          } else {
            otherTotal++;
            if (left) otherLeft++;
          }
        }
      }
      // a quoted name with an official name in this language shows that name
      if (set === "fixed")
        for (const m of c.desc.matchAll(/"([^"]+)"/g)) {
          if (
            realNames.has(m[1]) &&
            i18n.t(m[1]) !== m[1] &&
            shown.includes(`"${m[1]}"`)
          ) {
            namesLeft++;
            if (namesLeft <= 3) fail(`${code}: name "${m[1]}" left in English`);
          }
        }
    }
  }
  const share = otherTotal ? 1 - otherLeft / otherTotal : 1;
  if (share < 0.98)
    fail(
      `${code}: only ${(share * 100).toFixed(1)}% of other cards' sentences translated`,
    );
  summary.push(`${code} ${(share * 100).toFixed(1)}%`);
}
fs.rmSync(tmp, { recursive: true, force: true });
if (failed) {
  console.log(`${failed} problems`);
  process.exit(1);
}
console.log(
  `PASS: ${units.length} clauses in ${summary.length} languages; ${fixed.length} fixed-seed cards fully translated; other seeds: ${summary.join(", ")}`,
);
