// Xaddgx, Discord Dec 15: watching two CPUs, the second duelist's Deck and Extra Deck could not be opened; the Matchup
// button goes away and Exit goes back to the duelist selection.
import fs from "node:fs";
import { watchBarMarkup, watchSnapshot } from "./web/watch-duel.js";
let fail = 0;
const ok = (c, m) => {
  console.log((c ? "PASS " : "FAIL ") + m);
  if (!c) fail++;
};
const plain = watchBarMarkup({ speed: 700 }),
  bracket = watchBarMarkup({ speed: 700, bracket: true }),
  replay = watchBarMarkup({ speed: 700, replay: true });
ok(!plain.includes("Matchup"), "no Matchup button in a plain watched duel");
ok(
  plain.includes('data-cpu="setup">Exit<'),
  "Exit goes to the duelist selection",
);
ok(
  bracket.includes('data-cpu="setup">Bracket<') &&
    bracket.includes('data-cpu="exit">Exit<'),
  "tournament keeps Bracket and Exit",
);
ok(
  !replay.includes('data-cpu="setup"') &&
    replay.includes('data-cpu="exit">Exit<'),
  "replays unchanged",
);
// Both sides' piles in the snapshot.
const L = { EXTRA: 0x40, DECK: 1, HAND: 2, MZONE: 4, SZONE: 8 };
const piles = {
  0: {
    [L.EXTRA]: [{ code: 11, position: 8 }],
    [L.DECK]: [{ code: 5 }, { code: 3 }],
  },
  1: {
    [L.EXTRA]: [{ code: 22, position: 8 }],
    [L.DECK]: [{ code: 9 }, { code: 7 }],
  },
};
const engine = {
  query: (p, l) => piles[p]?.[l] || [],
  handRevealed: () => false,
  knownFieldCard: () => 0,
  revealedHands: [{}],
  logs: [],
};
const state = {
  players: [
    { hand: [], monsters: [], spells: [], banished: [] },
    { hand: [], monsters: [], spells: [], banished: [] },
  ],
  turn: 1,
  player: 0,
};
let s;
try {
  s = watchSnapshot(engine, state, { names: ["A", "B"] });
} catch (e) {
  console.log("snapshot threw: " + e.message);
}
ok(
  s &&
    s.players[1].deckCards?.join() === "7,9" &&
    s.players[1].extraCards?.[0]?.code === 22,
  "second duelist's Deck and Extra Deck in the snapshot",
);
ok(s && s.players[0].deckCards?.join() === "3,5", "first duelist unchanged");
const m = fs.readFileSync(new URL("./web/mobile.js", import.meta.url), "utf8");
ok(
  /function showPile\(player,kind\)\{previewLocation=null;\s*if\(kind==='deck'&&tagUI\?\.watching\)return showDeckList\(player\);/.test(
    m,
  ),
  "a watcher opens either Deck",
);
ok(
  m.includes(
    "if(kind==='extra'&&player===1&&!watching)return toast('This pile is hidden.')",
  ),
  "a watcher opens the second Extra Deck",
);
ok(
  m.includes("(player===0||watching||kind==='grave'||c.position&5)"),
  "its cards show face up",
);
ok(
  m.includes("snapshot?.players?.[player]?.deckCards"),
  "deck list reads either side",
);
process.exit(fail ? 1 : 0);
