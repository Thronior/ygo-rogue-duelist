// "Make one…" for a pack's picture (user, Dec 14: "add an option to autogenerate the character packs images in the mod
// maker by choosing the character, the card art and the color for the background (makes it the same way the main game
// does)"). The layout is the game's character packs (tools/generate_character_pack_art.cjs): a silver-sealed pack in
// the duelist's colour, a faded, low-contrast crop of a card's art behind a colour wash, the game's logo at the top and
// the duelist's portrait at the bottom. Drawn on a canvas at the game's pack size (300 × 600, the size its pack pictures
// ship at); the game's pictures (logo, portraits, card scans) come from the game site, which allows canvas use (CORS *).
import { el } from "./form.js";
import { project } from "./store.js";
import { game, cardId, artSourcePath } from "./schemas.js";
import { gameURL } from "./test-in-game.js";
import { assetURL } from "./assets.js";
import { depAssetURL } from "./deps.js";
import { cardArtURL } from "./card-studio.js";
import { ask, toast } from "./ui.js";

// The game's colour for each duelist's pack (the same table as the generator).
const THEMES = {
  "Yami Yugi": "#ac79d8",
  "Seto Kaiba": "#71b6ee",
  "Joey Wheeler": "#e8a34e",
  "Mai Valentine": "#bf8be0",
  "Bandit Keith": "#839fac",
  "Lumis and Umbra": "#8696c8",
  "Yami Bakura": "#a286c5",
  "Maximillion Pegasus": "#dc91b6",
  "Rex Raptor": "#9fb96b",
  Bonz: "#9db581",
  "Weevil Underwood": "#95c775",
  "Yami Marik": "#d694b7",
  "Tristan Taylor": "#c49a73",
  "Yugi Muto": "#ceae66",
  "Ishizu Ishtar": "#74c2bc",
  Odion: "#d2a65f",
  "Espa Roba": "#7cbfb8",
  Arkana: "#d18399",
  "Mako Tsunami": "#67bada",
  "Duke Devlin": "#7fa894",
  "Noah Kaiba": "#8fcab5",
  "Paradox Brothers": "#83b39d",
  "Tea Gardner": "#e4a3b9",
  "Solomon Muto": "#c8b378",
  "Mokuba Kaiba": "#85a9d4",
  "Rebecca Hawkins": "#ba9fda",
  "Serenity Wheeler": "#e7bb94",
  "Marik Ishtar": "#c5a4da",
  Anubis: "#d4b877",
  Shadi: "#77bfb9",
  PaniK: "#9985b9",
  Rafael: "#a2b58a",
  Dartz: "#587a69",
};
const DEFAULT_TINT = "#9ab5ca";
const W = 360,
  H = 720,
  SEAL = 22,
  OUT_W = 300,
  OUT_H = 600; // the generator's layout units, and the picture's size

const fromGame = (p) => {
  try {
    return new URL(p, gameURL()).href;
  } catch {
    return "";
  }
};
const images = new Map();
function load(src) {
  if (!src) return Promise.resolve(null);
  if (!images.has(src))
    images.set(
      src,
      new Promise((ok) => {
        const i = new Image();
        if (/^https?:/.test(src) && !src.startsWith(location.origin))
          i.crossOrigin = "anonymous";
        i.onload = () => ok(i);
        i.onerror = () => {
          images.delete(src);
          ok(null);
        };
        i.src = src;
      }),
    );
  return images.get(src);
}

// Every duelist with a portrait: the mod's own, then the game's and its dependencies'.
function duelists() {
  const own = (project.files["characters.json"]?.add || [])
    .filter((c) => c.key && c.sprite)
    .map((c) => ({
      ref: "mod:" + c.key,
      name: c.name || c.key,
      pack: c.pack,
      picture: assetURL("assets/" + c.sprite) || fromGame("assets/" + c.sprite),
    }));
  return [
    ...own,
    ...game.characters
      .filter((c) => c.sprite)
      .map((c) => ({
        ref: String(c.id),
        name: c.name,
        pack: c.pack,
        picture:
          depAssetURL("assets/" + c.sprite) || fromGame("assets/" + c.sprite),
      })),
  ];
}
// The card's picture: an artwork-only upload is used whole; any other picture is a whole card, cut to its art.
function cardPicture(id) {
  const only = artSourcePath(id);
  if (only) return { src: assetURL(only), whole: false };
  return {
    src:
      cardArtURL(id) ||
      depAssetURL(`cards/art/${id}.jpg`) ||
      fromGame(`assets/cards/${id}.jpg`),
    whole: true,
  };
}
const mix = (hex, amount) => {
  const n = parseInt(hex.slice(1), 16),
    c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) =>
      Math.round(v * amount + 255 * (1 - amount)),
    );
  return `rgb(${c})`;
};
const alpha = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

// Draws the pack. canvas: any size with the pack's 1:2 shape.
// plain: the game's other packs (the user's own CUSTOM-* packs): the card's art at full strength between the seals,
// the logo on it, no duelist, colour wash or fading.
export async function drawPack(
  canvas,
  { portrait, card, tint = DEFAULT_TINT, artOpacity = 0.74, plain = false },
) {
  if (plain) portrait = null;
  const [face, art, logo] = await Promise.all([
    load(portrait),
    load(card?.src),
    load(fromGame("assets/rogue-duelist-logo.png")),
  ]);
  const g = canvas.getContext("2d"),
    s = canvas.width / W;
  g.save();
  g.setTransform(s, 0, 0, s, 0, 0);
  g.imageSmoothingQuality = "high";
  g.fillStyle = mix(tint, 0.45);
  g.fillRect(0, 0, W, H);
  // The card's art: the middle of its art box (the generator's crop), faded and flattened.
  const top = SEAL,
    bh = H - 2 * SEAL;
  if (art) {
    g.save();
    g.beginPath();
    g.rect(0, top, W, bh);
    g.clip();
    g.globalAlpha = plain ? 1 : artOpacity;
    if (!plain && "filter" in g)
      g.filter = "saturate(.72) contrast(.68) brightness(1.18)";
    const iw = art.naturalWidth,
      ih = art.naturalHeight;
    if (card.whole) {
      const ch = ih * 0.508,
        cw = ch * (W / bh);
      g.drawImage(art, (iw - cw) / 2, ih * 0.192, cw, ch, 0, top, W, bh);
    } else {
      const k = Math.max(W / iw, bh / ih);
      g.drawImage(
        art,
        (W - iw * k) / 2,
        top + (bh - ih * k) / 2,
        iw * k,
        ih * k,
      );
    }
    g.restore();
  }
  if (!plain) {
    const wash = g.createLinearGradient(0, top, 0, top + bh);
    wash.addColorStop(0, alpha(tint, 0.45));
    wash.addColorStop(0.4, alpha(tint, 0.3));
    wash.addColorStop(1, alpha(tint, 0.45));
    g.fillStyle = wash;
    g.fillRect(0, top, W, bh);
  }
  if (logo) {
    g.save();
    g.shadowColor = "#fff";
    g.shadowOffsetY = s;
    g.shadowBlur = 0;
    const lw = 330;
    g.drawImage(
      logo,
      14,
      55,
      lw,
      (lw * logo.naturalHeight) / logo.naturalWidth,
    );
    g.restore();
  }
  // The portrait stands on the bottom seal, as large as fits 360 × 375.
  if (face) {
    const k = Math.min(W / face.naturalWidth, 375 / face.naturalHeight),
      dw = face.naturalWidth * k,
      dh = face.naturalHeight * k;
    g.save();
    g.shadowColor = "rgba(0,0,0,.13)";
    g.shadowOffsetY = 2 * s;
    g.shadowBlur = 2 * s;
    g.drawImage(face, (W - dw) / 2, H - SEAL - dh, dw, dh);
    g.restore();
  }
  // The silver seals, the bottom one upside down.
  const STOPS = [
    [0, "#333"],
    [0.16, "#a5a5a5"],
    [0.32, "#f9f9f9"],
    [0.48, "#858585"],
    [0.65, "#dedede"],
    [0.78, "#fff"],
    [1, "#888"],
  ];
  for (const [y, dir] of [
    [0, 1],
    [H - SEAL, -1],
  ]) {
    const grad =
      dir > 0
        ? g.createLinearGradient(0, y, 0, y + SEAL)
        : g.createLinearGradient(0, y + SEAL, 0, y);
    for (const [at, c] of STOPS) grad.addColorStop(at, c);
    g.save();
    g.shadowColor = "rgba(0,0,0,.33)";
    g.shadowOffsetY = dir * s;
    g.shadowBlur = 2 * s;
    g.fillStyle = grad;
    g.fillRect(0, y, W, SEAL);
    g.restore();
  }
  g.strokeStyle = "#666";
  g.lineWidth = 1;
  g.strokeRect(0.5, 0.5, W - 1, H - 1);
  g.restore();
  return { portrait: !!face, card: !!art };
}

// The pack's own cards first (its rare cards, then its commons): the art the picture starts with.
function packCard(packId) {
  const add = project.files["cards/cards.json"]?.add || [];
  const inPack = add.filter((c) =>
    (c.packs || []).some((x) => (x?.pack ?? x) === packId),
  );
  const rare = inPack.find((c) =>
    (c.packs || []).some(
      (x) => (x?.pack ?? x) === packId && (x?.rarity || "Common") !== "Common",
    ),
  );
  return Number((rare || inPack[0])?.id) || null;
}
const cardLabel = (id) => {
  const own = (project.files["cards/cards.json"]?.add || []).find(
    (c) => Number(c.id) === Number(id),
  );
  const g = game.cards.find((c) => c[0] === Number(id));
  const name = own?.name || g?.[1];
  return name ? `${name} (${id})` : String(id || "");
};
const typedId = (v) => {
  if (!String(v || "").trim()) return null;
  const id = cardId(v);
  if (id != null) return id;
  const own = (project.files["cards/cards.json"]?.add || []).find(
    (c) =>
      String(c.name || "").toLowerCase() === String(v).trim().toLowerCase(),
  );
  return own ? Number(own.id) : null;
};

// Opens the window; resolves to the picture as a File, or null.
export async function makePackPicture(pack) {
  const list = duelists();
  const owned = list.find((d) => d.pack && d.pack === pack.id),
    owner = owned || list[0] || { ref: "", name: "" };
  // A duelist's pack (or a character-only pack) starts as a character pack; any other pack as a card art pack.
  const kind = el(
    "select",
    { "aria-label": "Kind of pack picture" },
    el("option", { value: "character", text: "Character pack" }),
    el("option", { value: "plain", text: "Card art pack" }),
  );
  kind.value =
    list.length && (owned || pack.draft_only) ? "character" : "plain";
  const who = el(
    "select",
    { "aria-label": "Duelist on the pack" },
    ...list.map((d) => el("option", { value: d.ref, text: d.name })),
  );
  who.value = owner.ref;
  const first = packCard(pack.id);
  const card = el("input", {
    type: "text",
    list: "dl-cards",
    value: first ? cardLabel(first) : "",
    placeholder: "A card: name or ID",
    "aria-label": "Card whose art is behind",
  });
  const color = el("input", {
    type: "color",
    value: THEMES[owner.name] || DEFAULT_TINT,
    "aria-label": "Background colour",
  });
  let ownColor = false;
  color.oninput = () => {
    ownColor = true;
    draw();
  };
  const fade = el("input", {
    type: "range",
    min: "0.1",
    max: "1",
    step: "0.02",
    value: "0.74",
    "aria-label": "How strong the card art is",
  });
  const canvas = el("canvas", {
    class: "pack-art-preview",
    width: OUT_W,
    height: OUT_H,
  });
  const note = el("small", { class: "hint" });
  const chosen = () => list.find((d) => d.ref === who.value);
  const settings = () => {
    const id = typedId(card.value),
      plain = kind.value === "plain";
    return {
      id,
      plain,
      portrait: chosen()?.picture,
      card: id ? cardPicture(id) : null,
      tint: color.value,
      artOpacity: Number(fade.value),
    };
  };
  let turn = 0;
  async function draw() {
    const me = ++turn,
      set = settings(),
      id = set.id;
    // Drawn off-screen first, so the preview never shows a half-drawn pack.
    const off = document.createElement("canvas");
    off.width = OUT_W;
    off.height = OUT_H;
    const res = await drawPack(off, set).catch(() => null);
    if (me !== turn) return;
    canvas.getContext("2d").drawImage(off, 0, 0);
    note.textContent = !id
      ? set.plain
        ? "Pick a card for the pack's art."
        : "Pick a card for the art behind the duelist."
      : res && !res.card
        ? "That card's picture could not be loaded."
        : !set.plain && res && !res.portrait
          ? "The duelist's portrait could not be loaded."
          : "";
  }
  who.onchange = () => {
    if (!ownColor) color.value = THEMES[chosen()?.name] || DEFAULT_TINT;
    draw();
  };
  card.onchange = draw;
  fade.oninput = draw;
  const field = (label, input) =>
    el("label", { class: "field" }, el("span", { text: label }), input);
  const only = [
    field("Duelist", who),
    field("Background colour", color),
    field("Card art strength", fade),
  ];
  const about = el("small", { class: "hint" });
  const shown = () => {
    const plain = kind.value === "plain";
    for (const f of only) f.hidden = plain;
    about.textContent = plain
      ? "Made like the game's own packs: the card's art fills the pack at full strength, with the logo on it."
      : "Made like the game's character packs: the duelist's colour, the card's art faded behind, the logo and the portrait.";
  };
  kind.onchange = () => {
    if (kind.value === "character" && !list.length) {
      kind.value = "plain";
      toast("No duelist with a portrait to put on the pack.", {
        level: "error",
      });
    }
    shown();
    draw();
  };
  const body = el(
    "div",
    { class: "pack-art-maker" },
    canvas,
    el(
      "div",
      { class: "stack" },
      field("Template", kind),
      only[0],
      field("Card art", card),
      ...only.slice(1),
      note,
      about,
    ),
  );
  shown();
  draw();
  const go = await ask({
    title: `Make a picture for ${pack.name || pack.id || "the pack"}`,
    icon: "image",
    text: body,
    buttons: [
      { label: "Use this picture", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!go) return null;
  const out = document.createElement("canvas");
  out.width = OUT_W;
  out.height = OUT_H;
  await drawPack(out, settings());
  const blob = await new Promise((ok) => {
    try {
      out.toBlob(ok, "image/jpeg", 0.92);
    } catch {
      ok(null);
    }
  });
  if (!blob) {
    toast(
      "The picture could not be made (a picture the browser may not use).",
      { level: "error" },
    );
    return null;
  }
  return new File([blob], `${pack.id || "pack"}.jpg`, { type: "image/jpeg" });
}

// "From a card…" for a relic's picture (user, Dec 14: "for the relic pictures add an option to select a card art from any
// card in the base game or already added to the mod to become that relics image"). A square from the middle of the
// card's art box, the crop the game makes for its own relics (mod-loader.js relicCardArt), saved as the relic's own
// picture, so it shows without the card and stays if the card changes.
const RELIC_SIZE = 512;
export async function drawRelic(canvas, card) {
  const art = await load(card?.src),
    g = canvas.getContext("2d"),
    S = canvas.width;
  g.clearRect(0, 0, S, S);
  if (!art) return false;
  g.imageSmoothingQuality = "high";
  const iw = art.naturalWidth,
    ih = art.naturalHeight;
  if (card.whole) {
    const x = iw * 0.12,
      y = ih * 0.192,
      w = iw * 0.76,
      h = ih * 0.508,
      side = Math.min(w, h);
    g.drawImage(
      art,
      x + (w - side) / 2,
      y + (h - side) / 2,
      side,
      side,
      0,
      0,
      S,
      S,
    );
  } else {
    const side = Math.min(iw, ih);
    g.drawImage(art, (iw - side) / 2, (ih - side) / 2, side, side, 0, 0, S, S);
  }
  return true;
}
// Opens the window; resolves to the picture as a File, or null.
export async function makeRelicPicture(relic) {
  // A relic that names a card already starts with it.
  const start =
    typedId(relic.art) ??
    (/\.(png|jpe?g|webp|gif|svg)$/i.test(String(relic.art || ""))
      ? null
      : (game.cards.find((c) => c[1] === relic.art)?.[0] ?? null));
  const card = el("input", {
    type: "text",
    list: "dl-cards",
    value: start ? cardLabel(start) : "",
    placeholder: "A card: name or ID",
    "aria-label": "Card whose art becomes the picture",
  });
  const canvas = el("canvas", {
    class: "relic-art-preview",
    width: RELIC_SIZE,
    height: RELIC_SIZE,
  });
  const note = el("small", { class: "hint" });
  let turn = 0;
  async function draw() {
    const me = ++turn,
      id = typedId(card.value);
    const off = document.createElement("canvas");
    off.width = off.height = RELIC_SIZE;
    const ok = id
      ? await drawRelic(off, cardPicture(id)).catch(() => false)
      : false;
    if (me !== turn) return;
    const g = canvas.getContext("2d");
    g.clearRect(0, 0, RELIC_SIZE, RELIC_SIZE);
    if (ok) g.drawImage(off, 0, 0);
    note.textContent = !id
      ? "Pick any card of the game or of this mod."
      : ok
        ? ""
        : "That card's picture could not be loaded.";
  }
  card.onchange = draw;
  card.oninput = () => {
    if (typedId(card.value)) draw();
  };
  const body = el(
    "div",
    { class: "relic-art-maker" },
    canvas,
    el(
      "div",
      { class: "stack" },
      el("label", { class: "field" }, el("span", { text: "Card" }), card),
      note,
      el("small", {
        class: "hint",
        text: "The middle of the card's art, cut square like the game's own relic pictures.",
      }),
    ),
  );
  draw();
  const go = await ask({
    title: `Picture for ${relic.name || relic.key || "the relic"} from a card`,
    icon: "image",
    text: body,
    buttons: [
      { label: "Use this picture", value: true, kind: "primary" },
      { label: "Cancel", value: null },
    ],
  });
  if (!go) return null;
  const id = typedId(card.value);
  if (!id) {
    toast("Pick a card first.", { level: "error" });
    return null;
  }
  const out = document.createElement("canvas");
  out.width = out.height = RELIC_SIZE;
  if (!(await drawRelic(out, cardPicture(id)))) {
    toast("That card's picture could not be loaded.", { level: "error" });
    return null;
  }
  const blob = await new Promise((ok) => {
    try {
      out.toBlob(ok, "image/jpeg", 0.92);
    } catch {
      ok(null);
    }
  });
  if (!blob) {
    toast(
      "The picture could not be made (a picture the browser may not use).",
      { level: "error" },
    );
    return null;
  }
  return new File([blob], `${relic.key || "relic"}.jpg`, {
    type: "image/jpeg",
  });
}
