// Used by mobile.js, which draws the panel and handles the data-do="cheat-*" buttons.
// Cheat mode (user, 2026-11-28): the "wieniehutjunior" testing code shows a bold C button next to the Settings icon on
// every screen. It opens this panel, which does to your own run what the developer room tool does to a live room
// (tools/room-admin): coins, run LP, duel LP, cards to hand or deck, relics and curses. No messages or emotes.
// Solo runs, and the host in Tag Duels. The panel is built only when opened, so it costs nothing otherwise.
import { relicImage } from './ui-art.js';
import { curseIconFile } from './experience-ui.js';

const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// [tab id, label]; the ids are also the keys of the table in cheatPanel.
export const CHEAT_TABS = [
  ['run', 'Run'],
  ['duel', 'Duel'],
  ['relics', 'Relics'],
  ['curses', 'Curses'],
  ['cards', 'Cards']
];
// Run LP shown when the run has none.
const START_LP = 8000;
// Card name suggestions: typed letters needed first, and the most shown.
const MIN_QUERY_LENGTH = 2;
const MAX_SUGGESTIONS = 8;
let tab = 'run',
  relicFilter = 'all';

// The mode is switched on by profile.cheat_mode.
export const cheatModeOn = profile => !!profile?.cheat_mode;
// The bold C button beside the Settings icon; it opens the panel (data-do="cheat-panel").
export function cheatButton() {
  return '<button type="button" class="cheat-button" data-do="cheat-panel" aria-label="Cheat mode" title="Cheat mode"><b>C</b></button>';
}

// A number box with -/+ step buttons and a Set button for run field `field` (gold or lp).
const stepper = (field, value, steps) => `<div class="cheat-stepper" data-field="${field}">
 ${steps
   .filter(step => step < 0)
   .map(
     step =>
       `<button type="button" data-do="cheat-step" data-field="${field}" data-step="${step}">${step.toLocaleString('en-US')}</button>`
   )
   .join('')}
 <input type="number" inputmode="numeric" class="cheat-number" data-field="${field}" value="${esc(value)}" aria-label="Value">
 ${steps
   .filter(step => step > 0)
   .map(
     step =>
       `<button type="button" data-do="cheat-step" data-field="${field}" data-step="${step}">+${step.toLocaleString('en-US')}</button>`
   )
   .join('')}
 <button type="button" class="cheat-set" data-do="cheat-set" data-field="${field}">Set</button></div>`;

// Run tab: steppers for the run's coins and run LP.
function runTab(run) {
  return `<section class="cheat-block"><h4>Coins <span class="cheat-now">${esc(run?.gold ?? 0)}</span></h4>${stepper('gold', run?.gold ?? 0, [-100, -10, 10, 100])}</section>
 <section class="cheat-block"><h4>Run LP <span class="cheat-now">${esc(run?.lp ?? START_LP)}</span></h4>${stepper('lp', run?.lp ?? START_LP, [-1000, -100, 100, 1000])}<small class="muted">Your LP between duels. Never below 1.</small></section>`;
}

// The Damage / Heal / Set LP controls for one side; side 0 is the player, 1 the opponent.
function duelSide(side, label, lp) {
  return `<div class="cheat-side"><h4>${label} <span class="cheat-now">${esc(lp ?? '—')} LP</span></h4>
 <input type="number" inputmode="numeric" class="cheat-number" data-side="${side}" value="1000" aria-label="Amount">
 <div class="cheat-row"><button type="button" data-do="cheat-lp" data-side="${side}" data-op="damage">Damage</button><button type="button" data-do="cheat-lp" data-side="${side}" data-op="heal">Heal</button><button type="button" data-do="cheat-lp" data-side="${side}" data-op="set">Set LP</button></div></div>`;
}
// Duel tab: both sides' duel LP and a card picker that adds a card to either hand (needs a running duel).
function duelTab(duel) {
  if (!duel) return '<p class="muted cheat-empty">Start a duel to change Life Points or add cards to a hand.</p>';
  return `<div class="cheat-sides">${duelSide(0, 'You', duel.lp?.[0])}${duelSide(1, 'Opponent', duel.lp?.[1])}</div>
 <section class="cheat-block"><h4>Add to hand</h4>${cardPicker('hand')}
 <div class="cheat-row"><label class="cheat-select">Hand <select class="cheat-hand-side"><option value="0">Yours</option><option value="1">Opponent's</option></select></label><button type="button" data-do="cheat-add-hand">Add to hand</button></div>
 <small class="muted">The card can be used from the next prompt on.</small></section>`;
}

// Relics in three groups (user, 2026-11-29): 'fusion' (content.fusedRelics), 'shadow' (cursed_* id or has parts) and
// 'normal'.
const relicKind = (content, id) =>
  (content.fusedRelics || []).includes(id)
    ? 'fusion'
    : /^cursed_/.test(id) || content.artifactInfo?.[id]?.parts?.length
      ? 'shadow'
      : 'normal';
const RELIC_GROUPS = [
  ['normal', 'Relics'],
  ['shadow', 'Shadow relics'],
  ['fusion', 'Fused relics']
];
// Only relics with artwork are listed; owned ones come first, then by name.
function relicsTab(content, run) {
  const owned = new Set(run?.artifacts || []),
    search = '';
  const ids = Object.keys(content.artifacts || {}).filter(id => content.artifactInfo?.[id]?.art);
  ids.sort((a, b) => owned.has(b) - owned.has(a) || content.artifacts[a][0].localeCompare(content.artifacts[b][0]));
  // One relic tile; `owned` marks a relic the run already has, data-name is what the relic search matches.
  const tile = id => {
    const [name] = content.artifacts[id],
      has = owned.has(id);
    return `<button type="button" class="cheat-tile${has ? ' owned' : ''}" data-do="cheat-relic" data-relic="${esc(id)}" data-name="${esc(name.toLowerCase())}" aria-pressed="${has}" title="${esc(name)}"><img loading="lazy" src="${relicImage(content.artifactInfo[id].art)}" alt=""><span>${esc(name)}</span>${has ? '<b class="cheat-mark" aria-label="Owned">✓</b>' : ''}</button>`;
  };
  return `<div class="cheat-filter"><input type="search" class="cheat-search" data-grid="relics" placeholder="Search relics" value="${esc(search)}" aria-label="Search relics">
 <div class="cheat-chips">${[
   ['all', 'All'],
   ['owned', `Owned · ${owned.size}`]
 ]
   .map(
     ([filter, label]) =>
       `<button type="button" data-do="cheat-relic-filter" data-filter="${filter}" class="${relicFilter === filter ? 'active' : ''}">${esc(label)}</button>`
   )
   .join('')}</div></div>
 <div class="cheat-relics" data-filter="${relicFilter}">${RELIC_GROUPS.map(([kind, label]) => {
   const group = ids.filter(id => relicKind(content, id) === kind);
   return group.length
     ? `<section class="cheat-relic-group" data-kind="${kind}"><h4>${label} <span class="cheat-now">${group.length}</span></h4><div class="cheat-grid">${group.map(tile).join('')}</div></section>`
     : '';
 }).join('')}</div>
 <small class="muted">Tap a relic to add it, tap an owned one to remove it. Sets that complete a fusion fuse as usual.</small>`;
}

// Curses tab: one toggle per curse, pressed for the run's active curses.
function cursesTab(content, run) {
  const active = new Set(run?.curses || []);
  return `<div class="cheat-grid cheat-curses">${Object.entries(content.curses || {})
    .map(
      ([key, [name]]) =>
        `<button type="button" class="cheat-tile${active.has(key) ? ' owned' : ''}" data-do="cheat-curse" data-curse-key="${esc(key)}" aria-pressed="${active.has(key)}" title="${esc(name)}"><span class="curse-icon curse-${esc(key)} cheat-curse-art"><img loading="lazy" src="${curseIconFile(key)}" alt=""></span><span>${esc(name)}</span>${active.has(key) ? '<b class="cheat-mark" aria-label="Active">✓</b>' : ''}</button>`
    )
    .join('')}</div>
 <small class="muted">Curses take effect from the next duel.</small>`;
}

// A name box plus a suggestion list that wireCheatPanel fills; `kind` is 'hand' or 'deck' (where the card goes).
const cardPicker = kind =>
  `<div class="cheat-card-picker"><input type="text" class="cheat-card-name" data-kind="${kind}" placeholder="Card name" autocomplete="off" aria-label="Card name"><div class="cheat-suggest" role="listbox"></div></div>`;
// Cards tab: a card picker that adds 1, 2 or 3 copies to the run's card pool.
function cardsTab(copies = 1) {
  return `<section class="cheat-block"><h4>Add to your cards</h4>${cardPicker('deck')}
 <div class="cheat-row"><span class="cheat-copies" role="radiogroup" aria-label="Copies">${[1, 2, 3].map(count => `<button type="button" data-do="cheat-copies" data-copies="${count}" class="${count === copies ? 'active' : ''}" aria-pressed="${count === copies}">${count}×</button>`).join('')}</span><button type="button" data-do="cheat-add-cards">Add</button></div>
 <small class="muted">Goes to your card pool for the deck editor.</small></section>`;
}

// `tag` is true for a Tag Duel host. The result is markup; the open tab is remembered between redraws.
export function cheatPanel({ content, run, duel, tag = false, copiesNow = 1 }) {
  const body = {
    run: () => runTab(run),
    duel: () => duelTab(duel),
    relics: () => relicsTab(content, run),
    curses: () => cursesTab(content, run),
    cards: () => cardsTab(copiesNow)
  }[tab]();
  return `<div class="cheat-panel"><nav class="cheat-tabs" role="tablist">${CHEAT_TABS.map(([id, label]) => `<button type="button" role="tab" data-do="cheat-tab" data-tab="${id}" aria-selected="${id === tab}" class="${id === tab ? 'active' : ''}">${label}</button>`).join('')}</nav>
 <div class="cheat-body">${body}</div><p class="cheat-foot muted">${tag ? 'Tag Duel: you are the host, changes apply to the team.' : 'Changes apply to this run only.'}</p></div>`;
}

// Switches the panel's tab for its next draw; unknown tab ids are ignored.
export const setCheatTab = id => {
  if (CHEAT_TABS.some(([tabId]) => tabId === id)) tab = id;
};
// A group with nothing left to show (search, or the Owned filter) hides its heading too. Called after each search or
// filter change.
export function syncRelicGroups(root) {
  const owned = root.querySelector('.cheat-relics')?.dataset.filter === 'owned';
  for (const group of root.querySelectorAll('.cheat-relic-group'))
    group.hidden = ![...group.querySelectorAll('.cheat-tile')].some(
      tile => !tile.hidden && (!owned || tile.classList.contains('owned'))
    );
}
// The Relics tab filter: 'owned' or 'all'.
export const setRelicFilter = filter => {
  relicFilter = filter === 'owned' ? 'owned' : 'all';
};

// Search and suggestions run in the open panel only (no re-render): relic search hides tiles, card names suggest up to 8.
// `cardNames()` returns every card name for the suggestions.
export function wireCheatPanel(root, cardNames) {
  root.querySelector('.cheat-search')?.addEventListener('input', e => {
    const query = e.target.value.trim().toLowerCase();
    for (const tile of root.querySelectorAll('.cheat-relics .cheat-tile'))
      tile.hidden = !!query && !tile.dataset.name.includes(query);
    syncRelicGroups(root);
  });
  syncRelicGroups(root);
  for (const input of root.querySelectorAll('.cheat-card-name'))
    input.addEventListener('input', () => {
      const query = input.value.trim().toLowerCase(),
        box = input.nextElementSibling;
      const hits =
        query.length < MIN_QUERY_LENGTH
          ? []
          : cardNames()
              .filter(name => name.toLowerCase().includes(query))
              .sort(
                (a, button) =>
                  a.toLowerCase().indexOf(query) - button.toLowerCase().indexOf(query) || a.length - button.length
              )
              .slice(0, MAX_SUGGESTIONS);
      box.innerHTML = hits
        .map(name => `<button type="button" role="option" data-pick="${esc(name)}">${esc(name)}</button>`)
        .join('');
    });
  root.addEventListener('click', e => {
    const button = e.target.closest('[data-pick]');
    if (!button) return;
    const input = button.parentElement.previousElementSibling;
    input.value = button.dataset.pick;
    button.parentElement.innerHTML = '';
  });
}
