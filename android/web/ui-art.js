// Image URLs and small art helpers shared by many screens (cheat-mode, draft-ui, tag-ui, the survey screens,
// relic-inspect, mobile.js and others).
import { assetURL } from './startup-assets.js';
// Use pre-cropped artwork files so responsive layouts never expose card frames.
// Apostrophes and brackets are escaped too (Eriko, Discord 2026-11-29): encodeURIComponent keeps them, and in a CSS
// url('…') (the route rows' shop relic) "Duelist's Catalogue.png" ended the string, so the art vanished whenever the
// relic was not preloaded yet. assetURL decodes the path, so preloaded copies are still found.
const urlSafe = s => encodeURIComponent(s).replace(/['()*!]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
// A file name (the game's drawn pictures, a mod's upload) or a card ID (its art crop, <id>.jpg).
// Relic picture URL. An id that already ends in .png or .svg is a file name; any other id is a stock relic stored as <id>.jpg.
export const relicImage = id =>
  assetURL(`assets/relics/${/\.(png|svg|jpe?g|webp|gif)$/i.test(String(id)) ? urlSafe(id) : id + '.jpg'}`);
// <img> markup for a relic picture; `attributes` is extra raw HTML attributes.
export function relicArtwork(src, attributes = '') {
  return `<img class="relic-artwork" src="${src}" alt="Relic artwork" ${attributes}>`;
}

// Snapshot names are already ordered for each viewer, including the optional 1v1.
// The two characters on screen in a Tag room: [left side, right side], found by the name of each side's active seat.
// In a tag.pvp room (player against player) both sides come from view.characters; otherwise the right side comes from view.opponents.
export function activeTagCharacters(content, view, tag) {
  return [0, 1].map(side => {
    const seat = tag.activeSeats?.[side] ?? 0,
      name = tag.names?.[side]?.[seat];
    const match = Object.values(content.characters).find(c => c.name === name);
    const ids = tag.pvp ? view.characters : side === 0 ? view.characters : view.opponents;
    const fallback = tag.pvp ? (side === 0 ? tag.localSeat : 1 - tag.localSeat) : seat;
    return match || content.characters[ids?.[fallback]];
  });
}
