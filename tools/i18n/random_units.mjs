// The clauses of randomized card texts, for their translation table (2026-11-29; android/web/src/cards/random-text.js).
//   python/python.exe -B tools/i18n/random_corpus.py 100000 <corpus.json>
//   runtime/ai/node.exe tools/i18n/random_units.mjs <corpus.json> [more corpora...]
// Writes data/i18n/random/units.json: [{key, count, example}] most used first, every clause the corpora hold (Normal
// Monsters' texts are left out: they are real cards' own texts, translated whole). A key already in units.json keeps its
// place even when no corpus has it now, so a translation is never orphaned by a smaller run.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const { clauses } = await import(
  pathToFileURL(path.join(ROOT, "android/web/src/cards/random-text.js")).href
);
const OUT = path.join(ROOT, "data/i18n/random/units.json");

const units = new Map();
for (const file of process.argv.slice(2)) {
  for (const card of JSON.parse(fs.readFileSync(file, "utf8"))) {
    if (card.normal) continue;
    for (const line of String(card.desc || "").split("\n")) {
      if (!/[A-Za-z]/.test(line)) continue;
      for (const c of clauses(line)) {
        const u = units.get(c.key);
        if (u) u.count++;
        else
          units.set(c.key, {
            key: c.key,
            count: 1,
            example: line.length > 400 ? line.slice(0, 400) + "…" : line,
          });
      }
    }
  }
}
if (fs.existsSync(OUT))
  for (const old of JSON.parse(fs.readFileSync(OUT, "utf8")))
    if (!units.has(old.key)) units.set(old.key, { ...old, count: 0 });
const list = [...units.values()].sort(
  (a, b) => b.count - a.count || a.key.localeCompare(b.key),
);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(
  OUT,
  "[\n" + list.map((u) => JSON.stringify(u)).join(",\n") + "\n]\n",
);
const total = list.reduce((s, u) => s + u.count, 0);
console.log(
  `${list.length} clauses (${total} uses) -> ${path.relative(ROOT, OUT)}`,
);
