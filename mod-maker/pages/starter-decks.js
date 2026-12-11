// "Starter decks" page (starter-decks.json; the game's mod-merge.js starterDecks, user 2026-12-09: "make it possible to
// add starter decks"). The shop sometimes offers one of these decks; taking it replaces every card the player owns. They
// are also in the Collection and are the Dueling Engine's starting decks. A new deck: name, ID, box picture
// (assets/decks/<id>.jpg, drawn here when there is none) and 40-60 cards, at most 3 of each. Game decks can be changed
// or taken out.
import { project, CHECKS } from '../store.js';
import { el } from '../form.js';
import { assetURL, moveAsset } from '../assets.js';
import { allCards, cardPicker } from '../card-picker.js';
import { readDeckText } from '../deck-rules.js';
import { icon } from '../icons.js';
import { toast } from '../ui.js';
import { gameURL } from '../test-in-game.js';

// Deck size limits and copies of one card; the same limits the export check below enforces.
const MIN = 40,
  MAX = 60,
  COPIES = 3;
// Mod file of a deck's box picture: assets/decks/<id>.jpg.
const picturePath = id => `assets/decks/${id}.jpg`;
// Set by starterDeckFields(): the game's own starter decks [{id, name, cards, art}] (game data).
let gameDecks = () => [];

// The box picture the game shows when the deck is offered (200 × 300, like the game's): drawn from the deck's name.
// Pictures made here are flagged `drawn: true` in project.assets (an in-memory flag) so drawMissingBoxes() knows it may redraw them; a picture the maker adds replaces it and is left alone. The colours come from a hash of the deck id.
async function drawBox(deck) {
  const c = document.createElement('canvas');
  c.width = 400;
  c.height = 600;
  const x = c.getContext('2d');
  let h = 0;
  for (const ch of String(deck.id)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const g = x.createLinearGradient(0, 0, 400, 600);
  g.addColorStop(0, `hsl(${h} 55% 38%)`);
  g.addColorStop(1, `hsl(${(h + 40) % 360} 60% 14%)`);
  x.fillStyle = g;
  x.fillRect(0, 0, 400, 600);
  x.strokeStyle = 'rgba(255,255,255,.75)';
  x.lineWidth = 10;
  x.strokeRect(18, 18, 364, 564);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.font = '600 30px sans-serif';
  x.fillText('STARTER DECK', 200, 90);
  x.font = '700 44px sans-serif';
  const words = String(deck.name || deck.id).split(/\s+/),
    lines = [];
  let line = '';
  for (const w of words) {
    const t = line ? line + ' ' + w : w;
    if (x.measureText(t).width > 320 && line) {
      lines.push(line);
      line = w;
    } else line = t;
  }
  if (line) lines.push(line);
  lines.slice(0, 5).forEach((l, i) => x.fillText(l, 200, 300 - (Math.min(lines.length, 5) - 1) * 26 + i * 52));
  x.font = '500 26px sans-serif';
  x.fillText(`${(deck.cards || []).length} cards`, 200, 540);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
  project.assets[picturePath(deck.id)] = {
    bytes: new Uint8Array(await blob.arrayBuffer()),
    type: 'image/jpeg',
    drawn: true
  };
}
// A deck without a picture of its own gets a drawn one, and a drawn one follows the name and size.
export async function drawMissingBoxes() {
  for (const d of project.files['starter-decks.json']?.add || []) {
    if (!d.id) continue;
    const a = project.assets[picturePath(d.id)];
    if (!a || a.drawn) await drawBox(d);
  }
}

// The deck's cards as a picker (one copy per tap, up to 3 of a card and 60 in all), a paste box and a game deck to copy.
// Edits deck.cards, an array of card ids (a card id repeated once per copy). `rerender` redraws the form, `changed` marks the project edited.
function deckCards(deck, rerender, changed) {
  const cards = allCards(),
    name = id => cards.get(Number(id))?.name || `card ${id}`;
  const byName = new Map([...cards.values()].map(c => [String(c.name).toLowerCase(), Number(c.id)]));
  // The cardPicker group: label/short are the picker's wording; max limits the deck to MAX cards; add/remove keep at most COPIES of one card.
  const group = {
    label: 'Cards',
    short: 'D',
    max: MAX,
    ids: () => deck.cards || [],
    add: id => {
      const n = (deck.cards || []).filter(x => Number(x) === id).length;
      if (n >= COPIES) {
        toast(`${name(id)}: a deck holds ${COPIES} copies at most.`, { level: 'error' });
        return;
      }
      deck.cards = [...(deck.cards || []), id];
      changed();
    },
    remove: id => {
      const l = [...(deck.cards || [])],
        i = l.map(Number).lastIndexOf(id);
      if (i >= 0) l.splice(i, 1);
      deck.cards = l;
      changed();
    }
  };
  const n = (deck.cards || []).length;
  const paste = el('textarea', {
    rows: 3,
    placeholder: 'Paste a .ydk file or a card list ("3x Dark Magician [46986414]") to use as the cards',
    'aria-label': 'Deck text'
  });
  const usePaste = () => {
    const { deck: d, missing } = readDeckText(paste.value, byName);
    const list = [...d.main, ...d.extra];
    if (!list.length) {
      toast('No cards found in the text.', { level: 'error' });
      return;
    }
    deck.cards = list.slice(0, MAX);
    changed();
    rerender();
    if (missing.length)
      toast(`Not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.`, {
        level: 'warning',
        seconds: 8
      });
  };
  const from = el(
    'select',
    { 'aria-label': 'Game starter deck' },
    el('option', { value: '', text: 'Copy the cards of a game deck…' }),
    ...gameDecks().map(d => el('option', { value: d.id, text: d.name }))
  );
  from.onchange = () => {
    const g = gameDecks().find(d => d.id === from.value);
    if (!g) return;
    deck.cards = [...g.cards];
    changed();
    rerender();
  };
  return el(
    'div',
    { class: 'field wide' },
    el('label', { text: 'Cards' }),
    el('small', {
      class: n >= MIN && n <= MAX ? 'hint' : 'hint error',
      text: `${n} cards (${MIN}-${MAX}, at most ${COPIES} of a card). Taking the deck replaces every card the player owns.`
    }),
    cardPicker({
      groups: [group],
      onChange: () => {
        changed();
        rerender();
      },
      empty: 'No cards yet: add some from All cards, paste a list or copy a game deck.'
    }),
    el(
      'div',
      { class: 'row wrap' },
      from,
      el(
        'button',
        { type: 'button', class: 'add', onclick: usePaste },
        icon('paste'),
        el('span', { text: 'Use the pasted list' })
      )
    ),
    paste
  );
}

// Field list for starter-decks.json: { add: [{name, id, cards}], change: {<game deck id>: {name, cards}}, remove: [game deck ids] }. `gameStarterDecks` gives the game's decks; the game reads the file in mod-merge.js (starterDecks).
export function starterDeckFields({ gameStarterDecks, changed }) {
  gameDecks = gameStarterDecks;
  // A drawn box follows the deck's name and size: redrawn after each change, then shown (rerender).
  // Calls changed(), redraws any drawn box picture that is now out of date, then changed() again.
  const changedSoon = (rerender = null) => {
    changed();
    drawMissingBoxes()
      .then(() => {
        changed();
        rerender?.();
      })
      .catch(() => {});
  };
  // Many .ydk files at once (user, 2026-12-10): one new starter deck each, named after the file (Main and Extra Deck;
  // the Side Deck is left out). EDOPro cards the game lacks join the mod (edopro.js, loaded when used: it imports
  // schemas.js, which imports this page).
  // The generated id is MOD-SD-<NAME>, made unique with -2, -3...
  const importFiles = async (obj, rerender) => {
    const { pickFiles, readDeckFiles, deckImportText } = await import('../edopro.js');
    const files = await pickFiles();
    if (!files.length) return;
    const r = await readDeckFiles(files);
    obj.add ??= [];
    const ids = new Set([...obj.add.map(d => d.id), ...gameDecks().map(d => d.id)]),
      made = [];
    for (const d of r.decks) {
      const cards = [...d.main, ...d.extra].slice(0, MAX);
      if (!cards.length) continue;
      const stem =
        'MOD-SD-' +
        (d.name
          .toUpperCase()
          .replace(/[^A-Z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 24) || 'DECK');
      let id = stem,
        k = 2;
      while (ids.has(id)) id = `${stem}-${k++}`;
      ids.add(id);
      obj.add.push({ name: d.name.replace(/[_]+/g, ' ').trim(), id, cards });
      made.push(d);
    }
    const short = made.filter(d => d.main.length + d.extra.length < MIN).length;
    changedSoon(rerender);
    toast(
      [
        deckImportText({ ...r, decks: made }, 'starter deck'),
        short ? `${short} ha${short === 1 ? 's' : 've'} fewer than ${MIN} cards: add some before the mod is ready.` : ''
      ]
        .filter(Boolean)
        .join(' '),
      { level: r.unknown.length || r.missing.length || r.got.failed.length || short ? 'warning' : 'ok', seconds: 8 }
    );
  };
  return [
    {
      key: '_import',
      type: 'custom',
      render: (obj, rerender) =>
        el(
          'div',
          { class: 'row wrap' },
          el(
            'button',
            {
              type: 'button',
              class: 'add',
              onclick: () => importFiles(obj, rerender).catch(e => toast(e.message, { level: 'error' }))
            },
            icon('open'),
            el('span', { text: 'Import .ydk files as starter decks (many at once)…' })
          ),
          el('small', {
            class: 'hint',
            text: 'One deck per file, named after it. Cards the game does not have come from EDOPro, with their pictures.'
          })
        )
    },
    {
      key: 'add',
      label: 'New starter decks',
      icon: 'deck',
      type: 'list',
      itemLabel: 'Starter deck',
      addLabel: 'Add a starter deck',
      itemIcon: 'deck',
      thumb: d => (d.id ? assetURL(picturePath(d.id)) : null),
      title: d => `${d.name || 'New starter deck'} · ${d.id || 'no ID'}`,
      fields: [
        { key: 'name', label: 'Name', type: 'text', placeholder: 'Starter Deck: Storm', after: () => changedSoon() },
        {
          key: 'id',
          label: 'Deck ID',
          type: 'text',
          placeholder: 'MOD-SD-STORM',
          after: (d, old) => {
            if (old && old !== d.id) {
              moveAsset(picturePath(old), picturePath(d.id));
              changedSoon();
            }
          }
        },
        {
          // Fixed-path picture field: the file is always assets/decks/<id>.jpg.
          key: '_pic',
          label: 'Box picture',
          type: 'asset',
          kind: 'image',
          own: true,
          fixed: d => picturePath(d.id || '?'),
          suggest: d => (d.id ? picturePath(d.id) : null),
          need: 'Give the deck an ID first.',
          hint: "200 × 300 like the game's decks. Without one, the Maker draws a box with the deck's name."
        },
        {
          key: '_cards',
          label: 'Cards',
          type: 'custom',
          render: (d, rerender) => deckCards(d, rerender, () => changedSoon(rerender))
        }
      ]
    },
    {
      key: 'change',
      label: 'Changed game starter decks',
      icon: 'rule',
      type: 'map',
      keyLabel: 'Deck',
      keyOptions: () => gameDecks().map(d => [d.id, d.name]),
      addLabel: 'Change a game starter deck',
      title: () => '',
      fields: key => {
        const base = gameDecks().find(d => d.id === key) || { cards: [] };
        return [
          { key: 'name', label: 'Name', type: 'text', placeholder: base.name || '' },
          {
            key: '_cards',
            label: 'Cards',
            type: 'custom',
            render: (d, rerender) => {
              // view: shows the game deck's cards until a card changes; only then does the mod store its own full list (cards) in change.<id>.
              // Shown from the game's list; the mod keeps the whole list once a card changes.
              const view = {
                get cards() {
                  return d.cards || base.cards;
                },
                set cards(v) {
                  if (JSON.stringify(v) === JSON.stringify(base.cards)) delete d.cards;
                  else d.cards = v;
                }
              };
              return deckCards(view, rerender, changed);
            }
          }
        ];
      }
    },
    {
      key: 'remove',
      label: 'Game starter decks taken out',
      type: 'custom',
      render: (obj, rerender) => {
        const out = new Set(obj.remove || []);
        return el(
          'fieldset',
          { class: 'list' },
          el('div', { class: 'list-head' }, el('strong', { text: 'Game starter decks taken out' })),
          // Picture tiles (user, Dec 10: "use images here"): each game deck's box art; a ticked deck is greyed out and crossed.
          el(
            'div',
            { class: 'deck-tiles' },
            ...gameDecks().map(d => {
              const box = el('input', { type: 'checkbox', 'aria-label': `Take ${d.name} out` });
              box.checked = out.has(d.id);
              const tile = el(
                'label',
                { class: 'deck-tile' + (box.checked ? ' out' : ''), title: d.name },
                el('img', {
                  src: new URL(`assets/decks/${d.art || d.id}.jpg`, gameURL()).href,
                  alt: '',
                  loading: 'lazy',
                  onerror: e => e.target.replaceWith(el('span', { class: 'deck-tile-blank' }, icon('deck')))
                }),
                el('span', { class: 'deck-tile-name' }, box, el('span', { text: d.name }))
              );
              box.onchange = () => {
                if (box.checked) out.add(d.id);
                else out.delete(d.id);
                tile.classList.toggle('out', box.checked);
                if (out.size) obj.remove = [...out];
                else delete obj.remove;
                changed();
              };
              return tile;
            })
          ),
          el('small', {
            class: 'hint',
            text: 'The shop stops offering them, and they leave the Collection. Keep at least one deck in the game.'
          })
        );
      }
    }
  ];
}

// Export checks (store.js CHECKS): names and ids, unique ids, deck size, every card id known.
CHECKS.push((files, err, warn) => {
  const data = project.files['starter-decks.json'];
  if (!data) return;
  const ids = new Set();
  for (const d of data.add || []) {
    const what = d.name || d.id || 'A new starter deck';
    if (!d.id || !d.name) err(`${what}: a starter deck needs a name and an ID.`);
    if (d.id && ids.has(d.id)) err(`Two starter decks have the ID ${d.id}.`);
    ids.add(d.id);
    const n = (d.cards || []).length;
    if (n < MIN || n > MAX) err(`${what}: ${n} cards; a starter deck has ${MIN}-${MAX}.`);
    // A card removed from the mod (or typed wrong) is named instead of silently missing from the deck.
    const known = new Set(allCards().keys());
    const gone = [...new Set((d.cards || []).map(Number).filter(id => !known.has(id)))];
    if (gone.length)
      err(`${what}: ${gone.join(', ')} ${gone.length > 1 ? 'are' : 'is'} not a card of the game or this mod.`);
  }
  for (const [id, c] of Object.entries(data.change || {}))
    if (c.cards && (c.cards.length < MIN || c.cards.length > MAX))
      err(`The changed starter deck ${id}: ${c.cards.length} cards; it needs ${MIN}-${MAX}.`);
});
