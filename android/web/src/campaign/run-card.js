// Shareable end-of-run tablet, drawn on canvas so the on-screen card and the copied PNG are identical.
// Stone and crack textures: Poly Haven "Grey Plaster 02" and "Cracked Concrete" (CC0), see assets/CREDITS.md.
// Easy frame flowers: Microsoft Fluent Emoji "Cherry blossom" and "Blossom" (MIT), see assets/CREDITS.md.
import { replayVersion } from "../generated/replay-version.js";
import { t as tr, currentLocale } from "../core/i18n.js";
import { saveDeckImage } from "../deck/save-deck-image.js";
import { curseIconFile } from "../packs/experience-ui.js";
// Pixel size of the card (the same numbers as W and H below).
export const RUN_CARD_SIZE = { width: 1080, height: 1350 };
const W = 1080,
  H = 1350,
  TEXT_LEFT = 80,
  TEXT_RIGHT = 1000,
  BOSS_EVERY = 3; // BOSS_EVERY mirrors content.py.
import { runLength as runLengthOf, isBossDuel } from "./run-shape.js";
// Android has no Impact, so the card bundles Bebas Neue (SIL OFL 1.1, notice inside the font file) as the fallback.
// Font stacks: DISPLAY for titles, UI for small text, SERIF for decoration.
// Duels in a run when the content does not say (content.runLength).
const DEFAULT_RUN_LENGTH = 9;
// 2 ** 32: divides a xorshift32 state into a number from 0 up to 1.
const UINT32_RANGE = 4294967296;
const DISPLAY = 'Impact,"YGO Display","Arial Black",sans-serif',
  UI = 'Arial,"Helvetica Neue",sans-serif',
  SERIF = 'Georgia,"Noto Serif",serif';
// Challenge level colours from the level badges in mobile.css: [light, dark, edge].
const LEVEL_COLORS = {
  "-1": ["#3a5866", "#1c2f38", "#7fa3b0"],
  0: ["#31966c", "#104a36", "#72deb1"],
  1: ["#368cd0", "#173c89", "#85c9ff"],
  2: ["#9860cf", "#4b2379", "#d5a5ff"],
  3: ["#d14f70", "#7d183c", "#ff95b1"],
  4: ["#dc853d", "#8b3c12", "#ffc18c"],
  5: ["#d9a441", "#8a5612", "#ffe182"],
  6: ["#b46cff", "#3a1f6e", "#ffc4f2"],
};
// Colour theme of a lost run (a won run builds its theme with winStyle). Colours are CSS strings; frame is a list of
// [gradient position, colour] stops, rim is the border width in pixels.
const LOSS = {
  rim: 28,
  frame: [
    [0, "#a3aeb7"],
    [0.5, "#7c8892"],
    [1, "#56616b"],
  ],
  tint: "rgba(14,32,42,.46)",
  glow: "rgba(160,182,196,.1)",
  panel: "rgba(10,25,34,.86)",
  line: "rgba(98,137,148,.8)",
  row: "rgba(25,49,61,.92)",
  ink: "#e8f3f1",
  soft: "#a9c1c8",
  accent: "#ff838a",
  good: "#85ceaa",
  bad: "#ff838a",
  edgeLight: "rgba(240,244,248,.55)",
  edgeDark: "rgba(0,0,0,.6)",
};

// Colour helpers: rgb() splits "#rrggbb", rgba() adds an alpha, mix() blends two colours.
function rgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}
// A hex colour with alpha, as an rgba() string.
function rgba(hex, alpha) {
  return `rgba(${rgb(hex).join(",")},${alpha})`;
}
// Blends two hex colours: amount 0 gives `from`, 1 gives `to`.
function mix(from, to, amount) {
  const fromRgb = rgb(from),
    toRgb = rgb(to);
  return (
    "#" +
    fromRgb
      .map((channel, i) =>
        Math.round(channel + (toRgb[i] - channel) * amount)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
// A won run's tablet is polished metal in the colour of the challenge level it cleared.
// Special clears. Flawless beats Relicless, then Level 6. (The champion frame below is no longer used.)
// Overrides of the winning theme for the special clears named by runCardVariant ("relicless", "flawless", "shadow"; "champion" is unused).
// flair names the extra sparkle effect drawn over the metal.
const SPECIAL = {
  relicless: {
    frame: [
      [0, "#2b2f33"],
      [0.2, "#8d969e"],
      [0.4, "#4a5157"],
      [0.5, "#d6dde2"],
      [0.6, "#4a5157"],
      [0.8, "#8d969e"],
      [1, "#2b2f33"],
    ],
    metal: ["#4a5157", "#8d969e", "#d6dde2"],
    flair: null,
    accent: "#d6dde2",
    good: "#d6dde2",
    soft: "#c3ccd2",
    line: "rgba(141,150,158,.6)",
    glow: "rgba(214,221,226,.12)",
  },
  champion: {
    frame: [
      [0, "#120d05"],
      [0.18, "#b8862a"],
      [0.34, "#2a1e0a"],
      [0.5, "#ffe9a3"],
      [0.66, "#2a1e0a"],
      [0.84, "#b8862a"],
      [1, "#120d05"],
    ],
    metal: ["#2a1e0a", "#b8862a", "#ffe9a3"],
    flair: "glitter",
    accent: "#ffd76e",
    good: "#ffd76e",
    soft: "#e8d7a8",
    line: "rgba(184,134,42,.6)",
    glow: "rgba(255,215,110,.16)",
    tint: "rgba(8,6,2,.62)",
    panel: "rgba(14,10,4,.88)",
    row: "rgba(34,26,12,.92)",
  },
  flawless: {
    frame: [
      [0, "#8fa5c9"],
      [0.2, "#ffffff"],
      [0.4, "#c9d8ee"],
      [0.5, "#ffffff"],
      [0.6, "#c9d8ee"],
      [0.8, "#ffffff"],
      [1, "#8fa5c9"],
    ],
    metal: ["#c9d8ee", "#ffffff", "#ffffff"],
    flair: "prism",
    accent: "#e6f0ff",
    good: "#bfe0ff",
    soft: "#dbe6f5",
    line: "rgba(201,216,238,.7)",
    glow: "rgba(255,255,255,.2)",
  },
  // Easy mode clears (user, 2026-12-12): a bright pink frame with flower icons; before, they looked like a Level 0 clear.
  easy: {
    frame: [
      [0, "#8a0f4f"],
      [0.18, "#ff4fa3"],
      [0.34, "#d61f7a"],
      [0.5, "#ffd1ea"],
      [0.66, "#d61f7a"],
      [0.84, "#ff4fa3"],
      [1, "#8a0f4f"],
    ],
    metal: ["#d61f7a", "#ff4fa3", "#ffd1ea"],
    flair: "flowers",
    accent: "#ff8cc6",
    good: "#ff9ccf",
    soft: "#ffd6ea",
    line: "rgba(255,79,163,.6)",
    glow: "rgba(255,79,163,.22)",
  },
  // Level 6 (user, 2026-12-25): rainbow metal under the prism foil, and pastel rainbow trim; on the old dark purple
  // metal the foil showed as mostly purple.
  shadow: {
    frame: [
      [0, "#ff5f8f"],
      [0.17, "#ffb347"],
      [0.33, "#ffe66b"],
      [0.5, "#6be6a0"],
      [0.67, "#5cc8ff"],
      [0.83, "#9b7bff"],
      [1, "#ff6ad5"],
    ],
    metal: ["#86d6ff", "#ff8fc4", "#fff08a"],
    flair: "prism",
    accent: "#d9b0ff",
    good: "#d9b0ff",
    soft: "#d8c6ec",
    line: "rgba(122,63,209,.65)",
    glow: "rgba(166,107,255,.2)",
    tint: "rgba(14,4,24,.6)",
    panel: "rgba(16,6,28,.88)",
    row: "rgba(34,16,54,.92)",
  },
};
// Beating the optional champion (Obelisk, 2004 World Champion) keeps the challenge level's colour: a gold champion frame
// was too easy to mistake for a Level 5 win (user, 2026-11-12). The title still names the champion.
// Which special clear a finished run earns, or null: flawless (no damage taken), relicless (challenge level -1), shadow (level 6).
export const runCardVariant = (run, level) =>
  run.stage !== "complete"
    ? null
    : run.stats?.damage_taken === 0
      ? "flawless"
      : level < 0
        ? "relicless"
        : level === 6
          ? "shadow"
          : null;
// Theme of a won run: polished metal in the colour of the challenge level (LEVEL_COLORS), plus any special override.
function winStyle(level, variant = null) {
  const [light, dark, edge] = LEVEL_COLORS[level] || LEVEL_COLORS[0],
    shine = mix(edge, "#ffffff", 0.65);
  // Level 5 gets a rarity-style gold glitter on top of the metal.
  return {
    rim: 44,
    frame: [
      [0, dark],
      [0.18, edge],
      [0.34, light],
      [0.5, shine],
      [0.66, light],
      [0.84, edge],
      [1, dark],
    ],
    metal: [light, edge, shine],
    flair: level === 5 ? "glitter" : null,
    tint: "rgba(14,34,46,.42)",
    glow: rgba(light, 0.22),
    panel: "rgba(10,27,37,.84)",
    line: rgba(edge, 0.55),
    row: "rgba(25,49,61,.9)",
    ink: "#f4f8f8",
    soft: mix(edge, "#e8f3f1", 0.55),
    accent: edge,
    good: edge,
    bad: "#ff838a",
    edgeLight: "rgba(255,255,255,.9)",
    edgeDark: rgba(mix(dark, "#000000", 0.4), 0.85),
    ...SPECIAL[variant],
  };
}

// Path helpers: add a rounded rectangle, a polygon or a circle to the current path.
function addRR(ctx, x, y, w, h, radius) {
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}
// Adds a closed polygon through points ([[x, y], ...]) to the current path.
function addPoly(ctx, points) {
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
}
// Adds a full circle to the current path.
function addCircle(ctx, x, y, radius) {
  ctx.moveTo(x + radius, y);
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.closePath();
}
// Starts a new path and lets `add` fill it in.
function path(ctx, add) {
  ctx.beginPath();
  add(ctx);
}
// Roman numeral for 1-3999; anything else comes back as plain digits.
function roman(number) {
  if (!(number > 0) || number > 3999) return String(number);
  let result = "";
  for (const [value, letters] of [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ])
    while (number >= value) {
      result += letters;
      number -= value;
    }
  return result;
}
// A blank off-screen canvas the size of the card.
function layer() {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  return canvas;
}
// Linear gradient from [position, colour] stops.
function gradient(ctx, stops, x0, y0, x1, y1) {
  const linear = ctx.createLinearGradient(x0, y0, x1, y1);
  stops.forEach(([offset, color]) => linear.addColorStop(offset, color));
  return linear;
}

// options.upper writes the translated text in capitals, so a name inside it (Obelisk the Tormentor) is translated
// first.
// Draws one line with a dark drop shadow. options: size, family, weight, spacing (letter spacing), align, color, upper
// (capitals), fit (shrink the font to this width, down to options.min), max (cut with an ellipsis at this width), glow.
// The text is translated with tr().
function text(ctx, theme, str, x, y, options = {}) {
  str = tr(str);
  if (options.upper) str = String(str).toLocaleUpperCase(currentLocale());
  ctx.save();
  let size = options.size || 20;
  const family = options.family || UI,
    weight = options.weight || "bold",
    font = (px) => `${weight} ${px}px ${family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = (options.spacing || 0) + "px";
  ctx.font = font(size);
  if (options.fit)
    while (
      size > (options.min || 14) &&
      ctx.measureText(str).width > options.fit
    ) {
      size -= 2;
      ctx.font = font(size);
    }
  let shown = String(str);
  if (options.max && ctx.measureText(shown).width > options.max) {
    while (shown.length > 1 && ctx.measureText(shown + "…").width > options.max)
      shown = shown.slice(0, -1);
    shown = shown.trimEnd() + "…";
  }
  ctx.textAlign = options.align || "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "rgba(0,0,0,.65)";
  ctx.fillText(shown, x, y + Math.max(1.5, size / 20));
  if (options.glow) {
    ctx.shadowColor = options.glow;
    ctx.shadowBlur = 26;
  }
  ctx.fillStyle = options.color || theme.ink;
  ctx.fillText(shown, x, y);
  ctx.restore();
}
// Japanese and Chinese have no spaces, so they wrap between characters (interface languages, 2026-11-08).
function wrap(ctx, str, max, size, weight = "normal") {
  ctx.save();
  ctx.font = `${weight} ${size}px ${UI}`;
  str = String(tr(str));
  const cjk = !/\s/.test(str.trim()) && /[぀-ヿ㐀-鿿가-힯]/.test(str),
    separator = cjk ? "" : " ";
  const lines = [];
  let line = "";
  for (const word of cjk ? Array.from(str) : str.split(/\s+/)) {
    const next = line ? line + separator + word : word;
    if (line && ctx.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  // Never leave one short word alone on the last line.
  const lineCount = lines.length;
  if (lineCount > 1 && lines[lineCount - 1].length < 5) {
    const previousWords = lines[lineCount - 2].split(" ");
    if (previousWords.length > 1) {
      lines[lineCount - 1] = previousWords.pop() + " " + lines[lineCount - 1];
      lines[lineCount - 2] = previousWords.join(" ");
    }
  }
  ctx.restore();
  return lines;
}
// A framed rounded panel in the theme's colours.
function panel(ctx, theme, x, y, w, h, radius = 8) {
  ctx.save();
  path(ctx, (c) => addRR(c, x, y, w, h, radius));
  ctx.fillStyle = theme.panel;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = theme.line;
  ctx.stroke();
  ctx.restore();
}
// A centred small caps heading above a panel.
function heading(ctx, theme, str, centerX, y) {
  text(ctx, theme, str, centerX, y, {
    size: 20,
    spacing: 2,
    align: "center",
    color: theme.accent,
    fit: TEXT_RIGHT - TEXT_LEFT,
    min: 14,
  });
}

// The outline of the stone tablet: a clean rounded rectangle for a win, a cracked one with a broken top-right corner for a loss
// (the chips come from `rand`, so a run always breaks the same way).
function slabShape(won, rand) {
  const margin = 14;
  if (won)
    return (ctx) =>
      addRR(ctx, margin, margin, W - 2 * margin, H - 2 * margin, 18);
  // Broken top-right corner; small chips elsewhere, bottom kept nearly straight.
  const points = [
    [margin, margin + 10],
    [margin + 10, margin],
    [W - 196, margin],
    [W - 166, margin + 24],
    [W - 132, margin + 16],
    [W - 104, margin + 56],
    [W - 70, margin + 46],
    [W - margin, margin + 98],
    [W - margin, 612],
    [W - margin - 7, 624],
    [W - margin - 2, 632],
    [W - margin, 646],
    [W - margin, H - margin - 9],
    [W - margin - 9, H - margin],
  ];
  for (const [chipX, chipWidth, chipDepth] of [
    [930, 26, 7],
    [742, 18, 5],
    [505, 34, 9],
    [268, 20, 6],
    [120, 14, 4],
  ]) {
    const jitter = rand() * 0.3;
    points.push(
      [chipX + chipWidth / 2, H - margin],
      [chipX + chipWidth * (0.1 + jitter), H - margin - chipDepth],
      [chipX - chipWidth * 0.25, H - margin - chipDepth * 0.55],
      [chipX - chipWidth / 2, H - margin],
    );
  }
  points.push(
    [margin + 9, H - margin],
    [margin, H - margin - 9],
    [margin, 790],
    [margin + 8, 778],
    [margin + 3, 770],
    [margin, 756],
  );
  return (ctx) => addPoly(ctx, points);
}

// The game's own page background, darkened the same way the app does.
function backdrop(ctx, img) {
  ctx.fillStyle = "#06121a";
  ctx.fillRect(0, 0, W, H);
  if (img) {
    const scale = Math.max(W / img.width, H / img.height);
    ctx.drawImage(
      img,
      (W - img.width * scale) / 2,
      (H - img.height * scale) / 2,
      img.width * scale,
      img.height * scale,
    );
  }
  const shade = ctx.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, "rgba(4,16,24,.45)");
  shade.addColorStop(1, "rgba(4,16,24,.7)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
}
// The stone slab: metal frame band, stone texture and tint.
function tablet(ctx, cardData, theme, shape, textures) {
  const inset = theme.rim + 14,
    field = (c) =>
      addRR(
        c,
        inset,
        inset,
        W - 2 * inset,
        H - 2 * inset,
        cardData.won ? 10 : 4,
      );
  // Frame band: the slab minus its see-through field.
  ctx.save();
  ctx.beginPath();
  shape(ctx);
  field(ctx);
  ctx.clip("evenodd");
  ctx.fillStyle = gradient(ctx, theme.frame, 0, 0, W, H);
  ctx.fillRect(0, 0, W, H);
  if (cardData.won) {
    const shine = gradient(
      ctx,
      [
        [0, "rgba(255,255,255,0)"],
        [0.4, "rgba(255,255,255,0)"],
        [0.47, "rgba(255,255,255,.75)"],
        [0.54, "rgba(255,255,255,0)"],
        [0.78, "rgba(255,255,255,0)"],
        [0.82, "rgba(255,255,255,.5)"],
        [0.86, "rgba(255,255,255,0)"],
      ],
      0,
      0,
      W,
      H * 0.7,
    );
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = shine;
    ctx.fillRect(0, 0, W, H);
    if (theme.flair) frameFoil(ctx, theme, inset, textures);
  } else {
    if (textures.stone) {
      ctx.globalCompositeOperation = "overlay";
      ctx.globalAlpha = 0.35;
      ctx.drawImage(textures.stone, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (textures.cracks) {
      ctx.globalCompositeOperation = "multiply";
      ctx.drawImage(textures.cracks, 0, 0, W, H);
    }
  }
  ctx.restore();
  // See-through field tinted with the tablet's material.
  ctx.save();
  path(ctx, field);
  ctx.clip();
  ctx.fillStyle = theme.tint;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 180, 20, W / 2, 300, 900);
  glow.addColorStop(0, theme.glow);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  if (!cardData.won && textures.cracks) fractures(ctx, textures.cracks);
  if (theme.flair) fieldFoil(ctx, theme, field);
  ctx.restore();
  // Step from the frame down into the field.
  ctx.save();
  path(ctx, field);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(0,0,0,.55)";
  ctx.stroke();
  ctx.translate(-1.5, -1.5);
  path(ctx, field);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = cardData.won
    ? "rgba(255,255,255,.7)"
    : "rgba(220,230,236,.35)";
  ctx.stroke();
  ctx.restore();
}
// A four-point star.
function sparkle(ctx, x, y, radius) {
  ctx.beginPath();
  ctx.moveTo(x, y - radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.quadraticCurveTo(x, y, x, y + radius);
  ctx.quadraticCurveTo(x, y, x - radius, y);
  ctx.quadraticCurveTo(x, y, x, y - radius);
  ctx.fill();
}
// Glitter or prism sparkles over the frame (theme.flair), from a fixed seed so every card looks the same each time.
function frameFoil(ctx, theme, inset, tex = {}) {
  let seed = 0x5eed;
  // xorshift32: the same numbers on every draw.
  const rand = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / UINT32_RANGE;
  };
  ctx.save();
  if (theme.flair === "prism") {
    // Secret-rare foil: a rainbow wash plus fine diagonal foil lines.
    ctx.globalCompositeOperation = "overlay";
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = gradient(
      ctx,
      [
        [0, "#ff6b8a"],
        [0.17, "#ffd36b"],
        [0.34, "#7dffb2"],
        [0.5, "#6bd5ff"],
        [0.67, "#a98cff"],
        [0.84, "#ff7ad9"],
        [1, "#ff6b8a"],
      ],
      0,
      0,
      W,
      H,
    );
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "screen";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "rgba(255,255,255,.22)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let offset = -H; offset < W; offset += 7) {
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + H, H);
    }
    ctx.stroke();
  }
  if (theme.flair === "flowers") {
    blossoms(ctx, inset, rand, tex.flowers || []);
    ctx.restore();
    return;
  }
  // Glitter scattered over the frame band.
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = theme.flair === "prism" ? "#f2fdff" : "#fff6d2";
  for (let i = 0; i < 1400; i++) {
    const x = 14 + rand() * (W - 28),
      y = 14 + rand() * (H - 28);
    if (x > inset && x < W - inset && y > inset && y < H - inset) continue;
    ctx.globalAlpha = 0.35 + rand() * 0.65;
    ctx.fillRect(x, y, 1.2 + rand() * 2, 1.2 + rand() * 2);
  }
  for (let i = 0; i < 120; i++) {
    const x = 14 + rand() * (W - 28),
      y = 14 + rand() * (H - 28);
    if (x > inset && x < W - inset && y > inset && y < H - inset) continue;
    ctx.globalAlpha = 0.6 + rand() * 0.4;
    sparkle(ctx, x, y, 4 + rand() * rand() * 17);
  }
  ctx.restore();
}
// Easy frame flowers: the two flower icons all around the band, turned and sized a little differently each, with a
// bigger one over each corner. Without the icons (offline, failed load) the pink frame is drawn plain.
function blossoms(ctx, f, rand, icons) {
  if (!icons.length) return;
  const mid = (14 + f) / 2,
    band = f - 14,
    spots = [];
  for (let x = 90; x < W - 60; x += 62 + rand() * 26)
    spots.push([x, mid], [x + 20, H - mid]);
  for (let y = 100; y < H - 60; y += 62 + rand() * 26)
    spots.push([mid, y], [W - mid, y + 20]);
  const draw = (x, y, size) => {
    const img = icons[Math.floor(rand() * icons.length)];
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate((rand() - 0.5) * 1.2);
    ctx.shadowColor = "rgba(90,0,40,.45)";
    ctx.shadowBlur = size * 0.18;
    ctx.shadowOffsetY = size * 0.05;
    ctx.drawImage(img, -size / 2, -size / 2, size, size);
    ctx.restore();
  };
  for (const [x, y] of spots)
    draw(
      x + (rand() - 0.5) * 10,
      y + (rand() - 0.5) * 8,
      band * (0.85 + rand() * 0.3),
    );
  for (const [x, y] of [
    [mid + 4, mid + 4],
    [W - mid - 4, mid + 4],
    [mid + 4, H - mid - 4],
    [W - mid - 4, H - mid - 4],
  ])
    draw(x, y, band * 1.45);
}
// Light effects over the picture area for the theme's flair (rays of light for glitter, a sheen for prism).
function fieldFoil(ctx, theme, field) {
  ctx.save();
  if (theme.flair === "glitter") {
    // Faint rays of light fanning out from behind the title.
    ctx.fillStyle = rgba(theme.accent, 0.07);
    for (let i = 0; i < 32; i++) {
      const angle = (i / 32) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(W / 2, 140);
      ctx.arc(W / 2, 140, 1700, angle, angle + Math.PI / 64);
      ctx.fill();
    }
  } else if (theme.flair === "flowers") {
    // A soft pink bloom over the field instead of the rainbow foil.
    const g = ctx.createRadialGradient(W / 2, 200, 40, W / 2, 500, 1100);
    g.addColorStop(0, "rgba(255,120,190,.16)");
    g.addColorStop(1, "rgba(255,120,190,.04)");
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  } else {
    const rainbow = gradient(
      ctx,
      [
        [0, "rgba(255,80,140,.16)"],
        [0.18, "rgba(255,170,70,.14)"],
        [0.34, "rgba(255,230,90,.12)"],
        [0.5, "rgba(90,240,150,.14)"],
        [0.66, "rgba(70,200,255,.16)"],
        [0.82, "rgba(145,110,255,.16)"],
        [1, "rgba(255,95,210,.16)"],
      ],
      0,
      0,
      W,
      H,
    );
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = rainbow;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "source-over";
  }
  // Light spilling in from the frame onto the field.
  ctx.beginPath();
  ctx.rect(-200, -200, W + 400, H + 400);
  field(ctx);
  ctx.shadowColor = rgba(theme.accent, 0.6);
  ctx.shadowBlur = 70;
  ctx.fillStyle = "#000";
  ctx.fill("evenodd");
  ctx.restore();
}
// Draws the crack texture as faint light lines across a lost run's glassy field.
function fractures(ctx, img) {
  // Strongest by the broken corner.
  const canvas = layer(),
    crackCtx = canvas.getContext("2d");
  crackCtx.drawImage(img, 0, 0, W, H);
  crackCtx.globalCompositeOperation = "difference";
  crackCtx.fillStyle = "#fff";
  crackCtx.fillRect(0, 0, W, H);
  crackCtx.globalCompositeOperation = "destination-in";
  const mask = crackCtx.createRadialGradient(W - 60, 60, 40, W - 60, 60, 1400);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(1, "rgba(0,0,0,.35)");
  crackCtx.fillStyle = mask;
  crackCtx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.globalAlpha = 0.32;
  ctx.drawImage(canvas, 0, 0);
  ctx.restore();
}
// Outer bevel: lit along the top-left, dark along the bottom-right.
function edges(ctx, cardData, theme, shape) {
  // Outer bevel: lit along the top-left, dark along the bottom-right.
  ctx.save();
  path(ctx, shape);
  ctx.clip();
  const bevel = ctx.createLinearGradient(0, 0, W, H);
  bevel.addColorStop(0, theme.edgeLight);
  bevel.addColorStop(0.5, "rgba(255,255,255,0)");
  bevel.addColorStop(0.5, "rgba(0,0,0,0)");
  bevel.addColorStop(1, theme.edgeDark);
  path(ctx, shape);
  ctx.lineWidth = cardData.won ? 10 : 7;
  ctx.strokeStyle = bevel;
  ctx.stroke();
  ctx.restore();
  ctx.save();
  path(ctx, shape);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(0,0,0,.85)";
  ctx.stroke();
  ctx.restore();
}

// Eyebrow line and big title.
function header(ctx, cardData, theme) {
  if (cardData.eyebrow)
    text(ctx, theme, cardData.eyebrow, W / 2, 104, {
      size: 22,
      spacing: 3,
      align: "center",
      color: cardData.won ? theme.accent : theme.bad,
    });
  const o = {
    upper: true,
    size: 62,
    family: DISPLAY,
    weight: "normal",
    spacing: 1,
    fit: TEXT_RIGHT - TEXT_LEFT,
    min: 36,
    align: "center",
    color: cardData.won ? "#ffe066" : theme.ink,
    glow: theme.flair && rgba(theme.accent, 0.85),
  };
  if (cardData.won && cardData.easy && !cardData.variant)
    rainbowWord(
      ctx,
      theme,
      cardData.title,
      tr("Easy"),
      W / 2,
      cardData.eyebrow ? 166 : 150,
      o,
    );
  else text(ctx, theme, cardData.title, W / 2, cardData.eyebrow ? 166 : 150, o);
}
// "EASY RUN CLEARED" (user, 2026-12-12): the word "Easy" in bold rainbow colours, the rest as every won title. In other
// languages the translated word is looked up in the translated title; without it the whole title is drawn as usual.
// Bright tones and a dark outline keep the word readable on any frame (user: too hard to read without them).
const RAINBOW = [
  "#ff6b78",
  "#ffad5c",
  "#ffeb66",
  "#7cf28a",
  "#66d0ff",
  "#b99bff",
  "#ff8be6",
];
function rainbowWord(ctx, t, title, word, x, y, o) {
  const str = String(tr(title)).toLocaleUpperCase(currentLocale()),
    key = String(word).toLocaleUpperCase(currentLocale()),
    at = str.indexOf(key);
  if (!key || at < 0) return text(ctx, t, title, x, y, o);
  ctx.save();
  let size = o.size;
  const f = (s, w = "normal") => `${w} ${s}px ${o.family}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = o.spacing + "px";
  ctx.font = f(size);
  while (size > o.min && ctx.measureText(str).width > o.fit) {
    size -= 2;
    ctx.font = f(size);
  }
  const parts = [
    [str.slice(0, at), false],
    [str.slice(at, at + key.length), true],
    [str.slice(at + key.length), false],
  ].filter((p) => p[0]);
  // The bold word gets a little more letter spacing, so its outlined letters do not touch.
  const style = (p) => {
    ctx.font = f(size, p[1] ? "bold" : "normal");
    if ("letterSpacing" in ctx)
      ctx.letterSpacing = o.spacing + (p[1] ? Math.round(size / 9) : 0) + "px";
  };
  const width = (p) => (style(p), ctx.measureText(p[0]).width);
  const widths = parts.map(width),
    total = widths.reduce((a, b) => a + b, 0);
  let left = x - total / 2;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  parts.forEach((p, i) => {
    style(p);
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(0,0,0,.65)";
    ctx.fillText(p[0], left, y + Math.max(1.5, size / 20));
    if (p[1]) {
      // One solid rainbow colour per letter, spread over the whole rainbow.
      const letters = Array.from(p[0]),
        n = letters.length;
      let lx = left;
      letters.forEach((ch, k) => {
        ctx.lineJoin = "round";
        ctx.lineWidth = Math.max(4, size / 8);
        ctx.strokeStyle = "#1c0612";
        ctx.strokeText(ch, lx, y);
        ctx.fillStyle =
          RAINBOW[n > 1 ? Math.round((k * (RAINBOW.length - 1)) / (n - 1)) : 0];
        ctx.fillText(ch, lx, y);
        lx += ctx.measureText(ch).width;
      });
    } else {
      if (o.glow) {
        ctx.shadowColor = o.glow;
        ctx.shadowBlur = 26;
      }
      ctx.fillStyle = o.color;
      ctx.fillText(p[0], left, y);
    }
    left += widths[i];
  });
  ctx.restore();
}

// Path of an arched alcove (rounded top) for the character portrait.
function niche(ctx, x, y, w, h) {
  const archHeight = 64;
  ctx.moveTo(x, y + archHeight);
  ctx.quadraticCurveTo(x, y, x + w / 2, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + archHeight);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}
// The duelist's picture in its alcove.
function portrait(ctx, cardData, theme, x, y, w, h) {
  // The alcove's outline, used to clip the picture.
  const add = (c) => niche(c, x, y, w, h);
  ctx.save();
  path(ctx, add);
  ctx.clip();
  ctx.fillStyle = theme.panel;
  ctx.fillRect(x, y, w, h);
  const glow = ctx.createRadialGradient(
    x + w / 2,
    y + h * 0.42,
    10,
    x + w / 2,
    y + h * 0.42,
    w * 0.75,
  );
  glow.addColorStop(
    0,
    cardData.won ? rgba(theme.metal[1], 0.4) : "rgba(133,206,170,.16)",
  );
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  const img = cardData.portrait;
  if (img) {
    const scale = Math.min((w - 10) / img.width, (h - 8) / img.height),
      drawWidth = img.width * scale,
      drawHeight = img.height * scale;
    ctx.drawImage(
      img,
      x + (w - drawWidth) / 2,
      y + h - drawHeight,
      drawWidth,
      drawHeight,
    );
  }
  ctx.restore();
  ctx.save();
  path(ctx, add);
  ctx.lineWidth = cardData.won ? 4 : 2;
  ctx.strokeStyle = cardData.won
    ? gradient(
        ctx,
        [
          [0, theme.metal[2]],
          [0.5, theme.metal[0]],
          [1, theme.metal[1]],
        ],
        0,
        y,
        0,
        y + h,
      )
    : theme.line;
  ctx.stroke();
  ctx.restore();
}

// The row of win pips (one per duel of the run, bosses drawn bigger) and the "n / length" count.
function victories(ctx, cardData, theme, x, labelY, w) {
  text(ctx, theme, "VICTORIES", x, labelY, {
    size: 19,
    spacing: 2,
    color: theme.soft,
  });
  text(
    ctx,
    theme,
    `${cardData.victories} / ${cardData.runLength}`,
    x + w,
    labelY + 1,
    {
      size: 28,
      align: "right",
    },
  );
  const step = w / cardData.runLength,
    size = Math.min(1, step / 30);
  for (let i = 0; i < cardData.runLength; i++) {
    const duel = cardData.duels[i]?.name ? cardData.duels[i] : null,
      boss = bossAt(cardData, i),
      pipX = x + step * (i + 0.5),
      pipY = labelY + 30,
      radius = (boss ? 13 : 9) * Math.max(0.35, size);
    ctx.save();
    path(
      ctx,
      boss
        ? (c) =>
            addPoly(c, [
              [pipX, pipY - radius],
              [pipX + radius, pipY],
              [pipX, pipY + radius],
              [pipX - radius, pipY],
            ])
        : (c) => addCircle(c, pipX, pipY, radius),
    );
    if (duel) {
      ctx.fillStyle = duel.won ? theme.good : theme.bad;
      ctx.shadowColor = duel.won ? theme.good : theme.bad;
      ctx.shadowBlur = cardData.won ? 10 : 0;
      ctx.fill();
    } else {
      ctx.lineWidth = 2;
      ctx.strokeStyle = theme.line;
      ctx.stroke();
    }
    ctx.restore();
  }
}
// Duelist name, subtitle (mode and challenge level), the victory pips and the statistics grid.
function identity(ctx, cardData, theme, x, y, w) {
  text(ctx, theme, cardData.name, x, y + 60, {
    upper: true,
    size: 66,
    family: DISPLAY,
    weight: "normal",
    spacing: 1,
    fit: w,
    min: 34,
  });
  if (cardData.subtitle)
    text(ctx, theme, cardData.subtitle, x, y + 98, {
      size: 24,
      weight: "normal",
      color: theme.soft,
      max: w,
    });
  const victoriesY = y + (cardData.subtitle ? 136 : 112);
  victories(ctx, cardData, theme, x, victoriesY, w);
  // Attribute block of the character sheet.
  const gridY = victoriesY + 56,
    gap = 8,
    boxWidth = (w - gap * 2) / 3,
    boxHeight = cardData.subtitle ? 72 : 80,
    pad = (boxHeight - 72) / 2;
  cardData.stats.forEach(([label, value], i) => {
    const boxX = x + (i % 3) * (boxWidth + gap),
      boxY = gridY + Math.floor(i / 3) * (boxHeight + gap);
    panel(ctx, theme, boxX, boxY, boxWidth, boxHeight, 6);
    text(ctx, theme, value, boxX + boxWidth / 2, boxY + pad + 40, {
      size: cardData.subtitle ? 33 : 36,
      align: "center",
      fit: boxWidth - 16,
      min: 20,
    });
    text(ctx, theme, label, boxX + boxWidth / 2, boxY + pad + 62, {
      size: 15,
      spacing: 0.5,
      align: "center",
      color: theme.soft,
      fit: boxWidth - 12,
      min: 12,
    });
  });
}

// The visible figure inside a sprite, found on a quarter-size copy: sprites are framed differently, so placing them by
// this box keeps every pair at the same size.
function figureBox(img) {
  const canvas = document.createElement("canvas"),
    w = (canvas.width = Math.max(1, img.width >> 2)),
    h = (canvas.height = Math.max(1, img.height >> 2)),
    smallCtx = canvas.getContext("2d", { willReadFrequently: true });
  let pixels;
  try {
    smallCtx.drawImage(img, 0, 0, w, h);
    pixels = smallCtx.getImageData(0, 0, w, h).data;
  } catch {
    return { x: 0, y: 0, w: img.width, h: img.height };
  }
  let left = w,
    right = -1,
    top = h,
    bottom = -1;
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++)
      if (pixels[(j * w + i) * 4 + 3] > 40) {
        if (i < left) left = i;
        if (i > right) right = i;
        if (j < top) top = j;
        if (j > bottom) bottom = j;
      }
  return right < 0
    ? { x: 0, y: 0, w: img.width, h: img.height }
    : {
        x: left * 4,
        y: top * 4,
        w: (right - left + 1) * 4,
        h: (bottom - top + 1) * 4,
      };
}
// Tag: the teammate stands behind the card's owner, each fitted into its own area of the niche.
function duo(ctx, cardData, theme, x, y, w, h) {
  const add = (c) => niche(c, x, y, w, h),
    drawFigure = (img, areaX, bottom, areaWidth, areaHeight) => {
      if (!img) return;
      const box = figureBox(img),
        scale = Math.min(areaWidth / box.w, areaHeight / box.h),
        figureX = areaX + (areaWidth - box.w * scale) / 2;
      ctx.drawImage(
        img,
        figureX - box.x * scale,
        bottom - (box.y + box.h) * scale,
        img.width * scale,
        img.height * scale,
      );
    };
  ctx.save();
  path(ctx, add);
  ctx.clip();
  ctx.fillStyle = theme.panel;
  ctx.fillRect(x, y, w, h);
  const glow = ctx.createRadialGradient(
    x + w / 2,
    y + h * 0.42,
    10,
    x + w / 2,
    y + h * 0.42,
    w * 0.75,
  );
  glow.addColorStop(
    0,
    cardData.won ? rgba(theme.metal[1], 0.4) : "rgba(133,206,170,.16)",
  );
  glow.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);
  drawFigure(cardData.tag.portrait, x + w - 238, y + h - 92, 226, 290);
  const shade = ctx.createLinearGradient(0, y + h - 210, 0, y + h);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,.4)");
  ctx.fillStyle = shade;
  ctx.fillRect(x, y, w, h);
  drawFigure(cardData.portrait, x - 6, y + h, 258, 320);
  ctx.restore();
  ctx.save();
  path(ctx, add);
  ctx.lineWidth = cardData.won ? 4 : 2;
  ctx.strokeStyle = cardData.won
    ? gradient(
        ctx,
        [
          [0, theme.metal[2]],
          [0.5, theme.metal[0]],
          [1, theme.metal[1]],
        ],
        0,
        y,
        0,
        y + h,
      )
    : theme.line;
  ctx.stroke();
  ctx.restore();
}
// Duel stats are the team's, because a Tag duel counts both teammates as one side. The last row is this player's own.
function tagIdentity(ctx, cardData, theme, x, y, w) {
  text(ctx, theme, cardData.name, x, y + 56, {
    upper: true,
    size: 58,
    family: DISPLAY,
    weight: "normal",
    spacing: 1,
    fit: w,
    min: 30,
  });
  text(ctx, theme, `& ${tr(cardData.tag.name)}`, x, y + 100, {
    upper: true,
    size: 36,
    family: DISPLAY,
    weight: "normal",
    spacing: 1,
    fit: w,
    min: 22,
    color: theme.soft,
  });
  if (cardData.subtitle)
    text(ctx, theme, cardData.subtitle, x, y + 132, {
      size: 22,
      weight: "normal",
      color: theme.soft,
      max: w,
    });
  const victoriesY = y + (cardData.subtitle ? 164 : 142),
    gap = 8,
    boxWidth = (w - gap * 2) / 3,
    boxHeight = 62,
    gridY = victoriesY + 50;
  victories(ctx, cardData, theme, x, victoriesY, w);
  cardData.stats.forEach(([label, value], i) => {
    const boxX = x + (i % 3) * (boxWidth + gap),
      boxY = gridY + Math.floor(i / 3) * (boxHeight + gap);
    panel(ctx, theme, boxX, boxY, boxWidth, boxHeight, 6);
    text(ctx, theme, value, boxX + boxWidth / 2, boxY + boxHeight / 2 + 8, {
      size: 30,
      align: "center",
      fit: boxWidth - 16,
      min: 18,
    });
    text(ctx, theme, label, boxX + boxWidth / 2, boxY + boxHeight / 2 + 30, {
      size: 15,
      spacing: 0.5,
      align: "center",
      color: theme.soft,
      fit: boxWidth - 12,
      min: 11,
    });
  });
  const ownY = gridY + 2 * (boxHeight + gap),
    ownHeight = y + 422 - ownY,
    columnWidth = (w - 32) / 3;
  panel(ctx, theme, x, ownY, w, ownHeight, 6);
  text(ctx, theme, cardData.name, x + 16, ownY + 21, {
    upper: true,
    size: 14,
    spacing: 1.5,
    color: theme.accent,
    max: w - 32,
  });
  cardData.tag.own.forEach(([label, value], i) => {
    const columnX = x + 16 + columnWidth * (i + 0.5);
    text(ctx, theme, value, columnX, ownY + ownHeight - 24, {
      size: 26,
      align: "center",
      fit: columnWidth - 8,
      min: 16,
    });
    text(ctx, theme, label, columnX, ownY + ownHeight - 7, {
      size: 13,
      spacing: 0.5,
      align: "center",
      color: theme.soft,
      fit: columnWidth - 8,
      min: 10,
    });
  });
}

// "Cause of defeat" panel: the card that dealt the last damage, the text of the loss and the duel it happened in.
function defeat(ctx, cardData, theme, x, y, w, h) {
  panel(ctx, theme, x, y, w, h);
  const outcome = cardData.outcome;
  heading(ctx, theme, "CAUSE OF DEFEAT", x + w / 2, y + 36);
  const slot = outcome.card ? { x: x + 18, y: y + 56, w: 126, h: 184 } : null,
    textX = slot ? x + 158 : x + 22,
    textWidth = x + w - 14 - textX;
  if (slot) ctx.drawImage(outcome.card, slot.x, slot.y, slot.w, slot.h);
  let lineY = y + 78;
  wrap(ctx, outcome.lead, textWidth, 18)
    .slice(0, 5)
    .forEach((line) => {
      text(ctx, theme, line, textX, lineY, {
        size: 18,
        weight: "normal",
        color: outcome.cardName ? theme.soft : theme.ink,
      });
      lineY += 23;
    });
  if (outcome.cardName) {
    lineY += 8;
    wrap(ctx, outcome.cardName, textWidth, 26, "bold")
      .slice(0, 3)
      .forEach((line) => {
        text(ctx, theme, line, textX, lineY, { size: 26, max: textWidth });
        lineY += 30;
      });
  }
  if (outcome.amount) {
    lineY += 36;
    text(ctx, theme, outcome.amount, textX, lineY, {
      size: 46,
      color: theme.bad,
      fit: textWidth,
      min: 22,
    });
    text(ctx, theme, "DAMAGE", textX, lineY + 26, {
      size: 17,
      spacing: 1,
      color: theme.soft,
    });
  }
  text(ctx, theme, outcome.detail, x + w / 2, y + h - 20, {
    size: 19,
    align: "center",
    weight: "normal",
    color: theme.soft,
    max: w - 26,
  });
}
// The deck from the final duel, laid out like the game's deck export: monsters by ATK, then spells, traps, Extra Deck.
// A card picture's height over its width.
const CARD_ASPECT = 1.46;
function finalDeck(ctx, cardData, theme, x, y, w, h) {
  panel(ctx, theme, x, y, w, h);
  const { main = [], extra = [] } = cardData.deck || {};
  const areaX = x + 14,
    areaY = y + 16,
    areaWidth = w - 28,
    areaHeight = h - 32,
    gap = 4,
    split = extra.length ? 10 : 0;
  let best = null;
  for (let cols = 4; cols <= 16; cols++) {
    const cardWidth = (areaWidth - gap * (cols - 1)) / cols,
      cardHeight = cardWidth * CARD_ASPECT,
      rows = Math.ceil(main.length / cols) + Math.ceil(extra.length / cols),
      used = rows * cardHeight + Math.max(0, rows - 1) * gap + split;
    if (used <= areaHeight) {
      best = { cols, cw: cardWidth, ch: cardHeight, used };
      break;
    }
  }
  if (!best) return;
  const { cols, cw: cardWidth, ch: cardHeight, used } = best;
  let top = areaY + (areaHeight - used) / 2;
  // Draws one list of card pictures in the chosen grid (rows centred) and returns the height it used.
  const layOut = (images) => {
    images.forEach((img, i) => {
      const row = Math.floor(i / cols),
        inRow = Math.min(cols, images.length - row * cols),
        rowX =
          areaX + (areaWidth - (inRow * cardWidth + (inRow - 1) * gap)) / 2,
        cardX = rowX + (i % cols) * (cardWidth + gap),
        cardY = top + row * (cardHeight + gap);
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.6)";
      ctx.shadowBlur = 3;
      ctx.shadowOffsetY = 1.5;
      ctx.fillStyle = "#0b1820";
      ctx.fillRect(cardX, cardY, cardWidth, cardHeight);
      ctx.restore();
      if (img) ctx.drawImage(img, cardX, cardY, cardWidth, cardHeight);
    });
    return Math.ceil(images.length / cols) * (cardHeight + gap);
  };
  top += layOut(main);
  if (extra.length) {
    top += split - gap;
    layOut(extra);
  }
}

// Panel of relic icons (and the curse strip along its bottom). Returns the icon slots for drawRelics.
// Largest relic icon in pixels, used when there are few relics.
const MAX_RELIC_ICON = 84;
function relicGrid(ctx, cardData, theme, x, y, w, h) {
  panel(ctx, theme, x, y, w, h);
  h -= curseStrip(ctx, theme, cardData.curses || [], x, y + h, w);
  const relicCount = cardData.relics.length,
    slots = [];
  if (!relicCount) {
    text(ctx, theme, "No relics this run", x + w / 2, y + h / 2 + 8, {
      size: 22,
      align: "center",
      weight: "normal",
      color: theme.soft,
    });
    return slots;
  }
  // The gap is a sixth of the icon (14px at full size), so long relic lists shrink evenly instead of leaving wide gaps.
  const areaX = x + 24,
    areaY = y + 22,
    areaWidth = w - 48,
    areaHeight = h - 40,
    gapRatio = 1 / 6;
  let best = { s: 0, cols: 1 };
  for (let cols = 1; cols <= relicCount; cols++) {
    const rows = Math.ceil(relicCount / cols),
      size = Math.min(
        areaWidth / (cols + gapRatio * (cols - 1)),
        areaHeight / (rows + gapRatio * (rows - 1)),
        MAX_RELIC_ICON,
      );
    if (size > best.s) best = { s: size, cols };
  }
  const { s: size, cols } = best,
    rows = Math.ceil(relicCount / cols),
    gap = size * gapRatio;
  cardData.relics.forEach((relic, i) => {
    const row = Math.floor(i / cols),
      inRow = row === rows - 1 ? relicCount - row * cols : cols,
      rowX = areaX + (areaWidth - (inRow * size + (inRow - 1) * gap)) / 2;
    slots.push({
      r: relic,
      x: rowX + (i - row * cols) * (size + gap),
      y:
        areaY +
        (areaHeight - (rows * size + (rows - 1) * gap)) / 2 +
        row * (size + gap),
      s: size,
    });
  });
  return slots;
}
// The curses of the final duel, at the foot of the relic panel, drawn like the duel's curse buttons with the same
// tints (mobile.css .curse-icon.curse-*), so curses sharing an icon stay apart. No labels: icons and art only.
// Returns the height it takes.
// Ring colours and CSS filter tints that give each curse icon its own colour (the curse pictures share one base art).
const CURSE_EDGE = { enemy_power: "#ffd06c", drain: "#af8fff" };
const CURSE_TINTS = {
  hand_limiter: "hue-rotate(200deg) saturate(1.25)",
  fireproof_vest: "hue-rotate(150deg) saturate(1.25)",
  effect_reverser: "invert(1) hue-rotate(270deg) saturate(1.25)",
  spell_jammer: "hue-rotate(120deg) saturate(1.25)",
  trap_jammer: "hue-rotate(240deg) saturate(1.25)",
  monster_jammer: "hue-rotate(40deg) saturate(1.25)",
  hunger: "hue-rotate(72deg) saturate(1.25)",
  enemy_power: "hue-rotate(144deg) saturate(1.25)",
  brittle: "hue-rotate(216deg) saturate(1.25)",
  mirror_stats: "hue-rotate(288deg) saturate(1.25)",
  drain: "hue-rotate(120deg) saturate(1.2)",
  exposed: "invert(1) hue-rotate(35deg) saturate(1.15)",
};
// Row(s) of curse icons with counts, wrapped when there are many. Returns the height it used.
function curseStrip(ctx, theme, curses, x, bottom, w) {
  if (!curses.length) return 0;
  // Too many for one row at the smallest size (Discord, 2026-11-18: 18 curses ran past both edges): wrap onto
  // more rows, each centred; the relic grid above takes the rest of the panel.
  const gap = 10,
    curseCount = curses.length,
    room = w - 56,
    size = Math.max(
      26,
      Math.min(46, (room - (curseCount - 1) * gap) / curseCount),
    ),
    cols = Math.max(
      1,
      Math.min(curseCount, Math.floor((room + gap) / (size + gap))),
    ),
    rows = Math.ceil(curseCount / cols);
  const strip = rows * size + (rows - 1) * gap + 40,
    top = bottom - strip;
  ctx.save();
  ctx.strokeStyle = "rgba(255,110,120,.35)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x + 24, top);
  ctx.lineTo(x + w - 24, top);
  ctx.stroke();
  ctx.restore();
  curses.forEach((curse, i) => {
    const row = Math.floor(i / cols),
      inRow = row === rows - 1 ? curseCount - row * cols : cols,
      rowX = x + (w - (inRow * size + (inRow - 1) * gap)) / 2,
      rowY = top + 18 + row * (size + gap);
    const iconX = rowX + (i - row * cols) * (size + gap),
      pad = size * 0.14;
    ctx.save();
    path(ctx, (p) => addRR(p, iconX, rowY, size, size, 7));
    ctx.fillStyle = "rgba(73,25,43,.85)";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = CURSE_EDGE[curse.key] || "#dc879a";
    if (curse.key === "hunger") ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.restore();
    if (curse.img) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (CURSE_TINTS[curse.key] && "filter" in ctx)
        ctx.filter = CURSE_TINTS[curse.key];
      ctx.drawImage(
        curse.img,
        iconX + pad,
        rowY + pad,
        size - 2 * pad,
        size - 2 * pad,
      );
      ctx.restore();
    }
    if (curse.count > 1) {
      const badgeX = iconX + size - 3,
        badgeY = rowY + 3;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.6)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      path(ctx, (p) => addCircle(p, badgeX, badgeY, 12));
      ctx.fillStyle = "#ff8a92";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = `bold 13px ${UI}`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#2a0710";
      ctx.fillText("×" + curse.count, badgeX, badgeY + 4.5);
      ctx.restore();
    }
  });
  return strip;
}
// Paints the relic pictures into the slots from relicGrid, with a count badge (x2, x3...) for duplicates and a red outline on shadow relics.
function drawRelics(ctx, cardData, theme, slots) {
  for (const { r: relic, x, y, s: size } of slots) {
    ctx.save();
    path(ctx, (c) => addRR(c, x, y, size, size, 6));
    ctx.clip();
    ctx.fillStyle = "#0b1820";
    ctx.fillRect(x, y, size, size);
    if (relic.img) {
      const scale = Math.max(size / relic.img.width, size / relic.img.height);
      if ("filter" in ctx) ctx.filter = "saturate(1.3) contrast(1.06)";
      ctx.drawImage(
        relic.img,
        x + (size - relic.img.width * scale) / 2,
        y + (size - relic.img.height * scale) / 2,
        relic.img.width * scale,
        relic.img.height * scale,
      );
    }
    ctx.restore();
    // Shadow relics keep a red edge so their drawback reads at a glance.
    ctx.save();
    path(ctx, (c) => addRR(c, x, y, size, size, 6));
    ctx.lineWidth = relic.cursed ? 3 : 2;
    ctx.strokeStyle = relic.cursed
      ? "#ff4d5a"
      : cardData.won
        ? theme.accent
        : "#628994";
    if (relic.cursed) {
      ctx.shadowColor = "rgba(255,60,75,.55)";
      ctx.shadowBlur = 8;
    }
    ctx.stroke();
    ctx.restore();
    if (relic.count > 1) {
      const badgeX = x + size - 4,
        badgeY = y + 4;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.6)";
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      path(ctx, (c) => addCircle(c, badgeX, badgeY, 15));
      ctx.fillStyle = cardData.won ? theme.accent : "#e8f3f1";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.font = `bold 15px ${UI}`;
      ctx.textAlign = "center";
      ctx.fillStyle = "#06121a";
      ctx.fillText("×" + relic.count, badgeX, badgeY + 5);
      ctx.restore();
    }
  }
}

// Same rows as the in-game run timeline: dark teal with a win or loss stripe.
const BOSS_TINT = "#ffd76e";
// The 3-column grid of duel tiles: opponent portrait with its duel number, name, win or loss with the life points left, and Boss on boss duels.
function duelRecord(ctx, cardData, theme, x, y, w) {
  heading(ctx, theme, cardData.recordTitle, x + w / 2, y);
  const gap = 10,
    tileWidth = (w - gap * 2) / 3,
    tileHeight = 64,
    top = y + 16;
  // The card has room for 9 duels: a longer run timeline shows the 9 up to the last one played.
  const played = cardData.duels.reduce((n, x, i) => (x ? i + 1 : n), 0),
    first = Math.max(0, Math.min(cardData.runLength, Math.max(9, played)) - 9);
  for (let i = first; i < Math.min(cardData.runLength, first + 9); i++) {
    const entry = cardData.duels[i],
      duel = entry?.name ? entry : null,
      boss = bossAt(cardData, i),
      tileX = x + ((i - first) % 3) * (tileWidth + gap),
      tileY = top + Math.floor((i - first) / 3) * (tileHeight + gap);
    ctx.save();
    if (!duel) ctx.globalAlpha = 0.55;
    path(ctx, (c) => addRR(c, tileX, tileY, tileWidth, tileHeight, 4));
    ctx.fillStyle = theme.row;
    ctx.fill();
    // Boss rows carry the card's accent colour.
    if (boss) {
      ctx.fillStyle = rgba(BOSS_TINT, 0.2);
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = rgba(BOSS_TINT, 0.75);
      ctx.stroke();
    }
    if (duel) {
      ctx.fillStyle = duel.won ? theme.good : theme.bad;
      ctx.fillRect(tileX, tileY, 5, tileHeight);
    }
    ctx.restore();
    if (duel?.img) {
      // The whole sprite, fitted inside the square.
      const size = 52,
        pictureX = tileX + 11,
        pictureY = tileY + 6,
        img = duel.img,
        fit = (size - 4) / Math.max(img.width, img.height),
        drawWidth = img.width * fit,
        drawHeight = img.height * fit;
      ctx.save();
      path(ctx, (c) => addRR(c, pictureX, pictureY, size, size, 6));
      ctx.fillStyle = theme.panel;
      ctx.fill();
      ctx.clip();
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        img,
        pictureX + (size - drawWidth) / 2,
        pictureY + (size - drawHeight) / 2,
        drawWidth,
        drawHeight,
      );
      ctx.restore();
      ctx.save();
      path(ctx, (c) => addRR(c, pictureX, pictureY, size, size, 6));
      ctx.lineWidth = boss ? 2.5 : 1;
      ctx.strokeStyle = boss ? BOSS_TINT : theme.line;
      ctx.stroke();
      ctx.restore();
      // The duel number stays readable in the portrait's corner.
      ctx.save();
      path(ctx, (c) => addCircle(c, pictureX + 1, pictureY + 1, 11));
      ctx.fillStyle = boss ? BOSS_TINT : "#0a1b25";
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = boss ? "#fff3c4" : theme.line;
      ctx.stroke();
      ctx.restore();
      text(ctx, theme, String(i + 1), pictureX + 1, pictureY + 6, {
        size: 15,
        align: "center",
        weight: "bold",
        color: boss ? "#20180a" : theme.ink,
      });
    } else
      text(ctx, theme, roman(i + 1), tileX + 34, tileY + 41, {
        size: 24,
        family: SERIF,
        align: "center",
        fit: 48,
        min: 14,
        color: boss ? theme.accent : theme.soft,
      });
    text(
      ctx,
      theme,
      duel ? duel.name : entry?.missing ? "Not recorded" : "Not reached",
      tileX + 72,
      tileY + 29,
      {
        size: 21,
        max: tileWidth - 82,
        weight: duel ? "bold" : "normal",
        color: duel ? (boss ? BOSS_TINT : theme.ink) : theme.soft,
      },
    );
    const result = duel
      ? `${duel.won ? "Win" : "Loss"} · ${duel.lp.toLocaleString("en-US")} LP${boss ? " · Boss" : ""}`
      : boss
        ? "Boss"
        : "";
    if (result)
      text(ctx, theme, result, tileX + 72, tileY + 53, {
        size: 18,
        weight: "normal",
        color: duel && !duel.won ? theme.bad : theme.soft,
        max: tileWidth - 82,
      });
  }
}

// Paints the whole card onto `canvas` from the loaded `cardData` (see withImages) and returns it. cardData.seed (the run's
// start time) seeds a small random generator, so the cracks and sparkles are the same every time the same run is drawn.
export function drawRunCard(canvas, cardData) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d"),
    theme = cardData.won
      ? winStyle(
          cardData.challengeLevel,
          cardData.variant || (cardData.easy ? "easy" : null),
        )
      : LOSS,
    textures = cardData.textures || {};
  let seed = cardData.seed >>> 0 || 1;
  // xorshift32 on the run's seed (see above).
  const rand = () => {
    seed ^= seed << 13;
    seed >>>= 0;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    seed >>>= 0;
    return seed / UINT32_RANGE;
  };
  const shape = slabShape(cardData.won, rand),
    top = 206;
  ctx.fillStyle = "#030a0f";
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  path(ctx, shape);
  ctx.clip();
  backdrop(ctx, textures.backdrop);
  ctx.restore();
  tablet(ctx, cardData, theme, shape, textures);
  ctx.save();
  path(ctx, shape);
  ctx.clip();
  header(ctx, cardData, theme);
  if (cardData.tag) {
    duo(ctx, cardData, theme, TEXT_LEFT, top + 8, 356, 414);
    tagIdentity(
      ctx,
      cardData,
      theme,
      TEXT_LEFT + 380,
      top,
      TEXT_RIGHT - TEXT_LEFT - 380,
    );
  } else {
    portrait(ctx, cardData, theme, TEXT_LEFT, top + 8, 356, 414);
    identity(
      ctx,
      cardData,
      theme,
      TEXT_LEFT + 380,
      top,
      TEXT_RIGHT - TEXT_LEFT - 380,
    );
  }
  (cardData.won || cardData.showDeck ? finalDeck : defeat)(
    ctx,
    cardData,
    theme,
    TEXT_LEFT,
    top + 430,
    356,
    336,
  );
  drawRelics(
    ctx,
    cardData,
    theme,
    relicGrid(
      ctx,
      cardData,
      theme,
      TEXT_LEFT + 380,
      top + 430,
      TEXT_RIGHT - TEXT_LEFT - 380,
      336,
    ),
  );
  duelRecord(
    ctx,
    cardData,
    theme,
    TEXT_LEFT,
    top + 804,
    TEXT_RIGHT - TEXT_LEFT,
  );
  text(ctx, theme, cardData.footerLeft, TEXT_LEFT, H - theme.rim - 34, {
    size: 18,
    weight: "normal",
    color: theme.soft,
  });
  text(ctx, theme, cardData.footerRight, TEXT_RIGHT, H - theme.rim - 34, {
    size: 17,
    spacing: 1,
    align: "right",
    color: theme.soft,
  });
  ctx.restore();
  edges(ctx, cardData, theme, shape);
  return canvas;
}

// Number with thousands separators, always the English style.
const count = (value) => Number(value || 0).toLocaleString("en-US");
// Discord 2026-12-08 (thewildlink: "119 hours"): Run time is the run's active playtime (run.active_seconds, counted by
// run-playtime.js like the device's active hours; game/core/mobile_backend.py 'finish'). Runs saved before it have only
// their start and end: the wall clock is shown only when it could be one sitting (at most 4 hours); a longer one spans
// sessions and is left out, as there is no record of how long was actually played.
export const LEGACY_RUN_TIME_MAX = 4 * 3600;
// "12 min" or "2 h 5 min" for the run, or "" when unknown.
export function runTime(run) {
  let seconds = Number(run.active_seconds);
  if (run.active_seconds == null || !Number.isFinite(seconds)) {
    const start = +run.started_at || 0,
      end = +run.finished_at || 0;
    if (!start || end <= start || end - start > LEGACY_RUN_TIME_MAX) return "";
    seconds = end - start;
  }
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60
    ? `${minutes} min`
    : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
// Monsters by ATK (highest first), then spells, then traps, as in deck-image.js. Copies of a card sit together
// (user, 2026-11-18: Spell and Trap copies were scattered in pool order): ties go by name, then id.
function deckOrder(ids, card) {
  // Sort key: monsters by ATK (highest first), then spells, the rest Traps.
  const kind = (id) => {
    const info = card(id);
    return info.data.type & 1
      ? [0, -(info.atk || 0)]
      : info.data.type & 2
        ? [1, 0]
        : [2, 0];
  };
  return [...ids].sort((a, b) => {
    const kindA = kind(a),
      kindB = kind(b);
    return (
      kindA[0] - kindB[0] ||
      kindA[1] - kindB[1] ||
      String(card(a).name).localeCompare(String(card(b).name)) ||
      a - b
    );
  });
}
// True for boss duels: every BOSS_EVERY-th duel of the run (1-based).

export const bossDuel = (duelNumber) => duelNumber % BOSS_EVERY === 0;
// A run timeline's own bosses (run-shape.js); d.bosses holds them for the drawing.
const bossAt = (d, i) => d.bosses?.[i] ?? bossDuel(i + 1);
// A Tag run's teammate: a history row keeps mode/partner, the live run history_mode/history_partner.
// A live run's "mode" may be a mod mode's id (mod_modes.py), so its history_mode is read first; history rows keep "mode".
export const tagPartner = (run) =>
  (run?.history_mode ?? run?.mode) === "tag"
    ? (run.partner ?? run.history_partner ?? null)
    : null;
// File and share name of the card.
export function runCardName(run, content) {
  const name = (id) => content.characters[id]?.name || "Unknown duelist",
    mate = tagPartner(run),
    result =
      run.stage === "complete" || run.result === "complete" ? "Win" : "Loss";
  return mate == null
    ? `YGO Rogue Duelist - ${name(run.character)} - ${result}`
    : `YGO Rogue Duelist - ${name(run.character)} and ${name(mate)} - Tag ${result}`;
}
// One entry per duel of a loop from the run timeline, null where not reached. The card and the between-duel run progress
// strip (run-progress.js) both draw from it. The loop defaults to the latest one recorded.
// { runLength, loop, latest, duels }. duels has one entry per duel: { name, sprite, won, lp }, { missing: true } for a played duel
// that has no timeline record, or null if not reached.
export function runDuels(
  run,
  { content, assetURL = (url) => url, loop, played },
) {
  const runLength = run?.journey?.duels?.length
      ? runLengthOf(run)
      : content.runLength || DEFAULT_RUN_LENGTH,
    timeline = run.timeline || [],
    names = (id) => content.characters[id]?.name || "Unknown duelist";
  loop ??= Math.max(1, ...timeline.map((entry) => entry.loop || 1));
  const latest = timeline.filter((entry) => (entry.loop || 1) === loop);
  // Runs that started before the timeline existed still show which duels were played.
  const duels = Array.from({ length: runLength }, (_, i) => {
    const entry = latest.find((candidate) => candidate.duel === i + 1);
    return entry
      ? {
          name: names(entry.opponent),
          sprite: content.characters[entry.opponent]?.sprite
            ? assetURL(`assets/${content.characters[entry.opponent].sprite}`)
            : null,
          won: !!entry.won,
          lp: +entry.lp_after_healing || 0,
        }
      : i < played
        ? { missing: true }
        : null;
  });
  return { runLength, loop, latest, duels };
}

// Everything the card shows, as plain data with image URLs; deps come from the client (mobile.js).
// Builds the `cardData` from a saved `run`. Deps from mobile.js: content (the game content), character, card(id),
// cardImage(id), relicImage(art), assetURL, finalChallengeName(run). Wins get a deck and label; losses get an outcome
// (cause of defeat).
export function runCardData(
  run,
  {
    content,
    character,
    card,
    cardImage,
    relicImage,
    assetURL = (url) => url,
    finalChallengeName = () => "",
  },
) {
  const won = run.stage === "complete",
    level = run.challenge_level ?? 0,
    runLength = run?.journey?.duels?.length
      ? runLengthOf(run)
      : content.runLength || DEFAULT_RUN_LENGTH,
    names = (id) => content.characters[id]?.name || "Unknown duelist";
  const played = won ? runLength : Math.min(runLength, (run.round || 0) + 1),
    { loop, latest, duels } = runDuels(run, { content, assetURL, played });
  const lost = latest.find((entry) => !entry.won),
    lostDuel = lost?.duel || played;
  const counts = new Map();
  for (const id of run.artifacts || [])
    counts.set(id, (counts.get(id) || 0) + 1);
  // Boss rewards record their cursed picks; older runs only have the cursed_ prefix to go on.
  const cursedIds = new Set([
    ...(run.cursed_artifacts || []),
    ...(run.artifacts || []).filter(
      (id) =>
        id.startsWith("cursed_") || content.artifactInfo?.[id]?.parts?.length,
    ),
  ]);
  const relics = [...counts]
    .filter(([id]) => content.artifacts[id] && content.artifactInfo[id])
    .map(([id, copies]) => ({
      src: relicImage(content.artifactInfo[id].art),
      count: copies,
      cursed: cursedIds.has(id),
    }));
  // Only the curses of the duel that ended the run (the loss, or the final win).
  const curseCounts = new Map();
  for (const key of latest.at(-1)?.curses || [])
    curseCounts.set(key, (curseCounts.get(key) || 0) + 1);
  const curses = [...curseCounts].map(([key, count]) => ({
    key: key,
    name: content.curses?.[key]?.[0] || key,
    count,
    src: assetURL(curseIconFile(key)),
  }));
  const mate = tagPartner(run),
    runStats = run.stats || {},
    stats = (
      mate == null
        ? [
            ["DAMAGE DEALT", runStats.damage_dealt],
            ["ATTACKS", runStats.attacks_declared],
            ["SUMMONS", runStats.monsters_summoned],
            ["ACTIVATIONS", runStats.cards_activated],
            ["BOSSES", runStats.bosses_defeated],
            ["PACKS", runStats.packs_bought],
            ["COINS EARNED", runStats.coins_earned],
            ["COINS SPENT", runStats.coins_spent],
            ["COINS LEFT", run.gold],
          ]
        : // Tag leaves out coins earned: each teammate's run counts its own payout, which can differ from the team's.
          [
            ["DAMAGE DEALT", runStats.damage_dealt],
            ["ATTACKS", runStats.attacks_declared],
            ["SUMMONS", runStats.monsters_summoned],
            ["ACTIVATIONS", runStats.cards_activated],
            ["BOSSES", runStats.bosses_defeated],
            ["COINS LEFT", run.gold],
          ]
    ).map(([label, value]) => [label, count(value)]);
  const when = new Date(
      (+run.finished_at || Date.now() / 1000) * 1000,
    ).toLocaleDateString(
      currentLocale() === "en-US" ? "en-GB" : currentLocale(),
      { day: "numeric", month: "short", year: "numeric" },
    ),
    time = runTime(run);
  const variant = runCardVariant(run, level),
    cardData = {
      won,
      variant,
      easy: !!run.easy,
      seed: Math.floor(+run.started_at || 1),
      challengeLevel: level,
      name: character.name,
      portrait: assetURL(`assets/${character.sprite}`),
      victories: run.round || 0,
      runLength,
      bosses: Array.from({ length: runLength }, (_, i) =>
        isBossDuel(run, i + 1),
      ),
      duels,
      relics,
      curses,
      stats,
      recordTitle:
        mate != null
          ? `DUEL RECORD · ${tr(character.name).toLocaleUpperCase(currentLocale())}’S OPPONENTS`
          : loop > 1
            ? `DUEL RECORD · LOOP ${loop}`
            : "DUEL RECORD",
      footerLeft: time ? `${when} · Run time ${time}` : when,
      footerRight: `YGO ROGUE DUELIST · v${replayVersion}`,
      textures: {
        backdrop: assetURL("assets/character-select-background.png"),
        stone: assetURL("assets/ui/run-card-stone.jpg"),
        cracks: assetURL("assets/ui/run-card-cracks.jpg"),
        flowers:
          won && run.easy && !variant
            ? [
                assetURL("assets/ui/flower-cherry-blossom.svg"),
                assetURL("assets/ui/flower-blossom.svg"),
              ]
            : [],
      },
    };
  if (mate != null) {
    // Only this player's deck, shopping and opponents are saved on their device; the teammate is a character.
    const other = content.characters[mate],
      deckSize = (run.selected || []).filter(
        (i) => run.pool?.[i] != null,
      ).length;
    cardData.tag = {
      name: other?.name || "Teammate",
      portrait: other?.sprite ? assetURL(`assets/${other.sprite}`) : null,
      own: [
        ["PACKS BOUGHT", count(runStats.packs_bought)],
        ["COINS SPENT", count(runStats.coins_spent)],
        ["DECK", deckSize ? `${deckSize} cards` : "—"],
      ],
    };
  }
  // Card artwork is already cached by the startup preload, so the deck uses the same images as the rest of the game.
  const ids = (run.selected || [])
      .map((i) => run.pool?.[i])
      .filter((id) => card(id)),
    isExtra = (id) => card(id).data.type & 64;
  const deck = {
    main: deckOrder(
      ids.filter((id) => !isExtra(id)),
      card,
    ).map(cardImage),
    extra: deckOrder(ids.filter(isExtra), card).map(cardImage),
  };
  // Discord Dec 11 (Iceberg): a lost run keeps its final deck too, shown in place of the cause of defeat on request
  // (showRunCardDeck); its artwork loads only then.
  if (!won && ids.length) cardData.lostDeck = deck;
  if (won) {
    if (variant === "flawless")
      cardData.eyebrow = cardData.tag
        ? "FLAWLESS TAG RUN · NO DAMAGE TAKEN"
        : "FLAWLESS RUN · NO DAMAGE TAKEN";
    else if (cardData.tag) cardData.eyebrow = "TAG RUN";
    else if (run.easy) cardData.eyebrow = "EASY MODE";
    cardData.title = run.secret_challenge
      ? "SECRET CHALLENGE CLEARED"
      : run.encore_won
        ? `${finalChallengeName(run)} DEFEATED`
        : run.easy
          ? "EASY RUN CLEARED"
          : level < 0
            ? "RELICLESS RUN CLEARED"
            : `CHALLENGE LEVEL ${level} CLEARED`;
    cardData.deck = deck;
    cardData.label = `${cardData.tag ? `${cardData.name} and ${cardData.tag.name} won the Tag run` : `${cardData.name} won the run`} ${run.easy ? "in Easy mode" : `at Challenge Level ${level}`} with ${cardData.victories} of ${runLength} victories: ${cardData.title.toLowerCase()}.`;
  } else {
    cardData.eyebrow = `${cardData.tag ? "TAG RUN" : "RUN"} LOST · DUEL ${lostDuel} OF ${runLength}`;
    cardData.title = "THE SHADOWS CLAIM THIS RUN";
    cardData.subtitle = run.easy
      ? "Easy mode"
      : `${cardData.tag ? "Tag · " : ""}Challenge LVL ${level}`;
    const killer = run.loss?.card ? card(run.loss.card) : null,
      lossText = String(run.loss?.text || "Your life points reached 0").replace(
        /\s+—\s+[\d,]+ damage$/,
        "",
      ),
      nameAt = killer ? lossText.lastIndexOf(killer.name) : -1;
    // The lead stops before the card name, without the quote mark of 'Defeated by the effect of "Exodia…"'.
    cardData.outcome = {
      lead:
        nameAt > 0
          ? lossText
              .slice(0, nameAt)
              .replace(/["“]\s*$/, "")
              .trim()
          : lossText,
      cardName: nameAt > 0 ? killer.name : "",
      amount: run.loss?.damage > 0 ? count(run.loss.damage) : "",
      detail: lost
        ? `Duel ${lost.duel} · ${names(lost.opponent)}`
        : `Duel ${lostDuel}`,
      card: killer ? cardImage(killer.id) : "",
    };
    cardData.label =
      `${cardData.tag ? `${cardData.name} and ${cardData.tag.name} lost the Tag run` : `${cardData.name} lost`} on duel ${lostDuel} of ${runLength} ${run.easy ? "in Easy mode" : `at Challenge Level ${level}`}. ${run.loss?.text || ""}`.trim();
  }
  return cardData;
}

// Loads a picture; resolves null on failure or after 15 s so a missing picture leaves an empty slot.
// How long a picture may take to load before its slot is left empty.
const IMAGE_TIMEOUT_MS = 15000;
const load = (src) =>
  src
    ? new Promise((resolve) => {
        const img = new Image(),
          done = (loaded) => {
            clearTimeout(timer);
            img.onload = img.onerror = null;
            resolve(loaded);
          },
          timer = setTimeout(() => done(null), IMAGE_TIMEOUT_MS);
        img.onload = () => done(img);
        img.onerror = () => done(null);
        img.src = src;
      })
    : Promise.resolve(null);
// Missing artwork leaves an empty slot rather than blocking the card.
async function withImages(cardData) {
  const [portrait, stone, cracks, backdrop, relics, main, extra, killerCard] =
    await Promise.all([
      load(cardData.portrait),
      load(cardData.textures.stone),
      load(cardData.textures.cracks),
      load(cardData.textures.backdrop),
      Promise.all(
        cardData.relics.map(async (relic) => ({
          ...relic,
          img: await load(relic.src),
        })),
      ),
      Promise.all((cardData.deck?.main || []).map(load)),
      Promise.all((cardData.deck?.extra || []).map(load)),
      load(cardData.outcome?.card),
    ]);
  const flowers = (
    await Promise.all((cardData.textures.flowers || []).map(load))
  ).filter(Boolean);
  const curses = await Promise.all(
      (cardData.curses || []).map(async (curse) => ({
        ...curse,
        img: await load(curse.src),
      })),
    ),
    duels = await Promise.all(
      cardData.duels.map(async (duel) =>
        duel?.sprite ? { ...duel, img: await load(duel.sprite) } : duel,
      ),
    );
  const tag = cardData.tag && {
    ...cardData.tag,
    portrait: await load(cardData.tag.portrait),
  };
  return {
    ...cardData,
    tag,
    duels,
    portrait,
    textures: { stone, cracks, backdrop, flowers },
    relics,
    curses,
    deck: cardData.deck && { main, extra },
    outcome: cardData.outcome && { ...cardData.outcome, card: killerCard },
  };
}

// Cached promise of the title font.
// How long the title font may take before the card is drawn with the fallback fonts.
const FONT_TIMEOUT_MS = 2500;
let displayFace = null;
// Loaded once, only when a card is drawn; a slow or offline load falls back to the system fonts.
export function displayFont() {
  displayFace ??= (async () => {
    try {
      if (typeof FontFace !== "function" || !globalThis.document?.fonts) return;
      const face = new FontFace(
        "YGO Display",
        "url(assets/fonts/BebasNeue-Regular.ttf)",
      );
      document.fonts.add(
        await Promise.race([
          face.load(),
          new Promise((_, reject) =>
            setTimeout(() => reject(Error("Font timed out")), FONT_TIMEOUT_MS),
          ),
        ]),
      );
    } catch {}
  })();
  return displayFace;
}
// Draws the card on `canvas`, then shows the finished picture as an <img> over it. Returns the loaded data.
export async function mountRunCard(canvas, run, deps) {
  const data = runCardData(run, deps);
  canvas.setAttribute("aria-label", data.label);
  const [ready] = await Promise.all([withImages(data), displayFont()]);
  if (!canvas.isConnected) return;
  drawRunCard(canvas, ready);
  canvas.dataset.ready = "1";
  canvas.runCard = ready;
  // The finished card is shown as an <img>, so the browser's own "Copy image" works even where scripts may not copy (itch.io's embed).
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (blob && canvas.isConnected) {
    const img = new Image();
    img.className = "run-card-image";
    img.alt = data.label;
    img.src = URL.createObjectURL(blob);
    await img.decode().catch(() => {});
    if (canvas.isConnected) {
      canvas.style.display = "none";
      canvas.after(img);
    }
  }
  return ready;
}
// Discord Dec 11 (Iceberg): "Can the decklist be shown on the game loss screen?" A lost run's card swaps its cause of
// defeat for the final deck, drawn exactly as a won run's card draws it. Copy and Download take the card as shown.
// The deck's artwork loads on the first swap only; each swap is one redraw.
export const runCardHasDeck = (canvas) => !!canvas?.runCard?.lostDeck;
export async function showRunCardDeck(canvas, show) {
  const cardData = canvas?.runCard;
  if (!cardData?.lostDeck) return false;
  if (show && !cardData.lostDeckImages) {
    const { main, extra } = cardData.lostDeck;
    cardData.lostDeckImages = {
      main: await Promise.all(main.map(load)),
      extra: await Promise.all(extra.map(load)),
    };
  }
  if (!canvas.isConnected) return false;
  cardData.showDeck = !!show;
  drawRunCard(canvas, { ...cardData, deck: cardData.lostDeckImages });
  const img = canvas.nextElementSibling?.classList.contains("run-card-image")
    ? canvas.nextElementSibling
    : null;
  if (img) {
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/png"),
    );
    if (blob) {
      const oldUrl = img.src;
      img.src = URL.createObjectURL(blob);
      await img.decode().catch(() => {});
      URL.revokeObjectURL(oldUrl);
    }
  }
  return cardData.showDeck;
}
// The swap button for the share row, hidden until the card is drawn and has a lost deck (offerRunCardDeck).
// Tag's screen (tag-ui.js) reads its own data-tag actions.
export const runCardDeckButton = (attr = "data-do") =>
  `<button class="run-card-copy run-card-deck" ${attr}="run-card-deck" aria-pressed="false" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="3" width="12" height="16" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h9"/></svg><span>Decklist</span></button>`;
export function offerRunCardDeck(root) {
  const button = root?.querySelector(".run-card-deck");
  if (button)
    button.hidden = !runCardHasDeck(root.querySelector(".run-card-canvas"));
}
export async function toggleRunCardDeck(root) {
  const button = root?.querySelector(".run-card-deck");
  if (!button || button.disabled) return;
  button.disabled = true;
  try {
    const shown = await showRunCardDeck(
      root.querySelector(".run-card-canvas"),
      button.getAttribute("aria-pressed") !== "true",
    );
    button.setAttribute("aria-pressed", String(shown));
    button.querySelector("span").textContent = tr(
      shown ? "Cause of defeat" : "Decklist",
    );
  } finally {
    button.disabled = false;
  }
}

// Blob to base64 text (what the Android bridge takes).
const base64 = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Could not prepare the image."));
    reader.readAsDataURL(blob);
  });
// Copy puts the PNG on the clipboard. The Android app copies natively (older apps also open the share sheet); phones
// fall back to the share sheet. Desktop browsers never open the system share window: where copying is blocked they explain "Copy image".
// Returns the text to show the player (success, or how to copy by hand).
export async function copyRunCard(canvas, name) {
  if (!canvas?.dataset.ready)
    return "The image is still being drawn. Try again in a moment.";
  const png = new Promise((resolve, reject) =>
    canvas.toBlob(
      (image) =>
        image ? resolve(image) : reject(Error("Image export failed.")),
      "image/png",
    ),
  );
  const native = globalThis.ShadowNative;
  if (native?.copyImage)
    return native.copyImage(name, await base64(await png))
      ? "Copied! Paste it into Discord or any chat."
      : "Could not prepare the image. Try again.";
  if (native?.shareImage)
    return native.shareImage(name, await base64(await png))
      ? "Copied! Paste it into Discord, or pick an app to share it."
      : "Could not prepare the image. Try again.";
  let blocked = false;
  // Safari needs the clipboard write to start inside the tap, so the blob is passed as a promise.
  // The Windows app's bridge (load/store only) has no image calls, so it copies like a browser; it used to fall through to
  // a download (Discord, Nov 19: "copy just saves it").
  if (
    !native?.saveDeckImage &&
    navigator.clipboard?.write &&
    typeof ClipboardItem !== "undefined"
  ) {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({ "image/png": png }),
      ]);
      return "Copied! Paste it into Discord or any chat.";
    } catch (e) {
      blocked = e?.name === "NotAllowedError" || e?.name === "SecurityError";
    }
  }
  const blob = await png;
  if (native?.saveDeckImage)
    return `Image copying needs the latest app version. ${await saveDeckImage(blob, name)}`;
  const touch = !!globalThis.matchMedia?.("(pointer:coarse)").matches;
  if (touch && typeof File !== "undefined") {
    const file = new File([blob], name + ".png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: "YGO Rogue Duelist run",
        });
        return "Shared.";
      } catch (e) {
        if (e?.name === "AbortError") return "Share cancelled.";
      }
    }
  }
  const embedded = globalThis.top !== globalThis.self;
  if (blocked || embedded)
    return `${embedded ? "This embedded page" : "Your browser"} can't copy images. ${touch ? "Long-press" : "Right-click"} the card and choose Copy image.`;
  await saveDeckImage(blob, name);
  return "This browser can't copy images, so the image was downloaded instead.";
}

// Download saves the PNG: the Android app asks where to save it, browsers download it.
// Returns the text to show the player.
export async function saveRunCard(canvas, name) {
  if (!canvas?.dataset.ready)
    return "The image is still being drawn. Try again in a moment.";
  const blob = await new Promise((resolve, reject) =>
    canvas.toBlob(
      (image) =>
        image ? resolve(image) : reject(Error("Image export failed.")),
      "image/png",
    ),
  );
  return saveDeckImage(blob, name);
}
