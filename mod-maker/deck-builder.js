// The opponent deck builder (user 2026-12-09): build and edit the mod's decks (decks/<name>.ydk, picked per tier on
// "Opponents & decks"), or change a game deck (a .ydk with the game deck's file name replaces it), with the game's
// cards and the mod's, the game's deck rules (deck-rules.js), .ydk text in and out, CPU hints, and "Test against…":
// the game (opened like "Test in game", test-in-game.js) runs N CPU-against-CPU duels between this deck and a chosen
// deck in a Web Worker there, with the mod's cards, scripts and cpu.json hints (the game's mod-deck-test.js), and
// sends each result back here. The Maker holds no copy of the duel engine.
import { project, saveSoon, exportZip, renameDeck, deckUsers } from './store.js';
import { el } from './form.js';
import { icon } from './icons.js';
import { toast } from './ui.js';
import { game, cardId } from './schemas.js';
import { cardPicker } from './card-picker.js';
import { testInGame, gameURL } from './test-in-game.js';
import { storeAllCardImages } from './card-studio.js';
import { pickFiles, readDeckFiles, deckImportText } from './edopro.js';
import { parseYdk, writeYdk, readDeckText, deckIssues, placeCard, cleanDeckName, RULES } from './deck-rules.js';
import { cpuSection, hintedCards, hintSummary, hintOf } from './cpu-hints-editor.js';

// A mod deck is the text file decks/<name>.ydk in project.text (EDOPro .ydk format); the same path as a game deck's file name replaces that game deck.
const DECK_RX = /^decks\/(.+)\.ydk$/;
// Page state kept while the Maker is open: the deck being edited, the deck chosen to test against ("mod:<name>" or a game deck file), the number of test duels, and the open CPU-hint card.
let current = null,
  testDeck = '',
  testGames = 10,
  openHint = null;
const runs = []; // the latest tests, newest first (kept while the Maker is open)
let resultsBox = null; // the results box on the page, redrawn as results come in

// The game's opponent decks from game-data.json: [{file, opponent, tier, main, extra}].
const gameDecks = () => game.gameDecks || [];
// The game's decks by file name.
const gameDeckByFile = () => new Map(gameDecks().map(d => [d.file, d]));
// Names (without folder or .ydk) of the decks in the mod, in natural order.
const deckFiles = () =>
  Object.keys(project.text)
    .map(p => DECK_RX.exec(p)?.[1])
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
// A mod deck's path; a game deck's label ("Opponent · Tier n"); the mod's new cards.
const pathOf = name => `decks/${name}.ydk`;
const gameLabel = d => `${d.opponent} · Tier ${d.tier}`;
const modCards = () => project.files['cards/cards.json']?.add || [];
// {name, type} of a card id from the mod's own cards first, then the game's list (rows are [id, name, type, ...]).
function cardInfo(id) {
  const m = modCards().find(c => Number(c.id) === Number(id));
  if (m) return { name: m.name || `Card ${id}`, type: m.type || '' };
  const g = game.cards.find(c => c[0] === Number(id));
  return g ? { name: g[1], type: g[2] } : null;
}
// Callbacks the shared deck rules (deck-rules.js) use: which cards go in the Extra Deck (Fusion types here), which ids exist, and card names.
const opts = {
  isExtra: id => /Fusion/.test(cardInfo(id)?.type || ''),
  known: id => !!cardInfo(id) || (game.tokens || []).some(t => t.id === id),
  name: id => cardInfo(id)?.name || `Card ${id}`
};
// Card name (lower case) -> id: the game's cards, then the mod's (a mod card with the same name wins).
const byName = () => {
  const m = new Map(game.cards.map(c => [String(c[1]).toLowerCase(), c[0]]));
  for (const c of modCards()) if (c.name && c.id) m.set(String(c.name).toLowerCase(), Number(c.id));
  return m;
};
// Reads a deck's .ydk text as {main, extra, side...} card id lists.
const read = name => {
  const d = parseYdk(project.text[pathOf(name)]);
  return d;
};
// Writes the deck back as .ydk text and schedules a save.
const write = (name, deck) => {
  project.text[pathOf(name)] = writeYdk(deck);
  saveSoon();
};
// A deck name not used by this mod or by a game deck file (adds -2, -3...).
const freeName = stem => {
  const games = gameDeckByFile();
  let name = cleanDeckName(stem) || 'deck',
    n = 2;
  const base = name;
  while (project.text[pathOf(name)] != null || games.has(name)) name = `${base}-${n++}`;
  return name;
};
// How a deck is named in the menus: a game deck's label, or the mod's own deck name.
const labelOf = name => {
  const g = gameDeckByFile().get(name);
  return g ? `${gameLabel(g)} (changes the game's deck)` : `${name} (this mod)`;
};
// Opponents of this mod that play the deck, as "Name · Tier n" (characters.json add[].opponent.decks, one deck per tier).
const usedBy = name =>
  (project.files['characters.json']?.add || [])
    .filter(c => c.opponent?.decks?.includes(name))
    .map(c => `${c.name || c.key} · Tier ${c.opponent.decks.indexOf(name) + 1}`);

// ---- Results from the game ---------------------------------------------------------------------------------------------
// Results of "Test against..." arrive from the game window (message type 'ygo-mod-deck-test'); only messages from the game page's origin are accepted.
addEventListener('message', e => {
  let origin = '';
  try {
    origin = new URL(gameURL()).origin;
  } catch {}
  if (e.origin !== origin || e.data?.type !== 'ygo-mod-deck-test') return;
  const d = e.data,
    run = runs.find(r => r.id === d.id);
  if (!run) return;
  Object.assign(run, {
    state: d.state,
    done: d.done ?? run.done,
    summary: d.summary || run.summary,
    message: d.message || run.message,
    warnings: d.warnings || run.warnings
  });
  if (d.state === 'done')
    toast(`Deck test: ${run.name} won ${d.summary.wins} of ${d.summary.games} against ${run.vs}.`, {
      level: 'ok',
      seconds: 6
    });
  drawResults();
});
// A share (0..1) as a whole percent, or a dash when unknown.
const pct = v => (v === null || v === undefined ? '—' : `${Math.round(v * 100)}%`);
// Redraws the last 6 test runs in the results box; skipped once the box left the page, unless `force`.
function drawResults(force = false) {
  if (!resultsBox || (!force && !resultsBox.isConnected)) return;
  resultsBox.replaceChildren(
    ...(runs.length
      ? runs.slice(0, 6).map(r => {
          const s = r.summary;
          const head = `${r.name} against ${r.vs} · ${r.games} duels`;
          const line =
            r.state === 'error'
              ? r.message
              : !s
                ? r.state === 'sent'
                  ? 'Sent to the game: the duels start once it has started with this mod.'
                  : 'Starting…'
                : `${r.state === 'done' ? '' : `${r.done || 0} / ${r.games} played · `}won ${s.wins}, lost ${s.losses}, drawn ${s.draws}${s.failed ? `, ${s.failed} failed` : ''} · win rate ${pct(s.winRate)} · ${s.averageTurns?.toFixed(1) ?? '—'} turns on average${s.capped ? ` · ${s.capped} reached the turn limit` : ''}`;
          return el(
            'li',
            { class: r.state === 'error' ? 'error' : r.state === 'done' ? 'ok' : 'note' },
            icon(r.state === 'error' ? 'error' : r.state === 'done' ? 'check' : 'play'),
            el(
              'span',
              { class: 'grow' },
              el('strong', { text: head }),
              el('br'),
              el('span', { text: line }),
              ...(r.warnings || []).slice(0, 3).map(w => el('small', { class: 'muted', text: ' · ' + w })),
              ...(s?.errors || []).map(x => el('small', { class: 'muted', text: ' · ' + x }))
            )
          );
        })
      : [el('li', { class: 'note' }, el('span', { text: 'No test yet.' }))])
  );
}
// Sends the deck and its opponent to the game through test-in-game.js; the duels run there and report back with the message handler above. 20 Main Deck cards is the least the test duel can start with.
async function runTest(name) {
  const deck = read(name),
    vs = testDeck;
  if (deck.main.length < 20) {
    toast('The deck needs at least 20 Main Deck cards to duel (40 for the game).', { level: 'error' });
    return;
  }
  let opponent = null,
    vsLabel = '';
  if (vs.startsWith('mod:')) {
    const n = vs.slice(4);
    opponent = read(n);
    vsLabel = labelOf(n);
  } else {
    const g = gameDeckByFile().get(vs);
    if (!g) {
      toast('Pick a deck to test against.', { level: 'error' });
      return;
    }
    // A game deck this mod changes plays with the mod's list (as it would in a run).
    opponent = project.text[pathOf(g.file)] != null ? read(g.file) : { main: g.main, extra: g.extra };
    vsLabel = gameLabel(g);
  }
  const run = {
    id: Date.now(),
    name: labelOf(name).replace(/ \(.*\)$/, ''),
    vs: vsLabel,
    games: testGames,
    state: 'sent'
  };
  runs.unshift(run);
  drawResults();
  try {
    await storeAllCardImages();
    await testInGame(exportZip, {
      deckTest: {
        id: run.id,
        name: run.name,
        deck: { main: deck.main, extra: deck.extra },
        opponent: { name: vsLabel, main: opponent.main, extra: opponent.extra || [] },
        games: testGames
      }
    });
  } catch (error) {
    run.state = 'error';
    run.message = error.message;
    drawResults();
    toast(error.message, { level: 'error' });
  }
}

// ---- The page ----------------------------------------------------------------------------------------------------------------
// Draws the Decks page into `main`: deck chooser, the editor of the current deck, and the CPU hints panel (cpu.json).
export function renderDeckBuilder(main, rerender) {
  const files = deckFiles();
  if (current && !files.includes(current)) current = null;
  current ??= files[0] || null;
  main.append(deckChooser(files, rerender));
  if (current) main.append(...deckEditor(current, rerender));
  else
    main.append(
      el(
        'div',
        { class: 'studio-empty' },
        icon('deck', 'big'),
        el('h3', { text: 'No decks yet' }),
        el('p', { class: 'muted', text: "Make a new deck, start from one of the game's decks, or paste a .ydk above." })
      )
    );
  main.append(hintsPanel(rerender));
}
// Renames a mod deck; opponents and Run rules that play it follow (store.js renameDeck). Game decks keep their file name.
function renameBox(name, rerender) {
  const input = el('input', { type: 'text', value: name, 'aria-label': 'Deck name', title: 'Rename the deck' });
  input.onchange = () => {
    const next = cleanDeckName(input.value.trim());
    if (!next || next === name) return void (input.value = name);
    if (project.text[pathOf(next)] != null || gameDeckByFile().has(next)) {
      toast(`There is already a deck called ${next}.`, { level: 'error' });
      input.value = name;
      return;
    }
    renameDeck(name, next);
    saveSoon();
    current = next;
    toast(`Renamed ${name} to ${next}.`, { level: 'ok' });
    rerender();
  };
  return input;
}
// Top panel: pick, rename or delete a deck; make a new one (empty, pasted, from a game deck, or imported .ydk files). "Change the game's deck" saves a .ydk under the game deck's own file name, which replaces it in every run.
function deckChooser(files, rerender) {
  const games = gameDeckByFile();
  const which = el(
    'select',
    { 'aria-label': 'Deck' },
    ...(files.length ? [] : [el('option', { value: '', text: 'No decks yet' })]),
    ...files.filter(f => !games.has(f)).map(f => el('option', { value: f, text: labelOf(f) })),
    ...(files.some(f => games.has(f))
      ? [
          el(
            'optgroup',
            { label: 'Changed game decks' },
            ...files.filter(f => games.has(f)).map(f => el('option', { value: f, text: labelOf(f) }))
          )
        ]
      : [])
  );
  which.value = current || '';
  which.onchange = () => {
    current = which.value || null;
    rerender();
  };
  const newName = el('input', { type: 'text', placeholder: 'New deck name', 'aria-label': 'New deck name' });
  const make = () => {
    const name = freeName(newName.value.trim() || 'my-deck');
    write(name, { main: [], extra: [], side: [] });
    current = name;
    toast(`Made the deck ${name}.`, { level: 'ok' });
    rerender();
  };
  newName.onkeydown = e => {
    if (e.key === 'Enter') make();
  };
  const free = gameDecks();
  const from = el(
    'select',
    { 'aria-label': 'Game deck' },
    el('option', { value: '', text: "One of the game's decks…" }),
    ...[...new Set(free.map(d => d.opponent))].map(o =>
      el(
        'optgroup',
        { label: o },
        ...free.filter(d => d.opponent === o).map(d => el('option', { value: d.file, text: gameLabel(d) }))
      )
    )
  );
  // asChange: edit the game deck under its own file name (the mod's list replaces it); else copy it as a new mod deck.
  const copy = asChange => {
    const g = games.get(from.value);
    if (!g) {
      toast("Pick one of the game's decks first.", { level: 'error' });
      return;
    }
    const name = asChange ? g.file : freeName(`${g.opponent}-tier-${g.tier}`.toLowerCase().replace(/[^\w.-]+/g, '-'));
    if (asChange && project.text[pathOf(name)] != null) {
      current = name;
      rerender();
      return;
    }
    write(name, { main: [...g.main], extra: [...g.extra], side: [] });
    current = name;
    toast(
      asChange
        ? `Editing ${gameLabel(g)}: the mod's list replaces the game's in every run.`
        : `Copied ${gameLabel(g)} as ${name}.`,
      { level: 'ok' }
    );
    rerender();
  };
  const paste = el('textarea', {
    rows: 4,
    placeholder: 'Paste a .ydk file or a card list ("3x Dark Magician [46986414]")',
    'aria-label': 'Deck text'
  });
  // A new deck from the pasted .ydk text or card list.
  const pasteNew = () => {
    const { deck, missing } = readDeckText(paste.value, byName());
    if (!deck.main.length && !deck.extra.length) {
      toast('No cards found in the text.', { level: 'error' });
      return;
    }
    const name = freeName(newName.value.trim() || 'pasted-deck');
    write(name, sorted(deck));
    current = name;
    toast(
      missing.length
        ? `Made ${name}; not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.`
        : `Made the deck ${name}.`,
      { level: missing.length ? 'warning' : 'ok', seconds: missing.length ? 8 : 3.5 }
    );
    rerender();
  };
  // Many .ydk files at once (user, 2026-12-10), one deck each, named after the file; EDOPro cards the game lacks join the mod.
  const importFiles = async () => {
    const files = await pickFiles();
    if (!files.length) return;
    const r = await readDeckFiles(files);
    let first = null;
    for (const d of r.decks) {
      if (!d.main.length && !d.extra.length) continue;
      const name = freeName(d.name);
      write(name, sorted(d));
      first ??= name;
    }
    if (first) current = first;
    toast(deckImportText(r), {
      level: r.unknown.length || r.missing.length || r.got.failed.length ? 'warning' : 'ok',
      seconds: 8
    });
    rerender();
  };
  return el(
    'section',
    { class: 'panel' },
    el('h4', { class: 'section' }, icon('deck'), el('span', { text: 'Deck' })),
    el(
      'div',
      { class: 'row wrap' },
      which,
      current && !games.has(current) ? renameBox(current, rerender) : null,
      current
        ? el(
            'button',
            {
              type: 'button',
              class: 'danger',
              onclick: () => {
                const name = current,
                  old = project.text[pathOf(name)],
                  users = games.has(name) ? [] : deckUsers(name);
                delete project.text[pathOf(name)];
                saveSoon();
                current = null;
                rerender();
                toast(
                  users.length ? `Deleted ${name}. Pick another deck for: ${users.join(', ')}.` : `Deleted ${name}.`,
                  {
                    level: users.length ? 'warning' : '',
                    seconds: users.length ? 8 : 3.5,
                    action: {
                      label: 'Undo',
                      icon: 'undo',
                      run: () => {
                        project.text[pathOf(name)] = old;
                        saveSoon();
                        current = name;
                        rerender();
                      }
                    }
                  }
                );
              }
            },
            icon('trash'),
            el('span', { text: games.has(current) ? "Back to the game's deck" : 'Delete' })
          )
        : null
    ),
    el(
      'div',
      { class: 'row wrap' },
      newName,
      el(
        'button',
        { type: 'button', class: 'add', onclick: make },
        icon('plus'),
        el('span', { text: 'New empty deck' })
      ),
      el(
        'button',
        { type: 'button', class: 'add', onclick: pasteNew },
        icon('paste'),
        el('span', { text: 'New deck from the text below' })
      ),
      el(
        'button',
        { type: 'button', class: 'add', onclick: importFiles },
        icon('open'),
        el('span', { text: 'Import .ydk files (many at once)…' })
      )
    ),
    el(
      'div',
      { class: 'row wrap' },
      from,
      el(
        'button',
        { type: 'button', class: 'add', onclick: () => copy(false) },
        icon('copy'),
        el('span', { text: 'Copy as a new deck' })
      ),
      el(
        'button',
        { type: 'button', class: 'add', onclick: () => copy(true) },
        icon('rule'),
        el('span', { text: "Change the game's deck" })
      )
    ),
    paste
  );
}
// Main Deck by card type then name, as the game's deck lists.
function sorted(d) {
  // Monsters, then Spells, Traps and Fusions; the same kind by name, then by id.
  const order = id => {
    const t = cardInfo(id)?.type || '';
    return /Spell/.test(t) ? 2 : /Trap/.test(t) ? 3 : /Fusion/.test(t) ? 4 : 1;
  };
  const by = (a, b) => order(a) - order(b) || (cardInfo(a)?.name || '').localeCompare(cardInfo(b)?.name || '') || a - b;
  return { main: [...d.main].sort(by), extra: [...d.extra].sort(by), side: d.side || [] };
}

// One deck: counts and rule problems (deck-rules.js RULES), the card picker (Main and Extra Deck groups) and the raw .ydk text. placeCard() moves a Fusion card to the Extra Deck on its own.
function deckEditor(name, rerender) {
  const deck = read(name),
    games = gameDeckByFile(),
    base = games.get(name);
  const issues = deckIssues(deck, opts);
  const save = () => {
    write(name, deck);
    redrawTop();
  };
  const top = el('div');
  // Refreshes the counts, problem list and .ydk text after every change.
  const redrawTop = () => {
    const list = deckIssues(deck, opts);
    top.replaceChildren(
      el(
        'div',
        { class: 'row wrap' },
        el('span', {
          style: 'flex:none',
          class:
            deck.main.length >= RULES.mainMin && deck.main.length <= RULES.mainMax ? 'chip chip-on' : 'chip chip-code',
          text: `Main ${deck.main.length} (${RULES.mainMin}-${RULES.mainMax})`
        }),
        el('span', {
          style: 'flex:none',
          class: deck.extra.length <= RULES.extraMax ? 'chip chip-on' : 'chip chip-code',
          text: `Extra ${deck.extra.length} (up to ${RULES.extraMax})`
        }),
        el('span', {
          style: 'flex:none',
          class: list.length ? 'chip chip-code' : 'chip chip-on',
          text: list.length ? `${list.length} problem${list.length === 1 ? '' : 's'}` : 'Follows the deck rules'
        })
      ),
      list.length
        ? el(
            'ul',
            { class: 'checks' },
            ...list.map(t => el('li', { class: 'warning' }, icon('warn'), el('span', { text: t })))
          )
        : ''
    );
    ydk.value = writeYdk(deck);
  };
  // One group of the card picker (card-picker.js): the Main or the Extra Deck with its size limit (badge M or E).
  const group = (key, label, max) => ({
    label,
    max,
    badge: key === 'main' ? 'M' : 'E',
    ids: () => deck[key],
    add: id => {
      const r = placeCard(deck, id, key, opts);
      if (r.error) {
        toast(r.error, { level: 'error' });
        return;
      }
      deck[r.section].push(id);
      if (r.section !== key) toast(`${opts.name(id)} went to the Extra Deck.`);
      save();
    },
    remove: id => {
      const i = deck[key].lastIndexOf(id);
      if (i >= 0) deck[key].splice(i, 1);
      save();
    }
  });
  const picker = cardPicker({
    groups: [group('main', 'Main Deck', RULES.mainMax), group('extra', 'Extra Deck', RULES.extraMax)],
    empty: 'No cards yet: add some from All cards.'
  });
  const ydk = el('textarea', { rows: 8, 'aria-label': 'The deck as .ydk text', spellcheck: 'false' });
  // Replaces the deck with the edited .ydk text and names the cards it could not find.
  const useText = () => {
    const { deck: d, missing } = readDeckText(ydk.value, byName());
    deck.main = d.main;
    deck.extra = d.extra;
    deck.side = d.side || [];
    save();
    rerender();
    if (missing.length)
      toast(`Not found: ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.`, {
        level: 'warning',
        seconds: 8
      });
  };
  const download = () => {
    const a = el('a', {
      href: URL.createObjectURL(new Blob([writeYdk(deck)], { type: 'text/plain' })),
      download: `${name}.ydk`
    });
    document.body.append(a);
    a.click();
    a.remove();
  };
  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(writeYdk(deck));
      toast('Copied the .ydk text.', { level: 'ok' });
    } catch {
      ydk.select();
      toast('Select the text and copy it.', { level: '' });
    }
  };
  // Use it for a mod opponent's tier.
  const opponents = (project.files['characters.json']?.add || []).filter(c => c.playable === false || c.opponent);
  const who = el(
    'select',
    { 'aria-label': 'Opponent' },
    ...(opponents.length
      ? opponents.map((c, i) => el('option', { value: String(i), text: c.name || c.key || 'Opponent' }))
      : [el('option', { value: '', text: 'No opponents in this mod yet' })])
  );
  const tier = el(
    'select',
    { 'aria-label': 'Tier' },
    ...[1, 2, 3].map(t => el('option', { value: String(t), text: `Tier ${t}` }))
  );
  const assign = () => {
    const c = opponents[Number(who.value)];
    if (!c) {
      toast('Add an opponent on "Opponents & decks" first.', { level: 'error' });
      return;
    }
    const decks = [...(c.opponent?.decks || ['', '', ''])];
    while (decks.length < 3) decks.push('');
    decks[Number(tier.value) - 1] = name;
    c.opponent = { ...(c.opponent || {}), decks };
    saveSoon();
    toast(`${c.name || c.key} plays ${name} at Tier ${tier.value}.`, { level: 'ok' });
    rerender();
  };
  const users = usedBy(name);
  const vs = el(
    'select',
    { 'aria-label': 'Test against' },
    el('option', { value: '', text: 'Pick a deck…' }),
    ...[...new Set(gameDecks().map(d => d.opponent))].map(o =>
      el(
        'optgroup',
        { label: o },
        ...gameDecks()
          .filter(d => d.opponent === o)
          .map(d => el('option', { value: d.file, text: gameLabel(d) }))
      )
    ),
    el(
      'optgroup',
      { label: 'This mod' },
      ...deckFiles()
        .filter(f => f !== name && !games.has(f))
        .map(f => el('option', { value: 'mod:' + f, text: f }))
    )
  );
  vs.value = testDeck;
  vs.onchange = () => {
    testDeck = vs.value;
  };
  const count = el(
    'select',
    { 'aria-label': 'Number of duels' },
    ...[5, 10, 20, 50, 100].map(n => el('option', { value: String(n), text: `${n} duels` }))
  );
  count.value = String(testGames);
  count.onchange = () => {
    testGames = Number(count.value);
  };
  resultsBox = el('ul', { class: 'checks' });
  drawResults(true);
  redrawTop();
  return [
    el(
      'section',
      { class: 'panel' },
      el(
        'h4',
        { class: 'section' },
        icon('deck'),
        el('span', { text: base ? `${gameLabel(base)} (the mod's list replaces the game's)` : name })
      ),
      top,
      base
        ? el('p', {
            class: 'hint',
            text: `Replaces the game's deck ${base.file}.ydk wherever ${base.opponent} plays it.`
          })
        : el(
            'div',
            { class: 'row wrap' },
            el('span', {
              class: 'muted',
              text: users.length ? 'Used by: ' + users.join(', ') + '. ' : 'Not used by an opponent yet. '
            }),
            who,
            tier,
            el(
              'button',
              { type: 'button', class: 'add', onclick: assign },
              icon('boss'),
              el('span', { text: 'Use it for this tier' })
            )
          ),
      picker
    ),
    el(
      'section',
      { class: 'panel' },
      el('h4', { class: 'section' }, icon('play'), el('span', { text: 'Test against…' })),
      el('p', {
        class: 'hint',
        text: 'Runs CPU-against-CPU duels between this deck and the one you pick, with this mod\'s cards, scripts and CPU hints. The game opens in a new tab like "Test in game" (the first time it asks to start the test); the duels run there in the background and the results come back here. Each deck goes first in half of the duels.'
      }),
      el(
        'div',
        { class: 'row wrap' },
        vs,
        count,
        el(
          'button',
          { type: 'button', class: 'primary', onclick: () => runTest(name) },
          icon('play'),
          el('span', { text: 'Run the test' })
        )
      ),
      resultsBox
    ),
    el(
      'section',
      { class: 'panel' },
      el('h4', { class: 'section' }, icon('export'), el('span', { text: '.ydk text' })),
      el('p', {
        class: 'hint',
        text: 'The deck as EDOPro / YGOPro .ydk text. Edit or paste over it (a card list like "3x Dark Magician" works too), then press "Use this text".'
      }),
      ydk,
      el(
        'div',
        { class: 'row wrap' },
        el('button', { type: 'button', onclick: useText }, icon('check'), el('span', { text: 'Use this text' })),
        el('button', { type: 'button', onclick: copyText }, icon('copy'), el('span', { text: 'Copy' })),
        el('button', { type: 'button', onclick: download }, icon('export'), el('span', { text: 'Download .ydk' })),
        el(
          'button',
          {
            type: 'button',
            onclick: () => {
              const d = sorted(deck);
              deck.main = d.main;
              deck.extra = d.extra;
              save();
              rerender();
            }
          },
          icon('rule'),
          el('span', { text: 'Sort by type' })
        )
      )
    )
  ];
}

// Every CPU hint of the mod, the game's cards included (a game card needs no other change to get one).
// Lists every card with a CPU hint (cpu.json) and lets the maker add one for any card.
function hintsPanel(rerender) {
  const ids = hintedCards(),
    combos = project.files['cpu.json']?.combos?.length || 0;
  const pick = el('input', {
    type: 'text',
    list: 'dl-cards',
    placeholder: 'A card: name or ID',
    'aria-label': 'Card for a CPU hint'
  });
  const add = () => {
    const id = cardId(pick.value);
    if (!id) {
      toast('Pick a card from the list.', { level: 'error' });
      return;
    }
    openHint = id;
    rerender();
  };
  pick.onchange = add;
  const rows = [...new Set([...ids, ...(openHint && !ids.includes(openHint) ? [openHint] : [])])].map(id =>
    id === openHint
      ? cpuSection(id, rerender, { open: true })
      : el(
          'div',
          { class: 'row wrap' },
          el('strong', { text: cardInfo(id)?.name || `Card ${id}` }),
          el('span', { class: 'muted grow', text: hintSummary(hintOf(id)) }),
          el(
            'button',
            {
              type: 'button',
              onclick: () => {
                openHint = id;
                rerender();
              }
            },
            icon('rule'),
            el('span', { text: 'Edit' })
          )
        )
  );
  return el(
    'section',
    { class: 'panel' },
    el(
      'h4',
      { class: 'section' },
      icon('rule'),
      el('span', {
        text: `How the CPU plays cards (${ids.length} hint${ids.length === 1 ? '' : 's'}${combos ? `, ${combos} combo${combos === 1 ? '' : 's'}` : ''})`
      })
    ),
    el('p', {
      class: 'hint',
      text: "Tell the CPU when to activate a card, how to Summon it, what its effect picks, what to keep, and combo lines. The same section is on every card of the Cards page; here you can also give one to any of the game's cards."
    }),
    ...rows,
    el(
      'div',
      { class: 'row' },
      pick,
      el(
        'button',
        { type: 'button', class: 'add', onclick: add },
        icon('plus'),
        el('span', { text: "Add or edit a card's hint" })
      )
    )
  );
}
