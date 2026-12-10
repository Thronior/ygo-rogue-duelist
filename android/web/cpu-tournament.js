// Watch CPU duel tournaments (user, 2026-12-10: "add a tournament mode in watch cpu duel ... a 4 people, 8 people, 16
// people, or 32 people bracket. It's single elimination best of 1 duels, it shows the bracket with each empty duelist
// slot and on tap the player gets a grid of duelist (with tabs for different tiers, and UC being it's own tier) ...
// After all slots have been filled a start tournament button ... view every duel ... until 1 deck wins").
// A slot is one CPU deck: {id, tier} (tier = index in content.cpuDecks[id]). Duels are played by cpu-viewer.js on the
// animated duel screen; a draw is played again with a new seed. Kept in memory while Watch CPU duel is open.
export const TOURNAMENT_SIZES = [4, 8, 16, 32];
const DEFAULT_TIERS = ['Tier 1', 'Tier 2', 'Tier 3', 'Endless'];
const UC_TAB = 'Ultimate Collector';
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );

export function newTournament(size) {
  if (!TOURNAMENT_SIZES.includes(size)) throw Error('Choose 4, 8, 16 or 32 duelists.');
  return { size, slots: Array(size).fill(null), won: {}, started: false, picking: null, tab: null, draws: 0 };
}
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
export function champion(t) {
  const last = roundCount(t) - 1,
    side = t.won[last + ':0'];
  return side === 0 || side === 1 ? roundEntries(t, last)[side] : null;
}
export const filled = t => t.slots.every(Boolean);
export function recordResult(t, key, side) {
  if (side !== 0 && side !== 1) throw Error('A tournament duel needs a winner.');
  t.won[key] = side;
}
export function roundName(t, r) {
  const left = t.size >> r;
  return left === 2 ? 'Final' : left === 4 ? 'Semifinals' : left === 8 ? 'Quarterfinals' : `Round of ${left}`;
}

// The picker's tabs: deck labels in tier order (Tier 1, Tier 2, Tier 3, Endless, then any other label), and the
// Ultimate Collector duelists last as their own tier.
export const deckLabel = (record, tier) => record?.label || DEFAULT_TIERS[tier] || 'Deck ' + (tier + 1);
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

function slotMarkup(t, content, entry, { slot = null, state = '' } = {}) {
  const ch = entry && content.characters[entry.id],
    label = entry ? deckLabel(content.cpuDecks[entry.id]?.[entry.tier], entry.tier) : '';
  const inner = entry
    ? `<img loading="lazy" decoding="async" src="assets/${esc(ch?.sprite)}" alt=""><span><strong>${esc(ch?.name || 'CPU')}</strong><small>${esc(ch?.ultimate_collector ? UC_TAB : label)}</small></span>`
    : slot != null
      ? `<b aria-hidden="true">+</b><span><strong>Empty slot</strong></span>`
      : `<span><strong>To be decided</strong></span>`;
  if (slot != null && !t.started)
    return `<button type="button" class="t-slot ${entry ? '' : 'empty'}" data-cpu="t-slot" data-slot="${slot}" aria-label="${entry ? esc(ch?.name) + ', change' : 'Choose a duelist'}">${inner}</button>`;
  return `<div class="t-slot ${entry ? '' : slot != null ? 'empty' : 't-later'} ${state}">${inner}</div>`;
}
export function tournamentMarkup(t, content, { busy = '', advancing = false } = {}) {
  if (!t)
    return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament</h2></header><div class="t-sizes"><p>Choose the bracket size</p>${TOURNAMENT_SIZES.map(n => `<button type="button" data-cpu="t-size" data-size="${n}">${n} duelists</button>`).join('')}<small>Single elimination · best of 1</small></div></section>`;
  const rounds = roundCount(t),
    next = t.started ? nextMatch(t) : null,
    winner = champion(t);
  const columns = Array.from({ length: rounds }, (_, r) => {
    const e = roundEntries(t, r),
      matches = [];
    for (let m = 0; m < e.length / 2; m++) {
      const side = t.won[r + ':' + m],
        current = next && next.r === r && next.m === m;
      matches.push(
        `<div class="t-match${current ? ' current' : ''}">${[0, 1].map(s => slotMarkup(t, content, e[2 * m + s], { slot: r === 0 ? 2 * m + s : null, state: side == null ? '' : side === s ? 'won' : 'lost' })).join('')}</div>`
      );
    }
    return `<div class="t-round"><h3>${roundName(t, r)}</h3><div class="t-matches">${matches.join('')}</div></div>`;
  }).join('');
  const champ = winner
    ? `<div class="t-round t-champion-column"><h3>Champion</h3><div class="t-matches"><div class="t-champion">${slotMarkup(t, content, winner, { state: 'won' })}</div></div></div>`
    : '';
  const actions = !t.started
    ? `<button type="button" data-cpu="t-random" ${filled(t) ? 'disabled' : ''}>Fill empty slots</button><button type="button" class="primary" data-cpu="t-start" ${filled(t) ? '' : 'disabled'}>Start tournament</button>`
    : winner
      ? `<button type="button" class="primary" data-cpu="t-new">New tournament</button>`
      : `${advancing ? '<button type="button" data-cpu="t-stay">Stay on the bracket</button>' : ''}<button type="button" data-cpu="t-skip" ${busy ? 'disabled' : ''}>Skip duel</button><button type="button" class="primary" data-cpu="t-next" ${busy ? 'disabled' : ''}>Watch next duel</button>`;
  const status =
    busy ||
    (advancing && !winner ? 'The next duel starts in a moment…' : '') ||
    t.note ||
    (winner
      ? `${content.characters[winner.id]?.name || 'CPU'} wins the tournament!`
      : t.started
        ? next
          ? `${roundName(t, next.r)}: ${content.characters[next.a.id]?.name} vs ${content.characters[next.b.id]?.name}`
          : ''
        : filled(t)
          ? 'Every slot is filled.'
          : 'Tap a slot to choose a duelist.');
  return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament · ${t.size} duelists</h2>${t.started ? '' : '<button data-cpu="t-new">Change size</button>'}</header><p class="t-status${winner ? ' t-winner-text' : ''}" role="status">${esc(status)}</p><div class="t-actions">${actions}</div><div class="t-bracket t-size-${t.size}">${columns}${champ}</div>${t.picking != null ? pickerMarkup(t, content) : ''}</section>`;
}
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
