// Imported by mobile.js, which calls installCardNav once and cardNavAttach / noteCardNavSource / closeCardArt from its card window.
import { matches, capturing } from "../ui/hotkeys.js";
// Previous / Next in the card window, and the card's art full screen (user, 2026-11-14).
// The window steps through the list the card was opened from, in the order the player sees it. The list is read
// from the page: the tiles of that list in document order, so the deck editors' filters, search, sort and stacked
// tiles (one step per visible tile, not per copy), a duel pile, a pack's card list and a Collection page all match
// the screen without knowing their rules. The shop goes singles, then packs (and decks), then relics.
// Buttons sit at the foot of the window; a horizontal swipe and the Left / Right arrow keys step too. Tapping the
// card image shows the same image file (image(id)) scaled up with CSS; tap anywhere or Escape closes it.
// Cheap on low-end phones: nothing runs until a window opens, and a step is one ordinary card-window render.

// Tiles that open a card window, most specific first. `kind` says how the host reads the card from the tile.
const CARD_TILES = [
  [".cardbtn[data-pick]", "pick"], // solo deck editor (renderDraft)
  ['.cardbtn[data-tag="card"][data-id]', "tag"], // Tag deck editor
  ['[data-collector="toggle"][data-id]', "id"], // Draft Duels deck editor
  ['[data-tag="trade-card"][data-id]', "id"],
  ['[data-tag="inspect"][data-id]', "id"],
  ["[data-inspect]", "inspect"], // Collection, duel piles, pack card lists, deck lists
];
// An opened pack's cards and the "All your pulls" screen (pack-opening.js; ItsCastle, itch Dec 24: each pull had to be
// opened and closed on its own).
const PULL_LISTS = ".pack-pulls,.pack-summary";
// Shop step order: singles (0), then packs and decks (1), then relics (2); see the header.
const SHOP_GROUP = { single: 0, pack: 1, deck: 1, artifact: 2 };
const SHOP_WINDOW = { pack: "[data-pack-inspection]", artifact: ".relic-card" };
// How long (ms) a press on a tile still counts as the source of a card window that opens afterwards.
const SOURCE_MS = 4000;

// cfg: the options given to installCardNav. source: the last pressed tile. pending: the sequence being stepped to. swipe: a touch in progress.
let cfg = null,
  source = null,
  pending = null,
  swipe = null;

// The list tile an event target belongs to (or null); relic lock/banish buttons, stack minus and the like are not tiles.
export function tileFrom(target) {
  if (!target?.closest) return null;
  const shop = target.closest("[data-shop-item]");
  if (shop)
    return target.closest(
      ".relic-lock,.relic-banish,.relic-banish-confirm,.relic-banish-request",
    )
      ? null
      : shop;
  if (
    target.closest(
      ".relic-lock,.relic-banish,.relic-banish-confirm,.relic-banish-request,.stack-minus,.purchase-check,.related-cards-panel",
    )
  )
    return null;
  for (const [selector] of CARD_TILES) {
    const tile = target.closest(selector);
    if (tile) return tile;
  }
  return null;
}

// The element the player last pressed, right-clicked or activated. A window that opens soon after for the same card
// gets the buttons; any other window just clears it.
export function noteCardNavSource(element) {
  source = element
    ? { el: tileFrom(element) || null, at: performance.now() }
    : null;
}

// Picture file shown in a card window; used to check the window is for the expected card.
const srcOf = (modal) =>
  modal.querySelector(":scope>.inspect>img")?.getAttribute("src");

// One step of a card list: the tile, how to open its window, and a test that a window shows that card.
// cfg.poolCard maps a solo deck pool index to a card id; `kind` is how the tile stores its card (see CARD_TILES).
function cardItem(el, kind) {
  const data = el.dataset;
  let id,
    pool = null;
  if (kind === "pick") {
    pool = Number(data.pick);
    id = cfg.poolCard(pool);
  } else if (kind === "tag") {
    id = Number(data.id);
    pool = data.index === undefined ? null : Number(data.index);
  } else id = Number(kind === "inspect" ? data.inspect : data.id);
  if (!id || !cfg.hasCard(id)) return null;
  return {
    el,
    open: () => cfg.openCard(id, pool, el),
    matches: (modal) => srcOf(modal) === cfg.image(id),
  };
}

// One step of the shop list (cfg.shop() gives the shop items; the tile's data-shop-item is an index into it).
function shopItem(el, shop) {
  const itemIndex = Number(el.dataset.shopItem),
    item = shop?.[itemIndex];
  if (!item) return null;
  return {
    el,
    group: SHOP_GROUP[item.kind] ?? 1,
    open: () => cfg.openShop(itemIndex),
    matches: (modal) =>
      item.kind === "single"
        ? srcOf(modal) === cfg.image(item.id)
        : !!modal.querySelector(SHOP_WINDOW[item.kind] || ".cardgrid"),
  };
}

// The sequence for a tile, and where the tile sits in it.
// { seq, index } for a tile: all the tiles of its list in screen order. Null when there is nothing to step to (fewer than 2).
export function buildSequence(el) {
  if (!el) return null;
  let seq;
  if (el.matches("[data-shop-item]")) {
    const shop = cfg.shop(),
      doc = el.ownerDocument;
    seq = [...doc.querySelectorAll("[data-shop-item]")]
      .filter((tile) => !cfg.modal.contains(tile))
      .map((tile) => shopItem(tile, shop))
      .filter(Boolean);
    seq = seq
      .map((item, position) => [item, position])
      .sort((a, b) => a[0].group - b[0].group || a[1] - b[1])
      .map(([item]) => item);
  } else {
    // The split deck editor steps through both panes: the Deck pane, then the Collection pane.
    const entry = CARD_TILES.find(([sel]) => el.matches(sel)),
      list =
        el.closest(".draft-card-scroll") ||
        el.closest(".cardgrid") ||
        el.closest(PULL_LISTS);
    if (!entry || !list) return null;
    seq = [...list.querySelectorAll(entry[0])]
      .map((tile) => cardItem(tile, entry[1]))
      .filter(Boolean);
  }
  const index = seq.findIndex((item) => item.el === el);
  return index < 0 || seq.length < 2 ? null : { seq, index };
}

// The Previous / Next bar inside the card window, if there is one.
const bar = () => cfg?.modal.querySelector(":scope>.card-nav");

// Draws the bar and stores the sequence on the element (el.nav).
function renderBar(nav) {
  const { modal } = cfg,
    old = bar();
  old?.remove();
  const navBar = document.createElement("nav");
  navBar.className = "card-nav";
  navBar.setAttribute("aria-label", "Card navigation");
  navBar.nav = nav;
  const first = nav.index === 0,
    last = nav.index === nav.seq.length - 1;
  navBar.innerHTML = `<button type="button" class="card-nav-prev" data-step="-1" aria-label="Previous card" ${first ? "disabled" : ""}><span aria-hidden="true">‹</span><span>Previous</span></button><span class="card-nav-count">${nav.index + 1} / ${nav.seq.length}</span><button type="button" class="card-nav-next" data-step="1" aria-label="Next card" ${last ? "disabled" : ""}><span>Next</span><span aria-hidden="true">›</span></button>`;
  navBar.addEventListener("click", (e) => {
    const button = e.target.closest("[data-step]");
    e.stopPropagation();
    if (button && !button.disabled)
      stepCardNav(Number(button.dataset.step), true);
  });
  modal.append(navBar);
}

// Called at the end of every dialog(): stepping, or a window opened from a list tile, gets the buttons.
export function cardNavAttach() {
  if (!cfg) return;
  const { modal } = cfg,
    img = modal.querySelector(":scope>.inspect>img");
  if (img) {
    img.classList.add("card-art-zoom");
    img.setAttribute("role", "button");
    img.setAttribute("aria-label", "Show full-size art");
    img.tabIndex = 0;
  }
  let nav = pending;
  pending = null;
  if (!nav) {
    const pressed = source;
    source = null;
    if (!pressed?.el || performance.now() - pressed.at > SOURCE_MS) return;
    nav = buildSequence(pressed.el);
    if (!nav || !nav.seq[nav.index].matches(modal)) return;
  }
  renderBar(nav);
}

// Moves to the next (direction 1) or previous (-1) card. Keeps the player on the same tab and, if it was open, the full-size art.
// Returns false when it cannot step.
export function stepCardNav(direction, fromButton = false) {
  const currentBar = bar();
  if (!currentBar?.nav) return false;
  const { seq, index } = currentBar.nav,
    next = index + direction;
  if (next < 0 || next >= seq.length) return false;
  const { modal } = cfg,
    tab = modal
      .querySelector('.inspection-tabs [aria-selected="true"]')
      ?.getAttribute("aria-controls"),
    art = !!modal.querySelector(".card-art-full");
  pending = { seq, index: next };
  try {
    cfg.keepParent(() => seq[next].open());
  } finally {
    pending = null;
  }
  const newBar = bar();
  if (newBar?.nav?.index !== next) return false;
  if (tab && tab !== "collection-details-panel")
    modal.querySelector(`.inspection-tabs [aria-controls="${tab}"]`)?.click();
  if (art) openArt();
  if (fromButton) {
    const want = newBar.querySelector(
        direction < 0 ? ".card-nav-prev" : ".card-nav-next",
      ),
      focus =
        want && !want.disabled
          ? want
          : newBar.querySelector("button:not([disabled])");
    focus?.focus({ preventScroll: true });
  }
  return true;
}

// Full-size art overlay: the same image file scaled up with CSS.
function openArt() {
  const { modal } = cfg,
    img = modal.querySelector(":scope>.inspect>img");
  if (!img || modal.querySelector(".card-art-full")) return;
  const box = document.createElement("div");
  box.className = "card-art-full";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Full-size card art");
  box.tabIndex = -1;
  const big = document.createElement("img");
  big.src = img.getAttribute("src");
  big.alt = img.alt || "";
  big.draggable = false;
  big.decoding = "async";
  box.append(big);
  modal.append(box);
  box.focus({ preventScroll: true });
}

// Escape, Android Back and right-click close the full-size art first (closeDialog asks here).
export function closeCardArt() {
  const box = cfg?.modal.querySelector(".card-art-full");
  if (!box) return false;
  box.remove();
  cfg.modal
    .querySelector(":scope>.inspect>img")
    ?.focus({ preventScroll: true });
  return true;
}

// A list or row that scrolls sideways keeps its own swipe.
function scrollsSideways(el, stop) {
  for (let node = el; node && node !== stop; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2) {
      const overflow = getComputedStyle(node).overflowX;
      if (overflow === "auto" || overflow === "scroll") return true;
    }
  }
  return false;
}
// True for fields where arrow keys and swipes belong to the control itself.
const typing = (el) =>
  !!el?.closest?.(
    'input,select,textarea,[contenteditable="true"],[role="tab"],[role="slider"]',
  );

// Hooks everything up once. options.modal is the card window <dialog>. Swipe: one finger, within SWIPE_MS, at least
// SWIPE_MIN_PX sideways and clearly more sideways than vertical.
export function installCardNav(options) {
  cfg = options;
  const { modal } = cfg;
  const note = (e) => noteCardNavSource(e.target);
  document.addEventListener("pointerdown", note, true);
  document.addEventListener("contextmenu", note, true);
  // Keyboard and gamepad activation: a click with no pointer press before it.
  document.addEventListener(
    "click",
    (e) => {
      if (e.detail === 0) note(e);
    },
    true,
  );
  modal.addEventListener("click", (e) => {
    if (e.target.closest(".card-art-full")) {
      e.stopPropagation();
      closeCardArt();
      return;
    }
    if (
      e.target.matches?.(".inspect>img.card-art-zoom") &&
      e.target.parentElement.parentElement === modal
    ) {
      e.stopPropagation();
      openArt();
    }
  });
  modal.addEventListener("keydown", (e) => {
    if (
      (e.key === "Enter" || e.key === " ") &&
      e.target.matches?.(".inspect>img.card-art-zoom")
    ) {
      e.preventDefault();
      openArt();
    }
  });
  document.addEventListener("keydown", (e) => {
    // Keys from the keymap (Settings > Hotkeys); arrows by default.
    const prev = matches("card.prev", e),
      next = !prev && matches("card.next", e);
    if (
      e.defaultPrevented ||
      !modal.open ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      capturing() ||
      !(prev || next)
    )
      return;
    if (typing(e.target) || !bar()) return;
    e.preventDefault();
    stepCardNav(prev ? -1 : 1);
  });
  modal.addEventListener(
    "touchstart",
    (e) => {
      swipe = null;
      if (
        e.touches.length !== 1 ||
        !bar() ||
        typing(e.target) ||
        scrollsSideways(e.target, modal)
      )
        return;
      const touch = e.touches[0];
      swipe = { x: touch.clientX, y: touch.clientY, at: performance.now() };
    },
    { passive: true },
  );
  modal.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length > 1) swipe = null;
    },
    { passive: true },
  );
  modal.addEventListener(
    "touchcancel",
    () => {
      swipe = null;
    },
    { passive: true },
  );
  modal.addEventListener(
    "touchend",
    (e) => {
      const start = swipe;
      swipe = null;
      if (!start || e.touches.length) return;
      const touch = e.changedTouches[0],
        dx = touch.clientX - start.x,
        dy = touch.clientY - start.y;
      if (
        performance.now() - start.at > 700 ||
        Math.abs(dx) < 50 ||
        Math.abs(dx) < Math.abs(dy) * 1.4
      )
        return;
      stepCardNav(dx < 0 ? 1 : -1);
    },
    { passive: true },
  );
}
