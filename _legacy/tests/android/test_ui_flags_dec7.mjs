// UI / Tag / Chain sometimes behaviour flags, Dec 7 2026 (see the "flag Dec 7" comments).
import fs from "node:fs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel, L, M } from "./web/duel.js";
import { chainWindowAllowed } from "./web/duel-presentation.js";
const read = (n) =>
    JSON.parse(
      fs.readFileSync(new URL("./web/" + n + ".json", import.meta.url)),
    ),
  meta = read("content"),
  data = read("engine-data"),
  scripts = read("scripts");
const py = fileURLToPath(new URL("../python/python.exe", import.meta.url)),
  root = fileURLToPath(new URL("../", import.meta.url));
const byName = new Map(meta.cards.map((c) => [c.name, c])),
  id = (n) => byName.get(n).id;
const card = (code) => meta.cards.find((c) => c.id === code);

// 167750dc18 (Tag): Jar of Greed asks in the opponent's End Phase on Chain sometimes, and still not in their Draw Phase.
{
  const jar = {
    code: id("Jar of Greed"),
    controller: 0,
    location: 8,
    sequence: 2,
    position: 10,
    description: "0",
  };
  const m = {
    type: M.SELECT_CHAIN,
    player: 0,
    forced: false,
    spe_count: 0,
    hint_timing: 0,
    hint_timing_other: 0,
    selects: [jar],
  };
  const ctx = (phase) => ({
    turnPlayer: 1,
    phase,
    attackers: 0,
    card,
    script: () => "",
  });
  assert.equal(
    chainWindowAllowed(m, "sometimes", [], ctx(512)),
    true,
    "Jar of Greed is offered in the opponent's End Phase",
  );
  assert.equal(
    chainWindowAllowed(m, "sometimes", [], ctx(1)),
    false,
    "but not in every window of the opponent's turn",
  );
  assert.equal(
    chainWindowAllowed(m, "sometimes", [], { ...ctx(512), turnPlayer: 0 }),
    false,
    "nor in your own End Phase",
  );
  const waboku = { ...jar, code: id("Waboku") };
  assert.equal(
    chainWindowAllowed({ ...m, selects: [waboku] }, "sometimes", [], ctx(512)),
    false,
    "a Trap with nothing to do at the End Phase still waits (Waboku)",
  );
}

// a57afe9d0b (Tag): a team's "to your starting hand" relic reaches both duelists' Decks.
{
  const lua = execFileSync(
    py,
    [
      "-B",
      "-c",
      'import sys;sys.path.insert(0,"game");import artifact_effects as a;print(a.effect("starting_ritual",0))',
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.match(
    lua,
    /Duel\.TagSwap\(0\)/,
    "the opening runs once per team member",
  );
  const mirrored = execFileSync(
    py,
    [
      "-B",
      "-c",
      'import sys;sys.path.insert(0,"game");import passives;print(passives.multiplayer_script({"artifacts":["ten_thousand_hands"],"character":0,"curses":[],"pool":[],"selected":[]},1))',
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.match(
    mirrored,
    /GetPlayersCount\(1\)/,
    "a copy for the other side counts that side's duelists",
  );
  assert.match(mirrored, /TagSwap\(1\)/, "and swaps that side");
  const e = await new MobileDuel([...meta.cards, ...meta.tokenCards]).init([
    data,
    scripts,
  ]);
  const ox = Array(20).fill(id("Battle Ox")),
    ritual = [...Array(19).fill(id("Battle Ox")), id("Black Illusion Ritual")],
    cpu = Array(40).fill(id("Battle Ox"));
  const rituals = () =>
    e
      .query(0, L.HAND)
      .filter((c) => c && c.code === id("Black Illusion Ritual")).length;
  try {
    e.start(ox, cpu, 8000, 8000, 5, 21, [], [], lua, 5, [
      [
        { main: ox, extra: [] },
        { main: ritual, extra: [] },
      ],
      [
        { main: cpu, extra: [] },
        { main: cpu, extra: [] },
      ],
    ]);
    assert.equal(rituals(), 0, "the first duelist has no Ritual card to add");
    assert.equal(
      e.errors.length,
      0,
      "no script errors: " + e.errors.join("; "),
    );
    assert.ok(
      e.query(0, L.HAND).filter(Boolean).length >= 5,
      "the first duelist keeps a normal opening hand",
    );
    for (let k = 0; k < 400 && e.turn < 3; k++) e.respond(e.auto());
    assert.equal(e.turn, 3, "reached the partner's first turn");
    assert.equal(
      rituals(),
      1,
      "the partner opens with the Ritual card from their own Deck",
    );
    e.start(ritual, cpu, 8000, 8000, 5, 22, [], [], lua, 5);
    assert.equal(rituals(), 1, "a solo duel still adds one Ritual card");
  } finally {
    e.destroy?.();
  }
}

// 3cb8d53e11: a plain Yes/No option (Magic Drain's "Discard 1 Spell Card?") answers on the first tap and shows its card and question.
{
  const src = fs.readFileSync(
    new URL("./web/mobile.js", import.meta.url),
    "utf8",
  );
  assert.match(
    src,
    /const yesNoOption=m=>m\?\.type===M\.SELECT_OPTION&&.*\[1213,1214\]/,
    "yesNoOption helper",
  );
  assert.match(
    src,
    /const reviewEffect=!summonWay&&!yesNoOption\(m\)/,
    "a Yes/No option is not staged for Confirm",
  );
  assert.match(
    src,
    /!summonWayChoice\(m\)&&!yesNoOption\(m\)\)controls=duelConfirm/,
    "and gets no Confirm button",
  );
  assert.match(
    src,
    /\|\|yesNoOption\(m\)\)&&Number\.isFinite\(hint\)/,
    "its question (the card's selection hint) is the prompt's notice",
  );
}
console.log(
  "PASS UI flags Dec 7: Jar of Greed End Phase window, Tag starting-hand relics for both duelists, Yes/No options answer on tap",
);
