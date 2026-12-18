import fs from "node:fs";
import assert from "node:assert/strict";
import { MobileDuel } from "./web/duel.js";
const json = (n) => JSON.parse(fs.readFileSync(new URL(n, import.meta.url)));
const meta = json("./web/content.json"),
  e = await new MobileDuel(meta.cards).init([
    json("./web/engine-data.json"),
    json("./web/scripts.json"),
  ]);
const index = json("../data/decks/index.json"),
  failures = [];
let decisions = 0,
  finished = 0;
const deck = (name) => {
  const r = { main: [], extra: [] };
  let part = "main";
  for (const l of fs
    .readFileSync(
      new URL("../data/decks/" + name + ".ydk", import.meta.url),
      "utf8",
    )
    .split(/\r?\n/)) {
    if (l === "#extra") part = "extra";
    else if (l === "!side") part = "side";
    else if (/^\d+$/.test(l) && r[part]) r[part].push(+l);
  }
  return r;
};
const own = deck("seto-kaiba-tier-2");
for (const name of Object.values(index)) {
  try {
    const d = deck(name);
    let s = e.start(own.main, d.main, 8000, 4000, 5, 19, own.extra, d.extra);
    for (let n = 0; n < 220 && !s.finished; n++) {
      s = e.respond(e.auto());
      decisions++;
    }
    if (s.finished) finished++;
    if (e.errors.length) throw Error(e.errors.join("\n"));
    console.log("PASS", name, s.finished ? "finished" : "220 legal decisions");
  } catch (err) {
    failures.push({ name, error: String(err), pending: e.pending });
    console.log("FAIL", name, String(err));
  } finally {
    e.destroy();
  }
}
fs.writeFileSync(
  new URL("../temp/scenario-results.json", import.meta.url),
  JSON.stringify(
    { decks: Object.keys(index).length, decisions, finished, failures },
    (_, v) => (typeof v === "bigint" ? String(v) : v),
    2,
  ),
);
console.log(JSON.stringify({ decisions, finished, failures: failures.length }));
assert.equal(
  failures.length,
  0,
  "Scenario failures; see temp/scenario-results.json",
);
