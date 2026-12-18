// Dec 10 player review, UI area. Usage: runtime/ai/node.exe android/test_ui_dec10.mjs
// Ekkoz (Discord Dec 10, #bugs-and-glitches)  Draft relic offer showed "ritual_archive" on a broken picture: the rooms
//             Worker (deployed before the clients) offered the Dec 9 relics to rooms of 0.2.55 clients. Relics new since
//             a release carry after:<version> in draft-relics.json and are offered only to newer rooms; every relic the
//             Draft can offer has a name and artwork in the client content.
// Sigma (Discord Dec 10, #feedback)  card search filters by card type (Field Spell, Quick-Play, Continuous, Effect or
//             Normal Monsters only, ...).
// 5a614d72 (flag Dec 10, 0.2.55 phone)  shop: holding a card or relic no longer showed its info.
// Nori (Discord Dec 10, #Glossary)  Mystical Space Typhoon sat in the "Toon monsters" shop category: the category holds
//             Toon cards and their own support only, and is called "Toon cards" (8 languages + Arabic).
import { has, squash } from "../tools/source-text.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const here = path.dirname(fileURLToPath(import.meta.url)),
  web = path.join(here, "web"),
  root = path.join(here, "..");
const json = (p) =>
  JSON.parse(fs.readFileSync(path.join(root, p), "utf8").replace(/^﻿/, ""));
const content = json("android/web/content.json");
let checks = 0;
const ok = (v, m) => {
  assert.ok(v, m);
  checks++;
};
const version = (s) => String(s).split(".").map(Number),
  newer = (a, b) => {
    const x = version(a),
      y = version(b);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
    return false;
  };

// Ekkoz: Draft relics.
{
  const relics = json("multiplayer/cloudflare/draft-relics.json"),
    current = fs.readFileSync(path.join(root, "VERSION"), "utf8").trim();
  for (const r of relics) {
    const name = content.artifacts[r.key]?.[0],
      art = content.artifactInfo[r.key]?.art;
    ok(name && name !== r.key, `${r.key}: has a name in content.json`);
    ok(
      art != null &&
        (fs.existsSync(path.join(web, "assets/relics", art + ".jpg")) ||
          fs.existsSync(path.join(web, "assets/relics", String(art)))),
      `${r.key}: artwork file`,
    );
    if (r.after)
      ok(
        /^\d+\.\d+\.\d+$/.test(r.after) && !newer(r.after, current),
        `${r.key}: after ${r.after} is a released version`,
      );
  }
  const dec9 = [
    "ritual_archive",
    "silent_rite",
    "divine_knowledge",
    "blessing_of_mars",
  ];
  for (const k of dec9)
    ok(
      relics.find((r) => r.key === k)?.after === "0.2.55",
      `${k} is new since 0.2.55`,
    );
  const { draftOffer, draftRelicsFor, newerVersion, DRAFT_RELICS } =
    await import("../multiplayer/cloudflare/draft-pool.mjs");
  ok(
    !draftRelicsFor("0.2.55").includes("ritual_archive"),
    "a 0.2.55 room is never offered Ritual Archive",
  );
  ok(
    draftRelicsFor("0.2.56").includes("ritual_archive") &&
      draftRelicsFor("0.2.57").includes("ritual_archive"),
    "0.2.56+ rooms are",
  );
  ok(
    draftRelicsFor(null).every((k) => !relics.find((r) => r.key === k).after) &&
      draftRelicsFor(null).length > 100,
    "a room without a version gets only the old relics",
  );
  ok(
    newerVersion("0.2.10", "0.2.9") &&
      !newerVersion("0.2.9", "0.2.10") &&
      !newerVersion("0.2.56", "0.2.56") &&
      newerVersion("0.3.0", "0.2.99"),
    "versions compare by number",
  );
  const old = new Set(draftRelicsFor("0.2.55"));
  for (let i = 0; i < 300; i++)
    ok(
      draftOffer(Math.random, { version: "0.2.55", count: 5 }).relics.every(
        (k) => old.has(k),
      ),
      "0.2.55 offer",
    );
  ok(
    draftOffer(Math.random).relics.every((k) => DRAFT_RELICS.includes(k)),
    "no version: every Draft relic stays possible",
  );
  const collector = fs.readFileSync(
    path.join(root, "multiplayer/cloudflare/collector.mjs"),
    "utf8",
  );
  ok(
    /offer:draftOffer\(undefined,\{version:room\.version\?\?null,/.test(
      collector,
    ),
    "the room passes its version to the offer",
  );
  const generator = fs.readFileSync(
    path.join(root, "tools/generate_collector_catalog.py"),
    "utf8",
  );
  ok(
    /after=old\.get\(row\['key'\]\)/.test(squash(generator)) &&
      /Draft relics without a name or artwork/.test(generator),
    "the release build keeps after and refuses relics without name or art",
  );
}

// Sigma: card type filter.
{
  const { CARD_KINDS, isCardKind, searches, matchesSearch, searchButton } =
    await import("./web/card-search.js");
  const byName = new Map(content.cards.map((c) => [c.name, c])),
    card = (n) => {
      const c = byName.get(n);
      assert.ok(c, n);
      return c;
    };
  const expect = {
    "Mystical Space Typhoon": ["spell", "quick-play-spell"],
    Sogen: ["spell", "field-spell"],
    "Dark Magician": ["monster", "normal-monster"],
    "Man-Eater Bug": ["monster", "effect-monster"],
    "Thousand Dragon": ["monster", "fusion-monster"],
    "Black Luster Soldier": ["monster", "ritual-monster"],
    "Black Luster Ritual": ["spell", "ritual-spell"],
    "Pot of Greed": ["spell", "normal-spell"],
    "Axe of Despair": ["spell", "equip-spell"],
    "Swords of Revealing Light": ["spell", "normal-spell"],
    "Messenger of Peace": ["spell", "continuous-spell"],
    "Trap Hole": ["trap", "normal-trap"],
    "Magic Jammer": ["trap", "counter-trap"],
    "Call of the Haunted": ["trap", "continuous-trap"],
  };
  for (const [name, kinds] of Object.entries(expect)) {
    const got = CARD_KINDS.map(([v]) => v).filter((v) =>
      isCardKind(card(name), v),
    );
    assert.deepEqual(got, kinds, name);
    checks++;
  }
  searches.dec10 = { effects: [], kind: "field-spell" };
  const fields = content.cards.filter((c) => matchesSearch(c, "dec10"));
  ok(
    fields.length > 5 &&
      fields.every((c) => (c.data.type & 0x80002) === 0x80002),
    "Field Spell filter keeps Field Spells only",
  );
  ok(
    /1 filters active/.test(searchButton("dec10")),
    "the type filter counts as an active filter",
  );
  searches.dec10 = { effects: [], kind: "effect-monster" };
  ok(
    content.cards
      .filter((c) => matchesSearch(c, "dec10"))
      .every((c) => c.data.type & 0x20 && !(c.data.type & 0xc0)),
    "Effect Monster: Main Deck effect monsters only",
  );
  const src = fs.readFileSync(path.join(web, "card-search.js"), "utf8");
  // c380b1d1 (Dec 15): Reset also clears the new ATK/DEF range fields (...STAT_FIELDS) after 'level'.
  ok(
    /<select name="kind" title="Card type"/.test(src) &&
      /\['q','kind','race','attribute','level'(\]|,\.\.\.STAT_FIELDS)/.test(
        src,
      ),
    "the search window shows the Card type list and Reset clears it",
  );
  const L = ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar"],
    tables = Object.fromEntries(
      L.map((l) => [l, json(`data/i18n/ui/${l}.json`)]),
    );
  for (const label of ["Card type", ...CARD_KINDS.map(([, l]) => l)])
    for (const l of L) ok(tables[l][label], `${l}: ${label}`);
}

// Nori: the Toon shop category.
{
  const python = fs.existsSync(path.join(root, "python/python.exe"))
    ? path.join(root, "python/python.exe")
    : "python";
  const out = JSON.parse(
    execFileSync(
      python,
      [
        "-B",
        "-c",
        "import sys;sys.path.insert(0,'game');import json,shop_rewards as s,campaign as g\nby={c['id']:c for c in g.CARDS}\nprint(json.dumps({'label':s.LABELS['toon'],'cards':[by[i]['name'] for i in s.category_cards('toon')]}))",
      ],
      { cwd: root, encoding: "utf8", maxBuffer: 1 << 24 },
    )
      .trim()
      .split("\n")
      .at(-1),
  );
  ok(out.label === "Toon cards", "label");
  for (const n of [
    "Mystical Space Typhoon",
    "Heavy Storm",
    "Jinzo",
    "Royal Decree",
    "Solemn Judgment",
  ])
    ok(!out.cards.includes(n), `${n} is not a Toon card`);
  for (const n of [
    "Toon World",
    "Toon Summoned Skull",
    "Comic Hand",
    "Toon Table of Contents",
  ])
    ok(out.cards.includes(n), `${n} stays`);
  for (const l of ["de", "es", "fr", "it", "pt", "ja", "ko", "zh", "ar"])
    ok(json(`data/i18n/ui/${l}.json`)["Toon cards"], `${l}: Toon cards`);
}
// flag 5a614d72: holding a shop card or relic on a phone opens its info, also when the device's own touch-and-hold fires
// contextmenu + pointercancel before the game's 500 ms timer.
{
  const { installShopGestures } = await import("./web/shop-gestures.js");
  const make = () => {
    const L = {},
      calls = { tap: [], hold: [] };
    const root = { addEventListener: (t, f) => (L[t] ||= []).push(f) };
    installShopGestures(root, {
      tap: (i) => calls.tap.push(i),
      hold: (i) => calls.hold.push(i),
    });
    const el = {
      dataset: { shopItem: "3" },
      isConnected: true,
      closest: (sel) => (sel.startsWith("[data-shop-item]") ? el : null),
    };
    const fire = (type, extra = {}) => {
      const e = {
        type,
        target: el,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        clientX: 50,
        clientY: 50,
        detail: 1,
        preventDefault() {
          this.prevented = true;
        },
        stopImmediatePropagation() {},
        ...extra,
      };
      for (const f of L[type] || []) f(e);
      return e;
    };
    return { calls, fire };
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  {
    const { calls, fire } = make();
    fire("pointerdown");
    await wait(100);
    ok(fire("contextmenu", { button: 2 }).prevented, "no system menu");
    fire("pointercancel");
    await wait(550);
    assert.deepEqual(calls, { tap: [], hold: [3] });
    checks++;
  }
  {
    const { calls, fire } = make();
    fire("pointerdown");
    await wait(100);
    fire("contextmenu", { pointerType: undefined, button: 0 });
    fire("pointercancel");
    await wait(550);
    assert.deepEqual(calls.hold, [3], "old WebView contextmenu (MouseEvent)");
    checks++;
  }
  {
    const { calls, fire } = make();
    fire("pointerdown");
    await wait(560);
    fire("contextmenu");
    fire("pointerup");
    assert.deepEqual(
      calls,
      { tap: [], hold: [3] },
      "timer first: one info window",
    );
    checks++;
  }
  {
    const { calls, fire } = make();
    fire("pointerdown");
    fire("pointermove", { clientX: 90 });
    fire("contextmenu");
    await wait(550);
    assert.deepEqual(calls, { tap: [], hold: [] }, "a scroll is no hold");
    checks++;
  }
  {
    const { calls, fire } = make();
    fire("pointerdown");
    await wait(50);
    fire("pointerup");
    assert.deepEqual(calls, { tap: [3], hold: [] }, "a tap still selects");
    checks++;
  }
  {
    const { calls, fire } = make();
    fire("contextmenu", { pointerType: "mouse", button: 2 });
    assert.deepEqual(calls.hold, [3], "right click");
    checks++;
  }
}
console.log(`PASS ui dec10: ${checks} checks`);
