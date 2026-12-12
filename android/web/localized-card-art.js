// Draws a card's own scan with its name, type line and text in the player's language (user, 2026-11-20). The scans are
// the English prints, so the name box, the [Spell Card] line and the text box are painted over with their own colour
// and written again, the way randomized-card-art.js redraws a randomized card. Art, stars, Attribute, ATK/DEF stay.
// Positions are fractions of the card (measured on the 288x420 game scans). Text is measured once at 100px and then
// scaled, so finding the size that fits costs arithmetic instead of a measureText pass per try.
// Used by localized-cards.js (which caches the pictures); drawLocalizedCard is the only export.
// Boxes are [x0, y0, x1, y1] fractions of the card unless noted.
const NAME = [0.062, 0.043, 0.828, 0.1068];
const NAME_RTL = [0.062, 0.043, 0.938, 0.1068]; // the Arabic name fills the whole name box, not only its left part
const TEXT = [0.072, 0.752, 0.928, 0.905]; // monster text box, above the ATK/DEF line
const TEXT_ST = [0.072, 0.752, 0.928, 0.94];
const ST_LINE = [0.4, 0.122, 0.935, 0.168]; // "[Spell Card ●]" under the name
const ICON = [0.851, 0.144, 0.0215]; // that line's sub-type icon: centre x, centre y, radius (of width)
// Right edge of the "]" in the Spell/Trap line (fraction of width).
const BRACKET_RIGHT = 0.903;
const INK = '#16110c';
// median() reads every 4th pixel: 4 pixels of 4 bytes (RGBA) each.
const SAMPLE_STEP_BYTES = 16;
// Arabic lines shrink by RTL_SHRINK per try, down to RTL_MIN_SCALE of the starting size.
const RTL_MIN_SCALE = 0.55;
const RTL_SHRINK = 0.95;
// Text pieces are measured at this font size (px) and scaled from it.
const MEASURE_SIZE = 100;
// Halvings of the binary search for the largest text size that fits.
const FIT_STEPS = 9;

// Japanese and Chinese wrap between any two characters, except before closing marks and after opening ones.
const NO_START = '、。，．・：；？！ー）」』】〕〉》”’ぁぃぅぇぉっゃゅょァィゥェォッャュョ',
  NO_END = '（「『【〔〈《“‘';
const CJK_FONT = {
  ja: '"Noto Sans CJK JP","Noto Sans JP","Hiragino Sans","Yu Gothic","Meiryo",sans-serif',
  zh: '"Noto Sans CJK SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif',
  'zh-tw': '"Noto Sans CJK TC","Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif',
  ko: '"Noto Sans CJK KR","Noto Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif'
};
// Arabic is drawn right-to-left with its own font list.
const ARABIC_FONT = '"Noto Naskh Arabic","Noto Sans Arabic",Tahoma,sans-serif';
// The card typefaces (user, 2026-12-10; @font-face in mobile.css, files in assets/fonts/YGO-card-fonts.txt), in front
// of the fonts above, which stay as fallback for characters they lack. Chinese and Arabic keep their own lists.
const CARD_FACES = {
  // nameScale: these name faces draw smaller than the fonts they replace (Matrix SC capitals ~70% of Spectral SC's;
  // DF Leisho and Yeasoche ~80% of a CJK sans).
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
// A font stack with the card face first and the fallback fonts after it.
const stack = (face, base) => (face ? `${face},${base}` : base);
// Whether that font family has finished loading (document.fonts.check says true for unknown families).
const faceLoaded = family =>
  !!family &&
  [...(globalThis.document?.fonts || [])].some(
    face => face.status === 'loaded' && face.family.replace(/"/g, '') === family.replace(/"/g, '')
  );

// Median colour of a region (sampled every 4th pixel).
function median(ctx, x, y, w, h) {
  const pixels = ctx.getImageData(x, y, w, h).data,
    channels = [[], [], []];
  for (let i = 0; i < pixels.length; i += SAMPLE_STEP_BYTES)
    for (let k = 0; k < 3; k++) channels[k].push(pixels[i + k]);
  return channels.map(values => values.sort((a, b) => a - b)[values.length >> 1]);
}
// The colour a box should be painted with to hide what is printed in it: its median.
const colourOf = (ctx, W, H, [x0, y0, x1, y1]) => {
  const [r, g, b] = median(ctx, x0 * W, y0 * H, (x1 - x0) * W, (y1 - y0) * H);
  return `rgb(${r},${g},${b})`;
};
// Paints a box with its own median colour.
function fill(ctx, W, H, box) {
  ctx.fillStyle = colourOf(ctx, W, H, box);
  ctx.fillRect(box[0] * W, box[1] * H, (box[2] - box[0]) * W, (box[3] - box[1]) * H);
}
// The frame behind the [Spell Card] line is textured, so the patch has soft edges (a blurred shadow) instead of corners.
function softFill(ctx, W, H, [x0, y0, x1, y1]) {
  const colour = colourOf(ctx, W, H, [x0, y0, x1, y1]),
    feather = H * 0.006,
    far = W * 4;
  ctx.save();
  ctx.fillStyle = ctx.shadowColor = colour;
  ctx.shadowBlur = feather * 2;
  ctx.shadowOffsetX = far;
  ctx.fillRect(x0 * W + feather - far, y0 * H + feather, (x1 - x0) * W - 2 * feather, (y1 - y0) * H - 2 * feather);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = colour;
  ctx.fillRect(x0 * W + feather, y0 * H + feather * 0.6, (x1 - x0) * W - 2 * feather, (y1 - y0) * H - 1.2 * feather);
  ctx.restore();
}
// Squeezed sideways when too long. stroke: a thin outline in the ink colour, so Spectral SemiBold reads as bold.
function squeezed(ctx, text, x, y, max, { right = false, stroke = 0 } = {}) {
  const textWidth = ctx.measureText(text).width,
    squeeze = textWidth > max ? max / textWidth : 1;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.translate(right ? x - Math.min(textWidth, max) : x, y);
  ctx.scale(squeeze, 1);
  ctx.fillText(text, 0, 0);
  if (stroke) {
    ctx.lineWidth = stroke;
    ctx.strokeText(text, 0, 0);
  }
  ctx.restore();
}

// Text broken into paragraphs of pieces (words, or characters for ja/zh) with their width at 100px.
// Pieces are measured once at the 100px font set by the caller, then scaled by breakLines.
function measure(ctx, text, charWrap) {
  const widths = new Map(),
    width = piece => {
      let pieceWidth = widths.get(piece);
      if (pieceWidth === undefined) {
        pieceWidth = ctx.measureText(piece).width;
        widths.set(piece, pieceWidth);
      }
      return pieceWidth;
    };
  const clean = text
    .replace(/[ \t]*\r?\n\s*/g, '\n')
    .replace(/ {2,}/g, ' ')
    .trim();
  return {
    space: width(' '),
    paras: clean
      .split('\n')
      .map(paragraph =>
        (charWrap ? [...paragraph] : paragraph.split(' ').filter(Boolean)).map(t => ({ t, w: width(t) }))
      )
  };
}
// Greedy lines at `scale` (size / MEASURE_SIZE). Each line keeps its pieces so it can be justified without measuring again.
function breakLines({ space, paras }, scale, width, charWrap) {
  const lines = [],
    gap = charWrap ? 0 : space * scale;
  for (const para of paras) {
    let line = [],
      used = 0;
    for (let i = 0; i < para.length; i++) {
      const piece = para[i],
        w = piece.w * scale,
        add = line.length ? gap + w : w;
      if (used + add > width && line.length) {
        if (charWrap && NO_START.includes(piece.t)) {
          line.push(piece);
          lines.push({ pieces: line, used: used + add });
          line = [];
          used = 0;
          continue;
        }
        if (charWrap && line.length > 1 && NO_END.includes(line.at(-1).t)) {
          const carry = line.pop();
          lines.push({ pieces: line, used: used - carry.w * scale });
          line = [carry, piece];
          used = (carry.w + piece.w) * scale;
          continue;
        }
        lines.push({ pieces: line, used });
        line = [piece];
        used = w;
      } else {
        line.push(piece);
        used += add;
      }
    }
    lines.push({ pieces: line, used, last: true });
  }
  return lines;
}
// Draws wrapped lines, spreading the words to justify each line (not paragraph ends, not lines that would get huge gaps).
function drawLines(ctx, lines, scale, x, y, lineHeight, width, charWrap, space) {
  lines.forEach((line, i) => {
    const { pieces } = line,
      top = y + i * lineHeight;
    if (!pieces.length) return;
    const natural = charWrap ? 0 : space * scale,
      inked = pieces.reduce((sum, piece) => sum + piece.w * scale, 0);
    let gap = pieces.length > 1 ? (width - inked) / (pieces.length - 1) : 0;
    // Paragraph ends stay ragged, like the printed cards; so does a line that would need huge gaps.
    if (line.last || gap < natural * 0.5 || gap > Math.max(natural * 6, scale * 40)) gap = natural;
    if (gap === natural && !charWrap) {
      ctx.fillText(pieces.map(piece => piece.t).join(' '), x, top);
      return;
    }
    let penX = x;
    for (const piece of pieces) {
      ctx.fillText(piece.t, penX, top);
      penX += piece.w * scale + gap;
    }
  });
}

// Arabic name: right-aligned, and made smaller when it does not fit. Horizontal squeezing would
// break the joining strokes, so the size is reduced instead.
function drawRtlFitted(ctx, text, right, y, max, size, family, weight) {
  let fontSize = size;
  for (; fontSize > size * RTL_MIN_SCALE; fontSize *= RTL_SHRINK) {
    ctx.font = `${weight} ${Math.round(fontSize)}px ${family}`;
    if (ctx.measureText(text).width <= max) break;
  }
  ctx.fillText(text, right, y);
  return fontSize;
}
// "[type line]" with the brackets drawn in visual order (Arabic bidi would otherwise mirror them).
// Returns the left edge of the opening bracket so a subtype icon can sit beside it.
function drawRtlBracket(ctx, text, right, y, max, size, family, weight, stroke = 0) {
  let fontSize = size,
    close = ']',
    open = '[',
    closeW = 0,
    textW = 0;
  for (; fontSize > size * RTL_MIN_SCALE; fontSize *= RTL_SHRINK) {
    ctx.font = `${weight} ${Math.round(fontSize)}px ${family}`;
    closeW = ctx.measureText(close).width;
    textW = ctx.measureText(text).width;
    if (closeW + textW + ctx.measureText(open).width <= max) break;
  }
  ctx.font = `${weight} ${Math.round(fontSize)}px ${family}`;
  ctx.fillText(close, right, y);
  if (stroke) ctx.strokeText(close, right, y);
  const textRight = right - closeW;
  ctx.fillText(text, textRight, y);
  if (stroke) ctx.strokeText(text, textRight, y);
  const openRight = textRight - textW;
  ctx.fillText(open, openRight, y);
  if (stroke) ctx.strokeText(open, openRight, y);
  return { left: openRight - ctx.measureText(open).width, textRight, size: fontSize };
}
// Arabic body text: one full line at a time, right-aligned. Drawing word by word left-to-right
// (the Latin path) reverses the words, which is what made long Arabic effects unreadable.
function drawRtlLines(ctx, lines, size, right, top, lineHeight) {
  lines.forEach((line, i) => {
    if (line.pieces.length) ctx.fillText(line.pieces.map(piece => piece.t).join(' '), right, top + i * lineHeight);
  });
}

// info: {name, desc, line, kind: 'monster'|'spell'|'trap', flavor, icon}; lang: 'fr', 'ja', ...
// fonts: {name, text} CSS families for Latin scripts. Returns the canvas.
// Draws the localized card into `canvas` from the English `scan` picture. `scale` multiplies the scan size.
export function drawLocalizedCard(
  canvas,
  scan,
  info,
  { lang, scale = 1.5, fonts = { name: 'YGO Card Name', text: 'YGO Card Text' }, locale } = {}
) {
  const W = Math.round(scan.width * scale),
    H = Math.round(scan.height * scale);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (locale && 'lang' in ctx) ctx.lang = locale; // picks the right CJK glyph forms where the browser supports it
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(scan, 0, 0, W, H);
  const cjk = CJK_FONT[lang],
    charWrap = lang === 'ja' || lang === 'zh' || lang === 'zh-tw',
    isMon = info.kind === 'monster',
    rtl = lang === 'ar';
  const faces = rtl ? {} : CARD_FACES[lang] || (cjk ? {} : CARD_FACES.latin),
    baseName = rtl ? ARABIC_FONT : cjk || `"${fonts.name}",sans-serif`,
    baseText = rtl ? ARABIC_FONT : cjk || `"${fonts.text}",serif`;
  const nameFont = stack(faces.name, baseName),
    textFont = stack(faces.text, baseText),
    typeFont = stack(faces.type, baseName),
    flavorFont = stack(faces.flavor, baseText);
  const nameScale = faces.nameScale && faceLoaded(faces.name) ? faces.nameScale : 1;
  const heavy = cjk || rtl ? 700 : 600,
    typeStroke = faces.type ? 0 : 1; // the bold small caps need no outline to read as bold
  ctx.textBaseline = 'alphabetic';
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = rtl ? 'right' : 'left';

  // Name: monsters print it dark on a light box, Spells and Traps light on their coloured box.
  fill(ctx, W, H, rtl ? NAME_RTL : NAME);
  ctx.fillStyle = isMon ? INK : '#fdfbf4';
  const nameSize = Math.round(H * (cjk ? 0.042 : rtl ? 0.043 : 0.046) * nameScale);
  ctx.font = `${heavy} ${nameSize}px ${nameFont}`;
  if (!isMon) {
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = H * 0.004;
  }
  if (rtl)
    drawRtlFitted(
      ctx,
      info.name,
      NAME_RTL[2] * W - W * 0.012,
      H * 0.0915,
      (NAME_RTL[2] - NAME_RTL[0]) * W - W * 0.03,
      nameSize,
      nameFont,
      heavy
    );
  else squeezed(ctx, info.name, NAME[0] * W + W * 0.012, H * 0.0915, (NAME[2] - NAME[0]) * W - W * 0.03);
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  // [Spell Card] / [Trap Card], with the sub-type icon (Continuous, Equip, ...) cut out first and put back beside "[".
  if (!isMon) {
    let icon = null;
    const [iconX, iconY, iconRadius] = ICON,
      iconSize = Math.ceil(iconRadius * 2 * W);
    if (info.icon) {
      icon = document.createElement('canvas');
      icon.width = icon.height = iconSize;
      icon
        .getContext('2d')
        .drawImage(
          canvas,
          iconX * W - iconRadius * W,
          iconY * H - iconRadius * W,
          iconSize,
          iconSize,
          0,
          0,
          iconSize,
          iconSize
        );
    }
    softFill(ctx, W, H, ST_LINE);
    const open = cjk ? '【' : '[',
      close = cjk ? '】' : ']',
      base = H * 0.157,
      right = BRACKET_RIGHT * W;
    ctx.fillStyle = ctx.strokeStyle = INK;
    ctx.font = `${heavy} ${Math.round(H * 0.03)}px ${typeFont}`;
    const stroke = cjk ? 0 : H * 0.0014 * typeStroke;
    if (rtl) {
      const line = drawRtlBracket(
        ctx,
        info.line,
        right,
        base,
        right - ST_LINE[0] * W - W * 0.008,
        H * 0.03,
        typeFont,
        heavy
      );
      if (icon) {
        const iconLeft = line.left - W * 0.004 - 2 * iconRadius * W;
        ctx.save();
        ctx.beginPath();
        ctx.arc(iconLeft + iconRadius * W, iconY * H, iconRadius * W, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(icon, iconLeft, iconY * H - iconRadius * W);
        ctx.restore();
      }
    } else {
      squeezed(ctx, close, right, base, W, { right: true, stroke });
      let end = right - ctx.measureText(close).width;
      if (icon) {
        const iconLeft = end - W * 0.004 - 2 * iconRadius * W;
        ctx.save();
        ctx.beginPath();
        ctx.arc(iconLeft + iconRadius * W, iconY * H, iconRadius * W, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(icon, iconLeft, iconY * H - iconRadius * W);
        ctx.restore();
        end = iconLeft - W * 0.004;
      }
      squeezed(ctx, open + info.line, end, base, end - ST_LINE[0] * W, { right: true, stroke });
    }
  }

  // Text box: the monster type line, then the text at the largest size that fits.
  const box = isMon ? TEXT : TEXT_ST;
  fill(ctx, W, H, box);
  ctx.fillStyle = ctx.strokeStyle = INK;
  let top = box[1] * H + H * 0.004;
  const left = box[0] * W + W * 0.007,
    right = box[2] * W - W * 0.007;
  if (isMon) {
    ctx.font = `${heavy} ${Math.round(H * 0.0215)}px ${typeFont}`;
    if (rtl)
      drawRtlBracket(
        ctx,
        info.line,
        right,
        top + H * 0.019,
        (box[2] - box[0]) * W - W * 0.014,
        H * 0.0215,
        typeFont,
        heavy,
        H * 0.001
      );
    else
      squeezed(
        ctx,
        cjk ? `【${info.line}】` : `[${info.line}]`,
        box[0] * W + W * 0.006,
        top + H * 0.019,
        (box[2] - box[0]) * W - W * 0.014,
        { stroke: cjk ? 0 : H * 0.001 * typeStroke }
      );
    top += H * 0.026;
  }
  const width = (box[2] - box[0]) * W - W * 0.014,
    room = box[3] * H - top - (rtl ? H * 0.003 : H * 0.004),
    lineFactor = rtl ? 1.26 : cjk ? 1.18 : 1.12;
  const italic = info.flavor && !cjk && !rtl,
    style = `${italic ? 'italic ' : ''}500`,
    bodyFont = italic ? flavorFont : textFont;
  ctx.font = `${style} 100px ${bodyFont}`;
  const measured = measure(ctx, info.desc || '', charWrap);
  const fits = size =>
    breakLines(measured, size / MEASURE_SIZE, width * 0.99, charWrap).length * size * lineFactor <= room;
  let lo = rtl ? H * 0.0065 : H * 0.008,
    hi = rtl ? H * 0.0225 : H * 0.0215;
  if (fits(hi)) lo = hi;
  else
    for (let i = 0; i < FIT_STEPS; i++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) lo = mid;
      else hi = mid;
    }
  const size = lo;
  ctx.font = `${style} ${size}px ${bodyFont}`;
  if (rtl)
    drawRtlLines(
      ctx,
      breakLines(measured, size / MEASURE_SIZE, width * 0.99, charWrap),
      size,
      right,
      top + size,
      size * lineFactor
    );
  else
    drawLines(
      ctx,
      breakLines(measured, size / MEASURE_SIZE, width * 0.99, charWrap),
      size / MEASURE_SIZE,
      left,
      top + size,
      size * lineFactor,
      width * 0.99,
      charWrap,
      measured.space
    );
  return canvas;
}
