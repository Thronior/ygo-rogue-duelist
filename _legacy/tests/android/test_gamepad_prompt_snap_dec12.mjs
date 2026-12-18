// Controller (itch, lllVesperlll, Dec 12: "when some card effects/relics go off the corresponding menus that open are [not]
// navigable using controller sometimes"; user: "check the controller support one more time and fix whatever needs fixing").
// A short choice list now opens in the prompt over the board instead of a window: the cards of Monster Reborn or Painful
// Choice ([data-target]) and Choose position, a declared card name or Type, an effect or Yes/No ([data-response]). The
// controller's selection stayed on the hand, so A acted on a hand card. mobile.js padSnap now starts on those choices.
// Checked in the preview with an emulated pad: Monster Reborn's GY list, its position choice, Prohibition's name list and
// Painful Choice's Deck list all get the selection.
import fs from "node:fs";
import assert from "node:assert/strict";
const src = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
const snap = src.slice(
  src.indexOf(" snap:()=>{"),
  src.indexOf(" steer:(el,dx,dy,from)=>"),
);
assert.ok(snap.length > 200, "found the snap function");
assert.match(
  snap,
  /'\.reaction-available:not\(\.reaction-orb\),\.zone\.selectable,\.hand \[data-field-target\],\.duel \.prompt \[data-target\]'/,
  "cards to pick in the prompt over the board count as choices",
);
const coin = snap.indexOf(".duel .prompt .coin-call [data-response]"),
  any = snap.indexOf(
    "list=[...app.querySelectorAll('.duel .prompt [data-response]')].filter(padUsable).slice(0,1)",
  );
assert.ok(
  coin > 0 && any > coin,
  "after a coin call, any other response in the prompt over the board is the first choice",
);
assert.match(
  snap.slice(any - 80, any),
  /if\(!list\.length&&!inWindow\)/,
  "only when nothing else is a choice and no window is open",
);
console.log(
  "PASS controller: prompt choices over the board take the selection",
);
