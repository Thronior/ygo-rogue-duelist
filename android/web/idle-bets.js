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

const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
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
  const d = document.documentElement;
  if (!on) return document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.();
  if (d.requestFullscreen) {
    try {
      return await d.requestFullscreen({ navigationUI: 'hide' });
    } catch (error) {
      try {
        return await d.requestFullscreen();
      } catch {
        throw error;
      }
    }
  }
  return d.webkitRequestFullscreen?.();
}
// Inline SVG of the full screen toggle in Settings (fill-less outline, takes the text colour).
const FULLSCREEN =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
// Where a shop tooltip goes (box-relative px), always fully inside the game's box. Landscape: left of the row (right of it
// if there is no room); portrait: above the row (below if there is no room), centred.
export function tipPlacement(row, box, w, h, portrait) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(v, Math.max(lo, hi)));
  const rl = row.left - box.left,
    rt = row.top - box.top,
    rr = row.right - box.left,
    rb = row.bottom - box.top;
  if (portrait) {
    let top = rt - h - 6;
    if (top < 8) top = rb + 6;
    return {
      left: Math.round(clamp((box.width - w) / 2, 8, box.width - w - 8)),
      top: Math.round(clamp(top, 8, box.height - h - 8))
    };
  }
  let left = rl - w - 8;
  if (left < 8) left = rr + 8;
  return { left: Math.round(clamp(left, 8, box.width - w - 8)), top: Math.round(clamp(rt, 8, box.height - h - 8)) };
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
// Destiny Duel button and the upgrades button (user, 2026-11-30): a capital D next to the Time Wizard, and a money icon at the
// bottom right that opens and closes the upgrades. Whether the upgrades are open is this device's choice (SHOP_OPEN_KEY).
// The upgrades button and its tutorial row use the main game's coin icon (user, 2026-11-30).
const MONEY_ICON = () => `<img class="db-coin-icon" src="${assetURL('assets/ui/coins.png')}" alt="" draggable="false">`;
const SHOP_OPEN_KEY = 'sb-shop-open';
// Whether the upgrades list is open: the saved choice (localStorage SHOP_OPEN_KEY), else open except on an upright phone.
export function shopOpenPref() {
  try {
    const v = localStorage.getItem(SHOP_OPEN_KEY);
    if (v === '1' || v === '0') return v === '1';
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
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'idle-bets.css';
  document.head.append(l);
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
      records.forEach((r, t) => {
        if (!r?.main?.length || !this.chars[id]) return;
        const key = id + ':' + t;
        this.pool.push({ id: Number(id), tier: t, label: r.label || 'Tier ' + (t + 1), key });
        this.deckList[key] = { main: r.main, extra: r.extra || [] };
      });
    this.cards = new Map();
    for (const c of [...(content.cards || []), ...(content.tokenCards || [])]) this.cards.set(c.id, c);
    {
      const best = new Map();
      for (const d of this.pool) best.set(d.id, Math.max(best.get(d.id) ?? 0, M.tierRank(d.label)));
      const labels = new Map();
      for (const d of this.pool) {
        if (!labels.has(d.id)) labels.set(d.id, []);
        labels.get(d.id).push(d.label);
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
    this.ucIds = new Set(this.pool.filter(d => this.chars[d.id]?.ultimate_collector).map(d => d.id));
    this.ucId = this.ucIds.size ? Math.min(...this.ucIds) : null;
    this.ucDecks = this.pool.filter(d => this.ucIds.has(d.id)).length || 1;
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
            seats.map(x => {
              const d = this.pool.find(p => p.id === x.id && p.tier === x.tier);
              return d && M.upgraded(this.state, d.id, d.label) ? d.id : null;
            }),
            ctx || {}
          )
        ),
      weight: d => (M.upgraded(this.state, d.id, d.label) ? M.charWeight(this.state, d.id) : 1) * this.share(d),
      featured: () =>
        M.ROSTER_TIERS.flatMap(t => M.rosterOf(this.state, t).map(id => this.deckFor(id, t))).filter(Boolean)
    });
    // Each character's signature card, relics and curses (tools/build_shadow_betting_mods.py).
    fetch('idle-bets-mods.json')
      .then(r => (r.ok ? r.json() : null))
      .then(d => {
        if (!d) return;
        M.registerMods(d);
        if (this.el && this.shopTab === 'Characters') this.renderShop();
      })
      .catch(() => {});
    this.onClick = e => {
      const b = e.target.closest('[data-db]');
      if (!b || !this.root.contains(b)) return;
      e.preventDefault();
      this.action(b.dataset.db, b);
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
      for (const b of this.boards) b.refund();
      for (const b of this.brackets) b.refund();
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
    }, 5000);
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
    const v = M.sleeveLifetime(this.state);
    this.lifetimeSent = true;
    Promise.resolve()
      .then(() => this.onLifetime(v))
      .catch(() => {
        this.lifetimeSent = false;
        this.lifetimeRetry = true;
      });
  }
  // Writes the whole state to localStorage (M.SAVE_KEY, a save-data name that must stay); stakes in play are kept in brackets_saved.
  save() {
    if (this.noSave) return; // a cloud save is being restored: this device's old state must not be written back
    this.dirty = false;
    this.state.brackets_saved = this.brackets.map(b => b.saved());
    M.earnSleeves(this.state);
    /* Solid Gold, once lifetime reaches 100T */ try {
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
    const f = Number(this.state?.settings?.fps);
    return f >= 30 && f <= 120 ? Math.round(f / 10) * 10 : 120;
  }
  // Applies the Shadow Betting FPS cap to the game's frame clock, remembering the game's own cap the first time.
  applyFps() {
    const fc = globalThis.frameCap;
    if (!fc?.set) return;
    this.gameCap ??= fc.state?.cap ?? 120;
    fc.set(this.fps());
  }
  // Puts the game's own FPS cap back when the screen closes.
  restoreFps() {
    if (this.gameCap != null) globalThis.frameCap?.set?.(this.gameCap);
    this.gameCap = null;
  }
  // ---- lookups ----
  deck(key) {
    return this.pool.find(d => d.key === key);
  }
  // Turns a {id, tier} seat into the full deck record plus its character's name and sprite (a placeholder if the deck left the pool).
  seatOf(seat) {
    const d = this.pool.find(x => x.id === seat.id && x.tier === seat.tier) || {
      id: seat.id,
      tier: seat.tier,
      label: 'Tier ' + (seat.tier + 1),
      key: seat.id + ':' + seat.tier
    };
    const ch = this.chars[d.id] || {};
    return { ...d, name: ch.name || 'CPU', sprite: ch.sprite || '' };
  }
  // ---- card sleeves (2026-12-01): every main-game sleeve on sale (unranked ones left out), cheapest first ----
  sleeveList() {
    if (this.sleeveCache) return this.sleeveCache;
    const c = this.content || {},
      keys = [...(c.playable || []).map(String), ...(c.cardSleeves || []).map(s => s.id)];
    return (this.sleeveCache = keys
      .map((key, i) => ({ key, i, tier: M.sleeveTier(key) }))
      .filter(x => x.tier != null)
      .sort((a, b) => a.tier - b.tier || a.i - b.i)
      .map(({ key, tier }) => ({
        key,
        tier,
        price: M.sleevePrice(key),
        name: sleeveName(c, key),
        src: assetURL(sleeveImage(c, key))
      })));
  }
  // The back a seat's cards show: its character's sleeve, else the normal back. An absolute URL, so it also works in a CSS variable.
  seatBack(seat) {
    const key = seat?.id != null ? M.charSleeve(this.state, seat.id) : null,
      abs = src => {
        try {
          return new URL(src, document.baseURI).href;
        } catch {
          return src;
        }
      };
    if (!this.sleeveAbs)
      this.sleeveAbs = new Map([['', abs(assetURL(CARD_BACK))], ...this.sleeveList().map(x => [x.key, abs(x.src)])]);
    return this.sleeveAbs.get(key || '') || this.sleeveAbs.get('');
  }
  // A card's name for notes and messages; 'a card' when the id is unknown.
  cardName(code) {
    return this.cards.get(code)?.name || 'a card';
  }
  // HTML of a small deck tier badge (T1, T2, Opening ...) with the tier explanation as its tooltip.
  tierChip(label) {
    const t = M.tierKey(label),
      short = { 'Opening Duel': 'Opening', 'World Championship': 'WC' }[label] || label.replace('Tier ', 'T');
    return `<i class="db-tier ${t || 'other'}" title="${esc(label)}: ${esc(TIER_TIP)}">${esc(short)}</i>`;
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
        const m = this.root.querySelector('.db-money'),
          top = this.root.querySelector('.db-top'),
          shop = this.root.querySelector('.db-shop');
        if (!m || !top || !shop) return;
        if (this.portrait.matches || this.shopClosed) {
          if (m.parentNode !== top) top.insertBefore(m, top.querySelector('.db-top-buttons'));
        } else if (m.parentNode !== shop) shop.prepend(m);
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
      it = M.ITEM[id];
    if (!it || !this.el) return;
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
      stats = lines.filter(t => stat.test(t)),
      text = lines.filter(t => !stat.test(t));
    tip.innerHTML = `<b>${esc(it.name)}</b><p>${esc(text[0] || '')}</p>${
      stats.length
        ? `<dl class="db-tip-stats">${stats
            .map(t => {
              const [, k, v] = t.match(stat);
              return `<dt>${k}</dt><dd>${esc(v)}</dd>`;
            })
            .join('')}</dl>`
        : ''
    }${text
      .slice(1)
      .map(t => `<p class="note">${esc(t)}</p>`)
      .join('')}`;
    tip.style.right = '';
    tip.style.bottom = '';
    tip.classList.add('on');
    const at = tipPlacement(
      row.getBoundingClientRect(),
      this.root.querySelector('.duel-bets').getBoundingClientRect(),
      tip.offsetWidth,
      tip.offsetHeight,
      matchMedia('(orientation:portrait)').matches
    );
    tip.style.left = at.left + 'px';
    tip.style.top = at.top + 'px';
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
    const g = this.guideEl;
    if (step >= M.GUIDE_DONE || !target) {
      g.hidden = true;
      if (step >= M.GUIDE_DONE) {
        g.remove();
        this.guideEl = null;
      }
      return;
    }
    g.hidden = false;
    g.querySelector('p').textContent = text;
    // The fingertip (19,4 in the 48×56 hand) touches the target: a big one (a duelist's half) in its middle, a button
    // at its bottom edge. The bubble goes under the hand, or above it when there is no room below.
    const box = root.getBoundingClientRect(),
      r = target.getBoundingClientRect(),
      hand = g.firstChild,
      bubble = g.lastChild,
      big = r.height > 120;
    const tx = r.left - box.left + r.width / 2,
      ty = big ? r.top - box.top + r.height * 0.55 : r.bottom - box.top - 6;
    const hx = Math.min(box.width - 52, Math.max(4, tx - 19)),
      hy = Math.min(box.height - 60, Math.max(4, ty - 4));
    hand.style.left = hx + 'px';
    hand.style.top = hy + 'px';
    const bw = bubble.offsetWidth || 280,
      bh = bubble.offsetHeight || 70,
      below = hy + 62 + bh < box.height - 4;
    bubble.style.left = Math.min(box.width - bw - 8, Math.max(8, hx + 24 - bw / 2)) + 'px';
    bubble.style.top = (below ? hy + 62 : Math.max(8, hy - bh - 6)) + 'px';
  }
  // Boards before brackets; the bracket grid after; one bracket's boards when one is opened.
  layout() {
    for (const b of this.boards) b.detach();
    if (this.state.brackets) {
      for (const b of this.boards) b.destroy();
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
      for (const b of this.boards) b.attach(grid);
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
    this.el.stage.innerHTML = `<div class="db-brackets n${this.brackets.length}">${this.brackets.map(b => `<button class="db-bracket" data-db="open-bracket" data-b="${b.index}"></button>`).join('')}</div>`;
    for (const b of this.brackets) {
      b.tile = this.el.stage.querySelector(`.db-bracket[data-b="${b.index}"]`);
      b.buildTile();
    }
  }
  // The status line no longer counts boards (user, 2026-11-30).
  updateSub() {
    const s = this.state;
    this.el.sub.textContent = `${M.speedOf(s)}× speed${M.multiplier(s) > 1 ? ' · ×' + M.multiplier(s) + ' payouts' : ''}${s.brackets ? ` · ${s.brackets} bracket${s.brackets > 1 ? 's' : ''}` : ''}`;
  }
  // ---- the upgrades button (user, 2026-11-30: "make the upgrade menu collapsible with a money icon in the bottom right") ----
  paintShopToggle() {
    const root = this.root?.querySelector?.('.duel-bets'),
      b = this.root?.querySelector?.('.db-shop-toggle');
    root?.classList.toggle('shop-closed', !!this.shopClosed);
    if (b) {
      b.setAttribute('aria-expanded', String(!this.shopClosed));
      b.classList.toggle('on', !this.shopClosed);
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
    const s = this.state;
    return !this.destiny && M.destinyOn(s) && !s.settings.infinite && (s.destinyWait || 0) > 0;
  }
  // Shows or hides the D button and its dot to match whether a Destiny Duel is waiting.
  paintDestiny() {
    const b = this.root?.querySelector?.('.db-dd-btn');
    if (!b) return;
    const s = this.state,
      wait = this.destinyWaiting();
    b.hidden = !M.destinyOn(s);
    b.classList.toggle('off', !wait);
    b.setAttribute('aria-disabled', String(!wait));
    const dot = b.querySelector('.db-dot');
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
      const b = e.target.closest('[data-ready]');
      if (!b || performance.now() < at) return;
      bar.remove();
      if (b.dataset.ready === 'yes') this.startDestiny();
      else this.paintDestiny();
    };
    host.append(bar);
    this.boardSound?.('assets/sfx/shop-select.wav', 0.7);
    return true;
  }
  // Starts the waiting Destiny Duel (the Yes answer): clears the wait and pauses everything else behind the DestinyDuel screen.
  startDestiny() {
    const s = this.state,
      k = s.destinyWait;
    if (!k || this.destiny || !this.destinyWaiting()) return false;
    this.root.querySelector('.db-ready')?.remove();
    s.destinyWait = 0;
    this.destiny = new DestinyDuel(this, k);
    this.paintDestiny();
    return true;
  }
  // ---- prestige: the star button, Regress and the skill tree (M.TREE) ----
  // Updates the star button: the star count, and "ready" once this run has earned enough to regress.
  paintStar() {
    const b = this.root.querySelector('.db-star');
    if (!b) return;
    const s = this.state; // always shown: before the first regress it says how to unlock the tree
    b.querySelector('b').textContent = s.stars ? String(s.stars) : '';
    b.classList.toggle('ready', M.runEarned(s) >= M.REGRESS_MIN);
  }
  // Opens the Regress window (stars, the skill tree and the Regress button, which needs a second tap to confirm).
  prestige() {
    const d = this.modal('Regress', this.prestigeHTML(), (e, dlg) => {
      if (this.skMoved) return;
      const z = e.target.closest('[data-skz]');
      if (z) {
        this.skZoom(dlg, z.dataset.skz);
        return;
      }
      const sk = e.target.closest('[data-sk]');
      if (sk) {
        this.treeSel = sk.dataset.sk;
        for (const b of dlg.querySelectorAll('.db-sk')) b.classList.toggle('sel', b === sk);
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
      const go = e.target.closest('[data-regress]');
      if (go) {
        if (!go.dataset.armed) {
          go.dataset.armed = '1';
          go.textContent = 'Tap again: start over for ' + M.starsFor(this.state) + ' ★';
          return;
        }
        dlg.close();
        this.regressNow();
      }
    });
    d.classList.add('db-prestige-modal');
    this.skApply(d);
    this.skPanZoom(d);
    d.addEventListener('close', () => this.finishRegress());
    // Hover shows a node without picking it; leaving the tree shows the picked one again.
    d.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const sk = e.target.closest('[data-sk]'),
        info = d.querySelector('.db-sk-info');
      if (sk && info) info.innerHTML = this.treeInfo(sk.dataset.sk);
    });
    d.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const sk = e.target.closest('[data-sk]');
      if (sk && !sk.contains(e.relatedTarget)) {
        const info = d.querySelector('.db-sk-info');
        if (info) info.innerHTML = this.treeInfo(this.treeSel);
      }
    });
  }
  // HTML of the Regress window: star count, regress text and the skill tree (an SVG of lines under one button per node).
  prestigeHTML() {
    const s = this.state,
      gain = s.pendingRun ? 0 : M.starsFor(s);
    const head = s.pendingRun
      ? `<div class="db-stars"><b>★ ${s.stars}</b><span>stars</span></div><div class="db-regress"><p>Spend your stars now: what you buy applies to the new run, which starts when you close this window.</p><button class="db-reset db-newrun" data-newrun>Start the new run</button></div>`
      : `<div class="db-stars"><b>★ ${s.stars}</b><span>stars</span></div><div class="db-regress">${gain ? `<p>${esc(`Start over and turn the ${M.fmt(M.runEarned(s))} coins you earned this run into ${gain} ★.`)}</p><p>${esc('You keep your stars, the skill tree and your records.')}</p><button class="db-reset" data-regress>Regress for ${gain} ★</button><small class="db-next-star">Next ★ at ${M.fmt(M.nextStarAt(s))} coins earned.</small>` : ''}</div>`;
    // The tree grows up from the root; each node is an icon, tap or hover one to read it below; drag and zoom to move
    // around (user, 2026-11-26). Hidden until the first regress.
    if (!M.treeUnlocked(s))
      return (
        head +
        `<div class="db-skill db-skill-locked"><img alt="" src="${esc(assetURL('assets/ui/time-wizard-320.png'))}"><p>${M.runEarned(s) >= M.REGRESS_MIN ? 'Regress to unlock the skill tree' : `Reach ${M.fmt(M.REGRESS_MIN)} coins to unlock`}</p></div>`
      );
    const U = M.SK_UNIT,
      { w, h } = this.skSize(),
      X = n => (n.at[0] + 0.5) * U,
      Y = n => h - (n.at[1] + 0.8) * U;
    const lines = M.TREE.filter(n => n.req)
      .map(n => {
        const p = M.TREE_BY[n.req[0]];
        return `<line class="${M.treeLevel(s, n.id) ? 'own' : M.nodeOpen(s, n) ? 'open' : ''}" x1="${X(p)}" y1="${Y(p)}" x2="${X(n)}" y2="${Y(n)}"/>`;
      })
      .join('');
    const nodes = M.TREE.map(n => {
      const l = M.treeLevel(s, n.id),
        maxed = l >= n.max,
        open = M.nodeOpen(s, n),
        ready = open && !maxed && s.stars >= n.cost(l);
      return `<button class="db-sk ${maxed ? 'max' : l ? 'own' : ''} ${open ? '' : 'locked'} ${ready ? 'ready' : ''} ${this.treeSel === n.id ? 'sel' : ''}" data-sk="${n.id}" style="left:${X(n)}px;top:${Y(n)}px" aria-label="${esc(n.name)}"><img alt="" draggable="false" src="${esc(assetURL('assets/relics/' + n.art + '.png'))}"><small>${l}/${n.max}</small></button>`;
    }).join('');
    const labels = M.BRANCHES.map(br => {
      const b = M.TREE.filter(n => n.branch === br),
        top = b.reduce((a, n) => (n.at[1] > a.at[1] ? n : a));
      return `<span class="db-sk-branch" style="left:${b.reduce((t, n) => t + X(n), 0) / b.length}px;top:${Y(top) - U * 0.95}px">${br}</span>`;
    }).join('');
    return (
      head +
      `<div class="db-skill"><div class="db-skill-world" style="width:${w}px;height:${h}px;--u:${U}px"><svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true">${lines}</svg>${labels}${nodes}</div><div class="db-skill-zoom"><button data-skz="in" aria-label="Zoom in">+</button><button data-skz="out" aria-label="Zoom out">−</button><button data-skz="fit" aria-label="Show the whole tree">⤢</button></div></div><div class="db-sk-info">${this.treeInfo(this.treeSel)}</div>`
    );
  }
  // Size in px of the whole skill tree at zoom 1, from the furthest node positions.
  skSize() {
    const U = M.SK_UNIT;
    return { w: (Math.max(...M.TREE.map(n => n.at[0])) + 1) * U, h: (Math.max(...M.TREE.map(n => n.at[1])) + 2.2) * U };
  }
  // ---- skill tree view: drag to pan, pinch / wheel / buttons to zoom; the view is kept while the window is open ----
  // The pan and zoom that fits the whole tree in its box (centred when it fits, bottom-anchored when taller).
  skFit(box) {
    const { w, h } = this.skSize(),
      cw = box.clientWidth,
      ch = box.clientHeight,
      z = Math.max(Math.min(cw / w, ch / h), 30 / M.SK_UNIT);
    const root = M.TREE[0],
      rx = (root.at[0] + 0.5) * M.SK_UNIT;
    return { z, x: w * z <= cw ? (cw - w * z) / 2 : cw / 2 - rx * z, y: h * z <= ch ? (ch - h * z) / 2 : ch - h * z };
  }
  // Applies the saved pan and zoom (this.skView) to the tree, keeping part of it inside the box.
  skApply(d) {
    const box = d.querySelector('.db-skill:not(.db-skill-locked)'),
      world = box?.querySelector('.db-skill-world');
    if (!world) return;
    if (!this.skView) this.skView = this.skFit(box);
    const { w, h } = this.skSize(),
      v = this.skView,
      cw = box.clientWidth,
      ch = box.clientHeight;
    v.x = Math.min(cw * 0.6, Math.max(cw * 0.4 - w * v.z, v.x));
    v.y = Math.min(ch * 0.6, Math.max(ch * 0.4 - h * v.z, v.y)); // keep part of the tree in view
    world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.z})`;
  }
  // Zooms by factor f around a point of the box (px, py), between a fit-to-box minimum and 2.5.
  skZoomAt(d, px, py, f) {
    const box = d.querySelector('.db-skill');
    if (!box || !this.skView) return;
    const v = this.skView,
      fit = this.skFit(box),
      z = Math.min(2.5, Math.max(Math.min(fit.z, 0.45), v.z * f));
    v.x = px - ((px - v.x) * z) / v.z;
    v.y = py - ((py - v.y) * z) / v.z;
    v.z = z;
    this.skApply(d);
  }
  // Zoom buttons: 'fit' resets the view, 'in' and 'out' step by 1.3 around the centre.
  skZoom(d, how) {
    const box = d.querySelector('.db-skill');
    if (!box) return;
    if (how === 'fit') {
      this.skView = this.skFit(box);
      this.skApply(d);
      return;
    }
    this.skZoomAt(d, box.clientWidth / 2, box.clientHeight / 2, how === 'in' ? 1.3 : 1 / 1.3);
  }
  // Drag to pan, two fingers to pinch and the mouse wheel to zoom; a drag longer than 6 px sets skMoved so its click does not buy a node.
  skPanZoom(d) {
    const pts = new Map();
    let moved = 0,
      last = null;
    // The pointers' midpoint, and the distance between two fingers (0 with one pointer).
    const mid = () => {
      const p = [...pts.values()];
      return p.length > 1
        ? { x: (p[0].x + p[1].x) / 2, y: (p[0].y + p[1].y) / 2, dist: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) }
        : { ...p[0], dist: 0 };
    };
    // Pans by the midpoint's movement; with two fingers it also zooms by the change in their distance.
    const move = e => {
      if (!pts.has(e.pointerId)) return;
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const m = mid(),
        box = d.querySelector('.db-skill');
      if (!box || !last || !this.skView) return;
      const dx = m.x - last.x,
        dy = m.y - last.y;
      moved += Math.abs(dx) + Math.abs(dy);
      this.skView.x += dx;
      this.skView.y += dy;
      if (pts.size > 1 && last.dist) {
        const r = box.getBoundingClientRect();
        this.skZoomAt(d, m.x - r.left, m.y - r.top, m.dist / last.dist);
      } else this.skApply(d);
      last = m;
    };
    // Last pointer up: stop listening; a drag over 6 px sets skMoved for one tick so its click buys nothing.
    const up = e => {
      pts.delete(e.pointerId);
      last = pts.size ? mid() : null;
      if (!pts.size) {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        if (moved > 6) {
          this.skMoved = true;
          setTimeout(() => {
            this.skMoved = false;
          });
        }
        d.querySelector('.db-skill')?.classList.remove('dragging');
      }
    };
    d.addEventListener('pointerdown', e => {
      const box = e.target.closest('.db-skill');
      if (!box || box.classList.contains('db-skill-locked') || e.target.closest('.db-skill-zoom') || e.button > 0)
        return;
      if (!pts.size) {
        moved = 0;
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
        addEventListener('pointercancel', up);
      }
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = mid();
      box.classList.add('dragging');
    });
    d.addEventListener(
      'wheel',
      e => {
        const box = e.target.closest('.db-skill');
        if (!box || box.classList.contains('db-skill-locked')) return;
        e.preventDefault();
        const r = box.getBoundingClientRect();
        this.skZoomAt(d, e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false }
    );
    d.addEventListener('close', () => {
      this.skView = null;
    });
  }
  // HTML of the info panel under the tree for one node: picture, name, level, now / next text and the buy button or what it needs.
  treeInfo(id) {
    const n = M.TREE_BY[id];
    if (!n) return '<p class="db-sk-hint">Tap a node to see what it does.</p>';
    const s = this.state,
      l = M.treeLevel(s, n.id),
      maxed = l >= n.max,
      open = M.nodeOpen(s, n),
      cost = maxed ? 0 : n.cost(l),
      req = n.req && M.TREE_BY[n.req[0]];
    const now = l ? `<p><span>Now</span>${esc(n.text(l))}</p>` : '',
      next = maxed ? '' : `<p><span>${l ? 'Next' : 'Buy'}</span>${esc(n.text(l + 1))}</p>`;
    const act = maxed
      ? '<span class="db-node-max">MAX</span>'
      : open
        ? `<button class="db-buy ${s.stars < cost ? 'poor' : ''}" data-node="${n.id}" ${s.stars < cost ? 'disabled' : ''}>★ ${cost}</button>`
        : `<span class="db-node-req">Needs ${esc(req.name)} ${req.max > 1 ? 'level ' + n.req[1] : ''}</span>`;
    return `<img alt="" src="${esc(assetURL('assets/relics/' + n.art + '.png'))}"><div><b>${esc(n.name)} <small>${n.branch} · ${l}/${n.max}</small></b>${now}${next}</div>${act}`;
  }
  // Regress: stars first, then the tree (everything paused); the new run starts when the tree window closes.
  // Regress button: awards the stars, plays the rewind, then opens the tree to spend them (finishRegress starts the new run).
  regressNow() {
    const g = M.regressBegin(this.state);
    if (!g) return;
    this.save();
    this.rewindFX(g).then(() => this.prestige());
  }
  // Called when the tree window closes: wipes the boards and starts the new run, keeping the Infinite money debug switch.
  finishRegress() {
    if (!this.state.pendingRun) return;
    for (const b of this.boards) b.destroy();
    for (const b of this.brackets) b.destroy();
    this.boards = [];
    this.brackets = [];
    this.openBracket = null;
    const inf = this.state.settings.infinite;
    this.state = M.finishRun(this.state);
    this.state.settings.infinite = inf;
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
  // Older saves: the characters they had upgraded join the roster in their highest tier, as bought slots.
  // One Ultimate Collector (see the constructor): who() gives the duelist a deck belongs to, share() its weight among their decks,
  // deckFor() a deck for a roster or pick id (a random Ultimate Collector each time), charView() the name and portrait shown.
  // Maps any Ultimate Collector id to the one stand-in id (ucId); other ids pass through.
  who(id) {
    id = Number(id);
    return this.ucIds?.has(id) ? this.ucId : id;
  }
  // A deck's weight when one is picked: Ultimate Collector decks share one character's weight.
  share(d) {
    return this.ucIds?.has(d.id) ? 1 / (this.ucDecks || 1) : 1;
  }
  // A random deck of a character (an Ultimate Collector's: any UC deck) in the given tier label, else any of theirs.
  deckFor(id, label) {
    id = Number(id);
    const uc = this.ucIds?.has(id),
      all = this.pool.filter(d => (uc ? this.ucIds?.has(d.id) : d.id === id)),
      same = all.filter(d => d.label === label),
      from = same.length ? same : all;
    return from.length ? from[Math.floor(Math.random() * from.length)] : null;
  }
  // Weighted random pick from a list of decks, using share().
  pickFrom(list) {
    let total = 0;
    for (const d of list) total += this.share(d);
    let r = Math.random() * total;
    for (const d of list) {
      r -= this.share(d);
      if (r <= 0) return d;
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
  // Old saves only: several Ultimate Collectors in a tier roster become the single one.
  collapseUC() {
    if (this.ucId == null) return;
    const r = this.state.roster || {};
    for (const t of Object.keys(r)) {
      if (!Array.isArray(r[t])) continue;
      const ids = [...new Set(r[t].map(id => this.who(id)))];
      if (ids.length !== r[t].length || ids.some((x, i) => x !== r[t][i])) {
        r[t] = ids;
        this.dirty = true;
      }
    }
  }
  // Old saves only: characters upgraded before the roster existed join it, in their highest tier, as bought slots (runs once, rosterInit).
  migrateRoster() {
    const s = this.state;
    if (s.rosterInit) return;
    s.rosterInit = true;
    for (const [k, u] of Object.entries(M.ITEM).filter(([k]) => /^char_\d+$/.test(k))) {
      const id = Number(k.slice(5)),
        ups = M.charUps(s, id);
      if (!(M.itemLevel(s, k) > 0 || Object.keys(ups).length)) continue;
      const tiers = this.pool.filter(p => p.id === id && M.ROSTER_TIERS.includes(p.label)).map(p => p.label);
      const t = tiers.sort((a, b) => M.ROSTER_TIERS.indexOf(b) - M.ROSTER_TIERS.indexOf(a))[0] || 'Tier 1';
      s.slots[t] = (s.slots[t] || 0) + 1;
      (s.roster[t] ??= []).push(id);
    }
    this.dirty = true;
  }
  // Tab body for Characters: tier buttons, the roster's portraits, empty slots to fill and the buy-a-slot button or why there are none.
  // Characters tab: the roster by tier (user, 2026-11-27).
  rosterTab() {
    const s = this.state,
      t = M.ROSTER_TIERS.includes(this.rosterTier) ? this.rosterTier : M.ROSTER_TIERS[0],
      short = M.ROSTER_SHORT[t];
    const tabs = `<div class="db-roster-tiers">${M.ROSTER_TIERS.map(x => `<button data-db="roster-tier" data-tier="${x}" class="${x === t ? 'on' : ''}">${M.ROSTER_SHORT[x]} <small>${M.rosterOf(s, x).length}</small></button>`).join('')}</div>`;
    // A roster portrait with the character's total number of upgrade levels.
    const face = id => {
      const it = M.ITEM[M.CHAR_ITEM[id] || 'char_' + id],
        u = M.charUps(s, id),
        n =
          (it ? M.itemLevel(s, it.id) : 0) +
          (u.spot || 0) +
          (u.card || 0) +
          (u.lp || 0) +
          (u.foe || 0) +
          (u.relics || []).length +
          (u.curses || []).length,
        ch = this.charView(id);
      return `<button class="db-char" data-db="char" data-char="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + (ch.sprite || '')))}"><span>${esc(ch.name || 'CPU')}</span>${n ? `<i>${n}</i>` : ''}</button>`;
    };
    const empty = Array.from(
      { length: M.openSlots(s, t) },
      () =>
        `<button class="db-char db-slot" data-db="slot-pick" data-tier="${t}"><b>+</b><span>Choose a duelist</span></button>`
    ).join('');
    const members = M.rosterOf(s, t).map(face).join('');
    const pick = M.rosterPickTier(s),
      note =
        members || empty
          ? ''
          : pick === t && !M.destinyOn(s)
            ? `Destiny Duels are off. Turn them on in Settings to choose your ${short} duelist.`
            : pick === t
              ? `Your next Destiny Duel lets you choose your ${short} duelist. Win it and they join this tab.`
              : `Your ${short} duelist comes from a later Destiny Duel.`;
    const slot = M.slotsUnlocked(s)
      ? `<button class="db-buy db-slot-buy ${M.canAfford(s, M.slotCost(s, t)) ? '' : 'poor'}" data-db="buy-slot" data-tier="${t}">New ${short} slot · ${M.fmt(M.slotCost(s, t))}</button>`
      : s.rosterPicks
        ? `<p class="db-empty">More slots after ${M.SLOTS_AFTER} Destiny Duels (${s.destinyPlayed || 0}/${M.SLOTS_AFTER}).</p>`
        : '';
    return `${tabs}<div class="db-roster-grid">${members}${empty}</div>${note ? `<p class="db-empty">${note}</p>` : ''}${slot}`;
  }
  // Window to choose a duelist for an open roster slot in tier t (those not already on the roster).
  slotPicker(t) {
    const s = this.state,
      ids = [...new Set(this.pool.filter(p => p.label === t).map(p => this.who(p.id)))]
        .filter(id => !M.rosterOf(s, t).includes(id))
        .sort((a, b) => this.charView(a).name.localeCompare(this.charView(b).name));
    const d = this.modal(
      `Choose a ${M.ROSTER_SHORT[t]} duelist`,
      `<div class="db-roster-grid">${ids
        .map(id => {
          const v = this.charView(id);
          return `<button class="db-char" data-pickid="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + v.sprite))}"><span>${esc(v.name)}</span></button>`;
        })
        .join('')}</div>`,
      (e, dlg) => {
        const b = e.target.closest('[data-pickid]');
        if (!b) return;
        if (M.rosterAdd(this.state, t, b.dataset.pickid)) {
          this.dirty = true;
          this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
          dlg.close();
          this.renderShop();
        }
      }
    );
    d.classList.add('db-char-modal');
  }
  // HTML grid of portrait buttons for the given character shop items, each showing how many upgrades it has.
  roster(items) {
    const s = this.state;
    return `<div class="db-roster-grid">${items
      .map(it => {
        const cid = this.charIdOf(it),
          u = M.charUps(s, cid),
          n =
            M.itemLevel(s, it.id) +
            (u.spot || 0) +
            (u.card || 0) +
            (u.lp || 0) +
            (u.foe || 0) +
            (u.relics || []).length +
            (u.curses || []).length;
        return `<button class="db-char" data-db="char" data-char="${esc(String(cid))}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + it.portrait))}"><span>${esc(it.charName || it.name)}</span>${n ? `<i>${n}</i>` : ''}</button>`;
      })
      .join('')}</div>`;
  }
  // Character id of a character shop item (the Ultimate Collector item maps to its stand-in id).
  charIdOf(it) {
    return it.id === 'char_uc'
      ? Number(Object.keys(M.CHAR_ITEM).find(k => M.CHAR_ITEM[k] === 'char_uc'))
      : Number(it.id.slice(5));
  }
  // A character's page (modal): payout, spotlight, favourite, signature start, LP, relics, curses, sleeve. Buttons carry data-up=<kind>; a failed buy shakes the button.
  charSheet(cid) {
    cid = Number(cid);
    const itemId = M.CHAR_ITEM[cid] || 'char_' + cid,
      it = M.ITEM[itemId];
    if (!it) return;
    const tier = M.rosterTierOf(this.state, cid),
      title =
        (it.id === 'char_uc' ? 'Ultimate Collectors' : it.charName) + (tier ? ` · ${M.ROSTER_SHORT[tier]} deck` : ''); // upgrades touch this deck only
    const d = this.modal(title, this.charSheetHTML(cid), (e, dlg) => {
      const amt = e.target.closest('[data-amt]');
      if (amt) {
        this.buyN = amt.dataset.amt === 'max' ? 'max' : Number(amt.dataset.amt);
        dlg.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
        this.renderShop();
        return;
      }
      const b = e.target.closest('[data-up]');
      if (!b || b.disabled) return;
      const kind = b.dataset.up,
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
            const x = kind === 'payout' ? !!M.buy(this.state, itemId) : M.buyCharUp(this.state, cid, kind);
            if (!x) break;
            ok = true;
          }
      } else ok = M.buyCharUp(this.state, cid, kind, b.dataset.which || null);
      if (!ok) {
        if (!this.perf())
          b.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], {
            duration: 220
          });
        return;
      }
      this.dirty = true;
      this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
      dlg.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
      this.paintTotal();
      this.refreshShop();
      this.paintStakes();
    });
    d.classList.add('db-char-modal');
    this.charSheetOpen = { d, cid };
    this.upTips(d);
  }
  // A roster character's card sleeve (user, 2026-12-01): owned sleeves first, then the rest from the cheapest. Tapping a
  // locked one buys it with coins and puts it on; tapping an owned one puts it on. Shadow Betting's save only (M.setCharSleeve).
  sleevePicker(cid, sheet) {
    const it = M.ITEM[M.CHAR_ITEM[cid] || 'char_' + cid],
      who = it?.id === 'char_uc' ? 'Ultimate Collectors' : it?.charName || 'CPU';
    // The picker's markup: owned sleeves first, then the ones for sale.
    const body = () => {
      const s = this.state,
        cur = M.charSleeve(s, cid) || '',
        list = this.sleeveList();
      // One sleeve tile; x null is the normal card back.
      const tile = x => {
        const key = x ? x.key : '',
          owned = !x || M.sleeveOwned(s, key),
          on = key === cur,
          name = x ? x.name : 'Normal card back';
        return `<button class="db-sl${on ? ' on' : ''}${owned ? '' : ' locked'}" data-sleeve="${esc(key)}" title="${esc(name)}"><img loading="lazy" decoding="async" alt="" src="${esc(x ? x.src : assetURL(CARD_BACK))}"><span class="db-sl-name">${esc(name)}</span>${on ? '<small class="db-sl-tag">In use</small>' : owned ? '' : x.price == null ? `<small class="db-sl-cond">${esc(x.key === 'solid-gold' ? 'Earn 100T in Shadow Betting.' : '')}</small>` : `<small class="db-sl-price ${M.canAfford(s, x.price) ? '' : 'poor'}">${M.fmt(x.price)}</small>`}</button>`;
      };
      return `<p class="db-sl-note"><span>${esc(`Choose the card sleeve for ${who}.`)}</span> <span>${esc('A bought sleeve is yours for good: every roster duelist can use it, even after a Regress.')}</span></p><div class="db-sl-grid">${tile(null)}${list
        .filter(x => M.sleeveOwned(s, x.key))
        .map(tile)
        .join('')}${list
        .filter(x => !M.sleeveOwned(s, x.key))
        .map(tile)
        .join('')}</div>`;
    };
    const d = this.modal('Card sleeves', body(), (e, dlg) => {
      const b = e.target.closest('[data-sleeve]');
      if (!b) return;
      const s = this.state,
        key = b.dataset.sleeve;
      if (key === (M.charSleeve(s, cid) || '')) return;
      if (key && !M.sleeveOwned(s, key)) {
        if (!M.buySleeve(s, key)) {
          if (!this.perf())
            b.animate([{ translate: '0 0' }, { translate: '-4px 0' }, { translate: '4px 0' }, { translate: '0 0' }], {
              duration: 220
            });
          return;
        }
        this.boardSound('assets/sfx/purchase-coins.wav', 0.7);
        this.paintTotal();
      } else this.boardSound('assets/sfx/shop-select.wav', 0.6);
      if (!M.setCharSleeve(s, cid, key)) return;
      this.dirty = true;
      this.refreshSleeves();
      const el = dlg.querySelector('.db-modal-body'),
        top = el.scrollTop;
      el.innerHTML = body();
      el.scrollTop = top;
      if (sheet?.open) sheet.querySelector('.db-modal-body').innerHTML = this.charSheetHTML(cid);
      this.refreshShop();
    });
    d.classList.add('db-sl-modal');
  }
  // Boards on screen put a newly chosen sleeve on at once.
  refreshSleeves() {
    for (const el of this.root.querySelectorAll('.db-board'))
      for (const p of [0, 1]) if (el.boardView?.sides[p].seat) el.boardView.sleeve(p, true);
  }
  // The effect tooltip for relic and curse cards on a character page: press (or hover with a mouse) to see it.
  upTips(d) {
    const tip = document.createElement('div');
    tip.className = 'db-tip db-up-tip';
    d.append(tip);
    let shown = null;
    // Shows upgrade row el's effect tooltip beside it.
    const show = el => {
      shown = el;
      tip.innerHTML = `<b>${esc(el.dataset.tipName)}</b><p>${esc(el.dataset.tipText)}</p>`;
      const r = el.getBoundingClientRect(),
        dr = d.getBoundingClientRect();
      tip.classList.add('on');
      const w = tip.offsetWidth,
        h = tip.offsetHeight;
      let x = r.left - dr.left + r.width / 2 - w / 2,
        y = r.top - dr.top - h - 6;
      if (y < 4) y = r.bottom - dr.top + 6;
      tip.style.left = Math.max(4, Math.min(dr.width - w - 4, x)) + 'px';
      tip.style.top = y + 'px';
    };
    const hide = () => {
      shown = null;
      tip.classList.remove('on');
    };
    d.addEventListener(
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
    d.addEventListener('pointerover', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip-name]');
      if (el && el !== shown) show(el);
    });
    d.addEventListener('pointerout', e => {
      if (e.pointerType !== 'mouse') return;
      const el = e.target.closest('[data-tip-name]');
      if (el && !el.contains(e.relatedTarget)) hide();
    });
    d.querySelector('.db-modal-body')?.addEventListener('scroll', hide, { passive: true });
  }
  // Levels the character page buys at once with the chosen buy amount (null: a one-time upgrade).
  charBuyInfo(cid, kind) {
    const s = this.state,
      n = this.buyN || 1,
      itemId = M.CHAR_ITEM[cid] || 'char_' + cid;
    if (kind === 'payout') {
      const l = M.itemLevel(s, itemId);
      if (n === 1) return { count: 1, cost: M.price(s, itemId, l) };
      const b = M.bulk(s, itemId, n);
      return b.count ? b : { count: 1, cost: M.price(s, itemId, l) };
    }
    if (!['spot', 'lp', 'foe'].includes(kind)) return null;
    const b = M.charBulk(s, cid, kind, n);
    return b.count ? b : { count: 1, cost: M.charUpCost(s, cid, kind) };
  }
  // HTML of a character page; rows are built with row() / tipRow() and bought through charBuyInfo and M.buyCharUp.
  charSheetHTML(cid) {
    const s = this.state,
      itemId = M.CHAR_ITEM[cid] || 'char_' + cid,
      it = M.ITEM[itemId],
      key = itemId === 'char_uc' ? 'uc' : String(cid),
      data = M.mods().chars[key],
      u = M.charUps(s, cid),
      mods = M.mods();
    // A buy button with its price ('poor' when unaffordable), or OWNED.
    const btn = (kind, cost, owned, which = '') =>
      owned
        ? '<span class="db-owned">OWNED</span>'
        : `<button class="db-buy ${M.canAfford(s, cost) ? '' : 'poor'}" data-up="${kind}" ${which ? `data-which="${esc(which)}"` : ''}>${M.fmt(cost)}</button>`;
    // A buy button for the chosen buy amount (this.buyN) of a levelled upgrade.
    const mbtn = kind => {
      const info = this.charBuyInfo(cid, kind),
        n = this.buyN || 1;
      return `<button class="db-buy ${M.canAfford(s, info.cost) ? '' : 'poor'}" data-up="${kind}">${n === 1 ? '' : `<small>×${info.count}</small> `}${M.fmt(info.cost)}</button>`;
    };
    const amounts = `<div class="db-buy-amt db-sheet-amt" role="group" aria-label="How many to buy">${[1, 5, 10, 50, 'max'].map(n => `<button data-amt="${n}" class="${(this.buyN || 1) === n ? 'on' : ''}">${n === 'max' ? 'MAX' : '×' + n}</button>`).join('')}</div>`;
    // One upgrade row: icon, title and text, then its button.
    const row = (icon, title, text, control) =>
      `<div class="db-up">${icon || '<span></span>'}<span class="db-up-text"><b>${title}</b><small>${text}</small></span>${control}</div>`;
    // Relics and curses show only their icon and name; press or hover one for its effect, like the shop's items (user, 2026-11-26).
    const tipRow = (icon, title, name, text, control) =>
      `<div class="db-up db-up-short" data-tip-name="${esc(name)}" data-tip-text="${esc(text)}" tabindex="0">${icon || '<span></span>'}<span class="db-up-text"><b>${title}</b></span>${control}</div>`;
    const lvl = k => u[k] || 0,
      max = k => M.CHAR_UP[k].max;
    const pay = M.itemLevel(s, itemId),
      payMax = pay >= it.max,
      tip = M.tooltip(s, itemId);
    // The current bonus is shown, not only the first level's (Nori, Discord 2026-11-26).
    const who = itemId === 'char_uc' ? 'Ultimate Collector' : it.charName || 'this character',
      now = M.charWinPay(s, cid, pay),
      next = M.charWinPay(s, cid, pay + 1),
      w = l => `${(1 + M.SPOT_STEP * l).toFixed(1).replace(/\.0$/, '')}×`;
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
        `Spotlight <small class="db-count">${lvl('spot')}/${max('spot')}</small>`,
        `Comes up in duels ${w(lvl('spot'))} as often${lvl('spot') < max('spot') ? ` (next level ${w(lvl('spot') + 1)})` : ''}.`,
        lvl('spot') >= max('spot') ? '<span class="db-owned">MAX</span>' : mbtn('spot')
      ),
      row(
        '',
        `Auto Bet Favourite`,
        `Auto Bet always backs ${esc(who)} when they duel.`,
        u.fan
          ? `<button class="db-buy db-toggle ${u.fanOff ? '' : 'on'}" data-up="fan-toggle">${u.fanOff ? 'OFF' : 'ON'}</button>`
          : btn('fan', M.charUpCost(s, cid, 'fan'), false)
      ),
      data?.card
        ? row(
            '',
            `Signature Start`,
            `Starts every duel with ${esc(data.cardName)} ${data.field ? 'on the field' : 'in hand'} (when it is in the deck).`,
            btn('card', M.charUpCost(s, cid, 'card'), !!u.card)
          )
        : '',
      row(
        '',
        `Iron Will <small class="db-count">${lvl('lp')}/${max('lp')}</small>`,
        `Starts with ${100 * (lvl('lp') + 1)} more LP${lvl('lp') ? ` (now +${100 * lvl('lp')})` : ''}.`,
        lvl('lp') >= max('lp') ? '<span class="db-owned">MAX</span>' : mbtn('lp')
      ),
      row(
        '',
        `Intimidation <small class="db-count">${lvl('foe')}/${max('foe')}</small>`,
        `Opponents start with ${100 * (lvl('foe') + 1)} fewer LP${lvl('foe') ? ` (now −${100 * lvl('foe')})` : ''}.`,
        lvl('foe') >= max('foe') ? '<span class="db-owned">MAX</span>' : mbtn('foe')
      )
    ];
    const relics = (data?.relics || [])
      .map(k => {
        const r = mods.relics[k];
        if (!r) return '';
        return tipRow(
          r.art
            ? `<img class="db-up-art" loading="lazy" alt="" src="${esc(assetURL('assets/relics/' + r.art))}">`
            : r.artCard
              ? `<img class="db-up-art card" loading="lazy" alt="" src="${esc(assetURL('assets/cards-thumb/' + r.artCard + '.jpg'))}" data-full="${esc(assetURL('assets/cards/' + r.artCard + '.jpg'))}">`
              : '',
          esc(r.name) + (r.shadow ? ' <small class="db-shadow-tag">Shadow relic</small>' : ''),
          r.name,
          r.text,
          btn('relic', M.charUpCost(s, cid, 'relic'), M.copies(u.relics, k) >= 1, k)
        );
      })
      .join('');
    // Fused Relic: once all three relics are bought, a super expensive fused relic from the main game's pool that suits this
    // character (picked by simulation; user, 2026-11-27).
    const fr = data?.fused && mods.relics[data.fused],
      fused =
        fr && M.allRelics(s, cid)
          ? tipRow(
              fr.art
                ? `<img class="db-up-art db-fused-glow" loading="lazy" alt="" src="${esc(assetURL('assets/relics/' + fr.art))}">`
                : fr.artCard
                  ? `<img class="db-up-art card db-fused-glow" loading="lazy" alt="" src="${esc(assetURL('assets/cards-thumb/' + fr.artCard + '.jpg'))}">`
                  : '',
              esc(fr.name) + ' <small class="db-fused-tag">Fused relic</small>',
              fr.name,
              fr.text,
              btn('fused', M.charUpCost(s, cid, 'fused'), !!u.fused)
            )
          : '';
    const curses = (data?.curses || [])
      .map(k => {
        const c = mods.curses[k];
        if (!c) return '';
        return tipRow(
          `<span class="db-curse-art"><img alt="" src="${esc(assetURL(c.icon))}"${c.filter ? ` style="filter:${esc(c.filter)}"` : ''}></span>`,
          esc(c.name) +
            (M.modLimit('curse', k) > 1
              ? ` <small class="db-count">${M.copies(u.curses, k)}/${M.modLimit('curse', k)}</small>`
              : ''),
          c.name,
          'On their opponent: ' + c.text,
          btn('curse', M.charUpCost(s, cid, 'curse'), M.copies(u.curses, k) >= M.modLimit('curse', k), k)
        );
      })
      .join('');
    const sk = M.charSleeve(s, cid),
      sl = sk && this.sleeveList().find(x => x.key === sk);
    const sleeve = `<button class="db-sheet-sleeve" data-up="sleeve"><img alt="" src="${esc(sl ? sl.src : assetURL(CARD_BACK))}"><span><b>Sleeve</b><small>${esc(sl ? sl.name : 'Normal card back')}</small></span></button>`;
    return `<div class="db-sheet-head"><img alt="" src="${esc(assetURL('assets/' + it.portrait))}"><div>${this.pool
      .filter(p => p.id === cid)
      .map(p => this.tierChip(p.label))
      .join(
        ''
      )}</div>${sleeve}</div>${amounts}<div class="db-up-grid">${rows.join('')}</div>${relics ? `<h3>Relics</h3><div class="db-up-grid">${relics}${fused}</div>` : ''}${curses ? `<h3>Curses</h3><div class="db-up-grid">${curses}</div>` : ''}`;
  }
  // ---- shop ----
  renderShop() {
    // Category tabs, always shown; each lists its items from the dearest first price at the top to the cheapest at the
    // bottom (user, 2026-11-26). Dear items appear later anyway (M.revealed).
    const s = this.state,
      all = M.visibleItems(s);
    this.shopIds = all.map(i => i.id).join();
    const rosterOn = s.rosterPicks > 0 || M.ROSTER_TIERS.some(t => M.rosterOf(s, t).length) || s.destinyPlayed > 0;
    const cats = M.CATEGORIES.map(c => c[0]).filter(c =>
      c === 'Characters' ? rosterOn : all.some(i => M.categoryOf(i.id) === c)
    );
    if (!cats.includes(this.shopTab)) this.shopTab = cats[0];
    // One shop tab button.
    const tab = c =>
      `<button role="tab" data-db="shop-tab" data-cat="${esc(c)}" aria-selected="${c === this.shopTab}" class="${c === this.shopTab ? 'on' : ''}">${esc(c)}<i></i></button>`;
    const amounts =
      this.shopTab === 'Characters'
        ? ''
        : `<div class="db-tabrow db-buy-amt" role="group" aria-label="How many to buy">${[1, 5, 10, 50, 'max'].map(n => `<button data-db="buy-amt" data-n="${n}" class="${(this.buyN || 1) === n ? 'on' : ''}">${n === 'max' ? 'MAX' : '×' + n}</button>`).join('')}</div>`;
    this.el.tabs.innerHTML =
      M.TAB_ROWS.map(row => row.filter(c => cats.includes(c)))
        .filter(row => row.length)
        .map(row => `<div class="db-tabrow">${row.map(tab).join('')}</div>`)
        .join('') + amounts;
    const items = all
      .filter(i => M.categoryOf(i.id) === this.shopTab)
      .sort((a, b) => M.itemCost(b.id, 0) - M.itemCost(a.id, 0));
    this.el.shop.innerHTML = this.shopTab === 'Characters' ? this.rosterTab() : this.shopRows(items);
    this.paintAfford();
  }
  // The upgrade's effect in one line, shown under its name (the hover/tap tooltip still has the numbers).
  itemDesc(id) {
    try {
      const lines = M.tooltip(this.state, id);
      return lines.find(l => !/^(Now|Next level): /.test(l)) || '';
    } catch {
      return '';
    }
  }
  // HTML of the shop rows for one tab, dearest first; each row's data-item is what the tooltip and buy handlers look up.
  shopRows(items) {
    const s = this.state;
    return (
      items
        .map(it => {
          const level = M.itemLevel(s, it.id),
            maxed = level >= it.max,
            cost = maxed ? 0 : M.price(s, it.id, level);
          return `<div class="db-item ${it.kind}" data-item="${it.id}"><span class="db-icon">${it.portrait ? `<img class="face" loading="lazy" decoding="async" alt="" src="${esc(assetURL('assets/' + it.portrait))}">` : it.art ? `<img class="relic" loading="lazy" decoding="async" alt="" src="${esc(assetURL('assets/relics/' + it.art + '.png'))}">` : `<img loading="lazy" decoding="async" alt="" src="${assetURL('assets/cards-thumb/' + it.icon + '.jpg')}" data-full="${assetURL('assets/cards/' + it.icon + '.jpg')}">`}</span><span class="db-item-text"><b><span class="db-item-name" title="${esc(it.name)}">${esc(it.name)}</span>${it.kind !== 'opener' || it.max > 1 ? ` <small class="db-count">${it.max === Infinity ? '×' + level : level + '/' + it.max}</small>` : ''}</b><small class="db-item-desc">${esc(this.itemDesc(it.id))}</small></span>${maxed && it.keep ? `<button class="db-buy db-toggle ${M.isOn(s, it.id) ? 'on' : ''}" data-db="toggle-item" data-id="${it.id}">${M.isOn(s, it.id) ? 'ON' : 'OFF'}</button>` : `<button class="db-buy" data-db="buy" data-id="${it.id}" ${maxed ? 'disabled' : ''}>${maxed ? 'MAX' : this.buyLabel(it.id)}</button>`}</div>`;
        })
        .join('') || '<p class="db-empty">Win a bet to open the shop.</p>'
    );
  }
  // What the buy button says and costs for the chosen amount (×1 shows the plain price).
  // Expansion items (boards, brackets) and one-time items always buy one at a time, at their plain price (user, 2026-11-27).
  single(id) {
    const it = M.ITEM[id];
    return !it || it.max <= 1 || it.kind === 'opener' || M.categoryOf(id) === 'Expansion';
  }
  // Count and total cost of a buy at the chosen amount (this.buyN, 'max' allowed); falls back to one level when none is affordable in bulk.
  buyInfo(id) {
    const s = this.state,
      n = this.single(id) ? 1 : this.buyN || 1,
      level = M.itemLevel(s, id);
    if (n === 1) return { count: 1, cost: M.price(s, id, level) };
    const b = M.bulk(s, id, n);
    return b.count ? b : { count: 1, cost: M.price(s, id, level) };
  }
  // Text of a buy button: the plain price at x1, else the count and the total.
  buyLabel(id) {
    const n = this.single(id) ? 1 : this.buyN || 1,
      b = this.buyInfo(id);
    return n === 1 ? M.fmt(b.cost) : `<small>×${b.count}</small> ${M.fmt(b.cost)}`;
  }
  // Greys out unaffordable buy buttons, refreshes bulk prices and marks tabs that hold something affordable.
  paintAfford() {
    for (const b of this.el.shop.querySelectorAll('.db-buy[data-id]:not(.db-toggle)')) {
      const id = b.dataset.id,
        level = M.itemLevel(this.state, id);
      if (level >= M.ITEM[id].max) continue;
      const info = this.buyInfo(id);
      b.classList.toggle('poor', !M.canAfford(this.state, info.cost));
      if ((this.buyN || 1) !== 1) {
        const html = this.buyLabel(id);
        if (b.dataset.html !== html) {
          b.dataset.html = html;
          b.innerHTML = html;
        }
      }
    }
    // A dot on each tab that has something you can buy right now.
    const ok = new Set(
      M.visibleItems(this.state)
        .filter(i => {
          const l = M.itemLevel(this.state, i.id);
          return l < i.max && M.canAfford(this.state, M.price(this.state, i.id, l));
        })
        .map(i => M.categoryOf(i.id))
    );
    for (const t of this.el.tabs?.querySelectorAll('button') || []) t.classList.toggle('can', ok.has(t.dataset.cat));
  }
  // Rebuilds the shop when the visible items changed, else only repaints affordability.
  refreshShop() {
    const ids = M.visibleItems(this.state)
      .map(i => i.id)
      .join();
    if (ids !== this.shopIds) this.renderShop();
    else this.paintAfford();
  }
  // Uses a cheat button shown on a board (the replay's cheat kinds, e.g. heal, draw): plays its sound and applies it to the replay.
  useCheat(el) {
    const r = el.replay,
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
      if (r) r.hold = 0;
    }
    if (!r || r.done) return;
    r.cheat(kind, el.view);
  }
  // ---- cheer bar (user, 2026-11-28): taps on the duels fill it; full, all income doubles for a while, with stage lights ----
  // One clock step of the cheer bar; passes any bar event (full, ended) to cheerEvent.
  cheerStep(dt) {
    const s = this.state,
      ev = M.cheerTick(s, dt / 1000);
    if (ev) this.cheerEvent(ev);
    this.paintCheer();
  }
  // A tap on a duel: adds to the cheer bar and pays applause coins; ignored during a Destiny Duel or a pending regress.
  cheerTap(e) {
    if (this.destiny || this.state.pendingRun) return;
    const coins = M.tapCoins(this.state);
    if (coins) this.gain(coins); // Applause
    const ev = M.cheerTap(this.state);
    this.dirty = true;
    if (ev) this.cheerEvent(ev);
    this.paintCheer();
    this.cheerFx(e);
    this.cheerBlip();
  }
  // Feedback for a tap (user, 2026-11-28): the bar flashes, and a small "Cheer!" floats up where you tapped (at most one
  // every 90 ms, so fast tapping stays cheap on phones; none with coin effects off).
  // A soft clap per cheer tap (user, 2026-11-29: very non-obnoxious, goes with the clapping hands): a quiet noise burst,
  // made in WebAudio so fast tapping never takes the game's sound voices; follows the sound volume, at most every 70 ms.
  // Attack swoosh in Destiny Duels: a quick noise sweep, follows the sound volume.
  swoosh() {
    const v = this.volume?.() || 0;
    if (!v || this.state.settings.fx === 'off' || document.hidden) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const ctx = this.blipCtx || (this.blipCtx = new C());
      if (ctx.state === 'suspended') ctx.resume();
      const buf =
        this.swooshBuf ||
        (this.swooshBuf = (() => {
          const sr = ctx.sampleRate,
            n = Math.floor(sr * 0.32),
            b = ctx.createBuffer(1, n, sr),
            d = b.getChannelData(0);
          for (let i = 0; i < n; i++) {
            const t = i / n;
            d[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * Math.min(1, t * 1.6)) ** 2;
          }
          return b;
        })()); // made once
      const t0 = ctx.currentTime,
        src = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      src.buffer = buf;
      f.type = 'bandpass';
      f.Q.value = 1.4;
      f.frequency.setValueAtTime(400, t0);
      f.frequency.exponentialRampToValueAtTime(2600, t0 + 0.22);
      g.gain.value = 0.35 * v;
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(t0);
    } catch {}
  }
  // Burn cheat (user, 2026-11-29: like a sear or a damage hit): a sizzle (crackling high noise) over a short low thump.
  sear() {
    const v = this.volume?.() || 0;
    if (!v || this.state.settings.fx === 'off' || document.hidden) return;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const ctx = this.blipCtx || (this.blipCtx = new C());
      if (ctx.state === 'suspended') ctx.resume();
      const buf =
        this.searBuf ||
        (this.searBuf = (() => {
          const sr = ctx.sampleRate,
            n = Math.floor(sr * 0.7),
            b = ctx.createBuffer(1, n, sr),
            d = b.getChannelData(0);
          for (let i = 0; i < n; i++) {
            const t = i / sr,
              env = Math.min(1, t / 0.01) * Math.exp(-t / 0.28),
              crackle = Math.random() < 0.02 ? 3 : 1;
            d[i] = (Math.random() * 2 - 1) * env * crackle * 0.5;
          }
          return b;
        })()); // made once
      const t0 = ctx.currentTime,
        src = ctx.createBufferSource(),
        hp = ctx.createBiquadFilter(),
        g = ctx.createGain();
      src.buffer = buf;
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800, t0);
      hp.frequency.exponentialRampToValueAtTime(3800, t0 + 0.6);
      g.gain.value = 0.55 * v;
      src.connect(hp).connect(g).connect(ctx.destination);
      src.start(t0);
      const o = ctx.createOscillator(),
        og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(150, t0);
      o.frequency.exponentialRampToValueAtTime(45, t0 + 0.18);
      og.gain.setValueAtTime(0.7 * v, t0);
      og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
      o.connect(og).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.25);
    } catch {}
  }
  // A very short quiet tick per cheer tap, made in WebAudio; at most one every 55 ms, silent when sound or effects are off.
  cheerBlip() {
    const v = this.volume?.() || 0;
    if (!v || this.state.settings.fx === 'off' || document.hidden) return;
    const now = performance.now();
    if (now - (this.lastBlip || 0) < 55) return;
    this.lastBlip = now;
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      const ctx = this.blipCtx || (this.blipCtx = new C());
      if (ctx.state === 'suspended') ctx.resume();
      // A soft clap: a short burst of noise through a band-pass filter, its pitch a little different each time.
      // Three different hand claps (user, 2026-11-29), never the same one twice in a row, so fast taps sound like applause:
      // each is a few tiny bursts (the palms meeting) and a short room tail, with its own spacing, brightness and length.
      if (!this.claps) {
        const sr = ctx.sampleRate,
          make = (hits, tail, len) => {
            const n = Math.floor(sr * len),
              buf = ctx.createBuffer(1, n, sr),
              d = buf.getChannelData(0);
            for (let i = 0; i < n; i++) {
              const t = i / sr;
              let env = 0;
              for (const at of hits) if (t >= at) env += Math.exp(-(t - at) / 0.0026);
              env += 0.3 * Math.exp(-t / tail);
              d[i] = (Math.random() * 2 - 1) * Math.min(1, env);
            }
            return buf;
          };
        this.claps = [
          { buf: make([0, 0.006, 0.013], 0.03, 0.14), freq: 1250, q: 0.9 },
          { buf: make([0, 0.009], 0.022, 0.11), freq: 1900, q: 1.2 },
          { buf: make([0, 0.004, 0.011, 0.019], 0.04, 0.17), freq: 950, q: 0.7 }
        ];
      }
      let k = Math.floor(Math.random() * 3);
      if (k === this.lastClap) k = (k + 1) % 3;
      this.lastClap = k;
      const c = this.claps[k];
      const t = ctx.currentTime,
        src = ctx.createBufferSource(),
        f = ctx.createBiquadFilter(),
        g = ctx.createGain();
      src.buffer = c.buf;
      src.playbackRate.value = 0.95 + Math.random() * 0.1;
      f.type = 'bandpass';
      f.frequency.value = c.freq * (0.92 + Math.random() * 0.16);
      f.Q.value = c.q;
      g.gain.setValueAtTime(0.85 * v, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + c.buf.duration);
      src.connect(f).connect(g).connect(ctx.destination);
      src.start(t);
      src.stop(t + c.buf.duration + 0.01);
    } catch {}
  }
  // Visual answer to a cheer tap: flashes the bar and floats a pop up from the tap (at most every 90 ms; none in Performance mode).
  cheerFx(e) {
    if (this.perf()) return;
    const flash = this.cheerFlash || (this.cheerFlash = this.cheerEl?.querySelector('b'));
    flash?.animate?.([{ opacity: 0.55 }, { opacity: 0 }], { duration: 300, easing: 'ease-out' }); // no forced reflow per tap
    if (!e || this.state.settings.fx === 'off') return;
    /* also while the bar is full: every tap answers */ const now = performance.now();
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
      b = document.createElement('div');
    b.className = 'db-cheer-banner';
    const x = M.cheerBoost(this.state);
    b.innerHTML = `<span class="word" data-text="${word}">${[...word].map(ch => `<b>${ch}</b>`).join('')}</span><small>${x === 2 ? 'DOUBLE INCOME' : `INCOME ×${x}`}</small>`;
    col.append(b);
    setTimeout(() => b.remove(), 2600);
  }
  // Applause while the bar is full (user, 2026-11-29: it keeps going until the bar is empty): CC0 "Well Done" by qubodup
  // (OpenGameArt) on loop, fading out when the double income ends. Follows the sound volume; off with coin effects off.
  // One seamless loop (user, 2026-11-29): three copies of the CC0 clip a third apart, mixed into one file
  // (sfx/cheer-applause-loop.ogg), so it sounds like a bigger crowd with no break. Fades out when the bar runs out.
  applause(on) {
    const a = this.applauseEl || (this.applauseEl = Object.assign(new Audio(), { loop: true, preload: 'auto' }));
    clearInterval(this.applauseFade);
    // Off with Cheer music off too (Onre64, Discord 2026-12-09: unticking it left the clapping on; user: "Jubelmusik should also remove them").
    if (on) {
      const v = this.volume?.() || 0;
      if (!v || this.state.settings.fx === 'off' || this.state.settings.noCheerMusic || document.hidden) return;
      if (!a.src) a.src = assetURL('assets/sfx/cheer-applause-loop.ogg');
      balancedVolume(a, v, 0.85);
      if (a.paused) {
        a.currentTime = 0;
        a.play().catch(() => {});
      }
      return;
    }
    if (a.paused) return;
    const from = a.volume,
      t0 = performance.now();
    this.applauseFade = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / 600);
      a.volume = from * (1 - k);
      if (k >= 1) {
        clearInterval(this.applauseFade);
        a.pause();
      }
    }, 50);
  }
  // Cheer bar events: 'start' turns on the frenzy look, applause and banner; anything else (the end) turns them off.
  cheerEvent(ev) {
    const sec = this.root.querySelector('.duel-bets');
    if (ev === 'start') {
      sec?.classList.add('db-frenzy');
      this.applause(true);
      this.cheerBanner();
    } else {
      sec?.classList.remove('db-frenzy');
      this.applause(false);
    }
    this.dirty = true;
  }
  // Draws the cheer bar (fill or remaining time) and swaps the music for the cheer track while it is full, unless Cheer music is off.
  paintCheer() {
    const s = this.state,
      bar = this.cheerEl || (this.cheerEl = this.root.querySelector('.db-cheer'));
    if (!bar) return;
    const on = (s.cheerLeft || 0) > 0,
      v = on ? s.cheerLeft / M.cheerTime(s) : s.cheer || 0;
    // Settings › Sound › Cheer music (Figgy, Discord 2026-12-01): off, a full bar never swaps the music for the cheer track;
    // turned off while it plays, the next paint hands the music back.
    const music = on && !s.settings.noCheerMusic;
    if (music !== !!this.frenzyOn) {
      this.frenzyOn = music;
      try {
        this.onFrenzy?.(music);
      } catch {}
    }
    if (document.hidden) return; // background catch-up: paint when visible again
    const key = (on ? 'f' : 'c') + Math.round(v * 50);
    if (bar.dataset.k === key) return;
    bar.dataset.k = key;
    bar.classList.toggle('on', on);
    bar.firstChild.style.transform = `scaleX(${v.toFixed(3)})`;
    bar.style.setProperty('--g', on ? 1 : v.toFixed(2));
    bar.title = on ? `Income ×${M.cheerBoost(s)} · ${Math.ceil(s.cheerLeft)}s` : `Cheer ${Math.floor(v * 100)}%`; // no text on the bar itself (user, 2026-11-28)
    const sec = this.sectionEl || (this.sectionEl = this.root.querySelector('.duel-bets'));
    sec?.classList.toggle('db-frenzy', on);
    sec?.classList.toggle('db-frenzy-lite', on && this.state.settings.fx !== 'full');
  } // coin effects off: border only, no moving lights
  // First-time tips (user, 2026-11-29): cheering, and each cheat the first time its icon pops up. One at a time.
  onceTip(key, title, text, onClose) {
    const s = this.state;
    if (s.tips?.[key] || this.root.querySelector('.db-tier-tip')) return false;
    const el = document.createElement('div');
    el.className = 'db-tier-tip db-tip';
    el.innerHTML = `<b>${esc(title)}</b><p>${text}</p><button type="button">Got it</button>`;
    el.querySelector('button').onclick = () => {
      (s.tips || (s.tips = {}))[key] = true;
      this.dirty = true;
      el.remove();
      onClose?.();
    };
    this.root.querySelector('.duel-bets').append(el);
    return true;
  }
  // Players who finished the tutorial before the upgrades button and the D button existed get those two pages once.
  menusTip() {
    const s = this.state,
      host = this.root?.querySelector?.('.duel-bets');
    if (
      !host ||
      s.tips?.menus ||
      !s.tips?.cheer ||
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
      const [title, html] = pages[page],
        last = page === pages.length - 1;
      el.innerHTML = `<b>${esc(title)}</b>${html}<div class="db-tut-foot"><span>${page + 1} / ${pages.length}</span><button type="button">${last ? 'Got it' : 'Next'}</button></div>`;
      el.querySelector('button').onclick = () => {
        if (!last) {
          page++;
          paint();
          return;
        }
        (s.tips || (s.tips = {})).menus = true;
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
    const s = this.state;
    if (s.tips?.cheer || !(s.stats.bets >= 1) || !s.tierTip || this.destiny) return;
    if (this.boards.some(b => b.phase === 'play' && b.replay?.pick != null)) this.cheerTutorial();
  }
  // The Cheering tutorial window (pages for the bar and the cheat icons); returns false when it was seen already or another tip is open.
  cheerTutorial(onClose) {
    const s = this.state;
    if (s.tips?.cheer || this.root.querySelector('.db-tier-tip')) return false;
    // A cheat's strength now (cheatAmount), for the tutorial texts.
    const n = k => M.cheatAmount(s, k),
      icon = k => `<i class="db-tut-icon ${k}">${CHEAT_ICONS[k]}</i>`,
      d = n('draw');
    const pages = [
      [
        'Cheering',
        `<p>${esc('Tap anywhere on the duels to cheer. It is optional: the duels play on by themselves.')}</p><p>${esc('Each tap fills the cheer bar above the duels.')}</p><p>${esc('When it is full, all your income is multiplied for 10 seconds (×2 at first).')}</p><p>${esc('The Cheer tab has upgrades: stronger taps, a crowd that fills the bar by itself, a bigger multiplier and more.')}</p>`
      ],
      [
        'Cheats',
        `<p>${esc('During duels you bet on, cheat icons pop up now and then. Tap one before it fades.')}</p><ul class="db-tut-list">
    <li>${icon('fire')}<span>${esc(`Fire: the opponent of your duelist takes ${n('fire')} damage.`)}</span></li>
    <li>${icon('heal')}<span>${esc(`Heal: your duelist gains ${n('heal')} LP.`)}</span></li>
    <li>${icon('draw')}<span>${esc(d > 1 ? `Hand (rare): your duelist draws ${d} cards.` : 'Hand (rare): your duelist draws a card.')}</span></li>
    <li>${icon('exodia')}<span>${esc('Exodia (very rare): your duelist wins the duel.')}</span></li></ul><p>${esc('A cheat lands at the next phase change of the duel, so it takes effect almost at once.')}</p>`
      ],
      ...MENU_PAGES()
    ];
    const el = document.createElement('div');
    el.className = 'db-tier-tip db-tip db-tutorial';
    let page = 0;
    // Draws page `page`, as in the menu tutorial above.
    const paint = () => {
      const [title, html] = pages[page],
        last = page === pages.length - 1;
      el.innerHTML = `<b>${esc(title)}</b>${html}<div class="db-tut-foot"><span>${page + 1} / ${pages.length}</span><button type="button">${last ? 'Got it' : 'Next'}</button></div>`;
      el.querySelector('button').onclick = () => {
        if (!last) {
          page++;
          paint();
          return;
        }
        const t = s.tips || (s.tips = {});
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
      src = (shown ? from : this.el.total).getBoundingClientRect();
    const pop = document.createElement('div');
    pop.className = 'db-pop db-cost';
    pop.textContent = '−' + M.fmt(amount);
    pop.style.left = src.left - box.left + src.width / 2 + 'px';
    pop.style.top = src.top - box.top + (shown ? src.height * 0.22 : src.height) + 'px';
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
      t0 = performance.now();
    // One frame of the coin counter's 450 ms ease-out toward the current coins.
    const step = t => {
      if (!this.el) return;
      const k = Math.min(1, (t - t0) / 450),
        goal = this.state.coins;
      this.shown = from + (goal - from) * (1 - (1 - k) ** 3);
      this.el.total.textContent = M.fmt(this.shown);
      if (k < 1) requestAnimationFrame(step);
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
    const v = this.volume?.() || 0;
    if (!v || document.hidden) return;
    this.voices ??= Array.from({ length: 5 }, () => new Audio());
    const a = this.voices[(this.voiceAt = ((this.voiceAt || 0) + 1) % this.voices.length)];
    a.pause();
    a.src = assetURL(path);
    balancedVolume(a, v, gain);
    a.play().catch(() => {});
  }
  // Board sounds: each one at most every 150 ms, quieter and rarer when many boards share the screen.
  crowded() {
    return (this.openBracket ? 9 : this.boards.length) >= 7;
  }
  // A purchase can change what a win pays: the boards' headers show the new amount at once.
  paintStakes() {
    for (const b of this.boards || []) if (b.view) b.view.setStakes(b.stakeText());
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
      m = motion(),
      now = performance.now();
    // Coin sounds are as loud as the coin is big, compared with what was earned over the last ~2 seconds.
    this.recentCoins = (this.recentCoins || []).filter(x => now - x[0] < 2000);
    this.recentCoins.push([now, amount]);
    const avg = this.recentCoins.reduce((a, x) => a + x[1], 0) / this.recentCoins.length,
      loud = Math.max(0.15, Math.min(1, Math.sqrt(amount / avg) / 1.3));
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
    if (fxOn === 'off' || m === 0 || !this.el || this.perf()) return; // Performance mode: the sounds only
    // Pop from where the money came from; a source that is not on screen (another bracket) pops beside the total.
    const shown = from && from.isConnected && from.getClientRects().length,
      layer = this.el.fx,
      box = layer.getBoundingClientRect(),
      src = (shown ? from : this.el.total).getBoundingClientRect();
    if (!shown && size === 'small') return;
    // Each new pop from the same place takes the next lane up, plus a little jitter, so pops never stack exactly.
    this.lanes ??= new WeakMap();
    const key = shown ? from : this.el.total,
      lane = ((this.lanes.get(key) || 0) + 1) % 5;
    this.lanes.set(key, lane);
    const x = src.left - box.left + src.width * (0.5 + (Math.random() - 0.5) * (size === 'small' ? 0.5 : 0.3)),
      y =
        src.top -
        box.top +
        src.height * (size === 'small' ? 0.55 : 0.48) -
        lane * (size === 'small' ? 13 : 24) +
        (Math.random() - 0.5) * 8;
    // Small: a floating "+0.3". Medium: "+100" and coins flying to the total. Big: a banner and a coin shower.
    if (this.fxCount > 40 && size === 'small') return;
    const pop = document.createElement('div');
    pop.className = 'db-pop ' + size;
    pop.textContent = (label ? label + ' ' : '') + '+' + M.fmt(amount);
    pop.style.left = x + 'px';
    pop.style.top = y + 'px';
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
      tx = total.left - box.left + total.width / 2,
      ty = total.top - box.top + total.height / 2,
      n = Math.min(m === 1 ? 5 : size === 'medium' ? 8 : 12, size === 'medium' ? 8 : 12);
    for (let i = 0; i < n; i++) {
      const c = document.createElement('img');
      c.className = 'db-coin';
      c.alt = '';
      c.src = assetURL('assets/ui/coins.png');
      c.style.left = x + 'px';
      c.style.top = y + 'px';
      layer.append(c);
      const sx = (Math.random() - 0.5) * (size === 'medium' ? 80 : 220),
        sy = -30 - Math.random() * (size === 'medium' ? 40 : 120);
      c.animate(
        [
          { opacity: 0, translate: '0 0', scale: 0.5 },
          { opacity: 1, translate: `${sx}px ${sy}px`, scale: 1, offset: 0.4 },
          { opacity: 0.9, translate: `${tx - x}px ${ty - y}px`, scale: 0.6 }
        ],
        {
          duration: 700 + Math.random() * 350,
          delay: i * (size === 'medium' ? 30 : 45),
          easing: 'cubic-bezier(.3,.6,.4,1)',
          fill: 'backwards'
        }
      )
        .finished.catch(() => {})
        .finally(() => c.remove());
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
      if (this.boards.some(b => b.phase === 'play')) this.cheerTip();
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
        const gdt = dt * M.speedOf(this.state);
        this.clock += dt;
        for (const b of this.boards) b.tick(gdt);
        for (const b of this.brackets) b.tick(gdt, dt);
      }
      if (dt > 0) this.autoBet(dt);
    }
    if (this.state.guide < M.GUIDE_DONE && (this.guideTick = (this.guideTick || 0) + 1) % 4 === 0) this.guide();
  }
  // Auto Bet: one waiting board per interval, in board order (normal boards, then bracket duels between rounds).
  // Auto Bet: a board bets once its betting screen has been up for the Auto Bet delay (5 s, shorter each level).
  // Bracket duels: one bet per delay, counted only while a duel is open for bets.
  autoBet(dt) {
    const wait = M.autoInterval(this.state);
    if (!wait) return;
    for (const b of this.boards)
      if (
        b.phase === 'bet' &&
        b.next &&
        this.clock - (b.betSince ?? this.clock) >= wait &&
        M.canAfford(this.state, M.boardStake(b.level))
      )
        b.bet(
          M.autoPick(
            this.state,
            b.next.seats.map(x => this.seatOf(x)),
            Math.random,
            { level: b.level, slot: b.slot }
          ),
          true
        );
    let open = null;
    for (const br of this.brackets) {
      const d = br.openBets()[0];
      if (d) {
        open = [br, d];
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
    const [br, d] = open;
    br.betDuel(
      d.slot - 1,
      M.autoPick(
        this.state,
        d.pair.map(i => this.seatOf(br.roster[i])),
        Math.random,
        { level: br.level(d.slot), slot: d.slot }
      )
    );
  }
  // ---- input ----
  action(a, el) {
    if (a === 'exit') return this.exit();
    // The first-time guide's Skip: it never shows again.
    if (a === 'guide-skip') {
      this.state.guide = M.GUIDE_DONE;
      this.dirty = true;
      return this.guide();
    }
    if (a === 'settings') return this.settings();
    if (a === 'notes') return this.openNotes();
    if (a === 'fullscreen') {
      setFullscreen(!fsOn()).catch(() => {});
      return;
    }
    if (a === 'prestige') return this.prestige();
    if (a === 'destiny') return this.askDestiny();
    if (a === 'shop-toggle') return this.toggleShop();
    if (a === 'char') return this.charSheet(el.dataset.char);
    if (a === 'deck-stats') return this.deckStats();
    // The ON/OFF switch of a bought automation item (settings.off).
    if (a === 'toggle-item') {
      const id = el.dataset.id,
        off = this.state.settings.off;
      if (off[id]) delete off[id];
      else off[id] = true;
      this.dirty = true;
      this.renderShop();
      return;
    }
    // Closes the tier tip for good.
    if (a === 'tier-tip-ok') {
      this.state.tierTip = true;
      this.dirty = true;
      el.closest('.db-tier-tip')?.remove();
      return;
    }
    // A cheat icon tapped during a duel.
    if (a === 'cheat') {
      this.useCheat(el);
      return;
    }
    // Characters tab: shows another roster tier.
    if (a === 'roster-tier') {
      this.rosterTier = el.dataset.tier;
      this.renderShop();
      return;
    }
    // An empty roster slot: choose who fills it.
    if (a === 'slot-pick') {
      this.slotPicker(el.dataset.tier);
      return;
    }
    // Buys one more slot in a tier, then opens its picker; a refused buy shakes the button.
    if (a === 'buy-slot') {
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
    if (a === 'shop-tab') {
      this.shopTab = el.dataset.cat;
      this.hideTip();
      this.renderShop();
      this.el.shop.scrollTop = 0;
      return;
    }
    // The shop's buy amount (a number, or 'max').
    if (a === 'buy-amt') {
      this.buyN = el.dataset.n === 'max' ? 'max' : Number(el.dataset.n);
      this.renderShop();
      return;
    }
    // Buys item data-id (this.buyN levels when affordable); opening a board or a bracket also lays the screen out again
    // and shows a banner.
    if (a === 'buy') {
      const id = el.dataset.id,
        info = this.buyInfo(id);
      let r = null;
      if (M.canAfford(this.state, info.cost))
        for (let i = 0; i < info.count; i++) {
          const x = M.buy(this.state, id);
          if (!x) break;
          r = x;
        }
      if (r && this.state.guide < M.GUIDE_DONE) {
        this.state.guide = M.GUIDE_DONE;
        this.guide();
      }
      if (!r) {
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
      if (r.kind === 'board' || r.kind === 'bracket') {
        this.sound('assets/sfx/rare-shimmer.wav', 1);
        this.layout();
        this.arrive(
          r.kind === 'bracket'
            ? `.db-bracket[data-b="${this.state.brackets}"]`
            : `.db-board[data-slot="${this.state.boards}"]`
        );
        const label =
          r.kind === 'bracket'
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
    if (a === 'pick') {
      const board = this.boards[Number(el.dataset.slot) - 1];
      return board?.bet(Number(el.dataset.seat));
    }
    // Opens bracket data-b's view.
    if (a === 'open-bracket') {
      const b = this.brackets[Number(el.dataset.b) - 1];
      if (b) {
        this.openBracket = b;
        this.layout();
      }
      return;
    }
    // The standings panel in an open bracket hides behind a burger button (remembered while the screen is open).
    if (a === 'toggle-standings') {
      this.sideOpen = !this.sideOpen;
      el.setAttribute('aria-expanded', this.sideOpen);
      this.el.stage.querySelector('.db-bk-open')?.classList.toggle('side-open', this.sideOpen);
      if (this.sideOpen) this.openBracket?.table?.update(null, null, false);
      return;
    }
    if (a === 'close-bracket') {
      const b = this.openBracket;
      this.openBracket = null;
      b?.hide();
      this.layout();
      return;
    }
    // Bets on a seat of one duel in an open bracket.
    if (a === 'bracket-pick') {
      const b = this.brackets[Number(el.dataset.b) - 1];
      return b?.betDuel(Number(el.dataset.duel), Number(el.dataset.seat));
    }
    // Opens a bracket's champion picker.
    if (a === 'champion') {
      const b = this.brackets[Number(el.dataset.b) - 1];
      return b && this.championPicker(b);
    }
    // No champion bet this time: the betting window closes within 1.5 s.
    if (a === 'skip-champion') {
      const b = this.brackets[Number(el.dataset.b) - 1];
      if (b && b.phase === 'bet' && !b.bet) {
        b.skipBet = true;
        b.left = Math.min(b.left, 1500);
        b.paintAll();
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
      a = this.el.total.getBoundingClientRect(),
      b = row.querySelector('.db-icon').getBoundingClientRect();
    const x0 = a.left - box.left + a.width / 2,
      y0 = a.top - box.top + a.height / 2,
      x1 = b.left - box.left + b.width / 2,
      y1 = b.top - box.top + b.height / 2;
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('img');
      c.className = 'db-coin';
      c.alt = '';
      c.src = assetURL('assets/ui/coins.png');
      c.style.left = x0 + 'px';
      c.style.top = y0 + 'px';
      this.el.fx.append(c);
      c.animate(
        [
          { opacity: 0, translate: '0 0', scale: 0.6 },
          {
            opacity: 1,
            translate: `${(x1 - x0) / 2}px ${Math.min(0, (y1 - y0) / 2) - 40 - Math.random() * 30}px`,
            scale: 1,
            offset: 0.45
          },
          { opacity: 0.9, translate: `${x1 - x0}px ${y1 - y0}px`, scale: 0.5 }
        ],
        { duration: 520, delay: i * 40, easing: 'ease-in-out', fill: 'backwards' }
      )
        .finished.catch(() => {})
        .finally(() => c.remove());
    }
  }
  // A board or bracket that just opened sweeps in with a gold glow.
  arrive(sel) {
    const el = this.el?.stage.querySelector(sel);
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
      r = el.getBoundingClientRect();
    return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2, w: r.width, h: r.height };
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
    const b = document.createElement('div');
    b.className = 'db-banner' + (at ? ' local' : '');
    b.textContent = text;
    if (at) this.place(b, at);
    // Banners showing at the same time stack instead of covering each other.
    const live = [...this.el.fx.querySelectorAll('.db-banner')].length;
    if (live) b.style.marginTop = live * (at ? 34 : 60) + 'px';
    this.el.fx.append(b);
    if (this.perf()) {
      setTimeout(() => b.remove(), 2200);
      return;
    } // Performance mode: the words stay, still
    b.animate(
      [
        { opacity: 0, scale: 0.6 },
        { opacity: 1, scale: 1.05, offset: 0.15 },
        { opacity: 1, scale: 1, offset: 0.8 },
        { opacity: 0, scale: 1 }
      ],
      { duration: 2200, easing: 'ease-out' }
    )
      .finished.catch(() => {})
      .finally(() => b.remove());
  }
  // Opens a <dialog class="db-modal"> with a title and body; clicks inside go to onClick(event, dialog); the X, the backdrop or Back closes it.
  modal(title, body, onClick) {
    const d = document.createElement('dialog');
    d.className = 'db-modal';
    d.innerHTML = `<header><h2>${esc(title)}</h2><button data-close aria-label="Close">✕</button></header><div class="db-modal-body">${body}</div>`;
    this.root.querySelector('.duel-bets').append(d);
    d.addEventListener('click', e => {
      if (this.skMoved) return; // a tree drag that ends outside the window is not a click
      if (e.target.closest('[data-close]') || e.target === d) {
        d.close();
        return;
      }
      onClick?.(e, d);
    });
    d.onclose = () => d.remove();
    d.showModal();
    return d;
  }
  // Settings in sections (user, 2026-11-30: "Generally organise the settings in shadowbetting better"): Gameplay, Sound, Display,
  // Language (standalone), Cloud and devices, the standalone's links, Records and Progress. Empty sections are left out.
  settingsBody() {
    const s = this.state.settings,
      st = this.state.stats,
      host = this.saveInfo?.() || null,
      fs = fsMode();
    // A settings section, left out when it has no body.
    const sec = (title, body) => (body ? `<section class="db-set-sec"><h3>${title}</h3>${body}</section>` : '');
    // A checkbox row with an optional hint under it.
    const box = (attr, on, label, hint = '') =>
      `<label class="db-set"><input type="checkbox" ${attr} ${on ? 'checked' : ''}> ${label}</label>${hint ? `<p class="db-set-hint">${hint}</p>` : ''}`;
    // One of the effects-level radios (fx: full, light or off).
    const radio = (value, label) =>
      `<label class="db-set"><input type="radio" name="fx" value="${value}" ${s.fx === value ? 'checked' : ''}> ${label}</label>`;
    // A volume slider for 'music' or 'sound' (0-100).
    const vol = k =>
      `<label class="db-set db-vol">${k === 'music' ? 'Music' : 'Sound effects'} <input type="range" min="0" max="100" step="5" value="${Number(this.audio.get(k)) || 0}" data-vol="${k}"></label>`;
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
      (IS_APP ? '' : box('data-bgpause', !s.bgRun, 'Pause when tabbed out'));
    const sound = this.audio
      ? `<div class="db-set-row db-set-vols">${vol('music')}${vol('sound')}</div>${box('data-coinsfx', !s.noCoins, 'Coin sounds')}${box('data-cheermusic', !s.noCheerMusic, 'Cheer music', 'When off, a full cheer bar no longer interrupts the music.')}${box('data-mute', this.audio.get('mute'), 'Mute all sounds')}`
      : '';
    const display =
      (fs === 'api'
        ? box('data-fullscreen', fsOn(), 'Full screen')
        : fs === 'keys'
          ? '<p class="db-set-hint">Press F11 for full screen.</p>'
          : '') +
      `<p class="db-set-label">Coin effects</p><div class="db-set-row">${radio('full', 'Full')}${radio('light', 'Light')}${radio('off', 'Off')}</div>` +
      box(
        'data-perf',
        !!s.perf,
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
          .map(t => `<p class="db-set-hint">${t}</p>`)
          .join('')
      : '';
    const links = this.links.length
      ? `<div class="db-links">${this.links.map((l, i) => (l.href ? `<a class="db-link" href="${esc(l.href)}" target="_blank" rel="noopener">${esc(l.label)}</a>` : `<button class="db-link" data-link="${i}">${esc(l.label)}</button>`)).join('')}</div>`
      : '';
    return (
      sec('Gameplay', gameplay) +
      sec('Sound', sound) +
      sec('Display', display) +
      sec('Language', language) +
      sec('Cloud and devices', this.cloudSection() + where) +
      sec('Shadow Betting', links) +
      (M.debugOn()
        ? sec(
            'Debug',
            box(
              'data-infinite',
              s.infinite,
              'Infinite money',
              this.state.debugUsed ? 'Used on this save: its earnings no longer count toward sleeves.' : ''
            )
          )
        : '') +
      sec(
        'Records',
        `<p>Bets placed: ${st.bets.toLocaleString()} · Correct calls: ${st.correct.toLocaleString()}<br>Exodia wins seen: ${st.exodia} · Champions called: ${st.champions}<br>Money earned: ${M.fmt(this.state.earned)}</p>`
      ) +
      sec('Progress', '<button data-reset class="db-reset">Reset Shadow Betting</button>')
    );
  }
  // The Settings window: Display, Sound, Gameplay, Cloud and Progress sections; one click handler reads every switch by its data- attribute.
  settings() {
    const s = this.state.settings;
    const d = this.modal('Settings', this.settingsBody(), (e, d) => {
      const r = e.target.closest('input[name="fx"]');
      if (r) {
        s.fx = r.value;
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
      const bg = e.target.closest('[data-bgpause]');
      if (bg) {
        if (bg.checked) delete s.bgRun;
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
      const fs = e.target.closest('[data-fullscreen]');
      if (fs) {
        setFullscreen(fs.checked).catch(() => {});
        setTimeout(() => {
          fs.checked = fsOn();
        }, 700);
        return;
      }
      const mute = e.target.closest('[data-mute]');
      if (mute) {
        this.audio?.set('mute', mute.checked);
        this.soundChanged();
        return;
      }
      if (this.cloud && this.cloudClick(e, d)) return;
      if (e.target.closest('[data-reset]')) {
        if (!e.target.dataset.armed) {
          e.target.dataset.armed = '1';
          e.target.textContent = 'Tap again to erase all Shadow Betting progress';
          return;
        }
        d.close();
        this.reset();
      }
    });
    // Keeps the Full screen box in step when full screen changes another way (Esc, the browser's own button).
    const syncFs = () => {
      const box = d.querySelector('[data-fullscreen]');
      if (box) box.checked = fsOn();
    };
    for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(k, syncFs);
    d.addEventListener('close', () => {
      for (const k of ['fullscreenchange', 'webkitfullscreenchange']) document.removeEventListener(k, syncFs);
    });
    // FPS Cap: applied while dragging, saved when let go; only Shadow Betting's save changes.
    d.addEventListener('input', e => {
      if (e.target.dataset?.fps !== undefined) this.setFps(e.target.value, e.target);
    });
    d.addEventListener('change', e => {
      if (e.target.dataset?.fps !== undefined) {
        this.setFps(e.target.value, e.target);
        this.save();
      }
    });
    if (this.audio)
      d.addEventListener('input', e => {
        const k = e.target.dataset?.vol;
        if (k) {
          this.audio.set(k, Number(e.target.value));
          this.soundChanged();
        }
      });
  }
  // Sets the FPS cap (steps of 10, 30 to 120; 120 is stored as no value) and updates the number next to the slider.
  setFps(value, input = null) {
    const s = this.state.settings,
      f = Math.max(30, Math.min(120, Math.round(Number(value) / 10) * 10 || 120));
    if (f === 120) delete s.fps;
    else s.fps = f;
    this.dirty = true;
    this.applyFps();
    const out = input?.parentElement?.querySelector?.('.db-fps-val');
    if (out) out.textContent = f + ' FPS';
  }
  // A volume or mute change reaches the applause loop at once (the other sounds read the level when they play).
  soundChanged() {
    const a = this.applauseEl;
    if (!a?.src) return;
    const v = this.volume();
    if (!v) {
      clearInterval(this.applauseFade);
      a.pause();
      return;
    }
    if ((this.state.cheerLeft || 0) > 0) {
      if (a.paused) this.applause(true);
      else balancedVolume(a, v, 0.85);
    }
  }
  // ---- cloud save (standalone only) ----
  cloudSection() {
    const c = this.cloud;
    if (!c) return '';
    const st = c.status();
    const when = st.updatedAt
      ? `Last cloud save: ${new Date(st.updatedAt).toLocaleString()}`
      : 'Not saved to the cloud yet';
    return `<label class="db-set"><input type="checkbox" data-cloud ${st.on ? 'checked' : ''}> Save to the cloud every minute</label>${st.on ? `<p class="db-cloud">Your code: <b class="db-cloud-code" data-no-i18n>${esc(st.code)}</b> <button class="db-link" data-cloud-copy>Copy</button><br><small>${esc(st.error || when)}</small><br><small>Keep this code: it restores your progress on any device.</small></p>` : ''}<p class="db-cloud">Restore from a code<br><input class="db-cloud-in" data-cloud-in placeholder="K7QXM-4TB9R" maxlength="11" autocomplete="off" spellcheck="false" data-no-i18n> <button class="db-link" data-cloud-load>Restore</button></p><p class="db-cloud-msg" role="status"></p>`;
  }
  // Clicks inside the Cloud save section of Settings: the on / off box and the upload / restore buttons.
  cloudClick(e, d) {
    const c = this.cloud,
      msg = d.querySelector('.db-cloud-msg');
    const box = e.target.closest('[data-cloud]');
    if (box) {
      c.setEnabled(box.checked);
      if (box.checked) {
        this.save();
        c.upload().catch(() => {});
      }
      this.reopenSettings(d);
      return true;
    }
    const copy = e.target.closest('[data-cloud-copy]');
    if (copy) {
      navigator.clipboard
        ?.writeText(c.code() || '')
        .then(() => {
          copy.textContent = 'Copied';
        })
        .catch(() => {});
      return true;
    }
    const load = e.target.closest('[data-cloud-load]');
    if (!load) return false;
    const input = d.querySelector('[data-cloud-in]'),
      found = this.cloudFound;
    // Second tap on the same code: replace this device's progress and start again from the restored save.
    if (found && found.code === c.normalize(input.value)) {
      this.noSave = true;
      clearInterval(this.saveTimer);
      c.restore(found);
      location.reload();
      return true;
    }
    this.cloudFound = null;
    load.disabled = true;
    msg.textContent = 'Looking for your save…';
    c.fetchSave(input.value)
      .then(f => {
        this.cloudFound = f;
        msg.textContent = `Found a save with ${M.fmt(f.earned)} earned. Tap Restore again to replace this device's progress.`;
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
  reopenSettings(d) {
    d.close();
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
      const d = N.popupDecision(entries, this.seenNotes(), { freshPlayer: this.freshPlayer });
      if (d === 'mark') this.markNotesSeen(entries);
      else if (d === 'show') {
        this.notesDue = true;
        this.paintBell(true);
      }
    });
  }
  // Remembers the newest note as seen and hides the bell's dot.
  markNotesSeen(entries) {
    const v = N.newest(entries);
    if (v)
      try {
        localStorage.setItem(N.NOTES_SEEN_KEY, v);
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
    const c = this.cloud;
    c.markAsked();
    this.modal(
      'Cloud save',
      '<p>Save your progress online? It uploads once a minute while you play, and a code lets you restore it on any device.</p><div class="db-links"><button class="db-link on" data-cloud-yes>Turn on</button><button class="db-link" data-close>Not now</button></div>',
      (e, d) => {
        if (!e.target.closest('[data-cloud-yes]')) return;
        c.setEnabled(true);
        this.save();
        c.upload().catch(() => {});
        d.close();
        this.settings();
      }
    );
  }
  // CPU deck stats: every finished duel on your boards and brackets, per deck, best to worst. Ranked by a smoothed
  // win rate ((wins+1)/(duels+2)) so a 1–0 deck doesn't outrank a 40–10 one; decks with no duels yet come last.
  // Built fresh each time it opens and every 10 seconds while it stays open.
  // CPU deck stats, laid out like the main game's Stats tab (the user, Discord 2026-11-27): tier tabs (Ultimate Collectors
  // apart), a search box, sortable columns and a win-rate cell shaded red to green, stronger with more duels.
  statsGroups() {
    const stats = this.state.deckStats || {},
      order = ['Opening Duel', 'Tier 1', 'Tier 2', 'Tier 3', 'Endless', 'World Championship', 'Ultimate Collectors'],
      groups = new Map();
    for (const d of this.pool) {
      const [g, w, ex] = stats[d.id + ':' + d.tier] || [0, 0, 0];
      if (!g) continue;
      const seat = this.seatOf(d),
        k = this.chars[d.id]?.ultimate_collector ? 'Ultimate Collectors' : d.label;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push({ id: d.id, name: seat.name, sprite: seat.sprite, g, w, l: g - w, ex, rate: w / g });
    }
    return order.filter(k => groups.has(k)).map(k => [k, groups.get(k)]);
  }
  // HTML of the Deck stats table: a tier picker, a search box and sortable columns of the duels recorded so far.
  deckStatsHTML() {
    const groups = this.statsGroups();
    if (!groups.length) return '<p class="db-empty">No CPU duels recorded yet.</p>';
    const pick = groups.find(([k]) => k === this.statsTier) || groups.find(([k]) => k === 'Tier 1') || groups[0];
    this.statsTier = pick[0];
    const sort = this.statsSort || { k: 'g', dir: -1 },
      rows = pick[1]
        .slice()
        .sort(
          (a, b) => (sort.k === 'name' ? a.name.localeCompare(b.name) : a[sort.k] - b[sort.k]) * sort.dir || b.g - a.g
        );
    // A row's background: red to green by win rate, stronger as more duels are recorded.
    const shade = r =>
      `background:hsla(${Math.round(r.rate * 120)},55%,42%,${(Math.min(1, r.g / 10) * 0.35 + 0.06).toFixed(2)})`;
    // A sortable column heading; ▼ or ▲ marks the sorted column.
    const head = (k, label) =>
      `<th scope="col"><button data-ssort="${k}" class="${sort.k === k ? 'on' : ''}">${label}${sort.k === k ? (sort.dir < 0 ? ' ▼' : ' ▲') : ''}</button></th>`;
    const tabs = `<div class="db-stats-tabs" role="tablist">${groups.map(([k]) => `<button role="tab" data-stier="${esc(k)}" aria-selected="${k === pick[0]}" class="${k === pick[0] ? 'on' : ''}">${esc(k === 'Opening Duel' ? 'Opening duel' : k)}</button>`).join('')}</div>`;
    const q = (this.statsQuery || '').toLowerCase();
    return `${tabs}<input class="db-stats-search" type="search" placeholder="Search CPUs" value="${esc(this.statsQuery || '')}" data-squery><div class="db-stats-table-wrap"><table class="db-stats"><thead><tr>${head('name', 'CPU')}${head('g', 'Duels')}${head('w', 'Wins')}${head('l', 'Losses')}${head('rate', 'Win rate')}</tr></thead><tbody>${rows
      .map(
        r =>
          `<tr data-name="${esc(r.name.toLowerCase())}" ${q && !r.name.toLowerCase().includes(q) ? 'hidden' : ''}><th scope="row"><span class="db-stats-name"><img loading="lazy" alt="" src="${assetURL('assets/' + r.sprite)}">${esc(r.name)}</span></th><td>${r.g}</td><td>${r.w}</td><td>${r.l}</td><td class="db-stats-rate" style="${shade(r)}">${Math.round(r.rate * 100)}%</td></tr>`
      )
      .join('')}</tbody></table></div>`;
  }
  // The Deck stats window; repaints keep the scroll position and the search box focus.
  deckStats() {
    const paint = () => {
      const wrap = d.querySelector('.db-stats-wrap'),
        body = d.querySelector('.db-modal-body'),
        top = body.scrollTop,
        focus = document.activeElement?.matches?.('[data-squery]');
      wrap.innerHTML = this.deckStatsHTML();
      body.scrollTop = top;
      if (focus) {
        const i = wrap.querySelector('[data-squery]');
        i.focus();
        i.setSelectionRange(i.value.length, i.value.length);
      }
    };
    const d = this.modal('CPU deck stats', `<div class="db-stats-wrap">${this.deckStatsHTML()}</div>`, e => {
      const t = e.target.closest('[data-stier]');
      if (t) {
        this.statsTier = t.dataset.stier;
        paint();
        return;
      }
      const s = e.target.closest('[data-ssort]');
      if (s) {
        const k = s.dataset.ssort,
          cur = this.statsSort || { k: 'g', dir: -1 };
        this.statsSort = { k, dir: cur.k === k ? -cur.dir : k === 'name' ? 1 : -1 };
        paint();
      }
    });
    d.classList.add('db-stats-modal');
    d.addEventListener('input', e => {
      if (!e.target.matches('[data-squery]')) return;
      this.statsQuery = e.target.value;
      const q = e.target.value.toLowerCase();
      for (const tr of d.querySelectorAll('.db-stats tbody tr')) tr.hidden = !!q && !tr.dataset.name.includes(q);
    });
    const timer = setInterval(() => {
      if (!d.open || !this.el) {
        clearInterval(timer);
        return;
      }
      paint();
    }, 10000);
    d.addEventListener('close', () => clearInterval(timer));
  }
  // Reset Shadow Betting: throws away every board and starts from a fresh state, keeping the Infinite money debug switch.
  reset() {
    for (const b of this.boards) b.destroy();
    for (const b of this.brackets) b.destroy();
    this.boards = [];
    this.brackets = [];
    this.openBracket = null;
    const inf = this.state.settings.infinite;
    this.state = M.newState();
    this.state.settings.infinite = inf;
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
  championPicker(b) {
    if (b.phase !== 'bet' || b.bet) return;
    const stake = M.championStake(this.state, b.index),
      pay = M.championPayout(this.state, b.index);
    this.modal(
      `${M.bracketName(b.index)} · Who takes it?`,
      `<p>Bet ${M.fmt(stake)} · the CPU with the most wins after ${M.BRACKET_ROUNDS} rounds pays ${M.fmt(pay)}.</p><div class="db-roster">${b.roster
        .map((d, i) => {
          const s = this.seatOf(d);
          return `<button data-pick="${i}" ${M.canAfford(this.state, stake) ? '' : 'disabled'}><img loading="lazy" alt="" src="${assetURL('assets/' + s.sprite)}"><span>${esc(s.name)}</span>${this.tierChip(s.label)}</button>`;
        })
        .join('')}</div>`,
      (e, d) => {
        const p = e.target.closest('[data-pick]');
        if (!p) return;
        if (b.betChampion(Number(p.dataset.pick))) d.close();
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
  settleDestiny({ winner, record: p } = {}) {
    const s = this.state;
    if (!p || !(p.stake >= 0) || ![0, 1, 2].includes(winner)) return;
    if (!s.settings.infinite) s.coins = Math.max(0, s.coins - p.stake);
    s.destiny = p.k;
    s.destinyPlayed = (s.destinyPlayed || 0) + 1;
    const won = winner === 0,
      joins = won && p.chosen != null && M.rosterWin(s, p.pickTier, p.chosen);
    let html, cls;
    if (winner > 1) {
      if (!s.settings.infinite) s.coins += p.stake;
      html = 'No winner · your bet comes back';
      cls = '';
    } else if (won) {
      const pay = p.stake * M.DESTINY_PAYOUT;
      M.earn(s, pay);
      s.stats.destinyWins = (s.stats.destinyWins || 0) + 1;
      html = `Destiny! ${M.fmt(pay)} coins${joins ? ` · ${p.names?.[0] || ''} joins your roster` : ''}`;
      cls = 'good';
      this.boardSound('assets/sfx/perfect-chime.wav', 1);
    } else {
      html = `${p.names?.[1] || 'The opponent'} wins · fate said no`;
      cls = 'bad';
      this.boardSound('assets/sfx/negation.wav', 0.8);
    }
    if (!won) s.destiny = M.destinyMilestone(p.k - 1) || M.DESTINY_FIRST - 1;
    else s.destiny = Math.max(s.destiny || 0, M.destinyMilestone(Math.floor(Math.log10(Math.max(1, s.coins)) + 1e-9)));
    this.dirty = true;
    this.save();
    this.paintTotal(true);
    this.refreshShop();
    this.paintDestiny();
    this.destinyNote = { html, cls };
    this.modal('Destiny Duel', `<div class="db-result ${cls}"><b>${esc(html)}</b></div>`);
  }
  // Back button / Escape: closes the top window, then an opened bracket, else leaves (the standalone has nowhere to go back to).
  back() {
    const d = [...this.root.querySelectorAll('.db-modal[open]')].pop();
    /* the top one: a sleeve picker over a character page */ if (d) {
      d.close();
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
    for (const b of this.boards) b.refund();
    for (const b of this.brackets) b.refund();
    this.save();
    clearTimeout(this.timer);
    clearInterval(this.saveTimer);
    for (const b of this.boards) b.destroy();
    for (const b of this.brackets) b.destroy();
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
    for (const v of this.voices || []) v.pause();
    this.el = null;
  }
}

// One replayed duel. el = the board's DOM (null while nobody is looking).
// Cheat icons (user, 2026-11-28): on a duel you bet on, each new turn may pop up Fire (500 damage to the opponent), a Cross
// (+500 LP) or, rarer, a Hand (draw 1). Tapped, the duel is recorded again from the same seed with the cheat at the start of
// your duelist's next Standby Phase, and the board carries on with that version (identical until then).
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
// The two icons (a megaphone and a heart) that float up from a cheer tap.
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
  ].map(p => [Number(p.match(/summon-(\d+)/)[1]), p])
);
const CHEAT_LIFE = 4000; // ms an icon stays up
// One duel being played back on a BoardView: it follows the recorded timeline tl (schedule, frames, events) by game time and collects the money earned during it.
class Replay {
  // level and slot decide the payout tier and the board; pick is the seat bet on (null: not bet on); start skips into the timeline; quiet turns cheats off.
  constructor(game, tl, { level, slot, pick = null, start = 0, quiet = false }) {
    Object.assign(this, { game, tl, level, slot, pick, quiet });
    this.turnN = 0;
    this.cheats = [];
    this.sched = M.schedule(tl);
    this.t = start;
    this.i = 0;
    this.pending = 0;
    this.earned = 0;
    this.seats = tl.seats.map(s => game.seatOf(s));
    // Joining part-way (a bracket opened mid-round): what already happened pays at once.
    if (start > 0) {
      let lump = 0;
      while (this.i < tl.frames.length && this.sched.at[this.i] <= start) {
        lump += M.eventIncome(game.state, tl.frames[this.i][0], level);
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
    const s = this.game.state;
    let shown = null,
      events = [];
    while (this.i < this.tl.frames.length && this.sched.at[this.i] <= this.t) {
      const f = this.tl.frames[this.i++];
      events.push(...f[0]);
      if (f[1]) shown = f[1];
      for (const e of f[0]) {
        if (e[0] === 't') {
          this.turnN++;
          this.phaseN = 0;
        } else if (e[0] === 'p') {
          this.phaseN = e[1];
          if (view) this.maybeCheat(view, this.exodiaAt != null && this.t >= this.exodiaAt ? 'exodia' : null);
        }
      }
      if (!this.quiet) {
        const v = M.eventIncome(s, f[0], this.level);
        this.pending += v;
        this.earned += v;
      }
    }
    if (view && (shown || events.length)) view.frame(shown, events, this);
    if (this.pending > 0 && (this.game.clock - (this.paidAt || 0) > 350 || this.done)) {
      this.paidAt = this.game.clock;
      const v = this.pending;
      this.pending = 0;
      this.game.gain(v, { from: view?.root || anchor, size: 'small' });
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
    const g = this.game,
      old = this.tl;
    if (!old || old.cheat || this.done || g.supply.fitsCtx(old, ctx)) return false;
    this.hold = g.clock || 1;
    g.supply
      .rerecord(old, ctx)
      .then(tl => {
        this.hold = 0;
        if (this.done || this.tl !== old) return;
        tl.seed = old.seed;
        this.swap(tl);
        onSwap();
      })
      .catch(() => {
        this.hold = 0;
      });
    return true;
  }
  // Replaces the timeline with another recording of the same duel (Fair Fight), resetting the replay's progress counters.
  swap(tl) {
    this.tl = tl;
    this.sched = M.schedule(tl);
    this.i = 0;
    this.turnN = 0;
    this.phaseN = 0;
    this.cheats = [];
    this.cheatTl = null;
    while (this.i < tl.frames.length && this.sched.at[this.i] < this.t) {
      for (const e of tl.frames[this.i][0]) {
        if (e[0] === 't') {
          this.turnN++;
          this.phaseN = 0;
        } else if (e[0] === 'p') this.phaseN = e[1];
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
    const b = document.createElement('button');
    b.className = 'db-cheat ' + kind;
    b.dataset.db = 'cheat';
    b.dataset.kind = kind;
    {
      const n = M.cheatAmount(this.game.state, kind);
      b.title =
        M.CHEATS[kind].label +
        ': ' +
        (kind === 'fire'
          ? n + ' damage'
          : kind === 'heal'
            ? '+' + n + ' LP'
            : kind === 'draw'
              ? '+' + n + (n > 1 ? ' cards' : ' card')
              : M.CHEATS[kind].text);
    }
    b.innerHTML = CHEAT_ICONS[kind];
    b.style.left = 15 + Math.random() * 60 + '%';
    b.style.top = 20 + Math.random() * 50 + '%';
    b.replay = this;
    b.view = view;
    (view.field || view.root).append(b);
    if (this.game.cheatTip(kind, this, b)) return; // first time: a tip, and the board waits until it is closed
    const every = M.autoCheatEvery(this.game.state);
    this.game.cheatsShown = (this.game.cheatsShown || 0) + 1; // Sleight of Hand
    if (every && this.game.cheatsShown % every === 0) {
      b.classList.add('auto');
      setTimeout(() => {
        if (b.isConnected) this.game.useCheat(b);
      }, 700);
    }
    setTimeout(() => b.remove(), CHEAT_LIFE);
  }
  // A tapped cheat: record the duel again with every cheat so far; switch over if the board has not passed the point yet.
  // The board waits (about half a second) while the duel is recorded again, so the cheat lands at the next phase change.
  // Its LP change shows as a normal damage/heal number; a draw shows as a normal draw.
  cheat(kind, view) {
    const c = {
      kind,
      turn: this.turnN,
      phase: this.phaseN || 0,
      p: this.pick,
      amt: M.cheatAmount(this.game.state, kind)
    };
    this.cheats.push(c);
    const old = this.tl;
    this.hold = this.game.clock || 1;
    this.game.supply
      .recordCheat(old, this.cheats.map(M.cheatScript).join(String.fromCharCode(10)))
      .then(tl => {
        this.hold = 0;
        if (this.done || this.tl !== old) return;
        const same =
          tl.frames.length >= this.i &&
          tl.frames.slice(0, this.i).every((f, k) => JSON.stringify(f[0]) === JSON.stringify(old.frames[k][0]));
        if (!same) {
          this.cheats.pop();
          view?.toast?.('Too late!');
          return;
        }
        tl.seed = old.seed;
        this.tl = tl;
        this.sched = M.schedule(tl);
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
// The screen of a Destiny Duel the player plays: hand, prompt bar and card menus over the Destiny board; the rules come from idle-bets-play.js.
class PlayScreen {
  // view is the Destiny board's BoardView, raw and seed describe the recorded duel to replay live.
  constructor(game, dd, { view, raw, seed }) {
    Object.assign(this, { game, dd, view, raw, seed });
    this.sel = new Set();
    this.dead = false;
    const stage = dd.stage;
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
    const [{ MobileDuel }, P] = await Promise.all([import('./duel.js'), import('./idle-bets-play.js')]);
    if (this.dead) return;
    this.P = P;
    const engine = await new MobileDuel(this.game.supply.cards).init();
    if (this.dead) {
      engine.destroy();
      return;
    }
    this.engine = engine;
    // The recorded deck list of seat s (keyed 'id:tier').
    const deck = s => this.game.deckList[s.id + ':' + s.tier],
      mods = this.game.supply.modsFor(this.raw) || {};
    this.play = new P.PlayDuel(engine, {
      decks: this.raw.map(deck),
      seed: this.seed,
      lp: mods.lp || [8000, 8000],
      passives: mods.passives || ''
    });
    this.flush();
    this.pump();
  }
  // The engine's news onto the board: the same rows and events a recorded duel has.
  flush() {
    const { boardRow, frameEvents } = this.P,
      s = this.play.state,
      ev = frameEvents(this.engine, this.engine.visuals.splice(0)),
      board = [boardRow(0, s), boardRow(1, s)],
      key = JSON.stringify(board),
      changed = key !== this.key;
    this.key = key;
    if (ev.length || changed) this.view.frame(changed ? board : null, ev, null);
    this.moved = ev.length > 0 || changed;
    this.paintOwn(s);
  }
  // Your own face-down cards show their art (dimmed), like in the real game.
  paintOwn(s) {
    const v = this.view.sides[0],
      me = s.players[0];
    me.monsters.forEach((c, i) => {
      const z = v.mz[i];
      if (!z) return;
      const down = !!c && !(c.position & 5);
      if (down) this.view.card(z, c.code);
      z.classList.toggle('mine-set', down);
    });
    me.spells.slice(0, 6).forEach((c, i) => {
      const z = i < 5 ? v.st[i] : v.field;
      if (!z) return;
      const down = !!c && !(c.position & 5);
      if (down) this.view.card(z, c.code);
      z.classList.toggle('mine-set', down);
    });
  }
  // Next: answer the player's automatic prompts, wait for the player, or let the CPU move (slower after something visible).
  pump() {
    clearTimeout(this.timer);
    if (this.dead || !this.play) return;
    for (let n = 0; n < 50 && this.play.autoMine(); n++) this.flush();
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
      s = this.play.state;
    this.ui = ui;
    this.paintHand(s);
    this.paintMarks();
    const head = `<b>${esc(ui.title)}</b>${ui.text ? `<span>${esc(ui.text)}</span>` : ''}`;
    if (ui.kind === 'select') {
      const sel = ui.select,
        valid = this.play.selectValid([...this.sel]);
      this.bar.innerHTML = `${head}<div class="db-pl-pick">${sel.cards.map((c, i) => `<button data-pl-pick="${i}" class="${this.sel.has(i) ? 'on' : ''}"><img alt="" src="${esc(c.code ? cardSrc(c.code) : assetURL(CARD_BACK))}"><span data-no-i18n>${esc(c.code ? this.play.name(c.code) : '')}</span><small>${esc((c.controller ? 'Opponent · ' : '') + (PLACE_NAMES[c.location] || ''))}${sel.sum ? ` · ${c.amount & 65535}` : ''}</small></button>`).join('')}</div><div class="db-pl-btns"><button data-pl-ok class="go" ${valid ? '' : 'disabled'}>Confirm</button>${sel.cancel ? '<button data-pl-cancel>Cancel</button>' : ''}</div>`;
      return;
    }
    if (ui.kind === 'announce') {
      this.bar.innerHTML = `${head}<input class="db-pl-find" data-pl-find placeholder="Card name" autocomplete="off" data-no-i18n><div class="db-pl-btns db-pl-found"></div>`;
      this.findList('');
      return;
    }
    this.bar.innerHTML = `${head}<div class="db-pl-btns">${ui.buttons.map((b, i) => `<button data-pl-btn="${i}" class="${/^(Yes|Battle Phase|Main Phase 2|Confirm)$/.test(b.label) ? 'go' : ''}">${b.code ? `<img alt="" src="${esc(cardSrc(b.code))}">` : ''}<span>${esc(b.label)}</span>${b.detail ? `<small>${esc(b.detail)}</small>` : ''}</button>`).join('')}</div>`;
  }
  // Search box of long card lists: shows the first 24 labels that contain the text.
  findList(q) {
    const box = this.bar.querySelector('.db-pl-found');
    if (!box || !this.ui) return;
    const f = q.trim().toLowerCase();
    this.found = this.ui.buttons.filter(b => !f || b.label.toLowerCase().includes(f)).slice(0, 24);
    box.innerHTML = this.found
      .map((b, i) => `<button data-pl-found="${i}" data-no-i18n>${esc(b.label)}</button>`)
      .join('');
  }
  // Draws the player's hand; usable cards glow and picked ones are marked.
  paintHand(s) {
    const usable = this.play.usable(),
      sel = this.ui?.kind === 'select' ? this.ui.select.cards : [];
    this.hand.innerHTML = s.players[0].hand
      .map((c, i) => {
        if (!c) return '';
        const me = { controller: 0, location: 2, sequence: i },
          can = usable.some(u => this.P.sameCard(u, me)),
          k = sel.findIndex(x => this.P.sameCard(x, me));
        return `<button data-hand="${i}" class="${can ? 'can' : ''}${k >= 0 ? ' pick' : ''}${k >= 0 && this.sel.has(k) ? ' picked' : ''}"><img alt="" src="${esc(cardSrc(c.code))}"></button>`;
      })
      .join('');
  }
  // The board zone element for a card (controller + EDOPro location and sequence), or null.
  zoneOf(c) {
    const v = this.view.sides[c.controller];
    if (!v) return null;
    if (c.location === 4) return v.mz[c.sequence];
    if (c.location === 8) return c.sequence < 5 ? v.st[c.sequence] : c.sequence === 5 ? v.field : null;
    if (c.location === 16) return v.grave;
    if (c.location === 64) return v.extra;
    return null;
  }
  // Marks the zones holding usable cards (can) and selected ones (pick).
  paintMarks() {
    for (const z of this.view.root.querySelectorAll('.z.can,.z.pick')) z.classList.remove('can', 'pick', 'picked');
    if (!this.ui) return;
    for (const c of this.play.usable()) this.zoneOf(c)?.classList.add('can');
    if (this.ui.kind === 'select')
      this.ui.select.cards.forEach((c, i) => {
        const z = this.zoneOf(c);
        if (z) {
          z.classList.add('pick');
          z.classList.toggle('picked', this.sel.has(i));
        }
      });
  }
  // The other direction: the card (controller, location, sequence) shown in a board zone element.
  cardAt(z) {
    const p = z.classList.contains('p1') ? 1 : 0,
      s = this.play.state.players[p];
    const m = [...z.classList].map(c => /^([ms])(\d)$/.exec(c)).find(Boolean);
    if (z.classList.contains('mz') && m)
      return { controller: p, location: 4, sequence: +m[2], card: s.monsters[+m[2]] };
    if (z.classList.contains('field')) return { controller: p, location: 8, sequence: 5, card: s.spells[5] };
    if (z.classList.contains('st') && m) return { controller: p, location: 8, sequence: +m[2], card: s.spells[+m[2]] };
    if (z.classList.contains('grave')) return { controller: p, location: 16, list: s.grave.filter(Boolean) };
    if (z.classList.contains('extra') && p === 0)
      return { controller: 0, location: 64, list: this.engine.query(0, 64).filter(Boolean) };
    return null;
  }
  // Every tap in the duel stage: prompt buttons, hand cards, zone cards and menu actions.
  tap(e) {
    if (!this.play || this.dead) return;
    const t = e.target;
    const btn = t.closest('[data-pl-btn]');
    if (btn) {
      const b = this.ui?.buttons[Number(btn.dataset.plBtn)];
      if (b) this.answer(b.response);
      return;
    }
    const fd = t.closest('[data-pl-found]');
    if (fd) {
      const b = this.found?.[Number(fd.dataset.plFound)];
      if (b) this.answer(b.response);
      return;
    }
    const pk = t.closest('[data-pl-pick]');
    if (pk) {
      this.toggle(Number(pk.dataset.plPick));
      return;
    }
    if (t.closest('[data-pl-ok]')) {
      const idx = [...this.sel];
      if (this.play.selectValid(idx)) this.answer(this.play.selectResponse(idx));
      return;
    }
    if (t.closest('[data-pl-cancel]')) {
      this.answer(this.play.cancelResponse());
      return;
    }
    const act = t.closest('[data-pl-act]');
    if (act) {
      const a = this.menuActs?.[Number(act.dataset.plAct)];
      if (a) this.answer(a.response);
      return;
    }
    if (t.closest('[data-pl-close]') || t.classList.contains('db-pl-menu')) {
      this.closeMenu();
      return;
    }
    const h = t.closest('[data-hand]');
    if (h) {
      const i = Number(h.dataset.hand);
      this.cardTap({ controller: 0, location: 2, sequence: i, card: this.play.state.players[0].hand[i] });
      return;
    }
    const z = t.closest('.db-board .z');
    if (z) {
      const c = this.cardAt(z);
      if (c) this.cardTap(c);
    }
  }
  // Picks or unpicks the i-th card of a selection prompt; a prompt for exactly one card is answered by the tap itself (except tributes).
  toggle(i) {
    const ui = this.ui;
    if (ui?.kind !== 'select') return;
    const m = this.play.pending;
    // One card to pick: the tap is the answer.
    if (!ui.select.sum && m.min === 1 && m.max === 1 && m.type !== this.P.M.SELECT_TRIBUTE) {
      this.answer(this.play.selectResponse([i]));
      return;
    }
    if (this.sel.has(i)) this.sel.delete(i);
    else this.sel.add(i);
    this.paint();
  }
  // A card was tapped: picks it when a selection is open, else opens its menu of usable actions.
  cardTap(c) {
    if (this.ui?.kind === 'select') {
      const k = this.ui.select.cards.findIndex(x => this.P.sameCard(x, c));
      if (k >= 0) {
        this.toggle(k);
        return;
      }
    }
    if (c.list) {
      this.menu(
        c.location === 16 ? (c.controller ? 'Opponent’s Graveyard' : 'Your Graveyard') : 'Extra Deck',
        c.list.length
          ? `<div class="db-pl-list">${c.list.map(x => `<img alt="" src="${esc(cardSrc(x.code))}" title="${esc(this.play.name(x.code))}">`).join('')}</div>`
          : `<p>${esc('Empty.')}</p>`,
        []
      );
      return;
    }
    const card = c.card;
    if (!card) return;
    const hidden = c.controller === 1 && (c.location === 2 || !(card.position & 5));
    if (hidden) {
      this.menu('Face-down card', '', []);
      return;
    }
    this.menu(this.play.name(card.code), this.cardInfo(card), this.play.actionsFor(c), card.code);
  }
  // HTML of a card's stats line and effect text for its menu.
  cardInfo(card) {
    const d = this.game.cards.get(card.code) || {},
      mon = /Monster/.test(d.type || '') || card.location === 4;
    const stats = mon
      ? `<p class="db-pl-stats">${d.level ? `Level ${d.level} · ` : ''}${esc([d.attribute, d.race].filter(Boolean).join(' · '))}<br><b>ATK ${statText(card.location === 4 ? card.attack : (d.atk ?? '?'))} / DEF ${statText(card.location === 4 ? card.defense : (d.defense ?? '?'))}</b></p>`
      : `<p class="db-pl-stats">${esc(d.type || '')}</p>`;
    return `${stats}<p class="db-pl-text" data-no-i18n>${esc(d.desc || '')}</p>`;
  }
  // Shows the card menu (picture, text, action buttons).
  menu(title, html, acts, code = 0) {
    this.closeMenu();
    this.menuActs = acts;
    const el = document.createElement('div');
    el.className = 'db-pl-menu';
    el.innerHTML = `<div class="db-pl-card">${code ? `<img alt="" src="${esc(cardFull(code))}">` : ''}<div><h3 data-no-i18n>${esc(title)}</h3>${html}<div class="db-pl-btns">${acts.map((a, i) => `<button data-pl-act="${i}" class="go"><span>${esc(a.label)}</span>${a.detail ? `<small>${esc(a.detail)}</small>` : ''}</button>`).join('')}<button data-pl-close>Close</button></div></div></div>`;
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
  constructor(game, k) {
    Object.assign(this, { game, k });
    const s = game.state;
    // Marked open until it ends: a duel that never finishes (reload, closed app, failed recording) opens again, bet refunded.
    s.destinyOpen = { k, prev: s.destiny || 0, stake: 0 };
    s.destiny = k;
    game.dirty = true;
    game.save();
    this.t = 0;
    this.phase = 'load';
    this.auto = M.destinyAuto(s); // Auto-play Destiny Duels (Settings › Gameplay): the CPU plays your duelist too (autoPlay)
    for (const d of game.root.querySelectorAll('dialog[open]')) d.close();
    game.hideTip?.();
    this.el = document.createElement('div');
    this.el.className = 'db-destiny';
    this.el.innerHTML = `<div class="db-dd-title"><b>Destiny Duel</b></div><div class="db-dd-stage"><div class="db-dd-wait"><span class="db-spinner"></span></div></div>`;
    game.root.querySelector('.duel-bets').append(this.el);
    this.stage = this.el.querySelector('.db-dd-stage');
    game.boardSound(DESTINY_SOUND, 1);
    // No Skip in Destiny Duels (user, 2026-11-30: "remove the skip button from destiny duels").
    // The first four Destiny Duels: choose a duelist of the next roster tier; your bet rides on them (user, 2026-11-27).
    this.pickTier = M.rosterPickTier(s);
    if (this.pickTier) {
      this.phase = 'choose';
      this.paintChoose();
      return;
    }
    // Always two duelists of the same tier (user, 2026-11-26), recorded at the front of the queue.
    const sup = game.supply;
    let pair = null;
    for (let i = 0; i < 30 && !pair; i++) {
      const a = sup.randomSeat(),
        same = sup.pool.filter(d => d.label === a.label && game.who(d.id) !== game.who(a.id));
      if (same.length) pair = [a, game.pickFrom(same)];
    }
    (pair ? sup.record(pair, true) : sup.take())
      .then(tl => {
        if (this.dead) {
          sup.release(tl);
          return;
        }
        this.tl = tl;
        this.phase = 'intro';
        this.paintIntro();
      })
      .catch(() => this.close());
  }
  // The duelist picking window of the first Destiny Duels (one duelist of the next roster tier joins the roster if the duel is won).
  paintChoose() {
    const g = this.game,
      t = this.pickTier,
      short = M.ROSTER_SHORT[t],
      ids = [...new Set(g.pool.filter(p => p.label === t).map(p => g.who(p.id)))].sort((a, b) =>
        g.charView(a).name.localeCompare(g.charView(b).name)
      );
    this.stage.innerHTML = `<div class="db-dd-choose"><p class="db-dd-hint">Choose your ${short} duelist</p><p>${esc(this.auto ? `The CPU duels as them, with all ${M.fmt(Math.floor(g.state.coins))} coins you hold riding on it.` : `You duel as them, with all ${M.fmt(Math.floor(g.state.coins))} coins you hold riding on it.`)}</p><p>${esc('Win and you get 5× back and they join your roster (Characters tab), where you can upgrade them.')}</p><div class="db-roster-grid">${ids
      .map(id => {
        const v = g.charView(id);
        return `<button class="db-char" data-dd="choose" data-id="${id}"><img loading="lazy" alt="" src="${esc(assetURL('assets/' + v.sprite))}"><span>${esc(v.name)}</span></button>`;
      })
      .join('')}</div></div>`;
    // Taps while mashing the cheer bar must not pick a duelist (user, 2026-11-29): the portraits take taps only once shown.
    this.chooseAt = performance.now() + 1100;
    const grid = this.stage.querySelector('.db-roster-grid');
    grid?.classList.add('wait');
    setTimeout(() => grid?.classList.remove('wait'), 1100);
    this.el.onclick = e => {
      const b = e.target.closest('[data-dd="choose"]');
      if (!b || this.phase !== 'choose' || performance.now() < this.chooseAt) return;
      this.chosen = Number(b.dataset.id);
      this.phase = 'load';
      g.state.destinyTut = true;
      b.classList.add('picked');
      b.closest('.db-roster-grid')?.classList.add('locked'); // the pick is final: the others go dim and can't be tapped

      const sup = g.supply,
        mine = g.deckFor(this.chosen, t),
        foes = g.pool.filter(p => p.label === t && g.who(p.id) !== g.who(this.chosen));
      this.stage.innerHTML = '<div class="db-dd-wait"><span class="db-spinner"></span></div>';
      sup
        .record([mine, g.pickFrom(foes)], true)
        .then(tl => {
          if (this.dead) {
            sup.release(tl);
            return;
          }
          this.tl = tl;
          this.phase = 'intro';
          this.t = 0;
          this.paintIntro();
        })
        .catch(() => this.close());
    };
  }
  // Intro: the two duelists; with a chosen duelist the bet is placed at once, else tap one after DESTINY_INTRO.
  paintIntro() {
    const g = this.game,
      seats = this.tl.seats.map(x => g.seatOf(x));
    this.seats = seats;
    if (this.chosen != null) {
      // your chosen duelist: the bet rides on them by itself
      // Shown already selected (user, 2026-11-29): the duelist you chose carries the bet; no tap needed.
      this.stage.innerHTML = `<div class="db-dd-intro"><div class="db-dd-side p0 chosen" aria-label="Your pick: ${esc(seats[0].name)}"><i class="db-dd-pickmark">YOUR PICK</i><img alt="" src="${esc(assetURL('assets/' + (seats[0].sprite || '')))}"><b>${esc(seats[0].name)}</b>${g.tierChip(seats[0].label)}</div><div class="db-dd-vs">VS</div><div class="db-dd-side p1"><img alt="" src="${esc(assetURL('assets/' + (seats[1].sprite || '')))}"><b>${esc(seats[1].name)}</b>${g.tierChip(seats[1].label)}</div></div><div class="db-dd-bet"><p>${esc(`All in on ${seats[0].name}: ${M.fmt(Math.floor(g.state.coins))} coins.`)}</p><p>${esc(`A win pays ${M.fmt(Math.floor(g.state.coins) * M.DESTINY_PAYOUT)} and ${seats[0].name} joins your roster.`)}</p></div>`;
      this.el.onclick = null;
      return;
    }
    const tut = g.state.destinyTut
      ? ''
      : `<div class="db-dd-tut"><b>What is this?</b><p>${this.auto ? 'Everything stops for one duel: you bet all the coins you hold on one of the two duelists, and the CPU plays the duel for you.' : 'Everything stops for one duel: you bet all the coins you hold on one of the two duelists, then you duel as them.'}</p><p>Win and you get 5× your bet back. Lose and it is gone. Upgrades and items do not change this payout.</p><button class="db-dd-ok" data-dd="ok">Got it</button></div>`;
    this.stage.innerHTML = `<div class="db-dd-intro"><div class="db-dd-side p0" data-dd="pick" data-seat="0" role="button" tabindex="0" aria-label="Bet on ${esc(seats[0].name)}"><img alt="" src="${esc(assetURL('assets/' + (seats[0].sprite || '')))}"><b>${esc(seats[0].name)}</b>${g.tierChip ? g.tierChip(seats[0].label) : ''}</div><div class="db-dd-vs">VS</div><div class="db-dd-side p1" data-dd="pick" data-seat="1" role="button" tabindex="0" aria-label="Bet on ${esc(seats[1].name)}"><img alt="" src="${esc(assetURL('assets/' + (seats[1].sprite || '')))}"><b>${esc(seats[1].name)}</b>${g.tierChip ? g.tierChip(seats[1].label) : ''}</div></div>
   <div class="db-dd-bet ${tut ? 'held' : ''}"><p>${esc(`All in: ${M.fmt(Math.floor(g.state.coins))} coins · a right call pays ${M.fmt(Math.floor(g.state.coins) * M.DESTINY_PAYOUT)}`)}</p><p class="db-dd-hint">${this.auto ? 'Tap the duelist you want to bet on. The CPU plays the duel.' : 'Tap the duelist you want to play.'}</p></div>${tut}`;
    this.el.onclick = e => {
      const b = e.target.closest('[data-dd]');
      if (!b) return;
      if (b.dataset.dd === 'ok') {
        g.state.destinyTut = true;
        g.dirty = true;
        this.el.querySelector('.db-dd-tut')?.remove();
        this.el.querySelector('.db-dd-bet')?.classList.remove('held');
        return;
      }
      if (
        b.dataset.dd === 'pick' &&
        this.phase === 'intro' &&
        this.t >= DESTINY_INTRO &&
        !this.el.querySelector('.db-dd-tut')
      )
        this.bet(Number(b.dataset.seat));
    };
  }
  // Places the all-in bet: takes every coin as stake, then auto-plays, hands over to the game's Free Duel screen, or starts the live PlayScreen.
  bet(seat) {
    const g = this.game,
      s = g.state;
    this.stake = Math.floor(s.coins);
    if (!s.settings.infinite) s.coins -= this.stake;
    if (s.destinyOpen) s.destinyOpen.stake = this.stake;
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
        names = raw.map(x => g.seatOf(x).name),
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
          characters: raw.map(x => Number(x.id)),
          decks: raw.map(x => g.deckList[x.id + ':' + x.tier]),
          passives: mods.passives || '',
          lp: mods.lp || [8000, 8000],
          record,
          perf: !!g.perf?.(),
          fps: g.fps?.() || 120
        })
      );
      return;
    } // perf, fps: Performance mode and the FPS Cap in the Free Duel screen too (mobile.js)
    this.stage.innerHTML = '<div class="db-grid n1 db-dd-grid"></div>';
    // You play your duelist (always the bottom side); the opponent is the CPU.
    const seats = this.tl.seats.map(x => g.seatOf(x));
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
    const g = this.game,
      raw = [this.tl.seats[seat], this.tl.seats[1 - seat]];
    this.el.classList.add('auto');
    this.stage.innerHTML = '<div class="db-dd-wait"><span class="db-spinner"></span></div>';
    const rec =
      seat === 0
        ? Promise.resolve(this.tl)
        : g.supply.record(
            raw.map(x => ({ id: x.id, tier: x.tier, key: x.id + ':' + x.tier })),
            true,
            () => !this.dead,
            { seed: this.tl.seed }
          );
    // Recording failed: the duel already recorded for this Destiny Duel, with the bet on the seat you picked.
    return rec.then(
      tl => this.autoShow(tl, 0),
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
    const g = this.game;
    this.screen?.destroy();
    this.screen = null;
    this.el.classList.remove('playing');
    this.playSeats = null;
    this.pick = this.seat ?? 0; // the recording keeps its seat order: the bet stays on the seat you picked
    const tl = this.tl;
    this.replay = new Replay(g, tl, { level: 1, slot: 1, pick: this.pick, quiet: true });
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
    if (this.phase === 'intro' && this.chosen != null)
      this.bet(0); /* chosen duelist: the bet is placed at once (user, 2026-11-29) */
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
    const g = this.game,
      s = g.state,
      r = this.playResult || this.replay.result(),
      seatsOf = this.playSeats || this.replay.seats,
      won = r.winner === this.pick;
    this.phase = 'result';
    delete s.destinyOpen;
    this.hold = DESTINY_HOLD;
    s.destinyPlayed = (s.destinyPlayed || 0) + 1;
    const joins = won && this.chosen != null && M.rosterWin(s, this.pickTier, this.chosen);
    this.screen?.ended();
    this.view.ending(r.winner);
    this.view.outcome(r.winner, this.pick, !!this.playSeats);
    if (r.winner > 1) {
      if (!s.settings.infinite) s.coins += this.stake;
      this.view.show('<div class="db-result"><b>No winner · your bet comes back</b></div>');
    } else if (won) {
      const pay = this.stake * M.DESTINY_PAYOUT;
      M.earn(s, pay);
      s.stats.destinyWins = (s.stats.destinyWins || 0) + 1;
      this.view.show(
        `<div class="db-result good"><b>Destiny! ${M.fmt(pay)} coins${joins ? ` · ${esc(seatsOf[this.pick].name)} joins your roster` : ''}</b></div>`
      );
      g.fx?.(pay, this.view.root, 'jackpot', '');
      g.boardSound('assets/sfx/perfect-chime.wav', 1);
    } else {
      this.view.show(`<div class="db-result bad"><b>${esc(seatsOf[r.winner].name)} wins · fate said no</b></div>`);
      g.boardSound('assets/sfx/negation.wav', 0.8);
    }
    // Lost: reaching this amount again opens it again (user, 2026-11-26). Won: done for good, and a payout that crosses
    // the next milestone does not start another Destiny Duel straight away.
    if (!won)
      s.destiny = M.destinyMilestone(this.k - 1) || M.DESTINY_FIRST - 1; // lost or drawn: it opens again
    else s.destiny = Math.max(s.destiny || 0, M.destinyMilestone(Math.floor(Math.log10(Math.max(1, s.coins)) + 1e-9)));
    g.dirty = true;
    g.paintTotal(true);
    g.refreshShop();
  }
  // Closes the screen; an unfinished duel (state.destinyOpen) gets its stake and milestone back.
  close() {
    const s = this.game.state,
      o = s.destinyOpen;
    if (o && o.k === this.k) {
      s.destiny = o.prev;
      if (!s.settings.infinite) s.coins += o.stake || 0;
      delete s.destinyOpen;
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
    const zone = (cls, row, col) =>
      `<i class="z ${cls}" style="grid-area:${row}/${col}"><img alt="" draggable="false"><b></b></i>`;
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
    const info = p =>
      `<div class="db-who p${p}" style="grid-area:${p ? '1/4/2/8' : '7/1/8/5'}"><span class="db-name"></span><span class="db-chip"></span></div><div class="db-hand p${p}" style="grid-area:${p ? '1/1/2/4' : '7/5/8/8'}"></div>`;
    this.root.innerHTML = `<div class="db-head"><span class="db-league">${esc(title)}</span><span class="db-stakes">${esc(stakes)}</span></div><div class="db-field"><img class="db-art a0" alt=""><img class="db-art a1" alt=""><i class="db-danger p0"></i><i class="db-danger p1"></i><div class="db-gauge p0"><b>8000</b><i><s></s></i></div><div class="db-gauge p1"><b>8000</b><i><s></s></i></div><div class="db-mat">${info(1)}${cells.join('')}<div class="db-mid" style="grid-area:4/1/5/8"><span class="db-phases"><b class="db-turn"></b>${PHASES.map(([n, t]) => `<i data-ph="${n}">${t}</i>`).join('')}</span></div>${info(0)}</div></div><div class="db-overlay"></div>`;
    parent.append(this.root);
    // q: one element of this board; zones(p, cls): player p's five Monster ('mz') or Spell/Trap zone elements.
    const q = s => this.root.querySelector(s),
      zones = (p, cls) => [0, 1, 2, 3, 4].map(i => q(`.z.${cls}.p${p}.${cls === 'mz' ? 'm' : 's'}${i}`));
    this.sides = [0, 1].map(p => ({
      who: q('.db-who.p' + p),
      name: q(`.db-who.p${p} .db-name`),
      chip: q(`.db-who.p${p} .db-chip`),
      lp: q(`.db-gauge.p${p} b`),
      bar: q(`.db-gauge.p${p} s`),
      gauge: q('.db-gauge.p' + p),
      hand: q('.db-hand.p' + p),
      mz: zones(p, 'mz'),
      st: zones(p, 'st'),
      field: q('.z.field.p' + p),
      deck: q('.z.deck.p' + p),
      extra: q('.z.extra.p' + p),
      grave: q('.z.grave.p' + p),
      art: q('.db-art.a' + p),
      danger: q('.db-danger.p' + p),
      last: null,
      handN: -1,
      back: ''
    }));
    this.mat = q('.db-mat');
    this.phases = [...this.root.querySelectorAll('.db-phases i')];
    this.turnEl = q('.db-turn');
    this.overlay = q('.db-overlay');
    this.field = q('.db-field');
  }
  // Summon, attack and damage sounds: in Destiny Duels, and on the only board on screen (user, 2026-11-29).
  get loud() {
    const g = this.game;
    return this.destinyView || (!g.openBracket && g.boards.length === 1);
  }
  // A short toast message on the field (1.6 s).
  toast(text) {
    const t = document.createElement('div');
    t.className = 'db-cheat-toast';
    t.textContent = text;
    (this.field || this.root).append(t);
    setTimeout(() => t.remove(), 1600);
  }
  // Sets the board header's stake text, only when it changed.
  setStakes(text) {
    const el = this.root.querySelector('.db-stakes');
    if (el.textContent !== text) el.textContent = text;
  }
  // Same with HTML, compared through data-html so an unchanged header is not rebuilt.
  setStakesHTML(html) {
    const el = this.root.querySelector('.db-stakes');
    if (el.dataset.html !== html) {
      el.dataset.html = html;
      el.innerHTML = html;
    }
  }
  // Card art: the small thumbnail, else the full card (error listener in DuelBets), else the bare zone.
  // back: true for the normal card back, or a side's sleeve URL (BoardView.seats).
  card(z, code, { back = false, label = '' } = {}) {
    const img = z.firstChild,
      key = back ? 'back:' + back : String(code || '');
    if (z.dataset.code !== key) {
      z.dataset.code = key;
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
    const num = z.children[1];
    if (num.textContent !== label) num.textContent = label;
  }
  // Each side's card sleeve (its character's choice, M.charSleeve) is set here, once per duel, never per frame: a new one
  // repaints that side's cards on the next frame (last=null) and the hand's backs through a CSS variable. A sleeve chosen
  // while the duel plays repaints at once (repaint: DuelBets.refreshSleeves).
  sleeve(p, repaint = false) {
    const v = this.sides[p],
      back = this.game.seatBack(v.seat);
    if (v.back === back) return;
    v.back = back;
    v.hand.style.setProperty('--db-sleeve', `url("${back}")`);
    const row = v.last;
    v.last = null;
    if (repaint && row) this.row(p, row);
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
    for (const v of this.sides) {
      v.last = null;
      v.handN = -1;
      v.hand.innerHTML = '';
      v.lp.textContent = '8000';
      v.bar.style.transform = '';
      v.who.classList.remove('won', 'lost', 'low');
      v.gauge.classList.remove('low');
      v.danger.style.opacity = 0;
      v.danger.classList.remove('critical');
      for (const z of [...v.mz, ...v.st, v.field, v.grave, v.deck, v.extra]) {
        z.classList.remove('up', 'set', 'def');
        this.card(z, 0);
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
    for (const e of events) {
      const p = e[1],
        v = this.sides[p];
      if (e[0] === 't') {
        this.turnN = (this.turnN || 0) + 1;
        this.turnEl.textContent = 'T' + this.turnN;
        this.turnEl.classList.toggle('p1', p === 1);
      } else if (e[0] === 'p') this.phase(p);
      else if (e[0] === 'c') this.activation(p, e[2], e[3]);
      else if (e[0] === 'd' || e[0] === 'o') this.toss(p, e[0], e[2] || []);
      else if (e[0] === 's' || e[0] === 'f') {
        const z = v.mz[e[3]],
          atk = v.last?.[4 + e[3]]?.[1] || 0,
          boss = e[0] === 'f' || atk >= 2500;
        if (this.loud) {
          const own = SUMMON_SFX.get(Number(e[2]));
          if (own) this.game.boardSound(own, 0.8);
          else if (!boss) this.game.boardSound('assets/sfx/deck-select.wav', 0.4);
        }
        // Boss monsters (2500+ ATK) and Fusions land hard: bigger slam, gold ring, a shake and a sound.
        if (anim && z)
          z.animate(
            boss
              ? [
                  { scale: 2.4, opacity: 0, translate: `0 ${p ? '-' : ''}30%` },
                  { scale: 0.92, opacity: 1, translate: '0 0', offset: 0.6 },
                  { scale: 1 }
                ]
              : [
                  { scale: 1.6, opacity: 0.3 },
                  { scale: 1, opacity: 1 }
                ],
            { duration: boss ? 420 : 280, easing: 'ease-out' }
          );
        this.glow(z, e[0] === 'f' ? '#c88cff' : boss ? '#ffd76a' : '#9fe3ff');
        this.ring(z, boss ? '#ffd76a' : '#ffffffaa');
        if (boss) {
          this.shake(4);
          this.flash(p, '#ffd76a44', 500);
          this.game.boardSound('assets/sfx/card-reveal.wav', 0.55);
        }
      } else if (e[0] === 'a') {
        const a = v.mz[e[2]];
        if (this.loud) this.game.swoosh();
        this.attackLine(a, e[3] >= 0 ? this.sides[1 - p].mz[e[3]] : this.sides[1 - p].gauge, e[3] < 0);
        if (anim && a)
          a.animate(
            [
              { translate: '0 0', scale: 1 },
              { translate: `0 ${p ? 18 : -18}%`, scale: 1.12, offset: 0.35 },
              { translate: `0 ${p ? 45 : -45}%`, scale: 1.05, offset: 0.6 },
              { translate: '0 0', scale: 1 }
            ],
            { duration: 340, easing: 'ease-in-out' }
          );
        const t = e[3] >= 0 ? this.sides[1 - p].mz[e[3]] : null;
        if (anim && t)
          t.animate(
            [
              { opacity: 1, translate: '0 0' },
              { opacity: 0.3, translate: '3px 0', offset: 0.3 },
              { opacity: 1, translate: '-3px 0', offset: 0.6 },
              { opacity: 1, translate: '0 0' }
            ],
            { duration: 340, delay: 150 }
          );
        if (this.lvl()) {
          if (t) setTimeout(() => this.ring(t, '#ff5050'), 180);
          else setTimeout(() => this.flash(1 - p, '#ff303066', 380), 170);
        }
      } else if (e[0] === 'l') {
        const n = e[2];
        this.damage(p, n);
        if (anim) v.lp.animate([{ scale: 1.5, color: n < 0 ? '#ff6a6a' : '#7dff9a' }, { scale: 1 }], { duration: 420 });
        if (n < 0) {
          const hit = -n;
          this.shake(hit >= 3000 ? 7 : hit >= 1500 ? 4 : hit >= 700 ? 2 : 0);
          if (hit > 1000) this.hurt(p, hit);
          if (hit >= 1500) this.flash(p, '#ff202070', 450);
          if (hit >= 1000) this.game.boardSound('assets/sfx/count-lp-damage.wav', 0.5);
          else if (this.loud) this.game.boardSound('assets/sfx/count-lp-damage.wav', 0.4);
        } else if (n >= 1000) {
          this.flash(p, '#40ff8050', 450);
          this.game.boardSound('assets/sfx/count-lp-heal.wav', 0.45);
        }
      }
    }
  }
  // Draws one side's snapshot row: LP, hand, zones, piles; only what differs from the last row is touched.
  row(p, row) {
    const v = this.sides[p],
      last = v.last;
    v.last = row;
    // Cells are small arrays, compared by value.
    const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
    if (!last || last[0] !== row[0]) {
      v.lp.textContent = Math.max(0, row[0]);
      v.bar.style.transform = `scaleY(${Math.max(0, Math.min(1, row[0] / 8000))})`;
      this.danger(p, row[0]);
    }
    if (v.handN !== row[1]) {
      v.handN = row[1];
      v.hand.innerHTML = '<i></i>'.repeat(Math.min(row[1], 8)) + (row[1] ? `<b>${row[1]}</b>` : '');
    }
    for (let i = 0; i < 5; i++) {
      const m = row[4 + i],
        z = v.mz[i];
      if (last && same(m, last[4 + i])) continue;
      if (!m) {
        if (last?.[4 + i]) this.poof(z);
        z.classList.remove('up', 'set', 'def');
        this.card(z, 0);
        continue;
      }
      const [code, atk, def, pos] = m,
        down = !(pos & 5),
        defence = !!(pos & 12);
      z.classList.toggle('set', down);
      z.classList.toggle('up', !down);
      z.classList.toggle('def', defence);
      this.card(z, code, { back: down && (v.back || true), label: down ? '' : defence ? String(def) : String(atk) });
    }
    // Draws one Spell/Trap cell ([code, faceUp], or 0 when empty) into zone z.
    const st = (z, c) => {
      if (!c) {
        z.classList.remove('up', 'set');
        this.card(z, 0);
        return;
      }
      const [code, up] = c;
      z.classList.toggle('set', !up);
      z.classList.toggle('up', !!up);
      this.card(z, code, { back: !up && (v.back || true) });
    };
    for (let i = 0; i < 5; i++) if (!last || !same(row[9 + i], last[9 + i])) st(v.st[i], row[9 + i]);
    if (!last || !same(row[14], last[14])) st(v.field, row[14]);
    if (!last || last[2] !== row[2])
      this.card(v.deck, 0, { back: !!row[2] && (v.back || true), label: String(row[2]) });
    if (!last || last[16] !== row[16])
      this.card(v.extra, 0, { back: !!row[16] && (v.back || true), label: row[16] ? String(row[16]) : '' });
    if (!last || last[3] !== row[3] || last[15] !== row[15] || last[17] !== row[17]) {
      this.card(v.grave, row[15] || 0, { label: row[3] ? String(row[3]) : '' });
    }
  }
  // ---- impact: 0 none (Off / reduced motion) · 1 light (no shakes or particles) · 2 full ----
  // 7+ duels on screen at once: every board drops to the light level (no shakes, rings, bursts, slams or lunges).
  lvl() {
    return this.game.perf?.() ? 0 : this.base();
  } // Performance mode: no decorative effect at all
  // Effect level from settings and motion: 0 none, 1 light, 2 full (also 1 when the screen is crowded).
  base() {
    const fx = this.game.state.settings.fx,
      m = motion();
    return fx === 'off' || m === 0 ? 0 : fx === 'light' || m === 1 || this.game.crowded() ? 1 : 2;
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
    const l = this.lvl();
    if (!l) return 0;
    if (l === 1) return 1;
    const n = this.game.openBracket ? 9 : this.game.boards.length;
    return n <= 3 ? 3 : n <= 6 ? 2 : 1;
  }
  // Attack: a beam from the attacker to the monster it hits, or to the defending player's LP bar on a direct attack.
  attackLine(from, to, direct) {
    if (!(this.detail() || this.essential()) || !from || !to) return;
    const box = this.field.getBoundingClientRect(),
      a = from.getBoundingClientRect(),
      b = to.getBoundingClientRect();
    if (!box.width || !a.width) return;
    const x1 = a.left + a.width / 2 - box.left,
      y1 = a.top + a.height / 2 - box.top,
      x2 = b.left + b.width / 2 - box.left,
      y2 = b.top + b.height / 2 - box.top,
      len = Math.hypot(x2 - x1, y2 - y1);
    const el = this.temp('db-atk' + (direct ? ' direct' : ''));
    el.style.left = x1 + 'px';
    el.style.top = y1 + 'px';
    el.style.width = len + 'px';
    el.style.rotate = Math.atan2(y2 - y1, x2 - x1) + 'rad';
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
  glow(z, color) {
    if (this.detail() < 2 || !z) return;
    z.animate([{ boxShadow: `0 0 0 2px ${color},0 0 14px 4px ${color}` }, { boxShadow: '0 0 0 0 transparent' }], {
      duration: 700,
      easing: 'ease-out'
    });
  }
  // Activation: the card pops up over its player's side (green Spell, pink Trap, orange monster effect); medium detail
  // just tints that side.
  activation(p, code, kind) {
    const e = this.essential(),
      d = e ? (e > 1 ? 3 : 0) : this.detail();
    if (d < 2 || !code) return;
    const color = kind === 2 ? '#3fcf9a' : kind === 4 ? '#e05aa8' : '#f0a040';
    if (d < 3) {
      this.flash(p, color + '55', 420);
      return;
    }
    const el = this.temp('db-act');
    el.style.setProperty('--c', color);
    el.style.left = (p ? 70 : 30) + '%';
    el.style.top = (p ? 30 : 70) + '%';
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
  toss(p, kind, results) {
    if (!this.detail() || !results.length) return;
    const el = this.temp('db-toss ' + (kind === 'd' ? 'dice' : 'coin'));
    el.innerHTML = results
      .slice(0, 6)
      .map(r => (kind === 'd' ? `<i>${Number(r) || '?'}</i>` : `<i class="${r ? 'h' : 't'}">${r ? 'H' : 'T'}</i>`))
      .join('');
    el.style.left = (p ? 68 : 32) + '%';
    el.style.top = (p ? 22 : 78) + '%';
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
  flash(p, color, ms = 420) {
    if (!this.lvl()) return;
    const el = this.temp('db-flash');
    if (p != null) {
      el.style.left = p ? '50%' : '0';
      el.style.right = p ? '0' : '50%';
    }
    el.style.background = `radial-gradient(ellipse at ${p === 1 ? '100%' : p === 0 ? '0%' : '50%'} 50%,${color},transparent 72%)`;
    this.play(el, [{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
  }
  // A coloured ring that spreads from a zone (full effects only).
  ring(z, color) {
    if (this.lvl() < 2 || !z) return;
    const r = this.temp('db-ring', z);
    r.style.borderColor = color;
    this.play(
      r,
      [
        { opacity: 1, scale: 0.5 },
        { opacity: 0, scale: 2.1 }
      ],
      { duration: 520, easing: 'ease-out' }
    );
  }
  // A destroyed monster bursts out of its zone instead of just vanishing.
  poof(z) {
    if (!this.lvl()) return;
    const img = z.firstChild;
    if (!img.getAttribute('src') || img.style.visibility === 'hidden') return;
    const c = img.cloneNode();
    c.className = 'db-poof';
    z.append(c);
    this.play(
      c,
      [
        { opacity: 1, scale: 1, rotate: '0deg' },
        { opacity: 0.8, scale: 1.25, rotate: '-6deg', offset: 0.3 },
        { opacity: 0, scale: 0.2, rotate: '25deg' }
      ],
      { duration: 460, easing: 'ease-in' }
    );
    if (this.lvl() > 1)
      for (let i = 0; i < 5; i++) {
        const k = this.temp('db-shard', z);
        const a = Math.random() * Math.PI * 2,
          d = 60 + Math.random() * 60;
        this.play(
          k,
          [
            { opacity: 1, translate: '0 0', scale: 1 },
            { opacity: 0, translate: `${Math.cos(a) * d}% ${Math.sin(a) * d}%`, scale: 0.3 }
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
  hurt(p, hit) {
    if (this.lvl() < 2) return;
    const px = Math.min(14, 4 + hit / 500),
      v = this.sides[p];
    v.art.animate(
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
  danger(p, lp) {
    const v = this.sides[p],
      k = Math.max(0, Math.min(1, 1 - lp / 8000));
    v.danger.style.opacity = this.game.state.settings.fx === 'off' ? 0 : (k ** 1.6 * 0.85).toFixed(3);
    v.danger.classList.toggle('critical', lp > 0 && lp < 1000 && this.lvl() > 0);
    v.who.classList.toggle('low', lp < 2000);
    v.gauge.classList.toggle('low', lp < 2000);
  }
  // The lit phase: Battle Phase covers its steps (8-128).
  phase(n) {
    const key = n >= 8 && n < 256 ? 8 : n;
    for (const i of this.phases) i.classList.toggle('on', Number(i.dataset.ph) === key);
  }
  // Damage numbers: rise from the hit player's half of the field (top player = upper half) and fade.
  damage(p, amount) {
    if (!amount || this.game.state.settings.fx === 'off' || this.game.perf?.()) return;
    if ((this.dmgN || 0) >= (this.game.crowded() ? 2 : 4)) return;
    const el = document.createElement('b'),
      big = Math.abs(amount) >= 2000;
    el.className = 'db-dmg' + (amount > 0 ? ' heal' : '') + (big ? ' big' : '');
    el.textContent = amount > 0 ? '+' + amount : '−' + statText(-amount);
    el.style.left = (p ? 72 + Math.random() * 12 : 16 + Math.random() * 12) + '%';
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
    this.sides.forEach((v, p) => {
      v.who.classList.toggle('won', winner === p);
      v.who.classList.toggle('lost', winner !== p && winner < 2);
    });
  }
  // The betting view: each CPU's portrait fills its half of the board; tap a half to back that CPU.
  // A board you cannot afford to bet on is greyed out while it waits (user, 2026-11-26).
  betView(seats, attrs, afford, place) {
    this.clear();
    this.seats(seats);
    this.root.classList.toggle('poor', !afford);
    this.show(
      `<div class="db-bet">${seats.map((s, p) => `<button class="db-pick s${p}" ${attrs(p)} ${afford ? '' : 'disabled'}><span><b>${esc(s.name)}</b>${this.game.tierChip(s.label)}</span></button>`).join('')}<span class="db-vs">VS</span><div class="db-place">${esc(place)}</div></div>`
    );
  }
  // Puts HTML in the board's overlay (the bet prompt, the waiting spinner ...) and switches the betting look on or off.
  show(html) {
    this.overlay.innerHTML = html;
    this.overlay.classList.toggle('on', !!html);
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
// A board before brackets: wait for a duel, take a bet, play it, pay, repeat.
// One of the numbered boards of the first screen: cycles load (fetch a recording) -> bet -> play -> result and pays the bet.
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
    const g = this.game,
      tl = this.replay?.tl || this.next,
      seats = tl ? tl.seats.map(x => g.seatOf(x)) : null,
      pick = this.replay?.pick;
    return winText(
      M.boardStake(this.level),
      pick != null && seats
        ? [M.winValue(g.state, seats[pick], this.level, this.slot)]
        : M.winRange(g.state, seats, this.level, this.slot)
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
      .then(tl => {
        if (this.dead) return;
        this.next = tl;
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
    const v = this.view;
    if (!v) return;
    v.setStakes(this.stakeText());
    if (this.phase === 'load') {
      v.clear();
      v.show('<div class="db-wait"><span class="db-spinner"></span>Shuffling decks…</div>');
      return;
    }
    if (this.phase === 'bet') {
      const seats = this.next.seats.map(s => this.game.seatOf(s)),
        stake = M.boardStake(this.level),
        afford = M.canAfford(this.game.state, stake);
      this.game.tierTip();
      v.betView(
        seats,
        p => `data-db="pick" data-slot="${this.slot}" data-seat="${p}"`,
        afford,
        (afford ? 'Place your bets' : 'Need ' + M.fmt(stake) + ' to bet') + ` · ${this.secondsLeft()}`
      );
      return;
    }
    if (this.phase === 'play') {
      v.show('');
      v.seats(this.replay.seats, this.replay.pick);
      const b = this.replay.lastBoard(this.replay.i - 1);
      if (b) v.frame(b, [], this.replay);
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
    const st = this.game.state.stats;
    if (seat != null) {
      st.bets++;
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
      if (this.game.clock - (this.betSince ?? this.game.clock) >= AUTO_START) {
        const g = this.game,
          s = g.state,
          ab = M.autoInterval(s) && this.next && M.canAfford(s, M.boardStake(this.level));
        this.bet(
          ab
            ? M.autoPick(
                s,
                this.next.seats.map(x => g.seatOf(x)),
                Math.random,
                { level: this.level, slot: this.slot }
              )
            : null,
          true
        );
        return;
      } // time's up: Auto Bet (if owned) still gets its pick in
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
    const g = this.game,
      s = g.state,
      r = this.replay.result(),
      pick = this.replay.pick,
      pay = M.withTierBonus(s, r, M.duelPayout(s, r, this.level, this.slot, pick), this.replay.earned),
      kind = r.reason;
    this.stake = 0;
    this.phase = 'result';
    this.hold = RESULT_HOLD;
    if (pick === r.winner) {
      s.stats.correct++;
      s.stats.slots[this.slot] = (s.stats.slots[this.slot] || 0) + 1;
    }
    if ([16, 20, 31, 33].includes(kind)) s.stats.exodia++;
    if (kind === 21) s.stats.destiny++;
    M.recordDeckResult(s, this.replay.tl.seats, r.winner, kind);
    this.view?.ending(r.winner);
    this.view?.outcome(r.winner, pick);
    const winnerName = r.winner < 2 ? this.replay.seats[r.winner].name : 'Nobody';
    this.view?.show(
      `<div class="db-result ${pick === r.winner ? 'good' : pick == null ? '' : 'bad'}"><b>${esc(winnerName)} wins</b></div>`
    );
    g.payParts(pay, this.view?.root);
    g.dirty = true;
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
// Exodia / other jackpots: the whole screen flashes and shakes and the card bursts in.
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

// The bracket's standings: all 9 CPUs ranked by wins (damage dealt breaks ties). After each duel the rows glide
// to their new places (FLIP: measure, reorder, animate the difference) and the winner/loser rows flash.
// The round-robin table of a bracket: one row per CPU, ordered by wins then damage, animated as results come in.
class Standings {
  // compact is the small version shown inside the bracket tile.
  constructor(bracket, el, compact) {
    Object.assign(this, { bracket, el, compact });
    this.build();
  }
  // Builds one row per roster CPU.
  build() {
    const b = this.bracket,
      g = b.game;
    this.rows = b.roster.map((d, i) => {
      const s = g.seatOf(d),
        r = document.createElement('div');
      r.className = 'db-st-row';
      r.dataset.i = i;
      r.innerHTML = `<span class="rk"></span><img alt="" src="${assetURL('assets/' + s.sprite)}"><span class="nm">${esc(s.name)}</span>${g.tierChip(s.label)}<b class="w"></b><b class="l"></b>${this.compact ? '' : '<small class="dm"></small>'}`;
      return r;
    });
    this.el.innerHTML = `<div class="db-st-head"><span>#</span><span></span><span>CPU</span><span></span><b>W</b><b>L</b>${this.compact ? '' : '<small>DMG</small>'}</div>`;
    this.el.append(...this.rows);
    this.update(null, null, false);
  }
  // Reorders the rows by M.standings, flashing the winner and loser of the duel just settled (animated unless effects are off).
  update(win = null, lose = null, animate = true) {
    const b = this.bracket,
      order = M.standings(b.wins, b.dmg),
      m = animate && motion() && b.game.state.settings.fx !== 'off' && !b.game.perf?.();
    const before = m ? new Map(this.rows.map(r => [r, r.offsetTop])) : null;
    order.forEach((i, k) => {
      const r = this.rows[i];
      r.querySelector('.rk').textContent = k + 1;
      r.querySelector('.w').textContent = b.wins[i];
      r.querySelector('.l').textContent = b.losses[i];
      const dm = r.querySelector('.dm');
      if (dm) dm.textContent = M.fmt(b.dmg[i]);
      r.classList.toggle('mine', b.bet?.pick === i);
      r.classList.toggle('live', b.phase === 'live' && b.slots.some(d => d && !d.done && d.pair.includes(i)));
      r.classList.toggle('top', k === 0 && b.wins[i] > 0);
      this.el.append(r);
    });
    if (!m) return;
    for (const r of this.rows) {
      const dy = before.get(r) - r.offsetTop;
      if (dy)
        r.animate([{ translate: `0 ${dy}px` }, { translate: '0 0' }], {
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
  crown(i) {
    this.update();
    const r = this.rows[i];
    r.classList.add('champ');
    if (motion() && !this.bracket.game.perf?.())
      r.animate([{ scale: 1 }, { scale: 1.06 }, { scale: 1 }], { duration: 700, iterations: 2 });
  }
}

// A bracket: a round-robin league of the same 9 random CPUs (every tier) — 36 pairings, everyone meets everyone once.
// Its 9 boards never wait for each other: as soon as a duel ends (and its result has shown), that board takes the
// next unplayed pairing, so a CPU may be in several duels at once. When all 36 are played, most wins is champion.
// It waits at the start for your champion bet (or Auto Champion Bet, or "Start without a bet").
// SLOT_HOLD: ms a finished bracket duel's result stays before its board takes the next pairing. pairKey names a pairing, e.g. "2-7".
const SLOT_HOLD = 1200,
  pairKey = p => p[0] + '-' + p[1];
// A bracket: the 9 CPUs, the 36 pairings still to play, the nine slots (boards) running them, the standings and the champion bet.
class Bracket {
  // index is the bracket number (1 to 9); saved is the stored state of an unfinished bracket (state.brackets_saved) to resume.
  constructor(game, index, saved) {
    Object.assign(this, { game, index });
    this.slots = Array(9).fill(null);
    this.views = null;
    const roster = saved?.roster?.map(k => game.deck(k)).filter(Boolean),
      n = M.ROSTER_SIZE,
      arr = x => (Array.isArray(x) && x.length === n ? x.map(Number) : Array(n).fill(0));
    if (roster?.length === n) {
      this.roster = roster;
      this.wins = arr(saved.wins);
      this.losses = arr(saved.losses);
      this.dmg = arr(saved.dmg);
      this.results = saved.results && typeof saved.results === 'object' ? { ...saved.results } : {};
      this.bet = saved.bet ?? null;
      const started = !!saved.started || Object.keys(this.results).length > 0;
      this.skipBet = started && !this.bet;
      // A saved pair of roster indexes that is still valid for this roster.
      const valid = p =>
        Array.isArray(p) && p.length === 2 && p.every(i => Number.isInteger(i) && i >= 0 && i < n) && p[0] !== p[1];
      this.queue = Array.isArray(saved.queue)
        ? saved.queue.filter(valid)
        : this.allPairs().filter(p => this.results[Math.min(...p) + '-' + Math.max(...p)] == null);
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
    for (let r = 0; r < M.BRACKET_ROUNDS; r++) out.push(...M.roundPairs(r, Math.random));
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
    const n = M.ROSTER_SIZE;
    this.wins = Array(n).fill(0);
    this.losses = Array(n).fill(0);
    this.dmg = Array(n).fill(0);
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
      roster: this.roster.map(d => d.key),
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
  tick(gdt, dt) {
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
    for (let i = 0; i < 9; i++) {
      let d = this.slots[i];
      if (!d || (d.done && (d.hold -= dt) <= 0)) {
        if (d) this.game.supply.release(d.replay?.tl);
        d = this.slots[i] = this.queue.length ? this.startSlot(i) : null;
      }
      if (!d) continue;
      busy = true;
      if (d.done) continue;
      if (d.replay) {
        d.replay.tick(gdt, d.view || null, d.view ? null : this.cellFor(d));
        if (d.replay.done) this.settle(d, d.replay.result(), d.replay);
      } else if (d.model) {
        d.model.t += gdt;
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
  startSlot(i) {
    const pair = this.queue.shift(),
      d = {
        pair,
        slot: i + 1,
        pick: null,
        stake: 0,
        replay: null,
        model: null,
        done: false,
        winner: null,
        hold: SLOT_HOLD,
        view: this.views?.[i] || null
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
      const k = pairKey(pair);
      if (this.ready.has(k) || this.asking.has(k)) continue;
      this.asking.add(k);
      this.game.supply
        .record(
          pair.map(i => this.roster[i]),
          false,
          () => !this.dead && this.game.openBracket === this && this.queue.some(p => pairKey(p) === k),
          { ctx: this.fairCtx(null) }
        )
        .then(tl => {
          this.asking.delete(k);
          if (!this.dead && this.queue.some(p => pairKey(p) === k)) this.ready.set(k, tl);
        })
        .catch(() => this.asking.delete(k));
    }
  }
  // Nobody is watching: settle it from the decks' records, over the length of a real recorded duel.
  async modelFor(d) {
    const sample = await this.game.supply.sample();
    if (d.done || d.replay || this.dead) return;
    const [a, b] = d.pair.map(i => this.roster[i]),
      stats = this.game.supply.stats,
      winner = M.modelWinner(a, b, stats, Math.random);
    d.model = {
      t: 0,
      dur: sample ? M.schedule(sample).total : 30000,
      winner,
      reason: M.modelWinKind(winner ? b : a, stats, Math.random),
      sample
    };
  }
  // Asks the supply to record the duel of slot d; the replay takes over from the estimate's position when it arrives, or falls back to the estimate if recording fails.
  request(d) {
    if (d.replay || d.asked || d.done) return;
    d.asked = true;
    this.game.supply
      .record(
        d.pair.map(i => this.roster[i]),
        true,
        () => !d.done && !this.dead && this.slots.includes(d),
        { ctx: this.fairCtx(d) }
      )
      .then(tl => {
        d.asked = false;
        if (d.done || this.dead || !this.slots.includes(d)) return;
        const start = d.model ? Math.min(0.95, d.model.t / d.model.dur) : 0;
        d.replay = new Replay(this.game, tl, {
          level: this.level(d.slot),
          slot: d.slot,
          pick: d.pick,
          start: start * M.schedule(tl).total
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
  betDuel(i, seat) {
    const d = this.slots[i];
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
    const s = this.game.state;
    if (!M.canAfford(s, M.championStake(s, this.index))) return false;
    let pick = Math.floor(Math.random() * this.roster.length);
    if (M.isOn(s, 'scout')) {
      const best = Math.max(...this.roster.map(d => M.tierRank(d.label))),
        top = this.roster.map((d, i) => i).filter(i => M.tierRank(this.roster[i].label) === best);
      pick = top[Math.floor(Math.random() * top.length)];
    }
    return this.betChampion(pick);
  }
  // Places the champion bet on roster index i. Returns false when it is too late or too expensive.
  betChampion(i) {
    if (this.phase !== 'bet' || this.bet) return false;
    const stake = M.championStake(this.game.state, this.index);
    if (!M.spend(this.game.state, stake)) return false;
    this.bet = { pick: i, stake };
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
    const m = d.model,
      sample = m.sample,
      s = this.game.state,
      level = this.level(d.slot);
    // Fees from a comparable recorded duel stand in for this one's events.
    let fees = 0;
    if (sample) for (const f of sample.frames) fees += M.eventIncome(s, f[0], level);
    const r = {
      winnerId: this.roster[d.pair[m.winner]]?.id,
      winner: m.winner,
      reason: m.reason,
      turns: sample?.turns || 10,
      winnerLp: sample && sample.winner < 2 ? M.finalLp(sample, sample.winner) : 4000,
      winnerTier: this.roster[d.pair[m.winner]].label
    };
    if (fees > 0) this.game.gain(fees, { from: this.cellFor(d), size: 'small' });
    const dmg = [0, 0];
    if (r.winner < 2) {
      dmg[r.winner] = 8000;
      dmg[1 - r.winner] = 8000 - r.winnerLp;
    }
    this.settle(d, r, null, dmg, fees);
  }
  // Records a finished duel: wins, damage, payout of a single-duel bet, standings; ends the bracket after the last pairing.
  settle(d, r, replay, damage, fees = replay?.earned || 0) {
    d.done = true;
    d.winner = r.winner;
    const s = this.game.state;
    if (r.winner < 2) {
      this.wins[d.pair[r.winner]]++;
      this.losses[d.pair[1 - r.winner]]++;
    }
    this.results[Math.min(...d.pair) + '-' + Math.max(...d.pair)] = r.winner < 2 ? d.pair[r.winner] : -1;
    const dmg = replay ? M.damageDealt(replay.tl) : damage;
    if (dmg) {
      this.dmg[d.pair[0]] += dmg[0] || 0;
      this.dmg[d.pair[1]] += dmg[1] || 0;
    }
    this.table?.update(r.winner < 2 ? d.pair[r.winner] : null, r.winner < 2 ? d.pair[1 - r.winner] : null);
    if (!this.game.openBracket) this.paintTile();
    if (d.pick === r.winner && d.pick != null) {
      s.stats.correct++;
    }
    if ([16, 20, 31, 33].includes(r.reason)) s.stats.exodia++;
    if (r.reason === 21) s.stats.destiny++;
    M.recordDeckResult(
      s,
      d.pair.map(i => this.roster[i]),
      r.winner,
      r.reason
    );
    const pay = M.withTierBonus(s, r, M.duelPayout(s, r, this.level(d.slot), d.slot, d.pick), fees);
    d.stake = 0;
    this.game.payParts(pay, d.view?.root || this.cellFor(d));
    d.view?.ending(r.winner);
    d.view?.outcome(r.winner, d.pick);
    if (d.view) {
      const name = r.winner < 2 ? this.game.seatOf(this.roster[d.pair[r.winner]]).name : 'Nobody';
      d.view.setStakes('');
      d.view.show(
        `<div class="db-result ${d.pick == null ? '' : d.pick === r.winner ? 'good' : 'bad'}"><b>${esc(name)} wins</b></div>`
      );
    }
    this.game.dirty = true;
  }
  // Bracket over: the champion is the first of the standings; pays the champion bet and shows the crown.
  finish() {
    const order = M.standings(this.wins, this.dmg),
      champ = order[0],
      s = this.game.state;
    if (this.bet) {
      if (this.bet.pick === champ) {
        s.stats.champions++;
        const v = M.championPayout(s, this.index);
        setTimeout(() => {
          if (!this.game.el) return;
          this.game.gain(v, {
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
    const g = this.game,
      s = g.state,
      money = `bet ${M.fmt(M.championStake(s, this.index))} · pays ${M.fmt(M.championPayout(s, this.index))}`;
    return this.bet ? `Your pick: ${esc(g.seatOf(this.roster[this.bet.pick]).name)} · ${money}` : `Champion ${money}`;
  }
  // While the bracket waits for its champion bet, a big prompt sits in its middle (the tile and the open view).
  promptHTML(host = null) {
    if (this.phase === 'final' && this.champion != null) {
      if (!host?.classList.contains('db-bracket')) return '';
      const w = this.game.seatOf(this.roster[this.champion]);
      return `<span class="db-winner"><small>Winner</small><img alt="" src="${esc(assetURL('assets/' + w.sprite))}"><b>${esc(w.name)}</b></span>`;
    }
    if (this.phase !== 'bet' || this.bet || this.skipBet) return '';
    const s = this.game.state,
      stake = M.championStake(s, this.index),
      ok = M.canAfford(s, stake);
    return `<span class="db-champ-prompt"><span class="db-champ-btn" data-db="champion" data-b="${this.index}"><small>Bet on the champion</small><b>${M.fmt(stake)}</b><em>pays ${M.fmt(M.championPayout(s, this.index))}</em></span>${ok ? '' : `<span class="db-champ-skip" data-db="skip-champion" data-b="${this.index}">Start without a bet</span>`}</span>`;
  }
  // Draws the champion-bet prompt (or a one-line status) in a host element.
  paintPrompt(host) {
    if (!host) return;
    const html = this.promptHTML(host);
    let el = host.querySelector(':scope>.db-champ-host');
    if (!el) {
      el = document.createElement('span');
      el.className = 'db-champ-host';
      host.append(el);
    }
    if (el.dataset.html !== html) {
      el.dataset.html = html;
      el.innerHTML = html;
    }
  }
  // The tile is a round-robin crosstable: the 9 CPUs down the side and across the top (18 portraits); each cell is
  // one matchup — W/L for the row CPU once played, both portraits side by side while that duel is live.
  buildTile() {
    if (!this.tile) return;
    const n = M.ROSTER_SIZE,
      g = this.game,
      face = i => `<img alt="" src="${assetURL('assets/' + g.seatOf(this.roster[i]).sprite)}">`;
    let cells = '<i class="corner"></i>';
    for (let j = 0; j < n; j++) cells += `<i class="hd col" data-c="${j}">${face(j)}</i>`;
    for (let i = 0; i < n; i++) {
      cells += `<i class="hd row" data-r="${i}">${face(i)}</i>`;
      for (let j = 0; j < n; j++)
        cells += i === j ? '<i class="x"></i>' : `<i class="c" data-a="${i}" data-b="${j}"><s></s></i>`;
    }
    this.tile.innerHTML = `<span class="db-bk-top"><span class="db-bk-title">${esc(M.bracketName(this.index))}</span><span class="db-bk-status"></span></span><span class="db-bk-bar"><i></i></span><span class="db-bk-cross"><span class="db-xt">${cells}</span></span><span class="db-bk-bet"></span>`;
    this.cells = new Map([...this.tile.querySelectorAll('.db-xt .c')].map(c => [c.dataset.a + '-' + c.dataset.b, c]));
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
    for (const [key, c] of this.cells) {
      const a = +c.dataset.a,
        b = +c.dataset.b,
        pk = Math.min(a, b) + '-' + Math.max(a, b),
        res = this.results[pk],
        d = live.get(pk);
      const cls = d ? 'c live' : res == null ? 'c' : res === a ? 'c win' : res === b ? 'c loss' : 'c draw';
      if (d) c.style.setProperty('--hue', SLOT_HUES[d.slot - 1]);
      if (c.className !== cls) {
        c.className = cls;
        c.style.backgroundImage = d
          ? `url("${assetURL('assets/' + this.game.seatOf(this.roster[a]).sprite)}"),url("${assetURL('assets/' + this.game.seatOf(this.roster[b]).sprite)}")`
          : '';
      }
      if (d) c.firstChild.style.transform = `scaleX(${this.progress(d)})`;
    }
    const mine = this.bet?.pick;
    for (const h of this.heads) {
      const i = +(h.dataset.r ?? h.dataset.c);
      h.classList.toggle('mine', mine === i);
    }
  }
  // Updates the bracket's tile: status, progress bar and bet line.
  paintTile() {
    const t = this.tile;
    if (!t?.isConnected) return;
    t.querySelector('.db-bk-status').textContent = this.tileStatus();
    t.querySelector('.db-bk-bar i').style.width = Math.round((this.played() / this.total()) * 100) + '%';
    const bet = this.betHTML();
    const el = t.querySelector('.db-bk-bet');
    if (el.dataset.html !== bet) {
      el.dataset.html = bet;
      el.innerHTML = bet;
    }
    this.paintPrompt(t);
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
      (_, i) => new BoardView(this.game, grid, { title: `Board ${i + 1}`, stakes: '', slot: i + 1 })
    );
    this.slots.forEach((d, i) => {
      if (d) {
        d.view = this.views[i];
        if (!d.done) this.request(d);
      }
    });
    this.prefetch();
    this.paintAll();
  }
  // Removes the nine boards' views.
  hideViews() {
    for (const v of this.views || []) v.remove();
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
    this.views?.forEach((v, i) => this.paintDuel(this.slots[i], v));
    this.paintHead();
  }
  // Repaints the opened bracket's header line.
  paintHead() {
    if (!this.head) return;
    const html = `<b>${esc(M.bracketName(this.index))}</b> · ${esc(this.tileStatus())}${this.bet ? ` · Your pick: ${esc(this.game.seatOf(this.roster[this.bet.pick]).name)}` : ''} · Champion bet ${M.fmt(M.championStake(this.game.state, this.index))}, pays ${M.fmt(M.championPayout(this.game.state, this.index))}`;
    if (this.head.dataset.html !== html) {
      this.head.dataset.html = html;
      this.head.innerHTML = html;
    }
    this.paintPrompt(this.head.closest('.db-stage')?.querySelector('.db-bk-open'));
  }
  // The board header: two bet buttons while betting is open, your pick after, the stakes otherwise.
  paintChips(d) {
    const v = d?.view;
    if (!v) return;
    const level = this.level(d.slot),
      g = this.game,
      names = d.pair.map(i => g.seatOf(this.roster[i]).name);
    const seats = d.pair.map(i => g.seatOf(this.roster[i])),
      win =
        d.pick != null
          ? [M.winValue(g.state, seats[d.pick], level, d.slot)]
          : M.winRange(g.state, seats, level, d.slot);
    const html = this.bettable(d)
      ? `<span class="db-chip-money">${esc(winText(M.boardStake(level), win))}</span><button class="db-chip-bet" data-db="bracket-pick" data-b="${this.index}" data-duel="${d.slot - 1}" data-seat="0" ${M.canAfford(g.state, M.boardStake(level)) ? '' : 'disabled'}>${esc(names[0])}</button><button class="db-chip-bet" data-db="bracket-pick" data-b="${this.index}" data-duel="${d.slot - 1}" data-seat="1" ${M.canAfford(g.state, M.boardStake(level)) ? '' : 'disabled'}>${esc(names[1])}</button>`
      : d.pick != null
        ? `Backing ${esc(names[d.pick])} · win ${M.fmt(win[0])}`
        : esc(winText(M.boardStake(level), win));
    v.setStakesHTML(html);
  }
  // Draws one duel of the bracket on its board view: empty, bet buttons, playing or result.
  paintDuel(d, v = d?.view) {
    if (!v) return;
    if (!d) {
      v.clear();
      v.setStakesHTML('');
      v.show(
        this.phase === 'bet' ? '' : `<div class="db-wait">${this.phase === 'final' ? 'Bracket over' : 'Waiting…'}</div>`
      );
      return;
    }
    if (d.done) return;
    const seats = d.pair.map(i => this.game.seatOf(this.roster[i]));
    this.paintChips(d);
    if (d.replay) {
      v.show('');
      v.seats(d.replay.seats, d.pick);
      const b = d.replay.lastBoard(d.replay.i - 1);
      if (b) v.frame(b, [], d.replay);
      return;
    }
    v.clear();
    v.seats(seats, d.pick);
    v.show('<span class="db-pending"><span class="db-spinner"></span></span>');
  }
  // Gives back the stakes of duels still in play.
  refund() {
    const s = this.game.state;
    for (const d of this.slots)
      if (d && d.stake && !d.done) {
        if (!s.settings.infinite) s.coins += d.stake;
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
