// Line icons (24 × 24, drawn with the text colour) for the sidebar, the home page and buttons.
// Imported by app.js, form.js, ui.js, card-studio.js and most pages and editors (icon(name) and cardIcon(card)).
// P maps an icon name to one SVG path; an unknown name falls back to the "file" icon.
const P = {
  home: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  info: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7.5v.5",
  card: "M6 2.5h12a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1zM8 5.5h8v7H8zM8 15.5h8M8 18h5",
  pack: "M5 4h14l-1.5 16h-11zM5 4l2-2h10l2 2M9 9h6M9 12.5h6",
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 6.5v11M14.5 9.5c0-1.1-1.1-1.8-2.5-1.8s-2.5.7-2.5 1.8 1.1 1.6 2.5 1.9 2.5.9 2.5 2-1.1 1.9-2.5 1.9-2.5-.8-2.5-1.9",
  duelist:
    "M12 3.5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4.5 21c.7-4.2 3.8-7 7.5-7s6.8 2.8 7.5 7",
  curse:
    "M12 3a7 7 0 0 0-7 7v3.5l2 2V20h10v-4.5l2-2V10a7 7 0 0 0-7-7zM9 10.5h.01M15 10.5h.01M10 20v-3M14 20v-3",
  relic: "M12 2.5l3 5.5 6 1-4.3 4.3 1 6.2L12 16.6l-5.7 2.9 1-6.2L3 9l6-1z",
  odds: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  rule: "M5 3h11l3 3v15H5zM8.5 9h7M8.5 13h7M8.5 17h4",
  boss: "M4 18h16l1-11-5 4-4-7-4 7-5-4zM4 21h16",
  level: "M4 20h4v-5h4v-5h4V5h4",
  route:
    "M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM7 17h6a3 3 0 0 0 0-6h-2a3 3 0 0 1 0-6h6",
  trophy:
    "M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.5c0 3 1.5 5 4 5M17 6h3.5c0 3-1.5 5-4 5M12 14v4M8 21h8M9.5 18h5",
  event: "M13 2L4.5 13.5H11L10 22l8.5-11.5H12z",
  menu: "M4 4h16v16H4zM4 9h16M8 13h8M8 16.5h5",
  screen: "M3 4h18v12H3zM8 20h8M12 16v4M7 8h6M7 11h10",
  image: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 8.5a1.5 1.5 0 1 1 0 .01",
  sound: "M4 9h4l5-4v14l-5-4H4zM16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12",
  text: "M4 5h16M12 5v15M8 20h8M3 13l2.5-6 2.5 6M3.8 11h3.4",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
  check: "M4 12.5l5 5L20 6.5",
  export: "M12 3v12M7 10l5 5 5-5M4 15v5h16v-5",
  open: "M3 6h6l2 2h10v11H3zM3 10h18",
  play: "M7 4l13 8-13 8z",
  plus: "M12 5v14M5 12h14",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  paste: "M8 4h8v3H8zM6 5.5H5v15h14v-15h-1M9 12h6M9 15.5h4",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v6M14 11v6",
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  search: "M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L21 21",
  upload: "M12 16V4M7 9l5-5 5 5M4 16v4h16v-4",
  blocks: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 14v5M12.5 16.5h5",
  warn: "M12 3l10 18H2zM12 10v5M12 17.5v.5",
  error: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 9l6 6M15 9l-6 6",
  file: "M6 2.5h8l4 4v15H6zM14 2.5v4h4",
  folder: "M3 6h6l2 2h10v11H3z",
  new: "M6 2.5h8l4 4v15H6zM14 2.5v4h4M12 11v6M9 14h6",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  close: "M6 6l12 12M18 6L6 18",
  save: "M5 3h11l3 3v15H5zM8 3v5h7V3M8 21v-7h8v7",
  eye: "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6z",
  folder:
    "M3 6a1 1 0 0 1 1-1h5l2 2.5h9a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z",
  "eye-off":
    "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM3 3l18 18",
  globe:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3z",
  deck: "M7 3h12v16H7zM4 6v15h12M10 7h6",
  emote:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5c1 1.3 2.1 2 3.5 2s2.5-.7 3.5-2M9 9.5v.5M15 9.5v.5",
};
// Controls, pages and sections use the line icons above: they read better at this size than the game's menu pictures
// (user 2026-12-07). The game's pictures are used only where they say something the line icons cannot: a card's
// colour (cardIcon below).
// An <img> for one of the game's own pictures, in game/icons/ next to the Mod Maker (pixel/ ones are pixel art).
const img = (file, cls) => {
  const i = document.createElement("img");
  i.src = "game/icons/" + file;
  i.alt = "";
  i.setAttribute("aria-hidden", "true");
  i.className =
    "icon game-icon " + (file.startsWith("pixel/") ? "pixel " : "") + cls;
  return i;
};
// The game's card-colour badge for a card: Normal yellow, Effect orange, Fusion violet, Ritual blue, Spells green and
// Traps pink with their kind's symbol.
// Spell/Trap subtype (the card's race field) -> picture name; anything else uses 'normal'.
const SPELL_KINDS = {
  Normal: "normal",
  Equip: "equip",
  Field: "field",
  "Quick-Play": "quick-play",
  Continuous: "continuous",
  Ritual: "ritual",
};
const TRAP_KINDS = {
  Normal: "normal",
  Continuous: "continuous",
  Counter: "counter",
};
// Badge <img> for a card, picked from its type string (Spell Card / Trap Card / Fusion / Ritual / Normal / else Effect).
export function cardIcon(c, cls = "") {
  const t = c?.type || "";
  const file =
    t === "Spell Card"
      ? `type-${SPELL_KINDS[c.race] || "normal"}-spell`
      : t === "Trap Card"
        ? `type-${TRAP_KINDS[c.race] || "normal"}-trap`
        : /Fusion/.test(t)
          ? "type-fusion"
          : /Ritual/.test(t)
            ? "type-ritual"
            : t === "Normal Monster"
              ? "type-normal"
              : "type-effect";
  const i = img(`pixel/${file}.png`, "card-badge " + cls);
  i.title = t;
  return i;
}
// An inline SVG line icon by name from P; styled by the .icon class.
export function icon(name, cls = "") {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "icon " + cls);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", P[name] || P.file);
  svg.append(path);
  return svg;
}
