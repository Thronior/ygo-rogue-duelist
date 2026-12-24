// 150K player + Christmas poll (user, 2026-12-24): its own route, object and CSV next to the closed 50K survey, its
// extra picks, and the Christmas wish shadow relic (name, effects and card picture) kept in its own columns.
import assert from "node:assert/strict";
import worker, { SurveyAnswers } from "./worker.mjs";
import { surveyFor, columnsOf, POLL_150K_ANSWERS } from "./survey.mjs";
const objects = new Map();
const storageFor = () => {
  const data = new Map();
  return {
    data,
    get: async (k) => structuredClone(data.get(k)),
    put: async (k, v) => {
      data.set(k, structuredClone(v));
    },
    list: async ({ prefix, startAfter, limit }) =>
      new Map(
        [...data]
          .filter(
            ([k]) => k.startsWith(prefix) && (!startAfter || k > startAfter),
          )
          .sort(([a], [b]) => a.localeCompare(b))
          .slice(0, limit),
      ),
  };
};
const env = {
  SURVEY_ADMIN_TOKEN: "test-token-0123456789",
  SURVEY_CLOSED: "true",
  SURVEY_50K_CLOSED: "true",
};
env.SURVEY = {
  idFromName: (name) => name,
  get: (name) => {
    if (!objects.has(name))
      objects.set(name, new SurveyAnswers({ storage: storageFor() }, env));
    return objects.get(name);
  },
};
const ctx = { waitUntil() {} };
const relic = {
  relic_name: "Naughty or Nice",
  relic_positive: "Draw 1 extra card each turn.",
  relic_negative: "=Lose 500 LP each Standby Phase.",
  relic_card: "62340868",
  relic_card_name: "Pot of Greed",
};
const answer = (over = {}) => ({
  survey: "150k-2026",
  id: crypto.randomUUID(),
  country: "FR",
  countryName: "France",
  answers: {
    fav_character: "Seto Kaiba",
    fav_loadout: "Yami Yugi: Fusion Master",
    fav_curse: "Blindfold",
    fav_sleeve: "Dark Magician (2)",
    fav_pack: "Metal Raiders",
  },
  ...relic,
  ...over,
});
const post = (route, body, ip = "1.2.3.4") =>
  worker.fetch(
    new Request("https://example" + route, {
      method: "POST",
      headers: { "CF-Connecting-IP": ip },
      body: JSON.stringify(body),
    }),
    env,
    ctx,
  );
const csv = (route) =>
  worker.fetch(
    new Request("https://example" + route, {
      headers: { Authorization: "Bearer " + env.SURVEY_ADMIN_TOKEN },
    }),
    env,
    ctx,
  );
const route = "/v1/survey-150k";
assert.equal(surveyFor(route).object, "survey-150k");
assert.equal(surveyFor(route + ".csv").object, "survey-150k");
// Open while the 50K survey stays closed.
assert.equal((await post(route, answer())).status, 200);
assert.equal(
  (await post("/v1/survey-50k", { ...answer(), survey: "50k-2026" }, "2.2.2.2"))
    .status,
  410,
);
// Only its own answers: another survey's id, an unknown question, a 50K-style wish or a card that is no passcode.
for (const [bad, ip] of [
  [answer({ survey: "50k-2026" }), "3.3.3.1"],
  [answer({ answers: { fav_dragon: "x" } }), "3.3.3.2"],
  [answer({ wish: "More mods" }), "3.3.3.3"],
  [answer({ relic_card: "../x" }), "3.3.3.4"],
  [answer({ relic_positive: 5 }), "3.3.3.5"],
])
  assert.equal((await post(route, bad, ip)).status, 400);
// No wish relic is fine (the step can be skipped).
const skipped = answer();
for (const key of Object.keys(relic)) delete skipped[key];
assert.equal((await post(route, skipped, "4.4.4.4")).status, 200);
// The same response id twice is stored once.
const twice = answer();
assert.equal((await post(route, twice, "5.5.5.5")).status, 200);
assert.equal((await post(route, twice, "5.5.5.5")).status, 200);
assert.equal(objects.get("survey-150k").ctx.storage.data.size, 3);
// Its own CSV with the extra picks and the wish relic's columns; formula-like text is defused.
const r = await csv(route + ".csv");
assert.equal(r.status, 200);
assert.match(r.headers.get("Content-Disposition"), /survey-150k-answers\.csv/);
const lines = (await r.text())
  .replace(/^\ufeff/, "")
  .trim()
  .split("\r\n");
const columns = columnsOf(surveyFor(route));
assert.equal(lines[0], columns.join(","));
for (const key of [...POLL_150K_ANSWERS, ...Object.keys(relic)])
  assert.ok(columns.includes(key), key);
assert.ok(!columns.includes("wish"));
assert.equal(lines.length, 4);
assert.ok(
  lines.some((l) => l.includes("Naughty or Nice") && l.includes("62340868")),
);
assert.ok(lines.some((l) => l.includes("'=Lose 500 LP")));
assert.ok(lines.some((l) => l.includes("Yami Yugi: Fusion Master")));
assert.equal(
  (
    await worker.fetch(
      new Request("https://example" + route + ".csv"),
      env,
      ctx,
    )
  ).status,
  401,
);
// Closing it on its own flag.
env.SURVEY_150K_CLOSED = "true";
assert.equal((await post(route, answer(), "8.8.8.8")).status, 410);
console.log(
  "PASS 150K poll: own route, object and CSV, extra picks, wish relic columns, closes on SURVEY_150K_CLOSED",
);
