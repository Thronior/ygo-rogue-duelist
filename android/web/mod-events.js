// Mod events, menus and screen edits (docs/modding/DESIGN.md step 6). Everything here is code-free data from mods:
//   events.json  {"events": [{"on", "screen", "if", "once", "do": [actions]}], "emotes": [{"text" | "image", "sound"}]}
//   menus.json   {"menus": {"<id>": {"title", "items": [...], "code"}}, "main": [{"label", "art", "subtitle", "menu"}]}
//   ui/layout.json [{"screen", "selector", "hide", "text", "style", "class"}]
// Texts go in with textContent and styles one property at a time, so a mod without code can never run code here. The one
// exception is a menu's "code" (menus/<id>.js), which runs only for mods the player trusted (mod-loader.js).
// Rewards (user 2026-12-09): an action with coins, heal, relic, relic_choice, cards, pack, curse, remove_relic or
// remove_card asks the game's Python for it by reference ('mod-event', mod_events.reward), which reads it from the
// mods' own data. In-duel events (turn_start, lp_below, card_played, monster_destroyed) are decided by the duel's Lua
// (mod_events.duel_lua); its hint becomes a 'mod-event' duel cue and modDuelEvent shows the event's actions here.
// Imported by mobile.js (setupModUI, events, menus) and mod-shop-ui.js.
import { modFiles, modAssetURL, modMenuCodeURL, modIndex, modVariables } from './mod-loader.js';
import { variableValue } from './mod-options.js';
import { registerModEmotes } from './duel-emotes.js';
import { moreHolds, num } from './mod-conditions.js';

// A duel event's index is mod index * MOD_EVENT_STRIDE + the event's number in its mod (mod_events.duel_lua reads it).
const MOD_EVENT_STRIDE = 1000;
// Every third duel of a run is a boss duel.
const BOSS_EVERY = 3;
// Longest texts a mod may show (characters): main-menu label and subtitle, emote, window title, shown text, toast,
// speech bubble.
const MENU_LABEL_MAX = 30;
const MENU_SUBTITLE_MAX = 80;
const EMOTE_TEXT_MAX = 60;
const TITLE_MAX = 60;
const SHOW_TEXT_MAX = 140;
const TOAST_MAX = 200;
const BUBBLE_MAX = 80;
// "once" keys remembered per store; older ones are forgotten.
const ONCE_KEYS_KEPT = 200;
// Longest wait (ms) before an action.
const MAX_ACTION_DELAY_MS = 30000;
// How long a text or picture shows: 1-15 seconds, 4 when the action does not say.
const MIN_SHOW_SECONDS = 1;
const MAX_SHOW_SECONDS = 15;
const DEFAULT_SHOW_SECONDS = 4;
// Escapes mod text for the menu HTML built below.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// Shop and route moments (2026-12-09) come from the game's commands (noteModCommand), the rest from screens and the run.
// "on" values fired by noteModCommand (shop and route moments).
export const MOMENTS = [
  'shop_rerolled',
  'item_bought',
  'relic_bought',
  'pack_bought',
  'single_bought',
  'pack_opened',
  'shop_left',
  'opponent_chosen'
];
// "on" values decided inside the duel by Lua (modDuelEvent shows them).
export const DUEL_ONS = ['turn_start', 'lp_below', 'card_played', 'monster_destroyed'];
// Every "on" value an events.json event may use, except the duel ones above.
export const ONS = [
  'title',
  'screen',
  'run_start',
  'duel_start',
  'duel_won',
  'duel_lost',
  'boss_won',
  'shop',
  'run_won',
  'run_lost',
  ...MOMENTS
];
// Action keys that give something; they are fulfilled by Python (command "mod-event"), never by this module.
export const REWARD_KEYS = [
  'coins',
  'heal',
  'relic',
  'relic_choice',
  'cards',
  'pack',
  'curse',
  'remove_relic',
  'remove_card',
  'random_cards',
  // costs (mod_events._pay): coins, LP, cards the player picks; coins_per_card pays for each card traded
  'pay',
  'pay_lp',
  'trade_cards',
  'coins_per_card',
  // a mod variable (mod-options.js; mod_events.change_vars)
  'var'
];
// "{var:stars}" in a text shows the mod's variable (Dec 11).
const fill = (text, mod) =>
  String(text ?? '').replace(/\{var:([a-z][a-z0-9_]{0,39})\}/g, (_, name) => {
    const value = variableValue(modVariables(mod), game?.run?.(), game?.profile?.(), mod, name);
    return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
  });
// game: the host api from setupModUI. events/duelEvents/menus/layout: the loaded mod data. last: what observe() saw on
// the previous render (screen, run start time, number of finished duels, stage) to find what just changed.
let game = null,
  events = [],
  duelEvents = new Map(),
  menus = new Map(),
  layout = [],
  last = { screen: null, run: null, timeline: 0, stage: null };

// game: {toast, dialog, go, showText, playSound, showBubble, baseMenu, command, showCards, pendingChoices, state, screen}
// Reads every mod's events.json, menus.json and ui/layout.json once the mods are loaded. Returns the counts.
export function setupModUI(api) {
  game = api;
  events = [];
  duelEvents = new Map();
  menus = new Map();
  layout = [];
  // key / ref: the event's place in its own mod's list, as Python reads it (mod_events._find).
  for (const { mod, data } of modFiles('events.json'))
    (data.events || []).forEach((event, index) => {
      if (!event || typeof event !== 'object') return;
      const row = { ...event, mod: mod.id, key: `${mod.id}:${index}`, ref: `event:${mod.id}:${index}` };
      if (DUEL_ONS.includes(event.on)) duelEvents.set(modIndex(mod.id) * MOD_EVENT_STRIDE + index, row);
      else if (ONS.includes(event.on)) events.push(row);
    });
  for (const { mod, data } of modFiles('menus.json')) {
    for (const [id, menu] of Object.entries(data.menus || {}))
      if (!id.startsWith('_')) menus.set(`${mod.id}:${id}`, { ...menu, mod: mod.id });
    // A card opens a menu window ("menu"), or a full-screen page of the mod's code ("page", mod-pages.js).
    for (const entry of data.main || [])
      if (entry.label && (entry.menu || entry.page))
        api.baseMenu.push([
          String(entry.label).slice(0, MENU_LABEL_MAX),
          entry.art || 'mod-menu',
          entry.frame || 'spell',
          String(entry.subtitle || '').slice(0, MENU_SUBTITLE_MAX),
          entry.page ? `mod-page:${mod.id}:${entry.page}` : `mod-menu:${mod.id}:${entry.menu}`
        ]);
  }
  for (const { data } of modFiles('ui/layout.json')) if (Array.isArray(data)) layout.push(...data);
  for (const { mod, data } of modFiles('events.json'))
    registerModEmotes(
      (data.emotes || []).map((emote, i) => ({
        id: `mod:${mod.id}:${i}`,
        text: emote.text ? String(emote.text).slice(0, EMOTE_TEXT_MAX) : '',
        image: emote.image ? modAssetURL(emote.image) || emote.image : '',
        sound: emote.sound ? modAssetURL(emote.sound) || emote.sound : ''
      }))
    );
  return { events: events.length, menus: menus.size, layout: layout.length };
}

// ---- When events fire ------------------------------------------------------------------------------------------------
// Called after every render with the screen and the game state; compares with what it saw last time.
// Detects what changed since the last render and fires the matching events. A duel_won with entry.duel divisible by 3
// is also boss_won (every third duel is a boss).
export function observe(screen, state) {
  if (!game) return;
  applyLayout(screen);
  if (!events.length) return;
  const run = state?.run,
    fired = [];
  // The first look after the game starts only notes where things are: a saved run is not a new run.
  if (last.screen === null && run) {
    last.run = run.started_at;
    last.timeline = (run.timeline || []).length;
    last.stage = run.stage;
  }
  if (screen !== last.screen) {
    if (screen === 'title' && last.screen === null) fired.push('title');
    fired.push('screen');
    if (screen === 'duel') fired.push('duel_start');
    if (screen === 'shop') fired.push('shop');
  }
  if (run) {
    if (run.started_at !== last.run && run.started_at) {
      fired.push('run_start');
      last.timeline = (run.timeline || []).length;
      last.stage = run.stage;
    }
    const timeline = run.timeline || [];
    if (timeline.length > last.timeline) {
      const entry = timeline.at(-1);
      fired.push(entry.won ? 'duel_won' : 'duel_lost');
      if (entry.won && entry.duel % BOSS_EVERY === 0) fired.push('boss_won');
    }
    if (run.stage !== last.stage && (run.stage === 'complete' || run.stage === 'gameover') && last.stage)
      fired.push(run.stage === 'complete' ? 'run_won' : 'run_lost');
    last.run = run.started_at;
    last.timeline = timeline.length;
    last.stage = run.stage;
  }
  last.screen = screen;
  for (const on of fired)
    for (const event of events)
      if (event.on === on && (!event.screen || event.screen === screen) && holds(event, state)) fire(event, run);
}

// Checks an event's "if" conditions (character, opponent, loadout, challenge_level, duel, boss, mode, chance, plus the
// shared ones in mod-conditions.js) against the current state.
function holds(event, state) {
  const conditions = event.if || {},
    run = state?.run || {},
    timeline = run.timeline || [],
    entry = timeline.at(-1);
  const duel =
    event.on.startsWith('duel_w') || event.on === 'duel_lost' || event.on === 'boss_won'
      ? entry?.duel
      : (run.round || 0) + 1;
  // A number condition: {min, max}, a list of allowed values, or one exact value.
  const matchesNumber = (spec, value) =>
    spec && typeof spec === 'object' && !Array.isArray(spec)
      ? (spec.min ?? value) <= value && value <= (spec.max ?? value)
      : Array.isArray(spec)
        ? spec.includes(value)
        : spec === value;
  // A condition value as a list of strings (one value or several).
  const list = value => (Array.isArray(value) ? value.map(String) : [String(value)]);
  if ('character' in conditions && !list(conditions.character).includes(String(run.character))) return false;
  if (
    'opponent' in conditions &&
    !list(conditions.opponent).includes(String(entry && event.on !== 'duel_start' ? entry.opponent : run.opponent))
  )
    return false;
  if ('loadout' in conditions && !matchesNumber(conditions.loadout, run.variant || 0)) return false;
  if ('challenge_level' in conditions && !matchesNumber(conditions.challenge_level, run.challenge_level || 0))
    return false;
  if ('duel' in conditions && !matchesNumber(conditions.duel, duel)) return false;
  if ('boss' in conditions && !!conditions.boss !== (duel % BOSS_EVERY === 0)) return false;
  // "normal", "easy" or a mod mode's id (modes.json, mod_modes.py).
  if ('mode' in conditions && !list(conditions.mode).includes(run.mode || (run.easy ? 'easy' : 'normal'))) return false;
  // relic, card, deck_card, coins, lp, deck_size, easy, loop, counter, achievement, option (mod-conditions.js).
  if (!moreHolds(conditions, state, event.mod)) return false;
  if ('chance' in conditions && Math.random() >= Number(conditions.chance)) return false;
  return true;
}

// Shop and route moments (2026-12-09): mobile.js tells which command ran, with the run before it. The rewards of rules
// at these moments are Python's (mod_events.moment); events here only show things or ask for their own rewards.
// Fires the shop/route moment events for a command that just ran. `before` is the run before the command.
export function noteModCommand(action, value, before, state) {
  if (!game || !events.length || !before) return;
  const fired = [];
  if (action === 'shop-reroll') fired.push('shop_rerolled');
  if (action === 'buy' || action === 'buy-many') {
    const items = (action === 'buy' ? [value] : Array.isArray(value) ? value : [])
      .map(slot => before.shop?.[Number(slot)])
      .filter(Boolean);
    for (const item of items) {
      fired.push('item_bought');
      const kind = { artifact: 'relic_bought', pack: 'pack_bought', single: 'single_bought' }[item.kind];
      if (kind) fired.push(kind);
      if (item.kind === 'pack') fired.push('pack_opened');
    }
  }
  if (action === 'begin' && state?.run?.duel) {
    if (before.stage === 'shop') fired.push('shop_left');
    fired.push('opponent_chosen');
  }
  for (const on of fired)
    for (const event of events) if (event.on === on && holds(event, state)) fire(event, state?.run);
}

// In-duel events: the duel's Lua sent the hint of event `index` (mod index * MOD_EVENT_STRIDE + the event's number in its
// mod, see setupModUI); the cue is shown once. Runs the event's actions without their screen changes ("go").
export function modDuelEvent(index) {
  const event = duelEvents.get(Number(index));
  if (!event || !game) return false;
  run_actions(
    (Array.isArray(event.do) ? event.do : [event.do]).map(action =>
      action && typeof action === 'object' ? { ...action, go: undefined } : action
    ),
    event.mod,
    event.ref
  );
  return true;
}
// Whether any loaded mod has in-duel events.
export const hasDuelEvents = () => duelEvents.size > 0;

// Runs an event; "once" events remember their key (sessionStorage per run, or localStorage forever under
// "ygo-mod-once:ever"; the key names are saved data) so they fire a single time.
function fire(event, run) {
  if (event.once) {
    const scope = event.once === 'run' ? `ygo-mod-once:${run?.started_at || 'none'}` : 'ygo-mod-once:ever',
      store = event.once === 'run' ? sessionStorage : localStorage;
    let seen = [];
    try {
      seen = JSON.parse(store.getItem(scope) || '[]');
    } catch {}
    if (seen.includes(event.key)) return;
    try {
      store.setItem(scope, JSON.stringify([...seen, event.key].slice(-ONCE_KEYS_KEPT)));
    } catch {}
  }
  run_actions(event.do, event.mod, event.ref);
}

// ---- What events and menu buttons do ---------------------------------------------------------------------------------
// ref: where the actions come from ("event:<mod>:<n>" or "menu:<mod>:<menu>:<item>"); rewards are asked for by it.
// Runs a list of actions; each may wait `delay` ms (max 30 s) first.
export function run_actions(actions, mod, ref) {
  (Array.isArray(actions) ? actions : [actions]).forEach((action, index) => {
    if (!action || typeof action !== 'object') return;
    const delay = Math.max(0, Math.min(MAX_ACTION_DELAY_MS, Number(action.delay) || 0)),
      run = () => act(action, mod, ref, index);
    if (delay) setTimeout(run, delay);
    else run();
  });
}
// A mod's file path as its blob: URL, or the path unchanged when no mod has that file.
const asset = path => modAssetURL(path) || path;
// A curse's display name from the game, or the key with spaces.
const CURSE_NAME = key => game.curseName?.(key) || String(key).replace(/_/g, ' ');
// Asks the game's Python for the reward of action `i` of event/menu `ref`, then redraws and shows what came of it.
async function reward(action, ref, index) {
  if (!game.command) return;
  let got, cards;
  if (action.trade_cards && typeof action.trade_cards === 'object') {
    cards = await pickTrade(action);
    if (!cards) return;
  }
  try {
    got = await game.command('mod-event', { ref, action: index, ...(cards ? { cards } : {}) });
  } catch (error) {
    game.toast(
      String(error?.message || error)
        .split('\n')
        .filter(Boolean)
        .at(-1)
        ?.replace(/^ValueError: /, '') || 'This reward could not be given.'
    );
    return;
  }
  game.render?.();
  if (got?.cards?.length) game.showCards?.(got.pack ? 'Pack opened' : 'New cards', got.cards);
  if (got?.curses?.length) game.toast('The next boss duel gets: ' + got.curses.map(CURSE_NAME).join(', '));
  if (got?.relic_choice) game.pendingChoices?.();
  if (got?.traded?.length && !got?.cards?.length)
    game.toast(`Traded ${got.traded.length} card${got.traded.length === 1 ? '' : 's'}.`);
  // A menu still open (a button with "close": false) shows the new values of its variables.
  if (got?.vars && ref.startsWith('menu:')) {
    const id = ref.split(':').slice(1, -1).join(':');
    if (document.querySelector('#modal')?.open && document.querySelector('#modal .mod-menu')?.dataset.menu === id)
      openModMenu(id);
  }
  return got;
}
// The cards a "trade_cards" button takes ({n, up_to, from: [ids], kind, from_deck}; mod_events.trade_allowed checks the
// same): the player picks them from the run's card pool. Resolves to their pool indexes, or null when closed.
function pickTrade(action) {
  const rule = action.trade_cards,
    run = game.run?.(),
    count = Math.max(1, Number(rule.n) || 1);
  if (!run?.pool || !game.cardTile) {
    game.toast('Start a run first.');
    return Promise.resolve(null);
  }
  const deck = new Set(run.selected || []),
    from = Array.isArray(rule.from) && rule.from.length ? new Set(rule.from.map(Number)) : null;
  // 'spell', 'trap' or 'monster' from the card's type text (a trade's "kind" rule).
  const kindOf = id => {
    const type = String(game.card?.(id)?.type || '');
    return /Spell/.test(type) ? 'spell' : /Trap/.test(type) ? 'trap' : 'monster';
  };
  const open = run.pool
    .map((id, i) => ({ id, i }))
    .filter(
      ({ id, i }) =>
        (rule.from_deck || !deck.has(i)) && (!from || from.has(Number(id))) && (!rule.kind || kindOf(id) === rule.kind)
    );
  const what = `${rule.up_to ? 'up to ' : ''}${count} card${count === 1 ? '' : 's'}`;
  if (open.length < (rule.up_to ? 1 : count)) {
    game.toast(
      `You have no${open.length ? 't enough' : ''} cards to trade here${rule.from_deck ? '' : ' (cards in your deck stay)'}.`
    );
    return Promise.resolve(null);
  }
  return new Promise(done => {
    const chosen = new Set();
    let settled = false,
      onClose = null;
    // Settles the trade picker once, whether it was confirmed or the window was closed.
    const finish = result => {
      if (settled) return;
      settled = true;
      document.querySelector('#modal')?.removeEventListener('close', onClose);
      done(result);
    };
    game.dialog(
      String(action.title || 'Trade cards').slice(0, TITLE_MAX),
      `<div class="mod-trade"><p>Pick ${what} to trade${rule.from_deck ? '' : ' (cards in your deck are not offered)'}.</p><div class="cardgrid">${open.map(({ id, i }) => game.cardTile(id, `data-trade-pick="${i}"`)).join('')}</div><button class="primary" type="button" data-trade-confirm disabled>Trade</button></div>`
    );
    const box = document.querySelector('#modal .mod-trade'),
      modal = document.querySelector('#modal');
    if (!box) {
      finish(null);
      return;
    }
    const confirmButton = box.querySelector('[data-trade-confirm]');
    // The confirm button: enabled once enough cards are picked, labelled with the count.
    const update = () => {
      confirmButton.disabled = rule.up_to ? !chosen.size : chosen.size !== count;
      confirmButton.textContent = `Trade ${chosen.size} / ${count}`;
    };
    update();
    box.addEventListener(
      'click',
      e => {
        const tile = e.target.closest('[data-trade-pick]');
        if (tile) {
          e.preventDefault();
          e.stopPropagation();
          const poolIndex = Number(tile.dataset.tradePick);
          if (chosen.has(poolIndex)) chosen.delete(poolIndex);
          else if (chosen.size < count) chosen.add(poolIndex);
          tile.classList.toggle('selected', chosen.has(poolIndex));
          update();
          return;
        }
        if (e.target.closest('[data-trade-confirm]') && !confirmButton.disabled) {
          e.preventDefault();
          e.stopPropagation();
          finish([...chosen]);
          modal?.close?.();
        }
      },
      true
    );
    // The menu button closed the window just before this picker opened in it; that close event comes after, so only a
    // window that is really shut, or shows something else now, cancels the trade.
    onClose = () => {
      if (!modal.open || !box.isConnected) finish(null);
    };
    modal?.addEventListener('close', onClose);
  });
}
// One action: texts, toast, bubble, sound, picture, menu or screen change; anything giving rewards is sent to Python.
function act(action, mod, ref, index) {
  const asked = ref && REWARD_KEYS.some(key => key in action) ? reward(action, ref, index) : null;
  const seconds = Math.max(
    MIN_SHOW_SECONDS,
    Math.min(MAX_SHOW_SECONDS, Number(action.seconds) || DEFAULT_SHOW_SECONDS)
  );
  // Shows the action's text, toast and speech bubble ({var:...} filled in).
  const words = () => {
    if (action.text) game.showText(fill(action.text, mod).slice(0, SHOW_TEXT_MAX), seconds);
    if (action.toast) game.toast(fill(action.toast, mod).slice(0, TOAST_MAX));
    if (action.bubble)
      game.showBubble(fill(action.bubble, mod).slice(0, BUBBLE_MAX), action.side !== 'opponent', seconds);
  };
  // Texts in the same action as a variable change show the new value.
  if (action.var && asked) asked.then(words);
  else words();
  if (action.sound) game.playSound(asset(String(action.sound)), Number(action.volume) || 1);
  if (action.image) showImage(asset(String(action.image)), seconds);
  if (action.menu) openModMenu(String(action.menu).includes(':') ? String(action.menu) : `${mod}:${action.menu}`);
  if (
    action.go &&
    ['title', 'characters', 'collection', 'achievements', 'settings', 'gallery', 'stats'].includes(action.go)
  )
    game.go(action.go);
}
// Shows a mod picture for a few seconds (click removes it).
function showImage(url, seconds) {
  const overlay = document.createElement('div');
  overlay.className = 'mod-image';
  overlay.setAttribute('role', 'img');
  const img = document.createElement('img');
  img.src = url;
  img.alt = '';
  overlay.append(img);
  overlay.addEventListener('click', () => overlay.remove());
  document.body.append(overlay);
  setTimeout(() => overlay.remove(), seconds * 1000);
}

// ---- Menus -----------------------------------------------------------------------------------------------------------
// items: {"text"}, {"title"}, {"image"}, {"button", "do": [actions]}
// Opens a mod menu dialog by "<mod id>:<menu id>"; false if it does not exist.
export function openModMenu(id) {
  const menu = menus.get(id);
  if (!menu) {
    game.toast('This mod menu does not exist.');
    return false;
  }
  const items = (menu.items || [])
    .map((item, i) =>
      item.title
        ? `<h3>${esc(fill(item.title, menu.mod))}</h3>`
        : item.text
          ? `<p>${esc(fill(item.text, menu.mod))}</p>`
          : item.image
            ? `<img class="mod-menu-image" src="${esc(asset(item.image))}" alt="">`
            : item.button
              ? `<button data-mod-menu="${esc(id)}" data-item="${i}">${esc(fill(item.button, menu.mod))}</button>`
              : ''
    )
    .join('');
  game.dialog(fill(menu.title || 'Mod', menu.mod), `<div class="mod-menu" data-menu="${esc(id)}">${items}</div>`);
  if (menu.code) runMenuCode(id, menu);
  return true;
}
// menu.code: a JS module (menus/<id>.js) of a trusted mod. Its default export gets {root, menu, close, actions, asset,
// toast, go} after the menu opens: root is the menu's box, which it may fill with its own buttons and texts.
async function runMenuCode(id, menu) {
  const url = modMenuCodeURL(menu.mod, String(menu.code)),
    root = document.querySelector('#modal .mod-menu');
  if (!url || !root) {
    if (!url) console.warn('Mod menu code missing or not trusted:', id);
    return;
  }
  try {
    const module = await import(url);
    await module.default?.({
      root,
      menu,
      close: () => document.querySelector('#modal')?.close?.(),
      actions: list => run_actions(list, menu.mod),
      asset,
      toast: text => game.toast(String(text).slice(0, TOAST_MAX)),
      go: screen => game.go(screen)
    });
  } catch (error) {
    console.error('Mod menu code', id, error);
    game.toast('The code of this mod menu failed.');
  }
}
document.addEventListener(
  'click',
  e => {
    const button = e.target?.closest?.('[data-mod-menu]');
    if (!button || !game) return;
    const menu = menus.get(button.dataset.modMenu),
      item = menu?.items?.[Number(button.dataset.item)];
    if (!item) return;
    e.preventDefault();
    e.stopPropagation();
    if (item.close !== false && !item.do?.some?.(action => action.menu)) document.querySelector('#modal')?.close?.();
    const [menuMod, ...rest] = button.dataset.modMenu.split(':');
    run_actions(item.do || [], menu.mod, `menu:${menuMod}:${rest.join(':')}:${button.dataset.item}`);
  },
  true
);
// True for the "mod-menu:<mod>:<menu>" action ids put on the main menu buttons.
export const isModMenuAction = action => typeof action === 'string' && action.startsWith('mod-menu:');

// ---- Screen edits ----------------------------------------------------------------------------------------------------
// Screen edits only touch plain property names, and never url(), expression or javascript: values.
const CSS_PROPERTY = /^[a-z-]{2,40}$/;
// Applies the matching ui/layout.json rules to the current screen (hide, text, class, style).
function applyLayout(screen) {
  for (const rule of layout) {
    if (rule.screen && rule.screen !== '*' && rule.screen !== screen) continue;
    let nodes;
    try {
      nodes = document.querySelectorAll(String(rule.selector));
    } catch {
      continue;
    }
    for (const node of nodes) {
      if (rule.hide) node.hidden = true;
      if (typeof rule.text === 'string') node.textContent = rule.text;
      if (rule.class)
        for (const className of String(rule.class).split(/\s+/).filter(Boolean))
          node.classList.add(className.replace(/[^\w-]/g, ''));
      for (const [property, value] of Object.entries(rule.style || {}))
        if (CSS_PROPERTY.test(property) && !/url\(|expression|javascript:/i.test(String(value)))
          node.style.setProperty(property, String(value));
    }
  }
}
