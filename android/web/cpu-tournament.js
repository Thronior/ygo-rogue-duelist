// Watch CPU duel tournaments (user, 2026-12-10: "add a tournament mode in watch cpu duel ... a 4 people, 8 people, 16
// people, or 32 people bracket. It's single elimination best of 1 duels, it shows the bracket with each empty duelist
// slot and on tap the player gets a grid of duelist (with tabs for different tiers, and UC being it's own tier) ...
// After all slots have been filled a start tournament button ... view every duel ... until 1 deck wins").
// A slot is one CPU deck: {id, tier} (tier = index in content.cpuDecks[id]). Duels are played by cpu-viewer.js on the
// animated duel screen; a draw is played again with a new seed. Kept in memory while Watch CPU duel is open.
// Bracket sizes offered (powers of two, because it is single elimination).
export const TOURNAMENT_SIZES = [4, 8, 16, 32];
// Deck labels of the normal CPU tiers, in tab order; decks with no label use these by tier index.
const DEFAULT_TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Endless'];
const UC_TAB = 'Ultimate Collector';
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

// State: slots (null or {id, tier}), won {'round:match': winning side 0|1}, started, picking (slot being chosen),
// tab (picker tab), draws (replayed draws), plus fresh/note/celebrate set by cpu-viewer.js for animations.
export function newTournament(size) {
  if (!TOURNAMENT_SIZES.includes(size)) throw Error('Choose 4, 8, 16 or 32 duelists.');
  return { size, slots: Array(size).fill(null), won: {}, started: false, picking: null, tab: null, draws: 0 };
}
// Number of rounds: log2 of the size (4 -> 2, 32 -> 5).
export const roundCount = t => Math.log2(t.size);
// The duelists in round r (0 = the filled slots); a later round holds each match's winner, or null while unplayed.
export function roundEntries(t, r) {
  if (r === 0) return t.slots;
  const prev = roundEntries(t, r - 1),
    out = [];
  for (let m = 0; m < prev.length / 2; m++) {
    const side = t.won[r - 1 + ':' + m];
    out.push(side === 0 || side === 1 ? prev[2 * m + side] : null);
  }
  return out;
}
// Bracket order: every match of a round before the next round.
// The first undecided match whose two duelists are known: {r (round), m (match), key 'r:m', a, b}, or null.
export function nextMatch(t) {
  for (let r = 0; r < roundCount(t); r++) {
    const e = roundEntries(t, r);
    for (let m = 0; m < e.length / 2; m++) {
      const key = r + ':' + m;
      if (t.won[key] == null && e[2 * m] && e[2 * m + 1]) return { r, m, key, a: e[2 * m], b: e[2 * m + 1] };
    }
  }
  return null;
}
// The winner of the final, or null.
export function champion(t) {
  const last = roundCount(t) - 1,
    side = t.won[last + ':0'];
  return side === 0 || side === 1 ? roundEntries(t, last)[side] : null;
}
// Every slot has a duelist.
export const filled = t => t.slots.every(Boolean);
// Stores which side (0 = first duelist, 1 = second) won the match `key`.
export function recordResult(t, key, side) {
  if (side !== 0 && side !== 1) throw Error('A tournament duel needs a winner.');
  t.won[key] = side;
}
// Final / Semifinals / Quarterfinals / Round of N.
export function roundName(t, r) {
  const left = t.size >> r;
  return left === 2 ? 'Final' : left === 4 ? 'Semifinals' : left === 8 ? 'Quarterfinals' : `Round of ${left}`;
}

// The picker's tabs: deck labels in tier order (Tier 1, Tier 2, Tier 3, Endless, then any other label), and the
// Ultimate Collector duelists last as their own tier.
export const deckLabel = (record, tier) => record?.label || DEFAULT_TIERS[tier] || 'Deck ' + (tier + 1);
// -> [{label, entries: [{id, tier}]}]; decks without any cards are left out.
export function tierTabs(content, ids) {
  const tabs = new Map(),
    uc = [];
  for (const id of ids) {
    const decks = content.cpuDecks[id] || [];
    if (content.characters[id]?.ultimate_collector) {
      decks.forEach((record, tier) => record?.main?.length && uc.push({ id, tier }));
      continue;
    }
    decks.forEach((record, tier) => {
      if (!record?.main?.length) return;
      const label = deckLabel(record, tier);
      if (!tabs.has(label)) tabs.set(label, []);
      tabs.get(label).push({ id, tier });
    });
  }
  // Tabs follow DEFAULT_TIERS; any other label goes last.
  const order = l => {
    const i = DEFAULT_TIERS.indexOf(l);
    return i < 0 ? DEFAULT_TIERS.length : i;
  };
  const list = [...tabs.entries()]
    .sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0]))
    .map(([label, entries]) => ({ label, entries }));
  if (uc.length) list.push({ label: UC_TAB, entries: uc });
  return list;
}
// Fills the empty slots with random decks from every tab (no deck twice while enough remain).
export function fillRandom(t, content, ids, random = Math.random) {
  const all = tierTabs(content, ids).flatMap(tab => tab.entries),
    used = new Set(t.slots.filter(Boolean).map(s => s.id + ':' + s.tier));
  let pool = all.filter(e => !used.has(e.id + ':' + e.tier));
  t.slots = t.slots.map(s => {
    if (s) return s;
    if (!pool.length) pool = [...all];
    return pool.splice(Math.floor(random() * pool.length), 1)[0];
  });
}

// One duelist as a portrait only (user, Dec 10: "don't add the names to the brackets, just portrait images"); the name
// and deck are its hover text. fx: won/lost plus the fresh-result animations (arrive, fall).
function faceMarkup(t, content, entry, { slot = null, fx = '' } = {}) {
  const ch = entry && content.characters[entry.id],
    label = entry
      ? ch?.ultimate_collector
        ? UC_TAB
        : deckLabel(content.cpuDecks[entry.id]?.[entry.tier], entry.tier)
      : '';
  const name = entry ? `${ch?.name || 'CPU'} · ${label}` : '',
    img = entry ? `<img loading="lazy" decoding="async" src="assets/${esc(ch?.sprite)}" alt="">` : '';
  if (slot != null && !t.started)
    return `<button type="button" class="t-face${entry ? '' : ' empty'}" data-cpu="t-slot" data-slot="${slot}" ${entry ? `title="${esc(name)}" ` : ''}aria-label="${esc(entry ? name : 'Choose a duelist')}">${img || '<b aria-hidden="true">+</b>'}</button>`;
  return `<div class="t-face${entry ? '' : ' later'} ${fx}" ${entry ? `title="${esc(name)}" role="img" aria-label="${esc(name)}"` : 'aria-label="To be decided"'}>${img || '<b aria-hidden="true">?</b>'}</div>`;
}
// Two-sided bracket (user, Dec 10: "use a two sided bracket image rather than all on one side (center if finals)"):
// the first half of every round on the left, the second half mirrored on the right, the Final and the champion in the
// middle. drawBracketLines joins them.
export function tournamentMarkup(t, content, { busy = '', advancing = false, intro = null } = {}) {
  if (!t)
    return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament</h2></header><div class="t-sizes"><p>Choose the bracket size</p>${TOURNAMENT_SIZES.map(n => `<button type="button" data-cpu="t-size" data-size="${n}">${n} duelists</button>`).join('')}<small>Single elimination · best of 1</small></div></section>`;
  const rounds = roundCount(t),
    next = t.started && !intro ? nextMatch(t) : null,
    winner = champion(t),
    fresh = t.fresh;
  const [fr, fm] = fresh ? fresh.key.split(':').map(Number) : [-1, -1];
  // Animation classes of one face: won/lost, the newest result (fresh-won or fall) and its winner arriving in the next
  // round.
  const fx = (r, m, s, entry) => {
    if (!entry) return '';
    const side = t.won[r + ':' + m];
    let c = side == null ? '' : side === s ? 'won' : 'lost';
    if (r === fr && m === fm) c += side === s ? ' fresh-won' : ' fall';
    if (r === fr + 1 && m === fm >> 1 && s === (fm & 1)) c += ' arrive';
    return c;
  };
  // One match box of round r; place 'l' or 'r' is the bracket half, 'c' the Final in the middle. Round 0 faces are the
  // slots.
  const match = (r, m, place) => {
    const e = roundEntries(t, r),
      current = next && next.r === r && next.m === m;
    const faces = [0, 1].map(s =>
      faceMarkup(t, content, e[2 * m + s], { slot: r === 0 ? 2 * m + s : null, fx: fx(r, m, s, e[2 * m + s]) })
    );
    return `<div class="t-match${current ? ' current' : ''}${place === 'c' ? ' t-final' : ''}" data-r="${r}" data-m="${m}">${place === 'c' ? faces.join('<b class="t-vs" aria-hidden="true">VS</b>') : faces.join('')}</div>`;
  };
  // One round's column on one half: the left holds the round's first half of matches, the right the second half.
  const column = (r, place) => {
    const n = t.size >> (r + 1),
      half = n / 2,
      ms = place === 'l' ? [...Array(half).keys()] : [...Array(half).keys()].map(i => i + half);
    return `<div class="t-col" data-place="${place}"><h3>${roundName(t, r)}</h3><div class="t-matches">${ms.map(m => match(r, m, place)).join('')}</div></div>`;
  };
  const left = Array.from({ length: rounds - 1 }, (_, r) => column(r, 'l')).join(''),
    right = Array.from({ length: rounds - 1 }, (_, r) => column(rounds - 2 - r, 'r')).join('');
  const crown = `<div class="t-crown${winner ? ' has-champion' : ''}"><small>Champion</small>${faceMarkup(t, content, winner, { fx: winner ? 'won' + (fr === rounds - 1 ? ' arrive' : '') : '' })}</div>`;
  const center = `<div class="t-col t-center"><div class="t-matches">${crown}<h3>Final</h3>${match(rounds - 1, 0, 'c')}</div></div>`;
  const actions = !t.started
    ? `<button type="button" data-cpu="t-random" ${filled(t) ? 'disabled' : ''}>Fill empty slots</button><button type="button" class="primary" data-cpu="t-start" ${filled(t) ? '' : 'disabled'}>Start tournament</button>`
    : winner
      ? `<button type="button" data-cpu="t-celebrate">Champion</button><button type="button" class="primary" data-cpu="t-new">New tournament</button>`
      : `${advancing ? '<button type="button" data-cpu="t-stay">Stay on the bracket</button>' : ''}<button type="button" data-cpu="t-skip" ${busy || intro ? 'disabled' : ''}>Skip duel</button><button type="button" class="primary" data-cpu="t-next" ${busy || intro ? 'disabled' : ''}>Watch next duel</button>`;
  const name = e => content.characters[e.id]?.name || 'CPU';
  const status =
    busy ||
    (advancing && !winner ? 'The next duel starts in a moment…' : '') ||
    t.note ||
    (winner
      ? `${name(winner)} wins the tournament!`
      : t.started
        ? next
          ? `${roundName(t, next.r)}: ${name(next.a)} vs ${name(next.b)}`
          : ''
        : filled(t)
          ? 'Every slot is filled.'
          : 'Tap a slot to choose a duelist.');
  return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament · ${t.size} duelists</h2>${t.started ? '' : '<button data-cpu="t-new">Change size</button>'}</header><p class="t-status${winner ? ' t-winner-text' : ''}" role="status">${esc(status)}</p><div class="t-actions">${actions}</div><div class="t-bracket t-size-${t.size}"><div class="t-tree"><svg class="t-lines" aria-hidden="true"></svg>${left}${center}${right}</div></div>${t.picking != null ? pickerMarkup(t, content) : ''}${intro ? introMarkup(t, content, intro) : ''}${winner && t.celebrate ? championMarkup(t, content, winner) : ''}</section>`;
}
// Before each duel (user, Dec 10: "add an animation each time a duel starts"): the two portraits rush in, VS slams.
function introMarkup(t, content, n) {
  const side = (e, c) => {
    const ch = content.characters[e.id];
    return `<div class="t-intro-side ${c}"><img src="assets/${esc(ch?.sprite)}" alt=""><strong>${esc(ch?.name || 'CPU')}</strong></div>`;
  };
  return `<div class="t-intro" role="status" aria-label="${esc(roundName(t, n.r))}"><div class="t-intro-flash"></div>${side(n.a, 'a')}<b class="t-intro-vs">VS</b>${side(n.b, 'b')}<p class="t-intro-round">${esc(roundName(t, n.r))}</p></div>`;
}
// The champion screen (user, Dec 10: "add a champion screen and animation"): turning rays, sparks, the portrait rising.
function championMarkup(t, content, winner) {
  const ch = content.characters[winner.id],
    label = ch?.ultimate_collector ? UC_TAB : deckLabel(content.cpuDecks[winner.id]?.[winner.tier], winner.tier);
  const sparks = Array.from(
    { length: 14 },
    (_, i) => `<i style="--a:${(i * 360) / 14}deg;--d:${(i % 5) * 0.13}s"></i>`
  ).join('');
  return `<div class="t-champion-screen${t.celebrate === 'again' ? ' again' : ''}" role="dialog" aria-label="Tournament champion"><div class="t-rays"></div><div class="t-sparks">${sparks}</div><div class="t-champ-card"><small>Tournament Champion</small><div class="t-champ-portrait"><img src="assets/${esc(ch?.sprite)}" alt=""></div><h2>${esc(ch?.name || 'CPU')}</h2><p>${esc(label)} · ${t.size} duelists</p><div class="t-champ-buttons"><button type="button" data-cpu="t-view">View bracket</button><button type="button" class="primary" data-cpu="t-new">New tournament</button></div></div></div>`;
}
// The bracket lines: each match joins the slot its winner moves to; lines of decided matches are lit, and the line
// of the newest result draws itself. Measured once per render and on resize (cheap: one rect per match).
// Layout offsets, not screen rects: they ignore the arrive/fall animations' transforms and the UI Scale zoom.
export function drawBracketLines(tree, t) {
  const svg = tree?.querySelector('.t-lines');
  if (!svg || !t) return;
  // Layout box of `el` inside the tree (summed offsets, so transforms and zoom don't count): edges and centre.
  const box = el => {
    let x = 0,
      y = 0;
    for (let e = el; e && e !== tree; e = e.offsetParent) {
      x += e.offsetLeft;
      y += e.offsetTop;
    }
    const w = el.offsetWidth,
      h = el.offsetHeight;
    return { l: x, r: x + w, t: y, b: y + h, x: x + w / 2, y: y + h / 2 };
  };
  const rounds = roundCount(t),
    find = (r, m) => tree.querySelector(`.t-match[data-r="${r}"][data-m="${m}"]`),
    paths = [];
  const fresh = t.fresh?.key;
  for (let r = 1; r < rounds; r++)
    for (let m = 0; m < t.size >> (r + 1); m++) {
      const target = find(r, m);
      if (!target) continue;
      const faces = target.querySelectorAll('.t-face');
      for (let s = 0; s < 2; s++) {
        const feeder = find(r - 1, 2 * m + s),
          face = faces[s];
        if (!feeder || !face) continue;
        const a = box(feeder),
          b = box(face),
          toRight = a.x < b.x;
        const x1 = toRight ? a.r : a.l,
          x2 = toRight ? b.l : b.r,
          xm = (x1 + x2) / 2,
          key = r - 1 + ':' + (2 * m + s);
        paths.push(
          `<path pathLength="1" class="${t.won[key] != null ? 'lit' : ''}${fresh === key ? ' fresh' : ''}" d="M${x1.toFixed(1)} ${a.y.toFixed(1)}H${xm.toFixed(1)}V${b.y.toFixed(1)}H${x2.toFixed(1)}"/>`
        );
      }
    }
  const final = find(rounds - 1, 0),
    crown = tree.querySelector('.t-crown .t-face');
  if (final && crown) {
    const a = box(final),
      b = box(crown),
      key = rounds - 1 + ':0';
    paths.push(
      `<path pathLength="1" class="${t.won[key] != null ? 'lit' : ''}${fresh === key ? ' fresh' : ''}" d="M${a.x.toFixed(1)} ${a.t.toFixed(1)}V${b.b.toFixed(1)}"/>`
    );
  }
  svg.setAttribute('width', tree.scrollWidth);
  svg.setAttribute('height', tree.scrollHeight);
  svg.innerHTML = paths.join('');
}
// The duelist grid window for the slot being chosen (t.picking).
function pickerMarkup(t, content) {
  const tabs = tierTabs(content, content.watchIds || []);
  if (!tabs.length) return '';
  const tab = tabs.find(x => x.label === t.tab) || tabs[0],
    current = t.slots[t.picking];
  return `<div class="t-picker" role="dialog" aria-label="Choose a duelist"><div class="t-picker-box"><header><h3>Slot ${t.picking + 1}</h3>${current ? '<button type="button" data-cpu="t-empty">Empty this slot</button>' : ''}<button type="button" data-cpu="t-cancel">Cancel</button></header><nav class="cpu-category-tabs t-tabs">${tabs.map(x => `<button type="button" data-cpu="t-tab" data-tab="${esc(x.label)}" class="${x === tab ? 'active' : ''}" aria-pressed="${x === tab}">${esc(x.label)}</button>`).join('')}</nav><div class="t-picker-grid">${tab.entries
    .map(({ id, tier }) => {
      const ch = content.characters[id],
        chosen = current && current.id === id && current.tier === tier;
      return `<button type="button" class="t-pick${chosen ? ' selected' : ''}" data-cpu="t-pick" data-id="${id}" data-tier="${tier}" aria-label="${esc(ch?.name)}"><img loading="lazy" decoding="async" src="assets/${esc(ch?.sprite)}" alt=""><span>${esc(ch?.name)}</span></button>`;
    })
    .join('')}</div></div></div>`;
}
