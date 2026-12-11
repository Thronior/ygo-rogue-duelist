// A stand-in picture for a card a mod adds without one (cards/art/<id>.jpg is optional, docs/modding/README.md step 4).
// Without it the card preloader stops the game with "N card images could not load" (2026-12-09). The picture is a small
// SVG card in the card's frame colour with its name, type line, text and ATK/DEF, made at once (no canvas, no worker).
// Imported by mod-loader.js.
// [EDOPro TYPE_* bit, frame colour]. The first bit the card has wins, so the order matters.
const FRAMES = [
  [0x4000, '#ffffff'],
  [0x40, '#8b5fb3'],
  [0x80, '#5a7fc0'],
  [0x2000, '#d8d8d8'],
  [0x1000, '#c9884a'],
  [0x4, '#b8417d'],
  [0x2, '#1d9a83'],
  [0x20, '#c4693b'],
  [0x1, '#c9a35a']
];
const esc = s =>
  String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// Words into lines of at most `width` characters, and at most `rows` lines (the last one ends with …).
function wrap(text, width, rows) {
  const out = [];
  let line = '';
  for (const word of String(text || '')
    .split(/\s+/)
    .filter(Boolean)) {
    if (line && (line + ' ' + word).length > width) {
      out.push(line);
      line = word;
    } else line = line ? line + ' ' + word : word;
    if (out.length === rows) break;
  }
  if (line && out.length < rows) out.push(line);
  if (out.length === rows && String(text).length > out.join(' ').length)
    out[rows - 1] = out[rows - 1].slice(0, width - 1) + '…';
  return out;
}
// Returns a data: URL of the stand-in SVG (421x614, like the real card pictures) for a mod card.
export function modCardPicture(card) {
  const type = Number(card?.data?.type) || 0,
    frame = (FRAMES.find(([bit]) => type & bit) || [0, '#9a9a9a'])[1],
    monster = !!(type & 1);
  const line = monster
    ? `[${card.race || 'Monster'} / ${String(card.type || '').replace(/ Monster$/, '') || 'Monster'}]`
    : `[${card.type || ''}${card.race && card.race !== 'Normal' ? ` · ${card.race}` : ''}]`;
  const stars = monster && card.level ? '★'.repeat(Math.min(12, Number(card.level) || 0)) : '';
  const text = wrap(card.desc, 34, monster ? 7 : 9)
    .map((t, i) => `<text x="40" y="${448 + i * 19}">${esc(t)}</text>`)
    .join('');
  const stats = monster
    ? `<text x="381" y="592" text-anchor="end" font-weight="700">ATK/${esc(card.atk ?? card.data?.attack ?? '?')}  DEF/${esc(card.defense ?? card.data?.defense ?? '?')}</text>`
    : '';
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="421" height="614" viewBox="0 0 421 614" font-family="Georgia,serif">` +
    `<rect width="421" height="614" rx="14" fill="${frame}"/><rect x="14" y="14" width="393" height="586" rx="8" fill="none" stroke="#0006" stroke-width="3"/>` +
    `<rect x="28" y="26" width="365" height="44" rx="4" fill="#fff8"/><text x="40" y="56" font-size="${card.name?.length > 24 ? 18 : 23}" font-weight="700">${esc(card.name)}</text>` +
    `<text x="381" y="92" text-anchor="end" font-size="20" fill="#b3261e">${stars}</text>` +
    `<rect x="50" y="104" width="321" height="300" fill="#2b2f3a"/><text x="210.5" y="262" text-anchor="middle" font-size="22" fill="#fff8">${esc(card.attribute || '')}</text>` +
    `<rect x="28" y="412" width="365" height="190" rx="4" fill="#f5ecd8"/><text x="40" y="430" font-size="15" font-weight="700">${esc(line)}</text>` +
    `<g font-size="15">${text}</g><g font-size="16">${stats}</g></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
