// Watch CPU duel tournaments (user, 2026-12-10: "add a tournament mode in watch cpu duel ... a 4 people, 8 people, 16
// people, or 32 people bracket. It's single elimination best of 1 duels, it shows the bracket with each empty duelist
// slot and on tap the player gets a grid of duelist (with tabs for different tiers, and UC being it's own tier) ...
// After all slots have been filled a start tournament button ... view every duel ... until 1 deck wins").
// A slot is one CPU deck: {id, tier} (tier = index in content.cpuDecks[id]). Duels are played by cpu-viewer.js on the
// animated duel screen; a draw is played again with a new seed. Kept in memory while Watch CPU duel is open.
// Since Dec 12 the tournament settings (gear) choose single or double elimination, best of 1/3/5, starting LP, a turn
// limit and a few extras; see TOURNAMENT_DEFAULTS below.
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

// Tournament settings (user, Dec 12: "Add a settings icon to the tournaments that adds "tournament settings" where the
// players can edit various variable, including making the tournament single or double elimination and how many duels
// are in a match, Life points, a turn limit, etc."). A tournament keeps the settings it was made with in
// tournament.settings; one without them (made before this) plays with the old rules: single elimination, best of 1,
// 8000 LP, no turn limit.
// The extras are ones the engine already takes: the opening hand size (engine.start's draw counts), the duel speed the
// tournament's duels start at, shuffling the bracket at the start, and whether the next duel starts by itself.
export const TOURNAMENT_DEFAULTS = Object.freeze({
  format: 'single',
  bestOf: 1,
  lp: 8000,
  turnLimit: 0,
  hand: 5,
  speed: 0,
  shuffle: false,
  autoNext: true
});
export const BEST_OF = [1, 3, 5],
  LP_STEPS = [1000, 2000, 4000, 6000, 8000, 10000, 16000, 20000, 32000],
  LP_MIN = 100,
  LP_MAX = 1000000;
export const TURN_LIMITS = [0, 10, 20, 30],
  HAND_SIZES = [3, 4, 5, 6, 7];
// 0 keeps the speed the viewer already has; the rest are the playback bar's speeds (watch-duel.js).
export const TOURNAMENT_SPEEDS = [
  [0, 'Keep current'],
  [1400, '0.5×'],
  [700, '1×'],
  [400, '2×'],
  [250, '3×'],
  [60, '10×']
];
// After this many drawn duels in one match a coin toss decides it, so a match of two stall decks always ends.
export const DRAW_LIMIT = 3;
const SETTINGS_KEY = 'ygo-cpu-tournament-settings';
export function cleanSettings(raw) {
  const settings = { ...TOURNAMENT_DEFAULTS };
  if (!raw || typeof raw !== 'object') return settings;
  if (raw.format === 'double') settings.format = 'double';
  if (BEST_OF.includes(Number(raw.bestOf))) settings.bestOf = Number(raw.bestOf);
  const lp = Math.round(Number(raw.lp));
  if (Number.isFinite(lp)) settings.lp = Math.min(LP_MAX, Math.max(LP_MIN, lp));
  if (TURN_LIMITS.includes(Number(raw.turnLimit))) settings.turnLimit = Number(raw.turnLimit);
  if (HAND_SIZES.includes(Number(raw.hand))) settings.hand = Number(raw.hand);
  if (TOURNAMENT_SPEEDS.some(([v]) => v === Number(raw.speed))) settings.speed = Number(raw.speed);
  settings.shuffle = raw.shuffle === true || raw.shuffle === 'true';
  settings.autoNext = !(raw.autoNext === false || raw.autoNext === 'false');
  return settings;
}
export const settingsOf = tournament => tournament?.settings || TOURNAMENT_DEFAULTS;
// Remembered on the device, best effort (private browsing or a full storage just keeps the defaults).
export function loadSettings(store = globalThis.localStorage) {
  try {
    return cleanSettings(JSON.parse(store?.getItem(SETTINGS_KEY) || 'null'));
  } catch {
    return cleanSettings();
  }
}
export function saveSettings(settings, store = globalThis.localStorage) {
  try {
    store?.setItem(SETTINGS_KEY, JSON.stringify(cleanSettings(settings)));
  } catch {}
}
// The settings window's controls ({name: value}); Starting LP "custom" takes the number box.
export function readSettingsForm(values) {
  return cleanSettings({ ...values, lp: values.lp === 'custom' ? values.lpCustom : values.lp });
}

// State: slots (null or {id, tier}), won {'round:match': winning side 0|1}, started, picking (slot being chosen),
// tab (picker tab), draws (replayed draws), plus fresh/note/celebrate set by cpu-viewer.js for animations.
export function newTournament(size, settings) {
  if (!TOURNAMENT_SIZES.includes(size)) throw Error('Choose 4, 8, 16 or 32 duelists.');
  return {
    size,
    slots: Array(size).fill(null),
    won: {},
    started: false,
    picking: null,
    tab: null,
    draws: 0,
    settings: cleanSettings(settings)
  };
}
// Number of rounds: log2 of the size (4 -> 2, 32 -> 5).
export const roundCount = tournament => Math.log2(tournament.size);
// The duelists in round r (0 = the filled slots); a later round holds each match's winner, or null while unplayed.
export function roundEntries(tournament, round) {
  if (round === 0) return tournament.slots;
  const previous = roundEntries(tournament, round - 1),
    winners = [];
  for (let matchIndex = 0; matchIndex < previous.length / 2; matchIndex++) {
    const side = tournament.won[round - 1 + ':' + matchIndex];
    winners.push(side === 0 || side === 1 ? previous[2 * matchIndex + side] : null);
  }
  return winners;
}
const chooseBySide = (tournament, key, first, second) => {
  const side = tournament.won[key];
  return side === 0 ? first : side === 1 ? second : null;
};
// Double elimination: a duelist is out after losing two matches. The winners' bracket is the single-elimination bracket
// above (keys "r:m"). Its losers drop into the losers' bracket (keys "Lj:m"): round 0 pairs the first-round losers,
// each odd round meets the survivors with the losers of winners' round (j+1)/2 (in reverse order, so early rematches
// are rare), each even round pairs the survivors. The grand final ("G0:0") is the winners' bracket champion against the
// losers' bracket champion; if the losers' side wins it, both have lost once, so a bracket reset ("G1:0") decides it.
export const isDouble = tournament => settingsOf(tournament).format === 'double';
export function loserOf(tournament, round, matchIndex) {
  const entries = roundEntries(tournament, round);
  return chooseBySide(tournament, round + ':' + matchIndex, entries[2 * matchIndex + 1], entries[2 * matchIndex]);
}
export const losersRounds = tournament => (isDouble(tournament) ? 2 * (roundCount(tournament) - 1) : 0);
export function losersEntries(tournament, losersRound) {
  if (losersRound === 0)
    return Array.from({ length: tournament.size >> 1 }, (_, matchIndex) => loserOf(tournament, 0, matchIndex));
  const previous = losersEntries(tournament, losersRound - 1),
    survivors = [];
  for (let matchIndex = 0; matchIndex < previous.length / 2; matchIndex++)
    survivors.push(
      chooseBySide(
        tournament,
        'L' + (losersRound - 1) + ':' + matchIndex,
        previous[2 * matchIndex],
        previous[2 * matchIndex + 1]
      )
    );
  if (losersRound % 2 === 0) return survivors;
  const winnersRound = (losersRound + 1) / 2;
  return survivors.flatMap((survivor, matchIndex) => [
    survivor,
    loserOf(tournament, winnersRound, survivors.length - 1 - matchIndex)
  ]);
}
const winnersChampion = tournament => {
  const lastRound = roundCount(tournament) - 1,
    entries = roundEntries(tournament, lastRound);
  return chooseBySide(tournament, lastRound + ':0', entries[0], entries[1]);
};
const losersChampion = tournament => {
  const lastLosersRound = losersRounds(tournament) - 1,
    entries = losersEntries(tournament, lastLosersRound);
  return chooseBySide(tournament, 'L' + lastLosersRound + ':0', entries[0], entries[1]);
};
export const grandFinalEntries = tournament => [winnersChampion(tournament), losersChampion(tournament)];
// Every match in playing order: {stage w/l/g, r (round, losers' round or grand final game), m, key, a, b}. Single
// elimination: round by round. Double: each winners' round, then the losers' rounds it feeds, then the grand final.
export function matchList(tournament) {
  const matches = [],
    addRound = (stage, round, entries, prefix) => {
      for (let matchIndex = 0; matchIndex < entries.length / 2; matchIndex++)
        matches.push({
          stage,
          r: round,
          m: matchIndex,
          key: prefix + round + ':' + matchIndex,
          a: entries[2 * matchIndex],
          b: entries[2 * matchIndex + 1]
        });
    };
  const losersRoundCount = losersRounds(tournament);
  for (let round = 0; round < roundCount(tournament); round++) {
    addRound('w', round, roundEntries(tournament, round), '');
    if (losersRoundCount)
      for (const losersRound of round === 0 ? [0] : [2 * round - 1, 2 * round])
        if (losersRound < losersRoundCount) addRound('l', losersRound, losersEntries(tournament, losersRound), 'L');
  }
  if (losersRoundCount) {
    const finalists = grandFinalEntries(tournament);
    addRound('g', 0, finalists, 'G');
    if (tournament.won['G0:0'] === 1) addRound('g', 1, finalists, 'G');
  }
  return matches;
}
// The next match to play: the first in order with both duelists known and no winner yet. game: its duel number.
export function nextMatch(tournament) {
  const match = matchList(tournament).find(
    candidate => tournament.won[candidate.key] == null && candidate.a && candidate.b
  );
  if (!match) return null;
  const score = tournament.score?.[match.key] || [0, 0];
  return { ...match, game: score[0] + score[1] + (tournament.drawn?.[match.key] || 0) + 1 };
}
// The winner of the final, or null.
export function champion(tournament) {
  if (!isDouble(tournament)) return winnersChampion(tournament);
  const finalists = grandFinalEntries(tournament),
    firstGameSide = tournament.won['G0:0'];
  return firstGameSide === 0
    ? finalists[0]
    : firstGameSide === 1
      ? chooseBySide(tournament, 'G1:0', finalists[0], finalists[1])
      : null;
}
// Every slot has a duelist.
export const filled = tournament => tournament.slots.every(Boolean);
// The first empty slot after `after`, going round (Araw, Discord Dec 11: on a phone the right half of a 16 or 32
// bracket starts off screen, so slots filled by hand left some empty there and Start stayed greyed out).
export function nextEmptySlot(tournament, after = -1) {
  for (let i = 1; i <= tournament.size; i++) {
    const slot = (after + i) % tournament.size;
    if (!tournament.slots[slot]) return slot;
  }
  return null;
}
const emptyCount = tournament => tournament.slots.filter(slot => !slot).length;
// Stores which side (0 = first duelist, 1 = second) won the match `key`.
export function recordResult(tournament, key, side) {
  if (side !== 0 && side !== 1) throw Error('A tournament duel needs a winner.');
  tournament.won[key] = side;
}
// Final / Semifinals / Quarterfinals / Round of N.
export function roundName(tournament, round) {
  const remaining = tournament.size >> round;
  return remaining === 2
    ? 'Final'
    : remaining === 4
      ? 'Semifinals'
      : remaining === 8
        ? 'Quarterfinals'
        : `Round of ${remaining}`;
}
export function matchName(tournament, match) {
  if (match.stage === 'l')
    return match.r === losersRounds(tournament) - 1 ? "Losers' final" : `Losers' round ${match.r + 1}`;
  if (match.stage === 'g') return match.r ? 'Bracket reset' : 'Grand final';
  return isDouble(tournament) && match.r === roundCount(tournament) - 1
    ? "Winners' final"
    : roundName(tournament, match.r);
}
export const winsNeeded = tournament => Math.ceil(settingsOf(tournament).bestOf / 2);
// One duel of a match: side 0 or 1 won it, 2 = a draw. The first to win a majority of the best-of duels wins the match.
// A drawn duel counts for neither and another duel is played; after DRAW_LIMIT draws in one match a coin toss decides.
// Returns {winner (the match winner, or null while it goes on), coin}.
export function recordDuel(tournament, key, side, random = Math.random) {
  if (side === 0 || side === 1) {
    const score = ((tournament.score ??= {})[key] ??= [0, 0]);
    score[side]++;
    if (score[side] < winsNeeded(tournament)) return { winner: null };
    recordResult(tournament, key, side);
    return { winner: side };
  }
  const drawn = (tournament.drawn ??= {});
  drawn[key] = (drawn[key] || 0) + 1;
  if (drawn[key] < DRAW_LIMIT) return { winner: null };
  const winner = random() < 0.5 ? 0 : 1;
  recordResult(tournament, key, winner);
  return { winner, coin: true };
}
// The turn limit (Off, 10, 20 or 30; turns count both duelists, like the duel screen's TURN counter): once a duel would
// go past turn N it stops, the duelist with more LP wins, and equal LP is a draw (which the match handles as above).
export function turnLimitResult(state, limit) {
  if (!limit || !state || state.finished || !(state.turn > limit)) return null;
  const [firstLp, secondLp] = state.lp || [0, 0];
  return { player: firstLp > secondLp ? 0 : secondLp > firstLp ? 1 : 2, turnLimit: true };
}
// "Shuffle the bracket at the start": the filled slots in a random order.
export function shuffleSlots(tournament, random = Math.random) {
  for (let i = tournament.slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [tournament.slots[i], tournament.slots[j]] = [tournament.slots[j], tournament.slots[i]];
  }
}
// Engine answers one duel may take before playOutDuel gives up on it.
const MAX_DUEL_STEPS = 8000;
// One duel played out at once with the tournament's rules (Skip, tests). engine: an initialised MobileDuel;
// main/extra: both sides' card lists. Returns the engine's finished result, a turn-limit result, or null (no result in
// MAX_DUEL_STEPS steps, or alive() turned false while it yielded).
export async function playOutDuel(engine, main, extra, seed, rules, { passives = '', alive = () => true } = {}) {
  let state = engine.start(
    main[0],
    main[1],
    rules.lp,
    rules.lp,
    rules.hand,
    seed,
    extra[0] || [],
    extra[1] || [],
    passives,
    rules.hand
  );
  for (let step = 0; !state.finished && engine.pending && step < MAX_DUEL_STEPS; step++) {
    state = engine.respond(engine.auto(engine.pending));
    if (Array.isArray(engine.visuals)) engine.visuals.length = 0;
    const limit = turnLimitResult(state, rules.turnLimit);
    if (limit) return limit;
    // Every 40 steps it gives the page a moment, so the screen stays responsive.
    if (step % 40 === 39) {
      await new Promise(resolve => setTimeout(resolve, 0));
      if (!alive()) return null;
    }
  }
  return state.finished || null;
}

// The picker's tabs: deck labels in tier order (Tier 1, Tier 2, Tier 3, Endless, then any other label), and the
// Ultimate Collector duelists last as their own tier.
export const deckLabel = (record, tier) => record?.label || DEFAULT_TIERS[tier] || 'Deck ' + (tier + 1);
// -> [{label, entries: [{id, tier}]}]; decks without any cards are left out.
export function tierTabs(content, ids) {
  const tabs = new Map(),
    collectorEntries = [];
  for (const id of ids) {
    const decks = content.cpuDecks[id] || [];
    if (content.characters[id]?.ultimate_collector) {
      decks.forEach((record, tier) => record?.main?.length && collectorEntries.push({ id, tier }));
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
  const tabOrder = label => {
    const index = DEFAULT_TIERS.indexOf(label);
    return index < 0 ? DEFAULT_TIERS.length : index;
  };
  const sortedTabs = [...tabs.entries()]
    .sort((a, b) => tabOrder(a[0]) - tabOrder(b[0]) || a[0].localeCompare(b[0]))
    .map(([label, entries]) => ({ label, entries }));
  if (collectorEntries.length) sortedTabs.push({ label: UC_TAB, entries: collectorEntries });
  return sortedTabs;
}
// Fills the empty slots with random decks from every tab (no deck twice while enough remain).
export function fillRandom(tournament, content, ids, random = Math.random) {
  const allEntries = tierTabs(content, ids).flatMap(tab => tab.entries),
    usedKeys = new Set(tournament.slots.filter(Boolean).map(slot => slot.id + ':' + slot.tier));
  let pool = allEntries.filter(entry => !usedKeys.has(entry.id + ':' + entry.tier));
  tournament.slots = tournament.slots.map(slot => {
    if (slot) return slot;
    if (!pool.length) pool = [...allEntries];
    return pool.splice(Math.floor(random() * pool.length), 1)[0];
  });
}

// One duelist as a portrait only (user, Dec 10: "don't add the names to the brackets, just portrait images"); the name
// and deck are its hover text. fx: won/lost plus the fresh-result animations (arrive, fall).
function faceMarkup(tournament, content, entry, { slot = null, fx = '' } = {}) {
  const character = entry && content.characters[entry.id],
    label = entry
      ? character?.ultimate_collector
        ? UC_TAB
        : deckLabel(content.cpuDecks[entry.id]?.[entry.tier], entry.tier)
      : '';
  const name = entry ? `${character?.name || 'CPU'} · ${label}` : '',
    portrait = entry ? `<img loading="lazy" decoding="async" src="assets/${esc(character?.sprite)}" alt="">` : '';
  if (slot != null && !tournament.started)
    return `<button type="button" class="t-face${entry ? '' : ' empty'}" data-cpu="t-slot" data-slot="${slot}" ${entry ? `title="${esc(name)}" ` : ''}aria-label="${esc(entry ? name : 'Choose a duelist')}">${portrait || '<b aria-hidden="true">+</b>'}</button>`;
  return `<div class="t-face${entry ? '' : ' later'} ${fx}" ${entry ? `title="${esc(name)}" role="img" aria-label="${esc(name)}"` : 'aria-label="To be decided"'}>${portrait || '<b aria-hidden="true">?</b>'}</div>`;
}
// The gear (mobile.js navigationIcons.settings, copied so this file keeps its imports) opens the settings window.
const GEAR =
  '<path d="m9 3 .6-2h4.8l.6 2 1.6.9 2-.5 2.4 4.2-1.4 1.5v1.8l1.4 1.5-2.4 4.2-2-.5-1.6.9-.6 2H9l-.6-2-1.6-.9-2 .5-2.4-4.2 1.4-1.5V9.1L2.4 7.6l2.4-4.2 2 .5Z" transform="translate(0 2)"/><circle cx="12" cy="12" r="3.3"/>';
const gearButton = `<button type="button" class="navigation-icon-button t-gear" data-cpu="t-settings" aria-label="Tournament settings" title="Tournament settings"><svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${GEAR}</svg></button>`;
// The rules line under the header; each part is its own element so the screen translation finds it.
export function rulesMarkup(settings) {
  const parts = [
    settings.format === 'double' ? 'Double elimination' : 'Single elimination',
    `Best of ${settings.bestOf}`,
    `Starting LP: ${settings.lp}`
  ];
  if (settings.turnLimit) parts.push(`Turn limit: ${settings.turnLimit}`);
  if (settings.hand !== 5) parts.push(`Opening hand: ${settings.hand}`);
  return `<p class="t-rules">${parts.map(part => `<i>${esc(part)}</i>`).join(' · ')}</p>`;
}
// The "Tournament settings" window (opened with the game's dialog()). locked: the tournament has started, so the
// controls are shown greyed out with its own settings.
export function settingsMarkup(settings, locked = false) {
  const disabledAttribute = locked ? ' disabled' : '',
    customLp = !LP_STEPS.includes(settings.lp);
  const row = (label, control, help = '', tag = 'label') =>
    `<${tag} class="set-row"><span class="set-text"><b>${label}</b>${help ? `<small>${help}</small>` : ''}</span>${control}</${tag}>`;
  const select = (name, label, options, value) =>
    `<select data-tset="${name}" aria-label="${label}"${disabledAttribute}>${options.map(([optionValue, optionText]) => `<option value="${optionValue}"${String(optionValue) === String(value) ? ' selected' : ''}>${esc(optionText)}</option>`).join('')}</select>`;
  const toggle = (name, label, on) =>
    `<input type="checkbox" class="switch" data-tset="${name}" aria-label="${label}"${on ? ' checked' : ''}${disabledAttribute}>`;
  return (
    `<div class="t-settings${locked ? ' locked' : ''}"><p class="t-settings-note">${locked ? "This tournament has started, so its settings can't change. Start a new tournament to change them." : 'Settings apply to the next tournament and are remembered on this device.'}</p>` +
    row(
      'Format',
      select(
        'format',
        'Format',
        [
          ['single', 'Single elimination'],
          ['double', 'Double elimination']
        ],
        settings.format
      ),
      'Double elimination: a duelist is out after losing two matches.'
    ) +
    row(
      'Match length',
      select(
        'bestOf',
        'Match length',
        BEST_OF.map(count => [count, `Best of ${count}`]),
        settings.bestOf
      ),
      'A drawn duel counts for neither duelist. After 3 draws in one match, a coin toss decides it.'
    ) +
    row(
      'Starting LP',
      `<span class="t-set-lp">${select('lp', 'Starting LP', [...LP_STEPS.map(count => [count, String(count)]), ['custom', 'Custom']], customLp ? 'custom' : settings.lp)}<input type="number" data-tset="lpCustom" aria-label="Custom" min="${LP_MIN}" max="${LP_MAX}" step="100" value="${settings.lp}"${customLp ? '' : ' hidden'}${disabledAttribute}></span>`,
      '',
      'div'
    ) +
    row(
      'Turn limit',
      select(
        'turnLimit',
        'Turn limit',
        TURN_LIMITS.map(count => [count, count ? `After turn ${count}` : 'Off']),
        settings.turnLimit
      ),
      'Turns count both duelists. At the limit, more LP wins; equal LP is a draw.'
    ) +
    row(
      'Opening hand',
      select(
        'hand',
        'Opening hand',
        HAND_SIZES.map(count => [count, `${count} cards`]),
        settings.hand
      )
    ) +
    row(
      'Duel speed',
      select('speed', 'Duel speed', TOURNAMENT_SPEEDS, settings.speed),
      'The playback speed the tournament starts at.'
    ) +
    row('Shuffle the bracket at the start', toggle('shuffle', 'Shuffle the bracket at the start', settings.shuffle)) +
    row('Start the next duel by itself', toggle('autoNext', 'Start the next duel by itself', settings.autoNext)) +
    '</div>'
  );
}
// Two-sided bracket (user, Dec 10: "use a two sided bracket image rather than all on one side (center if finals)"):
// the first half of every round on the left, the second half mirrored on the right, the Final and the champion in the
// middle. drawBracketLines joins them. Double elimination adds the grand final above the winners' final and the losers'
// bracket as a row of plain columns under the tree (no lines: cheap, and it reads left to right).
export function tournamentMarkup(
  tournament,
  content,
  { busy = '', advancing = false, intro = null, settings = null } = {}
) {
  if (!tournament)
    return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament</h2>${gearButton}</header><div class="t-sizes"><p>Choose the bracket size</p>${TOURNAMENT_SIZES.map(n => `<button type="button" data-cpu="t-size" data-size="${n}">${n} duelists</button>`).join('')}${rulesMarkup(settings || TOURNAMENT_DEFAULTS)}</div></section>`;
  const rules = settingsOf(tournament),
    rounds = roundCount(tournament),
    losersRoundCount = losersRounds(tournament),
    next = tournament.started && !intro ? nextMatch(tournament) : null,
    winner = champion(tournament),
    fresh = tournament.fresh;
  const [freshRound, freshMatch] = fresh ? fresh.key.split(':').map(Number) : [-1, -1];
  // Animation classes of one face: won/lost, the newest result (fresh-won or fall) and its winner arriving in the next
  // round.
  const faceEffects = (round, matchIndex, faceSide, entry) => {
    if (!entry) return '';
    const side = tournament.won[round + ':' + matchIndex];
    let classes = side == null ? '' : side === faceSide ? 'won' : 'lost';
    if (round === freshRound && matchIndex === freshMatch) classes += side === faceSide ? ' fresh-won' : ' fall';
    if (round === freshRound + 1 && matchIndex === freshMatch >> 1 && faceSide === (freshMatch & 1))
      classes += ' arrive';
    return classes;
  };
  // Best of 3 or 5: the match's duel score on its corner once a duel has been played.
  const score = key => {
    const duelScore = tournament.score?.[key];
    return rules.bestOf > 1 && duelScore && (duelScore[0] || duelScore[1])
      ? `<i class="t-score">${duelScore[0]}–${duelScore[1]}</i>`
      : '';
  };
  // One match box of round r; place 'l' or 'r' is the bracket half, 'c' the Final in the middle. Round 0 faces are the
  // slots.
  const match = (round, matchIndex, place) => {
    const entries = roundEntries(tournament, round),
      key = round + ':' + matchIndex,
      current = next?.key === key;
    const faces = [0, 1].map(side =>
      faceMarkup(tournament, content, entries[2 * matchIndex + side], {
        slot: round === 0 ? 2 * matchIndex + side : null,
        fx: faceEffects(round, matchIndex, side, entries[2 * matchIndex + side])
      })
    );
    return `<div class="t-match${current ? ' current' : ''}${place === 'c' ? ' t-final' : ''}" data-r="${round}" data-m="${matchIndex}">${place === 'c' ? faces.join('<b class="t-vs" aria-hidden="true">VS</b>') : faces.join('')}${score(key)}</div>`;
  };
  // A losers' bracket or grand final match.
  const plain = (key, first, second, cls = '') => {
    const side = tournament.won[key],
      face = (entry, faceSide) =>
        faceMarkup(tournament, content, entry, {
          fx:
            entry && side != null
              ? (side === faceSide ? 'won' : 'lost') +
                (fresh?.key === key ? (side === faceSide ? ' fresh-won' : ' fall') : '')
              : ''
        });
    return `<div class="t-match${next?.key === key ? ' current' : ''}${cls}" data-key="${key}">${cls ? face(first, 0) + '<b class="t-vs" aria-hidden="true">VS</b>' + face(second, 1) : face(first, 0) + face(second, 1)}${score(key)}</div>`;
  };
  // One round's column on one half: the left holds the round's first half of matches, the right the second half.
  const column = (round, place) => {
    const matchCount = tournament.size >> (round + 1),
      half = matchCount / 2,
      matchIndexes = place === 'l' ? [...Array(half).keys()] : [...Array(half).keys()].map(index => index + half);
    return `<div class="t-col" data-place="${place}"><h3>${roundName(tournament, round)}</h3><div class="t-matches">${matchIndexes.map(matchIndex => match(round, matchIndex, place)).join('')}</div></div>`;
  };
  const left = Array.from({ length: rounds - 1 }, (_, round) => column(round, 'l')).join(''),
    right = Array.from({ length: rounds - 1 }, (_, round) => column(rounds - 2 - round, 'r')).join('');
  const crown = `<div class="t-crown${winner ? ' has-champion' : ''}"><small>Champion</small>${faceMarkup(tournament, content, winner, { fx: winner ? 'won' + (fresh ? ' arrive' : '') : '' })}</div>`;
  let grand = '';
  if (losersRoundCount) {
    const finalists = grandFinalEntries(tournament);
    grand = `${tournament.won['G0:0'] === 1 ? `<h3>Bracket reset</h3>${plain('G1:0', finalists[0], finalists[1], ' t-final t-gf t-reset')}` : ''}<h3>Grand final</h3>${plain('G0:0', finalists[0], finalists[1], ' t-final t-gf')}`;
  }
  const center = `<div class="t-col t-center"><div class="t-matches">${crown}${grand}<h3>${losersRoundCount ? "Winners' final" : 'Final'}</h3>${match(rounds - 1, 0, 'c')}</div></div>`;
  const losers = losersRoundCount
    ? `<div class="t-losers"><h3 class="t-losers-title">Losers' bracket</h3><div class="t-lcols">${Array.from(
        { length: losersRoundCount },
        (_, losersRound) => {
          const entries = losersEntries(tournament, losersRound);
          return `<div class="t-col"><h3>${matchName(tournament, { stage: 'l', r: losersRound })}</h3><div class="t-matches">${Array.from({ length: entries.length / 2 }, (_, matchIndex) => plain('L' + losersRound + ':' + matchIndex, entries[2 * matchIndex], entries[2 * matchIndex + 1])).join('')}</div></div>`;
        }
      ).join('')}</div></div>`
    : '';
  const actions = !tournament.started
    ? `<button type="button" data-cpu="t-random" ${filled(tournament) ? 'disabled' : ''}>Fill empty slots</button><button type="button" class="primary" data-cpu="t-start" ${filled(tournament) ? '' : 'disabled'}>Start tournament</button>`
    : winner
      ? `<button type="button" data-cpu="t-celebrate">Champion</button><button type="button" class="primary" data-cpu="t-new">New tournament</button>`
      : `${advancing ? '<button type="button" data-cpu="t-stay">Stay on the bracket</button>' : ''}<button type="button" data-cpu="t-skip" ${busy || intro ? 'disabled' : ''}>${rules.bestOf > 1 ? 'Skip match' : 'Skip duel'}</button><button type="button" class="primary" data-cpu="t-next" ${busy || intro ? 'disabled' : ''}>Watch next duel</button>`;
  const name = entry => content.characters[entry.id]?.name || 'CPU';
  const status =
    busy ||
    (advancing && !winner ? 'The next duel starts in a moment…' : '') ||
    tournament.note ||
    (winner
      ? `${name(winner)} wins the tournament!`
      : tournament.started
        ? next
          ? `${matchName(tournament, next)}: ${name(next.a)} vs ${name(next.b)}`
          : ''
        : filled(tournament)
          ? 'Every slot is filled.'
          : emptyCount(tournament) < tournament.size
            ? `${emptyCount(tournament)} of ${tournament.size} slots still empty. Tap one to choose a duelist.`
            : 'Tap a slot to choose a duelist.');
  const nextScore =
    next && rules.bestOf > 1 && !busy && !tournament.note && !advancing
      ? ` <b class="t-status-score">${(tournament.score?.[next.key] || [0, 0]).join('–')}</b>`
      : '';
  return `<section class="page cpu-tournament"><header><button data-cpu="t-close">Back</button><h2>Tournament · ${tournament.size} duelists</h2>${tournament.started ? '' : '<button data-cpu="t-new">Change size</button>'}${gearButton}</header>${rulesMarkup(rules)}<p class="t-status${winner ? ' t-winner-text' : ''}" role="status">${esc(status)}${nextScore}</p><div class="t-actions">${actions}</div><div class="t-bracket t-size-${tournament.size}${losersRoundCount ? ' t-double' : ''}"><div class="t-tree"><svg class="t-lines" aria-hidden="true"></svg>${left}${center}${right}</div>${losers}</div>${tournament.picking != null ? pickerMarkup(tournament, content) : ''}${intro ? introMarkup(tournament, content, intro) : ''}${winner && tournament.celebrate ? championMarkup(tournament, content, winner) : ''}</section>`;
}
// Before each duel (user, Dec 10: "add an animation each time a duel starts"): the two portraits rush in, VS slams.
// A best-of match names the duel too.
function introMarkup(tournament, content, match) {
  const side = (entry, sideClass) => {
    const character = content.characters[entry.id];
    return `<div class="t-intro-side ${sideClass}"><img src="assets/${esc(character?.sprite)}" alt=""><strong>${esc(character?.name || 'CPU')}</strong></div>`;
  };
  const title = matchName(tournament, match),
    game = settingsOf(tournament).bestOf > 1 && match.game ? `<b> · </b><b>${esc(`Duel ${match.game}`)}</b>` : '';
  return `<div class="t-intro" role="status" aria-label="${esc(title)}"><div class="t-intro-flash"></div>${side(match.a, 'a')}<b class="t-intro-vs">VS</b>${side(match.b, 'b')}<p class="t-intro-round"><b>${esc(title)}</b>${game}</p></div>`;
}
// The champion screen (user, Dec 10: "add a champion screen and animation"): turning rays, sparks, the portrait rising.
// Sparks around the champion, spread evenly round the circle.
const SPARK_COUNT = 14;
function championMarkup(tournament, content, winner) {
  const character = content.characters[winner.id],
    label = character?.ultimate_collector ? UC_TAB : deckLabel(content.cpuDecks[winner.id]?.[winner.tier], winner.tier);
  const sparks = Array.from(
    { length: SPARK_COUNT },
    (_, i) => `<i style="--a:${(i * 360) / SPARK_COUNT}deg;--d:${(i % 5) * 0.13}s"></i>`
  ).join('');
  return `<div class="t-champion-screen${tournament.celebrate === 'again' ? ' again' : ''}" role="dialog" aria-label="Tournament champion"><div class="t-rays"></div><div class="t-sparks">${sparks}</div><div class="t-champ-card"><small>Tournament Champion</small><div class="t-champ-portrait"><img src="assets/${esc(character?.sprite)}" alt=""></div><h2>${esc(character?.name || 'CPU')}</h2><p>${esc(label)} · ${tournament.size} duelists</p><div class="t-champ-buttons"><button type="button" data-cpu="t-view">View bracket</button><button type="button" class="primary" data-cpu="t-new">New tournament</button></div></div></div>`;
}
// The bracket lines: each match joins the slot its winner moves to; lines of decided matches are lit, and the line
// of the newest result draws itself. Measured once per render and on resize (cheap: one rect per match).
// Layout offsets, not screen rects: they ignore the arrive/fall animations' transforms and the UI Scale zoom.
export function drawBracketLines(tree, tournament) {
  const svg = tree?.querySelector('.t-lines');
  if (!svg || !tournament) return;
  // Layout box of `el` inside the tree (summed offsets, so transforms and zoom don't count): edges and centre.
  const box = el => {
    let x = 0,
      y = 0;
    for (let node = el; node && node !== tree; node = node.offsetParent) {
      x += node.offsetLeft;
      y += node.offsetTop;
    }
    const width = el.offsetWidth,
      height = el.offsetHeight;
    return { l: x, r: x + width, t: y, b: y + height, x: x + width / 2, y: y + height / 2 };
  };
  const rounds = roundCount(tournament),
    find = (r, m) => tree.querySelector(`.t-match[data-r="${r}"][data-m="${m}"]`),
    paths = [];
  const fresh = tournament.fresh?.key;
  for (let round = 1; round < rounds; round++)
    for (let matchIndex = 0; matchIndex < tournament.size >> (round + 1); matchIndex++) {
      const target = find(round, matchIndex);
      if (!target) continue;
      const faces = target.querySelectorAll('.t-face');
      for (let side = 0; side < 2; side++) {
        const feeder = find(round - 1, 2 * matchIndex + side),
          face = faces[side];
        if (!feeder || !face) continue;
        const feederBox = box(feeder),
          faceBox = box(face),
          toRight = feederBox.x < faceBox.x;
        const x1 = toRight ? feederBox.r : feederBox.l,
          x2 = toRight ? faceBox.l : faceBox.r,
          midX = (x1 + x2) / 2,
          key = round - 1 + ':' + (2 * matchIndex + side);
        paths.push(
          `<path pathLength="1" class="${tournament.won[key] != null ? 'lit' : ''}${fresh === key ? ' fresh' : ''}" d="M${x1.toFixed(1)} ${feederBox.y.toFixed(1)}H${midX.toFixed(1)}V${faceBox.y.toFixed(1)}H${x2.toFixed(1)}"/>`
        );
      }
    }
  // Up the centre: the Final to the champion; in double elimination the winners' final to the grand final, then the
  // grand final (or its bracket reset, drawn above it) to the champion.
  const final = find(rounds - 1, 0),
    crown = tree.querySelector('.t-crown .t-face'),
    grandFinals = tree.querySelectorAll('.t-gf');
  const up = (from, to, lit, key) => {
    if (!from || !to) return;
    const fromBox = box(from),
      toBox = box(to);
    paths.push(
      `<path pathLength="1" class="${lit ? 'lit' : ''}${fresh === key ? ' fresh' : ''}" d="M${fromBox.x.toFixed(1)} ${fromBox.t.toFixed(1)}V${toBox.b.toFixed(1)}"/>`
    );
  };
  const key = rounds - 1 + ':0';
  if (grandFinals.length) {
    up(final, grandFinals[grandFinals.length - 1], tournament.won[key] != null, key);
    up(grandFinals[0], crown, !!champion(tournament), grandFinals.length > 1 ? 'G1:0' : 'G0:0');
  } else up(final, crown, tournament.won[key] != null, key);
  svg.setAttribute('width', tree.scrollWidth);
  svg.setAttribute('height', tree.scrollHeight);
  svg.innerHTML = paths.join('');
}
// The duelist grid window for the slot being chosen (tournament.picking).
function pickerMarkup(tournament, content) {
  const tabs = tierTabs(content, content.watchIds || []);
  if (!tabs.length) return '';
  const tab = tabs.find(candidate => candidate.label === tournament.tab) || tabs[0],
    current = tournament.slots[tournament.picking];
  return `<div class="t-picker" role="dialog" aria-label="Choose a duelist"><div class="t-picker-box"><header><h3>Slot ${tournament.picking + 1}</h3>${current ? '<button type="button" data-cpu="t-empty">Empty this slot</button>' : ''}<button type="button" data-cpu="t-cancel">Cancel</button></header><nav class="cpu-category-tabs t-tabs">${tabs.map(candidate => `<button type="button" data-cpu="t-tab" data-tab="${esc(candidate.label)}" class="${candidate === tab ? 'active' : ''}" aria-pressed="${candidate === tab}">${esc(candidate.label)}</button>`).join('')}</nav><div class="t-picker-grid">${tab.entries
    .map(({ id, tier }) => {
      const character = content.characters[id],
        chosen = current && current.id === id && current.tier === tier;
      return `<button type="button" class="t-pick${chosen ? ' selected' : ''}" data-cpu="t-pick" data-id="${id}" data-tier="${tier}" aria-label="${esc(character?.name)}"><img loading="lazy" decoding="async" src="assets/${esc(character?.sprite)}" alt=""><span>${esc(character?.name)}</span></button>`;
    })
    .join('')}</div></div></div>`;
}
