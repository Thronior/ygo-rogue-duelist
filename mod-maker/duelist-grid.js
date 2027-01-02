// Duelists picked by their pictures (Discord, Dec 10: "how do i know which duelist belong to which number here?"; the
// user: "make it a grid with names and images you can click on (and select multiple)"). For fields that hold a list of
// duelists (game duelists by id as text, this mod's by key): relics' "Never offered to", packs' "Only in these
// duelists' shops", the roster's hidden duelists, shop items. Used by schemas.js, pages/shop.js and deck-shop-editor.js.
import { el } from "./form.js";
import { project } from "./store.js";
import { assetURL } from "./assets.js";
import { game } from "./schemas.js";
import { gameURL } from "./test-in-game.js";
import { depAssetURL } from "./deps.js";

// Every duelist a mod can name: {ref, name, picture, mod}.
// Tile.ref is the game duelist's id as text, or the mod duelist's key (what the mod files store). `opponents` also offers opponent-only mod duelists (playable: false).
export function duelistTiles({ opponents = false } = {}) {
  // Full URL of a game duelist picture, resolved against the game page the Mod Maker tests in (test-in-game.js); '' when unknown.
  const pictureURL = (sprite) => {
    if (!sprite) return "";
    const fromDependency = depAssetURL("assets/" + sprite);
    if (fromDependency) return fromDependency;
    try {
      return new URL("assets/" + sprite, gameURL()).href;
    } catch {
      return "";
    }
  };
  const out = game.characters.map((character) => ({
    ref: String(character.id),
    name: character.name,
    picture: pictureURL(character.sprite),
  }));
  for (const character of project.files["characters.json"]?.add || [])
    if (character.key && (opponents || character.playable !== false))
      out.push({
        ref: character.key,
        name: character.name || character.key,
        picture: character.sprite
          ? assetURL("assets/" + character.sprite) ||
            pictureURL(character.sprite)
          : "",
        mod: true,
      });
  return out;
}

// A Mod Maker form field (type 'custom', schemas.js style): obj[key] is the list of chosen refs as strings (left out
// when empty). filter(tile) limits the duelists offered. Imported by pages/shop.js, deck-shop-editor.js and schemas.js.
export function duelistsField({
  key,
  label,
  empty = "Nobody",
  hint,
  filter = () => true,
  changed = () => {},
}) {
  return {
    key,
    type: "custom",
    render: (obj) => {
      const wrap = el("div", { class: "field wide duelist-field" }),
        tiles = duelistTiles().filter(filter);
      // The refs currently stored on the object, as a Set of strings.
      const chosen = () => new Set((obj[key] || []).map(String));
      const summary = el("small", { class: "muted" }),
        grid = el("div", { class: "duelist-grid" });
      // Writes the chosen set back in tile order; an empty list removes the key from the file entirely.
      const save = (set) => {
        const list = tiles
          .map((tile) => tile.ref)
          .filter((ref) => set.has(ref));
        // Refs no longer known (a removed mod duelist) stay until taken out by hand.
        const unknown = (obj[key] || [])
          .map(String)
          .filter((ref) => !tiles.some((tile) => tile.ref === ref));
        const next = [...list, ...unknown];
        if (next.length) obj[key] = next;
        else delete obj[key];
        changed();
        draw();
      };
      function draw() {
        const picked = chosen();
        summary.textContent = picked.size
          ? `${picked.size} chosen: ${tiles
              .filter((tile) => picked.has(tile.ref))
              .map((tile) => tile.name)
              .join(", ")}`
          : empty;
        grid.replaceChildren(
          ...tiles.map((tile) => {
            const img = el("img", {
              alt: "",
              loading: "lazy",
              decoding: "async",
              src: tile.picture,
            });
            img.onerror = () => img.classList.add("no-pic");
            const button = el(
              "button",
              {
                type: "button",
                class: "duelist-tile" + (picked.has(tile.ref) ? " on" : ""),
                "aria-pressed": String(picked.has(tile.ref)),
                title: `${tile.name} (${tile.mod ? "key " : "ID "}${tile.ref})`,
              },
              img,
              el("span", { text: tile.name }),
              el("small", {
                class: "muted",
                text: tile.mod ? "this mod" : "#" + tile.ref,
              }),
            );
            button.onclick = () => {
              const set = chosen();
              if (set.has(tile.ref)) set.delete(tile.ref);
              else set.add(tile.ref);
              save(set);
            };
            return button;
          }),
        );
      }
      draw();
      wrap.append(
        el(
          "div",
          { class: "row duelist-head" },
          el("label", { text: label }),
          el(
            "button",
            {
              type: "button",
              class: "small",
              onclick: () => save(new Set(tiles.map((tile) => tile.ref))),
            },
            el("span", { text: "All" }),
          ),
          el(
            "button",
            { type: "button", class: "small", onclick: () => save(new Set()) },
            el("span", { text: "None" }),
          ),
        ),
        summary,
        grid,
      );
      if (hint) wrap.append(el("small", { class: "hint", text: hint }));
      return wrap;
    },
  };
}
