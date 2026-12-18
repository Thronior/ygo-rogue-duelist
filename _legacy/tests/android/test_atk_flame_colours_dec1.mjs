// The ATK number on a burning monster follows its flame (user, 2026-12-01): yellow -> orange -> red -> blue -> white-blue
// as the flame tier rises. These colours are part of the flame effect, not UI, so no recolour may change them
// (v0.2.51 had turned tiers 1 and 2 white by mistake).
import fs from "node:fs";
import assert from "node:assert/strict";
const css = fs.readFileSync(
  new URL("./web/mobile.css", import.meta.url),
  "utf8",
);
const want = {
  1: "#ffd27a",
  2: "#ffab3d",
  3: "#ff7a2a",
  4: "#9fdcff",
  5: "#e6f7ff",
};
for (const [tier, colour] of Object.entries(want)) {
  const rules = [
    ...css.matchAll(
      new RegExp(
        `\\.zone\\[data-fx-power="${tier}"\\] \\[data-stat=attack\\]\\{([^}]*)\\}`,
        "g",
      ),
    ),
  ];
  assert(rules.length, `tier ${tier} rule exists`);
  for (const r of rules)
    assert.match(
      r[1],
      new RegExp(`color:${colour}`),
      `tier ${tier} ATK stays ${colour}`,
    );
}
// No Duel Looks style may recolour the burning ATK number.
assert.doesNotMatch(
  css,
  /data-duel-theme[^{]*data-fx-power[^{]*data-stat=attack[^{]*\{[^}]*color/,
  "no theme override of the flame ATK colour",
);
console.log(
  "PASS flame ATK colours: yellow, orange, red, blue, white-blue in every look",
);
