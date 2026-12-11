// A mod card's picture, made the way the game makes randomized cards (lib/randomized-card-art.js, the game's file):
// a real card scan of the same frame (Spells and Traps: of the same kind) gives the frame, the stars and the [Spell
// Card] line, another scan gives the Attribute orb, and the name, type line, text and ATK/DEF are written on it. The art
// box stays empty (dark) until the maker uploads the card's art. The scans and fonts are the game's (game/).
// Pure picture work: nothing here writes mod.json. Only card-studio.js imports it (renderCard, renderCardJPEG,
// swapCardArt); it stores the pictures as the mod's cards/art/<id>.jpg.
import { drawRandomizedCard, cardFacesReady } from './lib/randomized-card-art.js';
import { MONSTER_TYPES } from './schemas.js';

// The scans each part comes from: game/cards/<id>.jpg (288 × 420, the game's own card images).
// token: Army Ant Token's grey Token frame (report, Dec 10: a Token card showed the Normal Monster frame).
// Frame kind -> [card id of the scan, the Level that scan shows stars for] (keepStars below keeps the scan's stars
// only when the mod card has the same Level).
const FRAMES = {
  normal: [11714098, 5],
  effect: [86988864, 3],
  fusion: [3366982, 5],
  ritual: [5405694, 8],
  token: [22493812, 4]
};
// Spell/Trap subtype (the card's "race" field) -> id of a real card of that kind to borrow the frame from.
const SPELLS = {
  Normal: 49140998,
  'Quick-Play': 6850209,
  Continuous: 67048711,
  Equip: 86198326,
  Field: 295517,
  Ritual: 81933259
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
  DIVINE: 10000000
};
// The Attribute each frame scan already shows, so its orb need not be copied over.
const FRAME_ATTR = { normal: 'WATER', effect: 'EARTH', fusion: 'WIND', ritual: 'EARTH', token: 'EARTH' };

// Image cache: src -> promise of a loaded <img>. Cross-origin sources are asked for with CORS so the canvas stays usable.
const images = new Map();
const load = src => {
  if (!images.has(src))
    images.set(
      src,
      new Promise((resolve, reject) => {
        const i = new Image();
        if (/^https?:/.test(src) && !src.startsWith(location.origin)) i.crossOrigin = 'anonymous';
        i.onload = () => resolve(i);
        i.onerror = () => reject(Error('Could not load ' + src));
        i.src = src;
      })
    );
  return images.get(src);
};
// A card scan from the game's files.
const scan = id => load(`game/cards/${id}.jpg`);
// Waits once for the fonts and card faces the renderer needs; a failure is ignored (the browser falls back).
let fonts = null;
const fontsReady = () =>
  (fonts ??= Promise.all([
    document.fonts.load('600 20px "Spectral SC"'),
    document.fonts.load('500 20px "Spectral"'),
    cardFacesReady('en')
  ]).catch(() => {}));

// Which FRAMES entry a card uses.
const frameOf = c =>
  /Fusion/.test(c.type)
    ? 'fusion'
    : /Ritual/.test(c.type)
      ? 'ritual'
      : c.type === 'Token'
        ? 'token'
        : c.type === 'Normal Monster'
          ? 'normal'
          : 'effect';
// "[Beast/Effect]", "[Dragon/Fusion/Effect]", "[Insect/Flip/Effect]": the game's type line.
export function typeLine(c) {
  const kind = {
    'Normal Monster': [],
    'Effect Monster': ['Effect'],
    'Flip Effect Monster': ['Flip', 'Effect'],
    'Fusion Monster': ['Fusion'],
    'Ritual Monster': ['Ritual'],
    'Ritual Effect Monster': ['Ritual', 'Effect'],
    'Token': ['Token'],
    'Spirit Monster': ['Spirit', 'Effect'],
    'Toon Monster': ['Toon', 'Effect'],
    'Union Effect Monster': ['Union', 'Effect'],
    'Gemini Monster': ['Gemini', 'Effect']
  }[c.type] || ['Effect'];
  if (c.type === 'Fusion Monster' && c.effects?.length) kind.push('Effect');
  return `[${[c.race || 'Warrior', ...kind].join('/')}]`;
}
// EDOPro type bits for the renderer: 1 monster, 2 Spell, 4 Trap, 0x10 Normal, 0x20 Effect, 0x40 Fusion, 0x80 Ritual,
// 0x4000 Token (a Token is 0x4011: Token + Normal + Monster).
const TYPE_BITS = c =>
  c.type === 'Spell Card'
    ? 2
    : c.type === 'Trap Card'
      ? 4
      : c.type === 'Token'
        ? 0x4011
        : 1 |
          (c.type !== 'Normal Monster' ? 0x20 : 0) |
          (/Fusion/.test(c.type) ? 0x40 : 0) |
          (/Ritual/.test(c.type) ? 0x80 : 0);

// The art box of a card scan, as parts of its width and height: [left, top, right, bottom].
const ART_BOX = [0.1148, 0.1822, 0.8803, 0.707];
// The art: the uploaded picture drawn into the art box of a canvas the size of a scan (the renderer cuts the box out
// of an "art card"), or nothing (a dark box) before one is uploaded. fromCard: the picture is a whole card (a game
// card's own picture, for the preview of a changed game card), so only its art box is used.
async function artCard(W, H, artURL, fromCard = false) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d1418';
  ctx.fillRect(0, 0, W, H);
  if (!artURL) return c;
  const img = await load(artURL).catch(() => null);
  if (!img) return c;
  const [x0, y0, x1, y1] = ART_BOX,
    bw = (x1 - x0) * W,
    bh = (y1 - y0) * H;
  if (fromCard) {
    ctx.drawImage(
      img,
      x0 * img.width,
      y0 * img.height,
      (x1 - x0) * img.width,
      (y1 - y0) * img.height,
      x0 * W,
      y0 * H,
      bw,
      bh
    );
    return c;
  }
  const k = Math.max(bw / img.width, bh / img.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x0 * W, y0 * H, bw, bh);
  ctx.clip();
  ctx.drawImage(
    img,
    x0 * W + (bw - img.width * k) / 2,
    y0 * H + (bh - img.height * k) / 2,
    img.width * k,
    img.height * k
  );
  ctx.restore();
  return c;
}

// Draws the card on `canvas` (made when not given). text: the card text (its own, or written from its blocks).
export async function renderCard(
  c,
  { art = null, text = '', canvas = document.createElement('canvas'), fromCard = false } = {}
) {
  const monster = MONSTER_TYPES.includes(c.type),
    frameKind = frameOf(c);
  const frameId = monster
    ? FRAMES[frameKind][0]
    : c.type === 'Spell Card'
      ? SPELLS[c.race] || SPELLS.Normal
      : TRAPS[c.race] || TRAPS.Normal;
  const attr = c.attribute || 'DARK',
    orbId = monster && FRAME_ATTR[frameKind] !== attr ? ORBS[attr] : null;
  await fontsReady();
  const frame = await scan(frameId),
    orb = orbId ? await scan(orbId) : null,
    artImg = await artCard(frame.width, frame.height, art, fromCard);
  const level = Math.max(0, Math.min(12, Number(c.level) || 0));
  const card = {
    name: c.name || 'New card',
    desc: text || c.desc || '',
    level,
    atk: c.atk ?? 0,
    defense: c.defense ?? 0,
    data: { type: TYPE_BITS(c) },
    randomized: { type_line: typeLine(c), flavor: c.type === 'Normal Monster' }
  };
  drawRandomizedCard(
    canvas,
    card,
    { frame, art: artImg, orb, keepStars: monster && FRAMES[frameKind][1] === level },
    { name: 'Spectral SC', text: 'Spectral' },
    { plain: true }
  );
  return canvas;
}
// A game card's own picture with new artwork in its art box only: the name, frame, stars and text stay the card's own
// (a changed game card's "Only the artwork"; Discord, Dec 10: an uploaded picture replaced the whole card).
export async function swapCardArt(cardURL, artURL) {
  const [card, art] = await Promise.all([load(cardURL), load(artURL)]);
  const W = 288,
    H = 420,
    canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(card, 0, 0, W, H);
  const [x0, y0, x1, y1] = ART_BOX,
    bw = (x1 - x0) * W,
    bh = (y1 - y0) * H,
    k = Math.max(bw / art.width, bh / art.height);
  g.save();
  g.beginPath();
  g.rect(x0 * W, y0 * H, bw, bh);
  g.clip();
  g.drawImage(
    art,
    x0 * W + (bw - art.width * k) / 2,
    y0 * H + (bh - art.height * k) / 2,
    art.width * k,
    art.height * k
  );
  g.restore();
  return new Promise((ok, no) =>
    canvas.toBlob(b => (b ? ok(b) : no(Error('The picture could not be made.'))), 'image/jpeg', 0.92)
  );
}
// renderCard as a JPEG Blob (quality 0.9), for saving into the mod.
export async function renderCardJPEG(c, opts) {
  const canvas = await renderCard(c, opts);
  return new Promise(r => canvas.toBlob(r, 'image/jpeg', 0.9));
}
