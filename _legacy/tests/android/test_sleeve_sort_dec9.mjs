// Card sleeve sorts (user, 2026-12-09): Default keeps today's file order, and every other sort orders the Cosmetics
// picker as intended (android/web/sleeve-sort.js, data from tools/sleeve_sort_table.py).
// node android/test_sleeve_sort_dec9.mjs
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
const root = fileURLToPath(new URL("../", import.meta.url)),
  json = (p) => JSON.parse(fs.readFileSync(root + p, "utf8").replace(/^﻿/, ""));
// A localStorage stand-in before the module reads it.
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
};
const { SLEEVE_SORTS, sortSleeves, savedSleeveSort, saveSleeveSort } =
  await import("./web/sleeve-sort.js");
const { allSleeves, sleeveName } = await import("./web/sleeves.js");
let checks = 0;
const ok = (v, why) => {
  assert(v, why);
  checks++;
};

// The table as the build writes it (fresh from the generator, so the test does not depend on a rebuilt content.json).
const python = ["python/python.exe", "python"].find((p) => {
  try {
    execFileSync(
      p === "python" ? p : root + p,
      ["-c", 'import sys;sys.path.insert(0,"game");import PIL'],
      { stdio: "ignore" },
    );
    return true;
  } catch {
    return false;
  }
});
assert(python, "a Python with Pillow is needed");
const table = JSON.parse(
  execFileSync(
    python === "python" ? python : root + python,
    [root + "tools/sleeve_sort_table.py", "--json"],
    { cwd: root, encoding: "utf8", maxBuffer: 1 << 24 },
  ),
);
const meta = json("android/web/content.json");
const sleeves = json("data/card-sleeves.json").sleeves;
const content = {
  characters: meta.characters,
  playable: meta.playable,
  cardSleeves: sleeves.map((s) => ({
    id: s.id,
    art: s.art,
    text: s.text,
    ...(s.tier ? { tier: s.tier } : {}),
  })),
  sleeveSort: table,
};
const keys = allSleeves(content),
  name = (k) => sleeveName(content, k),
  data = (k) => table[String(k)];
const col = new Intl.Collator(undefined, {
    sensitivity: "base",
    numeric: true,
  }),
  cmp = (a, b) => col.compare(a || "", b || "");
const index = new Map(keys.map((k, i) => [k, i]));
const sort = (mode) => sortSleeves(content, keys, mode, { name });
const nondecreasing = (list, f, why) => {
  for (let i = 1; i < list.length; i++)
    ok(
      f(list[i - 1], list[i]) <= 0,
      `${why}: ${list[i - 1]} before ${list[i]}`,
    );
};
// Within equal sort values, the file order stays.
const stable = (list, same, why) => {
  for (let i = 1; i < list.length; i++)
    if (same(list[i - 1], list[i]))
      ok(
        index.get(list[i - 1]) < index.get(list[i]),
        `${why} keeps file order: ${list[i - 1]}, ${list[i]}`,
      );
};

ok(Object.keys(table).length === keys.length, "every sleeve has sort data");
ok(
  keys.every((k) => data(k)),
  "no sleeve is missing from the table",
);
ok(
  SLEEVE_SORTS[0] === "Default" && SLEEVE_SORTS.length === 9,
  "nine sorts, Default first",
);

// Default: exactly today's order (duelists, then the card sleeves in file order), also for an unknown value.
assert.deepEqual(sort("Default"), keys);
checks++;
assert.deepEqual(sort("nonsense"), keys);
checks++;
assert.deepEqual(sortSleeves(content, keys, undefined), keys);
checks++;
ok(
  sort("Default") !== keys,
  "a copy, the file order list is never reordered in place",
);
// "Unlocked first" over Default is the old split (mobile.js sleeveSetting).
const open = new Set(keys.filter((k, i) => i % 3 === 0)),
  split = (list) => [
    ...list.filter((k) => open.has(k)),
    ...list.filter((k) => !open.has(k)),
  ];
assert.deepEqual(split(sort("Default")), [
  ...keys.filter((k) => open.has(k)),
  ...keys.filter((k) => !open.has(k)),
]);
checks++;

// Every sort is a permutation of the keys.
for (const mode of SLEEVE_SORTS) {
  const list = sort(mode);
  ok(
    list.length === keys.length &&
      new Set(list).size === keys.length &&
      list.every((k) => index.has(k)),
    `${mode} keeps every sleeve once`,
  );
}

// Monster: monsters, then Spells, then Traps, then designs with no card; monsters grouped by archetype or card.
{
  const list = sort("Monster"),
    KIND = { m: 0, s: 1, t: 2 },
    kind = (k) => (data(k).k in KIND ? KIND[data(k).k] : 3);
  nondecreasing(list, (a, b) => kind(a) - kind(b), "Monster: card kinds");
  const cards = list.filter((k) => kind(k) < 3),
    group = (k) => data(k).g || data(k).n;
  nondecreasing(
    cards,
    (a, b) => kind(a) - kind(b) || cmp(group(a), group(b)),
    "Monster: groups",
  );
  stable(
    list.filter((k) => kind(k) === 3),
    () => true,
    "Monster: designs",
  );
  const be = list
    .map((k, i) => [k, i])
    .filter(([k]) => group(k) === "Blue-Eyes")
    .map(([, i]) => i);
  ok(
    be.length >= 3 && be.at(-1) - be[0] === be.length - 1,
    "Blue-Eyes sleeves sit together",
  );
  ok(
    list.indexOf(1) >= be[0] && list.indexOf(1) <= be.at(-1),
    "Seto Kaiba's duelist sleeve (Blue-Eyes art) sits with them",
  );
  ok(
    kind(list.at(-1)) === 3 &&
      list.indexOf("rogue-duelist") > list.indexOf("heavy-storm"),
    "designs come last",
  );
}

// Monster Type: monsters by Type, every Dragon together.
{
  const list = sort("Monster Type"),
    mons = list.filter((k) => data(k).k === "m");
  nondecreasing(
    mons,
    (a, b) => cmp(data(a).r, data(b).r),
    "Monster Type: Types",
  );
  const dragons = list
    .map((k, i) => [k, i])
    .filter(([k]) => data(k).r === "Dragon")
    .map(([, i]) => i);
  ok(
    dragons.length > 10 && dragons.at(-1) - dragons[0] === dragons.length - 1,
    "Dragons sit together",
  );
  ok(
    list.indexOf(mons.at(-1)) <
      list.indexOf(list.find((k) => data(k).k === "s")),
    "Spells after the monsters",
  );
}

// Design: Rogue Duelist designs, duelist portraits, foil, card backs, other art, card art; file order inside.
{
  const list = sort("Design");
  nondecreasing(list, (a, b) => data(a).d - data(b).d, "Design: groups");
  stable(list, (a, b) => data(a).d === data(b).d, "Design");
  ok(list[0] === "rogue-duelist", "the Rogue Duelist design leads");
  ok(
    list
      .slice(7, 7 + content.playable.length)
      .every((k) => typeof k === "number"),
    "then the duelist portraits",
  );
  ok(
    [
      "dark-magician-knight",
      "blue-eyes-shining-dragon",
      "dragon-master-knight",
      "rainbow",
      "solid-gold",
    ].every((k) => data(k).d === 2),
    "foil frames together",
  );
}

// Color: round the wheel from red, then grey/black/white from light to dark.
{
  const list = sort("Color"),
    wheel = (h) => (h + 15) % 360,
    hued = list.filter((k) => data(k).h >= 0),
    grey = list.filter((k) => data(k).h < 0);
  ok(grey.length > 0 && hued.length > 200, "both coloured and grey sleeves");
  assert.deepEqual(list, [...hued, ...grey]);
  checks++;
  nondecreasing(
    hued,
    (a, b) => wheel(data(a).h) - wheel(data(b).h),
    "Color: hue",
  );
  nondecreasing(grey, (a, b) => data(b).l - data(a).l, "Color: grey lightness");
  ok(
    list.indexOf("rogue-duelist-red") < list.indexOf("manga-back-blue"),
    "red before blue",
  );
  ok(grey.includes("manga-back-grey"), "the grey Manga Back has no hue");
}

// Name: A-Z by the shown name; alternate arts of one card keep file order.
{
  const list = sort("Name");
  nondecreasing(list, (a, b) => cmp(name(a), name(b)), "Name");
  stable(list, (a, b) => cmp(name(a), name(b)) === 0, "Name");
  const dm = list.filter((k) => name(k) === "Dark Magician");
  ok(dm.length >= 2, "several Dark Magician sleeves");
  // The translation decides: a name that translates to "Aaa" comes first.
  const tr = (s) => (s === "Zombie Warrior" ? "Aaa" : s);
  if (keys.some((k) => name(k) === "Zombie Warrior"))
    ok(
      name(sortSleeves(content, keys, "Name", { name, text: tr })[0]) ===
        "Zombie Warrior",
      "Name follows the translated text",
    );
}

// Newest: latest date first; one batch keeps file order.
{
  const list = sort("Newest"),
    date = (k) => data(k).a;
  nondecreasing(
    list,
    (a, b) => (date(a) < date(b) ? 1 : date(a) > date(b) ? -1 : 0),
    "Newest",
  );
  stable(list, (a, b) => date(a) === date(b), "Newest");
  const latest = Object.values(table)
    .map((r) => r.a)
    .sort()
    .at(-1);
  ok(date(list[0]) === latest, "the newest batch leads");
  ok(
    date(list.at(-1)) ===
      Object.values(table)
        .map((r) => r.a)
        .sort()[0],
    "the first sleeves come last",
  );
}

// How to unlock: from the start, duelists, feats, runs, secrets, opponents (by duelist), bosses, lifetime, Shadow Betting.
{
  const list = sort("How to unlock"),
    u = (k) => data(k).u;
  nondecreasing(list, (a, b) => u(a) - u(b), "How to unlock: groups");
  ok(
    list.slice(0, 7).every((k) => data(k).u === 0) &&
      list[0] === "rogue-duelist",
    "unlocked-from-start sleeves lead",
  );
  const opp = list.filter((k) => u(k) === 7);
  nondecreasing(
    opp,
    (a, b) =>
      cmp(data(a).p, data(b).p) || (data(a).um || 0) - (data(b).um || 0),
    "opponents by duelist, then count",
  );
  const boss = list.filter((k) => u(k) === 8);
  nondecreasing(
    boss,
    (a, b) => (data(a).um || 0) - (data(b).um || 0),
    "bosses: first boss, then counts",
  );
  ok(list.at(-1) === "solid-gold", "Shadow Betting last");
}

// Duelist: grouped by duelist, the duelist's own portrait first; sleeves with no duelist last in file order.
{
  const list = sort("Duelist"),
    p = (k) => data(k).p,
    withP = list.filter(p),
    without = list.filter((k) => !p(k));
  assert.deepEqual(list, [...withP, ...without]);
  checks++;
  nondecreasing(withP, (a, b) => cmp(p(a), p(b)), "Duelist: names");
  stable(without, () => true, "Duelist: no duelist");
  const kaiba = withP.filter((k) => p(k) === "Seto Kaiba");
  ok(
    kaiba[0] === 1 && kaiba.length > 1,
    "Seto Kaiba's portrait leads his group",
  );
  for (let i = 1; i < withP.length; i++)
    if (typeof withP[i] === "number")
      ok(
        p(withP[i - 1]) !== p(withP[i]),
        `portrait ${withP[i]} leads its group`,
      );
}

// A sleeve without data (a mod's) goes last for data sorts; Name still places it.
{
  const mod = {
      ...content,
      cardSleeves: [
        ...content.cardSleeves,
        { id: "aaa-mod-sleeve", art: "Aardvark" },
      ],
    },
    mkeys = allSleeves(mod);
  for (const mode of [
    "Monster",
    "Monster Type",
    "Design",
    "Color",
    "Newest",
    "How to unlock",
    "Duelist",
  ])
    ok(
      sortSleeves(mod, mkeys, mode, { name: (k) => sleeveName(mod, k) }).at(
        -1,
      ) === "aaa-mod-sleeve",
      `${mode}: a sleeve without data goes last`,
    );
  ok(
    sortSleeves(mod, mkeys, "Name", { name: (k) => sleeveName(mod, k) })[0] ===
      "aaa-mod-sleeve",
    "Name sorts it with the rest",
  );
  assert.deepEqual(
    sortSleeves({ ...mod, sleeveSort: undefined }, mkeys, "Color"),
    mkeys,
  );
  checks++;
}

// Kept per device; a bad or missing value is Default, and a storage error never throws.
ok(savedSleeveSort() === "Default", "Default before any choice");
saveSleeveSort("Color");
ok(
  savedSleeveSort() === "Color" && store.get("ygo-sleeve-sort") === "Color",
  "the choice is kept",
);
saveSleeveSort("bogus");
ok(savedSleeveSort() === "Color", "an unknown value is not saved");
store.set("ygo-sleeve-sort", "bogus");
ok(savedSleeveSort() === "Default", "an unknown saved value reads as Default");
globalThis.localStorage = {
  getItem() {
    throw Error("blocked");
  },
  setItem() {
    throw Error("blocked");
  },
};
ok(savedSleeveSort() === "Default", "blocked storage reads as Default");
saveSleeveSort("Name");
checks++;

// Cheap enough for a low-end phone: 300 sleeves sort well under a frame.
{
  const t = performance.now();
  for (let i = 0; i < 20; i++) for (const mode of SLEEVE_SORTS) sort(mode);
  const each = (performance.now() - t) / 20 / SLEEVE_SORTS.length;
  ok(each < 16, `a sort takes ${each.toFixed(2)} ms`);
}

console.log(`sleeve sort: ${checks} checks passed`);
