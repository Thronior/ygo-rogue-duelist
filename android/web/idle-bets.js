// Sections, in file order (search the "// ----" markers inside DuelBets):
//   DuelBets: constructor, saving (save), screen (render, showTip, guide, layout), upgrades button (toggleShop), Destiny
//     Duel bar (askDestiny), prestige and skill tree (prestige, skPanZoom), characters (charSheet), shop (renderShop),
//     cheer bar (cheerTap), money (gain, paintTotal), effects (fx), the clock (loop, step), input (action), settings,
//     cloud save, update notes, deck stats, reset / exit / destroy.
//   Replay (plays one recorded duel), PlayScreen and DestinyDuel (Destiny Duels), BoardView (the duel board drawing),
//   Board (one numbered board), Standings and Bracket (a nine-CPU round robin).
// Save data: localStorage M.SAVE_KEY (idle-bets-model.js) and SHOP_OPEN_KEY below; their names must stay.
// Opened by mobile.js (dynamic import, openDuelBets); idle-bets-standalone.js builds its options for the standalone page; idle-bets.css styles it.
// Shadow Betting ("Duel Bets" in code): an incremental minigame. Bet on which CPU wins a duel, earn money, buy upgrades and more
// boards; nine boards become a bracket, up to nine brackets. Every duel is recorded ahead of time by a worker
// (idle-bets-library.js) and replayed here with a deliberately bare board: coloured slots, ATK numbers and
// LP bars, updated in place. One timer drives everything, 10×/s while boards are on screen, 4×/s otherwise,
// and nothing runs while the page is hidden or after the screen closes.
// The settings gear is the game's own (mobile.js navigationIcons.settings), copied so this file stays self-contained.
// Self-contained: mobile.js only opens it (openDuelBets) and gives it the content and a volume reader.
import * as M from './idle-bets-model.js';
import { DuelSupply } from './idle-bets-library.js';
import { assetURL } from './startup-assets.js';
// The phone app (WebView on appassets.androidplatform.net, or any Android WebView) never runs in the background.
const IS_APP = location.hostname === 'appassets.androidplatform.net' || /; wv\)/.test(navigator.userAgent);
import { balancedVolume } from './audio-balance.js';
// ATK, DEF and damage show ∞ at the 1,000,000 cap (stat-cap.js, 2026-12-01).
import { statText } from './stat-cap.js';
import * as N from './idle-bets-notes.js';
// The main game's card sleeves, bought with Shadow Betting money for roster characters (2026-12-01, M.buySleeve).
import { sleeveImage, sleeveName } from './sleeves.js';

const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
const html = document.documentElement;
// Animation level: 0 none (the system's reduced motion), 1 light (the browser fix Compatibility Mode), 2 full. Shadow Betting
// has its own Performance mode (DuelBets.perf(), Settings › Display); the main game's Performance Mode no longer changes it
// (user, 2026-12-01: "Your Shadow betting settings shouldn't affect your non shadowbetting settings").
const motion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : html.classList.contains('compatibility-mode') ? 1 : 2;
// Icons already known to load (filled elsewhere in this file), so a failed-image fallback is not repeated.
const ICON_OK = new Set();
// Full screen (user, 2026-11-29: "add a full screen toggle to the settings"; itch.io, 2026-11-29: "an ingame full screen button
// in settings"). fsMode: 'api' where the page can go full screen (a browser tab, an itch.io frame, which allows it); 'keys' in
// the Windows and Linux apps, whose window goes full screen with F11 or Alt+Enter; '' in both Android apps (already full
// screen), an installed web app started full screen, iPhone Safari and frames without permission.
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
const fsMode = () =>
  IS_APP
    ? ''
    : globalThis.ShadowDesktop
      ? 'keys'
      : !(document.fullscreenEnabled || document.webkitFullscreenEnabled)
        ? ''
        : !fsOn() && globalThis.matchMedia?.('(display-mode: fullscreen)')?.matches
          ? ''
          : 'api';
// True where the in-game Full screen toggle works (the page's own full screen API).
const fsSupported = () => fsMode() === 'api';
// The standard API, then the same request without options, then Safari's prefixed one.
async function setFullscreen(on) {
  const page = document.documentElement;
  if (!on) return document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.();
  if (page.requestFullscreen) {
    try {
      return await page.requestFullscreen({ navigationUI: 'hide' });
    } catch (error) {
      try {
        return await page.requestFullscreen();
      } catch {
        throw error;
      }
    }
  }
  return page.webkitRequestFullscreen?.();
}
// Inline SVG of the full screen toggle in Settings (fill-less outline, takes the text colour).
const FULLSCREEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
// Where a shop tooltip goes (box-relative px), always fully inside the game's box. Landscape: left of the row (right of it
// if there is no room); portrait: above the row (below if there is no room), centred.
export function tipPlacement(row, box, width, height, portrait) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const rowLeft = row.left - box.left,
    rowTop = row.top - box.top,
    rowRight = row.right - box.left,
    rowBottom = row.bottom - box.top;
  if (portrait) {
    let top = rowTop - height - 6;
    if (top < 8) top = rowBottom + 6;
    return {
      left: Math.round(clamp((box.width - width) / 2, 8, box.width - width - 8)),
      top: Math.round(clamp(top, 8, box.height - height - 8))
    };
  }
  let left = rowLeft - width - 8;
  if (left < 8) left = rowRight + 8;
  return {
    left: Math.round(clamp(left, 8, box.width - width - 8)),
    top: Math.round(clamp(rowTop, 8, box.height - height - 8))
  };
}
// Inline SVG of the update notes bell in the top bar (see paintBell).
const BELL =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.6 2H4.4Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
const TIER_TIP =
  "The badge under each name is their deck's tier: Opening → T1 → T2 → T3 → Endless. Higher tiers win more often; a correct call pays the same either way.";
// The tutorial's pages on the upgrades button and Destiny Duels (user, 2026-11-30: "Make the tutorial explain how to open it").
const MENU_PAGES = () => [
  [
    'Upgrades',
    `<p class="db-tut-row"><i class="db-tut-icon money">${MONEY_ICON()}</i><span>${esc('Tap the money button at the bottom right to open or close the upgrades.')}</span></p><p>${esc('All the upgrades you can buy are in there.')}</p>`
  ],
  [
    'Destiny Duels',
    `<p>${esc('Now and then a big red bar asks if you are ready for a Destiny Duel.')}</p><p>${esc('Yes starts it at once and pauses everything else. No keeps it waiting, and the game goes on.')}</p><p class="db-tut-row"><i class="db-tut-icon dd"><b class="db-dd-d">D</b></i><span>${esc('A waiting Destiny Duel lights up the D button next to the Time Wizard. Tap it when you are ready.')}</span></p><p>${esc('You can turn Destiny Duels off in Settings.')}</p>`
  ]
];
const READY_DELAY = 1100; // the Destiny Duel bar's buttons, like the Destiny duelist picks (user, 2026-11-29)
// Timings in ms: how long a board waits for a bet before one is placed for the player (AUTO_START), the pause before a duel starts
// after a bet (BET_WINDOW), how long a bracket's final stays on screen (FINAL_HOLD) and how long a finished duel's result is shown (RESULT_HOLD).
const AUTO_START = 10000,
  BET_WINDOW = 1500,
  FINAL_HOLD = 6000,
  RESULT_HOLD = 1800;
// How often (ms) unsaved changes are written to this device's save.
const SAVE_EVERY = 5000;
// The FPS Cap setting's range and step (FPS_MAX is also "uncapped", stored as no value).
const FPS_MIN = 30,
  FPS_MAX = 120,
  FPS_STEP = 10;
// Destiny Duel button and the upgrades button (user, 2026-11-30): a capital D next to the Time Wizard, and a money icon at the
// bottom right that opens and closes the upgrades. Whether the upgrades are open is this device's choice (SHOP_OPEN_KEY).
// The upgrades button and its tutorial row use the main game's coin icon (user, 2026-11-30).
const MONEY_ICON = () => `<img class="db-coin-icon" src="${assetURL('assets/ui/coins.png')}" alt="" draggable="false">`;
const SHOP_OPEN_KEY = 'sb-shop-open';
// Whether the upgrades list is open: the saved choice (localStorage SHOP_OPEN_KEY), else open except on an upright phone.
export function shopOpenPref() {
  try {
    const saved = localStorage.getItem(SHOP_OPEN_KEY);
    if (saved === '1' || saved === '0') return saved === '1';
  } catch {}
  return !globalThis.matchMedia?.('(orientation:portrait) and (max-width:700px)')?.matches;
}
// A Reset tells linked devices to follow it (idle-bets-link.js RESET_KEY; the game's linked devices only).
const RESET_MARK = 'sb-link-reset';
let cssLoaded = false;
// Adds idle-bets.css once, the first time the screen is created (it is not part of the main game's stylesheet).
function loadCSS() {
  if (cssLoaded) return;
  cssLoaded = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = 'idle-bets.css';
  document.head.append(link);
}

// The Shadow Betting screen: owns the saved state, the one timer that drives every board and bracket, the shop and all windows.
export class DuelBets {
  // audio: {get(kind), set(kind, value)} for 'music', 'sound' (0-100) and 'mute' (true/false); adds the Volume settings.
  // volume() is the sound-effect level (0-1); a muted game plays nothing (user, 2026-11-29: sound settings on all versions).
  // language: the current language code (update notes). notesPopup (standalone): new update notes pop up once.
  // onMinute: called after every minute the minigame runs (the main game uploads its cloud save then).
  // cloud (standalone only, idle-bets-cloud.js): its own cloud save, with a Cloud save section in Settings and one opt-in question.
  // links (standalone): Discord, app download, updates. languages (standalone): {list,current,set}. onFrenzy: the frenzy music.
  // saveInfo (full game): () => ({cloud, linked}), what Settings › Cloud and devices says about where the save goes.
  // No onExit (standalone page): no exit button.
  // debug (full game, only while its secret cheat mode is on): Settings get a Debug section with Infinite money (M.allowDebug).
  // onLifetime (full game): (lifetime) => promise, told once the money earned across every run reaches the Solid Gold sleeve's
  // 100T (M.SLEEVE_LIFETIME); a save that used debug money never tells it. A failed call is tried again a minute later.
  constructor({
    root,
    content,
    catalog,
    volume,
    onExit,
    audio = null,
    links = [],
    onFrenzy = null,
    languages = null,
    onMinute = null,
    cloud = null,
    language = null,
    notesPopup = false,
    onDestinyDuel = null,
    onFreeDuels = null,
    destinyResult = null,
    saveInfo = null,
    debug = false,
    onLifetime = null
  }) {
    Object.assign(this, {
      root,
      content,
      onExit,
      audio,
      links,
      languages,
      onFrenzy,
      onMinute,
      cloud,
      language,
      notesPopup,
      onDestinyDuel,
      onFreeDuels,
      saveInfo,
      onLifetime
    });
    loadCSS();
    M.allowDebug(debug);
    this.volume = () => M.effectLevel(this.audio, volume);
    this.chars = { ...content.characters, ...catalog.cpuWatchOpponents };
    const decks = catalog.cpuWatchDecks || content.cpuDecks || {};
    this.pool = [];
    this.deckList = {};
    for (const [id, records] of Object.entries(decks))
      records.forEach((record, tier) => {
        if (!record?.main?.length || !this.chars[id]) return;
        const key = id + ':' + tier;
        this.pool.push({ id: Number(id), tier: tier, label: record.label || 'Tier ' + (tier + 1), key });
        this.deckList[key] = { main: record.main, extra: record.extra || [] };
      });
    this.cards = new Map();
    for (const card of [...(content.cards || []), ...(content.tokenCards || [])]) this.cards.set(card.id, card);
    {
      const best = new Map();
      for (const deck of this.pool) best.set(deck.id, Math.max(best.get(deck.id) ?? 0, M.tierRank(deck.label)));
      const labels = new Map();
      for (const deck of this.pool) {
        if (!labels.has(deck.id)) labels.set(deck.id, []);
        labels.get(deck.id).push(deck.label);
      }
      M.registerCharacters(
        [...best]
          .map(([id, rank]) => ({
            id,
            rank,
            labels: labels.get(id) || [],
            uc: !!this.chars[id]?.ultimate_collector,
            name: this.chars[id]?.name || 'CPU',
            sprite: this.chars[id]?.sprite || ''
          }))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    }
    // The Ultimate Collectors are one duelist (user, 2026-12-10: "turn the UC characters into just 1 character that can randomly
    // become any UC character … there are too many right now"). Pick grids and the roster show one Ultimate Collector (ucId: the
    // smallest UC id, the one charIdOf already uses); their decks together come up as often as one character's, and each duel
    // it becomes a random one of them. Upgrades and payout were already shared (char_uc, s.chars.uc).
    this.ucIds = new Set(this.pool.filter(deck => this.chars[deck.id]?.ultimate_collector).map(deck => deck.id));
    this.ucId = this.ucIds.size ? Math.min(...this.ucIds) : null;
    this.ucDecks = this.pool.filter(deck => this.ucIds.has(deck.id)).length || 1;
    {
      const saved = this.load();
      this.freshPlayer = !saved;
      this.state = M.sanitize(saved);
    }
    this.migrateRoster();
    this.collapseUC();
    this.boards = [];
    this.brackets = [];
    this.openBracket = null;
    this.clock = 0;
    this.dirty = false;
    this.shown = this.state.coins;
    this.supply = new DuelSupply({
      pool: this.pool,
      deckList: this.deckList,
      cards: [...(content.cards || []), ...(content.tokenCards || [])],
      modsFor: (seats, ctx) =>
        M.duelMods(
          this.state,
          M.upgradeIds(
            this.state,
            seats.map(seat => {
              const deck = this.pool.find(entry => entry.id === seat.id && entry.tier === seat.tier);
              return deck && M.upgraded(this.state, deck.id, deck.label) ? deck.id : null;
            }),
            ctx || {}
          )
        ),
      weight: deck =>
        (M.upgraded(this.state, deck.id, deck.label) ? M.charWeight(this.state, deck.id) : 1) * this.share(deck),
      featured: () =>
        M.ROSTER_TIERS.flatMap(tier => M.rosterOf(this.state, tier).map(id => this.deckFor(id, tier))).filter(Boolean)
    });
    // Each character's signature card, relics and curses (tools/build_shadow_betting_mods.py).
    fetch('idle-bets-mods.json')
      .then(response => (response.ok ? response.json() : null))
      .then(mods => {
        if (!mods) return;
        M.registerMods(mods);
        if (this.el && this.shopTab === 'Characters') this.renderShop();
      })
      .catch(() => {});
    this.onClick = e => {
      const button = e.target.closest('[data-db]');
      if (!button || !this.root.contains(button)) return;
      e.preventDefault();
      this.action(button.dataset.db, button);
    };
    // Card thumbnails are missing for some icons: fall back to the full card art (no inline handlers under the CSP).
    this.onError = e => {
      const img = e.target;
      if (img?.tagName !== 'IMG') return;
      if (img.dataset.full && img.src !== img.dataset.full) {
        img.src = img.dataset.full;
        delete img.dataset.full;
      } else img.style.visibility = 'hidden';
    };
    root.addEventListener('error', this.onError, true);
    this.onVisible = () => {
      if (document.hidden) this.save();
      this.last = performance.now();
    };
    root.addEventListener('click', this.onClick);
    document.addEventListener('visibilitychange', this.onVisible);
    // Reloading or closing the app mid-duel refunds the stakes still in play, like Save & Exit.
    this.onHide = () => {
      for (const board of this.boards) board.refund();
      for (const bracket of this.brackets) bracket.refund();
      this.save();
    };
    addEventListener('pagehide', this.onHide);
    if (M.DEV_TOOLS) globalThis.duelBetsDebug = this;
    this.render();
    this.supply.start();
    this.layout();
    // Back from a Destiny Duel played in the Free Duel screen: settle the bet (see DestinyDuel.bet). Before the first tick, which
    // would otherwise see the refunded stake and open the Destiny Duel again.
    if (destinyResult) this.settleDestiny(destinyResult);
    this.last = performance.now();
    this.loop();
    this.checkNotes();
    // A secret (user, 2026-11-30): 20 taps in a row on the Lucky Calls picture open Free Duels. A pause or a tap anywhere
    // else starts the count again. Only where the host offers Free Duels (the standalone app and site).
    if (this.onFreeDuels) {
      this.onSecret = e => {
        const hit = e.target.closest?.('.db-item[data-item="calls1"] .db-icon'),
          now = performance.now();
        if (!hit || now - (this.secretAt || 0) > 1500) this.secretTaps = 0;
        this.secretAt = now;
        if (!hit) return;
        if (++this.secretTaps >= 20) {
          this.secretTaps = 0;
          this.handOff(() => this.onFreeDuels());
        }
      };
      this.root.addEventListener('click', this.onSecret);
    }
    this.saveTimer = setInterval(() => {
      if (this.dirty) this.save();
    }, SAVE_EVERY);
  }
  // ---- saving ----
  load() {
    try {
      return JSON.parse(localStorage.getItem(M.SAVE_KEY) || 'null');
    } catch {
      return null;
    }
  }
  // The Solid Gold sleeve: once per session, again a minute after a failed call.
  lifetimeDue() {
    return (
      !this.lifetimeSent &&
      !this.lifetimeRetry &&
      !!this.onLifetime &&
      M.sleeveLifetime(this.state) >= M.SLEEVE_LIFETIME
    );
  }
  // Tells the host (onLifetime) the lifetime money once; lifetimeSent / lifetimeRetry stop it being sent twice (see lifetimeDue).
  reportLifetime() {
    const lifetime = M.sleeveLifetime(this.state);
    this.lifetimeSent = true;
    Promise.resolve()
      .then(() => this.onLifetime(lifetime))
      .catch(() => {
        this.lifetimeSent = false;
        this.lifetimeRetry = true;
      });
  }
  // Writes the whole state to localStorage (M.SAVE_KEY, a save-data name that must stay); stakes in play are kept in brackets_saved.
  save() {
    if (this.noSave) return; // a cloud save is being restored: this device's old state must not be written back
    this.dirty = false;
    this.state.brackets_saved = this.brackets.map(bracket => bracket.saved());
    M.earnSleeves(this.state); // Solid Gold, once lifetime reaches 100T
    try {
      localStorage.setItem(M.SAVE_KEY, JSON.stringify(this.state));
    } catch {}
  }
  // Performance mode (user, 2026-12-01: "disables all animations except those that are necessary to understand what's going
  // on (the attack arrows and the cards that are activated popping up)"). Saved in Shadow Betting's own settings
  // (state.settings.perf), never in the game's. While the screen is open <html> carries db-perf (idle-bets.css stops every CSS
  // animation and transition of the minigame); destroy() takes it off, so the rest of the game is untouched. The JS effects
  // check perf() and are never created: no coin pops, coin showers, count-up, damage numbers, stamps, shakes, flashes, rings,
  // glows, shards, standings slides or cheer pops. Kept: BoardView.attackLine and the activation pop-up (BoardView.essential).
  // A Destiny Duel played in the Free Duel screen gets the same (mobile.js syncDestinyPerf, effect-options.js).
  perf() {
    return !!this.state?.settings?.perf;
  }
  // Switches <html class="db-perf"> to match the Performance setting.
  applyPerf() {
    html.classList.toggle('db-perf', this.perf());
  }
  // FPS Cap (user, 2026-12-01: "also add an fps cap setting to shadow betting like it works in the main game"): the game's
  // own frame clock (frame-cap.js, globalThis.frameCap), 30-120 in steps of 10, saved in Shadow Betting's save
  // (state.settings.fps, none = 120). While the screen is open it replaces the game's cap; destroy() puts the game's back
  // (gameCap, read when the screen opened). A Destiny Duel keeps this cap (mobile.js syncDestinyPerf).
  fps() {
    const cap = Number(this.state?.settings?.fps);
    return cap >= FPS_MIN && cap <= FPS_MAX ? Math.round(cap / FPS_STEP) * FPS_STEP : FPS_MAX;
  }
  // Applies the Shadow Betting FPS cap to the game's frame clock, remembering the game's own cap the first time.
  applyFps() {
    const frameCap = globalThis.frameCap;
    if (!frameCap?.set) return;
    this.gameCap ??= frameCap.state?.cap ?? FPS_MAX;
    frameCap.set(this.fps());
  }
  // Puts the game's own FPS cap back when the screen closes.
  restoreFps() {
    if (this.gameCap != null) globalThis.frameCap?.set?.(this.gameCap);
    this.gameCap = null;
  }
  // ---- lookups ----
  deck(key) {
    return this.pool.find(deck => deck.key === key);
  }
  // Turns a {id, tier} seat into the full deck record plus its character's name and sprite (a placeholder if the deck left the pool).
  seatOf(seat) {
    const deck = this.pool.find(entry => entry.id === seat.id && entry.tier === seat.tier) || {
      id: seat.id,
      tier: seat.tier,
      label: 'Tier ' + (seat.tier + 1),
      key: seat.id + ':' + seat.tier
    };
    const character = this.chars[deck.id] || {};
    return { ...deck, name: character.name || 'CPU', sprite: character.sprite || '' };
  }
  // ---- card sleeves (2026-12-01): every main-game sleeve on sale (unranked ones left out), cheapest first ----
  sleeveList() {
    if (this.sleeveCache) return this.sleeveCache;
    const content = this.content || {},
      keys = [...(content.playable || []).map(String), ...(content.cardSleeves || []).map(sleeve => sleeve.id)];
    return (this.sleeveCache = keys
      .map((key, i) => ({ key, i, tier: M.sleeveTier(key) }))
      .filter(entry => entry.tier != null)
      .sort((a, b) => a.tier - b.tier || a.i - b.i)
      .map(({ key, tier }) => ({
        key,
        tier,
        price: M.sleevePrice(key),
        name: sleeveName(content, key),
        src: assetURL(sleeveImage(content, key))
      })));
  }
  // The back a seat's cards show: its character's sleeve, else the normal back. An absolute URL, so it also works in a CSS variable.
  seatBack(seat) {
    const key = seat?.id != null ? M.charSleeve(this.state, seat.id) : null,
      absolute = src => {
        try {
          return new URL(src, document.baseURI).href;
        } catch {
          return src;
        }
      };
    if (!this.sleeveAbs)
      this.sleeveAbs = new Map([
        ['', absolute(assetURL(CARD_BACK))],
        ...this.sleeveList().map(sleeve => [sleeve.key, absolute(sleeve.src)])
      ]);
    return this.sleeveAbs.get(key || '') || this.sleeveAbs.get('');
  }
  // A card's name for notes and messages; 'a card' when the id is unknown.
  cardName(code) {
    return this.cards.get(code)?.name || 'a card';
  }
  // HTML of a small deck tier badge (T1, T2, Opening ...) with the tier explanation as its tooltip.
  tierChip(label) {
    const tier = M.tierKey(label),
      short = { 'Opening Duel': 'Opening', 'World Championship': 'WC' }[label] || label.replace('Tier ', 'T');
    return `<i class="db-tier ${tier || 'other'}" title="${esc(label)}: ${esc(TIER_TIP)}">${esc(short)}</i>`;
  }
  // ---- screen ----
  render() {
    this.root.innerHTML = `<section class="duel-bets"><header class="db-top"><div class="db-sub"></div><div class="db-top-buttons"><button class="db-round db-star" data-db="prestige" aria-label="Regress and skill tree" title="Regress and skill tree"><img class="db-star-tw" alt="" src="${assetURL('assets/ui/time-wizard-96.png')}"><b class="db-star-n"></b></button><button class="db-round db-dd-btn off" data-db="destiny" aria-label="Destiny Duel" title="Destiny Duel" aria-disabled="true"><b class="db-dd-d" aria-hidden="true">D</b><i class="db-dot" hidden></i></button><button class="db-round" data-db="deck-stats" aria-label="CPU deck stats" title="CPU deck stats"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="4" width="14" height="17" rx="1.5"/><path d="M8 2.5v3M12 2.5v3M16 2.5v3M8.5 10h7M8.5 13.5h7M8.5 17h4.5"/></svg></button>${fsSupported() ? `<button class="db-round" data-db="fullscreen" aria-label="Full screen" title="Full screen">${FULLSCREEN}</button>` : ''}<button class="db-round db-bell" data-db="notes" aria-label="Update notes" title="Update notes">${BELL}<i class="db-dot" hidden></i></button><button class="db-round" data-db="settings" aria-label="Settings"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m9 3 .6-2h4.8l.6 2 1.6.9 2-.5 2.4 4.2-1.4 1.5v1.8l1.4 1.5-2.4 4.2-2-.5-1.6.9-.6 2H9l-.6-2-1.6-.9-2 .5-2.4-4.2 1.4-1.5V9.1L2.4 7.6l2.4-4.2 2 .5Z" transform="translate(0 2)"/><circle cx="12" cy="12" r="3.3"/></svg></button>${this.onExit ? `<button class="db-round" data-db="exit" aria-label="Save and exit"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button>` : ''}</div></header><div class="db-body"><div class="db-stage-col"><div class="db-cheer" role="progressbar" aria-label="Cheer bar"><i></i><b></b></div><main class="db-stage"></main></div><aside class="db-shop" aria-label="Upgrades"><div class="db-money"><small>TOTAL MONEY</small><b class="db-total"></b></div><nav class="db-shop-tabs" role="tablist"></nav><div class="db-shop-list"></div></aside></div><button class="db-shop-toggle" data-db="shop-toggle" aria-label="Upgrades" title="Upgrades">${MONEY_ICON()}</button><div class="db-fx" aria-hidden="true"></div></section>`;
    this.root.querySelector('.db-body')?.addEventListener(
      'pointerdown',
      e => {
        if (e.target.closest('.db-stage,.db-cheer') && !e.target.closest('.db-cheat,.db-tip,button')) this.cheerTap(e);
      },
      { passive: true }
    );
    this.el = {
      tabs: this.root.querySelector('.db-shop-tabs'),
      total: this.root.querySelector('.db-total'),
      sub: this.root.querySelector('.db-sub'),
      stage: this.root.querySelector('.db-stage'),
      shop: this.root.querySelector('.db-shop-list'),
      fx: this.root.querySelector('.db-fx')
    };
    // The money sits on top of the shop, except on a phone held upright: then it is the big number in the middle of the
    // top bar (user, 2026-11-26).
    if (!this.placeMoney) {
      this.portrait = matchMedia('(orientation:portrait)');
      this.placeMoney = () => {
        if (!this.el) return;
        const money = this.root.querySelector('.db-money'),
          top = this.root.querySelector('.db-top'),
          shop = this.root.querySelector('.db-shop');
        if (!money || !top || !shop) return;
        if (this.portrait.matches || this.shopClosed) {
          if (money.parentNode !== top) top.insertBefore(money, top.querySelector('.db-top-buttons'));
        } else if (money.parentNode !== shop) shop.prepend(money);
      };
      this.portrait.addEventListener('change', this.placeMoney);
    }
    this.shopClosed = !shopOpenPref();
    this.paintShopToggle();
    this.placeMoney();
    this.applyPerf();
    this.applyFps();
    this.paintTotal(true);
    this.renderShop();
    this.paintDestiny();
    // Shop tooltips: hover an item (mouse) or tap it (touch) for exactly what it does.
    // Itch.io report (2026-11-29): they sometimes stopped showing until the game was reopened. So the listeners sit on the
    // root (they survive anything that rebuilds the shop), showTip re-attaches a tip that was removed, the tip sits above every
    // in-game overlay (.db-shop-tip), it is always placed inside the window (tipPlacement), and a tap on any part of the row
    // (not only the picture) shows it. A tap toggles it off only while it is really showing.
    this.el.tip = document.createElement('div');
    this.el.tip.className = 'db-tip db-shop-tip';
    this.root.querySelector('.duel-bets').append(this.el.tip);
    // The shop row (.db-item) the event happened in, or null.
    const shopRow = e => {
      const row = e.target?.closest?.('.db-item');
      return row && this.el?.shop?.contains(row) ? row : null;
    };
    this.onTipOver = e => {
      if (e.pointerType === 'touch' || !this.el) return;
      const row = shopRow(e);
      if (row) {
        if (row !== this.tipRow || !this.tipShown()) this.showTip(row);
      } else if (this.tipFor) this.hideTip();
    };
    this.onTipClick = e => {
      const row = shopRow(e);
      if (!row || e.target.closest('button')) return;
      const mouse = e.pointerType === 'mouse';
      if (!mouse && row.dataset.item === this.tipFor && this.tipShown()) {
        this.hideTip();
        return;
      } // a second tap closes it; a mouse click keeps it
      this.showTip(row);
      clearTimeout(this.tipTimer);
      if (!mouse)
        this.tipTimer = setTimeout(() => {
          if (this.tipRow === row) this.hideTip();
        }, 4000);
    };
    this.root.addEventListener('pointerover', this.onTipOver);
    this.root.addEventListener('click', this.onTipClick);
    // A real scroll of the list hides it; the scroll a shop rebuild causes right after showing does not.
    this.el.shop.addEventListener(
      'scroll',
      () => {
        if (performance.now() - (this.tipAt || 0) > 250) this.hideTip();
      },
      { passive: true }
    );
  }
  // Fills and shows the shop tooltip for an upgrade row (name, description, Now / Next level stats) and positions it inside the box.
  showTip(row) {
    const id = row?.dataset?.item,
      item = M.ITEM[id];
    if (!item || !this.el) return;
    let tip = this.el.tip;
    if (!tip?.isConnected) {
      tip = this.el.tip = document.createElement('div');
      tip.className = 'db-tip db-shop-tip';
      this.root.querySelector('.duel-bets')?.append(tip);
    }
    this.tipFor = id;
    this.tipRow = row;
    this.tipAt = performance.now();
    let lines = [];
    try {
      lines = M.tooltip(this.state, id) || [];
    } catch {}
    const stat = /^(Now|Next level): (.*)$/,
      stats = lines.filter(line => stat.test(line)),
      text = lines.filter(line => !stat.test(line));
    tip.innerHTML = `<b>${esc(item.name)}</b><p>${esc(text[0] || '')}</p>${
      stats.length
        ? `<dl class="db-tip-stats">${stats
            .map(line => {
              const [, label, value] = line.match(stat);
              return `<dt>${label}</dt><dd>${esc(value)}</dd>`;
            })
            .join('')}</dl>`
        : ''
    }${text
      .slice(1)
      .map(line => `<p class="note">${esc(line)}</p>`)
      .join('')}`;
    tip.style.right = '';
    tip.style.bottom = '';
    tip.classList.add('on');
    const placement = tipPlacement(
      row.getBoundingClientRect(),
      this.root.querySelector('.duel-bets').getBoundingClientRect(),
      tip.offsetWidth,
      tip.offsetHeight,
      matchMedia('(orientation:portrait)').matches
    );
    tip.style.left = placement.left + 'px';
    tip.style.top = placement.top + 'px';
  }
  // True while the shop tooltip is connected and visible.
  tipShown() {
    return !!this.el?.tip?.isConnected && this.el.tip.classList.contains('on');
  }
  // Hides the shop tooltip and forgets which row it belonged to.
  hideTip() {
    this.tipFor = null;
    this.tipRow = null;
    this.el?.tip?.classList.remove('on');
  }
  // First-time guide: a pointing hand (the main game's shop-tour hand) and a coach bubble, placed every ~0.4 s while a
  // step is open; nothing at all once it is done.
  guide() {
    const step = this.state.guide,
      root = this.root.querySelector('.duel-bets');
    if (!root) return;
    let target = null,
      text = '';
    if (step === 0) {
      target = this.el.stage.querySelector('.db-pick:not([disabled])');
      text = 'Tap the duelist you think will win. A correct call pays more than the bet.';
    } else if (step === 1) {
      target = this.el.shop.querySelector('.db-buy:not(.poor):not([disabled]):not(.db-toggle)');
      text = 'You can afford an upgrade. Tap its price to buy it; hover or tap its picture to see what it does.';
      if (target && this.shopClosed) {
        target = this.root.querySelector('.db-shop-toggle');
        text = 'You can afford an upgrade. Tap the money button to open the upgrades.';
      }
    }
    if (!this.guideEl) {
      if (step >= M.GUIDE_DONE) return;
      this.guideEl = document.createElement('div');
      this.guideEl.className = 'db-guide';
      this.guideEl.innerHTML = `<div class="db-guide-hand">${GUIDE_HAND}</div><div class="db-guide-bubble"><p></p><button data-db="guide-skip">Skip tips</button></div>`;
      root.append(this.guideEl);
    }
    const guideEl = this.guideEl;
    if (step >= M.GUIDE_DONE || !target) {
      guideEl.hidden = true;
      if (step >= M.GUIDE_DONE) {
        guideEl.remove();
        this.guideEl = null;
      }
      return;
    }
    guideEl.hidden = false;
    guideEl.querySelector('p').textContent = text;
    // The fingertip (19,4 in the 48×56 hand) touches the target: a big one (a duelist's half) in its middle, a button
    // at its bottom edge. The bubble goes under the hand, or above it when there is no room below.
    const box = root.getBoundingClientRect(),
      targetBox = target.getBoundingClientRect(),
      hand = guideEl.firstChild,
      bubble = guideEl.lastChild,
      big = targetBox.height > 120;
    const pointX = targetBox.left - box.left + targetBox.width / 2,
      pointY = big ? targetBox.top - box.top + targetBox.height * 0.55 : targetBox.bottom - box.top - 6;
    const handX = Math.min(box.width - 52, Math.max(4, pointX - 19)),
      handY = Math.min(box.height - 60, Math.max(4, pointY - 4));
    hand.style.left = handX + 'px';
    hand.style.top = handY + 'px';
    const bubbleWidth = bubble.offsetWidth || 280,
      bubbleHeight = bubble.offsetHeight || 70,
      below = handY + 62 + bubbleHeight < box.height - 4;
    bubble.style.left = Math.min(box.width - bubbleWidth - 8, Math.max(8, handX + 24 - bubbleWidth / 2)) + 'px';
    bubble.style.top = (below ? handY + 62 : Math.max(8, handY - bubbleHeight - 6)) + 'px';
  }
  // Boards before brackets; the bracket grid after; one bracket's boards when one is opened.
  layout() {
    for (const board of this.boards) board.detach();
    if (this.state.brackets) {
      for (const board of this.boards) board.destroy();
      this.boards = [];
      while (this.brackets.length < this.state.brackets)
        this.brackets.push(
          new Bracket(this, this.brackets.length + 1, this.state.brackets_saved[this.brackets.length])
        );
      if (this.openBracket) {
        this.openBracket.show(this.el.stage);
      } else this.renderBrackets();
    } else {
      while (this.boards.length < this.state.boards) this.boards.push(new Board(this, this.boards.length + 1));
      this.el.stage.innerHTML = `<div class="db-grid n${this.boards.length}"></div>`;
      const grid = this.el.stage.firstChild;
      for (const board of this.boards) board.attach(grid);
    }
    this.updateSub();
    this.supply.setTarget(this.visibleDemand());
  }
  // How many duels the supply must keep ready: 1 for the bracket grid, 2 inside an opened bracket, else one per board.
  visibleDemand() {
    return this.state.brackets ? (this.openBracket ? 2 : 1) : Math.max(1, this.boards.length);
  }
  // Draws the grid of bracket tiles (one button per bracket) and gives each bracket its tile element.
  renderBrackets() {
    this.el.stage.innerHTML = `<div class="db-brackets n${this.brackets.length}">${this.brackets.map(bracket => `<button class="db-bracket" data-db="open-bracket" data-b="${bracket.index}"></button>`).join('')}</div>`;
    for (const bracket of this.brackets) {
      bracket.tile = this.el.stage.querySelector(`.db-bracket[data-b="${bracket.index}"]`);
      bracket.buildTile();
    }
  }
  // The status line no longer counts boards (user, 2026-11-30).
  updateSub() {
    const state = this.state;
    this.el.sub.textContent = `${M.speedOf(state)}× speed${M.multiplier(state) > 1 ? ' · ×' + M.multiplier(state) + ' payouts' : ''}${state.brackets ? ` · ${state.brackets} bracket${state.brackets > 1 ? 's' : ''}` : ''}`;
  }
  // ---- the upgrades button (user, 2026-11-30: "make the upgrade menu collapsible with a money icon in the bottom right") ----
  paintShopToggle() {
    const root = this.root?.querySelector?.('.duel-bets'),
      button = this.root?.querySelector?.('.db-shop-toggle');
    root?.classList.toggle('shop-closed', !!this.shopClosed);
    if (button) {
      button.setAttribute('aria-expanded', String(!this.shopClosed));
      button.classList.toggle('on', !this.shopClosed);
    }
  }
  // Opens or closes the upgrades list and keeps the choice in localStorage.
  toggleShop(open = !!this.shopClosed) {
    this.shopClosed = !open;
    try {
      localStorage.setItem(SHOP_OPEN_KEY, open ? '1' : '0');
    } catch {}
    this.hideTip();
    this.paintShopToggle();
    this.placeMoney?.();
    if (this.state.guide < M.GUIDE_DONE) this.guide();
  }
  // ---- Destiny Duels wait for the player (user, 2026-11-30): a big red bar asks "Ready for a Destiny Duel?". Yes starts it and
  // stops everything else; No closes it, the game goes on and the D button lights up with a dot until it is played. The D
  // button asks again. The bar's buttons take taps only after 1.1 s, so mashing the cheer bar never answers it. With Destiny
  // Duels off in Settings the button is hidden and nothing asks; one already waiting is kept for when they are turned back on.
  destinyWaiting() {
    const state = this.state;
    return !this.destiny && M.destinyOn(state) && !state.settings.infinite && (state.destinyWait || 0) > 0;
  }
  // Shows or hides the D button and its dot to match whether a Destiny Duel is waiting.
  paintDestiny() {
    const button = this.root?.querySelector?.('.db-dd-btn');
    if (!button) return;
    const state = this.state,
      wait = this.destinyWaiting();
    button.hidden = !M.destinyOn(state);
    button.classList.toggle('off', !wait);
    button.setAttribute('aria-disabled', String(!wait));
    const dot = button.querySelector('.db-dot');
    if (dot) dot.hidden = !wait;
    if (!wait) this.root.querySelector('.db-ready')?.remove();
  }
  // Shows the "Ready for a Destiny Duel?" bar; its buttons ignore taps for READY_DELAY ms. Returns false when nothing was asked.
  askDestiny() {
    const host = this.root?.querySelector?.('.duel-bets');
    if (!this.el || !host || !this.destinyWaiting() || this.root.querySelector('.db-ready')) return false;
    const bar = document.createElement('div'),
      at = performance.now() + READY_DELAY;
    bar.className = 'db-ready wait';
    bar.setAttribute('role', 'alertdialog');
    bar.setAttribute('aria-label', 'Destiny Duel');
    bar.innerHTML =
      '<div class="db-ready-in"><b class="db-ready-q">Ready for a Destiny Duel?</b><div class="db-ready-btns"><button type="button" class="yes" data-ready="yes">Yes</button><button type="button" class="no" data-ready="no">No</button></div></div>';
    setTimeout(() => bar.classList.remove('wait'), READY_DELAY);
    bar.onclick = e => {
      const button = e.target.closest('[data-ready]');
      if (!button || performance.now() < at) return;
      bar.remove();
      if (button.dataset.ready === 'yes') this.startDestiny();
      else this.paintDestiny();
    };
    host.append(bar);
    this.boardSound?.('assets/sfx/shop-select.wav', 0.7);
    return true;
  }
  // Starts the waiting Destiny Duel (the Yes answer): clears the wait and pauses everything else behind the DestinyDuel screen.
  startDestiny() {
    const state = this.state,
      milestone = state.destinyWait;
    if (!milestone || this.destiny || !this.destinyWaiting()) return false;
    this.root.querySelector('.db-ready')?.remove();
    state.destinyWait = 0;
    this.destiny = new DestinyDuel(this, milestone);
    this.paintDestiny();
    return true;
  }
  // ---- prestige: the star button, Regress and the skill tree (M.TREE) ----
  // Updates the star button: the star count, and "ready" once this run has earned enough to regress.
  paintStar() {
    const button = this.root.querySelector('.db-star');
    if (!button) return;
    const state = this.state; // always shown: before the first regress it says how to unlock the tree
    button.querySelector('b').textContent = state.stars ? String(state.stars) : '';
    button.classList.toggle('ready', M.runEarned(state) >= M.REGRESS_MIN);
  }
  // Opens the Regress window (stars, the skill tree and the Regress button, which needs a second tap to confirm).
  prestige() {
    const dialog = this.modal('Regress', this.prestigeHTML(), (e, dlg) => {
      if (this.skMoved) return;
      const zoomButton = e.target.closest('[data-skz]');
      if (zoomButton) {
        this.skZoom(dlg, zoomButton.dataset.skz);
        return;
      }
      const skillNode = e.target.closest('[data-sk]');
      if (skillNode) {
        this.treeSel = skillNode.dataset.sk;
        for (const nodeButton of dlg.querySelectorAll('.db-sk'))
          nodeButton.classList.toggle('sel', nodeButton === skillNode);
        dlg.querySelector('.db-sk-info').innerHTML = this.treeInfo(this.treeSel);
        return;
      }
      const node = e.target.closest('[data-node]');
      if (node) {
        if (M.buyNode(this.state, node.dataset.node)) {
          this.dirty = true;
          this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
          dlg.querySelector('.db-modal-body').innerHTML = this.prestigeHTML();
          this.skApply(dlg);
          this.paintTotal(true);
          this.refreshShop();
        }
        return;
      }
      if (e.target.closest('[data-newrun]')) {
        dlg.close();
        return;
      }
      const regressButton = e.target.closest('[data-regress]');
      if (regressButton) {
        if (!regressButton.dataset.armed) {
          regressButton.dataset.armed = '1';
          regressButton.textContent = 'Tap again: start over for ' + M.starsFor(this.state) + ' ★';
          return;
        }
        dlg.close();
        this.regressNow();
      }
    });
    dialog.classList.add('db-prestige-modal');
    this.skApply(dialog);
    this.skPanZoom(dialog);
    dialog.addEventListener('close', () => this.finishRegress());
    // Hover shows a node without picking it; leaving the tree shows the picked one again.
    dialog.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const skillButton = e.target.closest('[data-sk]'),
        info = dialog.querySelector('.db-sk-info');
      if (skillButton && info) info.innerHTML = this.treeInfo(skillButton.dataset.sk);
    });
    dialog.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const sk = e.target.closest('[data-sk]');
      if (sk && !sk.contains(e.relatedTarget)) {
        const info = dialog.querySelector('.db-sk-info');
        if (info) info.innerHTML = this.treeInfo(this.treeSel);
      }
    });
  }
  // HTML of the Regress window: star count, regress text and the skill tree (an SVG of lines under one button per node).
  prestigeHTML() {
    const state = this.state,
      gain = state.pendingRun ? 0 : M.starsFor(state);
    const head = state.pendingRun
      ? `<div class="db-stars"><b>★ ${state.stars}</b><span>stars</span></div><div class="db-regress"><p>Spend your stars now: what you buy applies to the new run, which starts when you close this window.</p><button class="db-reset db-newrun" data-newrun>Start the new run</button></div>`
      : `<div class="db-stars"><b>★ ${state.stars}</b><span>stars</span></div><div class="db-regress">${gain ? `<p>${esc(`Start over and turn the ${M.fmt(M.runEarned(state))} coins you earned this run into ${gain} ★.`)}</p><p>${esc('You keep your stars, the skill tree and your records.')}</p><button class="db-reset" data-regress>Regress for ${gain} ★</button><small class="db-next-star">Next ★ at ${M.fmt(M.nextStarAt(state))} coins earned.</small>` : ''}</div>`;
    // The tree grows up from the root; each node is an icon, tap or hover one to read it below; drag and zoom to move
    // around (user, 2026-11-26). Hidden until the first regress.
    if (!M.treeUnlocked(state))
      return (
        head +
        `<div class="db-skill db-skill-locked"><img alt="" src="${esc(assetURL('assets/ui/time-wizard-320.png'))}"><p>${M.runEarned(state) >= M.REGRESS_MIN ? 'Regress to unlock the skill tree' : `Reach ${M.fmt(M.REGRESS_MIN)} coins to unlock`}</p></div>`
      );
    const unit = M.SK_UNIT,
      { w: width, h: height } = this.skSize(),
      nodeX = node => (node.at[0] + 0.5) * unit,
      nodeY = node => height - (node.at[1] + 0.8) * unit;
    const lines = M.TREE.filter(node => node.req)
      .map(node => {
        const parent = M.TREE_BY[node.req[0]];
        return `<line class="${M.treeLevel(state, node.id) ? 'own' : M.nodeOpen(state, node) ? 'open' : ''}" x1="${nodeX(parent)}" y1="${nodeY(parent)}" x2="${nodeX(node)}" y2="${nodeY(node)}"/>`;
      })
      .join('');
    const nodes = M.TREE.map(node => {
      const level = M.treeLevel(state, node.id),
        maxed = level >= node.max,
        open = M.nodeOpen(state, node),
        ready = open && !maxed && state.stars >= node.cost(level);
      return `<button class="db-sk ${maxed ? 'max' : level ? 'own' : ''} ${open ? '' : 'locked'} ${ready ? 'ready' : ''} ${this.treeSel === node.id ? 'sel' : ''}" data-sk="${node.id}" style="left:${nodeX(node)}px;top:${nodeY(node)}px" aria-label="${esc(node.name)}"><img alt="" draggable="false" src="${esc(assetURL('assets/relics/' + node.art + '.png'))}"><small>${level}/${node.max}</small></button>`;
    }).join('');
    const labels = M.BRANCHES.map(branch => {
      const members = M.TREE.filter(node => node.branch === branch),
        top = members.reduce((highest, node) => (node.at[1] > highest.at[1] ? node : highest));
      return `<span class="db-sk-branch" style="left:${members.reduce((sum, node) => sum + nodeX(node), 0) / members.length}px;top:${nodeY(top) - unit * 0.95}px">${branch}</span>`;
    }).join('');
    return (
      head +
      `<div class="db-skill"><div class="db-skill-world" style="width:${width}px;height:${height}px;--u:${unit}px"><svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" aria-hidden="true">${lines}</svg>${labels}${nodes}</div><div class="db-skill-zoom"><button data-skz="in" aria-label="Zoom in">+</button><button data-skz="out" aria-label="Zoom out">−</button><button data-skz="fit" aria-label="Show the whole tree">⤢</button></div></div><div class="db-sk-info">${this.treeInfo(this.treeSel)}</div>`
    );
  }
  // Size in px of the whole skill tree at zoom 1, from the furthest node positions.
  skSize() {
    const unit = M.SK_UNIT;
    return {
      w: (Math.max(...M.TREE.map(node => node.at[0])) + 1) * unit,
      h: (Math.max(...M.TREE.map(node => node.at[1])) + 2.2) * unit
    };
  }
  // ---- skill tree view: drag to pan, pinch / wheel / buttons to zoom; the view is kept while the window is open ----
  // The pan and zoom that fits the whole tree in its box (centred when it fits, bottom-anchored when taller).
  skFit(box) {
    const { w: width, h: height } = this.skSize(),
      boxWidth = box.clientWidth,
      boxHeight = box.clientHeight,
      zoom = Math.max(Math.min(boxWidth / width, boxHeight / height), 30 / M.SK_UNIT);
    const rootNode = M.TREE[0],
      rootX = (rootNode.at[0] + 0.5) * M.SK_UNIT;
    return {
      z: zoom,
      x: width * zoom <= boxWidth ? (boxWidth - width * zoom) / 2 : boxWidth / 2 - rootX * zoom,
      y: height * zoom <= boxHeight ? (boxHeight - height * zoom) / 2 : boxHeight - height * zoom
    };
  }
  // Applies the saved pan and zoom (this.skView) to the tree, keeping part of it inside the box.
  skApply(dialog) {
    const box = dialog.querySelector('.db-skill:not(.db-skill-locked)'),
      world = box?.querySelector('.db-skill-world');
    if (!world) return;
    if (!this.skView) this.skView = this.skFit(box);
    const { w: width, h: height } = this.skSize(),
      view = this.skView,
      boxWidth = box.clientWidth,
      boxHeight = box.clientHeight;
    view.x = Math.min(boxWidth * 0.6, Math.max(boxWidth * 0.4 - width * view.z, view.x));
    view.y = Math.min(boxHeight * 0.6, Math.max(boxHeight * 0.4 - height * view.z, view.y)); // keep part of the tree in view
    world.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.z})`;
  }
  // Zooms by `factor` around a point of the box (px, py), between a fit-to-box minimum and 2.5.
  skZoomAt(dialog, px, py, factor) {
    const box = dialog.querySelector('.db-skill');
    if (!box || !this.skView) return;
    const view = this.skView,
      fit = this.skFit(box),
      zoom = Math.min(2.5, Math.max(Math.min(fit.z, 0.45), view.z * factor));
    view.x = px - ((px - view.x) * zoom) / view.z;
    view.y = py - ((py - view.y) * zoom) / view.z;
    view.z = zoom;
    this.skApply(dialog);
  }
  // Zoom buttons: 'fit' resets the view, 'in' and 'out' step by 1.3 around the centre.
  skZoom(dialog, how) {
    const box = dialog.querySelector('.db-skill');
    if (!box) return;
    if (how === 'fit') {
      this.skView = this.skFit(box);
      this.skApply(dialog);
      return;
    }
    this.skZoomAt(dialog, box.clientWidth / 2, box.clientHeight / 2, how === 'in' ? 1.3 : 1 / 1.3);
  }
  // Drag to pan, two fingers to pinch and the mouse wheel to zoom; a drag longer than 6 px sets skMoved so its click does not buy a node.
  skPanZoom(dialog) {
    const pointers = new Map();
    let moved = 0,
      last = null;
    // The pointers' midpoint, and the distance between two fingers (0 with one pointer).
    const mid = () => {
      const points = [...pointers.values()];
      return points.length > 1
        ? {
            x: (points[0].x + points[1].x) / 2,
            y: (points[0].y + points[1].y) / 2,
            dist: Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)
          }
        : { ...points[0], dist: 0 };
    };
    // Pans by the midpoint's movement; with two fingers it also zooms by the change in their distance.
    const move = e => {
      if (!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const center = mid(),
        box = dialog.querySelector('.db-skill');
      if (!box || !last || !this.skView) return;
      const dx = center.x - last.x,
        dy = center.y - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      this.skView.x += dx;
      this.skView.y += dy;
      if (pointers.size > 1 && last.dist) {
        const rect = box.getBoundingClientRect();
        this.skZoomAt(dialog, center.x - rect.left, center.y - rect.top, center.dist / last.dist);
      } else this.skApply(dialog);
      last = center;
    };
    // Last pointer up: stop listening; a drag over 6 px sets skMoved for one tick so its click buys nothing.
    const up = e => {
      pointers.delete(e.pointerId);
      last = pointers.size ? mid() : null;
      if (!pointers.size) {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        if (moved > 6) {
          this.skMoved = true;
          setTimeout(() => {
            this.skMoved = false;
          });
        }
        dialog.querySelector('.db-skill')?.classList.remove('dragging');
      }
    };
    dialog.addEventListener('pointerdown', e => {
      const box = e.target.closest('.db-skill');
      if (!box || box.classList.contains('db-skill-locked') || e.target.closest('.db-skill-zoom') || e.button > 0)
        return;
      if (!pointers.size) {
        moved = 0;
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
        addEventListener('pointercancel', up);
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = mid();
      box.classList.add('dragging');
    });
    dialog.addEventListener(
      'wheel',
      e => {
        const box = e.target.closest('.db-skill');
        if (!box || box.classList.contains('db-skill-locked')) return;
        e.preventDefault();
        const rect = box.getBoundingClientRect();
        this.skZoomAt(dialog, e.clientX - rect.left, e.clientY - rect.top, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false }
    );
    dialog.addEventListener('close', () => {
      this.skView = null;
    });
  }
  // HTML of the info panel under the tree for one node: picture, name, level, now / next text and the buy button or what it needs.
  treeInfo(id) {
    const node = M.TREE_BY[id];
    if (!node) return '<p class="db-sk-hint">Tap a node to see what it does.</p>';
    const state = this.state,
      level = M.treeLevel(state, node.id),
      maxed = level >= node.max,
      open = M.nodeOpen(state, node),
      cost = maxed ? 0 : node.cost(level),
      req = node.req && M.TREE_BY[node.req[0]];
    const now = level ? `<p><span>Now</span>${esc(node.text(level))}</p>` : '',
      next = maxed ? '' : `<p><span>${level ? 'Next' : 'Buy'}</span>${esc(node.text(level + 1))}</p>`;
    const action = maxed
      ? '<span class="db-node-max">MAX</span>'
      : open
        ? `<button class="db-buy ${state.stars < cost ? 'poor' : ''}" data-node="${node.id}" ${state.stars < cost ? 'disabled' : ''}>★ ${cost}</button>`
        : `<span class="db-node-req">Needs ${esc(req.name)} ${req.max > 1 ? 'level ' + node.req[1] : ''}</span>`;
    return `<img alt="" src="${esc(assetURL('assets/relics/' + node.art + '.png'))}"><div><b>${esc(node.name)} <small>${node.branch} · ${level}/${node.max}</small></b>${now}${next}</div>${action}`;
  }
  // Regress button: awards the stars, plays the rewind, then opens the tree to spend them (finishRegress starts the new run).
  regressNow() {
    const gained = M.regressBegin(this.state);
    if (!gained) return;
    this.save();
    this.rewindFX(gained).then(() => this.prestige());
  }
  // Called when the tree window closes: wipes the boards and starts the new run, keeping the Infinite money debug switch.
  finishRegress() {
    if (!this.state.pendingRun) return;
    for (const board of this.boards) board.destroy();
    for (const bracket of this.brackets) bracket.destroy();
    this.boards = [];
    this.brackets = [];
    this.openBracket = null;
    const infinite = this.state.settings.infinite;
    this.state = M.finishRun(this.state);
    this.state.settings.infinite = infinite;
    this.save();
    this.paintTotal(true);
    this.renderShop();
    this.layout();
  }
  // Regress animation (user, 2026-11-26): Time Wizard spins in over a clock that winds backwards, then the stars.
  // Plays the rewind effect and resolves when it is over (0.9 s when effects are off or Performance is on, else 2.9 s).
  rewindFX(gained) {
    const fast = this.state.settings.fx === 'off' || this.perf(),
      el = document.createElement('div');
    el.className = 'db-rewind' + (fast ? ' fast' : '');
    el.innerHTML = `<div class="db-rw-clock"><i class="db-rw-h"></i><i class="db-rw-m"></i></div><img alt="" src="${esc(assetURL('assets/ui/time-wizard-320.png'))}"><b>+${gained} ★</b>`;
    this.root.querySelector('.duel-bets').append(el);
    this.boardSound('assets/sfx/reward-reel.wav', 0.8);
    if (!fast) setTimeout(() => this.boardSound('assets/sfx/rare-shimmer.wav', 1), 1500);
    return new Promise(done =>
      setTimeout(
        () => {
          el.remove();
          done();
        },
        fast ? 900 : 2900
      )
    );
  }
  // ---- characters: a roster of portraits; each opens its own page of upgrades ----
  // One Ultimate Collector (see the constructor): who() gives the duelist a deck belongs to, share() its weight among their decks,
  // deckFor() a deck for a roster or pick id (a random Ultimate Collector each time), charView() the name and portrait shown.
  // Maps any Ultimate Collector id to the one stand-in id (ucId); other ids pass through.
  who(id) {
    id = Number(id);
    return this.ucIds?.has(id) ? this.ucId : id;
  }
  // A deck's weight when one is picked: Ultimate Collector decks share one character's weight.
  share(deck) {
    return this.ucIds?.has(deck.id) ? 1 / (this.ucDecks || 1) : 1;
  }
  // A random deck of a character (an Ultimate Collector's: any UC deck) in the given tier label, else any of theirs.
  deckFor(id, label) {
    id = Number(id);
    const isCollector = this.ucIds?.has(id),
      all = this.pool.filter(deck => (isCollector ? this.ucIds?.has(deck.id) : deck.id === id)),
      same = all.filter(deck => deck.label === label),
      from = same.length ? same : all;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  }
  // Weighted random pick from a list of decks, using share().
  pickFrom(list) {
    let total = 0;
    for (const deck of list) total += this.share(deck);
    let remaining = Math.random() * total;
    for (const deck of list) {
      remaining -= this.share(deck);
      if (remaining <= 0) return deck;
    }
    return list[list.length - 1];
  }
  // Name and sprite to show for a character id (the Ultimate Collector shows as one duelist).
  charView(id) {
    id = Number(id);
    if (this.ucId != null && this.ucIds?.has(id))
      return { name: 'Ultimate Collector', sprite: M.ITEM.char_uc?.portrait || this.chars[id]?.sprite || '' };
    return { name: this.chars[id]?.name || 'CPU', sprite: this.chars[id]?.sprite || '' };
  }
  // Saves from before: several Ultimate Collectors in a tier become the one; the slots they used stay bought (open again).
  collapseUC() {
    if (this.ucId == null) return;
    const roster = this.state.roster || {};
    for (const tier of Object.keys(roster)) {
      if (!Array.isArray(roster[tier])) continue;
      const ids = [...new Set(roster[tier].map(id => this.who(id)))];
      if (ids.length !== roster[tier].length || ids.some((memberId, i) => memberId !== roster[tier][i])) {
        roster[tier] = ids;
        this.dirty = true;
      }
    }
  }
  // Old saves only: characters upgraded before the roster existed join it, in their highest tier, as bought slots (runs once, rosterInit).
  migrateRoster() {
    const state = this.state;
    if (state.rosterInit) return;
    state.rosterInit = true;
    for (const [itemId, item] of Object.entries(M.ITEM).filter(([itemId]) => /^char_\d+$/.test(itemId))) {
      const id = Number(itemId.slice(5)),
        ups = M.charUps(state, id);
      if (!(M.itemLevel(state, itemId) > 0 || Object.keys(ups).length)) continue;
      const tiers = this.pool
        .filter(deck => deck.id === id && M.ROSTER_TIERS.includes(deck.label))
        .map(deck => deck.label);
      const tier = tiers.sort((a, b) => M.ROSTER_TIERS.indexOf(b) - M.ROSTER_TIERS.indexOf(a))[0] || 'Tier 1';
      state.slots[tier] = (state.slots[tier] || 0) + 1;
      (state.roster[tier] ??= []).push(id);
    }
    this.dirty = true;
  }
  // Tab body for Characters, the roster by tier (user, 2026-11-27): tier buttons, the roster's portraits, empty slots to fill
  // and the buy-a-slot button or why there are none.
  rosterTab() {
    const state = this.state,
      tier = M.ROSTER_TIERS.includes(this.rosterTier) ? this.rosterTier : M.ROSTER_TIERS[0],
      short = M.ROSTER_SHORT[tier];
    const tabs = `<div class="db-roster-tiers">${M.ROSTER_TIERS.map(tierName => `<button data-db="roster-tier" data-tier="${tierName}" class="${tierName === tier ? 'on' : ''}">${M.ROSTER_SHORT[tierName]} <small>${M.rosterOf(state, tierName).length}</small></button>`).join('')}</div>`;
    // A roster portrait with the character's total number of upgrade levels.
    const face = id => {
      const item = M.ITEM[M.CHAR_ITEM[id] || 'char_' + id],
        ups = M.charUps(state, id),
        levels =
          (item ? M.itemLevel(state, item.id) : 0) +
          (ups.spot || 0) +
          (ups.card || 0) +
          (ups.lp || 0) +
          (ups.foe || 0) +
          (ups.relics || []).length +
          (ups.curses || []).length,
        character = this.charView(id);
      return `<button class="db-char" data-db="char" data-char="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + (character.sprite || '')))}"><span>${esc(character.name || 'CPU')}</span>${levels ? `<i>${levels}</i>` : ''}</button>`;
    };
    const empty = Array.from(
      { length: M.openSlots(state, tier) },
      () =>
        `<button class="db-char db-slot" data-db="slot-pick" data-tier="${tier}"><b>+</b><span>Choose a duelist</span></button>`
    ).join('');
    const members = M.rosterOf(state, tier).map(face).join('');
    const pick = M.rosterPickTier(state),
      note =
        members || empty
          ? ''
          : pick === tier && !M.destinyOn(state)
            ? `Destiny Duels are off. Turn them on in Settings to choose your ${short} duelist.`
            : pick === tier
              ? `Your next Destiny Duel lets you choose your ${short} duelist. Win it and they join this tab.`
              : `Your ${short} duelist comes from a later Destiny Duel.`;
    const slot = M.slotsUnlocked(state)
      ? `<button class="db-buy db-slot-buy ${M.canAfford(state, M.slotCost(state, tier)) ? '' : 'poor'}" data-db="buy-slot" data-tier="${tier}">New ${short} slot · ${M.fmt(M.slotCost(state, tier))}</button>`
      : state.rosterPicks
        ? `<p class="db-empty">More slots after ${M.SLOTS_AFTER} Destiny Duels (${state.destinyPlayed || 0}/${M.SLOTS_AFTER}).</p>`
        : '';
    return `${tabs}<div class="db-roster-grid">${members}${empty}</div>${note ? `<p class="db-empty">${note}</p>` : ''}${slot}`;
  }
  // Window to choose a duelist for an open roster slot in a tier (those not already on the roster).
  slotPicker(tier) {
    const state = this.state,
      ids = [...new Set(this.pool.filter(deck => deck.label === tier).map(deck => this.who(deck.id)))]
        .filter(id => !M.rosterOf(state, tier).includes(id))
        .sort((a, b) => this.charView(a).name.localeCompare(this.charView(b).name));
    const dialog = this.modal(
      `Choose a ${M.ROSTER_SHORT[tier]} duelist`,
      `<div class="db-roster-grid">${ids
        .map(id => {
          const character = this.charView(id);
          return `<button class="db-char" data-pickid="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + character.sprite))}"><span>${esc(character.name)}</span></button>`;
        })
        .join('')}</div>`,
      (e, dlg) => {
        const button = e.target.closest('[data-pickid]');
        if (!button) return;
        if (M.rosterAdd(this.state, tier, button.dataset.pickid)) {
          this.dirty = true;
          this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
          dlg.close();
          this.renderShop();
        }
      }
    );
    dialog.classList.add('db-char-modal');
  }
  // HTML grid of portrait buttons for the given character shop items, each showing how many upgrades it has.
  roster(items) {
    const state = this.state;
    return `<div class="db-roster-grid">${items
      .map(item => {
        const cid = this.charIdOf(item),
          ups = M.charUps(state, cid),
          levels =
            M.itemLevel(state, item.id) +
            (ups.spot || 0) +
            (ups.card || 0) +
            (ups.lp || 0) +
            (ups.foe || 0) +
            (ups.relics || []).length +
            (ups.curses || []).length;
        return `<button class="db-char" data-db="char" data-char="${esc(String(cid))}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + item.portrait))}"><span>${esc(item.charName || item.name)}</span>${levels ? `<i>${levels}</i>` : ''}</button>`;
      })
      .join('')}</div>`;
  }
  // Character id of a character shop item (the Ultimate Collector item maps to its stand-in id).
  charIdOf(item) {
    return item.id === 'char_uc'
      ? Number(Object.keys(M.CHAR_ITEM).find(charId => M.CHAR_ITEM[charId] === 'char_uc'))
      : Number(item.id.slice(5));
  }
  // A character's page (modal): payout, spotlight, favourite, signature start, LP, relics, curses, sleeve. Buttons carry data-up=<kind>; a failed buy shakes the button.
  charSheet(cid) {
    cid = Number(cid);
    const itemId = M.CHAR_ITEM[cid] || 'char_' + cid,
      item = M.ITEM[itemId];
    if (!item) return;
    const tier = M.rosterTierOf(this.state, cid),
      title =
        (item.id === 'char_uc' ? 'Ultimate Collectors' : item.charName) +
        (tier ? ` · ${M.ROSTER_SHORT[tier]} deck` : ''); // upgrades touch this deck only
    const dialog = this.modal(title, this.charSheetHTML(cid), (e, dlg) => {
      const amountButton = e.target.closest('[data-amt]');
      if (amountButton) {
        this.buyN = amountButton.dataset.amt === 'max' ? 'max' : Number(amountButton.dataset.amt);
        dlg.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
        this.renderShop();
        return;
      }
      const button = e.target.closest('[data-up]');
      if (!button || button.disabled) return;
      const kind = button.dataset.up,
        info = this.charBuyInfo(cid, kind);
      let ok = false;
      if (kind === 'sleeve') {
        this.sleevePicker(cid, dlg);
        return;
      }
      if (kind === 'fan-toggle') ok = M.toggleFan(this.state, cid);
      else if (info) {
        if (M.canAfford(this.state, info.cost))
          for (let i = 0; i < info.count; i++) {
            const bought = kind === 'payout' ? !!M.buy(this.state, itemId) : M.buyCharUp(this.state, cid, kind);
            if (!bought) break;
            ok = true;
          }
      } else ok = M.buyCharUp(this.state, cid, kind, button.dataset.which || null);
      if (!ok) {
        if (!this.perf())
          button.animate(
            [{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }],
            {
              duration: 220
            }
          );
        return;
      }
      this.dirty = true;
      this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
      dlg.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
      this.paintTotal();
      this.refreshShop();
      this.paintStakes();
    });
    dialog.classList.add('db-char-modal');
    this.charSheetOpen = { d: dialog, cid };
    this.upTips(dialog);
  }
  // A roster character's card sleeve (user, 2026-12-01): owned sleeves first, then the rest from the cheapest. Tapping a
  // locked one buys it with coins and puts it on; tapping an owned one puts it on. Shadow Betting's save only (M.setCharSleeve).
  sleevePicker(cid, sheet) {
    const item = M.ITEM[M.CHAR_ITEM[cid] || 'char_' + cid],
      who = item?.id === 'char_uc' ? 'Ultimate Collectors' : item?.charName || 'CPU';
    // The picker's markup: owned sleeves first, then the ones for sale.
    const body = () => {
      const state = this.state,
        current = M.charSleeve(state, cid) || '',
        list = this.sleeveList();
      // One sleeve tile; x null is the normal card back.
      const tile = sleeve => {
        const key = sleeve ? sleeve.key : '',
          owned = !sleeve || M.sleeveOwned(state, key),
          on = key === current,
          name = sleeve ? sleeve.name : 'Normal card back';
        return `<button class="db-sl${on ? ' on' : ''}${owned ? '' : ' locked'}" data-sleeve="${esc(key)}" title="${esc(name)}"><img loading="lazy" decoding="async" alt="" src="${esc(sleeve ? sleeve.src : assetURL(CARD_BACK))}"><span class="db-sl-name">${esc(name)}</span>${on ? '<small class="db-sl-tag">In use</small>' : owned ? '' : sleeve.price == null ? `<small class="db-sl-cond">${esc(sleeve.key === 'solid-gold' ? 'Earn 100T in Shadow Betting.' : '')}</small>` : `<small class="db-sl-price ${M.canAfford(state, sleeve.price) ? '' : 'poor'}">${M.fmt(sleeve.price)}</small>`}</button>`;
      };
      return `<p class="db-sl-note"><span>${esc(`Choose the card sleeve for ${who}.`)}</span> <span>${esc('A bought sleeve is yours for good: every roster duelist can use it, even after a Regress.')}</span></p><div class="db-sl-grid">${tile(null)}${list
        .filter(sleeve => M.sleeveOwned(state, sleeve.key))
        .map(tile)
        .join('')}${list
        .filter(sleeve => !M.sleeveOwned(state, sleeve.key))
        .map(tile)
        .join('')}</div>`;
    };
    const dialog = this.modal('Card sleeves', body(), (e, dlg) => {
      const button = e.target.closest('[data-sleeve]');
      if (!button) return;
      const state = this.state,
        key = button.dataset.sleeve;
      if (key === (M.charSleeve(state, cid) || '')) return;
      if (key && !M.sleeveOwned(state, key)) {
        if (!M.buySleeve(state, key)) {
          if (!this.perf())
            button.animate(
              [{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }],
              {
                duration: 220
              }
            );
          return;
        }
        this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
        this.paintTotal();
      } else this.boardSound('assets/sfx/shop-select.wav', 0.6);
      if (!M.setCharSleeve(state, cid, key)) return;
      this.dirty = true;
      this.refreshSleeves();
      const el = dlg.querySelector('.db-modal-body'),
        top = el.scrollTop;
      el.innerHTML = body();
      el.scrollTop = top;
      if (sheet?.open) sheet.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
      this.refreshShop();
    });
    dialog.classList.add('db-sl-modal');
  }
  // Boards on screen put a newly chosen sleeve on at once.
  refreshSleeves() {
    for (const el of this.root.querySelectorAll('.db-board'))
      for (const seat of [0, 1]) if (el.boardView?.sides[seat].seat) el.boardView.sleeve(seat, true);
  }
  // The effect tooltip for relic and curse cards on a character page: press (or hover with a mouse) to see it.
  upTips(dialog) {
    const tip = document.createElement('div');
    tip.className = 'db-tip db-up-tip';
    dialog.append(tip);
    let shown = null;
    // Shows upgrade row el's effect tooltip beside it.
    const show = el => {
      shown = el;
      tip.innerHTML = `<b>${esc(el.dataset.tipName)}</b><p>${esc(el.dataset.tipText)}</p>`;
      const rowRect = el.getBoundingClientRect(),
        dialogRect = dialog.getBoundingClientRect();
      tip.classList.add('on');
      const width = tip.offsetWidth,
        height = tip.offsetHeight;
      let left = rowRect.left - dialogRect.left + rowRect.width / 2 - width / 2,
        top = rowRect.top - dialogRect.top - height - 6;
      if (top < 4) top = rowRect.bottom - dialogRect.top + 6;
      tip.style.left = Math.max(4, Math.min(dialogRect.width - width - 4, left)) + 'px';
      tip.style.top = top + 'px';
    };
    const hide = () => {
      shown = null;
      tip.classList.remove('on');
    };
    dialog.addEventListener(
      'click',
      e => {
        const el = e.target.closest('[data-tip-name]');
        if (!el || e.target.closest('.db-buy')) {
          if (!e.target.closest('.db-up-tip')) hide();
          return;
        }
        shown === el ? hide() : show(el);
      },
      true
    );
    dialog.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip-name]');
      if (el && el !== shown) show(el);
    });
    dialog.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip-name]');
      if (el && !el.contains(e.relatedTarget)) hide();
    });
    dialog.querySelector('.db-modal-body')?.addEventListener('scroll', hide, { passive: true });
  }
  // Levels the character page buys at once with the chosen buy amount (null: a one-time upgrade).
  charBuyInfo(cid, kind) {
    const state = this.state,
      howMany = this.buyN || 1,
      itemId = M.CHAR_ITEM[cid] || 'char_' + cid;
    if (kind === 'payout') {
      const level = M.itemLevel(state, itemId);
      if (howMany === 1) return { count: 1, cost: M.price(state, itemId, level) };
      const bulk = M.bulk(state, itemId, howMany);
      return bulk.count ? bulk : { count: 1, cost: M.price(state, itemId, level) };
    }
    if (!['spot', 'lp', 'foe'].includes(kind)) return null;
    const bulk = M.charBulk(state, cid, kind, howMany);
    return bulk.count ? bulk : { count: 1, cost: M.charUpCost(state, cid, kind) };
  }
  // HTML of a character page; rows are built with row() / tipRow() and bought through charBuyInfo and M.buyCharUp.
  charSheetHTML(cid) {
    const state = this.state,
      itemId = M.CHAR_ITEM[cid] || 'char_' + cid,
      item = M.ITEM[itemId],
      key = itemId === 'char_uc' ? 'uc' : String(cid),
      data = M.mods().chars[key],
      ups = M.charUps(state, cid),
      mods = M.mods();
    // A buy button with its price ('poor' when unaffordable), or OWNED.
    const btn = (kind, cost, owned, which = '') =>
      owned
        ? '<span class="db-owned">OWNED</span>'
        : `<button class="db-buy ${M.canAfford(state, cost) ? '' : 'poor'}" data-up="${kind}" ${which ? `data-which="${esc(which)}"` : ''}>${M.fmt(cost)}</button>`;
    // A buy button for the chosen buy amount (this.buyN) of a levelled upgrade.
    const mbtn = kind => {
      const info = this.charBuyInfo(cid, kind),
        howMany = this.buyN || 1;
      return `<button class="db-buy ${M.canAfford(state, info.cost) ? '' : 'poor'}" data-up="${kind}">${howMany === 1 ? '' : `<small>×${info.count}</small> `}${M.fmt(info.cost)}</button>`;
    };
    const amounts = `<div class="db-buy-amt db-sheet-amt" role="group" aria-label="How many to buy">${[1, 5, 10, 50, 'max'].map(amount => `<button data-amt="${amount}" class="${(this.buyN || 1) === amount ? 'on' : ''}">${amount === 'max' ? 'MAX' : '×' + amount}</button>`).join('')}</div>`;
    // One upgrade row: icon, title and text, then its button.
    const row = (icon, title, text, control) =>
      `<div class="db-up">${icon || '<span></span>'}<span class="db-up-text"><b>${title}</b><small>${text}</small></span>${control}</div>`;
    // Relics and curses show only their icon and name; press or hover one for its effect, like the shop's items (user, 2026-11-26).
    const tipRow = (icon, title, name, text, control) =>
      `<div class="db-up db-up-short" data-tip-name="${esc(name)}" data-tip-text="${esc(text)}" tabindex="0">${icon || '<span></span>'}<span class="db-up-text"><b>${title}</b></span>${control}</div>`;
    const levelOf = kind => ups[kind] || 0,
      maxOf = kind => M.CHAR_UP[kind].max;
    const pay = M.itemLevel(state, itemId),
      payMax = pay >= item.max,
      tip = M.tooltip(state, itemId);
    // The current bonus is shown, not only the first level's (Nori, Discord 2026-11-26).
    const who = itemId === 'char_uc' ? 'Ultimate Collector' : item.charName || 'this character',
      now = M.charWinPay(state, cid, pay),
      next = M.charWinPay(state, cid, pay + 1),
      spotOdds = level => `${(1 + M.SPOT_STEP * level).toFixed(1).replace(/\.0$/, '')}×`;
    const rows = [
      row(
        '',
        `Payout <small class="db-count">×${pay}</small>`,
        pay
          ? `Each ${esc(who)} win pays +${M.fmt(now)}${payMax ? '' : ` (next level +${M.fmt(next)})`}.`
          : `Each ${esc(who)} win pays +${M.fmt(next)} once bought; every level adds 15% more.`,
        payMax ? '<span class="db-owned">MAX</span>' : mbtn('payout')
      ),
      row(
        '',
        `Spotlight <small class="db-count">${levelOf('spot')}/${maxOf('spot')}</small>`,
        `Comes up in duels ${spotOdds(levelOf('spot'))} as often${levelOf('spot') < maxOf('spot') ? ` (next level ${spotOdds(levelOf('spot') + 1)})` : ''}.`,
        levelOf('spot') >= maxOf('spot') ? '<span class="db-owned">MAX</span>' : mbtn('spot')
      ),
      row(
        '',
        `Auto Bet Favourite`,
        `Auto Bet always backs ${esc(who)} when they duel.`,
        ups.fan
          ? `<button class="db-buy db-toggle ${ups.fanOff ? '' : 'on'}" data-up="fan-toggle">${ups.fanOff ? 'OFF' : 'ON'}</button>`
          : btn('fan', M.charUpCost(state, cid, 'fan'), false)
      ),
      data?.card
        ? row(
            '',
            `Signature Start`,
            `Starts every duel with ${esc(data.cardName)} ${data.field ? 'on the field' : 'in hand'} (when it is in the deck).`,
            btn('card', M.charUpCost(state, cid, 'card'), !!ups.card)
          )
        : '',
      row(
        '',
        `Iron Will <small class="db-count">${levelOf('lp')}/${maxOf('lp')}</small>`,
        `Starts with ${100 * (levelOf('lp') + 1)} more LP${levelOf('lp') ? ` (now +${100 * levelOf('lp')})` : ''}.`,
        levelOf('lp') >= maxOf('lp') ? '<span class="db-owned">MAX</span>' : mbtn('lp')
      ),
      row(
        '',
        `Intimidation <small class="db-count">${levelOf('foe')}/${maxOf('foe')}</small>`,
        `Opponents start with ${100 * (levelOf('foe') + 1)} fewer LP${levelOf('foe') ? ` (now −${100 * levelOf('foe')})` : ''}.`,
        levelOf('foe') >= maxOf('foe') ? '<span class="db-owned">MAX</span>' : mbtn('foe')
      )
    ];
    const relics = (data?.relics || [])
      .map(key => {
        const relic = mods.relics[key];
        if (!relic) return '';
        return tipRow(
          relic.art
            ? `<img class="db-up-art" loading="lazy" alt="" src="${esc(assetURL('assets/relics/' + relic.art))}">`
            : relic.artCard
              ? `<img class="db-up-art card" loading="lazy" alt="" src="${esc(assetURL('assets/cards-thumb/' + relic.artCard + '.jpg'))}" data-full="${esc(assetURL('assets/cards/' + relic.artCard + '.jpg'))}">`
              : '',
          esc(relic.name) + (relic.shadow ? ' <small class="db-shadow-tag">Shadow relic</small>' : ''),
          relic.name,
          relic.text,
          btn('relic', M.charUpCost(state, cid, 'relic'), M.copies(ups.relics, key) >= 1, key)
        );
      })
      .join('');
    // Fused Relic: once all three relics are bought, a super expensive fused relic from the main game's pool that suits this
    // character (picked by simulation; user, 2026-11-27).
    const fusedRelic = data?.fused && mods.relics[data.fused],
      fused =
        fusedRelic && M.allRelics(state, cid)
          ? tipRow(
              fusedRelic.art
                ? `<img class="db-up-art db-fused-glow" loading="lazy" alt="" src="${esc(assetURL('assets/relics/' + fusedRelic.art))}">`
                : fusedRelic.artCard
                  ? `<img class="db-up-art card db-fused-glow" loading="lazy" alt="" src="${esc(assetURL('assets/cards-thumb/' + fusedRelic.artCard + '.jpg'))}">`
                  : '',
              esc(fusedRelic.name) + ' <small class="db-fused-tag">Fused relic</small>',
              fusedRelic.name,
              fusedRelic.text,
              btn('fused', M.charUpCost(state, cid, 'fused'), !!ups.fused)
            )
          : '';
    const curses = (data?.curses || [])
      .map(key => {
        const curse = mods.curses[key];
        if (!curse) return '';
        return tipRow(
          `<span class="db-curse-art"><img alt="" src="${esc(assetURL(curse.icon))}"${curse.filter ? ` style="filter:${esc(curse.filter)}"` : ''}></span>`,
          esc(curse.name) +
            (M.modLimit('curse', key) > 1
              ? ` <small class="db-count">${M.copies(ups.curses, key)}/${M.modLimit('curse', key)}</small>`
              : ''),
          curse.name,
          'On their opponent: ' + curse.text,
          btn('curse', M.charUpCost(state, cid, 'curse'), M.copies(ups.curses, key) >= M.modLimit('curse', key), key)
        );
      })
      .join('');
    const sleeveKey = M.charSleeve(state, cid),
      chosen = sleeveKey && this.sleeveList().find(entry => entry.key === sleeveKey);
    const sleeve = `<button class="db-sheet-sleeve" data-up="sleeve"><img alt="" src="${esc(chosen ? chosen.src : assetURL(CARD_BACK))}"><span><b>Sleeve</b><small>${esc(chosen ? chosen.name : 'Normal card back')}</small></span></button>`;
    return `<div class="db-sheet-head"><img alt="" src="${esc(assetURL('assets/' + item.portrait))}"><div>${this.pool
      .filter(deck => deck.id === cid)
      .map(deck => this.tierChip(deck.label))
      .join(
        ''
      )}</div>${sleeve}</div>${amounts}<div class="db-up-grid">${rows.join('')}</div>${relics ? `<h3>Relics</h3><div class="db-up-grid">${relics}${fused}</div>` : ''}${curses ? `<h3>Curses</h3><div class="db-up-grid">${curses}</div>` : ''}`;
  }
  // ---- shop ----
  renderShop() {
    // Category tabs, always shown; each lists its items from the dearest first price at the top to the cheapest at the
    // bottom (user, 2026-11-26). Dear items appear later anyway (M.revealed).
    const state = this.state,
      all = M.visibleItems(state);
    this.shopIds = all.map(item => item.id).join();
    const rosterOn =
      state.rosterPicks > 0 || M.ROSTER_TIERS.some(tier => M.rosterOf(state, tier).length) || state.destinyPlayed > 0;
    const categories = M.CATEGORIES.map(category => category[0]).filter(category =>
      category === 'Characters' ? rosterOn : all.some(item => M.categoryOf(item.id) === category)
    );
    if (!categories.includes(this.shopTab)) this.shopTab = categories[0];
    // One shop tab button.
    const tab = category =>
      `<button role="tab" data-db="shop-tab" data-cat="${esc(category)}" aria-selected="${category === this.shopTab}" class="${category === this.shopTab ? 'on' : ''}">${esc(category)}<i></i></button>`;
    const amounts =
      this.shopTab === 'Characters'
        ? ''
        : `<div class="db-tabrow db-buy-amt" role="group" aria-label="How many to buy">${[1, 5, 10, 50, 'max'].map(amount => `<button data-db="buy-amt" data-n="${amount}" class="${(this.buyN || 1) === amount ? 'on' : ''}">${amount === 'max' ? 'MAX' : '×' + amount}</button>`).join('')}</div>`;
    this.el.tabs.innerHTML =
      M.TAB_ROWS.map(row => row.filter(category => categories.includes(category)))
        .filter(row => row.length)
        .map(row => `<div class="db-tabrow">${row.map(tab).join('')}</div>`)
        .join('') + amounts;
    const items = all
      .filter(item => M.categoryOf(item.id) === this.shopTab)
      .sort((a, b) => M.itemCost(b.id, 0) - M.itemCost(a.id, 0));
    this.el.shop.innerHTML = this.shopTab === 'Characters' ? this.rosterTab() : this.shopRows(items);
    this.paintAfford();
  }
  // The upgrade's effect in one line, shown under its name (the hover/tap tooltip still has the numbers).
  itemDesc(id) {
    try {
      const lines = M.tooltip(this.state, id);
      return lines.find(line => !/^(Now|Next level): /.test(line)) || '';
    } catch {
      return '';
    }
  }
  // HTML of the shop rows for one tab, dearest first; each row's data-item is what the tooltip and buy handlers look up.
  shopRows(items) {
    const state = this.state;
    return (
      items
        .map(item => {
          const level = M.itemLevel(state, item.id),
            maxed = level >= item.max,
            cost = maxed ? 0 : M.price(state, item.id, level);
          return `<div class="db-item ${item.kind}" data-item="${item.id}"><span class="db-icon">${item.portrait ? `<img class="face" loading="lazy" decoding="async" alt="" src="${esc(assetURL('assets/' + item.portrait))}">` : item.art ? `<img class="relic" loading="lazy" decoding="async" alt="" src="${esc(assetURL('assets/relics/' + item.art + '.png'))}">` : `<img loading="lazy" decoding="async" alt="" src="${assetURL('assets/cards-thumb/' + item.icon + '.jpg')}" data-full="${assetURL('assets/cards/' + item.icon + '.jpg')}">`}</span><span class="db-item-text"><b><span class="db-item-name" title="${esc(item.name)}">${esc(item.name)}</span>${item.kind !== 'opener' || item.max > 1 ? ` <small class="db-count">${item.max === Infinity ? '×' + level : level + '/' + item.max}</small>` : ''}</b><small class="db-item-desc">${esc(this.itemDesc(item.id))}</small></span>${maxed && item.keep ? `<button class="db-buy db-toggle ${M.isOn(state, item.id) ? 'on' : ''}" data-db="toggle-item" data-id="${item.id}">${M.isOn(state, item.id) ? 'ON' : 'OFF'}</button>` : `<button class="db-buy" data-db="buy" data-id="${item.id}" ${maxed ? 'disabled' : ''}>${maxed ? 'MAX' : this.buyLabel(item.id)}</button>`}</div>`;
        })
        .join('') || '<p class="db-empty">Win a bet to open the shop.</p>'
    );
  }
  // What the buy button says and costs for the chosen amount (×1 shows the plain price).
  // Expansion items (boards, brackets) and one-time items always buy one at a time, at their plain price (user, 2026-11-27).
  single(id) {
    const item = M.ITEM[id];
    return !item || item.max <= 1 || item.kind === 'opener' || M.categoryOf(id) === 'Expansion';
  }
  // Count and total cost of a buy at the chosen amount (this.buyN, 'max' allowed); falls back to one level when none is affordable in bulk.
  buyInfo(id) {
    const state = this.state,
      howMany = this.single(id) ? 1 : this.buyN || 1,
      level = M.itemLevel(state, id);
    if (howMany === 1) return { count: 1, cost: M.price(state, id, level) };
    const bulk = M.bulk(state, id, howMany);
    return bulk.count ? bulk : { count: 1, cost: M.price(state, id, level) };
  }
  // Text of a buy button: the plain price at x1, else the count and the total.
  buyLabel(id) {
    const howMany = this.single(id) ? 1 : this.buyN || 1,
      info = this.buyInfo(id);
    return howMany === 1 ? M.fmt(info.cost) : `<small>×${info.count}</small> ${M.fmt(info.cost)}`;
  }
  // Greys out unaffordable buy buttons, refreshes bulk prices and marks tabs that hold something affordable.
  paintAfford() {
    for (const button of this.el.shop.querySelectorAll('.db-buy[data-id]:not(.db-toggle)')) {
      const id = button.dataset.id,
        level = M.itemLevel(this.state, id);
      if (level >= M.ITEM[id].max) continue;
      const info = this.buyInfo(id);
      button.classList.toggle('poor', !M.canAfford(this.state, info.cost));
      if ((this.buyN || 1) !== 1) {
        const label = this.buyLabel(id);
        if (button.dataset.html !== label) {
          button.dataset.html = label;
          button.innerHTML = label;
        }
      }
    }
    // A dot on each tab that has something you can buy right now.
    const affordableTabs = new Set(
      M.visibleItems(this.state)
        .filter(item => {
          const level = M.itemLevel(this.state, item.id);
          return level < item.max && M.canAfford(this.state, M.price(this.state, item.id, level));
        })
        .map(item => M.categoryOf(item.id))
    );
    for (const tab of this.el.tabs?.querySelectorAll('button') || [])
      tab.classList.toggle('can', affordableTabs.has(tab.dataset.cat));
  }
  // Rebuilds the shop when the visible items changed, else only repaints affordability.
  refreshShop() {
    const ids = M.visibleItems(this.state)
      .map(item => item.id)
      .join();
    if (ids !== this.shopIds) this.renderShop();
    else this.paintAfford();
  }
  // Uses a cheat button shown on a board (the replay's cheat kinds, e.g. heal, draw): plays its sound and applies it to the replay.
  useCheat(el) {
    const replay = el.replay,
      kind = el.dataset.kind;
    el.remove();
    if (kind === 'fire') this.sear();
    else
      this.boardSound(
        {
          heal: 'assets/sfx/count-lp-heal.wav',
          draw: 'assets/sfx/deck-select.wav',
          exodia: 'assets/sfx/perfect-chime.wav'
        }[kind] || 'assets/sfx/shop-select.wav',
        0.8
      );
    if (el.classList.contains('stay')) {
      (this.state.tips || (this.state.tips = {}))[kind] = true;
      this.root.querySelector('.db-tip')?.remove();
      if (replay) replay.hold = 0;
    }
    if (!replay || replay.done) return;
    replay.cheat(kind, el.view);
  }
  // ---- cheer bar (user, 2026-11-28): taps on the duels fill it; full, all income doubles for a while, with stage lights ----
  // One clock step of the cheer bar; passes any bar event (full, ended) to cheerEvent.
  cheerStep(dt) {
    const state = this.state,
      barEvent = M.cheerTick(state, dt / 1000);
    if (barEvent) this.cheerEvent(barEvent);
    this.paintCheer();
  }
  // A tap on a duel: adds to the cheer bar and pays applause coins; ignored during a Destiny Duel or a pending regress.
  cheerTap(e) {
    if (this.destiny || this.state.pendingRun) return;
    const coins = M.tapCoins(this.state);
    if (coins) this.gain(coins); // Applause
    const barEvent = M.cheerTap(this.state);
    this.dirty = true;
    if (barEvent) this.cheerEvent(barEvent);
    this.paintCheer();
    this.cheerFx(e);
    this.cheerBlip();
  }
  // Attack swoosh in Destiny Duels: a quick noise sweep, follows the sound volume.
  swoosh() {
    const volume = this.volume?.() || 0;
    if (!volume || this.state.settings.fx === 'off' || document.hidden) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = this.blipCtx || (this.blipCtx = new AudioContextClass());
      if (ctx.state === 'suspended') ctx.resume();
      const buf =
        this.swooshBuf ||
        (this.swooshBuf = (() => {
          const sampleRate = ctx.sampleRate,
            frames = Math.floor(sampleRate * 0.32),
            noise = ctx.createBuffer(1, frames, sampleRate),
            samples = noise.getChannelData(0);
          for (let i = 0; i < frames; i++) {
            const progress = i / frames;
            samples[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * Math.min(1, progress * 1.6)) ** 2;
          }
          return noise;
        })()); // made once
      const start = ctx.currentTime,
        src = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain();
      src.buffer = buf;
      filter.type = 'bandpass';
      filter.Q.value = 1.4;
      filter.frequency.setValueAtTime(400, start);
      filter.frequency.exponentialRampToValueAtTime(2600, start + 0.22);
      gain.gain.value = 0.35 * volume;
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(start);
    } catch {}
  }
  // Burn cheat (user, 2026-11-29: like a sear or a damage hit): a sizzle (crackling high noise) over a short low thump.
  sear() {
    const volume = this.volume?.() || 0;
    if (!volume || this.state.settings.fx === 'off' || document.hidden) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = this.blipCtx || (this.blipCtx = new AudioContextClass());
      if (ctx.state === 'suspended') ctx.resume();
      const buf =
        this.searBuf ||
        (this.searBuf = (() => {
          const sampleRate = ctx.sampleRate,
            frames = Math.floor(sampleRate * 0.7),
            noise = ctx.createBuffer(1, frames, sampleRate),
            samples = noise.getChannelData(0);
          for (let i = 0; i < frames; i++) {
            const time = i / sampleRate,
              env = Math.min(1, time / 0.01) * Math.exp(-time / 0.28),
              crackle = Math.random() < 0.02 ? 3 : 1;
            samples[i] = (Math.random() * 2 - 1) * env * crackle * 0.5;
          }
          return noise;
        })()); // made once
      const start = ctx.currentTime,
        src = ctx.createBufferSource(),
        highpass = ctx.createBiquadFilter(),
        gain = ctx.createGain();
      src.buffer = buf;
      highpass.type = 'highpass';
      highpass.frequency.setValueAtTime(1800, start);
      highpass.frequency.exponentialRampToValueAtTime(3800, start + 0.6);
      gain.gain.value = 0.55 * volume;
      src.connect(highpass).connect(gain).connect(ctx.destination);
      src.start(start);
      const thump = ctx.createOscillator(),
        thumpGain = ctx.createGain();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(150, start);
      thump.frequency.exponentialRampToValueAtTime(45, start + 0.18);
      thumpGain.gain.setValueAtTime(0.7 * volume, start);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, start + 0.22);
      thump.connect(thumpGain).connect(ctx.destination);
      thump.start(start);
      thump.stop(start + 0.25);
    } catch {}
  }
  // A soft clap per cheer tap (user, 2026-11-29: very non-obnoxious, goes with the clapping hands), made in WebAudio so fast
  // tapping never takes the game's sound voices; at most one every 55 ms, silent when sound or effects are off.
  cheerBlip() {
    const volume = this.volume?.() || 0;
    if (!volume || this.state.settings.fx === 'off' || document.hidden) return;
    const now = performance.now();
    if (now - (this.lastBlip || 0) < 55) return;
    this.lastBlip = now;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      const ctx = this.blipCtx || (this.blipCtx = new AudioContextClass());
      if (ctx.state === 'suspended') ctx.resume();
      // A soft clap: a short burst of noise through a band-pass filter, its pitch a little different each time.
      // Three different hand claps (user, 2026-11-29), never the same one twice in a row, so fast taps sound like applause:
      // each is a few tiny bursts (the palms meeting) and a short room tail, with its own spacing, brightness and length.
      if (!this.claps) {
        const sampleRate = ctx.sampleRate,
          makeClap = (hits, tail, len) => {
            const frames = Math.floor(sampleRate * len),
              buf = ctx.createBuffer(1, frames, sampleRate),
              samples = buf.getChannelData(0);
            for (let i = 0; i < frames; i++) {
              const time = i / sampleRate;
              let env = 0;
              for (const at of hits) if (time >= at) env += Math.exp(-(time - at) / 0.0026);
              env += 0.3 * Math.exp(-time / tail);
              samples[i] = (Math.random() * 2 - 1) * Math.min(1, env);
            }
            return buf;
          };
        this.claps = [
          { buf: makeClap([0, 0.006, 0.013], 0.03, 0.14), freq: 1250, q: 0.9 },
          { buf: makeClap([0, 0.009], 0.022, 0.11), freq: 1900, q: 1.2 },
          { buf: makeClap([0, 0.004, 0.011, 0.019], 0.04, 0.17), freq: 950, q: 0.7 }
        ];
      }
      let pick = Math.floor(Math.random() * 3);
      if (pick === this.lastClap) pick = (pick + 1) % 3;
      this.lastClap = pick;
      const clap = this.claps[pick];
      const start = ctx.currentTime,
        src = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain();
      src.buffer = clap.buf;
      src.playbackRate.value = 0.95 + Math.random() * 0.1;
      filter.type = 'bandpass';
      filter.frequency.value = clap.freq * (0.92 + Math.random() * 0.16);
      filter.Q.value = clap.q;
      gain.gain.setValueAtTime(0.85 * volume, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + clap.buf.duration);
      src.connect(filter).connect(gain).connect(ctx.destination);
      src.start(start);
      src.stop(start + clap.buf.duration + 0.01);
    } catch {}
  }
  // Visual answer to a cheer tap (user, 2026-11-28): flashes the bar and floats a pop up from the tap (at most every 90 ms, so
  // fast tapping stays cheap on phones; none with coin effects off or in Performance mode).
  cheerFx(e) {
    if (this.perf()) return;
    const flash = this.cheerFlash || (this.cheerFlash = this.cheerEl?.querySelector('b'));
    flash?.animate?.([{ opacity: 0.55 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' }); // no forced reflow per tap
    if (!e || this.state.settings.fx === 'off') return;
    // Also while the bar is full: every tap answers.
    const now = performance.now();
    if (now - (this.lastCheerFx || 0) < 90) return;
    this.lastCheerFx = now;
    const pop = document.createElement('i');
    pop.className = 'db-cheer-pop';
    pop.innerHTML = CHEER_POPS[(this.popAt = ((this.popAt || 0) + 1) % 2)];
    pop.style.left = e.clientX + 'px';
    pop.style.top = e.clientY + 'px';
    pop.style.setProperty('--dx', (Math.random() * 30 - 15).toFixed(0) + 'px');
    document.body.append(pop);
    setTimeout(() => pop.remove(), 900);
  }
  // The frenzy announcement in the game's GODLIKE finisher style (user, 2026-11-29): gradient letters, no box.
  cheerBanner() {
    const col = this.root.querySelector('.db-stage-col');
    if (!col || this.perf()) return;
    col.querySelector('.db-cheer-banner')?.remove();
    const word = 'CHEER!',
      banner = document.createElement('div');
    banner.className = 'db-cheer-banner';
    const boost = M.cheerBoost(this.state);
    banner.innerHTML = `<span class="word" data-text="${word}">${[...word].map(letter => `<b>${letter}</b>`).join('')}</span><small>${boost === 2 ? 'DOUBLE INCOME' : `INCOME ×${boost}`}</small>`;
    col.append(banner);
    setTimeout(() => banner.remove(), 2600);
  }
  // Applause while the bar is full (user, 2026-11-29: it keeps going until the bar is empty): CC0 "Well Done" by qubodup
  // (OpenGameArt) on loop, fading out when the double income ends. Follows the sound volume; off with coin effects off.
  // One seamless loop (user, 2026-11-29): three copies of the CC0 clip a third apart, mixed into one file
  // (sfx/cheer-applause-loop.ogg), so it sounds like a bigger crowd with no break. Fades out when the bar runs out.
  applause(on) {
    const audio = this.applauseEl || (this.applauseEl = Object.assign(new Audio(), { loop: true, preload: 'auto' }));
    clearInterval(this.applauseFade);
    // Off with Cheer music off too (Onre64, Discord 2026-12-09: unticking it left the clapping on; user: "Jubelmusik should also remove them").
    if (on) {
      const volume = this.volume?.() || 0;
      if (!volume || this.state.settings.fx === 'off' || this.state.settings.noCheerMusic || document.hidden) return;
      if (!audio.src) audio.src = assetURL('assets/sfx/cheer-applause-loop.ogg');
      balancedVolume(audio, volume, 0.85);
      if (audio.paused) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      }
      return;
    }
    if (audio.paused) return;
    const from = audio.volume,
      t0 = performance.now();
    this.applauseFade = setInterval(() => {
      const progress = Math.min(1, (performance.now() - t0) / 600);
      audio.volume = from * (1 - progress);
      if (progress >= 1) {
        clearInterval(this.applauseFade);
        audio.pause();
      }
    }, 50);
  }
  // Cheer bar events: 'start' turns on the frenzy look, applause and banner; anything else (the end) turns them off.
  cheerEvent(barEvent) {
    const section = this.root.querySelector('.duel-bets');
    if (barEvent === 'start') {
      section?.classList.add('db-frenzy');
      this.applause(true);
      this.cheerBanner();
    } else {
      section?.classList.remove('db-frenzy');
      this.applause(false);
    }
    this.dirty = true;
  }
  // Draws the cheer bar (fill or remaining time) and swaps the music for the cheer track while it is full, unless Cheer music is off.
  paintCheer() {
    const state = this.state,
      bar = this.cheerEl || (this.cheerEl = this.root.querySelector('.db-cheer'));
    if (!bar) return;
    const on = (state.cheerLeft || 0) > 0,
      fill = on ? state.cheerLeft / M.cheerTime(state) : state.cheer || 0;
    // Settings › Sound › Cheer music (Figgy, Discord 2026-12-01): off, a full bar never swaps the music for the cheer track;
    // turned off while it plays, the next paint hands the music back.
    const music = on && !state.settings.noCheerMusic;
    if (music !== !!this.frenzyOn) {
      this.frenzyOn = music;
      try {
        this.onFrenzy?.(music);
      } catch {}
    }
    if (document.hidden) return; // background catch-up: paint when visible again
    const key = (on ? 'f' : 'c') + Math.round(fill * 50);
    if (bar.dataset.k === key) return;
    bar.dataset.k = key;
    bar.classList.toggle('on', on);
    bar.firstChild.style.transform = `scaleX(${fill.toFixed(3)})`;
    bar.style.setProperty('--g', on ? 1 : fill.toFixed(2));
    bar.title = on
      ? `Income ×${M.cheerBoost(state)} · ${Math.ceil(state.cheerLeft)}s`
      : `Cheer ${Math.floor(fill * 100)}%`; // no text on the bar itself (user, 2026-11-28)
    const section = this.sectionEl || (this.sectionEl = this.root.querySelector('.duel-bets'));
    section?.classList.toggle('db-frenzy', on);
    section?.classList.toggle('db-frenzy-lite', on && this.state.settings.fx !== 'full');
  } // coin effects off: border only, no moving lights
  // First-time tips (user, 2026-11-29): cheering, and each cheat the first time its icon pops up. One at a time.
  onceTip(key, title, text, onClose) {
    const state = this.state;
    if (state.tips?.[key] || this.root.querySelector('.db-tier-tip')) return false;
    const el = document.createElement('div');
    el.className = 'db-tier-tip db-tip';
    el.innerHTML = `<b>${esc(title)}</b><p>${text}</p><button type="button">Got it</button>`;
    el.querySelector('button').onclick = () => {
      (state.tips || (state.tips = {}))[key] = true;
      this.dirty = true;
      el.remove();
      onClose?.();
    };
    this.root.querySelector('.duel-bets').append(el);
    return true;
  }
  // Players who finished the tutorial before the upgrades button and the D button existed get those two pages once.
  menusTip() {
    const state = this.state,
      host = this.root?.querySelector?.('.duel-bets');
    if (
      !host ||
      state.tips?.menus ||
      !state.tips?.cheer ||
      this.destiny ||
      this.root.querySelector('.db-tier-tip,.db-ready,dialog[open]')
    )
      return false;
    const pages = MENU_PAGES(),
      el = document.createElement('div');
    el.className = 'db-tier-tip db-tip db-tutorial';
    let page = 0;
    // Draws page `page` with its counter and the button to the next page (closing on the last).
    const paint = () => {
      const [title, body] = pages[page],
        last = page === pages.length - 1;
      el.innerHTML = `<b>${esc(title)}</b>${body}<div class="db-tut-foot"><span>${page + 1} / ${pages.length}</span><button type="button">${last ? 'Got it' : 'Next'}</button></div>`;
      el.querySelector('button').onclick = () => {
        if (!last) {
          page++;
          paint();
          return;
        }
        (state.tips || (state.tips = {})).menus = true;
        this.dirty = true;
        el.remove();
      };
    };
    paint();
    host.append(el);
    return true;
  }
  // First-time tutorial (user, 2026-11-29): cheering, then the cheats. Once the first bet's duel is playing (after the tier
  // tip), or straight away when the first cheat icon pops up (that board waits). Each sentence is one text node, so the
  // game's translations match it whole.
  cheerTip() {
    const state = this.state;
    if (state.tips?.cheer || !(state.stats.bets >= 1) || !state.tierTip || this.destiny) return;
    if (this.boards.some(board => board.phase === 'play' && board.replay?.pick != null)) this.cheerTutorial();
  }
  // The Cheering tutorial window (pages for the bar and the cheat icons); returns false when it was seen already or another tip is open.
  cheerTutorial(onClose) {
    const state = this.state;
    if (state.tips?.cheer || this.root.querySelector('.db-tier-tip')) return false;
    // A cheat's strength now (cheatAmount), for the tutorial texts.
    const amount = kind => M.cheatAmount(state, kind),
      icon = kind => `<i class="db-tut-icon ${kind}">${CHEAT_ICONS[kind]}</i>`,
      drawCount = amount('draw');
    const pages = [
      [
        'Cheering',
        `<p>${esc('Tap anywhere on the duels to cheer. It is optional: the duels play on by themselves.')}</p><p>${esc('Each tap fills the cheer bar above the duels.')}</p><p>${esc('When it is full, all your income is multiplied for 10 seconds (×2 at first).')}</p><p>${esc('The Cheer tab has upgrades: stronger taps, a crowd that fills the bar by itself, a bigger multiplier and more.')}</p>`
      ],
      [
        'Cheats',
        `<p>${esc('During duels you bet on, cheat icons pop up now and then. Tap one before it fades.')}</p><ul class="db-tut-list">
    <li>${icon('fire')}<span>${esc(`Fire: the opponent of your duelist takes ${amount('fire')} damage.`)}</span></li>
    <li>${icon('heal')}<span>${esc(`Heal: your duelist gains ${amount('heal')} LP.`)}</span></li>
    <li>${icon('draw')}<span>${esc(drawCount > 1 ? `Hand (rare): your duelist draws ${drawCount} cards.` : 'Hand (rare): your duelist draws a card.')}</span></li>
    <li>${icon('exodia')}<span>${esc('Exodia (very rare): your duelist wins the duel.')}</span></li></ul><p>${esc('A cheat lands at the next phase change of the duel, so it takes effect almost at once.')}</p>`
      ],
      ...MENU_PAGES()
    ];
    const el = document.createElement('div');
    el.className = 'db-tier-tip db-tip db-tutorial';
    let page = 0;
    // Draws page `page`, as in the menu tutorial above.
    const paint = () => {
      const [title, body] = pages[page],
        last = page === pages.length - 1;
      el.innerHTML = `<b>${esc(title)}</b>${body}<div class="db-tut-foot"><span>${page + 1} / ${pages.length}</span><button type="button">${last ? 'Got it' : 'Next'}</button></div>`;
      el.querySelector('button').onclick = () => {
        if (!last) {
          page++;
          paint();
          return;
        }
        const t = state.tips || (state.tips = {});
        for (const k of ['cheer', 'fire', 'heal', 'draw', 'exodia', 'menus']) t[k] = true;
        this.dirty = true;
        el.remove();
        onClose?.();
      };
    };
    paint();
    this.root.querySelector('.duel-bets').append(el);
    return true;
  }
  // First time each cheat icon appears: the board holds (replay.hold) and a tip explains it until the icon is tapped.
  cheatTip(kind, replay, icon) {
    if (this.state.tips?.[kind]) return false;
    const text = {
      fire: `A Fire cheat popped up! Tap it and the opponent of the duelist you bet on takes ${M.cheatAmount(this.state, 'fire')} damage right away.`,
      heal: `A Heal cheat popped up! Tap it and the duelist you bet on gains ${M.cheatAmount(this.state, 'heal')} LP right away.`,
      draw: 'A Draw cheat popped up! These are rare. Tap it and the duelist you bet on draws a card right away.',
      exodia: 'Exodia appeared! This is very rare. Tap it and the duelist you bet on wins the duel on the spot.'
    }[kind];
    replay.hold = Infinity;
    icon.classList.add('stay');
    // Never more than 20 s: a tip that cannot be seen or closed must not freeze the duel (itch.io feedback, 2026-11-29).
    setTimeout(() => {
      if (replay.hold === Infinity) replay.hold = 0;
    }, 20000);
    // Lets the duel go on, and removes the icon after CHEAT_LIFE.
    const release = () => {
      if (replay.hold === Infinity) replay.hold = 0;
      icon.classList.remove('stay');
      setTimeout(() => icon.remove(), CHEAT_LIFE);
    };
    // Not yet seen the tutorial: it explains every cheat now, while this board waits.
    if (!this.state.tips?.cheer) {
      if (this.cheerTutorial(release)) return true;
      replay.hold = 0;
      icon.classList.remove('stay');
      return false;
    }
    const shown = this.onceTip(kind, 'Cheats', esc(text), () => {
      if (replay.hold === Infinity) replay.hold = 0;
      icon.classList.remove('stay');
      setTimeout(() => icon.remove(), CHEAT_LIFE);
    });
    if (!shown) {
      replay.hold = 0;
      icon.classList.remove('stay');
      return false;
    }
    return true;
  }
  // First betting screen: what the tier badges mean (user, 2026-11-28; Krem on Discord).
  tierTip() {
    if (this.state.tierTip || !(this.state.stats.bets >= 1) || this.root.querySelector('.db-tier-tip')) return;
    const el = document.createElement('div');
    el.className = 'db-tier-tip';
    el.innerHTML = `<b>Tiers</b><p>${esc(TIER_TIP)}</p><button data-db="tier-tip-ok">Got it</button>`;
    this.root.querySelector('.duel-bets').append(el);
  }
  // ---- money ----
  // What a bet cost: a red "−1" that drops from where the bet was placed (beside the total when that is off screen).
  spendFx(amount, from) {
    if (!(amount > 0) || !this.el || this.state.settings.fx === 'off' || this.perf()) return;
    const shown = from && from.isConnected && from.getClientRects().length,
      layer = this.el.fx,
      box = layer.getBoundingClientRect(),
      anchor = (shown ? from : this.el.total).getBoundingClientRect();
    const pop = document.createElement('div');
    pop.className = 'db-pop db-cost';
    pop.textContent = '−' + M.fmt(amount);
    pop.style.left = anchor.left - box.left + anchor.width / 2 + 'px';
    pop.style.top = anchor.top - box.top + (shown ? anchor.height * 0.22 : anchor.height) + 'px';
    layer.append(pop);
    pop
      .animate(
        [
          { opacity: 0, translate: '-50% -6px' },
          { opacity: 1, translate: '-50% 0', offset: 0.15 },
          { opacity: 1, translate: '-50% 8px', offset: 0.7 },
          { opacity: 0, translate: '-50% 22px' }
        ],
        { duration: 1300, easing: 'ease-out' }
      )
      .finished.catch(() => {})
      .finally(() => pop.remove());
  }
  // Pays money: applies the cheer multiplier, adds it, shows the coin effect and refreshes the shop.
  gain(amount, { from = null, size = 'small', label = '' } = {}) {
    if (!(amount > 0)) return;
    amount *= M.cheerMult(this.state); // cheer bar: double income
    M.earn(this.state, amount);
    this.dirty = true;
    this.fx(amount, from, size, label);
    this.paintTotal();
    this.refreshShop();
  }
  // Updates the money number (the star count too): jumps at once when asked, or when animation is off, else counts up.
  paintTotal(now = false) {
    this.paintStar();
    if (this.state.settings.infinite) {
      this.el.total.textContent = '∞';
      return;
    }
    const target = this.state.coins;
    if (now || motion() === 0 || this.perf()) {
      this.shown = target;
      this.el.total.textContent = M.fmt(target);
      return;
    }
    if (this.counting) return;
    this.counting = true;
    const from = this.shown,
      start = performance.now();
    // One frame of the coin counter's 450 ms ease-out toward the current coins.
    const step = time => {
      if (!this.el) return;
      const progress = Math.min(1, (time - start) / 450),
        goal = this.state.coins;
      this.shown = from + (goal - from) * (1 - (1 - progress) ** 3);
      this.el.total.textContent = M.fmt(this.shown);
      if (progress < 1) requestAnimationFrame(step);
      else {
        this.counting = false;
        this.shown = goal;
        this.el.total.textContent = M.fmt(goal);
        if (goal !== target) this.paintTotal();
      }
    };
    requestAnimationFrame(step);
  }
  // ---- effects ----
  sound(path, gain = 1) {
    const volume = this.volume?.() || 0;
    if (!volume || document.hidden) return;
    this.voices ??= Array.from({ length: 5 }, () => new Audio());
    const audio = this.voices[(this.voiceAt = ((this.voiceAt || 0) + 1) % this.voices.length)];
    audio.pause();
    audio.src = assetURL(path);
    balancedVolume(audio, volume, gain);
    audio.play().catch(() => {});
  }
  // True when 7 or more boards share the screen (an opened bracket shows 9).
  crowded() {
    return (this.openBracket ? 9 : this.boards.length) >= 7;
  }
  // A purchase can change what a win pays: the boards' headers show the new amount at once.
  paintStakes() {
    for (const board of this.boards || []) if (board.view) board.view.setStakes(board.stakeText());
  }
  // Plays a board sound; the same sound is rate-limited (150 ms, 400 ms with more than 4 boards) and quieter on crowded screens.
  boardSound(path, gain = 1) {
    if (this.state.settings.fx === 'off') return;
    const many = (this.openBracket ? 9 : this.boards.length) > 4,
      now = performance.now();
    this.lastSfx ??= {};
    if (now - (this.lastSfx[path] || 0) < (many ? 400 : 150)) return;
    this.lastSfx[path] = now;
    this.sound(path, gain * (many ? 0.6 : 1));
  }
  // Coin effect for money earned: loudness is relative to the last ~2 seconds of income; the size and look depend on effects, motion and Performance settings.
  fx(amount, from, size, label) {
    const fxOn = this.state.settings.fx,
      motionLevel = motion(),
      now = performance.now();
    // Coin sounds are as loud as the coin is big, compared with what was earned over the last ~2 seconds.
    this.recentCoins = (this.recentCoins || []).filter(entry => now - entry[0] < 2000);
    this.recentCoins.push([now, amount]);
    const average = this.recentCoins.reduce((sum, entry) => sum + entry[1], 0) / this.recentCoins.length,
      loud = Math.max(0.15, Math.min(1, Math.sqrt(amount / average) / 1.3));
    // Settings › Sound › Coin sounds (Discord, 2026-12-01: "I need a setting for disabling coin sounds"): off, money coming in
    // is silent (pickups, counting, the big-win ding); jackpot fanfares and purchase sounds still play.
    const coins = !this.state.settings.noCoins;
    if (size === 'small') {
      if (now - (this.lastTick || 0) > 180) {
        this.lastTick = now;
        if (fxOn !== 'off' && coins)
          this.sound('sound/coin-pickup' + ['', '-2', '-3'][Math.floor(Math.random() * 3)] + '.wav', 0.4 * loud);
      }
    } else if (size === 'medium') {
      if (coins) this.sound('assets/sfx/count-coins.wav', 0.95 * Math.max(0.35, loud));
    } else if (size === 'jackpot' || coins) {
      this.sound(size === 'jackpot' ? 'assets/sfx/pack-rare.mp3' : 'assets/sfx/perfect-chime.wav', 1.1);
      setTimeout(() => this.sound('assets/sfx/reward-ding.wav', 1), 220);
    }
    if (fxOn === 'off' || motionLevel === 0 || !this.el || this.perf()) return; // Performance mode: the sounds only
    // Pop from where the money came from; a source that is not on screen (another bracket) pops beside the total.
    const shown = from && from.isConnected && from.getClientRects().length,
      layer = this.el.fx,
      box = layer.getBoundingClientRect(),
      anchor = (shown ? from : this.el.total).getBoundingClientRect();
    if (!shown && size === 'small') return;
    // Each new pop from the same place takes the next lane up, plus a little jitter, so pops never stack exactly.
    this.lanes ??= new WeakMap();
    const key = shown ? from : this.el.total,
      lane = ((this.lanes.get(key) || 0) + 1) % 5;
    this.lanes.set(key, lane);
    const popX = anchor.left - box.left + anchor.width * (0.5 + (Math.random() - 0.5) * (size === 'small' ? 0.5 : 0.3)),
      popY =
        anchor.top -
        box.top +
        anchor.height * (size === 'small' ? 0.55 : 0.48) -
        lane * (size === 'small' ? 13 : 24) +
        (Math.random() - 0.5) * 8;
    // Small: a floating "+0.3". Medium: "+100" and coins flying to the total. Big: a banner and a coin shower.
    if (this.fxCount > 40 && size === 'small') return;
    const pop = document.createElement('div');
    pop.className = 'db-pop ' + size;
    pop.textContent = (label ? label + ' ' : '') + '+' + M.fmt(amount);
    pop.style.left = popX + 'px';
    pop.style.top = popY + 'px';
    layer.append(pop);
    this.fxCount = (this.fxCount || 0) + 1;
    const life = size === 'small' ? 900 : size === 'medium' ? 1400 : 2600;
    pop
      .animate(
        size === 'small'
          ? [
              { opacity: 0, translate: '-50% 0' },
              { opacity: 1, translate: '-50% -10px', offset: 0.2 },
              { opacity: 0, translate: '-50% -34px' }
            ]
          : [
              { opacity: 0, scale: 0.5, translate: '-50% -50%' },
              { opacity: 1, scale: 1.15, translate: '-50% -50%', offset: 0.15 },
              { opacity: 1, scale: 1, translate: '-50% -60%', offset: 0.75 },
              { opacity: 0, scale: 1, translate: '-50% -90%' }
            ],
        { duration: life, easing: 'ease-out' }
      )
      .finished.catch(() => {})
      .finally(() => {
        pop.remove();
        this.fxCount--;
      });
    if (size === 'small' || (fxOn === 'light' && size === 'medium') || (this.state.brackets && size === 'medium'))
      return; // bracket mode: no small coin icons
    const total = this.el.total.getBoundingClientRect(),
      totalX = total.left - box.left + total.width / 2,
      totalY = total.top - box.top + total.height / 2,
      coinCount = Math.min(motionLevel === 1 ? 5 : size === 'medium' ? 8 : 12, size === 'medium' ? 8 : 12);
    for (let i = 0; i < coinCount; i++) {
      const coin = document.createElement('img');
      coin.className = 'db-coin';
      coin.alt = '';
      coin.src = assetURL('assets/ui/coins.png');
      coin.style.left = popX + 'px';
      coin.style.top = popY + 'px';
      layer.append(coin);
      const burstX = (Math.random() - 0.5) * (size === 'medium' ? 80 : 220),
        burstY = -30 - Math.random() * (size === 'medium' ? 40 : 120);
      coin
        .animate(
          [
            { opacity: 0, translate: '0 0', scale: 0.5 },
            { opacity: 1, translate: `${burstX}px ${burstY}px`, scale: 1, offset: 0.4 },
            { opacity: 0.9, translate: `${totalX - popX}px ${totalY - popY}px`, scale: 0.6 }
          ],
          {
            duration: 700 + Math.random() * 350,
            delay: i * (size === 'medium' ? 30 : 45),
            easing: 'cubic-bezier(.3,.6,.4,1)',
            fill: 'backwards'
          }
        )
        .finished.catch(() => {})
        .finally(() => coin.remove());
    }
    setTimeout(
      () =>
        this.el?.total.animate(
          [
            { scale: 1, textShadow: '0 0 0 transparent' },
            { scale: size === 'medium' ? 1.15 : 1.35, textShadow: '0 0 14px var(--db-accent)' },
            { scale: 1, textShadow: '0 0 0 transparent' }
          ],
          { duration: size === 'medium' ? 360 : 600, easing: 'ease-out' }
        ),
      700
    );
    if (size !== 'medium' && from?.isConnected)
      from.animate([{ boxShadow: '0 0 0 0 var(--db-accent)' }, { boxShadow: '0 0 0 6px transparent' }], {
        duration: 900,
        iterations: 2
      });
  }
  // ---- the clock ----
  loop() {
    if (!this.el) return;
    const now = performance.now(),
      hidden = document.hidden,
      raw = now - this.last;
    this.last = now;
    // Hidden tab: paused, unless "Pause when tabbed out" is off (web only). Background tabs get slow timers, so the time
    // missed is caught up in 1 s steps, at most 10 minutes per wake-up.
    let left = hidden ? (this.state.settings.bgRun && !IS_APP ? Math.min(raw, 600000) : 0) : Math.min(250, raw);
    do {
      const dt = Math.min(left, hidden ? 1000 : 250);
      left -= dt;
      this.step(dt);
    } while (left > 0);
    const watching = this.boards.length || this.openBracket;
    this.timer = setTimeout(() => this.loop(), hidden ? 1000 : watching ? 100 : 250);
  }
  // One game step (dt ms of game time): the cheer bar, the minute save, notes and cloud prompts, tips, Destiny Duel milestones, then every board and bracket.
  step(dt) {
    if (dt > 0) this.cheerStep(dt);
    // Every minute of play: save, then the cloud save (user, 2026-11-29: "make it save after every minute of runtime").
    // Nothing is uploaded when the save has not changed since the last upload.
    if (dt > 0 && (this.minuteTick = (this.minuteTick || 0) + dt) >= 60000) {
      this.minuteTick -= 60000;
      this.save();
      try {
        this.onMinute?.();
      } catch {}
      this.cloud?.upload().catch(() => {});
      this.lifetimeRetry = false;
    }
    if (this.onLifetime && this.lifetimeDue()) this.reportLifetime();
    // Standalone: new update notes pop up once, when nothing else is open (before the cloud save question).
    if (this.notesDue && dt > 0 && (this.notesTick = (this.notesTick || 0) + dt) >= 1000) {
      this.notesTick = 0;
      if (
        this.state.guide >= M.GUIDE_DONE &&
        !this.destiny &&
        !document.hidden &&
        !this.root.querySelector('.db-tier-tip,dialog[open]')
      ) {
        this.notesDue = null;
        this.openNotes(true);
      }
    }
    // The standalone game asks once, after some progress, whether to turn its cloud save on.
    if (this.cloud && dt > 0 && (this.cloudTick = (this.cloudTick || 0) + dt) >= 5000) {
      this.cloudTick = 0;
      if (
        this.cloud.promptDue(this.state) &&
        this.state.guide >= M.GUIDE_DONE &&
        !this.destiny &&
        !document.hidden &&
        !this.root.querySelector('.db-tier-tip,dialog[open]')
      )
        this.cloudPrompt();
    }
    if (!this.state.tips?.cheer && (this.tipTick = (this.tipTick || 0) + dt) > 1000) {
      this.tipTick = 0;
      if (this.boards.some(board => board.phase === 'play')) this.cheerTip();
    } else if (this.state.tips?.cheer && !this.state.tips.menus && (this.tipTick = (this.tipTick || 0) + dt) > 3000) {
      this.tipTick = 0;
      if (this.state.guide >= M.GUIDE_DONE && !document.hidden) this.menusTip?.();
    }
    // A Destiny Duel stops everything else and plays at 1x (user, 2026-11-26).
    if (this.state.pendingRun) return; // regressing: the boards wait for the new run
    // Reaching a milestone asks first (user, 2026-11-30): the red bar's Yes starts it, No leaves it waiting on the D button.
    // One waits at a time; a higher milestone reached meanwhile takes its place (as before, the highest one reached counts).
    if (!this.destiny) {
      const k = M.destinyDue(this.state);
      if (k && k > (this.state.destinyWait || 0)) {
        this.state.destinyWait = k;
        this.dirty = true;
        this.paintDestiny();
        this.askDestiny();
      }
    }
    if (this.destiny) {
      if (dt > 0) this.destiny.tick(dt);
    } else {
      if (dt > 0) {
        const gameDt = dt * M.speedOf(this.state);
        this.clock += dt;
        for (const board of this.boards) board.tick(gameDt);
        for (const bracket of this.brackets) bracket.tick(gameDt, dt);
      }
      if (dt > 0) this.autoBet(dt);
    }
    if (this.state.guide < M.GUIDE_DONE && (this.guideTick = (this.guideTick || 0) + 1) % 4 === 0) this.guide();
  }
  // Auto Bet: a board bets once its betting screen has been up for the Auto Bet delay (M.autoInterval: 10 s at level 1,
  // shorter each level). Bracket duels: one bet per delay, counted only while a duel is open for bets.
  autoBet(dt) {
    const wait = M.autoInterval(this.state);
    if (!wait) return;
    for (const board of this.boards)
      if (
        board.phase === 'bet' &&
        board.next &&
        this.clock - (board.betSince ?? this.clock) >= wait &&
        M.canAfford(this.state, M.boardStake(board.level))
      )
        board.bet(
          M.autoPick(
            this.state,
            board.next.seats.map(seat => this.seatOf(seat)),
            Math.random,
            { level: board.level, slot: board.slot }
          ),
          true
        );
    let open = null;
    for (const bracket of this.brackets) {
      const duel = bracket.openBets()[0];
      if (duel) {
        open = [bracket, duel];
        break;
      }
    }
    if (!open) {
      this.autoAt = 0;
      return;
    }
    this.autoAt = (this.autoAt || 0) + dt;
    if (this.autoAt < wait) return;
    this.autoAt = 0;
    const [bracket, duel] = open;
    bracket.betDuel(
      duel.slot - 1,
      M.autoPick(
        this.state,
        duel.pair.map(index => this.seatOf(bracket.roster[index])),
        Math.random,
        { level: bracket.level(duel.slot), slot: duel.slot }
      )
    );
  }
  // ---- input ----
  action(command, el) {
    if (command === 'exit') return this.exit();
    // The first-time guide's Skip: it never shows again.
    if (command === 'guide-skip') {
      this.state.guide = M.GUIDE_DONE;
      this.dirty = true;
      return this.guide();
    }
    if (command === 'settings') return this.settings();
    if (command === 'notes') return this.openNotes();
    if (command === 'fullscreen') {
      setFullscreen(!fsOn()).catch(() => {});
      return;
    }
    if (command === 'prestige') return this.prestige();
    if (command === 'destiny') return this.askDestiny();
    if (command === 'shop-toggle') return this.toggleShop();
    if (command === 'char') return this.charSheet(el.dataset.char);
    if (command === 'deck-stats') return this.deckStats();
    // The ON/OFF switch of a bought automation item (settings.off).
    if (command === 'toggle-item') {
      const id = el.dataset.id,
        off = this.state.settings.off;
      if (off[id]) delete off[id];
      else off[id] = true;
      this.dirty = true;
      this.renderShop();
      return;
    }
    // Closes the tier tip for good.
    if (command === 'tier-tip-ok') {
      this.state.tierTip = true;
      this.dirty = true;
      el.closest('.db-tier-tip')?.remove();
      return;
    }
    // A cheat icon tapped during a duel.
    if (command === 'cheat') {
      this.useCheat(el);
      return;
    }
    // Characters tab: shows another roster tier.
    if (command === 'roster-tier') {
      this.rosterTier = el.dataset.tier;
      this.renderShop();
      return;
    }
    // An empty roster slot: choose who fills it.
    if (command === 'slot-pick') {
      this.slotPicker(el.dataset.tier);
      return;
    }
    // Buys one more slot in a tier, then opens its picker; a refused buy shakes the button.
    if (command === 'buy-slot') {
      if (M.buySlot(this.state, el.dataset.tier)) {
        this.dirty = true;
        this.sound('assets/sfx/purchase-coins.wav', 0.8);
        this.paintTotal();
        this.renderShop();
        this.slotPicker(el.dataset.tier);
      } else if (!this.perf())
        el.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], {
          duration: 220
        });
      return;
    }
    if (command === 'shop-tab') {
      this.shopTab = el.dataset.cat;
      this.hideTip();
      this.renderShop();
      this.el.shop.scrollTop = 0;
      return;
    }
    // The shop's buy amount (a number, or 'max').
    if (command === 'buy-amt') {
      this.buyN = el.dataset.n === 'max' ? 'max' : Number(el.dataset.n);
      this.renderShop();
      return;
    }
    // Buys item data-id (this.buyN levels when affordable); opening a board or a bracket also lays the screen out again
    // and shows a banner.
    if (command === 'buy') {
      const id = el.dataset.id,
        info = this.buyInfo(id);
      let result = null;
      if (M.canAfford(this.state, info.cost))
        for (let i = 0; i < info.count; i++) {
          const bought = M.buy(this.state, id);
          if (!bought) break;
          result = bought;
        }
      if (result && this.state.guide < M.GUIDE_DONE) {
        this.state.guide = M.GUIDE_DONE;
        this.guide();
      }
      if (!result) {
        if (!this.perf())
          el.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], {
            duration: 220
          });
        return;
      }
      this.dirty = true;
      this.sound('assets/sfx/purchase-coins.wav', 0.8);
      this.paintTotal();
      this.renderShop();
      this.updateSub();
      this.bought(id);
      this.paintStakes();
      if (this.tipFor === id) {
        const row = this.el.shop.querySelector(`[data-item="${id}"]`);
        if (row) this.showTip(row);
      }
      if (result.kind === 'board' || result.kind === 'bracket') {
        this.sound('assets/sfx/rare-shimmer.wav', 1);
        this.layout();
        this.arrive(
          result.kind === 'bracket'
            ? `.db-bracket[data-b="${this.state.brackets}"]`
            : `.db-board[data-slot="${this.state.boards}"]`
        );
        const label =
          result.kind === 'bracket'
            ? this.state.brackets === 1
              ? M.bracketName(1) + '!'
              : M.bracketName(this.state.brackets) + ' open!'
            : 'Board ' + this.state.boards + ' open!';
        this.banner(label);
      }
      this.save();
      return;
    }
    // Bets on seat data-seat of board data-slot.
    if (command === 'pick') {
      const board = this.boards[Number(el.dataset.slot) - 1];
      return board?.bet(Number(el.dataset.seat));
    }
    // Opens bracket data-b's view.
    if (command === 'open-bracket') {
      const bracket = this.brackets[Number(el.dataset.b) - 1];
      if (bracket) {
        this.openBracket = bracket;
        this.layout();
      }
      return;
    }
    // The standings panel in an open bracket hides behind a burger button (remembered while the screen is open).
    if (command === 'toggle-standings') {
      this.sideOpen = !this.sideOpen;
      el.setAttribute('aria-expanded', this.sideOpen);
      this.el.stage.querySelector('.db-bk-open')?.classList.toggle('side-open', this.sideOpen);
      if (this.sideOpen) this.openBracket?.table?.update(null, null, false);
      return;
    }
    if (command === 'close-bracket') {
      const bracket = this.openBracket;
      this.openBracket = null;
      bracket?.hide();
      this.layout();
      return;
    }
    // Bets on a seat of one duel in an open bracket.
    if (command === 'bracket-pick') {
      const bracket = this.brackets[Number(el.dataset.b) - 1];
      return bracket?.betDuel(Number(el.dataset.duel), Number(el.dataset.seat));
    }
    // Opens a bracket's champion picker.
    if (command === 'champion') {
      const bracket = this.brackets[Number(el.dataset.b) - 1];
      return bracket && this.championPicker(bracket);
    }
    // No champion bet this time: the betting window closes within 1.5 s.
    if (command === 'skip-champion') {
      const bracket = this.brackets[Number(el.dataset.b) - 1];
      if (bracket && bracket.phase === 'bet' && !bracket.bet) {
        bracket.skipBet = true;
        bracket.left = Math.min(bracket.left, 1500);
        bracket.paintAll();
      }
      return;
    }
  }
  // A purchase: coins fly from the total into the item, the row flashes and its count pops.
  bought(id) {
    const row = this.el?.shop.querySelector(`[data-item="${id}"]`);
    if (!row || this.state.settings.fx === 'off' || this.perf() || !motion()) return;
    row.animate(
      [
        { boxShadow: 'inset 0 0 0 2px var(--db-accent),0 0 14px var(--db-accent)' },
        { boxShadow: 'inset 0 0 0 0 transparent,0 0 0 transparent' }
      ],
      { duration: 700, easing: 'ease-out' }
    );
    row.querySelector('.db-icon')?.animate(
      [
        { scale: 1, rotate: '0deg' },
        { scale: 1.35, rotate: '-10deg', offset: 0.35 },
        { scale: 1, rotate: '0deg' }
      ],
      { duration: 450, easing: 'ease-out' }
    );
    const count = row.querySelector('.db-count');
    count?.animate([{ scale: 1, color: '#fff' }, { scale: 1.8, color: '#fff', offset: 0.3 }, { scale: 1 }], {
      duration: 500,
      easing: 'ease-out'
    });
    if (motion() < 2 || this.state.settings.fx !== 'full') return;
    const box = this.el.fx.getBoundingClientRect(),
      totalRect = this.el.total.getBoundingClientRect(),
      iconRect = row.querySelector('.db-icon').getBoundingClientRect();
    const fromX = totalRect.left - box.left + totalRect.width / 2,
      fromY = totalRect.top - box.top + totalRect.height / 2,
      toX = iconRect.left - box.left + iconRect.width / 2,
      toY = iconRect.top - box.top + iconRect.height / 2;
    for (let i = 0; i < 6; i++) {
      const coin = document.createElement('img');
      coin.className = 'db-coin';
      coin.alt = '';
      coin.src = assetURL('assets/ui/coins.png');
      coin.style.left = fromX + 'px';
      coin.style.top = fromY + 'px';
      this.el.fx.append(coin);
      coin
        .animate(
          [
            { opacity: 0, translate: '0 0', scale: 0.6 },
            {
              opacity: 1,
              translate: `${(toX - fromX) / 2}px ${Math.min(0, (toY - fromY) / 2) - 40 - Math.random() * 30}px`,
              scale: 1,
              offset: 0.45
            },
            { opacity: 0.9, translate: `${toX - fromX}px ${toY - fromY}px`, scale: 0.5 }
          ],
          { duration: 520, delay: i * 40, easing: 'ease-in-out', fill: 'backwards' }
        )
        .finished.catch(() => {})
        .finally(() => coin.remove());
    }
  }
  // A board or bracket that just opened sweeps in with a gold glow.
  arrive(selector) {
    const el = this.el?.stage.querySelector(selector);
    if (!el || !motion() || this.state.settings.fx === 'off' || this.perf()) return;
    el.animate(
      [
        { opacity: 0, scale: 0.7, boxShadow: '0 0 0 0 var(--db-accent)' },
        { opacity: 1, scale: 1.04, boxShadow: '0 0 30px 6px var(--db-accent)', offset: 0.55 },
        { opacity: 1, scale: 1, boxShadow: '0 0 0 0 transparent' }
      ],
      { duration: 900, easing: 'ease-out' }
    );
  }
  // Where a jackpot shows: the board it came from, or the bracket tile holding its crosstable cell; null when off screen.
  spot(from) {
    const el = from?.closest?.('.db-board,.db-bracket') || from;
    if (!el?.isConnected || !el.getClientRects().length) return null;
    const box = this.el.fx.getBoundingClientRect(),
      rect = el.getBoundingClientRect();
    return {
      x: rect.left - box.left + rect.width / 2,
      y: rect.top - box.top + rect.height / 2,
      w: rect.width,
      h: rect.height
    };
  }
  // Positions an overlay at a spot (see spot()), limiting its width and scaling its text with --fit.
  place(el, at) {
    el.style.left = at.x + 'px';
    el.style.top = at.y + 'px';
    el.style.maxWidth = Math.max(120, at.w - 8) + 'px';
    el.style.setProperty('--fit', Math.max(0.45, Math.min(1, at.w / 520)));
  }
  // A floating text banner, over the whole screen or over one board when `from` names it.
  banner(text, from) {
    if (!this.el) return;
    let at = null;
    if (from !== undefined) {
      at = this.spot(from);
      if (!at) return;
    }
    const bannerEl = document.createElement('div');
    bannerEl.className = 'db-banner' + (at ? ' local' : '');
    bannerEl.textContent = text;
    if (at) this.place(bannerEl, at);
    // Banners showing at the same time stack instead of covering each other.
    const live = [...this.el.fx.querySelectorAll('.db-banner')].length;
    if (live) bannerEl.style.marginTop = live * (at ? 34 : 60) + 'px';
    this.el.fx.append(bannerEl);
    if (this.perf()) {
      setTimeout(() => bannerEl.remove(), 2200);
      return;
    } // Performance mode: the words stay, still
    bannerEl
      .animate(
        [
          { opacity: 0, scale: 0.6 },
          { opacity: 1, scale: 1.05, offset: 0.15 },
          { opacity: 1, scale: 1, offset: 0.8 },
          { opacity: 0, scale: 1 }
        ],
        { duration: 2200, easing: 'ease-out' }
      )
      .finished.catch(() => {})
      .finally(() => bannerEl.remove());
  }
  // Opens a <dialog class="db-modal"> with a title and body; clicks inside go to onClick(event, dialog); the X, the backdrop or Back closes it.
  modal(title, body, onClick) {
    const dialog = document.createElement('dialog');
    dialog.className = 'db-modal';
    dialog.innerHTML = `<header><h2>${esc(title)}</h2><button data-close aria-label="Close">✕</button></header><div class="db-modal-body">${body}</div>`;
    this.root.querySelector('.duel-bets').append(dialog);
    dialog.addEventListener('click', e => {
      if (this.skMoved) return; // a tree drag that ends outside the window is not a click
      if (e.target.closest('[data-close]') || e.target === dialog) {
        dialog.close();
        return;
      }
      onClick?.(e, dialog);
    });
    dialog.onclose = () => dialog.remove();
    dialog.showModal();
    return dialog;
  }
  // Settings in sections (user, 2026-11-30: "Generally organise the settings in shadowbetting better"): Gameplay, Sound, Display,
  // Language (standalone), Cloud and devices, the standalone's links, Records and Progress. Empty sections are left out.
  settingsBody() {
    const settings = this.state.settings,
      stats = this.state.stats,
      host = this.saveInfo?.() || null,
      screenMode = fsMode();
    // A settings section, left out when it has no body.
    const section = (title, body) => (body ? `<section class="db-set-sec"><h3>${title}</h3>${body}</section>` : '');
    // A checkbox row with an optional hint under it.
    const box = (attr, on, label, hint = '') =>
      `<label class="db-set"><input type="checkbox" ${attr} ${on ? 'checked' : ''}> ${label}</label>${hint ? `<p class="db-set-hint">${hint}</p>` : ''}`;
    // One of the effects-level radios (fx: full, light or off).
    const radio = (value, label) =>
      `<label class="db-set"><input type="radio" name="fx" value="${value}" ${settings.fx === value ? 'checked' : ''}> ${label}</label>`;
    // A volume slider for 'music' or 'sound' (0-100).
    const volumeSlider = kind =>
      `<label class="db-set db-vol">${kind === 'music' ? 'Music' : 'Sound effects'} <input type="range" min="0" max="100" step="5" value="${Number(this.audio.get(kind)) || 0}" data-vol="${kind}"></label>`;
    const gameplay =
      box(
        'data-destiny',
        M.destinyOn(this.state),
        'Destiny Duels',
        'When off, Destiny Duels never start and betting carries on as usual.'
      ) +
      box(
        'data-destiny-auto',
        M.destinyAuto(this.state),
        'Auto-play Destiny Duels',
        'The CPU plays the duel for you. You still choose who your coins ride on.'
      ) +
      (M.itemLevel(this.state, 'autobet')
        ? box('data-auto="autobet"', M.isOn(this.state, 'autobet'), 'Auto Bet')
        : '') +
      (IS_APP ? '' : box('data-bgpause', !settings.bgRun, 'Pause when tabbed out'));
    const sound = this.audio
      ? `<div class="db-set-row db-set-vols">${volumeSlider('music')}${volumeSlider('sound')}</div>${box('data-coinsfx', !settings.noCoins, 'Coin sounds')}${box('data-cheermusic', !settings.noCheerMusic, 'Cheer music', 'When off, a full cheer bar no longer interrupts the music.')}${box('data-mute', this.audio.get('mute'), 'Mute all sounds')}`
      : '';
    const display =
      (screenMode === 'api'
        ? box('data-fullscreen', fsOn(), 'Full screen')
        : screenMode === 'keys'
          ? '<p class="db-set-hint">Press F11 for full screen.</p>'
          : '') +
      `<p class="db-set-label">Coin effects</p><div class="db-set-row">${radio('full', 'Full')}${radio('light', 'Light')}${radio('off', 'Off')}</div>` +
      box(
        'data-perf',
        !!settings.perf,
        'Performance mode',
        'Only attack arrows and activated cards move. Easier on slower phones.'
      ) +
      // FPS Cap: the game's own wording and range (Settings › Display › FPS Cap), its own value.
      `<label class="db-set db-vol db-fps">FPS Cap <input type="range" min="30" max="120" step="10" value="${this.fps()}" data-fps> <b class="db-fps-val" data-no-i18n>${this.fps()} FPS</b></label><p class="db-set-hint">Lower uses less power.</p>`;
    const language = this.languages
      ? `<div class="db-links db-langs" data-no-i18n>${this.languages.list.map(([c, n]) => `<button class="db-link db-flag${c === this.languages.current() ? ' on' : ''}" data-lang="${esc(c)}" title="${esc(n)}" aria-label="${esc(n)}"><img src="assets/i18n/flags/${esc(c)}.svg" alt="" draggable="false"></button>`).join('')}</div>`
      : '';
    // The full game: its own cloud save and device links carry this save (device-backup.js EXTRAS, idle-bets-link.js).
    const where = host
      ? (host.cloud || host.linked
          ? [host.cloud && "Saved in the game's cloud save.", host.linked && 'Synced with your linked devices.']
          : ["Saved on this device only. Cloud save and Link devices are in the game's Settings."]
        )
          .filter(Boolean)
          .map(text => `<p class="db-set-hint">${text}</p>`)
          .join('')
      : '';
    const links = this.links.length
      ? `<div class="db-links">${this.links.map((link, index) => (link.href ? `<a class="db-link" href="${esc(link.href)}" target="_blank" rel="noopener">${esc(link.label)}</a>` : `<button class="db-link" data-link="${index}">${esc(link.label)}</button>`)).join('')}</div>`
      : '';
    return (
      section('Gameplay', gameplay) +
      section('Sound', sound) +
      section('Display', display) +
      section('Language', language) +
      section('Cloud and devices', this.cloudSection() + where) +
      section('Shadow Betting', links) +
      (M.debugOn()
        ? section(
            'Debug',
            box(
              'data-infinite',
              settings.infinite,
              'Infinite money',
              this.state.debugUsed ? 'Used on this save: its earnings no longer count toward sleeves.' : ''
            )
          )
        : '') +
      section(
        'Records',
        `<p>Bets placed: ${stats.bets.toLocaleString()} · Correct calls: ${stats.correct.toLocaleString()}<br>Exodia wins seen: ${stats.exodia} · Champions called: ${stats.champions}<br>Money earned: ${M.fmt(this.state.earned)}</p>`
      ) +
      section('Progress', '<button data-reset class="db-reset">Reset Shadow Betting</button>')
    );
  }
  // The Settings window: Display, Sound, Gameplay, Cloud and Progress sections; one click handler reads every switch by its data- attribute.
  settings() {
    const s = this.state.settings;
    const dialog = this.modal('Settings', this.settingsBody(), (e, dialog) => {
      const fxRadio = e.target.closest('input[name="fx"]');
      if (fxRadio) {
        s.fx = fxRadio.value;
        this.dirty = true;
      }
      const destiny = e.target.closest('[data-destiny]');
      if (destiny) {
        const off = s.off || (s.off = {});
        if (destiny.checked) delete off.destiny;
        else off.destiny = true;
        this.dirty = true;
        this.renderShop();
        this.paintDestiny();
        return;
      }
      // Auto-play Destiny Duels: Shadow Betting's own save only; read when a Destiny Duel starts (one already open keeps its mode).
      const dAuto = e.target.closest('[data-destiny-auto]');
      if (dAuto) {
        if (dAuto.checked) s.destinyAuto = true;
        else delete s.destinyAuto;
        this.dirty = true;
        this.save();
        return;
      }
      const auto = e.target.closest('[data-auto]');
      if (auto) {
        const off = s.off || (s.off = {});
        if (auto.checked) delete off[auto.dataset.auto];
        else off[auto.dataset.auto] = true;
        this.dirty = true;
        this.renderShop();
      }
      const lang = e.target.closest('[data-lang]');
      if (lang) {
        this.languages?.set(lang.dataset.lang);
        return;
      }
      const link = e.target.closest('[data-link]');
      if (link) {
        this.links[Number(link.dataset.link)]?.action?.();
        return;
      }
      const pauseBox = e.target.closest('[data-bgpause]');
      if (pauseBox) {
        if (pauseBox.checked) delete s.bgRun;
        else s.bgRun = true;
        this.dirty = true;
      }
      const coin = e.target.closest('[data-coinsfx]');
      if (coin) {
        if (coin.checked) delete s.noCoins;
        else s.noCoins = true;
        this.dirty = true;
      }
      const cheer = e.target.closest('[data-cheermusic]');
      if (cheer) {
        if (cheer.checked) delete s.noCheerMusic;
        else s.noCheerMusic = true;
        this.dirty = true;
        this.paintCheer();
        this.applause(cheer.checked && (this.state.cheerLeft || 0) > 0);
      }
      // Performance mode: Shadow Betting's own setting (its save), applied at once; the game's settings are not touched.
      const perf = e.target.closest('[data-perf]');
      if (perf) {
        if (perf.checked) s.perf = true;
        else delete s.perf;
        this.dirty = true;
        this.save();
        this.applyPerf();
        if (s.perf) this.el?.fx?.replaceChildren();
        return;
      }
      const inf = e.target.closest('[data-infinite]');
      if (inf && M.debugOn()) {
        s.infinite = inf.checked;
        if (s.infinite) this.state.debugUsed = true;
        this.dirty = true;
        this.paintTotal(true);
        this.refreshShop();
      }
      // The box always shows the real state: a refused or pending request leaves it unticked.
      const fullscreenBox = e.target.closest('[data-fullscreen]');
      if (fullscreenBox) {
        setFullscreen(fullscreenBox.checked).catch(() => {});
        setTimeout(() => {
          fullscreenBox.checked = fsOn();
        }, 700);
        return;
      }
      const mute = e.target.closest('[data-mute]');
      if (mute) {
        this.audio?.set('mute', mute.checked);
        this.soundChanged();
        return;
      }
      if (this.cloud && this.cloudClick(e, dialog)) return;
      if (e.target.closest('[data-reset]')) {
        if (!e.target.dataset.armed) {
          e.target.dataset.armed = '1';
          e.target.textContent = 'Tap again to erase all Shadow Betting progress';
          return;
        }
        dialog.close();
        this.reset();
      }
    });
    // Keeps the Full screen box in step when full screen changes another way (Esc, the browser's own button).
    const syncFs = () => {
      const box = dialog.querySelector('[data-fullscreen]');
      if (box) box.checked = fsOn();
    };
    for (const eventName of ['fullscreenchange', 'webkitfullscreenchange'])
      document.addEventListener(eventName, syncFs);
    dialog.addEventListener('close', () => {
      for (const eventName of ['fullscreenchange', 'webkitfullscreenchange'])
        document.removeEventListener(eventName, syncFs);
    });
    // FPS Cap: applied while dragging, saved when let go; only Shadow Betting's save changes.
    dialog.addEventListener('input', e => {
      if (e.target.dataset?.fps !== undefined) this.setFps(e.target.value, e.target);
    });
    dialog.addEventListener('change', e => {
      if (e.target.dataset?.fps !== undefined) {
        this.setFps(e.target.value, e.target);
        this.save();
      }
    });
    if (this.audio)
      dialog.addEventListener('input', e => {
        const kind = e.target.dataset?.vol;
        if (kind) {
          this.audio.set(kind, Number(e.target.value));
          this.soundChanged();
        }
      });
  }
  // Sets the FPS cap (steps of 10, 30 to 120; 120 is stored as no value) and updates the number next to the slider.
  setFps(value, input = null) {
    const settings = this.state.settings,
      cap = Math.max(FPS_MIN, Math.min(FPS_MAX, Math.round(Number(value) / FPS_STEP) * FPS_STEP || FPS_MAX));
    if (cap === FPS_MAX) delete settings.fps;
    else settings.fps = cap;
    this.dirty = true;
    this.applyFps();
    const out = input?.parentElement?.querySelector?.('.db-fps-val');
    if (out) out.textContent = cap + ' FPS';
  }
  // A volume or mute change reaches the applause loop at once (the other sounds read the level when they play).
  soundChanged() {
    const audio = this.applauseEl;
    if (!audio?.src) return;
    const volume = this.volume();
    if (!volume) {
      clearInterval(this.applauseFade);
      audio.pause();
      return;
    }
    if ((this.state.cheerLeft || 0) > 0) {
      if (audio.paused) this.applause(true);
      else balancedVolume(audio, volume, 0.85);
    }
  }
  // ---- cloud save (standalone only) ----
  cloudSection() {
    const cloud = this.cloud;
    if (!cloud) return '';
    const status = cloud.status();
    const when = status.updatedAt
      ? `Last cloud save: ${new Date(status.updatedAt).toLocaleString()}`
      : 'Not saved to the cloud yet';
    return `<label class="db-set"><input type="checkbox" data-cloud ${status.on ? 'checked' : ''}> Save to the cloud every minute</label>${status.on ? `<p class="db-cloud">Your code: <b class="db-cloud-code" data-no-i18n>${esc(status.code)}</b> <button class="db-link" data-cloud-copy>Copy</button><br><small>${esc(status.error || when)}</small><br><small>Keep this code: it restores your progress on any device.</small></p>` : ''}<p class="db-cloud">Restore from a code<br><input class="db-cloud-in" data-cloud-in placeholder="K7QXM-4TB9R" maxlength="11" autocomplete="off" spellcheck="false" data-no-i18n> <button class="db-link" data-cloud-load>Restore</button></p><p class="db-cloud-msg" role="status"></p>`;
  }
  // Clicks inside the Cloud save section of Settings: the on / off box and the upload / restore buttons.
  cloudClick(e, dialog) {
    const cloud = this.cloud,
      msg = dialog.querySelector('.db-cloud-msg');
    const box = e.target.closest('[data-cloud]');
    if (box) {
      cloud.setEnabled(box.checked);
      if (box.checked) {
        this.save();
        cloud.upload().catch(() => {});
      }
      this.reopenSettings(dialog);
      return true;
    }
    const copy = e.target.closest('[data-cloud-copy]');
    if (copy) {
      navigator.clipboard
        ?.writeText(cloud.code() || '')
        .then(() => {
          copy.textContent = 'Copied';
        })
        .catch(() => {});
      return true;
    }
    const load = e.target.closest('[data-cloud-load]');
    if (!load) return false;
    const input = dialog.querySelector('[data-cloud-in]'),
      found = this.cloudFound;
    // Second tap on the same code: replace this device's progress and start again from the restored save.
    if (found && found.code === cloud.normalize(input.value)) {
      this.noSave = true;
      clearInterval(this.saveTimer);
      cloud.restore(found);
      location.reload();
      return true;
    }
    this.cloudFound = null;
    load.disabled = true;
    msg.textContent = 'Looking for your save…';
    cloud
      .fetchSave(input.value)
      .then(fetched => {
        this.cloudFound = fetched;
        msg.textContent = `Found a save with ${M.fmt(fetched.earned)} earned. Tap Restore again to replace this device's progress.`;
      })
      .catch(err => {
        msg.textContent = err.message;
      })
      .finally(() => {
        load.disabled = false;
      });
    return true;
  }
  // Closes and reopens Settings so it shows changed state.
  reopenSettings(dialog) {
    dialog.close();
    this.settings();
  }
  // ---- update notes (idle-bets-notes.js) ----
  // The game's current language code for update notes (English if it has none).
  lang() {
    try {
      return this.language?.() || 'en';
    } catch {
      return 'en';
    }
  }
  // The newest note version this player has seen (localStorage N.NOTES_SEEN_KEY, owned by idle-bets-notes.js), or null.
  seenNotes() {
    try {
      return localStorage.getItem(N.NOTES_SEEN_KEY);
    } catch {
      return null;
    }
  }
  // Standalone only: is there something new? The bell gets a dot until the notes are read; a brand-new player's first
  // start just remembers the current version.
  checkNotes() {
    if (!this.notesPopup) return;
    N.loadNotes().then(entries => {
      if (!this.el) return;
      const decision = N.popupDecision(entries, this.seenNotes(), { freshPlayer: this.freshPlayer });
      if (decision === 'mark') this.markNotesSeen(entries);
      else if (decision === 'show') {
        this.notesDue = true;
        this.paintBell(true);
      }
    });
  }
  // Remembers the newest note as seen and hides the bell's dot.
  markNotesSeen(entries) {
    const version = N.newest(entries);
    if (version)
      try {
        localStorage.setItem(N.NOTES_SEEN_KEY, version);
      } catch {}
    this.notesDue = null;
    this.paintBell(false);
  }
  // Shows or hides the dot on the bell.
  paintBell(on) {
    const dot = this.root.querySelector('.db-bell .db-dot');
    if (dot) dot.hidden = !on;
  }
  // The bell: every Shadow Betting update, newest first. The pop-up: only what is new since the last one seen.
  openNotes(popup = false) {
    const seen = this.seenNotes();
    return N.loadNotes().then(entries => {
      if (!this.el) return;
      const shown = popup ? N.unseen(entries, seen) : entries;
      if (this.notesPopup) this.markNotesSeen(entries);
      this.modal(
        popup ? "What's new in Shadow Betting" : 'Update notes',
        N.notesHtml(shown, this.lang(), esc)
      ).classList.add('db-notes-modal');
    });
  }
  // One question, once, after some progress (user, 2026-11-29: "Ask players on the standalone version if they would
  // like to enable cloud saves as well"). Closing it counts as an answer; Settings can still turn it on.
  cloudPrompt() {
    const cloud = this.cloud;
    cloud.markAsked();
    this.modal(
      'Cloud save',
      '<p>Save your progress online? It uploads once a minute while you play, and a code lets you restore it on any device.</p><div class="db-links"><button class="db-link on" data-cloud-yes>Turn on</button><button class="db-link" data-close>Not now</button></div>',
      (e, dialog) => {
        if (!e.target.closest('[data-cloud-yes]')) return;
        cloud.setEnabled(true);
        this.save();
        cloud.upload().catch(() => {});
        dialog.close();
        this.settings();
      }
    );
  }
  // CPU deck stats: every finished duel on your boards and brackets, per deck, laid out like the main game's Stats tab (the
  // user, Discord 2026-11-27): tier tabs (Ultimate Collectors apart), a search box, sortable columns and a win-rate cell
  // shaded red to green, stronger with more duels. Built fresh each time it opens and every 10 seconds while it stays open.
  // statsGroups: [tier tab, rows] for every tab with recorded duels; decks with no duels yet are left out.
  statsGroups() {
    const stats = this.state.deckStats || {},
      order = ['Opening Duel', 'Tier 1', 'Tier 2', 'Tier 3', 'Endless', 'World Championship', 'Ultimate Collectors'],
      groups = new Map();
    for (const deck of this.pool) {
      const [duels, wins, exodiaWins] = stats[deck.id + ':' + deck.tier] || [0, 0, 0];
      if (!duels) continue;
      const seat = this.seatOf(deck),
        group = this.chars[deck.id]?.ultimate_collector ? 'Ultimate Collectors' : deck.label;
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push({
        id: deck.id,
        name: seat.name,
        sprite: seat.sprite,
        g: duels,
        w: wins,
        l: duels - wins,
        ex: exodiaWins,
        rate: wins / duels
      });
    }
    return order.filter(group => groups.has(group)).map(group => [group, groups.get(group)]);
  }
  // HTML of the Deck stats table: a tier picker, a search box and sortable columns of the duels recorded so far.
  deckStatsHTML() {
    const groups = this.statsGroups();
    if (!groups.length) return '<p class="db-empty">No CPU duels recorded yet.</p>';
    const pick =
      groups.find(([group]) => group === this.statsTier) || groups.find(([group]) => group === 'Tier 1') || groups[0];
    this.statsTier = pick[0];
    const sort = this.statsSort || { k: 'g', dir: -1 },
      rows = pick[1]
        .slice()
        .sort(
          (a, b) => (sort.k === 'name' ? a.name.localeCompare(b.name) : a[sort.k] - b[sort.k]) * sort.dir || b.g - a.g
        );
    // A row's background: red to green by win rate, stronger as more duels are recorded.
    const shade = row =>
      `background:hsla(${Math.round(row.rate * 120)},55%,42%,${(Math.min(1, row.g / 10) * 0.35 + 0.06).toFixed(2)})`;
    // A sortable column heading; ▼ or ▲ marks the sorted column.
    const head = (key, label) =>
      `<th scope="col"><button data-ssort="${key}" class="${sort.k === key ? 'on' : ''}">${label}${sort.k === key ? (sort.dir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`;
    const tabs = `<div class="db-stats-tabs" role="tablist">${groups.map(([group]) => `<button role="tab" data-stier="${esc(group)}" aria-selected="${group === pick[0]}" class="${group === pick[0] ? 'on' : ''}">${esc(group === 'Opening Duel' ? 'Opening duel' : group)}</button>`).join('')}</div>`;
    const query = (this.statsQuery || '').toLowerCase();
    return `${tabs}<input class="db-stats-search" type="search" placeholder="Search CPUs" value="${esc(this.statsQuery || '')}" data-squery><div class="db-stats-table-wrap"><table class="db-stats"><thead><tr>${head('name', 'CPU')}${head('g', 'Duels')}${head('w', 'Wins')}${head('l', 'Losses')}${head('rate', 'Win rate')}</tr></thead><tbody>${rows
      .map(
        row =>
          `<tr data-name="${esc(row.name.toLowerCase())}" ${query && !row.name.toLowerCase().includes(query) ? 'hidden' : ''}><th scope="row"><span class="db-stats-name"><img loading="lazy" alt="" src="${assetURL('assets/' + row.sprite)}">${esc(row.name)}</span></th><td>${row.g}</td><td>${row.w}</td><td>${row.l}</td><td class="db-stats-rate" style="${shade(row)}">${Math.round(row.rate * 100)}%</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  }
  // The Deck stats window; repaints keep the scroll position and the search box focus.
  deckStats() {
    const paint = () => {
      const wrap = dialog.querySelector('.db-stats-wrap'),
        body = dialog.querySelector('.db-modal-body'),
        top = body.scrollTop,
        focus = document.activeElement?.matches?.('[data-squery]');
      wrap.innerHTML = this.deckStatsHTML();
      body.scrollTop = top;
      if (focus) {
        const input = wrap.querySelector('[data-squery]');
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    };
    const dialog = this.modal('CPU deck stats', `<div class="db-stats-wrap">${this.deckStatsHTML()}</div>`, e => {
      const tab = e.target.closest('[data-stier]');
      if (tab) {
        this.statsTier = tab.dataset.stier;
        paint();
        return;
      }
      const sortButton = e.target.closest('[data-ssort]');
      if (sortButton) {
        const key = sortButton.dataset.ssort,
          current = this.statsSort || { k: 'g', dir: -1 };
        this.statsSort = { k: key, dir: current.k === key ? -current.dir : key === 'name' ? 1 : -1 };
        paint();
      }
    });
    dialog.classList.add('db-stats-modal');
    dialog.addEventListener('input', e => {
      if (!e.target.matches('[data-squery]')) return;
      this.statsQuery = e.target.value;
      const query = e.target.value.toLowerCase();
      for (const tr of dialog.querySelectorAll('.db-stats tbody tr'))
        tr.hidden = !!query && !tr.dataset.name.includes(query);
    });
    const timer = setInterval(() => {
      if (!dialog.open || !this.el) {
        clearInterval(timer);
        return;
      }
      paint();
    }, 10000);
    dialog.addEventListener('close', () => clearInterval(timer));
  }
  // Reset Shadow Betting: throws away every board and starts from a fresh state, keeping the Infinite money debug switch.
  reset() {
    for (const board of this.boards) board.destroy();
    for (const bracket of this.brackets) bracket.destroy();
    this.boards = [];
    this.brackets = [];
    this.openBracket = null;
    const infinite = this.state.settings.infinite;
    this.state = M.newState();
    this.state.settings.infinite = infinite;
    try {
      localStorage.setItem(RESET_MARK, String(Date.now()));
    } catch {}
    this.save();
    this.paintTotal(true);
    this.renderShop();
    this.layout();
    this.paintDestiny();
  }
  // The Champion bet window of a bracket: choose which of its CPUs will finish with the most wins.
  championPicker(bracket) {
    if (bracket.phase !== 'bet' || bracket.bet) return;
    const stake = M.championStake(this.state, bracket.index),
      pay = M.championPayout(this.state, bracket.index);
    this.modal(
      `${M.bracketName(bracket.index)} · Who takes it?`,
      `<p>Bet ${M.fmt(stake)} · the CPU with the most wins after ${M.BRACKET_ROUNDS} rounds pays ${M.fmt(pay)}.</p><div class="db-roster">${bracket.roster
        .map((entry, index) => {
          const seat = this.seatOf(entry);
          return `<button data-pick="${index}" ${M.canAfford(this.state, stake) ? '' : 'disabled'}><img loading="lazy" alt="" src="${assetURL('assets/' + seat.sprite)}"><span>${esc(seat.name)}</span>${this.tierChip(seat.label)}</button>`;
        })
        .join('')}</div>`,
      (e, dialog) => {
        const pickButton = e.target.closest('[data-pick]');
        if (!pickButton) return;
        if (bracket.betChampion(Number(pickButton.dataset.pick))) dialog.close();
      }
    );
  }
  // Leaves Shadow Betting: saves, tears the screen down and tells the host.
  exit() {
    this.save();
    this.destroy();
    this.onExit?.();
  }
  // The host takes over the screen (a Destiny Duel or Free Duels in the game's own duel screen); it reopens Shadow Betting after.
  handOff(next) {
    this.save();
    this.destroy();
    next();
  }
  // A Destiny Duel played in the Free Duel screen ended: {winner (0 you, 1 the opponent, 2 a draw), record (from bet)}.
  // Loading the save already refunded the stake and reset the milestone (an unfinished Destiny Duel), so the stake is taken
  // again and the result applied by the same rules as DestinyDuel.finish.
  settleDestiny({ winner, record } = {}) {
    const state = this.state;
    if (!record || !(record.stake >= 0) || ![0, 1, 2].includes(winner)) return;
    if (!state.settings.infinite) state.coins = Math.max(0, state.coins - record.stake);
    state.destiny = record.k;
    state.destinyPlayed = (state.destinyPlayed || 0) + 1;
    const won = winner === 0,
      joins = won && record.chosen != null && M.rosterWin(state, record.pickTier, record.chosen);
    let message, tone;
    if (winner > 1) {
      if (!state.settings.infinite) state.coins += record.stake;
      message = 'No winner · your bet comes back';
      tone = '';
    } else if (won) {
      const pay = record.stake * M.DESTINY_PAYOUT;
      M.earn(state, pay);
      state.stats.destinyWins = (state.stats.destinyWins || 0) + 1;
      message = `Destiny! ${M.fmt(pay)} coins${joins ? ` · ${record.names?.[0] || ''} joins your roster` : ''}`;
      tone = 'good';
      this.boardSound('assets/sfx/perfect-chime.wav', 1);
    } else {
      message = `${record.names?.[1] || 'The opponent'} wins · fate said no`;
      tone = 'bad';
      this.boardSound('assets/sfx/negation.wav', 0.8);
    }
    if (!won) state.destiny = M.destinyMilestone(record.k - 1) || M.DESTINY_FIRST - 1;
    else
      state.destiny = Math.max(
        state.destiny || 0,
        M.destinyMilestone(Math.floor(Math.log10(Math.max(1, state.coins)) + 1e-9))
      );
    this.dirty = true;
    this.save();
    this.paintTotal(true);
    this.refreshShop();
    this.paintDestiny();
    this.destinyNote = { html: message, cls: tone };
    this.modal('Destiny Duel', `<div class="db-result ${tone}"><b>${esc(message)}</b></div>`);
  }
  // Back button / Escape: closes the top window, then an opened bracket, else leaves (the standalone has nowhere to go back to).
  back() {
    // The top one: a sleeve picker over a character page.
    const dialog = [...this.root.querySelectorAll('.db-modal[open]')].pop();
    if (dialog) {
      dialog.close();
      return;
    }
    if (this.openBracket) {
      this.action('close-bracket');
      return;
    }
    if (this.onExit) this.exit();
  } // the standalone has nowhere to go back to
  // Tears everything down: refunds stakes in play, saves, stops the timers and listeners and gives back the game's frame cap and <html> classes.
  destroy() {
    // Stakes on duels still playing come back: nothing is decided while the screen is closed.
    for (const board of this.boards) board.refund();
    for (const bracket of this.brackets) bracket.refund();
    this.save();
    clearTimeout(this.timer);
    clearInterval(this.saveTimer);
    for (const board of this.boards) board.destroy();
    for (const bracket of this.brackets) bracket.destroy();
    this.supply.close();
    html.classList.remove('db-perf');
    this.restoreFps();
    this.root.removeEventListener('click', this.onClick);
    this.root.removeEventListener('click', this.onTipClick);
    this.root.removeEventListener('pointerover', this.onTipOver);
    this.root.removeEventListener('error', this.onError, true);
    this.root.removeEventListener('click', this.onSecret);
    if (this.destiny) {
      this.destiny.dead = true;
      this.destiny.screen?.destroy();
      this.supply.release(this.destiny.tl);
    }
    this.applauseEl?.pause();
    document.removeEventListener('visibilitychange', this.onVisible);
    this.portrait?.removeEventListener('change', this.placeMoney);
    removeEventListener('pagehide', this.onHide);
    for (const voice of this.voices || []) voice.pause();
    this.el = null;
  }
}

// Cheat icons (user, 2026-11-28): on a duel you bet on, a phase change may pop up Fire (damage to the opponent), a Cross
// (LP) or, rarer, a Hand (a draw); see Replay.maybeCheat. Tapped, the duel is recorded again from the same seed with the
// cheat at the next phase change, and the board carries on with that version (identical until then).
// Exodia: the card's artwork (cropped from the card image) in a spinning, glowing frame (user, 2026-11-29).
// Icons of the four cheat buttons shown on a board (inline SVG; Exodia uses its card art as a ring).
const CHEAT_ICONS = {
  get exodia() {
    return `<span class="ex-ring"><span class="ex-art" style="background-image:url('${esc(assetURL('assets/cards/33396948.jpg'))}')"></span></span><i class="ex-spark s1"></i><i class="ex-spark s2"></i><i class="ex-spark s3"></i>`;
  },
  draw: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="10.5" width="12.5" height="11" rx="4.5" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="6.6" y="4.2" width="2.8" height="10" rx="1.4" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="9.8" y="2.6" width="2.8" height="11" rx="1.4" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="13" y="3.4" width="2.8" height="10" rx="1.4" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="16" y="6" width="2.6" height="8.5" rx="1.3" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="3.2" y="10.5" width="2.8" height="7.5" rx="1.4" transform="rotate(-38 4.6 14.2)" fill="#1d1405" stroke="#1d1405" stroke-width="2.4"/><rect x="6" y="10.5" width="12.5" height="11" rx="4.5" fill="#ffffff"/><rect x="6.6" y="4.2" width="2.8" height="10" rx="1.4" fill="#ffffff"/><rect x="9.8" y="2.6" width="2.8" height="11" rx="1.4" fill="#ffffff"/><rect x="13" y="3.4" width="2.8" height="10" rx="1.4" fill="#ffffff"/><rect x="16" y="6" width="2.6" height="8.5" rx="1.3" fill="#ffffff"/><rect x="3.2" y="10.5" width="2.8" height="7.5" rx="1.4" transform="rotate(-38 4.6 14.2)" fill="#ffffff"/><path d="M9.6 6.5v5M12.8 5.5v6M15.9 7.5v4.5" stroke="#1d1405" stroke-width=".8" stroke-linecap="round" fill="none"/></svg>',
  fire: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 3.5-1.5 5-1.5 7.5 0 1.4 1 2.5 2.3 2.5 1.5 0 2.2-1.2 2.2-2.6 2.2 1.8 3.5 4.4 3.5 6.6 0 3.9-3 6-6.5 6S5.5 19.9 5.5 16c0-4.3 3.4-6.4 4.4-9.6C10.5 4.6 11.4 3.2 12 2z" fill="#ff7a1a" stroke="#ffd36b" stroke-width="1.2"/><path d="M12 13c1.8 1.4 2.6 2.8 2.6 4.2 0 1.6-1.1 2.8-2.6 2.8s-2.6-1.2-2.6-2.8c0-1.4.9-2.6 2.6-4.2z" fill="#ffe27a"/></svg>',
  heal: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" fill="#2ecc71" stroke="#eafff2" stroke-width="1.4" stroke-linejoin="round"/></svg>'
};
// Cheer tap pops (user, 2026-11-29): a little megaphone or a heart floating up from the tap.
const CHEER_POPS = [
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10h3l9-5v14l-9-5H3z" fill="#ff7ab8" stroke="#2a0a1c" stroke-width="1.4" stroke-linejoin="round"/><path d="M6 14l1.5 5h2.5l-1.4-4.4" fill="#ff7ab8" stroke="#2a0a1c" stroke-width="1.4" stroke-linejoin="round"/><path d="M18 9.5q1.6 2.5 0 5M20.5 7.5q3 4.5 0 9" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.6-9-9.6C2 7.4 4.3 4.5 7.4 4.5c2 0 3.6 1.1 4.6 2.7 1-1.6 2.6-2.7 4.6-2.7 3.1 0 5.4 2.9 4.4 6.4-1.5 5-9 9.6-9 9.6z" fill="#ff4f8b" stroke="#2a0a1c" stroke-width="1.4" stroke-linejoin="round"/><path d="M7 8.2c.6-1 1.6-1.5 2.6-1.4" stroke="#ffd0e2" stroke-width="1.4" stroke-linecap="round" fill="none"/></svg>'
];
// Destiny Duels only (user, 2026-11-29): summons and attacks make sounds. These monsters have their own summon sound
// (the game's assets/sfx/summon-<code>.mp3, listed in full so the standalone build ships them).
// Sound for each of those monsters' summons: card id -> sound file.
const SUMMON_SFX = new Map(
  [
    'assets/sfx/summon-10000000.mp3',
    'assets/sfx/summon-10000010.mp3',
    'assets/sfx/summon-10000020.mp3',
    'assets/sfx/summon-10485110.mp3',
    'assets/sfx/summon-11901678.mp3',
    'assets/sfx/summon-12600382.mp3',
    'assets/sfx/summon-15013468.mp3',
    'assets/sfx/summon-18891691.mp3',
    'assets/sfx/summon-19877898.mp3',
    'assets/sfx/summon-23995346.mp3',
    'assets/sfx/summon-25833572.mp3',
    'assets/sfx/summon-27134689.mp3',
    'assets/sfx/summon-30208479.mp3',
    'assets/sfx/summon-31829185.mp3',
    'assets/sfx/summon-36354007.mp3',
    'assets/sfx/summon-38033121.mp3',
    'assets/sfx/summon-38999506.mp3',
    'assets/sfx/summon-39674352.mp3',
    'assets/sfx/summon-40737112.mp3',
    'assets/sfx/summon-46986414.mp3',
    'assets/sfx/summon-48229808.mp3',
    'assets/sfx/summon-48579379.mp3',
    'assets/sfx/summon-48948935.mp3',
    'assets/sfx/summon-49064413.mp3',
    'assets/sfx/summon-51402177.mp3',
    'assets/sfx/summon-53183600.mp3',
    'assets/sfx/summon-53347303.mp3',
    'assets/sfx/summon-61441708.mp3',
    'assets/sfx/summon-62873545.mp3',
    'assets/sfx/summon-64681432.mp3',
    'assets/sfx/summon-66889139.mp3',
    'assets/sfx/summon-72443568.mp3',
    'assets/sfx/summon-72989439.mp3',
    'assets/sfx/summon-73879377.mp3',
    'assets/sfx/summon-74677422.mp3',
    'assets/sfx/summon-75347539.mp3',
    'assets/sfx/summon-76862289.mp3',
    'assets/sfx/summon-77585513.mp3',
    'assets/sfx/summon-78193831.mp3',
    'assets/sfx/summon-82301904.mp3',
    'assets/sfx/summon-85605684.mp3',
    'assets/sfx/summon-87751584.mp3',
    'assets/sfx/summon-87997872.mp3',
    'assets/sfx/summon-88619463.mp3',
    'assets/sfx/summon-89631139.mp3',
    'assets/sfx/summon-90660762.mp3',
    'assets/sfx/summon-91512835.mp3',
    'assets/sfx/summon-91998119.mp3',
    'assets/sfx/summon-94568601.mp3',
    'assets/sfx/summon-96561011.mp3',
    'assets/sfx/summon-98502113.mp3',
    'assets/sfx/summon-99267150.mp3'
  ].map(path => [Number(path.match(/summon-(\d+)/)[1]), path])
);
const CHEAT_LIFE = 4000; // ms an icon stays up
// One duel being played back on a BoardView: it follows the recorded timeline tl (schedule, frames, events) by game time and collects the money earned during it.
class Replay {
  // level and slot decide the payout tier and the board; pick is the seat bet on (null: not bet on); start skips into the timeline; quiet turns cheats off.
  constructor(game, timeline, { level, slot, pick = null, start = 0, quiet = false }) {
    Object.assign(this, { game, tl: timeline, level, slot, pick, quiet });
    this.turnN = 0;
    this.cheats = [];
    this.sched = M.schedule(timeline);
    this.t = start;
    this.i = 0;
    this.pending = 0;
    this.earned = 0;
    this.seats = timeline.seats.map(seat => game.seatOf(seat));
    // Joining part-way (a bracket opened mid-round): what already happened pays at once.
    if (start > 0) {
      let lump = 0;
      while (this.i < timeline.frames.length && this.sched.at[this.i] <= start) {
        lump += M.eventIncome(game.state, timeline.frames[this.i][0], level);
        this.i++;
      }
      this.earned += lump;
      if (lump > 0) game.gain(lump, { size: 'small' });
    }
  }
  // True when the whole recorded duel has been played.
  get done() {
    return this.t >= this.sched.total;
  }
  // The latest board snapshot at or before frame `upto`.
  lastBoard(upto) {
    for (let i = upto; i >= 0; i--) if (this.tl.frames[i]?.[1]) return this.tl.frames[i][1];
    return null;
  }
  // Advances the duel by dt ms of game time: plays due frames on the view, pays fees and spawns cheats; waits while hold is set (8 s at most unless Infinity).
  tick(dt, view, anchor = null) {
    if (this.hold) {
      if (this.hold === Infinity || this.game.clock - this.hold < 8000) return;
      this.hold = 0;
    } // a cheat being recorded or explained: this board waits
    this.t += dt;
    const state = this.game.state;
    let shown = null,
      events = [];
    while (this.i < this.tl.frames.length && this.sched.at[this.i] <= this.t) {
      const frame = this.tl.frames[this.i++];
      events.push(...frame[0]);
      if (frame[1]) shown = frame[1];
      for (const event of frame[0]) {
        if (event[0] === 't') {
          this.turnN++;
          this.phaseN = 0;
        } else if (event[0] === 'p') {
          this.phaseN = event[1];
          if (view) this.maybeCheat(view, this.exodiaAt != null && this.t >= this.exodiaAt ? 'exodia' : null);
        }
      }
      if (!this.quiet) {
        const income = M.eventIncome(state, frame[0], this.level);
        this.pending += income;
        this.earned += income;
      }
    }
    if (view && (shown || events.length)) view.frame(shown, events, this);
    if (this.pending > 0 && (this.game.clock - (this.paidAt || 0) > 350 || this.done)) {
      this.paidAt = this.game.clock;
      const due = this.pending;
      this.pending = 0;
      this.game.gain(due, { from: view?.root || anchor, size: 'small' });
    }
  }
  // The final outcome (winner and reason) of the recorded duel.
  result() {
    return M.resultOf(this.tl, this.seats);
  }
  // Fair Fight / Champion's Stage: the same duel (same seed) played again with some upgrades left out. The board holds (at most
  // 8 s, like a cheat) until it arrives; it then carries on from the same moment (what already paid stays paid). ctx: whose
  // upgrades apply (idle-bets-model upgradeIds). onSwap(): the caller redraws.
  fairPlay(ctx, onSwap = () => {}) {
    const game = this.game,
      old = this.tl;
    if (!old || old.cheat || this.done || game.supply.fitsCtx(old, ctx)) return false;
    this.hold = game.clock || 1;
    game.supply
      .rerecord(old, ctx)
      .then(recorded => {
        this.hold = 0;
        if (this.done || this.tl !== old) return;
        recorded.seed = old.seed;
        this.swap(recorded);
        onSwap();
      })
      .catch(() => {
        this.hold = 0;
      });
    return true;
  }
  // Replaces the timeline with another recording of the same duel (Fair Fight), resetting the replay's progress counters.
  swap(timeline) {
    this.tl = timeline;
    this.sched = M.schedule(timeline);
    this.i = 0;
    this.turnN = 0;
    this.phaseN = 0;
    this.cheats = [];
    this.cheatTl = null;
    while (this.i < timeline.frames.length && this.sched.at[this.i] < this.t) {
      for (const event of timeline.frames[this.i][0]) {
        if (event[0] === 't') {
          this.turnN++;
          this.phaseN = 0;
        } else if (event[0] === 'p') this.phaseN = event[1];
      }
      this.i++;
    }
  }
  // Now and then puts a cheat icon on the board of the duelist bet on (never for quiet replays or before the guide is done).
  maybeCheat(view, forced = null) {
    if (this.pick == null || this.quiet || this.done || this.hold) return;
    // A new player learns one thing at a time: no cheats until the first-steps guide (bet, buy) is done (itch.io feedback, 2026-11-29).
    if (this.game.state.guide < M.GUIDE_DONE) return;
    // About 1 bet duel in 20 gets an Exodia icon, somewhere between 15% and 65% of the way through (user, 2026-11-29).
    if (this.exodiaAt === undefined)
      this.exodiaAt = Math.random() < M.EXODIA_CHANCE ? this.sched.total * (0.15 + Math.random() * 0.5) : null;
    // The dice first, then the costlier checks (mobile: this runs at every phase of every bet-on duel).
    const kind = forced || M.cheatRoll(Math.random() * M.CHEAT_ROLLS_PER_TURN);
    if (!kind || view.root.querySelector('.db-cheat')) return;
    if (this.cheatTl !== this.tl) {
      this.cheatTl = this.tl;
      this.cheatOk = this.game.supply.canCheat(this.tl);
    }
    if (!this.cheatOk) return;
    if (forced) this.exodiaAt = null;
    const icon = document.createElement('button');
    icon.className = 'db-cheat ' + kind;
    icon.dataset.db = 'cheat';
    icon.dataset.kind = kind;
    {
      const amount = M.cheatAmount(this.game.state, kind);
      icon.title =
        M.CHEATS[kind].label +
        ': ' +
        (kind === 'fire'
          ? amount + ' damage'
          : kind === 'heal'
            ? '+' + amount + ' LP'
            : kind === 'draw'
              ? '+' + amount + (amount > 1 ? ' cards' : ' card')
              : M.CHEATS[kind].text);
    }
    icon.innerHTML = CHEAT_ICONS[kind];
    icon.style.left = 15 + Math.random() * 60 + '%';
    icon.style.top = 20 + Math.random() * 50 + '%';
    icon.replay = this;
    icon.view = view;
    (view.field || view.root).append(icon);
    if (this.game.cheatTip(kind, this, icon)) return; // first time: a tip, and the board waits until it is closed
    const every = M.autoCheatEvery(this.game.state);
    this.game.cheatsShown = (this.game.cheatsShown || 0) + 1; // Sleight of Hand
    if (every && this.game.cheatsShown % every === 0) {
      icon.classList.add('auto');
      setTimeout(() => {
        if (icon.isConnected) this.game.useCheat(icon);
      }, 700);
    }
    setTimeout(() => icon.remove(), CHEAT_LIFE);
  }
  // A tapped cheat: record the duel again with every cheat so far; switch over if the board has not passed the point yet.
  // The board waits (about half a second) while the duel is recorded again, so the cheat lands at the next phase change.
  // Its LP change shows as a normal damage/heal number; a draw shows as a normal draw.
  cheat(kind, view) {
    const cheat = {
      kind,
      turn: this.turnN,
      phase: this.phaseN || 0,
      p: this.pick,
      amt: M.cheatAmount(this.game.state, kind)
    };
    this.cheats.push(cheat);
    const old = this.tl;
    this.hold = this.game.clock || 1;
    this.game.supply
      .recordCheat(old, this.cheats.map(M.cheatScript).join(String.fromCharCode(10)))
      .then(recorded => {
        this.hold = 0;
        if (this.done || this.tl !== old) return;
        const same =
          recorded.frames.length >= this.i &&
          recorded.frames
            .slice(0, this.i)
            .every((frame, index) => JSON.stringify(frame[0]) === JSON.stringify(old.frames[index][0]));
        if (!same) {
          this.cheats.pop();
          view?.toast?.('Too late!');
          return;
        }
        recorded.seed = old.seed;
        this.tl = recorded;
        this.sched = M.schedule(recorded);
      })
      .catch(() => {
        this.hold = 0;
        this.cheats.pop();
      });
  }
}

// ---- Destiny Duel: full screen, everything else paused, 1x speed, all-in bet for a flat 5x ----
// Milliseconds: the intro before a Destiny Duel can be tapped, and how long its result stays on screen.
const DESTINY_SOUND = 'assets/sfx/card-reveal.wav',
  DESTINY_INTRO = 2600,
  DESTINY_HOLD = 4500;
// ---- Destiny Duels you play (user, 2026-11-29: "Play Destiny Duels yourself", both versions, always played) ----
// The rules side is idle-bets-play.js (PlayDuel, promptModel); this is the screen: the Destiny board (BoardView, with its
// animations and sounds) shows the live duel, your hand sits under it, and a bar asks what the duel needs from you. Tap a card
// for its text and what you can do with it; usable cards glow. The CPU plays the other side with the watched duels' AI.
// EDOPro location flags (LOCATION_DECK 1, HAND 2, MZONE 4, SZONE 8, GRAVE 16, REMOVED 32, EXTRA 64) to the words shown in the play menus.
const PLACE_NAMES = {
  1: 'Deck',
  2: 'Hand',
  4: 'Monster Zone',
  8: 'Spell & Trap Zone',
  16: 'Graveyard',
  32: 'Banished',
  64: 'Extra Deck'
};
// EDOPro values the play screen and the boards read: card locations, the Field Zone's sequence in the Spell & Trap row,
// and the position bits (face-up: POS_FACEUP_ATTACK 1 | POS_FACEUP_DEFENSE 4; defence: POS_FACEUP_DEFENSE 4 |
// POS_FACEDOWN_DEFENSE 8).
const LOCATION_HAND = 2;
const LOCATION_MZONE = 4;
const LOCATION_SZONE = 8;
const LOCATION_GRAVE = 16;
const LOCATION_EXTRA = 64;
const FIELD_ZONE_SEQUENCE = 5;
const POS_FACEUP = 5;
const POS_DEFENSE = 12;
// Every duel's starting LP, and the EDOPro win reason of Destiny Board (counted in the stats).
const START_LP = 8000;
const WIN_REASON_DESTINY_BOARD = 21;
// The screen of a Destiny Duel the player plays: hand, prompt bar and card menus over the Destiny board; the rules come from idle-bets-play.js.
class PlayScreen {
  // view is the Destiny board's BoardView, raw and seed describe the recorded duel to replay live.
  constructor(game, destiny, { view, raw, seed }) {
    Object.assign(this, { game, dd: destiny, view, raw, seed });
    this.sel = new Set();
    this.dead = false;
    const stage = destiny.stage;
    this.hand = document.createElement('div');
    this.hand.className = 'db-pl-hand';
    this.bar = document.createElement('div');
    this.bar.className = 'db-pl-bar';
    stage.append(this.hand, this.bar);
    this.bar.innerHTML = `<p class="db-pl-wait"><span class="db-spinner"></span> ${esc('Shuffling the decks…')}</p>`;
    this.onTap = e => this.tap(e);
    stage.addEventListener('click', this.onTap);
    this.bar.addEventListener('input', e => {
      if (e.target.matches('[data-pl-find]')) this.findList(e.target.value);
    });
    this.start().catch(err => {
      console.error('Destiny Duel', err);
      if (!this.dead) this.dd.watchInstead();
    });
  }
  // Loads the duel engine (duel.js) and idle-bets-play.js lazily, then starts the live duel; stops quietly if the screen was closed meanwhile.
  async start() {
    const [{ MobileDuel }, playRules] = await Promise.all([import('./duel.js'), import('./idle-bets-play.js')]);
    if (this.dead) return;
    this.P = playRules;
    const engine = await new MobileDuel(this.game.supply.cards).init();
    if (this.dead) {
      engine.destroy();
      return;
    }
    this.engine = engine;
    // The recorded deck list of seat s (keyed 'id:tier').
    const seatDeck = seat => this.game.deckList[seat.id + ':' + seat.tier],
      mods = this.game.supply.modsFor(this.raw) || {};
    this.play = new playRules.PlayDuel(engine, {
      decks: this.raw.map(seatDeck),
      seed: this.seed,
      lp: mods.lp || [START_LP, START_LP],
      passives: mods.passives || ''
    });
    this.flush();
    this.pump();
  }
  // The engine's news onto the board: the same rows and events a recorded duel has.
  flush() {
    const { boardRow, frameEvents } = this.P,
      state = this.play.state,
      events = frameEvents(this.engine, this.engine.visuals.splice(0)),
      board = [boardRow(0, state), boardRow(1, state)],
      key = JSON.stringify(board),
      changed = key !== this.key;
    this.key = key;
    if (events.length || changed) this.view.frame(changed ? board : null, events, null);
    this.moved = events.length > 0 || changed;
    this.paintOwn(state);
  }
  // Your own face-down cards show their art (dimmed), like in the real game.
  paintOwn(state) {
    const side = this.view.sides[0],
      own = state.players[0];
    own.monsters.forEach((card, i) => {
      const zone = side.mz[i];
      if (!zone) return;
      const down = !!card && !(card.position & POS_FACEUP);
      if (down) this.view.card(zone, card.code);
      zone.classList.toggle('mine-set', down);
    });
    own.spells.slice(0, 6).forEach((card, i) => {
      const zone = i < 5 ? side.st[i] : side.field;
      if (!zone) return;
      const down = !!card && !(card.position & POS_FACEUP);
      if (down) this.view.card(zone, card.code);
      zone.classList.toggle('mine-set', down);
    });
  }
  // Next: answer the player's automatic prompts, wait for the player, or let the CPU move (slower after something visible).
  pump() {
    clearTimeout(this.timer);
    if (this.dead || !this.play) return;
    for (let tries = 0; tries < 50 && this.play.autoMine(); tries++) this.flush();
    if (this.play.done) {
      this.paint();
      this.dd.played(this.play.result());
      return;
    }
    if (this.play.mine) {
      this.paint();
      return;
    }
    this.paintWait();
    this.timer = setTimeout(
      () => {
        if (this.dead) return;
        try {
          this.play.cpuStep();
        } catch (err) {
          console.error('Destiny Duel', err);
          this.skip();
          return;
        }
        this.flush();
        this.pump();
      },
      this.moved ? 520 : 20
    );
  }
  // Sends the player's answer to the engine; an illegal one only shows a toast.
  answer(response) {
    if (!this.play?.mine) return;
    this.closeMenu();
    this.sel.clear();
    try {
      this.play.respond(response);
    } catch (err) {
      this.view.toast(err.message || 'Not allowed');
      return;
    }
    this.flush();
    this.pump();
  }
  // The engine failed mid-duel: the CPU plays the rest for both sides (no Skip button since 2026-11-30).
  skip() {
    if (!this.play || this.dead) return false;
    clearTimeout(this.timer);
    this.closeMenu();
    try {
      this.play.finishAuto();
    } catch (err) {
      console.error('Destiny Duel', err);
    }
    this.flush();
    this.dd.played(this.play.result());
    return true;
  }
  // Prompt bar while the CPU or the engine is busy.
  paintWait() {
    this.ui = null;
    this.paintHand(this.play.state);
    this.paintMarks();
    this.bar.innerHTML = `<p class="db-pl-wait">${esc(this.play.state.player === 0 ? 'Resolving…' : 'Opponent’s turn…')}</p>`;
  }
  // Redraws hand, highlights and the prompt bar for the engine's current question (buttons, a card list to pick from or a find box).
  paint() {
    const ui = this.P.promptModel(this.play),
      state = this.play.state;
    this.ui = ui;
    this.paintHand(state);
    this.paintMarks();
    const head = `<b>${esc(ui.title)}</b>${ui.text ? `<span>${esc(ui.text)}</span>` : ''}`;
    if (ui.kind === 'select') {
      const select = ui.select,
        valid = this.play.selectValid([...this.sel]);
      this.bar.innerHTML = `${head}<div class="db-pl-pick">${select.cards.map((card, i) => `<button data-pl-pick="${i}" class="${this.sel.has(i) ? 'on' : ''}"><img alt="" src="${esc(card.code ? cardSrc(card.code) : assetURL(CARD_BACK))}"><span data-no-i18n>${esc(card.code ? this.play.name(card.code) : '')}</span><small>${esc((card.controller ? 'Opponent · ' : '') + (PLACE_NAMES[card.location] || ''))}${select.sum ? ` · ${card.amount & 65535}` : ''}</small></button>`).join('')}</div><div class="db-pl-btns"><button data-pl-ok class="go" ${valid ? '' : 'disabled'}>Confirm</button>${select.cancel ? '<button data-pl-cancel>Cancel</button>' : ''}</div>`;
      return;
    }
    if (ui.kind === 'announce') {
      this.bar.innerHTML = `${head}<input class="db-pl-find" data-pl-find placeholder="Card name" autocomplete="off" data-no-i18n><div class="db-pl-btns db-pl-found"></div>`;
      this.findList('');
      return;
    }
    this.bar.innerHTML = `${head}<div class="db-pl-btns">${ui.buttons.map((button, i) => `<button data-pl-btn="${i}" class="${/^(Yes|Battle Phase|Main Phase 2|Confirm)$/.test(button.label) ? 'go' : ''}">${button.code ? `<img alt="" src="${esc(cardSrc(button.code))}">` : ''}<span>${esc(button.label)}</span>${button.detail ? `<small>${esc(button.detail)}</small>` : ''}</button>`).join('')}</div>`;
  }
  // Search box of long card lists: shows the first 24 labels that contain the text.
  findList(text) {
    const box = this.bar.querySelector('.db-pl-found');
    if (!box || !this.ui) return;
    const needle = text.trim().toLowerCase();
    this.found = this.ui.buttons.filter(button => !needle || button.label.toLowerCase().includes(needle)).slice(0, 24);
    box.innerHTML = this.found
      .map((button, i) => `<button data-pl-found="${i}" data-no-i18n>${esc(button.label)}</button>`)
      .join('');
  }
  // Draws the player's hand; usable cards glow and picked ones are marked.
  paintHand(state) {
    const usable = this.play.usable(),
      choices = this.ui?.kind === 'select' ? this.ui.select.cards : [];
    this.hand.innerHTML = state.players[0].hand
      .map((card, i) => {
        if (!card) return '';
        const place = { controller: 0, location: LOCATION_HAND, sequence: i },
          can = usable.some(entry => this.P.sameCard(entry, place)),
          choiceIndex = choices.findIndex(choice => this.P.sameCard(choice, place));
        return `<button data-hand="${i}" class="${can ? 'can' : ''}${choiceIndex >= 0 ? ' pick' : ''}${choiceIndex >= 0 && this.sel.has(choiceIndex) ? ' picked' : ''}"><img alt="" src="${esc(cardSrc(card.code))}"></button>`;
      })
      .join('');
  }
  // The board zone element for a card (controller + EDOPro location and sequence), or null.
  zoneOf(card) {
    const side = this.view.sides[card.controller];
    if (!side) return null;
    if (card.location === LOCATION_MZONE) return side.mz[card.sequence];
    if (card.location === LOCATION_SZONE)
      return card.sequence < FIELD_ZONE_SEQUENCE
        ? side.st[card.sequence]
        : card.sequence === FIELD_ZONE_SEQUENCE
          ? side.field
          : null;
    if (card.location === LOCATION_GRAVE) return side.grave;
    if (card.location === LOCATION_EXTRA) return side.extra;
    return null;
  }
  // Marks the zones holding usable cards (can) and selected ones (pick).
  paintMarks() {
    for (const zone of this.view.root.querySelectorAll('.z.can,.z.pick'))
      zone.classList.remove('can', 'pick', 'picked');
    if (!this.ui) return;
    for (const card of this.play.usable()) this.zoneOf(card)?.classList.add('can');
    if (this.ui.kind === 'select')
      this.ui.select.cards.forEach((card, i) => {
        const zone = this.zoneOf(card);
        if (zone) {
          zone.classList.add('pick');
          zone.classList.toggle('picked', this.sel.has(i));
        }
      });
  }
  // The other direction: the card (controller, location, sequence) shown in a board zone element.
  cardAt(zone) {
    const seat = zone.classList.contains('p1') ? 1 : 0,
      player = this.play.state.players[seat];
    const slotMatch = [...zone.classList].map(className => /^([ms])(\d)$/.exec(className)).find(Boolean);
    if (zone.classList.contains('mz') && slotMatch)
      return {
        controller: seat,
        location: LOCATION_MZONE,
        sequence: +slotMatch[2],
        card: player.monsters[+slotMatch[2]]
      };
    if (zone.classList.contains('field'))
      return {
        controller: seat,
        location: LOCATION_SZONE,
        sequence: FIELD_ZONE_SEQUENCE,
        card: player.spells[FIELD_ZONE_SEQUENCE]
      };
    if (zone.classList.contains('st') && slotMatch)
      return {
        controller: seat,
        location: LOCATION_SZONE,
        sequence: +slotMatch[2],
        card: player.spells[+slotMatch[2]]
      };
    if (zone.classList.contains('grave'))
      return { controller: seat, location: LOCATION_GRAVE, list: player.grave.filter(Boolean) };
    if (zone.classList.contains('extra') && seat === 0)
      return { controller: 0, location: LOCATION_EXTRA, list: this.engine.query(0, LOCATION_EXTRA).filter(Boolean) };
    return null;
  }
  // Every tap in the duel stage: prompt buttons, hand cards, zone cards and menu actions.
  tap(e) {
    if (!this.play || this.dead) return;
    const target = e.target;
    const btn = target.closest('[data-pl-btn]');
    if (btn) {
      const choice = this.ui?.buttons[Number(btn.dataset.plBtn)];
      if (choice) this.answer(choice.response);
      return;
    }
    const foundButton = target.closest('[data-pl-found]');
    if (foundButton) {
      const choice = this.found?.[Number(foundButton.dataset.plFound)];
      if (choice) this.answer(choice.response);
      return;
    }
    const pickButton = target.closest('[data-pl-pick]');
    if (pickButton) {
      this.toggle(Number(pickButton.dataset.plPick));
      return;
    }
    if (target.closest('[data-pl-ok]')) {
      const picked = [...this.sel];
      if (this.play.selectValid(picked)) this.answer(this.play.selectResponse(picked));
      return;
    }
    if (target.closest('[data-pl-cancel]')) {
      this.answer(this.play.cancelResponse());
      return;
    }
    const actButton = target.closest('[data-pl-act]');
    if (actButton) {
      const menuAction = this.menuActs?.[Number(actButton.dataset.plAct)];
      if (menuAction) this.answer(menuAction.response);
      return;
    }
    if (target.closest('[data-pl-close]') || target.classList.contains('db-pl-menu')) {
      this.closeMenu();
      return;
    }
    const handButton = target.closest('[data-hand]');
    if (handButton) {
      const index = Number(handButton.dataset.hand);
      this.cardTap({
        controller: 0,
        location: LOCATION_HAND,
        sequence: index,
        card: this.play.state.players[0].hand[index]
      });
      return;
    }
    const zone = target.closest('.db-board .z');
    if (zone) {
      const place = this.cardAt(zone);
      if (place) this.cardTap(place);
    }
  }
  // Picks or unpicks the i-th card of a selection prompt; a prompt for exactly one card is answered by the tap itself (except tributes).
  toggle(index) {
    const ui = this.ui;
    if (ui?.kind !== 'select') return;
    const pending = this.play.pending;
    // One card to pick: the tap is the answer.
    if (!ui.select.sum && pending.min === 1 && pending.max === 1 && pending.type !== this.P.M.SELECT_TRIBUTE) {
      this.answer(this.play.selectResponse([index]));
      return;
    }
    if (this.sel.has(index)) this.sel.delete(index);
    else this.sel.add(index);
    this.paint();
  }
  // A card was tapped: picks it when a selection is open, else opens its menu of usable actions.
  cardTap(place) {
    if (this.ui?.kind === 'select') {
      const choiceIndex = this.ui.select.cards.findIndex(choice => this.P.sameCard(choice, place));
      if (choiceIndex >= 0) {
        this.toggle(choiceIndex);
        return;
      }
    }
    if (place.list) {
      this.menu(
        place.location === LOCATION_GRAVE
          ? place.controller
            ? 'Opponent’s Graveyard'
            : 'Your Graveyard'
          : 'Extra Deck',
        place.list.length
          ? `<div class="db-pl-list">${place.list.map(entry => `<img alt="" src="${esc(cardSrc(entry.code))}" title="${esc(this.play.name(entry.code))}">`).join('')}</div>`
          : `<p>${esc('Empty.')}</p>`,
        []
      );
      return;
    }
    const card = place.card;
    if (!card) return;
    const hidden = place.controller === 1 && (place.location === LOCATION_HAND || !(card.position & POS_FACEUP));
    if (hidden) {
      this.menu('Face-down card', '', []);
      return;
    }
    this.menu(this.play.name(card.code), this.cardInfo(card), this.play.actionsFor(place), card.code);
  }
  // HTML of a card's stats line and effect text for its menu.
  cardInfo(card) {
    const data = this.game.cards.get(card.code) || {},
      isMonster = /Monster/.test(data.type || '') || card.location === LOCATION_MZONE;
    const stats = isMonster
      ? `<p class="db-pl-stats">${data.level ? `Level ${data.level} · ` : ''}${esc([data.attribute, data.race].filter(Boolean).join(' · '))}<br><b>ATK ${statText(card.location === LOCATION_MZONE ? card.attack : (data.atk ?? '?'))} / DEF ${statText(card.location === LOCATION_MZONE ? card.defense : (data.defense ?? '?'))}</b></p>`
      : `<p class="db-pl-stats">${esc(data.type || '')}</p>`;
    return `${stats}<p class="db-pl-text" data-no-i18n>${esc(data.desc || '')}</p>`;
  }
  // Shows the card menu (picture, text, action buttons).
  menu(title, body, acts, code = 0) {
    this.closeMenu();
    this.menuActs = acts;
    const el = document.createElement('div');
    el.className = 'db-pl-menu';
    el.innerHTML = `<div class="db-pl-card">${code ? `<img alt="" src="${esc(cardFull(code))}">` : ''}<div><h3 data-no-i18n>${esc(title)}</h3>${body}<div class="db-pl-btns">${acts.map((action, i) => `<button data-pl-act="${i}" class="go"><span>${esc(action.label)}</span>${action.detail ? `<small>${esc(action.detail)}</small>` : ''}</button>`).join('')}<button data-pl-close>Close</button></div></div></div>`;
    this.dd.stage.append(el);
    this.menuEl = el;
  }
  // Closes the card menu.
  closeMenu() {
    this.menuEl?.remove();
    this.menuEl = null;
    this.menuActs = null;
  }
  // The duel is over: no more prompts or hand.
  ended() {
    clearTimeout(this.timer);
    this.closeMenu();
    this.ui = null;
    this.bar.remove();
    this.hand.remove();
    if (this.play) this.paintMarks();
  }
  // Stops the live duel and removes the screen's elements.
  destroy() {
    this.dead = true;
    clearTimeout(this.timer);
    this.closeMenu();
    this.dd.stage?.removeEventListener('click', this.onTap);
    try {
      this.engine?.destroy();
    } catch {}
    this.hand.remove();
    this.bar.remove();
  }
}
// The Destiny Duel screen: a full-screen, everything-else-paused duel at 1x speed with an all-in bet paying a flat 5x; its phases are load / choose / intro / play / result.
class DestinyDuel {
  // k is the milestone number that triggered it (game.state.destiny); an unfinished one is marked in state.destinyOpen and refunded on the next start.
  constructor(game, milestone) {
    Object.assign(this, { game, k: milestone });
    const state = game.state;
    // Marked open until it ends: a duel that never finishes (reload, closed app, failed recording) opens again, bet refunded.
    state.destinyOpen = { k: milestone, prev: state.destiny || 0, stake: 0 };
    state.destiny = milestone;
    game.dirty = true;
    game.save();
    this.t = 0;
    this.phase = 'load';
    this.auto = M.destinyAuto(state); // Auto-play Destiny Duels (Settings › Gameplay): the CPU plays your duelist too (autoPlay)
    for (const dialog of game.root.querySelectorAll('dialog[open]')) dialog.close();
    game.hideTip?.();
    this.el = document.createElement('div');
    this.el.className = 'db-destiny';
    this.el.innerHTML = `<div class="db-dd-title"><b>Destiny Duel</b></div><div class="db-dd-stage"><div class="db-dd-wait"><span class="db-spinner"></span></div></div>`;
    game.root.querySelector('.duel-bets').append(this.el);
    this.stage = this.el.querySelector('.db-dd-stage');
    game.boardSound(DESTINY_SOUND, 1);
    // No Skip in Destiny Duels (user, 2026-11-30: "remove the skip button from destiny duels").
    // The first four Destiny Duels: choose a duelist of the next roster tier; your bet rides on them (user, 2026-11-27).
    this.pickTier = M.rosterPickTier(state);
    if (this.pickTier) {
      this.phase = 'choose';
      this.paintChoose();
      return;
    }
    // Always two duelists of the same tier (user, 2026-11-26), recorded at the front of the queue.
    const supply = game.supply;
    let pair = null;
    for (let i = 0; i < 30 && !pair; i++) {
      const first = supply.randomSeat(),
        same = supply.pool.filter(deck => deck.label === first.label && game.who(deck.id) !== game.who(first.id));
      if (same.length) pair = [first, game.pickFrom(same)];
    }
    (pair ? supply.record(pair, true) : supply.take())
      .then(recorded => {
        if (this.dead) {
          supply.release(recorded);
          return;
        }
        this.tl = recorded;
        this.phase = 'intro';
        this.paintIntro();
      })
      .catch(() => this.close());
  }
  // The duelist picking window of the first Destiny Duels (one duelist of the next roster tier joins the roster if the duel is won).
  paintChoose() {
    const game = this.game,
      tier = this.pickTier,
      short = M.ROSTER_SHORT[tier],
      ids = [...new Set(game.pool.filter(deck => deck.label === tier).map(deck => game.who(deck.id)))].sort((a, b) =>
        game.charView(a).name.localeCompare(game.charView(b).name)
      );
    this.stage.innerHTML = `<div class="db-dd-choose"><p class="db-dd-hint">Choose your ${short} duelist</p><p>${esc(this.auto ? `The CPU duels as them, with all ${M.fmt(Math.floor(game.state.coins))} coins you hold riding on it.` : `You duel as them, with all ${M.fmt(Math.floor(game.state.coins))} coins you hold riding on it.`)}</p><p>${esc('Win and you get 5× back and they join your roster (Characters tab), where you can upgrade them.')}</p><div class="db-roster-grid">${ids
      .map(id => {
        const character = game.charView(id);
        return `<button class="db-char" data-dd="choose" data-id="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + character.sprite))}"><span>${esc(character.name)}</span></button>`;
      })
      .join('')}</div></div>`;
    // Taps while mashing the cheer bar must not pick a duelist (user, 2026-11-29): the portraits take taps only once shown.
    this.chooseAt = performance.now() + 1100;
    const grid = this.stage.querySelector('.db-roster-grid');
    grid?.classList.add('wait');
    setTimeout(() => grid?.classList.remove('wait'), 1100);
    this.el.onclick = e => {
      const button = e.target.closest('[data-dd="choose"]');
      if (!button || this.phase !== 'choose' || performance.now() < this.chooseAt) return;
      this.chosen = Number(button.dataset.id);
      this.phase = 'load';
      game.state.destinyTut = true;
      button.classList.add('picked');
      button.closest('.db-roster-grid')?.classList.add('locked'); // the pick is final: the others go dim and can't be tapped

      const supply = game.supply,
        mine = game.deckFor(this.chosen, tier),
        foes = game.pool.filter(deck => deck.label === tier && game.who(deck.id) !== game.who(this.chosen));
      this.stage.innerHTML = '<div class="db-dd-wait"><span class="db-spinner"></span></div>';
      supply
        .record([mine, game.pickFrom(foes)], true)
        .then(recorded => {
          if (this.dead) {
            supply.release(recorded);
            return;
          }
          this.tl = recorded;
          this.phase = 'intro';
          this.t = 0;
          this.paintIntro();
        })
        .catch(() => this.close());
    };
  }
  // Intro: the two duelists; with a chosen duelist the bet is placed at once, else tap one after DESTINY_INTRO.
  paintIntro() {
    const game = this.game,
      seats = this.tl.seats.map(seat => game.seatOf(seat));
    this.seats = seats;
    if (this.chosen != null) {
      // Shown already selected (user, 2026-11-29): the duelist you chose carries the bet; no tap needed.
      this.stage.innerHTML = `<div class="db-dd-intro"><div class="db-dd-side p0 chosen" aria-label="Your pick: ${esc(seats[0].name)}"><i class="db-dd-pickmark">YOUR PICK</i><img alt="" src="${esc(assetURL('assets/' + (seats[0].sprite || '')))}"><b>${esc(seats[0].name)}</b>${game.tierChip(seats[0].label)}</div><div class="db-dd-vs">VS</div><div class="db-dd-side p1"><img alt="" src="${esc(assetURL('assets/' + (seats[1].sprite || '')))}"><b>${esc(seats[1].name)}</b>${game.tierChip(seats[1].label)}</div></div><div class="db-dd-bet"><p>${esc(`All in on ${seats[0].name}: ${M.fmt(Math.floor(game.state.coins))} coins.`)}</p><p>${esc(`A win pays ${M.fmt(Math.floor(game.state.coins) * M.DESTINY_PAYOUT)} and ${seats[0].name} joins your roster.`)}</p></div>`;
      this.el.onclick = null;
      return;
    }
    const tut = game.state.destinyTut
      ? ''
      : `<div class="db-dd-tut"><b>What is this?</b><p>${this.auto ? 'Everything stops for one duel: you bet all the coins you hold on one of the two duelists, and the CPU plays the duel for you.' : 'Everything stops for one duel: you bet all the coins you hold on one of the two duelists, then you duel as them.'}</p><p>Win and you get 5× your bet back. Lose and it is gone. Upgrades and items do not change this payout.</p><button class="db-dd-ok" data-dd="ok">Got it</button></div>`;
    this.stage.innerHTML = `<div class="db-dd-intro"><div class="db-dd-side p0" data-dd="pick" data-seat="0" role="button" tabindex="0" aria-label="Bet on ${esc(seats[0].name)}"><img alt="" src="${esc(assetURL('assets/' + (seats[0].sprite || '')))}"><b>${esc(seats[0].name)}</b>${game.tierChip ? game.tierChip(seats[0].label) : ''}</div><div class="db-dd-vs">VS</div><div class="db-dd-side p1" data-dd="pick" data-seat="1" role="button" tabindex="0" aria-label="Bet on ${esc(seats[1].name)}"><img alt="" src="${esc(assetURL('assets/' + (seats[1].sprite || '')))}"><b>${esc(seats[1].name)}</b>${game.tierChip ? game.tierChip(seats[1].label) : ''}</div></div>
   <div class="db-dd-bet ${tut ? 'held' : ''}"><p>${esc(`All in: ${M.fmt(Math.floor(game.state.coins))} coins · a right call pays ${M.fmt(Math.floor(game.state.coins) * M.DESTINY_PAYOUT)}`)}</p><p class="db-dd-hint">${this.auto ? 'Tap the duelist you want to bet on. The CPU plays the duel.' : 'Tap the duelist you want to play.'}</p></div>${tut}`;
    this.el.onclick = e => {
      const button = e.target.closest('[data-dd]');
      if (!button) return;
      if (button.dataset.dd === 'ok') {
        game.state.destinyTut = true;
        game.dirty = true;
        this.el.querySelector('.db-dd-tut')?.remove();
        this.el.querySelector('.db-dd-bet')?.classList.remove('held');
        return;
      }
      if (
        button.dataset.dd === 'pick' &&
        this.phase === 'intro' &&
        this.t >= DESTINY_INTRO &&
        !this.el.querySelector('.db-dd-tut')
      )
        this.bet(Number(button.dataset.seat));
    };
  }
  // Places the all-in bet: takes every coin as stake, then auto-plays, hands over to the game's Free Duel screen, or starts the live PlayScreen.
  bet(seat) {
    const g = this.game,
      state = g.state;
    this.stake = Math.floor(state.coins);
    if (!state.settings.infinite) state.coins -= this.stake;
    if (state.destinyOpen) state.destinyOpen.stake = this.stake;
    this.pick = this.seat = seat;
    this.phase = 'play';
    g.dirty = true;
    g.paintTotal(true);
    g.boardSound('assets/sfx/shop-select.wav', 0.8);
    if (this.auto) {
      this.autoPlay(seat);
      return;
    } // Auto-play: stays in Shadow Betting, also in the full game (no Free Duel screen)
    // The game's own Free Duel screen plays it when the host has one (user, 2026-11-30 hotfix: Destiny Duels in the Free Duel UI):
    // your duelist's deck for this tier against the other duelist's, with both characters' upgrades. Shadow Betting closes
    // and reopens with the result (DuelBets.settleDestiny); an app closed meanwhile gets the stake back, as before.
    if (g.onDestinyDuel) {
      const raw = [this.tl.seats[seat], this.tl.seats[1 - seat]],
        names = raw.map(seat => g.seatOf(seat).name),
        mods = g.supply.modsFor(raw) || {};
      const record = {
        k: this.k,
        stake: this.stake,
        chosen: this.chosen ?? null,
        pickTier: this.pickTier || null,
        names
      };
      g.handOff(() =>
        g.onDestinyDuel({
          characters: raw.map(seat => Number(seat.id)),
          decks: raw.map(seat => g.deckList[seat.id + ':' + seat.tier]),
          passives: mods.passives || '',
          lp: mods.lp || [START_LP, START_LP],
          record,
          perf: !!g.perf?.(),
          fps: g.fps?.() || 120
        })
      );
      return;
    } // perf, fps: Performance mode and the FPS Cap in the Free Duel screen too (mobile.js)
    this.stage.innerHTML = '<div class="db-grid n1 db-dd-grid"></div>';
    // You play your duelist (always the bottom side); the opponent is the CPU.
    const seats = this.tl.seats.map(seat => g.seatOf(seat));
    this.playSeats = [seats[seat], seats[1 - seat]];
    this.pick = 0;
    this.el.classList.add('playing');
    this.view = new BoardView(g, this.stage.firstChild, {
      title: 'Destiny Duel',
      stakes: `You play ${this.playSeats[0].name} · all in ${M.fmt(this.stake)} · a win pays ${M.fmt(this.stake * M.DESTINY_PAYOUT)}`,
      slot: 9
    });
    this.view.seats(this.playSeats, 0);
    this.view.duelStart(0);
    this.screen = new PlayScreen(g, this, {
      view: this.view,
      raw: [this.tl.seats[seat], this.tl.seats[1 - seat]],
      seed: this.tl.seed
    });
  }
  // Auto-play Destiny Duels (Settings › Gameplay; itch.io request 2026-12-07: "make Destiny Duels automatic again"): the CPU
  // plays your duelist too. It is the duel you would have played (PlayScreen / the Free Duel hand-off): your duelist first,
  // the other duelist's deck for the same tier, the same seed and both characters' upgrades, recorded CPU vs CPU by the boards'
  // worker (DuelSupply.record; your pick is already first when it is the left one) and shown like a board duel (Replay, quiet:
  // no income, no cheats), at 1x like every Destiny Duel. finish() settles the all-in bet exactly as for a played one.
  autoPlay(seat) {
    const game = this.game,
      raw = [this.tl.seats[seat], this.tl.seats[1 - seat]];
    this.el.classList.add('auto');
    this.stage.innerHTML = '<div class="db-dd-wait"><span class="db-spinner"></span></div>';
    const recording =
      seat === 0
        ? Promise.resolve(this.tl)
        : game.supply.record(
            raw.map(seat => ({ id: seat.id, tier: seat.tier, key: seat.id + ':' + seat.tier })),
            true,
            () => !this.dead,
            { seed: this.tl.seed }
          );
    // Recording failed: the duel already recorded for this Destiny Duel, with the bet on the seat you picked.
    return recording.then(
      recorded => this.autoShow(recorded, 0),
      () => this.autoShow(this.tl, seat)
    );
  }
  // Shows a recorded duel on the board at 1x (auto-play); pick is the seat bet on.
  autoShow(tl, pick) {
    if (this.dead || this.phase !== 'play') return false;
    const g = this.game;
    this.pick = pick;
    this.stage.innerHTML = '<div class="db-grid n1 db-dd-grid"></div>';
    this.replay = new Replay(g, tl, { level: 1, slot: 1, pick, quiet: true });
    const mine = this.replay.seats[pick];
    this.view = new BoardView(g, this.stage.firstChild, {
      title: 'Destiny Duel',
      stakes: `CPU plays ${mine.name} · all in ${M.fmt(this.stake)} · a win pays ${M.fmt(this.stake * M.DESTINY_PAYOUT)}`,
      slot: 9
    });
    this.view.seats(this.replay.seats, pick);
    this.view.duelStart(pick);
    return true;
  }
  // The duel could not start (the engine failed to load): it is watched instead, as before.
  watchInstead() {
    const game = this.game;
    this.screen?.destroy();
    this.screen = null;
    this.el.classList.remove('playing');
    this.playSeats = null;
    this.pick = this.seat ?? 0; // the recording keeps its seat order: the bet stays on the seat you picked
    const timeline = this.tl;
    this.replay = new Replay(game, timeline, { level: 1, slot: 1, pick: this.pick, quiet: true });
    this.view.clear();
    this.view.seats(this.replay.seats, this.pick);
    this.view.duelStart(0);
  }
  // Called by the live PlayScreen with the finished duel's result.
  played(result) {
    if (this.phase !== 'play') return;
    this.playResult = result;
    this.finish();
  }
  // One game step of the Destiny Duel: the intro timer, then the replay, then the result hold.
  tick(dt) {
    this.t += dt;
    // A chosen duelist: the bet is placed at once (user, 2026-11-29).
    if (this.phase === 'intro' && this.chosen != null) this.bet(0);
    else if (this.phase === 'intro' && this.t >= DESTINY_INTRO) this.el.classList.add('ready'); // no chosen duelist: tap one to bet
    if (this.phase === 'play') {
      if (this.replay) {
        this.replay.tick(dt, this.view);
        if (this.replay.done) this.finish();
      }
    } else if (this.phase === 'result') {
      this.hold -= dt;
      if (this.hold <= 0) this.close();
    }
  }
  // Settles the bet: a win pays stake x M.DESTINY_PAYOUT, a loss pays nothing, no winner returns the stake; shows the result and counts the duel as played.
  finish() {
    const game = this.game,
      state = game.state,
      result = this.playResult || this.replay.result(),
      seatsOf = this.playSeats || this.replay.seats,
      won = result.winner === this.pick;
    this.phase = 'result';
    delete state.destinyOpen;
    this.hold = DESTINY_HOLD;
    state.destinyPlayed = (state.destinyPlayed || 0) + 1;
    const joins = won && this.chosen != null && M.rosterWin(state, this.pickTier, this.chosen);
    this.screen?.ended();
    this.view.ending(result.winner);
    this.view.outcome(result.winner, this.pick, !!this.playSeats);
    if (result.winner > 1) {
      if (!state.settings.infinite) state.coins += this.stake;
      this.view.show('<div class="db-result"><b>No winner · your bet comes back</b></div>');
    } else if (won) {
      const pay = this.stake * M.DESTINY_PAYOUT;
      M.earn(state, pay);
      state.stats.destinyWins = (state.stats.destinyWins || 0) + 1;
      this.view.show(
        `<div class="db-result good"><b>Destiny! ${M.fmt(pay)} coins${joins ? ` · ${esc(seatsOf[this.pick].name)} joins your roster` : ''}</b></div>`
      );
      game.fx?.(pay, this.view.root, 'jackpot', '');
      game.boardSound('assets/sfx/perfect-chime.wav', 1);
    } else {
      this.view.show(`<div class="db-result bad"><b>${esc(seatsOf[result.winner].name)} wins · fate said no</b></div>`);
      game.boardSound('assets/sfx/negation.wav', 0.8);
    }
    // Lost: reaching this amount again opens it again (user, 2026-11-26). Won: done for good, and a payout that crosses
    // the next milestone does not start another Destiny Duel straight away.
    if (!won)
      state.destiny = M.destinyMilestone(this.k - 1) || M.DESTINY_FIRST - 1; // lost or drawn: it opens again
    else
      state.destiny = Math.max(
        state.destiny || 0,
        M.destinyMilestone(Math.floor(Math.log10(Math.max(1, state.coins)) + 1e-9))
      );
    game.dirty = true;
    game.paintTotal(true);
    game.refreshShop();
  }
  // Closes the screen; an unfinished duel (state.destinyOpen) gets its stake and milestone back.
  close() {
    const state = this.game.state,
      open = state.destinyOpen;
    if (open && open.k === this.k) {
      state.destiny = open.prev;
      if (!state.settings.infinite) state.coins += open.stake || 0;
      delete state.destinyOpen;
      this.game.dirty = true;
    }
    this.dead = true;
    this.screen?.destroy();
    this.game.supply.release(this.tl);
    this.el.remove();
    if (this.game.destiny === this) this.game.destiny = null;
    this.game.last = performance.now();
    this.game.renderShop?.();
    this.game.paintDestiny?.();
  }
}

// A scaled-down duel field: card art in every zone, piles, hands and LP, with each CPU's portrait filling its
// half of the board behind it. Built once; afterwards only image sources, classes and text change.
// Board colours (idle-bets.css .db-board[data-slot]): a live duel's crosstable cells use its board's colour.
const SLOT_HUES = [200, 280, 140, 20, 330, 50, 175, 240, 0];
const CARD_BACK = 'assets/card-back.jpg',
  // EDOPro phase flags (PHASE_DRAW 1, STANDBY 2, MAIN1 4, BATTLE 8, MAIN2 256, END 512) and the short labels shown.
  PHASES = [
    [1, 'DP'],
    [2, 'SP'],
    [4, 'MP1'],
    [8, 'BP'],
    [256, 'MP2'],
    [512, 'EP']
  ];
// Thumbnail and full-size card art URLs by card id.
const cardSrc = code => assetURL('assets/cards-thumb/' + code + '.jpg'),
  cardFull = code => assetURL('assets/cards/' + code + '.jpg');
// The pointing hand (inline SVG, 48x56, fingertip at 19,4) of the first-time guide.
const GUIDE_HAND =
  '<svg viewBox="0 0 48 56" aria-hidden="true"><path d="M19 4c2.8 0 5 2.2 5 5v15.5l1.6-.4c2.7-.6 5 .6 5.9 2.7l1.3-.3c2.6-.6 5 .7 5.8 3l1.1-.2c3-.6 5.8 1.6 5.8 4.7V44c0 5-4 9-9 9H26.5c-3 0-5.8-1.4-7.6-3.8L7.3 34.1c-1.6-2.1-1.2-5.1 1-6.6 2-1.4 4.7-1.1 6.3.7L14 29V9c0-2.8 2.2-5 5-5z" fill="#ffffff" stroke="#1d1405" stroke-width="3" stroke-linejoin="round"/><path d="M24 25v10M31 27v8M38 30v6" stroke="#1d1405" stroke-width="2.5" stroke-linecap="round"/></svg>';
// The duel board shown by a Board, a bracket slot or a Destiny Duel: builds the DOM once, then frame() only updates sources, classes and text.
class BoardView {
  // slot picks the board colour (SLOT_HUES, slot 9 is the Destiny Duel).
  constructor(game, parent, { title, stakes, slot = 1 }) {
    this.game = game;
    this.destinyView = slot === 9;
    /* slot 9 = the Destiny Duel */ this.root = document.createElement('div');
    this.root.className = 'db-board';
    this.root.dataset.slot = slot;
    this.root.boardView = this; /* DuelBets.refreshSleeves */
    // Rows: 1 top hand/info · 2-3 top player's Spell/Trap and monsters · 4 middle · 5-6 bottom player's · 7 bottom hand.
    const zone = (classes, row, col) =>
      `<i class="z ${classes}" style="grid-area:${row}/${col}"><img alt="" draggable="false"><b></b></i>`;
    const cells = [];
    for (let i = 0; i < 5; i++) {
      cells.push(
        zone('st p1 s' + i, 2, 6 - i),
        zone('mz p1 m' + i, 3, 6 - i),
        zone('mz p0 m' + i, 5, 2 + i),
        zone('st p0 s' + i, 6, 2 + i)
      );
    }
    cells.push(
      zone('pile deck p1', 2, 1),
      zone('pile extra p1', 2, 7),
      zone('pile grave p1', 3, 1),
      zone('st field p1', 3, 7),
      zone('st field p0', 5, 1),
      zone('pile grave p0', 5, 7),
      zone('pile extra p0', 6, 1),
      zone('pile deck p0', 6, 7)
    );
    // Each name sits on its portrait's side (bottom player left, top player right) and the hand on the other side.
    const info = seat =>
      `<div class="db-who p${seat}" style="grid-area:${seat ? '1/4/2/8' : '7/1/8/5'}"><span class="db-name"></span><span class="db-chip"></span></div><div class="db-hand p${seat}" style="grid-area:${seat ? '1/1/2/4' : '7/5/8/8'}"></div>`;
    this.root.innerHTML = `<div class="db-head"><span class="db-league">${esc(title)}</span><span class="db-stakes">${esc(stakes)}</span></div><div class="db-field"><img class="db-art a0" alt=""><img class="db-art a1" alt=""><i class="db-danger p0"></i><i class="db-danger p1"></i><div class="db-gauge p0"><b>8000</b><i><s></s></i></div><div class="db-gauge p1"><b>8000</b><i><s></s></i></div><div class="db-mat">${info(1)}${cells.join('')}<div class="db-mid" style="grid-area:4/1/5/8"><span class="db-phases"><b class="db-turn"></b>${PHASES.map(([n, t]) => `<i data-ph="${n}">${t}</i>`).join('')}</span></div>${info(0)}</div></div><div class="db-overlay"></div>`;
    parent.append(this.root);
    // q: one element of this board; zones(p, cls): player p's five Monster ('mz') or Spell/Trap zone elements.
    const find = selector => this.root.querySelector(selector),
      zones = (seat, kind) =>
        [0, 1, 2, 3, 4].map(index => find(`.z.${kind}.p${seat}.${kind === 'mz' ? 'm' : 's'}${index}`));
    this.sides = [0, 1].map(seat => ({
      who: find('.db-who.p' + seat),
      name: find(`.db-who.p${seat} .db-name`),
      chip: find(`.db-who.p${seat} .db-chip`),
      lp: find(`.db-gauge.p${seat} b`),
      bar: find(`.db-gauge.p${seat} s`),
      gauge: find('.db-gauge.p' + seat),
      hand: find('.db-hand.p' + seat),
      mz: zones(seat, 'mz'),
      st: zones(seat, 'st'),
      field: find('.z.field.p' + seat),
      deck: find('.z.deck.p' + seat),
      extra: find('.z.extra.p' + seat),
      grave: find('.z.grave.p' + seat),
      art: find('.db-art.a' + seat),
      danger: find('.db-danger.p' + seat),
      last: null,
      handN: -1,
      back: ''
    }));
    this.mat = find('.db-mat');
    this.phases = [...this.root.querySelectorAll('.db-phases i')];
    this.turnEl = find('.db-turn');
    this.overlay = find('.db-overlay');
    this.field = find('.db-field');
  }
  // Summon, attack and damage sounds: in Destiny Duels, and on the only board on screen (user, 2026-11-29).
  get loud() {
    const game = this.game;
    return this.destinyView || (!game.openBracket && game.boards.length === 1);
  }
  // A short toast message on the field (1.6 s).
  toast(text) {
    const toast = document.createElement('div');
    toast.className = 'db-cheat-toast';
    toast.textContent = text;
    (this.field || this.root).append(toast);
    setTimeout(() => toast.remove(), 1600);
  }
  // Sets the board header's stake text, only when it changed.
  setStakes(text) {
    const el = this.root.querySelector('.db-stakes');
    if (el.textContent !== text) el.textContent = text;
  }
  // Same with HTML, compared through data-html so an unchanged header is not rebuilt.
  setStakesHTML(markup) {
    const el = this.root.querySelector('.db-stakes');
    if (el.dataset.html !== markup) {
      el.dataset.html = markup;
      el.innerHTML = markup;
    }
  }
  // Card art: the small thumbnail, else the full card (error listener in DuelBets), else the bare zone.
  // back: true for the normal card back, or a side's sleeve URL (BoardView.seats).
  card(zone, code, { back = false, label = '' } = {}) {
    const img = zone.firstChild,
      key = back ? 'back:' + back : String(code || '');
    if (zone.dataset.code !== key) {
      zone.dataset.code = key;
      if (!key) {
        img.removeAttribute('src');
        img.style.visibility = 'hidden';
      } else {
        img.style.visibility = '';
        if (back) {
          delete img.dataset.full;
          img.src = back === true ? assetURL(CARD_BACK) : back;
        } else {
          img.dataset.full = cardFull(code);
          img.src = cardSrc(code);
        }
      }
    }
    // The number is the zone's own <b>: effects (rings, bursts) get appended after it, so never use lastChild.
    const number = zone.children[1];
    if (number.textContent !== label) number.textContent = label;
  }
  // Each side's card sleeve (its character's choice, M.charSleeve) is set here, once per duel, never per frame: a new one
  // repaints that side's cards on the next frame (last=null) and the hand's backs through a CSS variable. A sleeve chosen
  // while the duel plays repaints at once (repaint: DuelBets.refreshSleeves).
  sleeve(seat, repaint = false) {
    const side = this.sides[seat],
      back = this.game.seatBack(side.seat);
    if (side.back === back) return;
    side.back = back;
    side.hand.style.setProperty('--db-sleeve', `url("${back}")`);
    const row = side.last;
    side.last = null;
    if (repaint && row) this.row(seat, row);
  }
  // Gives each side its duelist (portrait, name, sleeve) and marks the one bet on.
  seats(seats, pick = null) {
    seats.forEach((s, p) => {
      const v = this.sides[p],
        src = assetURL('assets/' + s.sprite);
      if (v.art.getAttribute('src') !== src) v.art.src = src;
      v.seat = s;
      this.sleeve(p);
      v.name.textContent = s.name;
      v.chip.innerHTML = this.game.tierChip(s.label);
      v.who.classList.toggle('picked', pick === p);
    });
  }
  // Empties both sides: LP back to 8000, no cards in hand or zones.
  clear() {
    for (const side of this.sides) {
      side.last = null;
      side.handN = -1;
      side.hand.innerHTML = '';
      side.lp.textContent = '8000';
      side.bar.style.transform = '';
      side.who.classList.remove('won', 'lost', 'low');
      side.gauge.classList.remove('low');
      side.danger.style.opacity = 0;
      side.danger.classList.remove('critical');
      for (const zone of [...side.mz, ...side.st, side.field, side.grave, side.deck, side.extra]) {
        zone.classList.remove('up', 'set', 'def');
        this.card(zone, 0);
      }
    }
    this.turnN = 0;
    this.turnEl.textContent = '';
    this.phase(0);
    this.field.classList.remove('playing');
  }
  // Shows one frame of the recording: the board snapshot first, then each event of it with its animation, sound and effect (effects follow lvl()).
  frame(board, events, replay) {
    this.field.classList.add('playing');
    if (board) board.forEach((row, p) => this.row(p, row));
    const anim = this.lvl() === 2;
    for (const event of events) {
      const seat = event[1],
        side = this.sides[seat];
      if (event[0] === 't') {
        this.turnN = (this.turnN || 0) + 1;
        this.turnEl.textContent = 'T' + this.turnN;
        this.turnEl.classList.toggle('p1', seat === 1);
      } else if (event[0] === 'p') this.phase(seat);
      else if (event[0] === 'c') this.activation(seat, event[2], event[3]);
      else if (event[0] === 'd' || event[0] === 'o') this.toss(seat, event[0], event[2] || []);
      else if (event[0] === 's' || event[0] === 'f') {
        const zone = side.mz[event[3]],
          atk = side.last?.[4 + event[3]]?.[1] || 0,
          boss = event[0] === 'f' || atk >= 2500;
        if (this.loud) {
          const sound = SUMMON_SFX.get(Number(event[2]));
          if (sound) this.game.boardSound(sound, 0.8);
          else if (!boss) this.game.boardSound('assets/sfx/deck-select.wav', 0.4);
        }
        // Boss monsters (2500+ ATK) and Fusions land hard: bigger slam, gold ring, a shake and a sound.
        if (anim && zone)
          zone.animate(
            boss
              ? [
                  { scale: 2.4, opacity: 0, translate: `0 ${seat ? '-' : ''}30%` },
                  { scale: 0.92, opacity: 1, translate: '0 0', offset: 0.6 },
                  { scale: 1 }
                ]
              : [
                  { scale: 1.6, opacity: 0.3 },
                  { scale: 1, opacity: 1 }
                ],
            { duration: boss ? 420 : 280, easing: 'ease-out' }
          );
        this.glow(zone, event[0] === 'f' ? '#c88cff' : boss ? '#ffd76a' : '#9fe3ff');
        this.ring(zone, boss ? '#ffd76a' : '#ffffffaa');
        if (boss) {
          this.shake(4);
          this.flash(seat, '#ffd76a44', 500);
          this.game.boardSound('assets/sfx/card-reveal.wav', 0.55);
        }
      } else if (event[0] === 'a') {
        const attacker = side.mz[event[2]];
        if (this.loud) this.game.swoosh();
        this.attackLine(
          attacker,
          event[3] >= 0 ? this.sides[1 - seat].mz[event[3]] : this.sides[1 - seat].gauge,
          event[3] < 0
        );
        if (anim && attacker)
          attacker.animate(
            [
              { translate: '0 0', scale: 1 },
              { translate: `0 ${seat ? 18 : -18}%`, scale: 1.12, offset: 0.35 },
              { translate: `0 ${seat ? 45 : -45}%`, scale: 1.05, offset: 0.6 },
              { translate: '0 0', scale: 1 }
            ],
            { duration: 340, easing: 'ease-in-out' }
          );
        const target = event[3] >= 0 ? this.sides[1 - seat].mz[event[3]] : null;
        if (anim && target)
          target.animate(
            [
              { opacity: 1, translate: '0 0' },
              { opacity: 0.3, translate: '3px 0', offset: 0.3 },
              { opacity: 1, translate: '-3px 0', offset: 0.6 },
              { opacity: 1, translate: '0 0' }
            ],
            { duration: 340, delay: 150 }
          );
        if (this.lvl()) {
          if (target) setTimeout(() => this.ring(target, '#ff5050'), 180);
          else setTimeout(() => this.flash(1 - seat, '#ff303066', 380), 170);
        }
      } else if (event[0] === 'l') {
        const change = event[2];
        this.damage(seat, change);
        if (anim)
          side.lp.animate([{ scale: 1.5, color: change < 0 ? '#ff6a6a' : '#7dff9a' }, { scale: 1 }], { duration: 420 });
        if (change < 0) {
          const hit = -change;
          this.shake(hit >= 3000 ? 7 : hit >= 1500 ? 4 : hit >= 700 ? 2 : 0);
          if (hit > 1000) this.hurt(seat, hit);
          if (hit >= 1500) this.flash(seat, '#ff202070', 450);
          if (hit >= 1000) this.game.boardSound('assets/sfx/count-lp-damage.wav', 0.5);
          else if (this.loud) this.game.boardSound('assets/sfx/count-lp-damage.wav', 0.4);
        } else if (change >= 1000) {
          this.flash(seat, '#40ff8050', 450);
          this.game.boardSound('assets/sfx/count-lp-heal.wav', 0.45);
        }
      }
    }
  }
  // Draws one side's snapshot row: LP, hand, zones, piles; only what differs from the last row is touched.
  row(seat, row) {
    const side = this.sides[seat],
      last = side.last;
    side.last = row;
    // Cells are small arrays, compared by value.
    const same = (left, right) => left === right || JSON.stringify(left) === JSON.stringify(right);
    if (!last || last[0] !== row[0]) {
      side.lp.textContent = Math.max(0, row[0]);
      side.bar.style.transform = `scaleY(${Math.max(0, Math.min(1, row[0] / START_LP))})`;
      this.danger(seat, row[0]);
    }
    if (side.handN !== row[1]) {
      side.handN = row[1];
      side.hand.innerHTML = '<i></i>'.repeat(Math.min(row[1], 8)) + (row[1] ? `<b>${row[1]}</b>` : '');
    }
    for (let i = 0; i < 5; i++) {
      const monster = row[4 + i],
        zone = side.mz[i];
      if (last && same(monster, last[4 + i])) continue;
      if (!monster) {
        if (last?.[4 + i]) this.poof(zone);
        zone.classList.remove('up', 'set', 'def');
        this.card(zone, 0);
        continue;
      }
      const [code, atk, def, pos] = monster,
        down = !(pos & POS_FACEUP),
        defence = !!(pos & POS_DEFENSE);
      zone.classList.toggle('set', down);
      zone.classList.toggle('up', !down);
      zone.classList.toggle('def', defence);
      this.card(zone, code, {
        back: down && (side.back || true),
        label: down ? '' : defence ? String(def) : String(atk)
      });
    }
    // Draws one Spell/Trap cell ([code, faceUp], or 0 when empty) into zone z.
    const spellTrap = (zone, cell) => {
      if (!cell) {
        zone.classList.remove('up', 'set');
        this.card(zone, 0);
        return;
      }
      const [code, up] = cell;
      zone.classList.toggle('set', !up);
      zone.classList.toggle('up', !!up);
      this.card(zone, code, { back: !up && (side.back || true) });
    };
    for (let i = 0; i < 5; i++) if (!last || !same(row[9 + i], last[9 + i])) spellTrap(side.st[i], row[9 + i]);
    if (!last || !same(row[14], last[14])) spellTrap(side.field, row[14]);
    if (!last || last[2] !== row[2])
      this.card(side.deck, 0, { back: !!row[2] && (side.back || true), label: String(row[2]) });
    if (!last || last[16] !== row[16])
      this.card(side.extra, 0, { back: !!row[16] && (side.back || true), label: row[16] ? String(row[16]) : '' });
    if (!last || last[3] !== row[3] || last[15] !== row[15] || last[17] !== row[17]) {
      this.card(side.grave, row[15] || 0, { label: row[3] ? String(row[3]) : '' });
    }
  }
  // ---- impact: 0 none (Off / reduced motion) · 1 light (no shakes or particles) · 2 full ----
  // 7+ duels on screen at once: every board drops to the light level (no shakes, rings, bursts, slams or lunges).
  // Performance mode: no decorative effect at all.
  lvl() {
    return this.game.perf?.() ? 0 : this.base();
  }
  // Effect level from settings and motion: 0 none, 1 light, 2 full (also 1 when the screen is crowded).
  base() {
    const fx = this.game.state.settings.fx,
      motionLevel = motion();
    return fx === 'off' || motionLevel === 0 ? 0 : fx === 'light' || motionLevel === 1 || this.game.crowded() ? 1 : 2;
  }
  // Performance mode keeps only what explains the duel: the attack beams, and the activated card's pop-up (instead of the
  // side tint medium detail used) whenever effects would show more than beams. 0 when Performance mode is off.
  essential() {
    return this.game.perf?.() ? this.base() : 0;
  }
  // Runs a Web Animation on a temporary element and removes the element when it ends or is cancelled.
  play(el, frames, opt) {
    return el
      .animate(frames, opt)
      .finished.catch(() => {})
      .finally(() => el.remove());
  }
  // Creates a temporary effect element inside the field (or another parent) with the given class.
  temp(cls, parent = this.field, tag = 'i') {
    const el = document.createElement(tag);
    el.className = cls;
    parent.append(el);
    return el;
  }
  // Shakes the whole board by px pixels (full effects only).
  shake(px) {
    if (this.lvl() < 2 || !px) return;
    this.mat.animate(
      [
        { translate: '0 0' },
        { translate: `${px}px ${-px * 0.6}px` },
        { translate: `${-px}px ${px * 0.5}px` },
        { translate: `${px * 0.5}px ${-px * 0.3}px` },
        { translate: '0 0' }
      ],
      { duration: 280, easing: 'ease-out' }
    );
  }
  // How much a board animates, by how busy the screen is (Discord 2026-11-26: show attacks, summons and activations,
  // scaled back as more duels are on screen): 3 full (1-3 duels) · 2 medium (4-6) · 1 low (7+, or Light effects) · 0 none.
  detail() {
    const level = this.lvl();
    if (!level) return 0;
    if (level === 1) return 1;
    const shown = this.game.openBracket ? 9 : this.game.boards.length;
    return shown <= 3 ? 3 : shown <= 6 ? 2 : 1;
  }
  // Attack: a beam from the attacker to the monster it hits, or to the defending player's LP bar on a direct attack.
  attackLine(from, to, direct) {
    if (!(this.detail() || this.essential()) || !from || !to) return;
    const box = this.field.getBoundingClientRect(),
      fromRect = from.getBoundingClientRect(),
      toRect = to.getBoundingClientRect();
    if (!box.width || !fromRect.width) return;
    const fromX = fromRect.left + fromRect.width / 2 - box.left,
      fromY = fromRect.top + fromRect.height / 2 - box.top,
      toX = toRect.left + toRect.width / 2 - box.left,
      toY = toRect.top + toRect.height / 2 - box.top,
      length = Math.hypot(toX - fromX, toY - fromY);
    const el = this.temp('db-atk' + (direct ? ' direct' : ''));
    el.style.left = fromX + 'px';
    el.style.top = fromY + 'px';
    el.style.width = length + 'px';
    el.style.rotate = Math.atan2(toY - fromY, toX - fromX) + 'rad';
    this.play(
      el,
      [
        { scale: '0 1', opacity: 1 },
        { scale: '1 1', opacity: 1, offset: 0.35 },
        { scale: '1 1', opacity: 1, offset: 0.7 },
        { scale: '1 1', opacity: 0 }
      ],
      { duration: 620, easing: 'ease-out' }
    );
  }
  // Summon: the zone lights up in the summon's colour.
  glow(zone, color) {
    if (this.detail() < 2 || !zone) return;
    zone.animate([{ boxShadow: `0 0 0 2px ${color},0 0 14px 4px ${color}` }, { boxShadow: '0 0 0 0 transparent' }], {
      duration: 700,
      easing: 'ease-out'
    });
  }
  // Activation: the card pops up over its player's side (green Spell, pink Trap, orange monster effect); medium detail
  // just tints that side.
  activation(seat, code, kind) {
    const essential = this.essential(),
      detail = essential ? (essential > 1 ? 3 : 0) : this.detail();
    if (detail < 2 || !code) return;
    const color = kind === 2 ? '#3fcf9a' : kind === 4 ? '#e05aa8' : '#f0a040';
    if (detail < 3) {
      this.flash(seat, color + '55', 420);
      return;
    }
    const el = this.temp('db-act');
    el.style.setProperty('--c', color);
    el.style.left = (seat ? 70 : 30) + '%';
    el.style.top = (seat ? 30 : 70) + '%';
    const img = document.createElement('img');
    img.alt = '';
    img.dataset.full = cardFull(code);
    img.src = cardSrc(code);
    el.append(img);
    this.play(
      el,
      [
        { opacity: 0, scale: 0.4 },
        { opacity: 1, scale: 1.08, offset: 0.18 },
        { opacity: 1, scale: 1, offset: 0.7 },
        { opacity: 0, scale: 1.04 }
      ],
      { duration: 900, easing: 'ease-out' }
    );
  }
  // Dice rolls and coin tosses: the results tumble in on the tossing player's side (dice faces, H / T coins).
  toss(seat, kind, results) {
    if (!this.detail() || !results.length) return;
    const el = this.temp('db-toss ' + (kind === 'd' ? 'dice' : 'coin'));
    el.innerHTML = results
      .slice(0, 6)
      .map(result =>
        kind === 'd' ? `<i>${Number(result) || '?'}</i>` : `<i class="${result ? 'h' : 't'}">${result ? 'H' : 'T'}</i>`
      )
      .join('');
    el.style.left = (seat ? 68 : 32) + '%';
    el.style.top = (seat ? 22 : 78) + '%';
    this.play(
      el,
      [
        { opacity: 0, scale: 0.3, rotate: '-200deg' },
        { opacity: 1, scale: 1.15, rotate: '12deg', offset: 0.25 },
        { opacity: 1, scale: 1, rotate: '0deg', offset: 0.35 },
        { opacity: 1, scale: 1, offset: 0.85 },
        { opacity: 0, scale: 1 }
      ],
      { duration: 1500, easing: 'ease-out' }
    );
  }
  // A word slammed onto the board (DUEL!, CORRECT!, MISS…).
  stamp(text, cls, x = 50, y = 50) {
    if (!this.lvl()) return;
    const el = this.temp('db-stamp ' + cls, this.field, 'b');
    el.textContent = text;
    el.style.left = x + '%';
    el.style.top = y + '%';
    this.play(
      el,
      [
        { opacity: 0, scale: 2.6 },
        { opacity: 1, scale: 0.94, offset: 0.16 },
        { opacity: 1, scale: 1, offset: 0.22 },
        { opacity: 1, scale: 1, offset: 0.78 },
        { opacity: 0, scale: 1.08 }
      ],
      { duration: 1400, easing: 'ease-out' }
    );
  }
  // A coloured flash over one player's half (0 = bottom, 1 = top) or the whole board (null).
  flash(seat, color, ms = 420) {
    if (!this.lvl()) return;
    const el = this.temp('db-flash');
    if (seat != null) {
      el.style.left = seat ? '50%' : '0';
      el.style.right = seat ? '0' : '50%';
    }
    el.style.background = `radial-gradient(ellipse at ${seat === 1 ? '100%' : seat === 0 ? '0%' : '50%'} 50%,${color},transparent 72%)`;
    this.play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
  }
  // A coloured ring that spreads from a zone (full effects only).
  ring(zone, color) {
    if (this.lvl() < 2 || !zone) return;
    const ring = this.temp('db-ring', zone);
    ring.style.borderColor = color;
    this.play(
      ring,
      [
        { opacity: 1, scale: 0.5 },
        { opacity: 0, scale: 2.1 }
      ],
      { duration: 520, easing: 'ease-out' }
    );
  }
  // A destroyed monster bursts out of its zone instead of just vanishing.
  poof(zone) {
    if (!this.lvl()) return;
    const img = zone.firstChild;
    if (!img.getAttribute('src') || img.style.visibility === 'hidden') return;
    const copy = img.cloneNode();
    copy.className = 'db-poof';
    zone.append(copy);
    this.play(
      copy,
      [
        { opacity: 1, scale: 1, rotate: '0deg' },
        { opacity: 0.8, scale: 1.25, rotate: '-6deg', offset: 0.3 },
        { opacity: 0, scale: 0.2, rotate: '25deg' }
      ],
      { duration: 460, easing: 'ease-in' }
    );
    if (this.lvl() > 1)
      for (let i = 0; i < 5; i++) {
        const shard = this.temp('db-shard', zone);
        const angle = Math.random() * Math.PI * 2,
          distance = 60 + Math.random() * 60;
        this.play(
          shard,
          [
            { opacity: 1, translate: '0 0', scale: 1 },
            { opacity: 0, translate: `${Math.cos(angle) * distance}% ${Math.sin(angle) * distance}%`, scale: 0.3 }
          ],
          { duration: 420 + Math.random() * 200, easing: 'ease-out' }
        );
      }
  }
  // A duel starts: DUEL! slams down (no glow or portrait fade: user, 2026-11-25).
  duelStart() {
    this.stamp('DUEL!', 'duel');
  }
  // The duel is over: the winner's half flares, the loser's fades; your call is stamped on top.
  outcome(winner, pick, played = false) {
    if (winner < 2 && this.lvl())
      this.sides[winner].art.animate([{ opacity: 0.32 }, { opacity: 0.7 }], { duration: 500, fill: 'forwards' });
    if (pick == null) return; // a Destiny Duel you played says who won, not whether a bet was right
    if (winner === pick) {
      this.stamp(played ? 'YOU WIN!' : 'CORRECT!', 'good', 50, 42);
      this.shake(3);
    } else this.stamp(played ? (winner > 1 ? 'DRAW' : 'YOU LOSE') : 'MISS', 'bad', 50, 42);
  }
  // The hit CPU's portrait shakes on any hit over 1000 damage, harder for bigger hits.
  hurt(seat, hit) {
    if (this.lvl() < 2) return;
    const px = Math.min(14, 4 + hit / 500),
      side = this.sides[seat];
    side.art.animate(
      [
        { translate: '0 0' },
        { translate: `${-px}px ${px * 0.3}px` },
        { translate: `${px}px ${-px * 0.3}px` },
        { translate: `${-px * 0.7}px 0` },
        { translate: `${px * 0.5}px ${px * 0.2}px` },
        { translate: `${-px * 0.25}px 0` },
        { translate: '0 0' }
      ],
      { duration: 420, easing: 'ease-out', composite: 'add' }
    );
  }
  // That player's half turns redder as their LP falls (none at 8000+, strongest at 0); under 1000 it pulses.
  danger(seat, lp) {
    const side = this.sides[seat],
      redness = Math.max(0, Math.min(1, 1 - lp / START_LP));
    side.danger.style.opacity = this.game.state.settings.fx === 'off' ? 0 : (redness ** 1.6 * 0.85).toFixed(3);
    side.danger.classList.toggle('critical', lp > 0 && lp < 1000 && this.lvl() > 0);
    side.who.classList.toggle('low', lp < 2000);
    side.gauge.classList.toggle('low', lp < 2000);
  }
  // The lit phase: Battle Phase covers its steps (8-128).
  phase(flag) {
    const key = flag >= 8 && flag < 256 ? 8 : flag;
    for (const light of this.phases) light.classList.toggle('on', Number(light.dataset.ph) === key);
  }
  // Damage numbers: rise from the hit player's half of the field (top player = upper half) and fade.
  damage(seat, amount) {
    if (!amount || this.game.state.settings.fx === 'off' || this.game.perf?.()) return;
    if ((this.dmgN || 0) >= (this.game.crowded() ? 2 : 4)) return;
    const el = document.createElement('b'),
      big = Math.abs(amount) >= 2000;
    el.className = 'db-dmg' + (amount > 0 ? ' heal' : '') + (big ? ' big' : '');
    el.textContent = amount > 0 ? '+' + amount : '−' + statText(-amount);
    el.style.left = (seat ? 72 + Math.random() * 12 : 16 + Math.random() * 12) + '%';
    el.style.top = 38 + Math.random() * 14 + '%';
    this.field.append(el);
    this.dmgN = (this.dmgN || 0) + 1;
    const done = () => {
      el.remove();
      this.dmgN--;
    };
    if (motion() === 0) {
      setTimeout(done, 700);
      return;
    }
    el.animate(
      [
        { opacity: 0, scale: 0.5, translate: '-50% 0' },
        { opacity: 1, scale: big ? 1.25 : 1.1, translate: '-50% -20%', offset: 0.15 },
        { opacity: 1, scale: 1, translate: '-50% -60%', offset: 0.7 },
        { opacity: 0, scale: 1, translate: '-50% -110%' }
      ],
      { duration: big ? 1300 : 1000, easing: 'ease-out' }
    )
      .finished.catch(() => {})
      .finally(done);
  }
  // Marks the winner's half as won and the loser's as lost.
  ending(winner) {
    this.sides.forEach((side, seat) => {
      side.who.classList.toggle('won', winner === seat);
      side.who.classList.toggle('lost', winner !== seat && winner < 2);
    });
  }
  // The betting view: each CPU's portrait fills its half of the board; tap a half to back that CPU.
  // A board you cannot afford to bet on is greyed out while it waits (user, 2026-11-26).
  betView(seats, attrs, afford, place) {
    this.clear();
    this.seats(seats);
    this.root.classList.toggle('poor', !afford);
    this.show(
      `<div class="db-bet">${seats.map((seat, index) => `<button class="db-pick s${index}" ${attrs(index)} ${afford ? '' : 'disabled'}><span><b>${esc(seat.name)}</b>${this.game.tierChip(seat.label)}</span></button>`).join('')}<span class="db-vs">VS</span><div class="db-place">${esc(place)}</div></div>`
    );
  }
  // Puts HTML in the board's overlay (the bet prompt, the waiting spinner ...) and switches the betting look on or off.
  show(markup) {
    this.overlay.innerHTML = markup;
    this.overlay.classList.toggle('on', !!markup);
    const betting = !!this.overlay.querySelector('.db-bet');
    this.root.classList.toggle('betting', betting);
    if (!betting) this.root.classList.remove('poor');
  }
  // Removes the board from the page.
  remove() {
    this.root.remove();
  }
}

// The board header's stakes: "Bet 10 · win 120", or "win 100–150" while the two duelists would pay different amounts.
const winText = (stake, [lo, hi = lo]) =>
  M.fmt(lo) === M.fmt(hi)
    ? `Bet ${M.fmt(stake)} · win ${M.fmt(lo)}`
    : `Bet ${M.fmt(stake)} · win ${M.fmt(lo)}–${M.fmt(hi)}`;
// One of the numbered boards of the first screen (before brackets): cycles load (fetch a recording) -> bet -> play -> result
// and pays the bet, then repeats.
class Board {
  // slot is the board number; it also decides the stake and payout level (M.LEAGUES).
  constructor(game, slot) {
    Object.assign(this, { game, slot });
    this.level = slot;
    this.phase = 'load';
    this.replay = null;
    this.next = null;
    this.fetch();
  }
  // "win" is exactly what backing the winner pays: the correct call plus their character Payout and tier bonuses (Discord,
  // 2026-12-01); before a pick, the two duelists' amounts (lower first). Fees, jackpots and finishes come on top.
  stakeText() {
    const game = this.game,
      timeline = this.replay?.tl || this.next,
      seats = timeline ? timeline.seats.map(seat => game.seatOf(seat)) : null,
      pick = this.replay?.pick;
    return winText(
      M.boardStake(this.level),
      pick != null && seats
        ? [M.winValue(game.state, seats[pick], this.level, this.slot)]
        : M.winRange(game.state, seats, this.level, this.slot)
    );
  }
  // Builds this board's view inside the boards grid.
  attach(grid) {
    this.view = new BoardView(this.game, grid, {
      title: `Board ${this.slot} · ${M.LEAGUES[this.slot - 1]}`,
      stakes: this.stakeText(),
      slot: this.slot
    });
    this.paint();
  }
  // Takes the view off the page (the duel carries on in memory).
  detach() {
    this.view?.remove();
    this.view = null;
  }
  // Asks the duel supply for the next recording and keeps it in this.next until the board needs it.
  fetch() {
    this.phase = 'load';
    this.game.supply
      .take()
      .then(recorded => {
        if (this.dead) return;
        this.next = recorded;
        this.phase = 'bet';
        this.betSince = this.game.clock;
        this.paint();
      })
      .catch(() => {
        if (!this.dead) setTimeout(() => this.fetch(), 3000);
      });
  }
  // Draws the board for its phase: the waiting spinner, the two bet buttons, the live duel or the result.
  paint() {
    const view = this.view;
    if (!view) return;
    view.setStakes(this.stakeText());
    if (this.phase === 'load') {
      view.clear();
      view.show('<div class="db-wait"><span class="db-spinner"></span>Shuffling decks…</div>');
      return;
    }
    if (this.phase === 'bet') {
      const seats = this.next.seats.map(seat => this.game.seatOf(seat)),
        stake = M.boardStake(this.level),
        afford = M.canAfford(this.game.state, stake);
      this.game.tierTip();
      view.betView(
        seats,
        index => `data-db="pick" data-slot="${this.slot}" data-seat="${index}"`,
        afford,
        (afford ? 'Place your bets' : 'Need ' + M.fmt(stake) + ' to bet') + ` · ${this.secondsLeft()}`
      );
      return;
    }
    if (this.phase === 'play') {
      view.show('');
      view.seats(this.replay.seats, this.replay.pick);
      const snapshot = this.replay.lastBoard(this.replay.i - 1);
      if (snapshot) view.frame(snapshot, [], this.replay);
      return;
    }
  }
  // No bet within 10 seconds: the duel starts anyway, without a bet (its fees still pay).
  secondsLeft() {
    return Math.max(0, Math.ceil((AUTO_START - (this.game.clock - (this.betSince ?? this.game.clock))) / 1000));
  }
  // Places the bet (seat 0 or 1) or skips it (null); auto marks an Auto Bet. Does nothing if the stake cannot be paid.
  bet(seat, auto = false) {
    if (this.phase !== 'bet') return;
    const stake = seat == null ? 0 : M.boardStake(this.level);
    if (seat != null && !M.spend(this.game.state, stake)) {
      this.paint();
      return;
    }
    const stats = this.game.state.stats;
    if (seat != null) {
      stats.bets++;
      if (!auto && this.game.state.guide < 1) {
        this.game.state.guide = 1;
        this.game.guide();
      }
    }
    this.stake = stake;
    this.game.spendFx(stake, this.view?.root);
    this.game.dirty = true;
    this.game.paintTotal();
    this.game.refreshShop();
    this.replay = new Replay(this.game, this.next, { level: this.level, slot: this.slot, pick: seat });
    this.next = null;
    this.phase = 'play';
    if (seat != null && M.isOn(this.game.state, 'fairfight')) this.replay.fairPlay({ pick: seat }, () => this.paint());
    this.view?.clear();
    this.paint();
    this.view?.duelStart(seat);
    this.game.boardSound(auto ? 'assets/sfx/deck-select.wav' : 'assets/sfx/shop-select.wav', auto ? 0.35 : 0.7);
  }
  // One game step: auto-bets when the bet window is over, plays the replay, then holds the result before the next duel.
  tick(dt) {
    if (this.phase === 'bet') {
      // Time's up: Auto Bet (if owned) still gets its pick in.
      if (this.game.clock - (this.betSince ?? this.game.clock) >= AUTO_START) {
        const game = this.game,
          state = game.state,
          autoBets = M.autoInterval(state) && this.next && M.canAfford(state, M.boardStake(this.level));
        this.bet(
          autoBets
            ? M.autoPick(
                state,
                this.next.seats.map(seat => game.seatOf(seat)),
                Math.random,
                { level: this.level, slot: this.slot }
              )
            : null,
          true
        );
        return;
      }
      // Only the countdown number changes: redrawing the whole betting view every second replaced the buttons under a
      // finger mid-tap, so phone taps were sometimes lost (user, 2026-11-26).
      const place = this.view?.overlay.querySelector('.db-place'),
        left = this.secondsLeft();
      if (place && !place.textContent.endsWith(' ' + left)) place.textContent = place.textContent.replace(/\d+$/, left);
      if (
        this.view &&
        !this.view.overlay.querySelector('.db-pick:not([disabled])') &&
        M.canAfford(this.game.state, M.boardStake(this.level))
      )
        this.paint();
    }
    if (this.phase === 'play') {
      this.replay.tick(dt, this.view);
      if (this.replay.done) this.finish();
    } else if (this.phase === 'result') {
      this.hold -= dt / M.speedOf(this.game.state);
      if (this.hold <= 0) {
        this.game.supply.release(this.replay?.tl);
        this.replay = null;
        this.fetch();
        this.paint();
      }
    }
  }
  // Duel over: pays the winnings (with the tier bonus and earned fees), counts stats and statistics, shows the result.
  finish() {
    const game = this.game,
      state = game.state,
      result = this.replay.result(),
      pick = this.replay.pick,
      pay = M.withTierBonus(
        state,
        result,
        M.duelPayout(state, result, this.level, this.slot, pick),
        this.replay.earned
      ),
      kind = result.reason;
    this.stake = 0;
    this.phase = 'result';
    this.hold = RESULT_HOLD;
    if (pick === result.winner) {
      state.stats.correct++;
      state.stats.slots[this.slot] = (state.stats.slots[this.slot] || 0) + 1;
    }
    if ([16, 20, 31, 33].includes(kind)) state.stats.exodia++;
    if (kind === WIN_REASON_DESTINY_BOARD) state.stats.destiny++;
    M.recordDeckResult(state, this.replay.tl.seats, result.winner, kind);
    this.view?.ending(result.winner);
    this.view?.outcome(result.winner, pick);
    const winnerName = result.winner < 2 ? this.replay.seats[result.winner].name : 'Nobody';
    this.view?.show(
      `<div class="db-result ${pick === result.winner ? 'good' : pick == null ? '' : 'bad'}"><b>${esc(winnerName)} wins</b></div>`
    );
    game.payParts(pay, this.view?.root);
    game.dirty = true;
  }
  // Gives the stake back for a duel still playing (when the screen closes or the page hides).
  refund() {
    if (this.phase === 'play' && this.stake) {
      if (!this.game.state.settings.infinite) this.game.state.coins += this.stake;
      this.stake = 0;
    }
  }
  // Releases the recordings and removes the view.
  destroy() {
    this.dead = true;
    this.game.supply.release(this.replay?.tl);
    this.game.supply.release(this.next);
    this.detach();
  }
}
// Exodia / other jackpots: Exodia's card art scales in and out where the payout came from (other jackpots show nothing here).
DuelBets.prototype.jackpot = function (label, from) {
  if (!this.el || this.state.settings.fx === 'off' || !motion() || this.perf()) return;
  const art = /EXODIA/.test(label) ? 33396948 : null,
    at = this.spot(from);
  if (!at) return;
  // Kept light on purpose: one image scaling in and out, no full-screen flash or shake.
  if (art) {
    const img = document.createElement('img');
    img.className = 'db-splash';
    img.alt = '';
    img.src = assetURL('assets/cards/' + art + '.jpg');
    img.style.left = at.x + 'px';
    img.style.top = at.y + 'px';
    img.style.width = Math.min(200, at.h * 0.55 * 0.69, at.w * 0.4) + 'px';
    this.el.fx.append(img);
    img
      .animate(
        [
          { opacity: 0, scale: 0.6 },
          { opacity: 1, scale: 1, offset: 0.15 },
          { opacity: 1, scale: 1, offset: 0.8 },
          { opacity: 0, scale: 1.08 }
        ],
        { duration: 1800, easing: 'ease-out' }
      )
      .finished.catch(() => {})
      .finally(() => img.remove());
  }
};
DuelBets.prototype.payParts = function (pay, from) {
  // Each part of a payout pops on its own: jackpots get the big treatment.
  pay.parts.forEach(([label, value, big], i) =>
    setTimeout(() => {
      if (!this.el) return;
      const jackpot = /JACKPOT|Alternate|Deck-out/.test(label);
      this.gain(value, {
        from,
        size: jackpot ? 'jackpot' : big ? 'medium' : 'small',
        label: big && !jackpot ? label : ''
      });
      if (jackpot) {
        this.jackpot(label, from);
        this.banner(label + '!', from || null);
      }
    }, i * 260)
  );
};

// The bracket's standings (its round-robin table): all 9 CPUs ranked by wins (damage dealt breaks ties). After each duel
// the rows glide to their new places (FLIP: measure, reorder, animate the difference) and the winner/loser rows flash.
class Standings {
  // compact is the small version shown inside the bracket tile.
  constructor(bracket, el, compact) {
    Object.assign(this, { bracket, el, compact });
    this.build();
  }
  // Builds one row per roster CPU.
  build() {
    const bracket = this.bracket,
      game = bracket.game;
    this.rows = bracket.roster.map((deck, index) => {
      const seat = game.seatOf(deck),
        row = document.createElement('div');
      row.className = 'db-st-row';
      row.dataset.i = index;
      row.innerHTML = `<span class="rk"></span><img alt="" src="${assetURL('assets/' + seat.sprite)}"><span class="nm">${esc(seat.name)}</span>${game.tierChip(seat.label)}<b class="w"></b><b class="l"></b>${this.compact ? '' : '<small class="dm"></small>'}`;
      return row;
    });
    this.el.innerHTML = `<div class="db-st-head"><span>#</span><span></span><span>CPU</span><span></span><b>W</b><b>L</b>${this.compact ? '' : '<small>DMG</small>'}</div>`;
    this.el.append(...this.rows);
    this.update(null, null, false);
  }
  // Reorders the rows by M.standings, flashing the winner and loser of the duel just settled (animated unless effects are off).
  update(win = null, lose = null, animate = true) {
    const bracket = this.bracket,
      order = M.standings(bracket.wins, bracket.dmg),
      animated = animate && motion() && bracket.game.state.settings.fx !== 'off' && !bracket.game.perf?.();
    const before = animated ? new Map(this.rows.map(row => [row, row.offsetTop])) : null;
    order.forEach((cpu, rank) => {
      const row = this.rows[cpu];
      row.querySelector('.rk').textContent = rank + 1;
      row.querySelector('.w').textContent = bracket.wins[cpu];
      row.querySelector('.l').textContent = bracket.losses[cpu];
      const dm = row.querySelector('.dm');
      if (dm) dm.textContent = M.fmt(bracket.dmg[cpu]);
      row.classList.toggle('mine', bracket.bet?.pick === cpu);
      row.classList.toggle(
        'live',
        bracket.phase === 'live' && bracket.slots.some(duel => duel && !duel.done && duel.pair.includes(cpu))
      );
      row.classList.toggle('top', rank === 0 && bracket.wins[cpu] > 0);
      this.el.append(row);
    });
    if (!animated) return;
    for (const row of this.rows) {
      const shift = before.get(row) - row.offsetTop;
      if (shift)
        row.animate([{ translate: `0 ${shift}px` }, { translate: '0 0' }], {
          duration: 1200,
          easing: 'cubic-bezier(.45,0,.2,1)'
        });
    }
    if (win != null)
      this.rows[win].animate([{ backgroundColor: '#3ddc7a88' }, { backgroundColor: 'transparent' }], {
        duration: 1500,
        easing: 'ease-out'
      });
    if (lose != null)
      this.rows[lose].animate([{ backgroundColor: '#ff505070' }, { backgroundColor: 'transparent' }], {
        duration: 1500,
        easing: 'ease-out'
      });
  }
  // Highlights the champion's row at the end of a bracket.
  crown(cpu) {
    this.update();
    const row = this.rows[cpu];
    row.classList.add('champ');
    if (motion() && !this.bracket.game.perf?.())
      row.animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 700, iterations: 2 });
  }
}

// A bracket: a round-robin league of the same 9 random CPUs (every tier) — 36 pairings, everyone meets everyone once.
// Its 9 boards never wait for each other: as soon as a duel ends (and its result has shown), that board takes the
// next unplayed pairing, so a CPU may be in several duels at once. When all 36 are played, most wins is champion.
// It waits at the start for your champion bet (or Auto Champion Bet, or "Start without a bet").
// SLOT_HOLD: ms a finished bracket duel's result stays before its board takes the next pairing. pairKey names a pairing, e.g. "2-7".
const SLOT_HOLD = 1200,
  pairKey = pair => pair[0] + '-' + pair[1];
// A bracket: the 9 CPUs, the 36 pairings still to play, the nine slots (boards) running them, the standings and the champion bet.
class Bracket {
  // index is the bracket number (1 to 9); saved is the stored state of an unfinished bracket (state.brackets_saved) to resume.
  constructor(game, index, saved) {
    Object.assign(this, { game, index });
    this.slots = Array(9).fill(null);
    this.views = null;
    const roster = saved?.roster?.map(key => game.deck(key)).filter(Boolean),
      size = M.ROSTER_SIZE,
      counts = list => (Array.isArray(list) && list.length === size ? list.map(Number) : Array(size).fill(0));
    if (roster?.length === size) {
      this.roster = roster;
      this.wins = counts(saved.wins);
      this.losses = counts(saved.losses);
      this.dmg = counts(saved.dmg);
      this.results = saved.results && typeof saved.results === 'object' ? { ...saved.results } : {};
      this.bet = saved.bet ?? null;
      const started = !!saved.started || Object.keys(this.results).length > 0;
      this.skipBet = started && !this.bet;
      // A saved pair of roster indexes that is still valid for this roster.
      const valid = pair =>
        Array.isArray(pair) &&
        pair.length === 2 &&
        pair.every(cpu => Number.isInteger(cpu) && cpu >= 0 && cpu < size) &&
        pair[0] !== pair[1];
      this.queue = Array.isArray(saved.queue)
        ? saved.queue.filter(valid)
        : this.allPairs().filter(pair => this.results[Math.min(...pair) + '-' + Math.max(...pair)] == null);
      if (!this.queue.length) {
        this.fresh();
        return;
      }
      this.phase = 'bet';
      this.left = started || this.bet ? 0 : BET_WINDOW;
    } else this.fresh();
  }
  // Every pairing of the round robin, round by round (M.roundPairs), as the queue of duels to play.
  allPairs() {
    const out = [];
    for (let round = 0; round < M.BRACKET_ROUNDS; round++) out.push(...M.roundPairs(round, Math.random));
    return out;
  }
  // Draws a new roster of M.ROSTER_SIZE CPUs (weighted by character upgrades), clears wins, losses, damage, results and the bet, and refills the queue.
  fresh() {
    this.roster = M.pickRoster(
      this.game.pool,
      Math.random,
      M.ROSTER_SIZE,
      id => M.charWeight(this.game.state, id) * this.game.share({ id }),
      id => this.game.who(id)
    );
    const size = M.ROSTER_SIZE;
    this.wins = Array(size).fill(0);
    this.losses = Array(size).fill(0);
    this.dmg = Array(size).fill(0);
    this.results = {};
    this.bet = null;
    this.skipBet = false;
    this.ready = new Map();
    this.asking = new Set();
    this.queue = this.allPairs();
    this.phase = 'bet';
    this.left = BET_WINDOW;
    this.champion = null;
    for (let i = 0; i < 9; i++) this.slots[i] = null;
    this.table?.build();
    this.buildTile();
    this.paintAll();
  }
  // Duels still playing go back to the front of the queue: they replay from the start next time.
  saved() {
    const live = this.slots.filter(d => d && !d.done).map(d => d.pair);
    return {
      roster: this.roster.map(deck => deck.key),
      wins: [...this.wins],
      losses: [...this.losses],
      dmg: [...this.dmg],
      results: { ...this.results },
      bet: this.bet,
      queue: [...live, ...this.queue],
      started: this.phase === 'live'
    };
  }
  // The payout level of a slot of this bracket.
  level(slot) {
    return M.slotLevel(slot, this.index);
  }
  // Whose upgrades a duel of this bracket is played with (Fair Fight: your single-duel pick; Champion's Stage: your champion
  // pick); null when neither switch is on, so duels stay plain and shared with the library.
  fairCtx(d) {
    const s = this.game.state,
      ff = M.isOn(s, 'fairfight'),
      cs = M.isOn(s, 'champstage') && !!this.bet;
    if (!ff && !cs) return null;
    return { pick: ff ? (d?.pick ?? null) : null, champion: cs ? (this.roster[this.bet.pick]?.id ?? null) : null };
  }
  // Applies Fair Fight / Champion's Stage to a duel: swaps in a recording made with the chosen upgrades left out.
  fairPlay(d) {
    const ctx = this.fairCtx(d);
    if (ctx && d?.replay)
      d.replay.fairPlay(ctx, () => {
        if (this.slots.includes(d) && !d.done) this.paintDuel(d);
      });
  }
  // Number of pairings already settled.
  played() {
    return Object.keys(this.results).length;
  }
  // Number of pairings in a whole bracket: 36 for 9 CPUs.
  total() {
    return (M.ROSTER_SIZE * (M.ROSTER_SIZE - 1)) / 2;
  }
  // How far a duel is (0 to 1), from its replay, or from its estimate while the recording is still being made.
  progress(d) {
    return !d
      ? 0
      : d.done
        ? 1
        : d.replay
          ? Math.min(1, d.replay.t / d.replay.sched.total)
          : d.model
            ? Math.min(1, d.model.t / d.model.dur)
            : 0;
  }
  // ---- running ----
  tick(gameDt, dt) {
    if (this.phase === 'bet') {
      if (!this.bet && !this.skipBet) {
        if (M.isOn(this.game.state, 'autochamp') && this.autoChampion()) return;
        if ((this.tileAt = (this.tileAt || 0) + dt) > 480) {
          this.tileAt = 0;
          this.paintAll();
        }
        return;
      }
      this.left -= dt;
      if (this.left <= 0) {
        this.phase = 'live';
        this.paintAll();
      }
      return;
    }
    if (this.phase === 'final') {
      this.left -= dt;
      if (this.left <= 0) this.fresh();
      else if ((this.tileAt = (this.tileAt || 0) + dt) > 480) {
        this.tileAt = 0;
        this.paintTile();
        this.paintHead();
      }
      return;
    }
    let busy = false;
    for (let slotIndex = 0; slotIndex < 9; slotIndex++) {
      let d = this.slots[slotIndex];
      if (!d || (d.done && (d.hold -= dt) <= 0)) {
        if (d) this.game.supply.release(d.replay?.tl);
        d = this.slots[slotIndex] = this.queue.length ? this.startSlot(slotIndex) : null;
      }
      if (!d) continue;
      busy = true;
      if (d.done) continue;
      if (d.replay) {
        d.replay.tick(gameDt, d.view || null, d.view ? null : this.cellFor(d));
        if (d.replay.done) this.settle(d, d.replay.result(), d.replay);
      } else if (d.model) {
        d.model.t += gameDt;
        if (d.model.t >= d.model.dur) this.settleModel(d);
      }
    }
    if (!busy && !this.queue.length) {
      this.finish();
      return;
    }
    if ((this.tileAt = (this.tileAt || 0) + dt) > 480) {
      this.tileAt = 0;
      if (this.game.openBracket === this) {
        this.paintHead();
        for (const d of this.slots) if (d && !d.done) this.paintChips(d);
      } else this.paintTile();
    }
  }
  // Starts the next queued pairing on slot i (index) and requests its recording; a rough estimate (d.model) can play meanwhile.
  startSlot(slotIndex) {
    const pair = this.queue.shift(),
      d = {
        pair,
        slot: slotIndex + 1,
        pick: null,
        stake: 0,
        replay: null,
        model: null,
        done: false,
        winner: null,
        hold: SLOT_HOLD,
        view: this.views?.[slotIndex] || null
      };
    const ready = this.ready?.get(pairKey(pair));
    if (ready) {
      this.ready.delete(pairKey(pair));
      d.replay = new Replay(this.game, ready, { level: this.level(d.slot), slot: d.slot, pick: null });
      this.fairPlay(d);
    } else {
      this.modelFor(d);
      if (this.game.openBracket === this) this.request(d);
    }
    this.paintDuel(d);
    this.table?.update(null, null, false);
    this.prefetch();
    return d;
  }
  // While the bracket is open, the next pairings in the queue are recorded ahead so new duels start at once.
  prefetch() {
    if (this.game.openBracket !== this || this.phase === 'final') return;
    this.ready ??= new Map();
    this.asking ??= new Set();
    for (const pair of this.queue.slice(0, 12)) {
      const key = pairKey(pair);
      if (this.ready.has(key) || this.asking.has(key)) continue;
      this.asking.add(key);
      this.game.supply
        .record(
          pair.map(cpu => this.roster[cpu]),
          false,
          () => !this.dead && this.game.openBracket === this && this.queue.some(queued => pairKey(queued) === key),
          { ctx: this.fairCtx(null) }
        )
        .then(recorded => {
          this.asking.delete(key);
          if (!this.dead && this.queue.some(p => pairKey(p) === key)) this.ready.set(key, recorded);
        })
        .catch(() => this.asking.delete(key));
    }
  }
  // Nobody is watching: settle it from the decks' records, over the length of a real recorded duel.
  async modelFor(d) {
    const sample = await this.game.supply.sample();
    if (d.done || d.replay || this.dead) return;
    const [deckA, deckB] = d.pair.map(cpu => this.roster[cpu]),
      stats = this.game.supply.stats,
      winner = M.modelWinner(deckA, deckB, stats, Math.random);
    d.model = {
      t: 0,
      dur: sample ? M.schedule(sample).total : 30000,
      winner,
      reason: M.modelWinKind(winner ? deckB : deckA, stats, Math.random),
      sample
    };
  }
  // Asks the supply to record the duel of slot d; the replay takes over from the estimate's position when it arrives, or falls back to the estimate if recording fails.
  request(d) {
    if (d.replay || d.asked || d.done) return;
    d.asked = true;
    this.game.supply
      .record(
        d.pair.map(cpu => this.roster[cpu]),
        true,
        () => !d.done && !this.dead && this.slots.includes(d),
        { ctx: this.fairCtx(d) }
      )
      .then(recorded => {
        d.asked = false;
        if (d.done || this.dead || !this.slots.includes(d)) return;
        const start = d.model ? Math.min(0.95, d.model.t / d.model.dur) : 0;
        d.replay = new Replay(this.game, recorded, {
          level: this.level(d.slot),
          slot: d.slot,
          pick: d.pick,
          start: start * M.schedule(recorded).total
        });
        d.model = null;
        this.fairPlay(d);
        this.paintDuel(d);
      })
      .catch(() => {
        d.asked = false;
        if (!d.done && !d.model) this.modelFor(d);
      });
  }
  // Single-duel bets: open for the first quarter of each duel (the board's header shows the two buttons).
  bettable(d) {
    return (
      !!d && this.phase === 'live' && !d.done && d.pick == null && (d.replay || d.model) && this.progress(d) < 0.25
    );
  }
  // The duels of this bracket that can still be bet on and that the player can afford.
  openBets() {
    return this.slots.filter(d => this.bettable(d) && M.canAfford(this.game.state, M.boardStake(this.level(d.slot))));
  }
  // Bets on a slot's duel (seat 0 or 1) at the board stake.
  betDuel(slotIndex, seat) {
    const d = this.slots[slotIndex];
    if (!this.bettable(d)) return;
    const stake = M.boardStake(this.level(d.slot));
    if (!M.spend(this.game.state, stake)) return;
    d.pick = seat;
    d.stake = stake;
    if (d.replay) {
      d.replay.pick = seat;
      this.fairPlay(d);
    }
    this.game.state.stats.bets++;
    this.game.spendFx(stake, d.view?.root || this.cellFor(d));
    this.game.dirty = true;
    this.game.paintTotal();
    this.game.refreshShop();
    this.paintDuel(d);
  }
  // Auto Champion Bet: random, or the highest-tier CPU with Scouting Report (ties at random).
  autoChampion() {
    const state = this.game.state;
    if (!M.canAfford(state, M.championStake(state, this.index))) return false;
    let pick = Math.floor(Math.random() * this.roster.length);
    if (M.isOn(state, 'scout')) {
      const best = Math.max(...this.roster.map(deck => M.tierRank(deck.label))),
        top = this.roster.map((deck, index) => index).filter(index => M.tierRank(this.roster[index].label) === best);
      pick = top[Math.floor(Math.random() * top.length)];
    }
    return this.betChampion(pick);
  }
  // Places the champion bet on roster index i. Returns false when it is too late or too expensive.
  betChampion(cpu) {
    if (this.phase !== 'bet' || this.bet) return false;
    const stake = M.championStake(this.game.state, this.index);
    if (!M.spend(this.game.state, stake)) return false;
    this.bet = { pick: cpu, stake };
    this.game.spendFx(stake, this.game.openBracket === this ? this.game.el.stage : null);
    this.left = Math.min(this.left, 1500);
    this.game.dirty = true;
    this.game.paintTotal();
    this.game.refreshShop();
    this.table?.update();
    this.paintAll();
    return true;
  }
  // Settles a duel that was only an estimate (no recording came back), using fees of a comparable recorded duel.
  settleModel(d) {
    const estimate = d.model,
      sample = estimate.sample,
      state = this.game.state,
      level = this.level(d.slot);
    // Fees from a comparable recorded duel stand in for this one's events.
    let fees = 0;
    if (sample) for (const frame of sample.frames) fees += M.eventIncome(state, frame[0], level);
    const result = {
      winnerId: this.roster[d.pair[estimate.winner]]?.id,
      winner: estimate.winner,
      reason: estimate.reason,
      turns: sample?.turns || 10,
      winnerLp: sample && sample.winner < 2 ? M.finalLp(sample, sample.winner) : 4000,
      winnerTier: this.roster[d.pair[estimate.winner]].label
    };
    if (fees > 0) this.game.gain(fees, { from: this.cellFor(d), size: 'small' });
    const dmg = [0, 0];
    if (result.winner < 2) {
      dmg[result.winner] = START_LP;
      dmg[1 - result.winner] = START_LP - result.winnerLp;
    }
    this.settle(d, result, null, dmg, fees);
  }
  // Records a finished duel: wins, damage, payout of a single-duel bet, standings; ends the bracket after the last pairing.
  settle(d, result, replay, damage, fees = replay?.earned || 0) {
    d.done = true;
    d.winner = result.winner;
    const state = this.game.state;
    if (result.winner < 2) {
      this.wins[d.pair[result.winner]]++;
      this.losses[d.pair[1 - result.winner]]++;
    }
    this.results[Math.min(...d.pair) + '-' + Math.max(...d.pair)] = result.winner < 2 ? d.pair[result.winner] : -1;
    const dmg = replay ? M.damageDealt(replay.tl) : damage;
    if (dmg) {
      this.dmg[d.pair[0]] += dmg[0] || 0;
      this.dmg[d.pair[1]] += dmg[1] || 0;
    }
    this.table?.update(
      result.winner < 2 ? d.pair[result.winner] : null,
      result.winner < 2 ? d.pair[1 - result.winner] : null
    );
    if (!this.game.openBracket) this.paintTile();
    if (d.pick === result.winner && d.pick != null) {
      state.stats.correct++;
    }
    if ([16, 20, 31, 33].includes(result.reason)) state.stats.exodia++;
    if (result.reason === WIN_REASON_DESTINY_BOARD) state.stats.destiny++;
    M.recordDeckResult(
      state,
      d.pair.map(cpu => this.roster[cpu]),
      result.winner,
      result.reason
    );
    const pay = M.withTierBonus(state, result, M.duelPayout(state, result, this.level(d.slot), d.slot, d.pick), fees);
    d.stake = 0;
    this.game.payParts(pay, d.view?.root || this.cellFor(d));
    d.view?.ending(result.winner);
    d.view?.outcome(result.winner, d.pick);
    if (d.view) {
      const name = result.winner < 2 ? this.game.seatOf(this.roster[d.pair[result.winner]]).name : 'Nobody';
      d.view.setStakes('');
      d.view.show(
        `<div class="db-result ${d.pick == null ? '' : d.pick === result.winner ? 'good' : 'bad'}"><b>${esc(name)} wins</b></div>`
      );
    }
    this.game.dirty = true;
  }
  // Bracket over: the champion is the first of the standings; pays the champion bet and shows the crown.
  finish() {
    const order = M.standings(this.wins, this.dmg),
      champ = order[0],
      state = this.game.state;
    if (this.bet) {
      if (this.bet.pick === champ) {
        state.stats.champions++;
        const payout = M.championPayout(state, this.index);
        setTimeout(() => {
          if (!this.game.el) return;
          this.game.gain(payout, {
            from: this.game.openBracket === this ? this.game.el.stage : this.tile,
            size: 'big',
            label: 'CHAMPION'
          });
        }, 300);
      }
      this.bet = null;
    }
    // The winner shows big on the bracket itself (portrait, name, "Winner" on top), not as a banner across the whole
    // screen (user, 2026-11-26).
    this.champion = champ;
    this.phase = 'final';
    this.left = FINAL_HOLD;
    this.table?.crown(champ);
    this.paintAll();
    this.game.save();
  }
  // ---- drawing ----
  tileStatus() {
    return this.phase === 'bet'
      ? this.bet || this.skipBet
        ? 'Starting…'
        : 'Waiting for your champion bet'
      : this.phase === 'final'
        ? `Winner: ${this.game.seatOf(this.roster[this.champion]).name}`
        : `${this.played()} / ${this.total()} duels`;
  }
  // Text of the champion bet line shown in the bracket's tile and head.
  betHTML() {
    const game = this.game,
      state = game.state,
      money = `bet ${M.fmt(M.championStake(state, this.index))} · pays ${M.fmt(M.championPayout(state, this.index))}`;
    return this.bet
      ? `Your pick: ${esc(game.seatOf(this.roster[this.bet.pick]).name)} · ${money}`
      : `Champion ${money}`;
  }
  // While the bracket waits for its champion bet, a big prompt sits in its middle (the tile and the open view).
  promptHTML(host = null) {
    if (this.phase === 'final' && this.champion != null) {
      if (!host?.classList.contains('db-bracket')) return '';
      const winner = this.game.seatOf(this.roster[this.champion]);
      return `<span class="db-winner"><small>Winner</small><img alt="" src="${esc(assetURL('assets/' + winner.sprite))}"><b>${esc(winner.name)}</b></span>`;
    }
    if (this.phase !== 'bet' || this.bet || this.skipBet) return '';
    const state = this.game.state,
      stake = M.championStake(state, this.index),
      affordable = M.canAfford(state, stake);
    return `<span class="db-champ-prompt"><span class="db-champ-btn" data-db="champion" data-b="${this.index}"><small>Bet on the champion</small><b>${M.fmt(stake)}</b><em>pays ${M.fmt(M.championPayout(state, this.index))}</em></span>${affordable ? '' : `<span class="db-champ-skip" data-db="skip-champion" data-b="${this.index}">Start without a bet</span>`}</span>`;
  }
  // Draws the champion-bet prompt (or a one-line status) in a host element.
  paintPrompt(host) {
    if (!host) return;
    const markup = this.promptHTML(host);
    let el = host.querySelector(':scope>.db-champ-host');
    if (!el) {
      el = document.createElement('span');
      el.className = 'db-champ-host';
      host.append(el);
    }
    if (el.dataset.html !== markup) {
      el.dataset.html = markup;
      el.innerHTML = markup;
    }
  }
  // The tile is a round-robin crosstable: the 9 CPUs down the side and across the top (18 portraits); each cell is
  // one matchup — W/L for the row CPU once played, both portraits side by side while that duel is live.
  buildTile() {
    if (!this.tile) return;
    const size = M.ROSTER_SIZE,
      game = this.game,
      face = cpu => `<img alt="" src="${assetURL('assets/' + game.seatOf(this.roster[cpu]).sprite)}">`;
    let cells = '<i class="corner"></i>';
    for (let col = 0; col < size; col++) cells += `<i class="hd col" data-c="${col}">${face(col)}</i>`;
    for (let row = 0; row < size; row++) {
      cells += `<i class="hd row" data-r="${row}">${face(row)}</i>`;
      for (let col = 0; col < size; col++)
        cells += row === col ? '<i class="x"></i>' : `<i class="c" data-a="${row}" data-b="${col}"><s></s></i>`;
    }
    this.tile.innerHTML = `<span class="db-bk-top"><span class="db-bk-title">${esc(M.bracketName(this.index))}</span><span class="db-bk-status"></span></span><span class="db-bk-bar"><i></i></span><span class="db-bk-cross"><span class="db-xt">${cells}</span></span><span class="db-bk-bet"></span>`;
    this.cells = new Map(
      [...this.tile.querySelectorAll('.db-xt .c')].map(cell => [cell.dataset.a + '-' + cell.dataset.b, cell])
    );
    this.heads = [...this.tile.querySelectorAll('.db-xt .hd')];
    this.paintTile();
  }
  // The crosstable cell of a duel (row = first seat), or the tile while the cells aren't built.
  cellFor(d) {
    return this.cells?.get(d.pair[0] + '-' + d.pair[1]) || this.tile || null;
  }
  // Colours the crosstable cells: played pairings show their result, live ones the colour of their board.
  paintFields() {
    if (!this.cells) return;
    const live = new Map();
    for (const d of this.slots) if (d && !d.done) live.set(Math.min(...d.pair) + '-' + Math.max(...d.pair), d);
    for (const [key, cell] of this.cells) {
      const rowCpu = +cell.dataset.a,
        colCpu = +cell.dataset.b,
        pairId = Math.min(rowCpu, colCpu) + '-' + Math.max(rowCpu, colCpu),
        result = this.results[pairId],
        d = live.get(pairId);
      const className = d
        ? 'c live'
        : result == null
          ? 'c'
          : result === rowCpu
            ? 'c win'
            : result === colCpu
              ? 'c loss'
              : 'c draw';
      if (d) cell.style.setProperty('--hue', SLOT_HUES[d.slot - 1]);
      if (cell.className !== className) {
        cell.className = className;
        cell.style.backgroundImage = d
          ? `url("${assetURL('assets/' + this.game.seatOf(this.roster[rowCpu]).sprite)}"),url("${assetURL('assets/' + this.game.seatOf(this.roster[colCpu]).sprite)}")`
          : '';
      }
      if (d) cell.firstChild.style.transform = `scaleX(${this.progress(d)})`;
    }
    const mine = this.bet?.pick;
    for (const head of this.heads) {
      const cpu = +(head.dataset.r ?? head.dataset.c);
      head.classList.toggle('mine', mine === cpu);
    }
  }
  // Updates the bracket's tile: status, progress bar and bet line.
  paintTile() {
    const tile = this.tile;
    if (!tile?.isConnected) return;
    tile.querySelector('.db-bk-status').textContent = this.tileStatus();
    tile.querySelector('.db-bk-bar i').style.width = Math.round((this.played() / this.total()) * 100) + '%';
    const bet = this.betHTML();
    const el = tile.querySelector('.db-bk-bet');
    if (el.dataset.html !== bet) {
      el.dataset.html = bet;
      el.innerHTML = bet;
    }
    this.paintPrompt(tile);
    this.paintFields();
  }
  // Opens the bracket in the stage: header, standings and its 9 boards.
  show(stage) {
    this.hideViews();
    stage.innerHTML = `<div class="db-bk-head"><button data-db="close-bracket">‹ Brackets</button><button class="db-burger" data-db="toggle-standings" aria-label="Standings" aria-expanded="${!!this.game.sideOpen}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg></button><span class="db-bk-info"></span></div><div class="db-bk-open ${this.game.sideOpen ? 'side-open' : ''}"><aside class="db-bk-side"><div class="db-bk-table"></div></aside><div class="db-grid n9"></div></div>`;
    const grid = stage.querySelector('.db-grid');
    this.head = stage.querySelector('.db-bk-info');
    this.table = new Standings(this, stage.querySelector('.db-bk-table'), false);
    this.views = Array.from(
      { length: 9 },
      (_, index) => new BoardView(this.game, grid, { title: `Board ${index + 1}`, stakes: '', slot: index + 1 })
    );
    this.slots.forEach((d, index) => {
      if (d) {
        d.view = this.views[index];
        if (!d.done) this.request(d);
      }
    });
    this.prefetch();
    this.paintAll();
  }
  // Removes the nine boards' views.
  hideViews() {
    for (const view of this.views || []) view.remove();
    this.views = null;
    for (const d of this.slots) if (d) d.view = null;
  }
  // Leaves the bracket view (duels keep running in memory).
  hide() {
    this.hideViews();
    this.head = null;
    this.table = null;
  }
  // Repaints the tile, or everything of an opened bracket.
  paintAll() {
    if (this.game.openBracket !== this) {
      this.paintTile();
      return;
    }
    this.views?.forEach((view, index) => this.paintDuel(this.slots[index], view));
    this.paintHead();
  }
  // Repaints the opened bracket's header line.
  paintHead() {
    if (!this.head) return;
    const markup = `<b>${esc(M.bracketName(this.index))}</b> · ${esc(this.tileStatus())}${this.bet ? ` · Your pick: ${esc(this.game.seatOf(this.roster[this.bet.pick]).name)}` : ''} · Champion bet ${M.fmt(M.championStake(this.game.state, this.index))}, pays ${M.fmt(M.championPayout(this.game.state, this.index))}`;
    if (this.head.dataset.html !== markup) {
      this.head.dataset.html = markup;
      this.head.innerHTML = markup;
    }
    this.paintPrompt(this.head.closest('.db-stage')?.querySelector('.db-bk-open'));
  }
  // The board header: two bet buttons while betting is open, your pick after, the stakes otherwise.
  paintChips(d) {
    const view = d?.view;
    if (!view) return;
    const level = this.level(d.slot),
      game = this.game,
      names = d.pair.map(cpu => game.seatOf(this.roster[cpu]).name);
    const seats = d.pair.map(cpu => game.seatOf(this.roster[cpu])),
      win =
        d.pick != null
          ? [M.winValue(game.state, seats[d.pick], level, d.slot)]
          : M.winRange(game.state, seats, level, d.slot);
    const markup = this.bettable(d)
      ? `<span class="db-chip-money">${esc(winText(M.boardStake(level), win))}</span><button class="db-chip-bet" data-db="bracket-pick" data-b="${this.index}" data-duel="${d.slot - 1}" data-seat="0" ${M.canAfford(game.state, M.boardStake(level)) ? '' : 'disabled'}>${esc(names[0])}</button><button class="db-chip-bet" data-db="bracket-pick" data-b="${this.index}" data-duel="${d.slot - 1}" data-seat="1" ${M.canAfford(game.state, M.boardStake(level)) ? '' : 'disabled'}>${esc(names[1])}</button>`
      : d.pick != null
        ? `Backing ${esc(names[d.pick])} · win ${M.fmt(win[0])}`
        : esc(winText(M.boardStake(level), win));
    view.setStakesHTML(markup);
  }
  // Draws one duel of the bracket on its board view: empty, bet buttons, playing or result.
  paintDuel(d, view = d?.view) {
    if (!view) return;
    if (!d) {
      view.clear();
      view.setStakesHTML('');
      view.show(
        this.phase === 'bet' ? '' : `<div class="db-wait">${this.phase === 'final' ? 'Bracket over' : 'Waiting…'}</div>`
      );
      return;
    }
    if (d.done) return;
    const seats = d.pair.map(cpu => this.game.seatOf(this.roster[cpu]));
    this.paintChips(d);
    if (d.replay) {
      view.show('');
      view.seats(d.replay.seats, d.pick);
      const snapshot = d.replay.lastBoard(d.replay.i - 1);
      if (snapshot) view.frame(snapshot, [], d.replay);
      return;
    }
    view.clear();
    view.seats(seats, d.pick);
    view.show('<span class="db-pending"><span class="db-spinner"></span></span>');
  }
  // Gives back the stakes of duels still in play.
  refund() {
    const state = this.game.state;
    for (const d of this.slots)
      if (d && d.stake && !d.done) {
        if (!state.settings.infinite) state.coins += d.stake;
        d.stake = 0;
        d.pick = null;
      }
  }
  // Stops the bracket and removes its views.
  destroy() {
    this.dead = true;
    this.hideViews();
  }
}
// For android/test_idle_bets_feedback.mjs (the Destiny Duel skip button).
export { DestinyDuel };
// For android/test_idle_bets_feedback_dec1.mjs (Fair Fight, the board's win amount).
export { Replay, Board };
export { BoardView }; // tests (android/test_idle_bets_perf_dec1.mjs)
