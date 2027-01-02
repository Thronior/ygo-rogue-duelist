// Packs picked by their pictures (user, 2026-12-10: "use pack images for the changing existing packs window, also allow
// to add a card to multiple packs at once on the card's edit screen itself"). Game packs show the game's pack picture
// (from the game the Maker tests in, like card pictures), the mod's packs their own picture. Used by schemas.js (card and
// pack fields) and deck-shop-editor.js. Writes cards/cards.json "packs" ([{pack, rarity}]); packs.json itself is edited elsewhere.
import { el } from "./form.js";
import { ask } from "./ui.js";
import { project } from "./store.js";
import { assetURL } from "./assets.js";
import { game } from "./schemas.js";
import { gameURL } from "./test-in-game.js";
import { depAssetURL } from "./deps.js";

// Every rarity a card can have in a pack (user, Dec 10: "add more rarity options to packs"). Common cards come from the
// pack's common slot, all others from its rare slot; the name is the card's label when the pack opens, and its kind
// the look: Super, Ultra (also Ultimate, Gold, Platinum) or Secret (also Ghost, Starlight, Collector's, Quarter
// Century) shine (android/web/src/packs/ultra-rarity.js shineOf). Rarer kinds are also pulled less often: RARITY_ODDS is each
// one's chance against a Rare's (user, Dec 10), the game's own table (android/web/src/mods/mod-merge.js RARITY_ODDS).
export const RARITIES = [
  "Common",
  "Rare",
  "Super Rare",
  "Super Parallel Rare",
  "Ultra Rare",
  "Ultra Parallel Rare",
  "Gold Rare",
  "Ultimate Rare",
  "Platinum Rare",
  "Secret Rare",
  "Prismatic Secret Rare",
  "Collector's Rare",
  "Quarter Century Secret Rare",
  "Ghost Rare",
  "Starlight Rare",
]; // most to least likely
export const RARITY_ODDS = {
  "Super Rare": 0.5,
  "Super Parallel Rare": 0.4,
  "Ultra Rare": 0.25,
  "Ultra Parallel Rare": 0.2,
  "Ultimate Rare": 0.15,
  "Gold Rare": 0.2,
  "Platinum Rare": 0.12,
  "Secret Rare": 0.1,
  "Prismatic Secret Rare": 0.08,
  "Collector's Rare": 0.06,
  "Quarter Century Secret Rare": 0.05,
  "Ghost Rare": 0.04,
  "Starlight Rare": 0.025,
};
// A menu entry: the name and, above Rare, its chance against a Rare's ("Ghost Rare · 4%").
export const rarityOption = (rarity) =>
  el("option", {
    value: rarity,
    text: RARITY_ODDS[rarity]
      ? `${rarity} · ${+(RARITY_ODDS[rarity] * 100).toFixed(1)}%`
      : rarity,
  });
export const RARITY_ODDS_HINT =
  "The % is how likely the card is to be pulled compared with a Rare card of the pack (100%). Common cards come from the common slots.";
// The mod's own packs: packs.json "add" entries ({id, name, ...}). Their picture is the mod file assets/packs/<id>.jpg.
const modPacks = () =>
  (project.files["packs.json"]?.add || []).filter((pack) => pack.id);
// Every pack a card can go in: [{id, name, mod}].
export const packList = () => [
  ...game.packs.map((pack) => ({ id: pack.id, name: pack.name })),
  ...modPacks().map((pack) => ({
    id: pack.id,
    name: pack.name || pack.id,
    mod: true,
  })),
];
// A pack's display name from its id (falls back to the id).
export const packName = (id) =>
  packList().find((pack) => pack.id === id)?.name || id;
// Picture URL of a pack: the mod's own asset, or the game's assets/packs/<id>.jpg on the game page being tested ('' if unknown).
export function packPicture(id) {
  if (modPacks().some((pack) => pack.id === id))
    return assetURL(`assets/packs/${id}.jpg`) || "";
  const fromDependency = depAssetURL(`assets/packs/${id}.jpg`);
  if (fromDependency) return fromDependency;
  try {
    return new URL(`assets/packs/${id}.jpg`, gameURL()).href;
  } catch {
    return "";
  }
}
// An <img> of the pack; gets class 'no-pic' (styles.css) when the picture fails to load.
export function packThumb(id, cls = "pack-thumb") {
  const img = el("img", {
    class: cls,
    alt: "",
    loading: "lazy",
    decoding: "async",
    src: packPicture(id),
  });
  img.onerror = () => img.classList.add("no-pic");
  return img;
}

// Opens a window of pack tiles. multi: several packs and a rarity (returns {ids, rarity}); otherwise one pack (returns
// its id). exclude: ids not offered. Returns null when cancelled.
export async function pickPacks({
  title,
  multi = false,
  exclude = [],
  confirm,
  rarity = false,
}) {
  const chosen = new Set(),
    state = { q: "", rarity: "Common" };
  const list = packList().filter((pack) => !exclude.includes(pack.id));
  const grid = el("div", { class: "pack-tiles" });
  // The dialog's confirm button, found in the DOM because ask() (ui.js) builds the modal itself.
  const confirmButton = () =>
    document.querySelector(".modal .modal-buttons .primary");
  // Enables the confirm button once a pack is chosen, and counts the chosen packs on it.
  const update = () => {
    const button = confirmButton();
    if (button) {
      button.disabled = !chosen.size;
      button.textContent =
        multi && chosen.size ? `${confirm} (${chosen.size})` : confirm;
    }
  };
  function draw() {
    const query = state.q.trim().toLowerCase();
    grid.replaceChildren(
      ...list
        .filter(
          (pack) =>
            !query ||
            pack.name.toLowerCase().includes(query) ||
            pack.id.toLowerCase().includes(query),
        )
        .map((pack) => {
          const tile = el(
            "button",
            {
              type: "button",
              class: "pack-tile" + (chosen.has(pack.id) ? " on" : ""),
              title: `${pack.name} (${pack.id})`,
              "aria-pressed": String(chosen.has(pack.id)),
            },
            packThumb(pack.id),
            el("span", { class: "pack-tile-name", text: pack.name }),
            el("small", {
              class: "muted",
              text: pack.mod ? `${pack.id} · this mod` : pack.id,
            }),
          );
          tile.onclick = () => {
            if (chosen.has(pack.id)) chosen.delete(pack.id);
            else {
              if (!multi) chosen.clear();
              chosen.add(pack.id);
            }
            draw();
            update();
          };
          return tile;
        }),
    );
  }
  const search = el("input", {
    type: "search",
    placeholder: "Search packs",
    "aria-label": "Search packs",
  });
  search.oninput = () => {
    state.q = search.value;
    draw();
  };
  const pickRarity = el(
    "select",
    { "aria-label": "Rarity" },
    ...RARITIES.map(rarityOption),
  );
  pickRarity.onchange = () => {
    state.rarity = pickRarity.value;
  };
  draw();
  // Wait one tick so the modal and its confirm button exist before disabling the button.
  setTimeout(update, 0);
  const answer = await ask({
    title,
    icon: "pack",
    text: [
      el(
        "div",
        { class: "row wrap pack-pick-head" },
        search,
        rarity
          ? el(
              "label",
              { class: "row" },
              el("span", { text: "Rarity" }),
              pickRarity,
            )
          : null,
      ),
      grid,
    ],
    buttons: [
      { label: "Cancel", value: null },
      { label: confirm, value: true, kind: "primary" },
    ],
  });
  if (!answer || !chosen.size) return null;
  return multi ? { ids: [...chosen], rarity: state.rarity } : [...chosen][0];
}

// The card's "In packs" (cards/cards.json add[].packs: [{pack, rarity}]): one row per pack with its picture and rarity,
// and "Put it in packs…" to add several at once.
export function cardPacksField(card, rerender, changed) {
  const box = el(
    "fieldset",
    { class: "list card-packs" },
    el("div", { class: "list-head" }, el("strong", { text: "In packs" })),
  );
  const entries = () =>
    (Array.isArray(card.packs) ? card.packs : []).map((entry) =>
      typeof entry === "string" ? { pack: entry } : entry,
    );
  const save = (list) => {
    if (list.length) card.packs = list;
    else delete card.packs;
    changed();
    rerender();
  };
  const rows = entries();
  if (!rows.length)
    box.append(
      el("p", {
        class: "muted",
        text: "In no pack yet. Packs list the cards a duelist can open.",
      }),
    );
  rows.forEach((entry, i) => {
    const raritySelect = el(
      "select",
      { "aria-label": "Rarity" },
      ...RARITIES.map(rarityOption),
    );
    raritySelect.value = entry.rarity || "Common";
    raritySelect.onchange = () => {
      const list = entries();
      list[i] = { ...list[i], rarity: raritySelect.value };
      if (raritySelect.value === "Common") delete list[i].rarity;
      save(list);
    };
    box.append(
      el(
        "div",
        { class: "card-pack-row" },
        packThumb(entry.pack),
        el("span", {
          class: "card-pack-name",
          text: entry.pack
            ? `${packName(entry.pack)} (${entry.pack})`
            : "No pack chosen",
        }),
        raritySelect,
        el(
          "button",
          {
            type: "button",
            class: "danger",
            title: "Take it out of this pack",
            onclick: () => save(entries().filter((_, j) => j !== i)),
          },
          el("span", { text: "×" }),
        ),
      ),
    );
  });
  if (rows.some((entry) => entry.rarity && entry.rarity !== "Common"))
    box.append(el("small", { class: "hint", text: RARITY_ODDS_HINT }));
  box.append(
    el(
      "button",
      {
        type: "button",
        class: "add",
        onclick: async () => {
          const picked = await pickPacks({
            title: "Put the card in packs",
            multi: true,
            rarity: true,
            confirm: "Put it in these packs",
            exclude: entries().map((entry) => entry.pack),
          });
          if (!picked) return;
          save([
            ...entries(),
            ...picked.ids.map((pack) =>
              picked.rarity === "Common"
                ? { pack }
                : { pack, rarity: picked.rarity },
            ),
          ]);
        },
      },
      el("span", { text: "+ Put it in packs…" }),
    ),
  );
  return box;
}
