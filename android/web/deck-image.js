// Browser counterpart of sim-balance/render_decks.py: same grid, ordering and palette.
// Card cell size and layout of the deck picture: 8 cards per row, 150px header.
const CW = 120,
  CH = 175,
  COLS = 8,
  PAD = 10,
  TOP = 150;
const LOAD_TIMEOUT_MS = 15000;
const IMAGE_WIDTH = 1050; // the picture's width in pixels
// The Extra Deck rows: 13 small cards of 60 x 88 px per row, 70 px apart, rows 100 px high.
const EXTRA_COLS = 13;
const EXTRA_ROW_HEIGHT = 100;
const EXTRA_STEP = 70;
const EXTRA_CARD_WIDTH = 60;
const EXTRA_CARD_HEIGHT = 88;
const TYPE_MONSTER = 0x1; // engine card type bits
const TYPE_SPELL = 0x2;
// Loads an image, rejecting after 15 seconds so a stuck download cannot hang the export.
const load = src =>
  new Promise((resolve, reject) => {
    const image = new Image();
    const timer = setTimeout(() => {
      image.onload = image.onerror = null;
      image.src = '';
      reject(Error('Image loading timed out. Try again.'));
    }, LOAD_TIMEOUT_MS);
    image.onload = () => {
      clearTimeout(timer);
      resolve(image);
    };
    image.onerror = () => {
      clearTimeout(timer);
      reject(Error('Could not load image: ' + src));
    };
    image.src = src;
  });
// Draws the deck to a canvas and resolves with a PNG blob. Main Deck sorted monsters (highest ATK first), then Spells, then
// Traps; the Extra Deck is a row of small cards below. `deck` is { main, extra } of card ids, `cards` the card data list.
export async function renderDeckImage({ title, label, deck, cards, portrait }) {
  const byId = new Map(cards.map(card => [card.id, card]));
  // Sort key: monsters (strongest ATK first), then Spells, then Traps.
  const kind = id => {
    const card = byId.get(id);
    return card.data.type & TYPE_MONSTER ? [0, -(card.atk || 0)] : card.data.type & TYPE_SPELL ? [1, 0] : [2, 0];
  };
  const ids = [...deck.main].sort((a, b) => {
    const rankA = kind(a),
      rankB = kind(b);
    return (
      rankA[0] - rankB[0] ||
      rankA[1] - rankB[1] ||
      String(byId.get(a).name).localeCompare(String(byId.get(b).name)) ||
      a - b
    );
  });
  const rows = Math.ceil(ids.length / COLS),
    extraRows = Math.ceil(deck.extra.length / EXTRA_COLS);
  const canvas = document.createElement('canvas');
  canvas.width = IMAGE_WIDTH;
  canvas.height = TOP + rows * (CH + PAD) + PAD + extraRows * EXTRA_ROW_HEIGHT;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#081418';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const images = new Map();
  await Promise.all(
    [...new Set([...ids, ...deck.extra])].map(async id => images.set(id, await load(`assets/cards/${id}.jpg`)))
  );
  let textLeft = 14;
  if (portrait) {
    ctx.drawImage(await load('assets/' + portrait), textLeft, 10, 130, 130);
    textLeft += 142;
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '34px Arial';
  ctx.fillText(title, textLeft, 48, 650);
  ctx.font = '16px Arial';
  ctx.fillStyle = '#a4e7e2';
  ctx.fillText(`${ids.length} cards · Extra ${deck.extra.length} · Deck suggestion`, textLeft, 82, 700);
  ctx.fillStyle = '#bcdff6';
  ctx.font = '28px Arial';
  ctx.textAlign = 'right';
  ctx.fillText(label, 1036, 120, 870);
  ctx.textAlign = 'left';
  ids.forEach((id, index) =>
    ctx.drawImage(
      images.get(id),
      PAD + (index % COLS) * (CW + PAD),
      TOP + PAD + Math.floor(index / COLS) * (CH + PAD),
      CW,
      CH
    )
  );
  if (deck.extra.length) {
    const extraTop = TOP + PAD + rows * (CH + PAD);
    ctx.font = '16px Arial';
    ctx.fillStyle = '#a4e7e2';
    ctx.fillText('EXTRA:', 14, extraTop + 20);
    deck.extra.forEach((id, index) =>
      ctx.drawImage(
        images.get(id),
        100 + (index % EXTRA_COLS) * EXTRA_STEP,
        extraTop + Math.floor(index / EXTRA_COLS) * EXTRA_ROW_HEIGHT,
        EXTRA_CARD_WIDTH,
        EXTRA_CARD_HEIGHT
      )
    );
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(Error('Image export failed.'))), 'image/png')
  );
}
