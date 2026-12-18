// Discord + flag fixes, 2026-11-27: material picker count (flag dd908c58), outdated WebView2 notice (IceRain), 426 kept
// (modified builds), tablet split deck editor (Jilly), attack arrow cleared once the attack is over (flag 2a0afff5).
import assert from "node:assert/strict";
import fs from "node:fs";
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
const M = {
  SELECT_UNSELECT_CARD: 26,
  SELECT_SUM: 23,
  SELECT_CARD: 15,
  SELECT_TRIBUTE: 20,
};
const { materialStatus } = await import("./web/experience-ui.js");
const pick = (sel, un, extra = {}) => ({
  type: 26,
  select_cards: sel,
  unselect_cards: un,
  min: 5,
  max: 5,
  can_finish: false,
  ...extra,
});
assert.equal(
  materialStatus(pick([1], [1, 2, 3, 4]), new Set(), null, M).text,
  "4 of 5 chosen. Choose 1 more.",
);
assert.equal(
  materialStatus(pick([1, 2], [1, 2, 3]), new Set(), null, M).text,
  "3 of 5 chosen. Choose 2 more.",
);
assert.deepEqual(
  materialStatus(
    pick([], [1, 2, 3, 4, 5], { can_finish: true }),
    new Set(),
    null,
    M,
  ),
  { valid: true, text: "Selection is valid." },
);
assert.equal(
  materialStatus(pick([1], [], { min: 0 }), new Set(), null, M).text,
  "Choose or remove materials to complete the selection.",
);

const online = await import("./web/online-status.js");
const now = Date.UTC(2026, 10, 27);
assert.equal(
  online.webView2Outdated(
    "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/157.0 Safari/537.36 Edg/157.0.2.1",
    now,
  ),
  false,
);
assert.equal(
  online.webView2Outdated("Mozilla/5.0 Chrome/135.0 Edg/135.0.3179.85", now),
  true,
  "about 17 months old",
);
assert.equal(
  online.webView2Outdated("Mozilla/5.0 Chrome/135.0 Safari/537.36", now),
  false,
  "not Edge: never",
);
Object.defineProperty(globalThis, "navigator", {
  value: {
    userAgent: "Mozilla/5.0 Chrome/135.0 Edg/135.0.3179.85",
    onLine: true,
  },
  configurable: true,
});
assert.equal(online.blockedMessage(true), online.OUTDATED_WEBVIEW2);
assert.match(
  online.blockedMessage(false),
  /firewall/,
  "browsers keep the firewall advice",
);
const refused = Object.assign(
  Error(
    "Online play needs the latest official version of the game. Modified versions need their own servers: see SELF-HOSTING.md on GitHub.",
  ),
  { status: 426 },
);
assert.equal(
  await online.explainOnlineError(refused),
  refused.message,
  "a 426 refusal is shown as the server said",
);

const search = await import("./web/card-search.js");
const html = {
  attrs: new Set(["data-deck-split"]),
  hasAttribute(a) {
    return this.attrs.has(a);
  },
  style: { getPropertyValue: () => "" },
};
globalThis.document = { documentElement: html };
globalThis.innerWidth = 1024;
globalThis.innerHeight = 768;
assert.equal(
  search.deckSplitColumns(null, null, 7),
  7,
  "a tablet with the setting on splits from 6 per row",
);
assert.equal(search.deckSplitColumns(null, null, 5), 0);
globalThis.innerWidth = 812;
globalThis.innerHeight = 375;
assert.equal(
  search.deckSplitColumns(null, null, 7),
  0,
  "phones keep the 10-per-row minimum",
);
html.attrs.delete("data-deck-split");
globalThis.innerWidth = 1024;
globalThis.innerHeight = 768;
assert.equal(
  search.deckSplitColumns(null, null, 7),
  0,
  "without the setting, no split under 18",
);
assert.match(
  search.splitStyle(7),
  /minmax\(0,3fr\) minmax\(0,4fr\)/,
  "small splits share the row evenly",
);
assert.match(search.splitStyle(12), /minmax\(0,5fr\) minmax\(0,7fr\)/);

const duel = fs.readFileSync(new URL("./web/duel.js", import.meta.url), "utf8");
assert.match(
  duel,
  /\[M\.NEW_PHASE,M\.DAMAGE_STEP_END,M\.ATTACK_DISABLED,M\.SELECT_BATTLECMD\]\.includes\(m\.type\)\)\{this\.attackCard=null/,
  "a battle command prompt ends the attack arrow",
);
console.log(
  "PASS Nov 27 fixes: material count, WebView2 notice, 426 message, tablet split, attack arrow",
);
