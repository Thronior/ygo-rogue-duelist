// What the shop will look like, in 16:9 and in portrait (user, Dec 11: "add an image of what the shop will look like in
// 16:9 and portrait mode. That way players can see where the new items show up and can edit things as well").
// A drawing of the game's shop screen (android/web/mobile.js renderShop, mobile.css .shop-compact), not the game
// itself: the stock is an example, the mod's own things (Specials, titles, lines, pictures, colour, hidden parts,
// prices) are the mod's. In the drawing: titles and the shopkeeper's line are edited in place, the eye on a part hides
// or shows it, a Special opens its settings, the pictures lead to their fields.
import { el, reveal } from "../form.js";
import { icon } from "../icons.js";
import { assetURL } from "../assets.js";
import { game } from "../schemas.js";
import { gameURL } from "../test-in-game.js";
import { peekable } from "../card-peek.js";

// A path of the game (pictures under assets/) as a full address on the game's site (test-in-game.js gameURL), or ''.
const fromGame = (path) => {
  try {
    return new URL(path, gameURL()).href;
  } catch {
    return "";
  }
};
// Example stock. Featured: Dark Magician, Blue-Eyes White Dragon, Kuriboh, Celtic Guardian, Summoned Skull. General:
// Mystical Elf, Gaia The Fierce Knight, Red-Eyes Black Dragon, Harpie Lady, Dark Magician Girl.
const CARDS = [
  46986414, 89631139, 40640057, 91152256, 70781052, 15025844, 6368038, 74677422,
  76812113, 38033121,
];
// Example relics with example prices.
const RELICS = [
  ["Diamond Ankh", 75],
  ["Millennium Eye", 100],
  ["Fusion Dividend", 90],
];
// The game's words (mobile.js), shown when the mod leaves them.
const TITLES = {
  featured: "Featured stock",
  general: "General stock",
  packs: "Booster packs",
  relics: "Relics",
  specials: "Specials",
  buy: "BUY",
  reroll: "REROLL",
};
// The game's own welcome line.
const WELCOME = "Step right up! Everything is for sale.";

// The game's title colour (pastel blue), used when the mod sets none.
const DEFAULT_ACCENT = "#bcdff6";
// The price of a new item, in coins (as pages/shop.js).
const DEFAULT_ITEM_PRICE = 30;
let current = null; // {box, draw}: the preview on screen, redrawn when the page's fields change
let timer = 0;
document.addEventListener("input", later, true);
document.addEventListener("change", later, true);
// Redraws the preview 150 ms after the last edit made outside it (edits inside it redraw the page themselves).
function later(event) {
  if (!current?.box.isConnected || current.box.contains(event.target)) return;
  clearTimeout(timer);
  timer = setTimeout(() => current?.box.isConnected && current.draw(), 150);
}

// Scrolls to a field of the Shop page by its label and lights it up.
function goToField(text) {
  const label = [
    ...document.querySelectorAll("main label, main .list-head strong"),
  ].find((candidate) => candidate.textContent.trim() === text);
  const field = label?.closest(".field,fieldset") || label;
  if (!field) return;
  field.scrollIntoView({ block: "center", behavior: "smooth" });
  // Reading offsetWidth restarts the flash animation when it is already on.
  field.classList.remove("flash");
  void field.offsetWidth;
  field.classList.add("flash");
  field
    .querySelector("input,select,textarea,button")
    ?.focus({ preventScroll: true });
}

// The Shop page's preview section (pages/shop.js): rerender redraws the page, changed marks the project changed.
export function shopPreview(shop, rerender, changed) {
  const box = el("section", { class: "shop-preview wide" });
  const draw = () =>
    box.replaceChildren(...view(shop, rerender, changed, draw));
  current = { box, draw };
  draw();
  return box;
}

// The preview's children: a head with the title colour picker, a hint, then the 16:9 and portrait drawings.
function view(shop, rerender, changed, draw) {
  const ui = shop.ui || {},
    hidden = new Set(ui.hide || []),
    items = shop.items || [];
  // A part's title: the mod's (shop.json ui.labels) or the game's word.
  const title = (key) => ui.labels?.[key] || TITLES[key];
  // An example price times the mod's factor for that kind (shop.json prices: single, pack, relic, reroll).
  const price = (base, kind) =>
    Math.max(0, Math.round(base * (Number(shop.prices?.[kind]) || 1)));
  const accent = /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|[a-z]+)$/i.test(
    String(ui.accent || ""),
  )
    ? ui.accent
    : DEFAULT_ACCENT;
  const background = assetURL(ui.background);

  // A title written in place: empty or the game's own word gives the game's back.
  const heading = (key, tag = "h3") => {
    const titleNode = el(tag, {
      class: "sp-title",
      contenteditable: "plaintext-only",
      spellcheck: "false",
      title: "Click to rename",
      text: title(key),
    });
    titleNode.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        titleNode.blur();
      }
    };
    titleNode.onblur = () => {
      const text = titleNode.textContent.trim();
      if (text === title(key)) return;
      const labels = ((shop.ui ??= {}).labels ??= {});
      if (!text || text === TITLES[key]) delete labels[key];
      else labels[key] = text;
      if (!Object.keys(labels).length) delete shop.ui.labels;
      changed();
      rerender();
    };
    return titleNode;
  };
  // A part the mod can hide: shown faded with a crossed eye, so it can be brought back.
  const part = (key, node, cls = "") => {
    const off = hidden.has(key);
    const eye = el(
      "button",
      {
        type: "button",
        class: "sp-eye",
        title: off
          ? "Hidden in this mod: click to show it"
          : "Click to hide this in the shop",
        "aria-pressed": String(off),
        onclick: (event) => {
          event.stopPropagation();
          const list = new Set((shop.ui ??= {}).hide || []);
          off ? list.delete(key) : list.add(key);
          if (list.size) shop.ui.hide = [...list];
          else delete shop.ui.hide;
          changed();
          rerender();
        },
      },
      icon(off ? "eye-off" : "eye"),
    );
    return el(
      "div",
      { class: "sp-part" + (off ? " sp-off" : "") + (cls ? " " + cls : "") },
      node,
      eye,
    );
  };
  // A coin price tag.
  const badge = (coins) =>
    el("span", { class: "sp-price" }, el("i"), String(coins));
  // One card of a shelf at an example base price.
  const card = (id, basePrice) =>
    peekable(
      el(
        "div",
        { class: "sp-card" },
        el("img", {
          src: fromGame(`assets/cards/${id}.jpg`),
          alt: "",
          decoding: "async",
        }),
        badge(price(basePrice, "single")),
      ),
      id,
    );
  // A shelf of cards at example prices (15, the third card 25).
  const shelf = (ids) =>
    el(
      "div",
      { class: "sp-shelf" },
      ...ids.map((id, i) => card(id, i === 2 ? 25 : 15)),
    );
  // The first n of the game's shop packs (no Draft-only ones) at an example price of 35.
  const packs = (count) =>
    el(
      "div",
      { class: "sp-packs" },
      ...game.packs
        .filter((pack) => !pack.draft_only)
        .slice(0, count)
        .map((pack) =>
          el(
            "div",
            { class: "sp-pack" },
            el("img", {
              src: fromGame(`assets/packs/${pack.id}.jpg`),
              alt: "",
              decoding: "async",
            }),
            badge(price(35, "pack")),
          ),
        ),
    );
  const relics = () =>
    el(
      "div",
      { class: "sp-relics" },
      ...RELICS.map(([name, basePrice]) =>
        el(
          "div",
          { class: "sp-relic" },
          badge(price(basePrice, "relic")),
          icon("relic"),
          el("small", { text: name }),
        ),
      ),
    );
  // The mod's shop.json items that are not menu buttons (those join the button row), then a tile that adds a new item.
  const specials = () =>
    el(
      "div",
      { class: "sp-relics sp-specials" },
      ...items
        .filter((item) => !(item.menu && item.button))
        .map((item) =>
          el(
            "button",
            {
              type: "button",
              class: "sp-relic sp-special",
              title: "Open its settings",
              onclick: () => {
                reveal(item);
                rerender();
              },
            },
            item.menu
              ? el("span", { class: "sp-price sp-open", text: "Open" })
              : badge(Math.round(Number(item.price ?? DEFAULT_ITEM_PRICE))),
            item.icon && assetURL(item.icon)
              ? el("img", { src: assetURL(item.icon), alt: "" })
              : el("img", { src: fromGame("assets/ui/coins.png"), alt: "" }),
            el("small", { text: item.name || "New item" }),
            item.chance != null && Number(item.chance) < 1
              ? el("span", {
                  class: "sp-chance",
                  text: `${Math.round(Number(item.chance) * 100)}%`,
                })
              : null,
          ),
        ),
      el(
        "button",
        {
          type: "button",
          class: "sp-relic sp-add",
          title: "Add something to sell",
          onclick: () => {
            const list = (shop.items ??= []);
            const item = { price: DEFAULT_ITEM_PRICE, gives: {} };
            list.push(item);
            reveal(item);
            changed();
            rerender();
          },
        },
        icon("plus"),
        el("small", { text: "Sell something" }),
      ),
    );
  // Reroll and Buy, the coin balance (an example 243), the shopkeeper picture. A part's key is the name shop.json
  // ui.hide uses (the game's mod-shop-ui.js), so the keys must stay as the game's.
  const reroll = () =>
    part(
      "reroll",
      el(
        "div",
        { class: "sp-reroll" },
        heading("reroll", "b"),
        badge(price(10, "reroll")),
      ),
    );
  const buy = () =>
    el("div", { class: "sp-buy" }, heading("buy", "b"), badge(0));
  const balance = () =>
    part(
      "balance",
      el(
        "div",
        { class: "sp-balance" },
        el("img", { src: fromGame("assets/ui/coins.png"), alt: "" }),
        el("strong", { text: "243" }),
      ),
    );
  const keeper = () =>
    part(
      "keeper",
      el(
        "button",
        {
          type: "button",
          class: "sp-keeper",
          title: "The shopkeeper picture (click to change it)",
          onclick: () => goToField("Shopkeeper picture"),
        },
        el("img", {
          src: assetURL(ui.keeper) || fromGame("assets/shopkeeper.png"),
          alt: ui.keeper_name || "Shopkeeper",
        }),
      ),
    );
  // The shopkeeper's welcome line, edited in place: it is shop.json ui.lines.welcome[0] (empty or the game's line
  // removes it).
  const bubble = () => {
    const lines = ui.lines?.welcome || [];
    const line = el("p", {
      class: "sp-bubble",
      contenteditable: "plaintext-only",
      spellcheck: "false",
      title: "What he says when the shop opens (click to write it)",
      text: lines[0] || WELCOME,
    });
    line.onkeydown = (event) => {
      if (event.key === "Enter") {
        event.preventDefault();
        line.blur();
      }
    };
    line.onblur = () => {
      const text = line.textContent.trim();
      if (text === (lines[0] || WELCOME)) return;
      const shopUi = (shop.ui ??= {});
      if (!text || text === WELCOME) {
        if (shopUi.lines) {
          const rest = (shopUi.lines.welcome || []).slice(1);
          if (rest.length) shopUi.lines.welcome = rest;
          else delete shopUi.lines.welcome;
          if (!Object.keys(shopUi.lines).length) delete shopUi.lines;
        }
      } else (shopUi.lines ??= {}).welcome = [text, ...lines.slice(1)];
      changed();
      rerender();
    };
    return line;
  };
  // Items that open a menu as a button (shop.json "button"): before the game's buttons, like mod-shop-ui.js menuItems.
  const modButtons = () =>
    items
      .filter((item) => item.menu && item.button)
      .map((item) =>
        el(
          "button",
          {
            type: "button",
            class: "sp-button sp-mod-button",
            title: "Opens a menu: click for its settings",
            onclick: () => {
              reveal(item);
              rerender();
            },
          },
          item.name || "Button",
        ),
      );
  // The button row: the mod's menu buttons, then the game's (tour "?", Coin scorecard, Relics, Buy all).
  const buttons = () =>
    el(
      "div",
      { class: "sp-buttons" },
      ...modButtons(),
      part("tour", el("span", { class: "sp-button", text: "?" })),
      part(
        "scorecard",
        el("span", { class: "sp-button", text: "Coin scorecard" }),
      ),
      part("relic_ledger", el("span", { class: "sp-button", text: "Relics" })),
      part("buy_all", el("span", { class: "sp-button", text: "Buy all" })),
    );
  // Featured and general singles and `packCount` packs.
  const stock = (packCount) =>
    el(
      "div",
      { class: "sp-stock" },
      part(
        "singles",
        el(
          "div",
          { class: "sp-section" },
          heading("featured"),
          shelf(CARDS.slice(0, 5)),
        ),
      ),
      part(
        "singles",
        el(
          "div",
          { class: "sp-section" },
          heading("general"),
          shelf(CARDS.slice(5)),
        ),
      ),
      part(
        "packs",
        el("div", { class: "sp-section" }, heading("packs"), packs(packCount)),
      ),
    );
  // Relics, then the mod's Specials.
  const shelfSide = () => [
    part(
      "relics",
      el("div", { class: "sp-section" }, heading("relics"), relics()),
    ),
    el(
      "div",
      { class: "sp-section sp-mod", title: "Your things to buy show up here" },
      heading("specials"),
      specials(),
    ),
  ];
  // One drawn screen ('wide' or 'tall') in the mod's title colour and background picture; double-clicking the
  // background goes to its field.
  const screen = (kind, content) => {
    const screenNode = el(
      "div",
      { class: "sp-screen sp-" + kind, style: `--sp-accent:${accent}` },
      ...content,
    );
    if (background) {
      screenNode.style.backgroundImage = `linear-gradient(#0b1b2466,#0b1b2466),url("${background}")`;
    }
    screenNode.ondblclick = (event) => {
      if (event.target === screenNode) goToField("Background picture");
    };
    return screenNode;
  };
  // The portrait screen's top bar (example victories and LP).
  const top = () =>
    el(
      "div",
      { class: "sp-top" },
      el("span", { class: "sp-victories", text: "VICTORIES 1 / 9" }),
      el("span", { class: "sp-grow" }),
      el("span", { class: "sp-lp", text: "8,000 LP" }),
    );

  const wide = screen("wide", [
    stock(3),
    el(
      "aside",
      { class: "sp-side" },
      el(
        "div",
        { class: "sp-topright" },
        el("span", { class: "sp-lp", text: "8,000 LP" }),
        balance(),
      ),
      el(
        "div",
        { class: "sp-counter" },
        keeper(),
        bubble(),
        el(
          "div",
          { class: "sp-actions" },
          el("span", { class: "sp-edit", text: "Edit deck" }),
          reroll(),
          buy(),
        ),
        el("span", { class: "sp-next" }, icon("play")),
      ),
      ...shelfSide(),
      buttons(),
    ),
  ]);
  const tall = screen("tall", [
    top(),
    stock(2),
    el("aside", { class: "sp-side" }, ...shelfSide(), buttons()),
    el(
      "div",
      { class: "sp-counter" },
      balance(),
      el("span", { class: "sp-edit", text: "Edit deck" }),
      reroll(),
      buy(),
      el("span", { class: "sp-next" }, icon("play")),
    ),
  ]);

  const accentPick = el("input", {
    type: "color",
    value: /^#[0-9a-f]{6}$/i.test(accent) ? accent : DEFAULT_ACCENT,
    "aria-label": "Heading colour",
  });
  accentPick.onchange = () => {
    (shop.ui ??= {}).accent = accentPick.value;
    changed();
    rerender();
  };
  return [
    el(
      "div",
      { class: "list-head" },
      icon("coin"),
      el("strong", { text: "Preview of the shop" }),
      el("span", { class: "grow" }),
      el(
        "label",
        { class: "sp-accent", title: "The colour of the shop's titles" },
        el("span", { text: "Titles" }),
        accentPick,
      ),
    ),
    el("p", {
      class: "hint",
      text: "An example stock with your changes: click a title or the shopkeeper's line to rewrite it, the eye on a part to hide or show it, a Special to open its settings, the shopkeeper to change his picture (double-click the background for the background picture). Prices follow your price changes.",
    }),
    el(
      "div",
      { class: "sp-frames" },
      el(
        "figure",
        {},
        el("div", { class: "sp-fit sp-fit-wide" }, wide),
        el("figcaption", { text: "16:9 (computers, phones held sideways)" }),
      ),
      el(
        "figure",
        {},
        el("div", { class: "sp-fit sp-fit-tall" }, tall),
        el("figcaption", {
          text: "Portrait (phones held upright): no shopkeeper picture",
        }),
      ),
    ),
  ];
}
