// The shop screen in mods (shop.json "ui", user 2026-12-10: "allow for modding the shop itself, adding new options to it,
// etc. this will be mostly with code but add some code free functions especially for UI changes"). Items a mod sells
// (kind "mod", mod_shop_items.py) and code-free looks; code mods get api.on('shop', ({root, run, addButton}) => ...)
// after every draw of the shop.
//   "ui": {"lines": {"welcome": ["Welcome to my shop!"], "pack": [...], "poke": [...]}, "keeper": "assets/shop/keeper.png",
//          "keeper_name": "Pegasus",
//          "background": "assets/shop/bg.jpg", "accent": "#7fd3ff",
//          "labels": {"featured", "general", "packs", "relics", "specials", "buy", "reroll"},
//          "hide": ["reroll", "buy_all", "singles", "packs", "relics", "balance", "scorecard", "relic_ledger", "tour", "keeper"]}
// Several mods: later mods' values win, "hide" lists add up (mod-merge.js mergeShopLooks).
import { modAssetURL, modEvents } from "./mod-loader.js";
import { setLines } from "../shop/shopkeeper-talk.js";
import { openModMenu } from "./mod-events.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const PAGE = ".page.shop-compact";
const HIDE = {
  reroll: ".shop-reroll-counter,.shop-reroll-landscape",
  buy_all: ".shop-buy-all",
  singles:
    ".shop-stock>h3:first-child,.singles-featured,.general-stock-heading,.singles-general",
  packs: ".booster-heading,.packs",
  relics: "aside>h3:not(.mod-shop-heading),.relics:not(.mod-shop-items)",
  balance: ".shop-balance",
  scorecard: "[data-do=scorecard]",
  relic_ledger: "[data-do=relic-ledger]",
  tour: "[data-do=shop-tour]",
  keeper: ".shop-counter .keeper",
};
const LABELS = {
  featured: ".shop-stock>h3:first-child",
  general: ".general-stock-heading",
  packs: ".booster-heading",
  relics: "aside>h3:not(.mod-shop-heading)",
  specials: ".mod-shop-heading",
  buy: ".shop-buy>b",
  reroll: ".shop-reroll-counter>b,.shop-reroll-landscape>b",
};
const asset = (path) => (path ? modAssetURL(path) || path : "");
const cssColor = (v) =>
  /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(String(v || ""))
    ? String(v)
    : "";

// One mod item for the shop's product tiles: {name, img, description}.
export function modShopItem(x) {
  return {
    name: x.name || "Item",
    description: x.text || "",
    img: asset(x.icon) || "assets/ui/coins.png",
  };
}
export const modShopInfo = (x) =>
  `<h3>${esc(x.name || "Item")}</h3>${x.text ? `<p>${esc(x.text)}</p>` : ""}`;

let styled = "",
  linesFrom = null;
function looksStyle(looks) {
  const rules = [];
  if (looks.hide.length)
    rules.push(
      `${looks.hide
        .map((h) =>
          HIDE[h]
            .split(",")
            .map((s) => `${PAGE} ${s}`)
            .join(","),
        )
        .join(",")}{display:none!important}`,
    );
  const bg = asset(looks.background);
  if (bg)
    rules.push(
      `${PAGE}{background-image:url("${bg.replace(/"/g, "%22")}");background-size:cover;background-position:center}`,
    );
  const accent = cssColor(looks.accent);
  if (accent)
    rules.push(
      `${PAGE} h3{color:${accent}}${PAGE} .price-badge{border-color:${accent}}`,
    );
  return rules.join("\n");
}

// Items that open a mod menu (shop.json "menu"; mod_shop_items.stock gives them price 0 and "menu"/"button"), user Dec 11:
// "added items in the shop can also open a menu and be free to access". A tile says Open instead of a price and is not
// selected for BUY; a "button" item is a button beside Coin scorecard instead of a tile.
function menuItems(root, run, buttons) {
  let tiles = 0,
    shown = 0;
  (run?.shop || []).forEach((x, i) => {
    if (x.kind !== "mod") return;
    tiles++;
    if (!x.menu) {
      shown++;
      return;
    }
    const tile = root
      .querySelector(`.mod-shop-items [data-shop-item="${i}"]`)
      ?.closest(".shop-product");
    if (!tile) return;
    tile.dataset.modMenu = x.menu;
    tile.classList.add("mod-menu-item");
    tile.classList.remove("sold", "fx-cant-afford", "chosen");
    const badge = tile.querySelector(".price-badge");
    if (badge) badge.textContent = "Open";
    if (x.button) {
      tile.style.display = "none";
      if (
        buttons &&
        !buttons.querySelector(`[data-mod-menu-button="${CSS.escape(x.menu)}"]`)
      ) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "mod-shop-button";
        b.dataset.modMenuButton = x.menu;
        b.textContent = String(x.name || "Open");
        if (x.text) b.title = String(x.text);
        buttons.prepend(b);
      }
    } else shown++;
  });
  // Only buttons: no empty Specials row.
  if (tiles && !shown)
    for (const el of root.querySelectorAll(".mod-shop-heading,.mod-shop-items"))
      el.style.display = "none";
}
document.addEventListener(
  "click",
  (e) => {
    const el = e.target?.closest?.(".mod-menu-item,[data-mod-menu-button]");
    if (!el) return;
    // Before the shop's own handlers (they would select the tile for BUY or show its info).
    e.preventDefault();
    e.stopImmediatePropagation();
    openModMenu(el.dataset.modMenu || el.dataset.modMenuButton);
  },
  true,
);

// After each draw of the shop (renderShop): looks, then the code mods' "shop" event.
export function decorateShop(root, run, content) {
  const looks = content?.modShop;
  if (looks) {
    const css = looksStyle(looks);
    if (looks !== linesFrom) {
      linesFrom = looks;
      setLines(looks.lines);
    }
    if (css !== styled) {
      styled = css;
      let el = document.getElementById("mod-shop-looks");
      if (!el) {
        el = document.createElement("style");
        el.id = "mod-shop-looks";
        document.head.append(el);
      }
      el.textContent = css;
    }
    const page = root.querySelector(PAGE) || root;
    for (const [key, text] of Object.entries(looks.labels || {}))
      if (LABELS[key])
        for (const el of page.querySelectorAll(LABELS[key])) {
          const first = [...el.childNodes].find(
            (n) => n.nodeType === 3 && n.textContent.trim(),
          );
          if (first) first.textContent = String(text);
          else el.prepend(String(text));
        }
    if (looks.keeper) {
      const img = page.querySelector(".shop-counter .keeper img");
      if (img) img.src = asset(looks.keeper);
    }
    if (looks.keeper_name) {
      const k = page.querySelector(".shop-counter .keeper");
      k?.setAttribute("aria-label", looks.keeper_name);
      k?.querySelector("img")?.setAttribute("alt", looks.keeper_name);
    }
  }
  const buttons = root.querySelector(".shop-reference-buttons");
  menuItems(root, run, buttons);
  modEvents.emit("shop", {
    root,
    run,
    content,
    // addButton('Label', () => ...): a button beside the shop's Relics / Coin scorecard buttons, for this draw.
    addButton(label, onclick) {
      if (!buttons) return null;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "mod-shop-button";
      b.textContent = String(label);
      b.onclick = onclick;
      buttons.append(b);
      return b;
    },
  });
}
