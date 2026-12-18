// The character screen's Random button (itch, thornwhip, Dec 12; user: "the random button exists, just make it work as
// described"): a random unlocked duelist, one of its unlocked loadouts (decks) at random, and the highest Challenge Level
// that duelist can start (unlockedLevel: its own clears or the shared start).
import fs from "node:fs";
import assert from "node:assert/strict";
import { randomDuelist, loadoutUnlocked } from "./web/loadouts.js";
import { unlockedLevel } from "./web/difficulty-preference.js";
let checks = 0;
const ok = (v, why) => {
  assert.ok(v, why);
  checks++;
};
const content = {
  playable: [0, 1, 2, 3],
  characters: {
    0: { name: "A" },
    1: { name: "B", alternate: { name: "B alt" } },
    2: {
      name: "C",
      alternate: { name: "C alt" },
      extra_loadouts: [
        { name: "C mod", unlock_level: 4 },
        { name: "C open", unlock_level: 0 },
      ],
    },
    3: { name: "D (locked)" },
  },
};
const profile = { unlocked: [0, 1, 2], character_levels: { 1: 3, 2: 1 } };
let seed = 7;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const seen = {
  characters: new Set(),
  variants: { 1: new Set(), 2: new Set() },
};
for (let i = 0; i < 400; i++) {
  const pick = randomDuelist(profile, content, 0, random);
  ok(
    pick && pick.character !== 0 && profile.unlocked.includes(pick.character),
    "another unlocked duelist: " + JSON.stringify(pick),
  );
  ok(
    loadoutUnlocked(
      profile,
      pick.character,
      pick.variant,
      content.characters[pick.character],
    ),
    "an unlocked loadout: " + JSON.stringify(pick),
  );
  ok(
    pick.level === unlockedLevel(profile, pick.character),
    "the highest open level: " + JSON.stringify(pick),
  );
  seen.characters.add(pick.character);
  seen.variants[pick.character]?.add(pick.variant);
}
assert.deepEqual(
  [...seen.characters].sort(),
  [1, 2],
  "both other unlocked duelists come up",
);
// B beat LVL 3: its alternate is open. C beat LVL 1: the alternate (LVL 2) and "C mod" (LVL 4) stay locked, "C open" is open.
assert.deepEqual([...seen.variants[1]].sort(), [0, 1], "B: both decks come up");
assert.deepEqual(
  [...seen.variants[2]].sort(),
  [0, 3],
  "C: only its unlocked decks",
);
assert.equal(
  randomDuelist(profile, content, 1, () => 0).level,
  unlockedLevel(profile, 0),
  "A: its own open level",
);
assert.equal(unlockedLevel(profile, 1), 4, "B (beat LVL 3) starts on LVL 4");
// Only one duelist unlocked: it is picked again. None: no pick.
assert.equal(randomDuelist({ unlocked: [0] }, content, 0, random).character, 0);
assert.equal(randomDuelist({ unlocked: [] }, content, 0, random), null);
// The screen uses it: the Random button sets the duelist, its deck and its level (remembered like the level menu's choice).
const mobile = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
ok(
  /if\(a==='random-character'\)\{const pick=randomDuelist\(state\.profile,content,selected\);[^\n]*selectedVariants\[selected\]=pick\.variant;[^\n]*command\('remember-level',\{character:selected,level:pick\.level\}\)/.test(
    mobile,
  ),
  "mobile.js Random button uses randomDuelist",
);
console.log(`PASS Random duelist button: ${checks + 6} checks`);
