// 50K player survey (user, 2026-12-09: "collect the replies separately"): its answers live in their own object and CSV,
// never in the 10K survey's, and each survey only takes its own answers and closes on its own flag.
import assert from "node:assert/strict";
import worker, { SurveyAnswers } from "./worker.mjs";
import { surveyFor, COLUMNS } from "./survey.mjs";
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
const answer = (survey, over = {}) => ({
  survey,
  id: crypto.randomUUID(),
  country: "DE",
  countryName: "Germany",
  answers: { fav_character: "Yami Yugi", fav_online_mode: "Draft Duels (2v2)" },
  wish: "More mods",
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

assert.equal(surveyFor("/v1/survey-50k").object, "survey-50k");
assert.equal(surveyFor("/v1/survey-50k.csv").object, "survey-50k");
assert.equal(surveyFor("/v1/survey").object, "survey-v1");
assert.equal(surveyFor("/v1/survey-10k"), null);
// The 50K survey is open while the 10K one stays closed.
assert.equal((await post("/v1/survey-50k", answer("50k-2026"))).status, 200);
assert.equal(
  (await post("/v1/survey", answer("10k-2026"), "5.5.5.5")).status,
  410,
);
// Each route only takes its own survey's answers.
assert.equal(
  (await post("/v1/survey-50k", answer("10k-2026"), "6.6.6.6")).status,
  400,
);
assert.equal(
  (
    await post(
      "/v1/survey-50k",
      answer("50k-2026", { answers: { fav_online_mode: "Tag Duels" } }),
      "7.7.7.7",
    )
  ).status,
  200,
);
// Stored apart: only the 50K object holds rows.
assert.deepEqual([...objects.keys()].sort(), ["survey-50k", "survey-v1"]);
assert.equal(objects.get("survey-50k").ctx.storage.data.size, 2);
assert.equal(objects.get("survey-v1").ctx.storage.data.size, 0);
// Its own CSV, same columns, admin only.
const r = await csv("/v1/survey-50k.csv");
assert.equal(r.status, 200);
assert.match(r.headers.get("Content-Disposition"), /survey-50k-answers\.csv/);
const lines = (await r.text()).replace(/^﻿/, "").trim().split("\r\n");
assert.equal(lines[0], COLUMNS.join(","));
assert.equal(lines.length, 3);
assert.ok(lines.some((l) => l.includes("Draft Duels (2v2)")));
assert.equal((await csv("/v1/survey.csv")).status, 200);
assert.equal(
  (await (await csv("/v1/survey.csv")).text())
    .replace(/^﻿/, "")
    .trim()
    .split("\r\n").length,
  1,
);
assert.equal(
  (
    await worker.fetch(
      new Request("https://example/v1/survey-50k.csv"),
      env,
      ctx,
    )
  ).status,
  401,
);
// Closing it on its own flag.
env.SURVEY_50K_CLOSED = "true";
assert.equal(
  (await post("/v1/survey-50k", answer("50k-2026"), "8.8.8.8")).status,
  410,
);
console.log(
  "PASS 50K survey: own route, own object and CSV, only its own answers, closes on SURVEY_50K_CLOSED",
);
