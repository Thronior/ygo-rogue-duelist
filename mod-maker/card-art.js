// A mod card's picture, made the way the game makes randomized cards (lib/randomized-card-art.js, the game's file):
// a real card scan of the same frame (Spells and Traps: of the same kind) gives the frame, the stars and the [Spell
// Card] line, another scan gives the Attribute orb, and the name, type line, text and ATK/DEF are written on it. The art
// box stays empty (dark) until the maker uploads the card's art. The scans and fonts are the game's (game/).
// Pure picture work: nothing here writes mod.json. Only card-studio.js imports it (renderCard, renderCardJPEG,
// swapCardArt); it stores the pictures as the mod's cards/art/<id>.jpg.
import {
  drawRandomizedCard,
  cardFacesReady,
} from "./lib/randomized-card-art.js";
import { MONSTER_TYPES } from "./schemas.js";

// The scans each part comes from: game/cards/<id>.jpg (288 × 420, the game's own card images).
// token: Army Ant Token's grey Token frame (report, Dec 10: a Token card showed the Normal Monster frame).
// Frame kind -> [card id of the scan, the Level that scan shows stars for] (keepStars below keeps the scan's stars
// only when the mod card has the same Level).
const FRAMES = {
  normal: [11714098, 5],
  effect: [86988864, 3],
  fusion: [3366982, 5],
  ritual: [5405694, 8],
  token: [22493812, 4],
}; // [id, its Level]
// Spell/Trap subtype (the card's "race" field) -> id of a real card of that kind to borrow the frame from.
const SPELLS = {
  Normal: 49140998,
  "Quick-Play": 6850209,
  Continuous: 67048711,
  Equip: 86198326,
  Field: 295517,
  Ritual: 81933259,
};
const TRAPS = { Normal: 68170903, Continuous: 58921041, Counter: 53112492 };
// Attribute -> id of a card whose Attribute orb is copied (DIVINE uses a placeholder id).
const ORBS = {
  DARK: 14261867,
  LIGHT: 49771608,
  EARTH: 86988864,
  WATER: 11714098,
  FIRE: 13026402,
  WIND: 83994646,
  DIVINE: 10000000,
};
// The Attribute each frame scan already shows, so its orb need not be copied over.
const FRAME_ATTR = {
  normal: "WATER",
  effect: "EARTH",
  fusion: "WIND",
  ritual: "EARTH",
  token: "EARTH",
};

// Image cache: src -> promise of a loaded <img>. Cross-origin sources are asked for with CORS so the canvas stays usable.
const images = new Map();
const load = (src) => {
  if (!images.has(src))
    images.set(
      src,
      new Promise((resolve, reject) => {
        const image = new Image();
        if (/^https?:/.test(src) && !src.startsWith(location.origin))
          image.crossOrigin = "anonymous";
        image.onload = () => resolve(image);
        image.onerror = () => reject(Error("Could not load " + src));
        image.src = src;
      }),
    );
  return images.get(src);
};
// A card scan from the game's files.
const scan = (id) => load(`game/cards/${id}.jpg`);
// Waits once for the fonts and card faces the renderer needs; a failure is ignored (the browser falls back).
let fonts = null;
const fontsReady = () =>
  (fonts ??= Promise.all([
    document.fonts.load('600 20px "Spectral SC"'),
    document.fonts.load('500 20px "Spectral"'),
    cardFacesReady("en"),
  ]).catch(() => {}));

// Which FRAMES entry a card uses.
const frameOf = (card) =>
  /Fusion/.test(card.type)
    ? "fusion"
    : /Ritual/.test(card.type)
      ? "ritual"
      : card.type === "Token"
        ? "token"
        : card.type === "Normal Monster"
          ? "normal"
          : "effect";
// "[Beast/Effect]", "[Dragon/Fusion/Effect]", "[Insect/Flip/Effect]": the game's type line.
export function typeLine(card) {
  const kind = {
    "Normal Monster": [],
    "Effect Monster": ["Effect"],
    "Flip Effect Monster": ["Flip", "Effect"],
    "Fusion Monster": ["Fusion"],
    "Ritual Monster": ["Ritual"],
    "Ritual Effect Monster": ["Ritual", "Effect"],
    Token: ["Token"],
    "Spirit Monster": ["Spirit", "Effect"],
    "Toon Monster": ["Toon", "Effect"],
    "Union Effect Monster": ["Union", "Effect"],
    "Gemini Monster": ["Gemini", "Effect"],
    "Synchro Monster": ["Synchro", "Effect"],
    "Synchro Tuner Monster": ["Synchro", "Tuner", "Effect"],
    "Xyz Monster": ["Xyz", "Effect"],
    "Pendulum Normal Monster": ["Pendulum", "Normal"],
    "Pendulum Effect Monster": ["Pendulum", "Effect"],
    "Link Monster": ["Link", "Effect"],
  }[card.type] || ["Effect"];
  if (card.type === "Fusion Monster" && card.effects?.length)
    kind.push("Effect");
  // a subtype (Discord Dec 19 #54): "[Dragon/Manga/Effect]"; an official one (Toon, Tuner...) once, before the rest
  const sub = String(card.subtype || "")
    .trim()
    .replace(/\s+/g, " ");
  if (sub && !kind.some((k) => k.toLowerCase() === sub.toLowerCase())) {
    kind.unshift(sub);
    if (kind.length === 1 && card.type === "Normal Monster")
      kind.push("Normal");
  }
  return `[${[card.race || "Warrior", ...kind].join("/")}]`;
}
const SPELL_BITS = {
    "Quick-Play": 0x10000,
    Continuous: 0x20000,
    Equip: 0x40000,
    Field: 0x80000,
    Ritual: 0x80,
  },
  TRAP_BITS = { Continuous: 0x20000, Counter: 0x100000 };
const SUB_BITS = {
  spirit: 0x200,
  union: 0x400,
  gemini: 0x800,
  tuner: 0x1000,
  flip: 0x200000,
  toon: 0x400000,
};
// The card's EDOPro type bits from its type name.
// EDOPro type bits for the renderer.
const TYPE_MONSTER = 0x1;
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
// A Token is 0x4011: Token (0x4000) + Normal (0x10) + Monster (0x1).
const TYPE_TOKEN_MONSTER = 0x4011;
const typeBits = (card) =>
  card.type === "Spell Card"
    ? 2 | (SPELL_BITS[card.race] || 0)
    : card.type === "Trap Card"
      ? 4 | (TRAP_BITS[card.race] || 0)
      : card.type === "Token"
        ? TYPE_TOKEN_MONSTER
        : TYPE_MONSTER |
          (card.type !== "Normal Monster" ? TYPE_EFFECT : 0) |
          (/Fusion/.test(card.type) ? TYPE_FUSION : 0) |
          (/Ritual/.test(card.type) ? TYPE_RITUAL : 0) |
          (SUB_BITS[
            String(card.subtype || "")
              .trim()
              .toLowerCase()
          ] || 0);

// The art box of a card scan, as parts of its width and height: [left, top, right, bottom].
const ART_BOX = [0.1148, 0.1822, 0.8803, 0.707]; // the art box of a card scan, as parts of its width and height
// The art: the uploaded picture drawn into the art box of a canvas the size of a scan (the renderer cuts the box out
// of an "art card"), or nothing (a dark box) before one is uploaded. fromCard: the picture is a whole card (a game
// card's own picture, for the preview of a changed game card), so only its art box is used.
// Highest Level a card shows stars for.
const MAX_LEVEL = 12;
// JPEG quality of a game card with new art, and of a drawn mod card.
const SWAPPED_ART_QUALITY = 0.92;
const CARD_JPEG_QUALITY = 0.9;
async function artCard(W, H, artURL, fromCard = false) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0d1418";
  ctx.fillRect(0, 0, W, H);
  if (!artURL) return canvas;
  const img = await load(artURL).catch(() => null);
  if (!img) return canvas;
  const [x0, y0, x1, y1] = ART_BOX,
    boxWidth = (x1 - x0) * W,
    boxHeight = (y1 - y0) * H;
  if (fromCard) {
    ctx.drawImage(
      img,
      x0 * img.width,
      y0 * img.height,
      (x1 - x0) * img.width,
      (y1 - y0) * img.height,
      x0 * W,
      y0 * H,
      boxWidth,
      boxHeight,
    );
    return canvas;
  }
  // Scaled to cover the whole box, centred, the rest cut off.
  const scale = Math.max(boxWidth / img.width, boxHeight / img.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 * W, y0 * H, boxWidth, boxHeight);
  ctx.clip();
  ctx.drawImage(
    img,
    x0 * W + (boxWidth - img.width * scale) / 2,
    y0 * H + (boxHeight - img.height * scale) / 2,
    img.width * scale,
    img.height * scale,
  );
  ctx.restore();
  return canvas;
}

// Draws the card on `canvas` (made when not given). text: the card text (its own, or written from its blocks).
export async function renderCard(
  modCard,
  {
    art = null,
    text = "",
    canvas = document.createElement("canvas"),
    fromCard = false,
  } = {},
) {
  const monster = MONSTER_TYPES.includes(modCard.type),
    frameKind = frameOf(modCard);
  const frameId = monster
    ? FRAMES[frameKind][0]
    : modCard.type === "Spell Card"
      ? SPELLS[modCard.race] || SPELLS.Normal
      : TRAPS[modCard.race] || TRAPS.Normal;
  const attr = modCard.attribute || "DARK",
    orbId = monster && FRAME_ATTR[frameKind] !== attr ? ORBS[attr] : null;
  await fontsReady();
  const frame = await scan(frameId),
    orb = orbId ? await scan(orbId) : null,
    artImg = await artCard(frame.width, frame.height, art, fromCard);
  const level = Math.max(0, Math.min(MAX_LEVEL, Number(modCard.level) || 0));
  // The card in the shape drawRandomizedCard reads.
  const card = {
    name: modCard.name || "New card",
    desc: text || modCard.desc || "",
    level,
    atk: modCard.atk ?? 0,
    defense: modCard.defense ?? 0,
    data: { type: typeBits(modCard) },
    randomized: {
      type_line: typeLine(modCard),
      flavor: modCard.type === "Normal Monster",
    },
  };
  drawRandomizedCard(
    canvas,
    card,
    {
      frame,
      art: artImg,
      orb,
      keepStars: monster && FRAMES[frameKind][1] === level,
    },
    { name: "Spectral SC", text: "Spectral" },
    { plain: true },
  );
  return canvas;
}
// A game card's own picture with new artwork in its art box only: the name, frame, stars and text stay the card's own
// (a changed game card's "Only the artwork"; Discord, Dec 10: an uploaded picture replaced the whole card).
export async function swapCardArt(cardURL, artURL) {
  const [card, art] = await Promise.all([load(cardURL), load(artURL)]);
  // The size of the game's card pictures (game/cards/<id>.jpg).
  const W = 288,
    H = 420,
    canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(card, 0, 0, W, H);
  const [x0, y0, x1, y1] = ART_BOX,
    boxWidth = (x1 - x0) * W,
    boxHeight = (y1 - y0) * H,
    scale = Math.max(boxWidth / art.width, boxHeight / art.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 * W, y0 * H, boxWidth, boxHeight);
  ctx.clip();
  ctx.drawImage(
    art,
    x0 * W + (boxWidth - art.width * scale) / 2,
    y0 * H + (boxHeight - art.height * scale) / 2,
    art.width * scale,
    art.height * scale,
  );
  ctx.restore();
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(Error("The picture could not be made.")),
      "image/jpeg",
      SWAPPED_ART_QUALITY,
    ),
  );
}
// renderCard as a JPEG Blob (quality 0.9), for saving into the mod.
export async function renderCardJPEG(card, opts) {
  const canvas = await renderCard(card, opts);
  return new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", CARD_JPEG_QUALITY),
  );
}
