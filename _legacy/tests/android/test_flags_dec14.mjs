// Behaviour flags and Discord reports reviewed on 2026-12-14 (after v0.2.61).
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { M } from "./web/engine.js";
const source = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
const line = (start) => {
  const i = source.indexOf(start);
  assert.ok(i >= 0, "missing in mobile.js: " + start);
  return source.slice(i, source.indexOf("\n", i));
};

// Flag 28265d18 (Ra with Tribute Payment): in a pick-and-unpick prompt the core lists the cards already picked in
// unselect_cards, after select_cards. Those are marked as picked on the field and in the hand; before, nothing marked them
// and the player kept taking back their own picks.
{
  const context = vm.createContext({ M, pickSet: new Set([1]) });
  vm.runInContext(
    line("function targetPicked(") + ";globalThis.targetPicked=targetPicked;",
    context,
  );
  const { targetPicked } = context;
  const prompt = {
    type: M.SELECT_UNSELECT_CARD,
    select_cards: [{}, {}],
    unselect_cards: [{}, {}, {}],
  };
  assert.deepEqual(
    [0, 1, 2, 3, 4].map((i) => targetPicked(prompt, i)),
    [false, false, true, true, true],
    "picked cards (unselect_cards) are marked, open ones are not",
  );
  assert.deepEqual(
    [0, 1].map((i) =>
      targetPicked({ type: M.SELECT_CARD, selects: [{}, {}] }, i),
    ),
    [false, true],
    "other prompts still mark the staged picks",
  );
  const zone = line("function zone("),
    hand = source.slice(
      source.indexOf("players[0].hand.map((c,i)=>{"),
      source.indexOf("players[0].hand.map((c,i)=>{") + 900,
    );
  assert.match(
    zone +
      source.slice(
        source.indexOf(zone) + zone.length,
        source.indexOf(zone) + zone.length + 1500,
      ),
    /target&&targetPicked\(m,target\.i\)\?'target-picked'/,
    "field zones use targetPicked",
  );
  assert.match(
    hand,
    /targetPicked\(m,target\.i\)\?' target-picked'/,
    "hand cards use targetPicked",
  );
}

// Discord, Princess (Windows, endless run): a card window opened from a required choice, and "Your pack pulls" shown over
// one, kept the required mark, so Close did nothing. A new window parks the mark; going back to the choice restores it.
{
  const classes = new Set();
  const modal = {
    dataset: {},
    open: true,
    closed: 0,
    nodes: [],
    scrollTop: 0,
    classList: {
      contains: (c) => classes.has(c),
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
    },
    get firstChild() {
      return this.nodes[0] || null;
    },
    get childNodes() {
      return this.nodes;
    },
    replaceChildren(...n) {
      this.nodes = n;
    },
    querySelector: () => null,
    close() {
      this.open = false;
      this.closed++;
    },
  };
  const context = vm.createContext({
    modal,
    inspectParent: null,
    packsUnderModal: null,
    closeCardArt: () => false,
    closeRewardOverlay() {},
    showRewardSlots() {},
    action() {},
    playUISound() {},
    sizeModalViewport() {},
    syncModalChain() {},
    syncInspectionPause() {},
    raisePacksAgain() {},
  });
  vm.runInContext(
    [
      line("const REQUIRED_CLASSES="),
      line("function parkRequired("),
      line("function restoreRequired("),
      line("function closeDialog("),
    ].join("\n") +
      ";globalThis.t={parkRequired,closeDialog,setParent:p=>{inspectParent=p},parent:()=>inspectParent};",
    context,
  );
  const { t } = context;
  // A required Golden Card Sleeve choice.
  const choice = { id: "choice" };
  modal.nodes = [choice];
  modal.dataset.goldenRequired = "true";
  modal.classList.add("golden-choice-modal");
  t.closeDialog();
  assert.equal(
    modal.closed,
    0,
    "the required choice itself still cannot be closed",
  );
  // A card inspected from it: dialog() parks the mark, inspect() keeps the choice as the parent window.
  const previous = { nodes: [...modal.nodes], scroll: 0, parent: null };
  t.parkRequired();
  modal.nodes = [{ id: "card" }];
  t.setParent(previous);
  assert.equal(
    modal.dataset.goldenRequired,
    undefined,
    "the card window is not required",
  );
  t.closeDialog();
  assert.equal(
    modal.closed,
    0,
    "Close on the card window goes back, it does not close #modal",
  );
  assert.equal(modal.nodes[0], choice, "back on the choice");
  assert.equal(
    modal.dataset.goldenRequired,
    "true",
    "the choice is required again",
  );
  assert.ok(
    modal.classList.contains("golden-choice-modal"),
    "and keeps its look",
  );
  // "Your pack pulls" replacing the choice: its Close closes #modal (the choice is offered again after).
  t.parkRequired();
  modal.nodes = [{ id: "pulls" }];
  t.closeDialog();
  assert.equal(modal.closed, 1, "Close on Your pack pulls closes the window");
}

// Discord, Sigma: a randomized "Special Summon this card from your hand or Deck" was never offered from the Deck (a card in
// the Deck cannot activate its effects). No randomizer action promises that any more.
{
  const randomizer = fs.readFileSync(
    new URL("../game/randomizer.py", import.meta.url),
    "utf8",
  );
  assert.equal(
    (
      randomizer.match(
        /text='Special Summon this card from your hand or Deck'/g,
      ) || []
    ).length,
    0,
    "no self Special Summon from the Deck in randomized texts",
  );
}

// Flag 22c2d24d (sandbox): the CPU's Hand of Nephthys Tributed Sacred Phoenix of Nephthys as its other monster beside a
// Dark Cat with White Tail. It pays the cheapest monster, like Monster Gate.
{
  const { MobileDuel, L, R } = await import("./web/duel.js");
  const meta = JSON.parse(
      fs.readFileSync(new URL("./web/content.json", import.meta.url)),
    ),
    data = JSON.parse(
      fs.readFileSync(new URL("./web/engine-data.json", import.meta.url)),
    ),
    id = (n) => meta.cards.find((c) => c.name === n).id;
  const mon = (name, sequence, position = 1) => ({
    code: id(name),
    attack: data[id(name)]?.attack ?? 0,
    defense: data[id(name)]?.defense ?? 0,
    position,
    controller: 1,
    location: L.MZONE,
    sequence,
    type: data[id(name)]?.type || 0,
  });
  const hand = mon("Hand of Nephthys", 1),
    phoenix = mon("Sacred Phoenix of Nephthys", 2),
    cat = mon("Dark Cat with White Tail", 3, 4);
  const e = new MobileDuel(meta.cards);
  Object.assign(e, {
    data,
    lp: [8000, 8000],
    turn: 2,
    player: 1,
    phase: 4,
    events: [],
    visuals: [],
    peak: {},
    pendingSummons: [],
    activeChain: [],
    battleProtected: [false, false],
    aiModifiers: {},
  });
  const zones = {
    1: { [L.MZONE]: [null, hand, phoenix, cat, null] },
    0: { [L.MZONE]: [null, null, null, null, null] },
  };
  e.query = (side, loc) => zones[side]?.[loc] || [];
  e.core = {
    duelQueryCount: (_, side, loc) =>
      (zones[side]?.[loc] || []).filter(Boolean).length,
  };
  e.effect = {
    code: id("Hand of Nephthys"),
    player: 1,
    controller: 1,
    location: L.MZONE,
    sequence: 1,
  };
  const pick = e.auto({
    type: M.SELECT_UNSELECT_CARD,
    player: 1,
    can_finish: false,
    can_cancel: false,
    min: 1,
    max: 1,
    select_cards: [phoenix, cat],
    unselect_cards: [],
  });
  assert.deepEqual(
    pick,
    { type: R.SELECT_UNSELECT_CARD, index: 1 },
    "Hand of Nephthys Tributes the Dark Cat, not Sacred Phoenix",
  );
}

console.log("PASS flags Dec 14");
