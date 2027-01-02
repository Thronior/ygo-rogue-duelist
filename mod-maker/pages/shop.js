// The Shop page (shop.json, user 2026-12-10: "allow for modding the shop itself, adding new options to it, etc. this will
// be mostly with code but add some code free functions especially for UI changes"). New things to buy, price changes
// and the shop screen's looks, without code; hooks.py's on_shop_stocked / on_shop_item_bought and code/main.js's
// api.on('shop', ...) do the rest (docs/modding/MODDING.md, "The shop").
// Writes the mod's shop.json: {"items": [...], "prices": {...}, "ui": {...}}. The game reads "items" and "prices" in
// mod_shop_items.py and "ui" in android/web/mod-shop-ui.js (keys: lines, keeper_name, keeper, background, accent, hide,
// labels), so those field names must not change. Imported by schemas.js, which lists SHOP_PAGE with the other pages.
import { el, form, reveal } from "../form.js";
import { cardPicker } from "../card-picker.js";
import { duelistsField } from "../duelist-grid.js";
import { relicOptions } from "../pickers.js";
import { shopPreview } from "./shop-preview.js";
import { project } from "../store.js";
import { depMenus } from "../deps.js";
import { toast } from "../ui.js";
import { icon } from "../icons.js";

// Marks the project changed (schemas.js hands in its own function); used by the pickers that edit data directly.
let changed = () => {};
// Called once by schemas.js.
export function setShopChange(fn) {
  changed = fn;
}
// A custom field that edits a sub-object (obj[key], created when missing) as a titled box of fields from make(inner).
const group = (title, make) => (obj, rerender, key) => {
  const inner = (obj[key] ??= {});
  const box = el(
    "fieldset",
    { class: "list wide" },
    el("div", { class: "list-head" }, el("strong", { text: title })),
    form(make(inner), inner, rerender),
  );
  return box;
};
// A picture field (a file under assets/shop/ in the mod).
const picture = (key, label) => ({
  key,
  label,
  type: "asset",
  kind: "image",
  placeholder: "assets/shop/my-picture.png",
  suggest: (obj, file) => "assets/shop/" + file.name,
});

// The price a new item starts with (and shows with in its title before one is set), in coins.
const DEFAULT_ITEM_PRICE = 30;
// What buying an item does (mod_shop_items.py "gives").
function givesBox(item, rerender) {
  const gives = (item.gives ??= {});
  // The card ids of one list: 'from' is the random pool (gives.random_cards.from), anything else the fixed gives.cards.
  const ids = (key) => () =>
    (key === "from" ? gives.random_cards?.from : gives.cards) || [];
  // Stores a list back, removing empty fields so the saved shop.json stays small.
  const set = (key, list) => {
    if (key === "from") {
      if (list.length) (gives.random_cards ??= { n: 1 }).from = list;
      else if (gives.random_cards) delete gives.random_cards.from;
    } else if (list.length) gives.cards = list;
    else delete gives.cards;
  };
  // Describes one group for the card picker.
  const pick = (key) => ({
    label: key === "from" ? "Random card from" : "Gives these cards",
    short: key === "from" ? "Random" : "Gives",
    ids: ids(key),
    add: (id) => {
      set(key, [...ids(key)(), id]);
    },
    remove: (id) => {
      set(
        key,
        ids(key)().filter((cardId) => Number(cardId) !== Number(id)),
      );
    },
  });
  return el(
    "fieldset",
    { class: "list wide shop-gives" },
    el("div", { class: "list-head" }, el("strong", { text: "Buying it" })),
    form(
      [
        { key: "lp", label: "Gain LP", type: "number", min: 0, step: 100 },
        { key: "lose_lp", label: "Lose LP", type: "number", min: 0, step: 100 },
        { key: "coins", label: "Gain coins", type: "number", min: 0 },
        {
          key: "reset_rerolls",
          label: "The next reroll costs 10 again",
          type: "bool",
        },
        {
          key: "relic",
          label: "Gives a relic",
          type: "select",
          options: () => relicOptions(),
        },
      ],
      gives,
      rerender,
    ),
    el("p", {
      class: "hint",
      text: "Cards: the first list is given as it is; from the second, the item gives random cards (any card when the list is empty).",
    }),
    // random_cards = {from: [ids], n}: n random cards, from the list or (empty list) from any card.
    ((randomCards) =>
      form(
        [
          {
            key: "n",
            label: "How many random cards",
            type: "number",
            min: 0,
            max: 20,
            after: () => {
              if (randomCards.n || randomCards.from?.length)
                gives.random_cards = randomCards;
              else delete gives.random_cards;
            },
          },
        ],
        randomCards,
        rerender,
      ))(gives.random_cards || {}),
    cardPicker({
      groups: [pick("cards"), pick("from")],
      onChange: () => changed(),
    }),
    el("p", {
      class: "hint",
      text: "Leave everything empty when your code does what the item does (hooks.py on_shop_item_bought).",
    }),
  );
}

// Items that open a menu (user, Dec 11: "added items in the shop can also open a menu and be free to access. For example
// players should be able to add a button to the shop that lets them trade cards for money or random other cards"): the
// mod's menus (Menus page), and a ready-made card trader to start from.
const menuOptions = () => [
  ...Object.entries(project.files["menus.json"]?.menus || {}).map(
    ([id, menu]) => [id, menu?.title ? `${menu.title} (${id})` : id],
  ),
  ...depMenus(),
];
// The ready-made card trader menu (menus.json format).
const TRADER = {
  title: "Card trader",
  items: [
    { text: "Trade the cards you do not need. Cards in your deck stay." },
    {
      button: "Sell 1 card for 10 coins",
      do: [{ trade_cards: { n: 1 }, coins_per_card: 10 }],
    },
    {
      button: "Trade 3 cards for 1 random card",
      do: [{ trade_cards: { n: 3 }, random_cards: { n: 1 } }],
    },
    {
      button: "Sell up to 5 monsters for 5 coins each",
      do: [
        {
          trade_cards: { n: 5, up_to: true, kind: "monster" },
          coins_per_card: 5,
        },
      ],
    },
  ],
};
// Adds a copy of TRADER to menus.json under a free id, and a shop button that opens it.
function addTrader(shop, rerender) {
  const menus = ((project.files["menus.json"] ??= {}).menus ??= {});
  let id = "card_trader";
  for (let n = 2; menus[id]; n++) id = `card_trader_${n}`;
  menus[id] = structuredClone(TRADER);
  const item = {
    id,
    name: "Card trader",
    text: "Trade cards for coins or new cards.",
    menu: id,
    button: true,
  };
  (shop.items ??= []).push(item);
  reveal(item);
  changed();
  rerender();
  toast(
    `Added a Card trader button and its menu "${id}" (Menus page: change what it trades).`,
    {
      level: "ok",
      seconds: 6,
    },
  );
}

// [key, label] of each shopkeeper speech moment: the keys of ui.lines in shop.json.
const LINE_KINDS = [
  ["welcome", "When the shop opens"],
  ["reroll", "After a reroll"],
  ["pack", "After buying packs"],
  ["single", "After buying cards"],
  ["relic", "After buying a relic"],
  ["premiumRelic", "After buying a relic of 120+ coins"],
  ["ultra", "After buying an Ultra Rare"],
  ["mixed", "After buying several kinds"],
  ["poke", "When he is poked"],
  ["empty", "A shop with nothing to sell"],
];
// [key, label] of each shop part a mod can hide: the values of ui.hide in shop.json (mod-shop-ui.js maps them to CSS).
const HIDE = [
  ["reroll", "Reroll buttons"],
  ["buy_all", "Buy all"],
  ["singles", "Single cards"],
  ["packs", "Booster packs"],
  ["relics", "Relics"],
  ["balance", "Coin balance"],
  ["scorecard", "Coin scorecard"],
  ["relic_ledger", "Relics button"],
  ["tour", "Shop tour button"],
  ["keeper", "The shopkeeper"],
];
// One textarea per speech moment; one line per row, the shopkeeper picks one at random. Empty rows are dropped, and
// an empty moment is removed so the game's own lines stay.
function linesBox(ui, rerender) {
  return el(
    "fieldset",
    { class: "list wide" },
    el(
      "div",
      { class: "list-head" },
      el("strong", { text: "What the shopkeeper says" }),
    ),
    el("p", {
      class: "hint",
      text: "One line per row; he picks one at random. Empty keeps the game's lines.",
    }),
    ...LINE_KINDS.map(([kind, label]) => {
      const box = el("textarea", { rows: 2, placeholder: "Game lines" });
      box.value = (ui.lines?.[kind] || []).join("\n");
      box.onchange = () => {
        const list = box.value
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        if (list.length) (ui.lines ??= {})[kind] = list;
        else if (ui.lines) {
          delete ui.lines[kind];
          if (!Object.keys(ui.lines).length) delete ui.lines;
        }
        changed();
      };
      return el("label", { class: "field" }, el("span", { text: label }), box);
    }),
  );
}

// The page definition schemas.js lists: fields of shop.json. 'items' make a list; prices (multipliers, 1 = the game's
// price) and ui are custom boxes that create their objects on first edit.
export const SHOP_PAGE = {
  id: "shop",
  title: "Shop",
  icon: "coin",
  file: "shop.json",
  fields: [
    // The shop in 16:9 and portrait, edited in place (shop-preview.js).
    {
      key: "_preview",
      type: "custom",
      render: (shop, rerender) => shopPreview(shop, rerender, () => changed()),
    },
    {
      key: "_trader",
      type: "custom",
      render: (shop, rerender) =>
        el(
          "div",
          { class: "row wrap wide" },
          el(
            "button",
            { type: "button", onclick: () => addTrader(shop, rerender) },
            icon("plus"),
            el("span", {
              text: "Add a card trader (sell cards, trade them for random cards)",
            }),
          ),
        ),
    },
    {
      key: "items",
      label: "Things to buy",
      icon: "coin",
      type: "list",
      itemLabel: "Item",
      addLabel: "Add something to sell",
      make: () => ({ price: DEFAULT_ITEM_PRICE, gives: {} }),
      thumb: () => null,
      title: (item) =>
        `${item.name || "New item"} · ${item.menu ? (item.button ? "button, opens a menu" : "free, opens a menu") : `${item.price ?? DEFAULT_ITEM_PRICE} coins`}`,
      fields: [
        {
          key: "name",
          label: "Name",
          type: "text",
          placeholder: "Healer's tent",
        },
        { key: "id", label: "ID", type: "text", placeholder: "tent" },
        {
          key: "text",
          label: "Text",
          type: "textarea",
          placeholder: "Gain 1000 LP.",
        },
        {
          key: "menu",
          label: "Opens a menu (free)",
          type: "select",
          empty: "No: it is bought",
          options: menuOptions,
          rerender: true,
          hint: "A menu of this mod (Menus page). The item is free and opens it as often as the player likes; the menu's buttons cost and give things (Costs: coins, LP, cards handed over).",
        },
        {
          key: "button",
          label:
            "Show it as a button (beside Coin scorecard) instead of a tile",
          type: "bool",
          show: (item) => !!item.menu,
        },
        {
          key: "price",
          label: "Price (coins)",
          type: "number",
          min: 0,
          show: (item) => !item.menu,
        },
        picture("icon", "Picture"),
        {
          key: "chance",
          label: "How often a shop has it (0-1)",
          type: "number",
          min: 0,
          max: 1,
          step: 0.05,
          placeholder: "1",
        },
        {
          key: "limit",
          label: "Bought at most (per run)",
          type: "number",
          min: 1,
          placeholder: "No limit",
          show: (item) => !item.menu,
        },
        duelistsField({
          key: "characters",
          label: "Only in these duelists' shops",
          empty: "Every duelist",
          changed: () => changed(),
        }),
        {
          key: "unlock",
          label: "Locked until (achievement JSON)",
          type: "json",
          placeholder: '{"achievement": "boss-hunter"}',
        },
        {
          key: "_gives",
          type: "custom",
          show: (item) => !item.menu,
          render: (item, rerender) => givesBox(item, rerender),
        },
      ],
    },
    {
      key: "prices",
      type: "custom",
      render: (shop, rerender) =>
        group("Prices (1 = the game's price, 2 = double)", () => [
          {
            key: "single",
            label: "Single cards",
            type: "number",
            min: 0,
            step: 0.1,
          },
          { key: "pack", label: "Packs", type: "number", min: 0, step: 0.1 },
          { key: "deck", label: "Decks", type: "number", min: 0, step: 0.1 },
          { key: "relic", label: "Relics", type: "number", min: 0, step: 0.1 },
          {
            key: "reroll",
            label: "Rerolls",
            type: "number",
            min: 0,
            step: 0.1,
          },
        ])(shop, rerender, "prices"),
    },
    {
      key: "ui",
      type: "custom",
      render: (shop, rerender) => {
        const ui = (shop.ui ??= {});
        return el(
          "div",
          { class: "wide" },
          group("The shop screen", () => [
            {
              key: "keeper_name",
              label: "Shopkeeper's name",
              type: "text",
              placeholder: "Pegasus",
            },
            picture("keeper", "Shopkeeper picture"),
            picture("background", "Background picture"),
            {
              key: "accent",
              label: "Heading colour",
              type: "text",
              placeholder: "#bcdff6",
            },
            {
              key: "hide",
              label: "Hidden",
              type: "chips",
              options: HIDE,
              addLabel: "Hide a part…",
              empty: "Nothing hidden",
            },
          ])(shop, rerender, "ui"),
          group("New titles", () =>
            [
              ["featured", "Featured stock"],
              ["general", "General stock"],
              ["packs", "Booster packs"],
              ["relics", "Relics"],
              ["specials", "Specials (your items)"],
              ["buy", "BUY"],
              ["reroll", "REROLL"],
            ].map(([key, placeholder]) => ({
              key,
              label: placeholder,
              type: "text",
              placeholder,
            })),
          )(ui, rerender, "labels"),
          linesBox(ui, rerender),
        );
      },
    },
  ],
};
