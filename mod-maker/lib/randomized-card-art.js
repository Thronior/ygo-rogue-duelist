// Copied from the game (android/web/randomized-card-art.js). Mod Maker change: the option plain (mod cards are not
// randomized, so no rainbow frame, wash or "?" marker). Keep the rest identical to the game's file.
// Imported by card-art.js (the Mod Maker's randomized-card previews).
// Draws a randomized card (randomizer.py) on a canvas, with no new image files (2026-11-15). Card scans have the
// name, stars, text and stats printed on them, so the picture is put together from existing scans: a "donor"
// card of the same frame gives the frame (Spells/Traps: of the same sub-type, so the [Spell Card / Equip] line
// and icon come with it), the name card's name is written over the donor's, the art card's illustration goes in
// the art box, another card of the rolled Attribute lends its orb, and the donor's star is repeated for the Level.
// Positions are fractions of the card, so 288x420 game scans and 610x889 full scans both work.
// Layout boxes below are [left, top, right, bottom] as fractions of the card width/height unless noted.
const ART = [0.1148, 0.1822, 0.8803, 0.707]; // reaches the bottom border on every scan (some art boxes sit lower)
const NAME = [0.062, 0.043, 0.828, 0.1068]; // printed name
const ORB = [0.8915, 0.0745, 0.0445]; // centre x, centre y, radius (fraction of width)
const STAR = [0.8715, 0.142, 0.0285]; // rightmost star: centre x, centre y, radius (fraction of width)
// Distance between two stars (fraction of the card width); stars run right to left from STAR.
const STAR_STEP = 0.0656;
const STAR_ROW = [0.07, 0.118, 0.93, 0.168]; // the row of Level stars, cleared before the stars are redrawn
const TEXT = [0.072, 0.752, 0.928, 0.905]; // monster text area, above the ATK/DEF line
const TEXT_ST = [0.072, 0.752, 0.928, 0.94]; // Spell/Trap text area: no ATK/DEF line, so it reaches lower
const STATS = [0.42, 0.911, 0.924, 0.942]; // the ATK/DEF line
// EDOPro type bits (card.data.type) used to pick donor cards.
const TYPE_MONSTER = 0x1;
const TYPE_SPELL = 0x2;
const TYPE_EFFECT = 0x20;
const TYPE_FUSION = 0x40;
const TYPE_RITUAL = 0x80;
const TYPE_SPIRIT = 0x200;
const TYPE_TOKEN = 0x4000;
const TYPE_TOON = 0x400000;
// Ids from here up are not original cards (the game's own randomizer also treats only ids below this as real cards).
const FIRST_NON_ORIGINAL_ID = 100000000;

// Which real card lends each part. Stable choices (first match in the pool) so a card always looks the same.
// Picks the donor cards. card.data.type is EDOPro's type bit field: 0x1 monster, 0x2 spell, 0x20 effect, 0x40 Fusion, 0x80 Ritual. Returns ids {frame, art, orb, keepStars}; keepStars is true when the frame card's Level already matches.
export function donorsFor(card, pool) {
  const randomized = card.randomized,
    cardType = card.data.type;
  // isMonster: a monster card; frameOf: the frame a monster is printed with.
  const isMonster = candidate => candidate.data && candidate.data.type & TYPE_MONSTER;
  const frameOf = candidate =>
    candidate.data.type & TYPE_FUSION
      ? 'fusion'
      : candidate.data.type & TYPE_RITUAL
        ? 'ritual'
        : candidate.data.type & TYPE_EFFECT
          ? 'effect'
          : 'normal';
  let frame;
  if (cardType & TYPE_MONSTER) {
    const wantedFrame =
      randomized.frame === 'normal'
        ? 'normal'
        : randomized.frame === 'fusion'
          ? 'fusion'
          : randomized.frame === 'ritual'
            ? 'ritual'
            : 'effect';
    // Best: a card of the same frame, Level and Attribute, so its stars and orb are already right.
    // Skip frames that look different (Spirit, Token and Toon types) and cards that are not original cards.
    const fits = candidate =>
      isMonster(candidate) &&
      frameOf(candidate) === wantedFrame &&
      !(candidate.data.type & (TYPE_TOKEN | TYPE_SPIRIT | TYPE_TOON)) &&
      candidate.id < FIRST_NON_ORIGINAL_ID;
    frame =
      pool.find(
        candidate => fits(candidate) && candidate.level === card.level && candidate.attribute === card.attribute
      ) ||
      pool.find(candidate => fits(candidate) && candidate.level === card.level) ||
      pool.find(candidate => fits(candidate) && candidate.level >= 1);
  } else {
    const kind = cardType & TYPE_SPELL ? 'Spell Card' : 'Trap Card';
    frame = pool.find(
      candidate => candidate.type === kind && candidate.race === randomized.sub && candidate.id < FIRST_NON_ORIGINAL_ID
    );
  }
  const orb =
    cardType & TYPE_MONSTER && frame.attribute !== card.attribute
      ? pool.find(candidate => isMonster(candidate) && candidate.attribute === card.attribute)
      : null;
  return {
    frame: frame.id,
    art: randomized.art_from,
    orb: orb?.id,
    keepStars: cardType & TYPE_MONSTER && frame.level === card.level
  };
}

// Median colour of a rectangle (every 4th pixel sampled), used to paint over printed text with the box's own colour.
function median(ctx, x, y, w, h) {
  const pixels = ctx.getImageData(x, y, w, h).data,
    channels = [[], [], []];
  // 16 bytes = 4 RGBA pixels: every 4th pixel's red, green and blue.
  for (let i = 0; i < pixels.length; i += 16)
    for (let channel = 0; channel < 3; channel++) channels[channel].push(pixels[i + channel]);
  return channels.map(values => values.sort((a, b) => a - b)[values.length >> 1]);
}
// Wipes a box (printed name, text, stats or star row) with its median colour so new text can be drawn on it.
function fill(ctx, W, H, [x0, y0, x1, y1]) {
  const [r, g, b] = median(ctx, x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H);
}
// Draws text at (x, y), squeezed horizontally if wider than maxWidth.
function fitText(ctx, text, x, y, maxWidth) {
  const textWidth = ctx.measureText(text).width;
  ctx.save();
  ctx.translate(x, y);
  if (textWidth > maxWidth) ctx.scale(maxWidth / textWidth, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
// Japanese and Chinese wrap between any two characters, except before closing marks (as localized-card-art.js does).
const NO_START = '、。，．・：；？！ー）」』】〕〉》”’ぁぃぅぇぉっゃゅょァィゥェォッャュョ';
// Splits text into lines that fit `width` on the canvas: between words, or between any characters when charWrap.
function wrap(ctx, text, width, charWrap = false) {
  const lines = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of charWrap ? [...paragraph] : paragraph.split(' ')) {
      const next = line ? line + (charWrap ? '' : ' ') + word : word;
      if (ctx.measureText(next).width > width && line && !(charWrap && NO_START.includes(word))) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}
// The card fonts have Latin glyphs only (2026-11-29: randomized cards in the player's language).
const CJK_FONT = {
  ja: '"Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Meiryo",sans-serif',
  zh: '"Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif',
  ko: '"Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif'
};
// The card typefaces (user, 2026-12-10; @font-face in mobile.css, files in assets/fonts/YGO-card-fonts.txt), put in
// front of the caller's fonts, which stay as fallback for characters they lack. Chinese keeps the CJK list above.
const CARD_FACES = {
  // nameScale: these name faces draw smaller than the fonts they replace at the same size (Matrix Small Caps'
  // capitals ~70% of Spectral SC's; DF Leisho and Yeasoche ~80% of a CJK sans).
  latin: {
    name: '"YGO Matrix SC"',
    text: '"YGO Matrix Book"',
    type: '"YGO Stone SC"',
    flavor: '"YGO Stone Italic"',
    nameScale: 1.4
  },
  ja: { name: '"YGO JA Name"', text: '"YGO JA Text"', type: '"YGO JA Text"', nameScale: 1.2 },
  ko: { name: '"YGO KO Name"', text: '"YGO KO Text"', type: '"YGO KO Type"', nameScale: 1.2 }
};
// A CSS font list with the card face first, when there is one.
const stack = (face, base) => (face ? `${face},${base}` : base);
// True once a face of that family has loaded (document.fonts.check() also says true for an unknown family).
export const faceLoaded = family =>
  !!family &&
  [...(globalThis.document?.fonts || [])].some(
    face => face.status === 'loaded' && face.family.replace(/"/g, '') === family.replace(/"/g, '')
  );
// Loads the typefaces a card in `lang` uses before the first canvas draw (a canvas does not redraw when a font arrives,
// and the pictures are cached). Once per language; Japanese and Korean download only when needed.
const FACE_SPECS = {
  latin: [
    '600 20px "YGO Matrix SC"',
    '500 20px "YGO Matrix Book"',
    '600 20px "YGO Stone SC"',
    'italic 500 20px "YGO Stone Italic"'
  ],
  ja: ['700 20px "YGO JA Name"', '500 20px "YGO JA Text"'],
  ko: ['700 20px "YGO KO Name"', '500 20px "YGO KO Text"', '600 20px "YGO KO Type"']
};
// Language group -> promise of its font loading, so each group is loaded once.
const facesLoaded = new Map();
// Resolves when the card fonts for `lang` are loaded; await before drawRandomizedCard.
export function cardFacesReady(lang = 'en') {
  const key = FACE_SPECS[lang] ? lang : CJK_FONT[lang] || lang === 'ar' ? 'none' : 'latin';
  if (!facesLoaded.has(key))
    facesLoaded.set(
      key,
      globalThis.document?.fonts
        ? Promise.all((FACE_SPECS[key] || []).map(spec => document.fonts.load(spec).catch(() => {}))).then(() => {})
        : Promise.resolve()
    );
  return facesLoaded.get(key);
}

// images: {frame, art, orb} as loaded <img>/ImageBitmap. fonts: CSS font families for name and text.
// lang/locale: the language the name and text are in (random-cards.js translates them first).
// Draws onto `canvas` (sized to the frame scan) and returns it. plain: Mod Maker only, skips the rainbow marks. card: {name, desc, level, atk, defense, data: {type}, randomized: {frame, sub, art_from, type_line, flavor}}.
export function drawRandomizedCard(
  canvas,
  card,
  images,
  fonts = { name: 'Spectral SC', text: 'Spectral' },
  { lang = 'en', locale, plain = false } = {}
) {
  const { frame, art, orb, keepStars } = images,
    W = frame.width,
    H = frame.height;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (locale && 'lang' in ctx) ctx.lang = locale;
  const cjk = CJK_FONT[lang],
    charWrap = lang === 'ja' || lang === 'zh';
  if (cjk) fonts = { name: fonts.name, text: fonts.text, nameCss: cjk, textCss: cjk };
  const baseName = fonts.nameCss || `"${fonts.name}",serif`,
    baseText = fonts.textCss || `"${fonts.text}",serif`;
  const faces = CARD_FACES[lang] || (cjk ? {} : CARD_FACES.latin);
  const nameFont = stack(faces.name, baseName),
    textFont = stack(faces.text, baseText),
    typeFont = stack(faces.type, baseName);
  const flavorFont = stack(faces.flavor, baseText);
  const nameScale = faces.nameScale && faceLoaded(faces.name) ? faces.nameScale : 1;
  const randomized = card.randomized,
    isMonster = card.data.type & TYPE_MONSTER;
  ctx.drawImage(frame, 0, 0, W, H);

  // Name: paint over the donor's name with the box colour, then write the new one (squeezed if long).
  fill(ctx, W, H, NAME);
  ctx.font = `${cjk ? 700 : 600} ${Math.round(H * (cjk ? 0.042 : 0.046) * nameScale)}px ${nameFont}`;
  ctx.fillStyle = isMonster ? '#16110c' : '#fdfbf4';
  ctx.textBaseline = 'alphabetic';
  if (!isMonster) {
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = H * 0.004;
  }
  fitText(ctx, card.name, NAME[0] * W + W * 0.012, H * 0.0915, (NAME[2] - NAME[0]) * W - W * 0.03);
  ctx.shadowBlur = 0;

  if (isMonster) {
    // Attribute orb from a card with that Attribute.
    if (orb && orb !== frame) {
      const [orbX, orbY, orbRadius] = ORB,
        scaleX = orb.width / W,
        scaleY = orb.height / H;
      ctx.save();
      ctx.beginPath();
      ctx.arc(orbX * W, orbY * H, orbRadius * W, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(
        orb,
        (orbX - orbRadius) * orb.width,
        orbY * orb.height - orbRadius * W * scaleY,
        orbRadius * 2 * orb.width,
        orbRadius * 2 * W * scaleY,
        (orbX - orbRadius) * W,
        orbY * H - orbRadius * W,
        orbRadius * 2 * W,
        orbRadius * 2 * W
      );
      ctx.restore();
    }
    // Stars: the donor's are right when its Level matches; otherwise keep one star, clear the row, redraw.
    if (!keepStars) {
      // Each star is cut out round (user 2026-12-07: square cut-outs looked cropped against the cleared row).
      const [starX, starY, starRadius] = STAR,
        radius = starRadius * W,
        size = Math.ceil(radius * 2) + 2,
        star = document.createElement('canvas');
      star.width = star.height = size;
      star.getContext('2d').drawImage(canvas, starX * W - size / 2, starY * H - size / 2, size, size, 0, 0, size, size);
      fill(ctx, W, H, STAR_ROW);
      for (let i = 0; i < card.level; i++) {
        const x = (starX - i * STAR_STEP) * W,
          y = starY * H;
        ctx.save();
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(star, x - size / 2, y - size / 2);
        ctx.restore();
      }
    }
  }

  // Art from the art card, cut a little inside its box so none of that card's border comes along.
  const [ax0, ay0, ax1, ay1] = ART,
    inset = 0.006,
    insetBottom = 0.014;
  ctx.drawImage(
    art,
    (ax0 + inset) * art.width,
    (ay0 + inset) * art.height,
    (ax1 - ax0 - 2 * inset) * art.width,
    (ay1 - ay0 - inset - insetBottom) * art.height,
    ax0 * W,
    ay0 * H,
    (ax1 - ax0) * W,
    (ay1 - ay0) * H
  );
  // Rainbow frame around the art (user, 2026-11-17), so randomized cards stand out in a deck at a glance.
  if (!plain) {
    const lineWidth = W * 0.014,
      rainbow = ctx.createLinearGradient(ax0 * W, ay0 * H, ax1 * W, ay1 * H);
    ['#ff3b3b', '#ff9f1c', '#ffe03a', '#4ade50', '#2ec4f0', '#5b6cff', '#c04bff'].forEach((color, i, colors) =>
      rainbow.addColorStop(i / (colors.length - 1), color)
    );
    // And a 20% rainbow wash over the art itself (user, 2026-11-25). Drawn once into the picture, so the hand, field,
    // card window, deck editor, collection and shop all show it at no cost per frame.
    ctx.save();
    ctx.globalAlpha = 0.2;
    ctx.fillStyle = rainbow;
    ctx.fillRect(ax0 * W, ay0 * H, (ax1 - ax0) * W, (ay1 - ay0) * H);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = rainbow;
    ctx.lineWidth = lineWidth;
    ctx.strokeRect(
      ax0 * W + lineWidth / 2,
      ay0 * H + lineWidth / 2,
      (ax1 - ax0) * W - lineWidth,
      (ay1 - ay0) * H - lineWidth
    );
    ctx.restore();
  }

  // Text box: type line for monsters, then the text, shrunk until it fits.
  const box = isMonster ? TEXT : TEXT_ST;
  fill(ctx, W, H, box);
  // A faint rainbow over the text box (user, 2026-11-18): the effect is randomized, not the real card's.
  if (!plain) {
    const [bx0, by0, bx1, by1] = box,
      tint = ctx.createLinearGradient(bx0 * W, by0 * H, bx1 * W, by1 * H);
    ['#ff3b3b', '#ff9f1c', '#ffe03a', '#4ade50', '#2ec4f0', '#5b6cff', '#c04bff'].forEach((color, i, colors) =>
      tint.addColorStop(i / (colors.length - 1), color)
    );
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = tint;
    ctx.fillRect(bx0 * W, by0 * H, (bx1 - bx0) * W, (by1 - by0) * H);
    ctx.restore();
  }
  ctx.fillStyle = '#16110c';
  let top = box[1] * H + H * 0.004;
  if (isMonster) {
    ctx.font = `600 ${Math.round(H * 0.0215)}px ${typeFont}`;
    ctx.fillText(
      cjk ? randomized.type_line.replace(/^\[(.*)\]$/, '【$1】').replace(/\//g, '／') : randomized.type_line,
      box[0] * W + W * 0.006,
      top + H * 0.019
    );
    top += H * 0.026;
  }
  const width = (box[2] - box[0]) * W - W * 0.014,
    room = box[3] * H - top - H * 0.004;
  for (let size = H * 0.0215; size > H * 0.008; size *= 0.94) {
    ctx.font = randomized.flavor && !cjk ? `italic 500 ${size}px ${flavorFont}` : `500 ${size}px ${textFont}`;
    const lines = wrap(ctx, card.desc, width, charWrap),
      lineHeight = size * (cjk ? 1.18 : 1.12);
    if (lines.length * lineHeight <= room) {
      lines.forEach((line, i) => ctx.fillText(line, box[0] * W + W * 0.007, top + size + i * lineHeight));
      break;
    }
  }
  if (isMonster) {
    fill(ctx, W, H, STATS);
    ctx.fillStyle = '#16110c';
    // Lining digits: Spectral (the caller's text font) and Matrix Small Caps have them; Matrix Book's are old-style.
    ctx.font = `600 ${Math.round(H * 0.025 * (cjk ? 1 : nameScale))}px ${cjk ? `"${fonts.text}"` : stack(faces.name, `"${fonts.text}",serif`)}`;
    ctx.textAlign = 'right';
    const atk = card.atk < 0 ? '?' : card.atk,
      def = card.defense < 0 ? '?' : card.defense;
    ctx.fillText(
      `ATK/${String(atk).padStart(5, ' ')}  DEF/${String(def).padStart(5, ' ')}`,
      STATS[2] * W - W * 0.008,
      STATS[3] * H - H * 0.007
    );
    ctx.textAlign = 'left';
  }
  // A small marker so nobody mistakes a randomized "Dark Magician" for the real card.
  if (!plain) {
    const markX = ART[2] * W - W * 0.05,
      markY = ART[1] * H + W * 0.05,
      markRadius = W * 0.032;
    ctx.beginPath();
    ctx.arc(markX, markY, markRadius, 0, Math.PI * 2);
    const gradient = ctx.createLinearGradient(
      markX - markRadius,
      markY - markRadius,
      markX + markRadius,
      markY + markRadius
    );
    ['#ff5a7a', '#ffd25a', '#5affb4', '#5ab4ff', '#c45aff'].forEach((color, i) => gradient.addColorStop(i / 4, color));
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = W * 0.005;
    ctx.strokeStyle = '#1b1020';
    ctx.stroke();
    ctx.fillStyle = '#1b1020';
    ctx.font = `700 ${Math.round(markRadius * 1.35)}px "${fonts.name}"`;
    ctx.textAlign = 'center';
    ctx.fillText('?', markX, markY + markRadius * 0.48);
    ctx.textAlign = 'left';
    rainbowFrame(ctx, W, H);
  }
  return canvas;
}

// Colours of the thin frame round the whole card (first and last equal so the conic gradient closes).
const RAINBOW = ['#ff4d6d', '#ff9f43', '#ffe14d', '#4dff88', '#4dc3ff', '#7a5cff', '#e04dff', '#ff4d6d'];
// One thin rainbow frame round the whole card (user, 2026-11-15), so a randomized card is recognisable at a glance in
// the hand, on the field and in every list. It runs once round the edge, over the scan's own outer border.
// Strokes the rainbow border on a canvas context of size W x H.
export function rainbowFrame(ctx, W, H) {
  // About 3% of the card's width: still a narrow frame, but it reads at shop and hand sizes (1.8% was too faint).
  const width = Math.max(3, Math.round(W * 0.03));
  let gradient;
  if (ctx.createConicGradient) gradient = ctx.createConicGradient(-Math.PI / 2, W / 2, H / 2);
  else gradient = ctx.createLinearGradient(0, 0, W, H); // older WebViews: the same colours across the card
  RAINBOW.forEach((color, i) => gradient.addColorStop(i / (RAINBOW.length - 1), color));
  ctx.save();
  ctx.lineWidth = width;
  ctx.strokeStyle = gradient;
  ctx.strokeRect(width / 2, width / 2, W - width, H - width);
  // A hairline of dark on the inside keeps the colours crisp against light frames (Normal and Ritual monsters).
  ctx.lineWidth = Math.max(1, width * 0.18);
  ctx.strokeStyle = 'rgba(20,12,30,.55)';
  ctx.strokeRect(
    width + ctx.lineWidth / 2,
    width + ctx.lineWidth / 2,
    W - 2 * width - ctx.lineWidth,
    H - 2 * width - ctx.lineWidth
  );
  ctx.restore();
}
