// 50K survey results reveal with a Higher or Lower minigame (user, 2026-12-12): survey-50k.js (closed, popup and bell
// card), survey-50k-results.js/.css, survey-50k-results.json (tools/survey_50k_results_snapshot.py).
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import { playlists } from "./web/music-config.js";
import {
  ROUNDS,
  REPLIES,
  THANKS,
  RESULTS_MUSIC,
  NOT_FIRST,
  roundEntries,
  newRound,
  guess,
  advance,
  maxRight,
  takeNext,
  shuffle,
  placeColor,
} from "./web/survey-50k-results.js";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const raw = read("./web/survey-50k-results.json"),
  data = JSON.parse(raw);
// Soul Hunter is left out entirely, votes included (user, 2026-12-12: "remove soul hunter entirely from the questions and results").
assert.ok(
  !/Soul Hunter/.test(raw) &&
    has(
      read("../tools/survey_50k_results_snapshot.py"),
      "LEFT_OUT = {'Soul Hunter'}",
    ),
  "no Soul Hunter in the questions or results",
);
const content = JSON.parse(read("./web/content.json"));
const survey = read("./web/survey-50k.js"),
  module = read("./web/survey-50k-results.js"),
  css = read("./web/survey-50k-results.css");

// Closed: the form no longer opens and the results are a bundled snapshot, never fetched from a server.
assert.match(survey, /const SURVEY_50K_CLOSED=true;/);
assert.ok(
  !/fetch\([^)]*(stats|survey-50k\.csv|\/v1\/)/.test(module),
  "results are a bundled snapshot",
);
assert.ok(
  fs.existsSync(new URL("./web/survey-map.json", import.meta.url)),
  "the world map ships next to the results",
);

// The snapshot: counts only. No wish text, response IDs or times.
assert.equal(data.survey, "50k-2026");
assert.ok(!/received_utc|response_id|"wish"/.test(raw));
assert.deepEqual(Object.keys(data.wishes).sort(), ["answered", "themes"]);
for (const [key, q] of Object.entries(data.questions)) {
  assert.ok(q.counts.length, `${key} empty`);
  assert.ok(
    q.answered >= q.counts.reduce((n, [, c]) => n + c, 0),
    `${key} counts more than its answers`,
  );
  for (let i = 1; i < q.counts.length; i++)
    assert.ok(q.counts[i - 1][1] >= q.counts[i][1], `${key} not sorted`);
}
assert.ok(
  data.places.top.every(([, n]) => n >= 2),
  'places with 1 player have no count (user: "ignore countries with only 1 player")',
);
assert.ok(!data.places.top.some(([c]) => data.places.few.includes(c)));
// Draft Duels split into 1v1 and 2v2 (user).
const modes = data.questions.fav_online_mode.counts.map(([n]) => n);
assert.ok(
  modes.includes("Draft Duels (1v1)") &&
    modes.includes("Draft Duels (2v2)") &&
    !modes.includes("Draft Duels"),
);
// Every answer is a shipped character, relic or online mode, so its picture and translation resolve.
const known = new Set([
  ...content.characters.filter(Boolean).map((c) => c.name),
  ...Object.values(content.artifacts).map((a) => a[0]),
  ...modes,
]);
for (const [key, q] of Object.entries(data.questions))
  for (const [name] of q.counts)
    assert.ok(known.has(name), `${key}: unknown answer ${name}`);

// The questions in the user's order: characters (favourite, then least), opponents, normal/shadow/fused relics, places.
assert.deepEqual(
  ROUNDS.map((r) => r.id),
  [
    "fav_character",
    "least_character",
    "fav_opponent",
    "least_opponent",
    "fav_relic",
    "fav_shadow_relic",
    "fav_fused_relic",
    "places",
  ],
);

// A seeded random so every run plays the same games.
const seeded = (seed) => () =>
  ((seed =
    Math.imul(seed ^ (seed >>> 15), seed | 1) ^
    (seed + Math.imul(seed ^ (seed >>> 7), seed | 61))),
  (seed ^ (seed >>> 14)) >>> 0) / 4294967296;
// A perfect player goes through every pair: each right pick brings 2 new answers (user, 2026-12-12: "always show a new
// set of 2"), never two with the same number side by side, no answer twice, and as many right picks as pairs.
const shownShare = [];
for (const r of ROUNDS) {
  const entries = roundEntries(data, r.id);
  assert.ok(entries.length > 1, `${r.id} has too few answers`);
  for (let s = 1; s <= 5; s++) {
    const round = newRound(entries, seeded(s * 7919));
    const seen = new Set();
    let prev = null;
    while (!round.over) {
      const [a, b] = round.sides;
      assert.notEqual(
        a.count,
        b.count,
        `${r.id}: two answers with the same number`,
      );
      for (const e of [a, b]) {
        assert.ok(!seen.has(e.name), `${r.id}: ${e.name} shown twice`);
        seen.add(e.name);
      }
      if (prev)
        assert.ok(
          !prev.includes(a) && !prev.includes(b),
          `${r.id}: an answer stayed for the next pair`,
        );
      prev = [a, b];
      assert.equal(guess(round, a.count > b.count ? 0 : 1), true);
      advance(round);
    }
    assert.equal(round.missed, false);
    assert.equal(
      round.right,
      maxRight(round),
      `${r.id}: perfect play should reach maxRight`,
    );
    assert.equal(seen.size, 2 * round.pairs.length);
    assert.ok(round.pairs.length >= 1);
    if (s === 1)
      shownShare.push(`${r.id} ${round.pairs.length} pairs/${entries.length}`);
  }
}
// One wrong pick ends the question; the answer picked is the one the score sheet shows (user, 2026-12-12).
{
  const round = newRound(
      [
        { name: "a", count: 5 },
        { name: "b", count: 3 },
        { name: "c", count: 1 },
      ],
      seeded(3),
    ),
    [a, b] = round.sides,
    wrong = a.count > b.count ? 1 : 0;
  assert.equal(guess(round, wrong), false);
  assert.ok(round.over && round.missed);
  assert.equal(round.right, 0);
  assert.equal(round.lost, round.sides[wrong]);
}
// Places have their own outlines (tools/survey_quiz_shapes.py): every place in the question, outlines only, small.
{
  const raw2 = read("./web/survey-50k-shapes.json"),
    own = JSON.parse(raw2).shapes;
  for (const [code] of data.places.top) {
    const o = own[code];
    assert.ok(o, `no outline for ${code}`);
    assert.ok(o[0] > 0 && o[1] > 0 && Math.max(o[0], o[1]) <= 160, code);
    assert.match(
      o[2],
      /^(m-?\d+[ -]-?\d+l[-\d ]+z)+$/,
      `${code}: relative whole-number outline`,
    );
  }
  assert.ok(
    raw2.length < 80 * 1024,
    `outlines file is ${Math.round(raw2.length / 1024)} KB`,
  );
}
// Ties wait in the queue for a later pair; all-equal answers make an empty question.
{
  const q = [
    { name: "x", count: 4 },
    { name: "y", count: 9 },
  ];
  assert.equal(takeNext(q, { count: 4 }).name, "y");
  assert.equal(q.length, 1);
}
assert.equal(
  newRound([
    { name: "a", count: 2 },
    { name: "b", count: 2 },
  ]).over,
  true,
);
// No question opens with Kaiba or Yugi (user, 2026-12-12), over many shuffles; they still come up later.
for (const r of ROUNDS) {
  const entries = roundEntries(data, r.id);
  for (let s = 1; s <= 300; s++) {
    const round = newRound(entries, seeded(s * 104729));
    assert.ok(
      round.sides.every((e) => !NOT_FIRST.has(e.name)),
      `${r.id} opened with ${round.sides.map((e) => e.name)}`,
    );
    assert.ok(round.sides[0].count !== round.sides[1].count);
  }
}
assert.deepEqual(
  [...NOT_FIRST],
  ["Seto Kaiba", "Yami Yugi"],
  "only the two with far more votes",
);
assert.ok(
  ["Seto Kaiba", "Yami Yugi"].every((n) =>
    roundEntries(data, "fav_character").some((e) => e.name === n),
  ),
  "they are still in the question",
);
assert.equal(
  maxRight(
    newRound(
      [
        { name: "a", count: 5 },
        { name: "b", count: 5 },
        { name: "c", count: 1 },
      ],
      seeded(4),
    ),
  ),
  1,
);
assert.equal(new Set(shuffle([1, 2, 3, 4, 5], seeded(9))).size, 5);

// The 6 most asked-for things, each with a reply slot for my own words.
assert.equal(data.wishes.themes.length, 6);
const labels = data.wishes.themes.map(([l]) => l);
assert.ok(
  labels.every((l) => l in REPLIES),
  `a theme has no reply slot: ${labels.filter((l) => !(l in REPLIES))}`,
);
for (let i = 1; i < 6; i++)
  assert.ok(data.wishes.themes[i - 1][1] >= data.wishes.themes[i][1]);
const themesPy = read("../tools/survey_report.py");
for (const l of labels)
  assert.ok(
    themesPy.includes(JSON.stringify(l).slice(1, -1)) || themesPy.includes(l),
    `${l} is not a WISH_THEMES label`,
  );
// My replies are filled in (user, 2026-12-12), and the page opens with the community thank-you.
assert.deepEqual(
  Object.entries(REPLIES)
    .filter(([, v]) => !v)
    .map(([k]) => k),
  [],
  "every suggestion has my reply",
);
assert.ok(
  THANKS && module.indexOf("svr-thanks") < module.indexOf("${suggestions()}"),
  "the thank-you comes before the suggestions",
);
// Shares of the wishes written, not of all players (user: "like 40% or so of wishes being about adding GX").
assert.ok(
  /pct\(n,w\.answered\)/.test(module),
  "suggestion shares are out of the wishes",
);
assert.ok(data.wishes.answered > 0 && data.wishes.answered <= data.players);

// Music, map colours, and no yellow or gold in the new UI (user, 2026-11-30).
assert.ok(playlists[RESULTS_MUSIC], "the results track is a playlist");
assert.equal(placeColor(0), "rgb(255,255,255)");
assert.ok(
  !/#ffe08c|#ffd700|gold|255,\s*224,\s*140/i.test(css + module),
  "no yellow or gold in the results UI",
);

// Every new line of text is translated in all 10 languages.
const TEXT = [
  THANKS,
  "Join the Discord",
  ...Object.values(REPLIES),
  "The 6 things players asked for most, out of {0} wishes",
  "Results minigame",
  "Skip to results",
  "The results are in!",
  "Thank you to all 50K+ players!",
  "Higher or Lower",
  "Most popular suggestions",
  "My reply",
  "Reply coming soon",
  "Skip this question",
  "See your score",
  "See results",
  "Wrong!",
  "You sorted them all!",
  "50K player survey results",
  "Right picks",
  ...ROUNDS.flatMap((r) => [r.title, r.ask]),
  ...labels,
  "See who won what, then test yourself in a game of Higher or Lower.",
];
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
  const table = JSON.parse(read(`../data/i18n/ui/${lang}.json`));
  const gaps = TEXT.filter((s) => !table[s]);
  assert.deepEqual(gaps, [], `${lang} misses translations`);
}
console.log("  pairs per question (seed 1): " + shownShare.join(", "));
console.log(
  "PASS 50K survey results: closed, snapshot counts only, Higher or Lower rules (a new pair after each right pick, 5 seeded perfect games per question), 6 suggestions with reply slots, 10 languages",
);
