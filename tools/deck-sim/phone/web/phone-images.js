// Draws the deck sim's result images on the phone: the same HTML layouts the PC tool screenshots
// with Edge (image_pages.mjs), drawn onto a canvas through an SVG <foreignObject>. Every asset is
// inlined as a data URL first, since an SVG image cannot load anything itself.
import {
  customPage,
  tierPage,
  portraitPaths,
  keyCardIds,
  CUSTOM_WIDTH,
  TIER_WIDTH,
} from "./image_pages.mjs";

const dataUrl = async (rel) => {
  const r = await fetch(rel);
  if (!r.ok) return "";
  const blob = await r.blob();
  return new Promise((resolve) => {
    const f = new FileReader();
    f.onload = () => resolve(String(f.result));
    f.onerror = () => resolve("");
    f.readAsDataURL(blob);
  });
};

// asset(rel) hands out a placeholder and remembers the path; inline() swaps in the files' data URLs.
function assetTokens() {
  const paths = [];
  const asset = (rel) => {
    let i = paths.indexOf(rel);
    if (i < 0) i = paths.push(rel) - 1;
    return `@@ASSET${i}@@`;
  };
  const inline = async (html) => {
    const urls = await Promise.all(paths.map(dataUrl));
    return html.replace(/@@ASSET(\d+)@@/g, (_, i) => urls[Number(i)]);
  };
  return { asset, inline };
}

function looks(meta, files, asset) {
  const exists = (rel) => files.has(rel);
  const byName = new Map(
    Object.entries(meta.characters || {}).map(([id, c]) => [c.name, id]),
  );
  const cards = new Map((meta.cards || []).map((c) => [c.id, c]));
  const face = (id) => {
    const p = portraitPaths(meta, id, exists);
    return {
      sprite: p.sprite && exists(p.sprite) ? asset(p.sprite) : null,
      background: asset(p.background),
    };
  };
  return {
    tier: face,
    custom: {
      portrait: (row) => face(row.characterId ?? byName.get(row.character)),
      // The phone app ships the small card thumbnails only.
      keyCards: (main) =>
        keyCardIds(main, cards)
          .map((id) => `assets/cards-thumb/${id}.jpg`)
          .filter(exists)
          .map(asset),
    },
  };
}

// The page's HTML as a PNG blob of the given size.
async function draw(html, width, height) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const xhtml = new XMLSerializer().serializeToString(doc.documentElement);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${xhtml}</foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  // The SVG's web font can lag its first paint a little. A timer, not animation frames: those stop
  // while the app is in the background, which would hold the run's end until it came back.
  await new Promise((resolve) => setTimeout(resolve, 80));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, width, height);
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("The image could not be drawn.");
  return blob;
}

// [{name, blob}] for a report: three tier images for a full list, the matchup image for a custom entry.
// files = the asset paths the app ships (build-info.json), so missing art falls back like on the PC.
export async function renderReportImages(report, base, meta, files) {
  const out = [];
  if (report.mode === "custom") {
    const { asset, inline } = assetTokens();
    const { html, height } = customPage(
      report,
      looks(meta, files, asset).custom,
      asset,
    );
    out.push({
      name: `${base}-matchups.png`,
      blob: await draw(await inline(html), CUSTOM_WIDTH, height),
    });
  } else if (report.mode === "full") {
    for (const tier of [1, 2, 3]) {
      const { asset, inline } = assetTokens();
      const { html, height } = tierPage(
        report,
        tier,
        looks(meta, files, asset).tier,
        asset,
      );
      out.push({
        name: `${base}-tier${tier}.png`,
        blob: await draw(await inline(html), TIER_WIDTH, height),
      });
    }
  } else throw new Error("This report has no images.");
  return out;
}
