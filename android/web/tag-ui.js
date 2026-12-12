// The online co-op screens (Tag duels, 2 players): lobby and room list, character and save slot choice,
// draft, shop, trades, finale and ending, all driven by views the room host sends. Imported by mobile.js, which creates one TagUI
// per visit. Every button is a [data-tag="action"] element handled in TagUI.action(); the room session (tag-session.js)
// carries requests such as 'shop-cart', 'deck', 'trade-ack' to the host and returns the new view.
import { rewardIcon } from './reward-icons.js';
import { loadoutCharacter, loadoutUnlocked, loadoutSelector } from './loadouts.js';
import { RANDOM_PACK } from './random-cards.js';
import { relicEyeIcon } from './relic-eye-icon.js';
import {
  floppyIcon,
  deckSlots,
  slotFromDeck,
  deckFromSlot,
  withSlot,
  deckSlotsMarkup,
  saveOverMarkup
} from './deck-slots.js';
import { randomCharacterButton, pickRandomCharacter } from './random-character.js';
import { frameLevelName, deckCardMarkup, deckStats, attributeOrder } from './feedback-ui.js';
import { bountyBanner } from './bounty-banner.js';
import {
  deckOrder,
  deckToolbar,
  deckCardsArea,
  wireDeckToolbar,
  resetDeckFilters,
  updateDeckSplit
} from './deck-editor-view.js';
import { revealPrice } from './jar-relics.js';

import { deckMinimum, deckMaximum, fixedDeck, overCopyLimit } from './deck-minimum.js';
import { tapIntent, applyTaps, steadyTap } from './deck-stacks.js';

import { playUISound, playRerollSound } from './ui-sounds.js';
import { bossNameVoice } from './juice.js';

import { roomCodeControl } from './room-code.js';

import { characterEntrance, captureCharacterEntrance, cancelCharacterEntrance } from './character-entrance.js';

import { deckReadyFeedback } from './selection-feedback.js';

import { purchaseCoins } from './counter-audio.js';

import { polishShop } from './presentation-polish.js';
import { coinLabel } from './coin-label.js';

import { rememberedLevel, alternateUnlocked, unlockedLevel } from './difficulty-preference.js';
import { tagModeOptions, canSkipShadow } from './mod-modes-ui.js';

import {
  encounterPortrait,
  routeRelicChip,
  shopCategoryAttrs,
  shopCategoryHint,
  hasSpyglass,
  bossBanner,
  bossRerollPrice,
  playEncounterReveal,
  playPortraitReveal,
  revealCost,
  revealCostLabel,
  swordsIcon
} from './encounter-reveal.js';

import { shopRerollPrice, lastPlayed } from './experience-ui.js';

import { isShopUltra, announceShopUltra } from './shop-ultra.js';

import { curseIcons, curseDescription, curseInfoMarkup, cursedMarkup } from './experience-ui.js';

import {
  savedDeckSort,
  savedDeckStatus,
  rememberDeckSort,
  DEFAULT_DECK_SORT,
  DEFAULT_DECK_STATUS
} from './deck-sort-preference.js';
import {
  searches,
  matchesSearch,
  openSearch,
  clearSearch,
  DECK_STATUS_OPTIONS,
  deselectIcon,
  deckSearchButtons,
  splitDeckMarkup,
  saveDeckScroll,
  restoreDeckScroll,
  deckSplitColumns,
  splitStyle
} from './card-search.js';

import { relicImage, relicArtwork } from './ui-art.js';
import { relicCard, relicLedger, permanentCurseEntries, fusionHint } from './relic-inspect.js';

import { TagSession } from './tag-session.js';
import { listingFields, listingBody, RoomBrowser, LIST_REFRESH } from './room-list.js';
import { replayVersion } from './replay-version.js';
import { roomVersion } from './mod-loader.js';
import { QuickMatch, deviceQueueId } from './quick-match.js';
import * as juice from './juice.js';
import * as keeperTalk from './shopkeeper-talk.js';
import { ownedBadge } from './shop-badges.js';
import { isFavouritePack, favouritesFirst, packStar, favouritesInStock } from './pack-favourites.js';
import {
  relicLockButton,
  relicLockClass,
  relicBanishButton,
  relicBanishPrice,
  relicBanishRequest
} from './relic-lock.js';
import { cardMark, nextMark, markTile, paintMarks } from './card-marks.js';
import { searchMarks } from './card-search.js';
import { mountRunProgress } from './run-progress.js';
import {
  mountRunCard,
  copyRunCard,
  saveRunCard,
  runCardName,
  runCardDeckButton,
  offerRunCardDeck,
  toggleRunCardDeck
} from './run-card.js';
import { assetURL } from './startup-assets.js';
import { fitButtonLabels } from './label-fit.js';
import { deckKindsMarkup, extraDeckMarkup, deckTraitsLine } from './deck-counts.js'; // 50K survey, Dec 10: deckTraitsLine
import { ownedBefore } from './pack-opening.js';
import { explainOnlineError } from './online-status.js';
import { syncOnlineChat, setChatPlace, chatSlot } from './online-chat.js';

// Every deck scroller in the Tag deck tab: one grid, or both panes of the wide split (card-search.js).
// The sort choices of the deck tab (the same list as solo; see deck-sort-preference.js).
const TAG_DECK_SORTS = ['Newest', 'Default', 'Name', 'Type', 'Attribute', 'ATK', 'DEF', 'Level', 'Oldest'];
// The scrolling deck area (see the note above).
const tagDeckArea = root => root?.querySelector('.tag-deck-scroll');
// The trade grid scrolls in .tag-deck-scroll itself, which the deck scrollers skip, so a tap sent it to the top
// (Mugen101, Discord 2026-11-08). Every redraw keeps its place; a filter change starts at the top.
const tradeScroller = root => root?.querySelector('.tag-trade .tag-deck-scroll');

const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Too many copies of a card (Discord 2026-11-15: the status line was easy to miss): a pop-up naming each card.
// Title and body of the 'too many copies' pop-up; `over` is the list of cards over their limit, each with its own `limit`.
const copyLimitTitle = over => (over[0].limit === 1 ? 'Only 1 copy of each card' : 'Too many copies');
const copyLimitBody = over =>
  `<p>${over.some(entry => entry.limit !== over[0].limit) || over[0].limit === 0 || over[0].limit === 2 ? 'Your Deck rules allow fewer copies of these cards.' : over[0].limit === 1 ? 'Singleton Pact: your Deck can contain only 1 copy of each card.' : `Your Deck can contain at most ${over[0].limit} copies of a card.`}</p><ul class="copy-limit-list">${over.map(entry => `<li><b>${entry.count} ×</b> ${esc(entry.name)}${entry.limit !== 3 ? ` (at most ${entry.limit})` : ''}</li>`).join('')}</ul><p>Remove the extra copies, then press the swords again.</p>`;

// An unexpected Python failure leads with its last line and the deepest place it happened (Discord, Nov 15: a
// screenshot showed only the top of a long traceback, so the cause stayed unknown), then the full trace.
// Picks the last readable error line from a Python traceback.
const friendlyError = error => {
  const text = error?.message || String(error),
    matches = [...text.matchAll(/(?:ValueError|RuntimeError|Error):\s*([^\n]+)/g)];
  if (matches.length) return matches.at(-1)[1].trim();
  if (!/Traceback \(most recent call last\)/.test(text)) return text;
  const lines = text
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean),
    frames = [...text.matchAll(/File "([^"]+)", line (\d+), in (\S+)/g)],
    deep = frames.at(-1);
  return `${lines.at(-1)}${deep ? ` (${deep[1].split('/').pop()} line ${deep[2]}, ${deep[3]})` : ''}\n\n${text}`;
};

// A card pressed this long is inspected; moving more than HOLD_SLOP_PX first cancels it.
const HOLD_MS = 500,
  HOLD_SLOP_PX = 10;
// How long the resize listener waits before checking the split view again.
const RESIZE_DEBOUNCE_MS = 200;
// renderSoon's fallback when a WebView holds animation frames back.
const RENDER_FALLBACK_MS = 100;
// How long the finale's random rule pick is shown before the host settles it.
const FINALE_ROLL_MS = 1700;
// A shop cart is sent this long after the last tap, so a burst of taps is one message.
const CART_DELAY_MS = 250;
// How long the room list request may take.
const ROOM_LIST_TIMEOUT_MS = 10000;
// Every BOSS_EVERY-th duel of a run is a boss duel (content.py BOSS_EVERY).
const BOSS_EVERY = 3;
// Copies of one card a deck may hold without relics that change it.
const MAX_COPIES = 3;
// EDOPro TYPE_FUSION (0x40): Fusion Monsters go to the Extra Deck.
const TYPE_FUSION = 64;
// Markup of a [data-tag] button; `extra` is more attributes.
const button = (text, action, extra = '') => `<button data-tag="${action}" ${extra}>${text}</button>`;
const exitIcon =
  '<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';

// localStorage 'tag-active-room' (the name must stay): the room the player is in (code, character, variant, level, mode,
// started, plus `at` = when saved), kept ROOM_MEMORY = 24 hours so the game can offer to rejoin it after a restart.
const ROOM_KEY = 'tag-active-room',
  ROOM_MEMORY = 86400000;
// savedRoom / rememberRoom / forgetRoom: read, write and clear ROOM_KEY (a blocked localStorage is ignored).
const savedRoom = () => {
  try {
    return JSON.parse(localStorage.getItem(ROOM_KEY) || 'null');
  } catch {
    return null;
  }
};
const rememberRoom = room => {
  try {
    localStorage.setItem(ROOM_KEY, JSON.stringify({ ...room, at: Date.now() }));
  } catch {}
};
const forgetRoom = () => {
  try {
    localStorage.removeItem(ROOM_KEY);
  } catch {}
};
// `content`, `profile` and the callbacks (dialog, inspect, showRewards, onDuel, onExit ...) come from mobile.js; `backend` is
// the Python bridge. State: screen, view (the last room view from the host), session (the connection), selection (ticked
// shop items), working (a request is in flight).
export class TagUI {
  // Card records by id: deck and trade views look cards up inside filters and sorts.
  cardById(id) {
    if (this.cardIndex?.source !== this.content.cards)
      this.cardIndex = { source: this.content.cards, byId: new Map(this.content.cards.map(card => [card.id, card])) };
    return this.cardIndex.byId.get(id);
  }

  constructor({
    askCopycat = async () => {},
    spinOff = () => false,
    sound = () => {},
    tickSound = () => {},
    stopTick = () => {},
    root,
    content,
    profile,
    backend,
    image,
    inspect,
    inspectPack,
    dialog,
    showRewards,
    showScorecard,
    openPacks,
    onGoldenCards = () => {},
    onDuel,
    onExit,
    onBack = async () => {},
    onView = () => {},
    onStatus = () => {},
    sleeve = () => null,
    randomCards = null,
    onRunMark = () => {},
    onSpectate = () => {}
  }) {
    Object.assign(this, {
      askCopycat,
      spinOff,
      sound,
      tickSound,
      stopTick,
      root,
      content,
      profile,
      backend,
      image,
      inspect,
      inspectPack,
      dialog,
      showRewards,
      showScorecard,
      openPacks,
      onGoldenCards,
      onDuel,
      onExit,
      onBack,
      onView,
      onStatus,
      sleeve,
      randomCards,
      onRunMark,
      onSpectate
    });
    this.desktop = !!new URLSearchParams(location.search).get('desktop');
    this.screen = 'select';
    this.joinCode = '';
    this.character = profile.unlocked[0] ?? 0;
    this.level = rememberedLevel(profile, this.character);
    this.tab = 'deck';
    this.deckFilter = 'All';
    this.deckSort = savedDeckSort(TAG_DECK_SORTS);
    this.deckStatus = savedDeckStatus();
    this.packQueue = Promise.resolve();
    this.selection = new Set();
    this.status = '';
    this.working = false;
    this.alive = true;

    this.click = e => {
      const el = e.target.closest('[data-tag]');
      if (!el || !this.alive) return;
      e.stopImmediatePropagation();
      if (this.dragged) return;
      if (el.dataset.tag === 'character') this.sound('flip', 0.25);
      else if (el.dataset.tag === 'start') this.sound('activate', 0.4);
      this.action(el.dataset.tag, el).catch(error => this.error(error));
    };

    document.addEventListener('click', this.click, true);

    this.cancelTradeHold = () => clearTimeout(this.tradeHold);
    this.down = e => {
      this.cancelTradeHold();
      this.origin = [e.clientX, e.clientY];
      this.dragged = false;
      const el = e.target.closest('[data-tag="trade-card"], [data-tag="trade-request"], [data-tag="card"]');
      if (el && !el.disabled && e.button === 0)
        this.tradeHold = setTimeout(() => {
          this.dragged = true;
          this.inspect(Number(el.dataset.id), el.dataset.tag === 'card' ? Number(el.dataset.index) : null);
        }, HOLD_MS);
    };
    this.move = e => {
      if (this.origin && Math.hypot(e.clientX - this.origin[0], e.clientY - this.origin[1]) > HOLD_SLOP_PX) {
        this.dragged = true;
        this.cancelTradeHold();
      }
    };

    root.addEventListener('pointerup', this.cancelTradeHold);
    root.addEventListener('pointercancel', this.cancelTradeHold);
    root.addEventListener('scroll', this.cancelTradeHold, true);

    // UI Scale zooms the page, so the visible height is divided by --ui-scale like sizeModalViewport in mobile.js (2026-11-20).
    this.viewport = () => {
      const scale = parseFloat(document.documentElement?.style?.getPropertyValue('--ui-scale')) || 1;
      root.style.setProperty('--tag-visible-height', (window.visualViewport?.height || innerHeight) / scale + 'px');
    };
    this.viewport();
    window.visualViewport?.addEventListener('resize', this.viewport);
    window.addEventListener('ygo-ui-scale', this.viewport);

    this.context = e => {
      const el = e.target.closest('[data-tag="trade-card"], [data-tag="card"], [data-tag="pack"]');
      if (!el || !this.alive) return;
      e.preventDefault();
      if (e.button !== 2 || e.pointerType === 'touch' || el.disabled) return;
      this.cancelTradeHold();
      if (el.dataset.tag === 'pack') this.action('pack', el).catch(error => this.error(error));
      else this.inspect(Number(el.dataset.id), el.dataset.tag === 'card' ? Number(el.dataset.index) : null);
    };
    root.addEventListener('contextmenu', this.context);

    root.addEventListener('pointerdown', this.down);
    root.addEventListener('pointermove', this.move);
    this.render();
  }

  // Connection stats for net-status.js (null when there is no session).
  netStatus() {
    const stats = this.session?.stats();
    return stats
      ? {
          online: stats.route !== 'connecting',
          partnerOnline: stats.linked,
          rtt: stats.rtt,
          route: stats.route,
          partner: this.view?.duel?.mode === 'pvp' ? 'Opponent' : 'Teammate'
        }
      : null;
  }
  // Shows an error as the status line and reports it to mobile.js; a server-trouble reason replaces it once known.
  error(error) {
    this.status = friendlyError(error);
    this.onStatus('error', this.status);
    if (this.view?.phase !== 'duel') this.render();
    // Server trouble gets a plain reason (online-status.js), shown as soon as it is known.
    // A working server hands the raw message back: keep the short one (Discord Nov 15: a 4-copies deck showed a Python traceback).
    const shown = this.status,
      raw = String(error?.message || error || '');
    void explainOnlineError(error).then(text => {
      if (!this.alive || text === raw || text === shown || this.status !== shown) return;
      this.status = text;
      this.onStatus('error', text);
      if (this.view?.phase !== 'duel') this.render();
    });
  }

  // The page frame (title with room code, tools, exit button) around `body`.
  header(body, tools = '', classes = '') {
    return `<div class="page tag-page ${classes}"><header><h2>Tag duels${this.session?.code ? ' · ' + this.session.code : ''}</h2><div class="tools">${chatSlot('landscape')}${tools} ${button(exitIcon, 'exit', 'class="navigation-icon-button" aria-label="Exit" title="Exit"')}</div></header>${this.status ? `<div class="tag-status" role="status">${esc(this.status)}</div>` : ''}${body}${this.session && (this.session.seat ?? this.session.peer.seat) === 0 && (!this.view || this.view.phase === 'lobby') ? `<footer class="settings-footer">${button('Back', 'back')}</footer>` : ''}</div>`;
  }

  // Wide screens: the deck tab splits into Deck and Collection panes, like solo (mobile.js checkDraftSplit).
  checkDeckSplit() {
    if (!this.deckSplitResize && typeof window !== 'undefined' && window.addEventListener) {
      this.deckSplitResize = true;
      let timer = 0;
      window.addEventListener(
        'resize',
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => this.checkDeckSplit(), RESIZE_DEBOUNCE_MS);
        },
        { passive: true }
      );
    }
    const host = tagDeckArea(this.root),
      area = host?.querySelector('.draft-card-scroll');
    if (!area) return;
    if (updateDeckSplit(this, host)) this.render();
  }
  // After a duel only the type tab and the search reset; the reset button (all) also restores the default Sort and Deck status.
  resetDeckFilters(all = true) {
    resetDeckFilters(this, 'tag-deck', all);
  }
  // Deck taps redraw on the next frame, so taps queued behind a slow redraw share one; the timer covers a WebView that holds frames back.
  renderSoon() {
    if (this.renderFrame) return;
    const run = () => {
      if (!this.renderFrame) return;
      clearTimeout(this.renderTimer);
      this.renderFrame = 0;
      if (this.alive) this.render();
    };
    this.renderFrame = requestAnimationFrame(run);
    this.renderTimer = setTimeout(run, RENDER_FALLBACK_MS);
  }
  // Redraws the whole Tag screen now (cancels a pending renderSoon).
  render() {
    if (this.renderFrame) {
      cancelAnimationFrame(this.renderFrame);
      clearTimeout(this.renderTimer);
      this.renderFrame = 0;
    }

    this.updateRoomBadge();
    syncOnlineChat(this);

    const scroll = saveDeckScroll(tagDeckArea(this.root)),
      trade = tradeScroller(this.root)?.scrollTop;

    this.renderContent();
    fitButtonLabels(this.root);

    restoreDeckScroll(tagDeckArea(this.root), scroll);
    const tradeArea = tradeScroller(this.root);
    if (tradeArea && trade) tradeArea.scrollTop = trade;
    this.checkDeckSplit();
  }

  // The boss-reward screen where the players pick a shadow relic.
  cursed() {
    const view = this.view,
      offer = view.run.cursed_offer,
      disabled = this.working || view.seat !== 0 || view.paused ? 'disabled' : '';

    this.root.innerHTML = `<section class="cursed-reward"><header><small>BOSS DEFEATED</small><h1>${!offer.picked ? 'Choose a shadow relic' : offer.picked.length > 1 ? 'Choose a third shadow relic' : 'Choose a second shadow relic'}</h1><p>${view.seat !== 0 ? 'Your teammate is choosing your shared relic.' : offer.picked ? 'Champion Trophy: choose 1 more, or skip it.' : 'Choose 1 relic for your shared pool.'}</p><p class="cursed-standing">${Number(view.run.lp || 0).toLocaleString()} LP · ${Number(view.run.gold || 0).toLocaleString()} coins</p></header><div class="cursed-options">${offer.options
      .map(key => {
        const [name, , text] = this.content.artifacts[key];
        return `<article><h2>${esc(name)}</h2>${relicArtwork(relicImage(this.content.artifactInfo[key].art))}${cursedMarkup(key, text, this.content.artifactInfo[key]?.parts)}${fusionHint(this.content, key)}${button('Choose relic', 'cursed-choose', `data-relic="${key}" ${disabled}`)}</article>`;
      })
      .join(
        ''
      )}</div><footer>${button('Reroll · Rerolls: ' + offer.rerolls_left, 'cursed-reroll', disabled || !offer.rerolls_left ? 'disabled' : '')}${offer.picked ? button(offer.picked.length > 1 ? 'Skip third relic' : 'Skip second relic', 'cursed-skip', disabled) : canSkipShadow(view.run, this.content) ? button('Skip shadow relic', 'cursed-skip', disabled) : ''}</footer></section>`;
    // Which battle this is (Discord, Septarium, 2026-11-21): the same VICTORIES strip as the opponent and shop screens.
    mountRunProgress(this.root.querySelector('.cursed-reward'), view.run, {
      content: this.content,
      dialog: (title, html) => this.dialog(title, html)
    });
  }

  // Tells the host this player has seen a received trade.
  async acknowledgeTrade() {
    const trade = this.view?.trade;
    if (this.tradeAckPending || trade?.status !== 'received' || trade.ack[this.view.seat]) return;

    this.tradeAckPending = true;

    try {
      await this.session.request('trade-ack', { id: trade.id });
      document.querySelector('#modal')?.close();
    } finally {
      this.tradeAckPending = false;
      this.render();
    }
  }

  // Each player's profile lives in the host's room while they play (wins, levels, sleeves); it reached the device only on
  // Exit, so closing the app after a run lost that run's progress (Discord, 2026-11-18: Twin-Headed Thunder Dragon sleeve
  // missing after Tag wins with two duelists). Now it is saved whenever it changes, compared by a few cheap counters.
  saveProfile(profile) {
    if (!profile || typeof this.backend !== 'function') return;
    const key = JSON.stringify([
      profile.wins,
      profile.victories,
      profile.runs,
      profile.won_as,
      profile.character_levels,
      (profile.sleeves_earned || []).length,
      (profile.sleeve_marks || []).length,
      (profile.run_history || []).length,
      profile.fused_relics?.length
    ]);
    if (this.savedProfileKey === undefined) {
      this.savedProfileKey = key;
      return;
    }
    if (key === this.savedProfileKey) return;
    this.savedProfileKey = key;
    Promise.resolve(this.backend('tag-profile', profile)).catch(() => {});
  }

  // The small room-code badge shown while in a room.
  updateRoomBadge() {
    const code = this.session?.code;
    if (!code) {
      this.roomBadge?.remove();
      this.roomBadge = null;
      return;
    }

    if (!this.roomBadge) {
      this.roomBadge = document.createElement('div');
      this.roomBadge.className = 'tag-room-code';
      document.body.append(this.roomBadge);
    }

    this.roomBadge.textContent = 'ROOM ' + code;
    this.roomBadge.setAttribute('aria-label', 'Room code ' + code);
  }

  // The finale setup screen: chooses how relics work in the final duel (none, draft, ...).
  renderFinale() {
    const view = this.view,
      finale = view.finale,
      disabled = this.working || view.paused || !this.session.connected;

    const modes = [
      ['none', 'No relics', 'Both players duel without relics.'],
      ['draft', 'Draft relics', 'Player A picks first, then alternate until every shared relic is taken.'],
      ['all', 'All relics', 'Both players receive every relic the team owned.']
    ];

    let body;

    if (finale.status === 'resolving') {
      const labels = finale.mode_votes.map(vote => modes.find(mode => mode[0] === vote)[1]),
        winner = modes.find(mode => mode[0] === finale.mode)[1];
      body = `<h1>Choosing duel rules</h1><div class="finale-mode-roll"><span>${esc(labels[0])}</span><span>${esc(labels[1])}</span><strong>${esc(winner)}</strong></div><p>Random pick between your two choices · 8,000 LP each</p>`;
      if (view.seat === 0 && !disabled && !this.finaleRollTimer)
        this.finaleRollTimer = setTimeout(async () => {
          try {
            if (this.alive && this.view?.finale?.status === 'resolving') await this.session.request('finale-resolve');
          } catch (error) {
            this.error(error);
          } finally {
            this.finaleRollTimer = null;
          }
        }, FINALE_ROLL_MS);
    } else if (finale.status === 'choosing')
      body = `<h1>Final duel rules</h1><p>8,000 LP each. Pick a mode. Different choices are settled by a random draw.</p><div class="finale-modes">${modes.map(([key, label, text]) => button(`<b>${label}</b><span>${text}</span><small>${finale.mode_votes?.[view.seat] === key ? 'Your choice ✓ ' : ''}${finale.mode_votes?.[1 - view.seat] === key ? 'Opponent’s choice ✓' : ''}</small>`, 'finale-mode', `data-mode="${key}" ${disabled ? 'disabled' : ''}`)).join('')}</div>`;
    else {
      // A relic's tile in the final duel's relic draft.
      const relic = key => {
        const relic = this.content.artifacts[key];
        return `${relicArtwork(relicImage(this.content.artifactInfo[key].art))}<b>${esc(relic[0])}</b><span>${esc(relic[2])}</span>`;
      };
      body = `<h1>Draft your relics</h1><p>8,000 LP each · ${finale.turn === view.seat ? 'Your pick' : 'Opponent’s pick'} · ${finale.remaining.length} remaining</p><div class="finale-relics">${finale.remaining.map(i => button(relic(finale.pool[i]), 'finale-pick', `data-index="${i}" ${disabled || finale.turn !== view.seat ? 'disabled' : ''}`)).join('')}</div><p>Your picks: ${finale.picks[view.seat].map(key => esc(this.content.artifacts[key][0])).join(', ') || 'None yet'}</p><p>Opponent’s picks: ${finale.picks[1 - view.seat].map(key => esc(this.content.artifacts[key][0])).join(', ') || 'None yet'}</p>`;
    }

    this.root.innerHTML = this.header(`<section class="tag-ending finale-setup">${body}</section>`);
  }

  // Chooses what to draw for the current phase of the view (lobby, draft, shop, trade, duel results ...).
  renderContent(skipTrade = false) {
    if (!this.view || this.view.phase === 'lobby') {
      this.renderLobby();
      return;
    }

    const view = this.view,
      run = view.run,
      characterInfo = this.content.characters[run.character],
      waiting = view.paused || !this.session.connected;

    if (view.phase === 'duel') return;

    if (!skipTrade && view.trade && view.trade.status !== 'idle') {
      this.renderTrade();
      return;
    }

    if (['complete', 'gameover'].includes(view.phase)) {
      const finale = view.finale || {},
        available = view.phase === 'complete' && finale.status === 'available',
        voted = finale.votes?.[view.seat];
      // After the final 1v1 the team can loop, like a solo run after the champion (user, 2026-11-12). Skipping the 1v1 ends the
      // run, and the offer says so up front (user, 2026-11-13).
      const loopable = view.phase === 'complete' && finale.status === 'finished',
        loopVoted = !!view.loopVotes?.[view.seat],
        loopOther = !!view.loopVotes?.[1 - view.seat];
      const loopOffer = loopable
        ? `<div class="tag-finale-offer tag-loop-offer"><h2>Start loop ${(view.loop || 0) + 2}?</h2><p>Keep your decks, relics and coins and face nine new duels. Both players must agree.</p><p>${loopVoted ? 'You are ready. Waiting for your partner…' : loopOther ? 'Your partner wants to keep going!' : 'Or exit to end the run here.'}</p><div>${button(loopVoted ? 'Cancel readiness' : 'Start next loop', 'loop-vote', `class="primary" ${this.working || waiting ? 'disabled' : ''}`)}</div></div>`
        : '';

      if (['choosing', 'resolving', 'drafting'].includes(finale.status)) {
        this.renderFinale();
        return;
      }

      const skipped =
        view.phase === 'complete' && finale.status === 'skipped'
          ? '<p class="tag-loop-key">The final 1v1 was skipped, so the run ends here.</p>'
          : '';
      const result =
        finale.status === 'finished'
          ? `<h2>${finale.winner === null ? 'Final duel: Draw' : finale.winner === view.seat ? 'You won the final duel' : 'Your opponent won the final duel'}</h2><p>Your shared campaign victory is saved.</p>`
          : '';

      this.root.innerHTML = this.header(
        `<section class="tag-ending"><h1>${view.phase === 'complete' ? 'Run complete' : 'Run ended'}</h1><div class="tag-run-card-slot"></div>${result}${skipped}${available ? `<div class="tag-finale-offer"><h2>One last duel?</h2><p>Face each other in an optional 1v1 with your final decks and 8,000 LP each. Both players must agree, then choose how relics work.</p><p class="tag-loop-key">Play it to unlock the next loop.</p><p>${voted ? 'You are ready. Waiting for your opponent…' : finale.votes?.[1 - view.seat] ? 'Your opponent wants to duel!' : 'Win or lose, your campaign is complete.'}</p><div>${button(voted ? 'Cancel readiness' : 'Play final 1v1', 'finale-vote', `class="primary" ${this.working || waiting ? 'disabled' : ''}`)}${button('Skip — end the run', 'finale-skip', this.working || waiting ? 'disabled' : '')}</div></div>` : ''}${loopOffer}${button('Exit', 'exit')}</section>`
      );
      this.endCard(run);
      return;
    }

    // The deck editor opens over the shop too, and its arrow leads back there (user, 2026-11-08).
    const inShop = view.phase === 'shop';

    // Dueling Engine views its fixed deck here read-only (Discord 2026-11-29, Eriko); Copycat mirrors its teammate's deck.
    if (inShop) {
      if (run.cursed_offer) {
        this.cursed();
        return;
      }
      if (this.tab !== 'deck' || characterInfo.copycat) {
        this.shop();
        return;
      }
    }

    if (characterInfo.copycat) this.tab = 'opponents';

    const locked = view.ready[view.seat],
      fixed = fixedDeck(run, characterInfo);

    const mainCount = run.selected.filter(i => !(this.cardById(run.pool[i])?.data.type & TYPE_FUSION)).length,
      validSize =
        fixed ||
        (mainCount >= deckMinimum(run, this.content.characters[run.character]) &&
          mainCount <= deckMaximum(run, this.content.characters[run.character]));

    const lockedCount = view.ready.filter(Boolean).length;

    // Both players see one opponent list. The swords lock a player in at once; the teammate's pick is marked and closed.
    const partner = this.content.characters[view.characters?.[1 - view.seat]],
      partnerName = esc(partner?.name || 'Your teammate'),
      mine = locked ? view.opponents[view.seat] : null,
      theirs = view.ready[1 - view.seat] ? view.opponents[1 - view.seat] : null,
      boss = (run.round + 1) % BOSS_EVERY === 0,
      minimum = deckMinimum(run, this.content.characters[run.character]);

    const ready =
      this.tab === 'deck'
        ? `<button class="tag-choose-opponent deck-count-arrow" data-tag="opponents" ${!validSize && !inShop ? 'disabled' : ''} aria-label="${mainCount}/${minimum}+ main deck cards — ${inShop ? 'Back to shop' : 'Next duel'}"><span><span class="tag-next-label"><strong>${mainCount}/${minimum}+</strong></span></span></button>`
        : `<footer class="tag-lock-in">${chatSlot('portrait')}${characterInfo.copycat ? '' : button(fixed ? 'View deck' : 'Edit deck', 'deck', 'class="tag-edit-deck"')}<span role="status" aria-live="polite">${lockedCount}/2 players locked in</span>${mine !== null ? button('Unlock', 'unready', `class="primary" ${waiting || this.working ? 'disabled' : ''}`) : ''}<small>${waiting ? 'Waiting for connection to your teammate.' : !validSize && mine === null ? `${mainCount} main cards; you need ${minimum}–60. Edit your deck first.` : mine !== null ? (theirs !== null ? 'Both players are locked in.' : `Locked in · waiting for ${partnerName}. Editing your deck unlocks your pick.`) : `Press ${swordsIcon('inline-swords')} on ${boss ? 'a boss' : 'an opponent'} to lock in your deck and pick.`}</small></footer>`;

    const tools = `<span>${esc(characterInfo.name)} · ${run.lp.toLocaleString()} LP</span>`;

    const lookup = id => this.cardById(id),
      main = mainCount;

    // ★ in the search window keeps this player's cards marked Yes (user, 2026-11-20).
    searchMarks('tag-deck', () => this.view?.run);
    // Shared with Draft Duels (deck-editor-view.js); the order holds still while cards are tapped.
    const order = deckOrder(this, {
        pool: run.pool,
        selected: run.selected,
        lookup,
        run,
        info: this.content.artifactInfo,
        searchKey: 'tag-deck'
      }),
      inDeck = new Set(run.selected),
      name = i => lookup(run.pool[i])?.name || '';

    // Pool card i as a deck editor tile (selected and golden-card marks).
    const cardMarkup = i =>
        markTile(
          deckCardMarkup(
            `<button class="cardbtn ${run.selected.includes(i) ? 'selected' : ''} ${[...(run.golden_cards || []), run.golden_card].includes(run.pool[i]) ? 'golden-card' : ''}" data-tag="card" data-index="${i}" data-id="${run.pool[i]}"><img src="${this.image(run.pool[i])}" draggable="false"><span>${esc(name(i))}</span>${[...(run.golden_cards || []), run.golden_card].includes(run.pool[i]) ? '<span class="golden-sleeve-mark" title="Golden Sleeve">★</span>' : ''}</button>`,
            lookup(run.pool[i]),
            run,
            i,
            this.content.artifactInfo
          ),
          run,
          run.pool[i]
        ),
      cards = deckCardsArea(this, order, run.selected, cardMarkup, {
        run,
        attr: 'data-index',
        extra: 'data-tag="card"',
        locked: !!fixed,
        limit: run.artifacts?.includes('broken_limiter')
          ? null
          : run.artifacts?.includes('cursed_singleton_pact')
            ? 1
            : MAX_COPIES
      });

    const bossCost = bossRerollPrice(run),
      known = i => boss || hasSpyglass(run) || (run.revealed_opponents || []).includes(i);
    const opponents = run.routes
      .map(i => {
        const opponent = this.content.characters[i],
          reward = run.route_rewards[i],
          pack = this.content.packs.find(candidate => candidate.id === reward?.pack),
          taken = theirs === i,
          picked = mine === i,
          name = known(i) ? esc(opponent?.name || 'opponent') : 'this opponent';
        const badges =
          picked || taken
            ? `<div class="tag-pick-badges">${picked ? '<span class="tag-pick you">You · locked in</span>' : ''}${taken ? `<span class="tag-pick partner"><img src="assets/${esc(partner?.sprite || '')}" alt="">${partnerName} · locked in</span>` : ''}</div>`
            : '';
        // Either player rerolls either boss, one at a time, while nobody is locked in on it.
        const reroll = boss
          ? `<button class="tag-boss-reroll" data-tag="boss-reroll" data-id="${i}" ${waiting || this.working || picked || taken || run.gold < bossCost ? 'disabled' : ''} aria-label="Reroll ${name} for ${bossCost} coins"><span class="boss-reroll-label"><span aria-hidden="true">↻</span> REROLL</span><span class="boss-reroll-price"><img src="assets/ui/coins.png" alt="Coins"><strong>${bossCost}</strong></span></button>`
          : '';
        const swords = `<button class="primary tag-swords ${picked ? 'locked' : ''}" data-tag="lock-opponent" data-id="${i}" aria-pressed="${picked}" aria-label="${picked ? 'Unlock ' + name : taken ? partnerName + ' is locked in on ' + name : 'Lock in ' + name}" ${waiting || this.working || taken ? 'disabled' : ''}>${swordsIcon('start-swords')}<span class="start-label">${picked ? 'Locked in ✓' : taken ? 'Teammate’s pick' : 'Lock in'}</span></button>`;
        return `<section data-encounter="${i}" class="opponent tag-opponent ${picked ? 'selected' : ''} ${taken ? 'teammate-pick' : ''}">${encounterPortrait(this.content, run, i, { revealAttr: 'data-id', disabled: waiting, tag: true })}${badges}<small>${run.challenge_level >= 1 ? 'Challenge LVL ' + run.challenge_level + ' · 8,000 LP' : run.round === 0 ? 'Practice duel · 3,000 LP' : 'Duel ' + (run.round + 1)}</small><div class="reward shop-category${reward?.relic ? ' has-relic-chip' : ''}"${shopCategoryAttrs(reward)}><img class="boost-icon" src="${rewardIcon(reward?.key)}" alt=""><span>SHOP BOOST<br><b>${esc(reward?.label || '')}</b>${shopCategoryHint(reward)}</span>${routeRelicChip(this.content, reward)}</div>${pack ? `<div class="reward"><img data-tag="pack" data-pack="${pack.id}" src="assets/packs/${pack.id}.jpg" alt="${esc(pack.name)}"><span>GUARANTEED PACK<br>${esc(pack.name)}${isFavouritePack(pack.id) ? ' <span class="pack-fav-mark" title="Favourite pack" aria-label="Favourite pack">★</span>' : ''}</span></div>` : ''}${curseIcons(this.content, run.route_curses?.[i] || [], true)}${hasSpyglass(run) ? button('View deck', 'peek-deck', `data-id="${i}"`) : ''}${reroll}${swords}</section>`;
      })
      .join('');
    const wallet = `<div class="boss-economy"><div class="boss-wallet" aria-label="${coinLabel(run.gold)} coins"><img src="assets/ui/coins.png" alt=""><div><small>TEAM COINS</small><strong>${coinLabel(run.gold)}</strong></div></div></div>`;
    const pickLine =
      mine !== null && theirs !== null
        ? 'Both players are locked in'
        : mine !== null
          ? `Locked in · waiting for ${partnerName}`
          : theirs !== null
            ? `${partnerName} is locked in on ${known(theirs) ? esc(this.content.characters[theirs]?.name || 'an opponent') : 'an opponent'} · pick another`
            : boss
              ? 'Both bosses are on both screens · each player locks in one'
              : 'Choose your next opponent';
    // Every opponent pick shows the team's coins, not only the boss pick: Reveal costs coins (Discord 2026-11-29, Nori).
    const coinsLine = `<span class="tag-boss-coins"> · Team coins ${coinLabel(run.gold)}</span>`;

    const body =
      this.tab === 'deck' && characterInfo.copycat
        ? `<section class="tag-hidden-deck"><img src="assets/card-back.jpg" alt="Hidden deck"><h2>${characterInfo.copycat ? "Copy of opponent's deck" : 'Chosen reward deck'}</h2></section>${bountyBanner(run)}`
        : this.tab === 'deck'
          ? `<div class="scroll draft-scroll tag-deck-scroll"><div class="draft-summary"><div><p class="draft-count">${main} / ${deckMinimum(run, this.content.characters[run.character])}+ minimum main ${deckKindsMarkup(run.selected.map(i => Number(lookup(run.pool[i])?.data.type)).filter(type => !(type & TYPE_FUSION)))} · ${extraDeckMarkup(run.selected.length - main)} · ${run.artifacts.includes('broken_limiter') ? 'No copy limit (Broken Limiter).' : 'Maximum three copies.'}${/* 50K survey, Dec 10: Attribute/Type counts as in solo */ deckTraitsLine(run.selected.map(i => lookup(run.pool[i])).filter(card => card && !(card.data.type & TYPE_FUSION)))}</p><p class="draft-inspect-help">${fixed ? 'Fixed deck is read-only.' : locked ? 'Locked in · tapping a card unlocks your pick' : 'Tap to select · Hold to inspect'}</p></div></div>${bountyBanner(run)}${deckToolbar(this, { searchKey: 'tag-deck', sorts: TAG_DECK_SORTS, idPrefix: 'tag', action: (label, name, attrs) => button(label, name, attrs) })}${cards}</div>`
          : `${boss ? bossBanner(run) + wallet : ''}<div class="tag-draft-controls" role="status" aria-live="polite">${pickLine}${coinsLine}</div><div class="routes tag-routes">${opponents}</div>`;

    // The shop's deck editor trades too (user, 2026-11-23; AngelSad on Discord looked for it there on 2026-11-22).
    const tradeVote =
      this.tab === 'deck' && run.round > 0 && view.trade?.available !== false
        ? button(
            view.trade?.status === 'received'
              ? 'Cards received'
              : `Trade ${view.trade?.votes.filter(Boolean).length || 0}/2${view.trade?.votes[view.seat] ? ' ✓' : ''}`,
            view.trade?.status === 'received' ? 'trade-receipt' : 'trade-vote',
            `class="tag-trade-vote" ${waiting || this.working ? 'disabled' : ''}`
          )
        : '';
    const tradeTool = (inShop ? button('Back to shop', 'shop-back', 'class="tag-back-shop"') : '') + tradeVote;

    this.root.innerHTML = this.header(
      body + ready,
      tools +
        tradeTool +
        (this.tab === 'deck' && !fixed && !this.isCollector
          ? button(
              `<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${floppyIcon}</svg>`,
              'deck-slots',
              'class="navigation-icon-button" aria-label="Saved decks" title="Saved decks"'
            )
          : '') +
        (this.tab === 'deck'
          ? button(relicEyeIcon, 'relics', 'class="navigation-icon-button" aria-label="Relics" title="Relics"')
          : ''),
      'tag-offline-draft' + (boss && this.tab !== 'deck' ? ' boss' : '')
    );
    if (this.tab !== 'deck')
      mountRunProgress(this.root.querySelector('.tag-page'), run, {
        content: this.content,
        dialog: (title, html) => this.dialog(title, html)
      });

    // Both bosses spin together; after a reroll only the new boss spins.
    if (boss && this.tab !== 'deck' && !inShop) {
      const key = JSON.stringify([run.round, run.routes]);
      if (this.bossRevealKey !== key) {
        const seen = this.bossSeen?.round === run.round ? this.bossSeen.routes : [],
          fresh = run.routes.filter(i => !seen.includes(i));
        this.bossRevealKey = key;
        this.bossSeen = { round: run.round, routes: [...run.routes] };
        playEncounterReveal({
          content: this.content,
          run,
          voice: bossNameVoice,
          opponents: fresh.length ? fresh : run.routes,
          slot: true,
          ...(this.spinOff() ? { reduced: true } : {}),
          sound: this.sound,
          tickSound: this.tickSound,
          stopTick: this.stopTick,
          active: () => this.alive && this.view?.phase === 'draft'
        }).catch(error => this.error(error));
      }
    }

    if (this.tab === 'deck')
      deckReadyFeedback(this.root, main, deckMinimum(run, this.content.characters[run.character]), this);

    wireDeckToolbar(this.root, this, {
      searchKey: 'tag-deck',
      cards: () => run.pool.map(lookup),
      idPrefix: 'tag',
      render: () => this.render()
    });
  }

  // Reopening Tag after a reload or app restart goes straight back into a run in progress, with the same seat token and
  // character, so nobody has to type the room code again (2026-11-03). Leaving a room deletes its token, which ends this.
  // Tag save slots (user, 2026-11-29): Host opens this window. An empty slot starts a new run there; a slot holding a run
  // asks whether to continue it (a new room, whoever joins plays Player 2) or overwrite it with a new run.
  async tagSlotsWindow(quick = false) {
    const slots = await this.backend('tag-slots');
    this.tagSlotList = slots;
    // One save slot button: its duelists, level and loop, or "Empty". Its data-tag says what a tap does: Quick Match
    // slot, continue/overwrite choice for a used slot, or host on an empty one.
    const card = slot => {
      const run = slot.run,
        duelists = run ? run.characters.map(i => this.content.characters[i]) : [];
      const detail = run
        ? `${duelists.map(duelist => esc(duelist?.name || '?')).join(' & ')}<br>${run.easy ? 'Easy' : 'Level ' + (run.challenge_level ?? 0)}<br>Loop ${(run.loop || 0) + 1} · Duel ${Math.min(9, (run.round || 0) + 1)}/9<br>${Number(run.lp || 0).toLocaleString()} LP<br><small>Last played: ${esc(lastPlayed(run.last_played_at))}</small>`
        : 'Empty';
      return `<button class="save-slot tag-save-slot" data-tag="${quick ? 'quick-slot' : run ? 'slot-choice' : 'host-slot'}" data-slot="${slot.slot}"><span class="slot-number">Slot ${slot.slot}</span><span class="slot-portrait">${duelists.map(duelist => (duelist ? `<img src="assets/${duelist.sprite}" alt="${esc(duelist.name)}">` : '')).join('')}</span><span class="slot-detail">${detail}</span><b class="slot-action">${quick ? 'Overwrite' : run ? 'Continue or overwrite' : 'Start here'}</b></button>`;
    };
    // Quick Match (user, 2026-12-10): a matched run goes in the first empty slot; with all three full, the player picks
    // the one to overwrite before searching (used only if they end up hosting).
    if (quick)
      this.dialog(
        'Quick Match',
        `<p>All three Tag save slots are full. Choose the one to overwrite if you end up hosting.</p><div class="save-slot-grid">${slots.map(card).join('')}</div>`
      );
    else
      this.dialog(
        'Choose a save slot',
        `<div class="save-slot-grid">${slots.map(card).join('')}</div><p>Your Tag run is saved on your device in this slot. Only the host keeps the save.</p>`
      );
  }
  // Asks to continue or overwrite a full save slot.
  slotChoiceWindow(slot) {
    const run = this.tagSlotList?.find(entry => entry.slot === slot)?.run;
    if (!run) return;
    this.dialog(
      `Save slot ${slot}`,
      `<p>This slot already holds a Tag run. Continue it, or overwrite it with a new run?</p><p>Continuing opens a new room with a new code. Whoever joins plays Player 2 and continues their deck.</p><div class="tag-slot-choice">${button('Back', 'host-pick')}${button('Overwrite', 'host-slot', `data-slot="${slot}"`)}${button('Continue', 'resume-slot', `class="primary" data-slot="${slot}"`)}</div>`
    );
  }
  // Quick Match driver (quick-match.js). The host makes a private room with the queue's settings (Easy, or the lower LVL)
  // in the chosen save slot; the others join with the code. A room nobody reached is left like the lobby's Back.
  startQuickMatch(slot) {
    this.quick?.cancel();
    this.quick = new QuickMatch({
      mode: 'tag',
      attr: 'data-tag',
      dialog: (title, html) => this.dialog(title, html),
      endpoint: () => this.endpoint(),
      ticket: () => ({
        id: deviceQueueId(),
        name: this.content.characters[this.character]?.name || '',
        character: this.character,
        level: this.level,
        easy: !!this.easy,
        mode: this.mode || '',
        version: roomVersion(replayVersion)
      }),
      nameOf: player => this.content.characters[player.character]?.name || player.name || '',
      portrait: player => {
        const characterInfo = this.content.characters[player.character];
        return characterInfo ? `<img src="assets/${esc(characterInfo.sprite)}" alt="">` : '';
      },
      host: async settings => {
        this.easy = !!settings.easy;
        this.mode = settings.mode || '';
        if (Number.isInteger(settings.level)) this.level = settings.level;
        this.hostSlot = slot;
        this.resumeSlot = this.resumeRun = null;
        this.quickHosting = true;
        try {
          await this.action('host', { dataset: {} });
        } finally {
          this.quickHosting = false;
        }
        const code = this.session?.code || this.session?.peer?.code;
        if (!code) throw Error('The room could not be opened. Try again.');
        return code;
      },
      join: async code => {
        this.joinCode = code;
        this.quickJoining = true;
        try {
          await this.action('join-room', { dataset: {} });
        } finally {
          this.quickJoining = false;
        }
        if (!this.session) throw Error('The room could not be joined. Try again.');
      },
      arrived: () => !!this.view && !!this.session?.connected,
      // A joiner is linked once the host is live in the room (dead rooms, Dec 10).
      hostHere: () => !!this.view && !!this.session?.connected,
      abandon: async () => {
        if (this.session && !this.view) await this.action('back', { dataset: {} });
        forgetRoom();
      }
    });
    this.quick.start();
  }
  // On start: reopens the saved room if it had begun and is under 24 hours old.
  async autoRejoin() {
    const room = savedRoom();
    if (!room?.started || this.session || Date.now() - room.at > ROOM_MEMORY) return;
    let endpoint;
    try {
      endpoint = await this.endpoint();
    } catch {
      return;
    }
    if (!localStorage.getItem(endpoint.replace(/\/$/, '') + ':tag:' + room.code)) {
      forgetRoom();
      return;
    }
    if (!this.profile.unlocked.includes(room.character)) return;
    // No more automatic reconnect (user, 2026-11-30; Discord GallowedCorsair: after both players left mid-run, every Tag tap
    // went straight to "waiting for host" and no new run could start). The player is asked instead.
    const name = this.content.characters[room.character]?.name || '';
    this.dialog(
      'Rejoin your Tag run?',
      `<p>You left this Tag room before the run was over. Rejoin it, or leave it and start something new?</p><p class="tag-rejoin-room"><b>${esc(room.code)}${name ? ' · ' + esc(name) : ''}</b></p><div class="tag-slot-choice">${button('Leave it', 'forget-saved-room')}${button('Rejoin', 'rejoin-saved-room', 'class="primary"')}</div>`
    );
  }
  // Rejoins the room remembered in 'tag-active-room' with the same character and settings.
  async rejoinSavedRoom() {
    const room = savedRoom();
    if (!room || this.session) return;
    this.character = room.character;
    (this.variants ??= {})[room.character] = room.variant || 0;
    this.level = room.level;
    this.easy = !!room.easy;
    this.mode = room.mode || '';
    this.hostSlot = room.slot ?? null;
    this.resumeSlot = room.resumeSlot ?? null;
    this.resumeRun = room.resumeRun ?? null;
    this.quickRoom = !!room.quick;
    this.status = 'Rejoining your Tag run…';
    this.render();
    try {
      await this.action('rejoin', { code: room.code, dataset: {} });
    } catch (error) {
      this.status = '';
      if ([400, 404, 410].includes(error.status) || /room|seat/i.test(error.message)) forgetRoom();
      this.error(error);
    }
  }

  // Open listed rooms for the Join screen (room-list.js). Only the list is redrawn, so typing a code is never interrupted.
  // Tag redraws inside its page, which drops the animated background: ask vector-backgrounds.js to choose it again (the
  // Join screen shows the spell circle).
  sceneChanged() {
    document.dispatchEvent(new Event('duel-background-change'));
  }
  // Refreshes only the room list markup.
  redrawRooms() {
    const list = this.root.querySelector('.room-list');
    if (list && this.roomBrowser) list.outerHTML = this.roomBrowser.markup(this.content, 'data-tag');
  }
  // Fetches the open rooms from the rooms Worker (POST /v2/list) and schedules the next refresh.
  async loadRooms() {
    if (this.roomsLoading) return;
    this.roomsLoading = true;
    clearTimeout(this.roomsTimer);
    try {
      const endpoint = (await this.endpoint()).replace(/\/$/, ''),
        response = await fetch(endpoint + '/v2/list', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: roomVersion(replayVersion), watch: true }),
          signal: AbortSignal.timeout(ROOM_LIST_TIMEOUT_MS)
        }),
        data = await response.json();
      if (!response.ok) throw Error(data.error || 'Room list unavailable.');
      (this.roomBrowser ??= new RoomBrowser()).update(Array.isArray(data.rooms) ? data.rooms : []);
    } catch (error) {
      (this.roomBrowser ??= new RoomBrowser()).update(error instanceof Error ? error : Error(String(error)));
    } finally {
      this.roomsLoading = false;
    }
    if (this.screen !== 'join' || this.session) return;
    this.redrawRooms();
    this.roomsTimer = setTimeout(() => {
      if (this.screen === 'join' && !this.session && this.root.isConnected) this.loadRooms();
    }, LIST_REFRESH);
  }
  // The rooms server address from multiplayer-config.json (read fresh each time).
  async endpoint() {
    let config = {};
    try {
      const response = await fetch('./multiplayer-config.json', { cache: 'no-store' });
      if (response.ok) config = await response.json();
    } catch {}

    // A release-wide address is configured once, never entered by each player.

    const configured = config.signalingUrl || localStorage.getItem('tag-endpoint');

    if (configured) {
      const url = new URL(configured);
      if (
        url.protocol === 'https:' ||
        (new URLSearchParams(location.search).has('tagtest') && ['localhost', '127.0.0.1'].includes(url.hostname))
      )
        return url.href;
    }

    if (new URLSearchParams(location.search).has('tagtest')) return 'http://127.0.0.1:8765';

    throw Error('Online rooms are not available in this build yet. The room service needs to be configured.');
  }

  // The loadout the player picked, or 0 when it is locked or not valid for that character.
  chosenVariant() {
    const base = this.content.characters[this.character],
      variant = this.variants?.[this.character] || 0;
    return variant === 1 && base?.alternate?.randomized
      ? 0
      : loadoutUnlocked(this.profile, this.character, variant, base)
        ? variant
        : 0;
  }
  // A character portrait tile for the lobby.
  portrait(id, label = '') {
    const characterInfo = this.content.characters[id];
    return `<div class="tag-player-portrait" style="background-image:url('assets/${characterInfo.background || 'character-backgrounds/' + id + '.jpg'}')"><img src="assets/${esc(characterInfo.sprite)}" alt="${esc(characterInfo.name)}"><strong>${esc(characterInfo.name)}</strong>${label ? `<small>${esc(label)}</small>` : ''}</div>`;
  }

  // The lobby: character choice, Host/Join, then the waiting room once a session exists.
  renderLobby() {
    if (this.session) {
      const joined = !!this.view && this.session.connected,
        seat = this.session.seat ?? this.session.peer.seat ?? 0,
        resuming = seat === 0 && this.session.resumeSlot ? this.resumeRun : null,
        characters = this.view?.characters || [
          seat === 0 ? (resuming?.characters?.[0] ?? this.character) : null,
          seat === 1 ? this.character : null
        ];

      const slots = [0, 1]
        .map(i =>
          characters[i] != null && (i === seat || joined)
            ? this.portrait(characters[i], i === 0 ? 'Host' : 'Player 2')
            : `<div class="tag-player-portrait tag-empty"><span>Waiting for player ${i + 1}…</span></div>`
        )
        .join('');

      this.root.innerHTML = this.header(
        `<section class="tag-room"><div class="tag-room-heading"><div><small>ROOM CODE</small>${roomCodeControl(this.session.code || this.session.peer?.code)}</div><h2>${joined ? 2 : 1} / 2 players</h2></div><div class="tag-room-players">${slots}</div>${resuming && !this.view ? `<p>Resuming the run in save slot ${this.session.resumeSlot}. Whoever joins plays Player 2${resuming.characters?.[1] != null ? ` (${esc(this.content.characters[resuming.characters[1]]?.name || '')})` : ''}.</p>` : seat === 0 ? button('Start run', 'start', joined && !this.working ? '' : 'disabled') : '<p>Waiting for the host to start…</p>'}</section>`
      );
      return;
    }

    if (this.screen === 'join') {
      const keyboard = this.desktop
        ? `<div class="tag-code-keyboard" role="group" aria-label="Room code keyboard">${['23456789', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].map(row => `<div class="tag-key-row">${[...row].map(key => button(key, 'code-key', `data-key="${key}" aria-label="Type ${key}" ${this.working ? 'disabled' : ''}`)).join('')}</div>`).join('')}<div class="tag-key-row">${button('Backspace', 'code-delete', this.working ? 'disabled' : '')}${button('Clear', 'code-clear', this.working ? 'disabled' : '')}</div></div>`
        : '';

      this.root.innerHTML = this.header(
        `<section class="tag-join-screen ${this.desktop ? 'tag-join-desktop' : ''}"><h2>Join a room</h2>${(this.roomBrowser ??= new RoomBrowser()).markup(this.content, 'data-tag')}<label for="tag-code">Enter room code</label><input id="tag-code" ${this.desktop ? 'readonly inputmode="none"' : ''} maxlength="5" value="${esc(this.joinCode)}" autocapitalize="characters" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="ABCDE" aria-label="Room code">${keyboard}<div>${button('Back', 'back')}${button(this.working ? 'Joining…' : 'Join', 'join-room', this.working ? 'disabled' : '')}</div></section>`
      );
      const input = this.root.querySelector('#tag-code');
      input.addEventListener('input', () => {
        this.joinCode = input.value
          .toUpperCase()
          .replace(/[^A-Z2-9]/g, '')
          .slice(0, 5);
        input.value = this.joinCode;
      });
      input.addEventListener('keydown', e => {
        if (e.key === 'Enter') this.action('join-room', input).catch(error => this.error(error));
      });
      return;
    }

    const base = this.content.characters[this.character],
      unlocked = alternateUnlocked(this.profile, this.character),
      variant = this.chosenVariant(),
      characterInfo = loadoutCharacter(base, variant),
      packs =
        characterInfo.copycat || characterInfo.engine_deck || characterInfo.random_packs
          ? []
          : characterInfo.starting_packs || [
              characterInfo.pack,
              characterInfo.pack,
              characterInfo.pack,
              characterInfo.pack
            ];

    const relic = characterInfo.starting_relic,
      info = this.content.artifactInfo[relic],
      relicName =
        relic === 'none'
          ? 'No relic'
          : relic === 'random'
            ? 'Random relic'
            : relic === 'random_archetype' || relic === 'random_pack_archetype'
              ? 'Random archetype relic'
              : this.content.artifacts[relic]?.[0] || '',
      relicText =
        relic === 'none'
          ? 'The Dueling Engine starts with no relic.'
          : relic === 'random'
            ? 'A different relic is rolled for each new run.'
            : relic === 'random_archetype'
              ? 'Start with a random relic that adds cards from an archetype to shop stock.'
              : relic === 'random_pack_archetype'
                ? 'Start with 4 copies of one random character pack and a relic for an archetype in that pack.'
                : this.content.artifacts[relic]?.[2] || '';

    const packArt = packs.length
      ? packs
          .map(
            (id, index) =>
              `<img data-tag="pack" data-pack="${id}" src="assets/packs/${id}.jpg" style="--n:${index}" alt="Starting pack">`
          )
          .join('')
      : `<img src="assets/card-back.jpg" style="--n:1"><span>${characterInfo.copycat ? 'Borrowed deck' : characterInfo.engine_deck ? 'Victory deck choices' : '4 random packs'}</span>`;

    this.root.innerHTML = this.header(
      `<div class="char-layout"><div class="roster tag-character-grid${this.content.playable.length > 36 ? ' roster-many' : ''}" style="--roster-rows:${Math.min(6, Math.ceil(this.content.playable.length / 6))}">${this.content.playable
        .map(i => {
          const duelist = this.content.characters[i];
          return `<button class="portrait ${i === this.character ? 'selected' : ''} ${(this.profile.character_levels?.[i] ?? -1) >= 5 ? 'golden-complete' : ''} ${this.profile.unlocked.includes(i) ? '' : 'locked'}" data-tag="character" data-id="${i}" data-completed-level="${this.profile.character_levels?.[i] ?? -1}" data-unlocked-level="${Math.min(6, (this.profile.character_levels?.[i] ?? -1) + 1)}" aria-label="${esc(duelist.name)}" ${this.profile.unlocked.includes(i) ? '' : 'disabled'}><img src="assets/${duelist.sprite}"><span>${esc(duelist.name)}</span></button>`;
        })
        .join(
          ''
        )}</div><div class="duelist-selection"><aside class="char-details"><div class="duelist-hero" style="background-image:url('assets/${characterInfo.background || `character-backgrounds/${this.character}.jpg`}')"><img src="assets/${characterInfo.sprite}"><h2>${esc(characterInfo.name)}</h2></div>${loadoutSelector({ profile: this.profile, character: this.character, base, variant, esc, attr: variantIndex => `data-tag="variant" data-id="${variantIndex}"`, skip: loadout => loadout.alternate && base.alternate?.randomized })}<h3 class="loadout-heading">${characterInfo.copycat ? 'BORROWED DECK' : characterInfo.engine_deck ? 'VICTORY DECK CHOICES' : 'GUARANTEED CARDS'}</h3><div class="duelist-loadout"><div class="draft-pack-fan">${packArt}</div><div class="signature-cards">${(
        characterInfo.cards || []
      )
        .map(name => {
          const id = this.content.cards.find(card => card.name === name)?.id;
          return `<button data-tag="inspect" data-id="${id}" aria-label="Inspect ${esc(name)}"><img src="${this.image(id)}"></button>`;
        })
        .join(
          ''
        )}</div></div><div class="starting-relic"><div class="starting-relic-art">${info ? relicArtwork(relicImage(info.art)) : relic === 'none' ? '' : '<img class="random-relic" src="assets/card-back.jpg">'}</div><div><h3>${esc(relicName)}</h3><p>${esc(relicText)}</p></div></div></aside><label class="tag-level-label">Host LVL <select id="tag-level"><option value="easy" ${this.easy ? 'selected' : ''}>Easy</option>${this.profile.relicless_unlocked ? `<option value="-1" ${!this.easy && !this.mode && this.level === -1 ? 'selected' : ''}>-1 · Disable all relics or curses</option>` : ''}${Array.from({ length: unlockedLevel(this.profile, this.character) + 1 }, (_, i) => `<option value="${i}" ${!this.easy && !this.mode && i === this.level ? 'selected' : ''}>${i}</option>`).join('')}${tagModeOptions(this.content, this.mode)}</select></label>${listingFields()}<div class="tag-connect-buttons">${button(this.working ? 'Creating…' : 'Host', 'host-pick', `class="start-run" ${this.working ? 'disabled' : ''}`)}${button('Join', 'join', `class="start-run" ${this.working ? 'disabled' : ''}`)}${button('Quick Match', 'quick', `class="start-run quick-match-button" ${this.working ? 'disabled' : ''}`)}</div></div></div>`,
      this.session ? '' : randomCharacterButton('data-tag="random-character"'),
      'character-select-page tag-offline-select'
    );

    this.root.querySelector('#tag-level').addEventListener('change', async e => {
      // Easy (user, 2026-11-25) is a run option, not a level: it is not remembered as the duelist's level (easy_mode.py).
      // A mod mode ("mode:<id>", mod-modes-ui.js) is a run option too.
      this.easy = e.target.value === 'easy';
      this.mode = e.target.value.startsWith('mode:') ? e.target.value.slice(5) : '';
      if (this.easy || this.mode) return;
      const character = this.character,
        level = +e.target.value;
      try {
        await this.backend('remember-level', { character, level });
        (this.profile.character_last_levels ??= {})[character] = level;
        if (this.character === character) this.level = level;
      } catch (error) {
        this.error(error);
      }
    });
  }

  // The solo shop's layout, badges, effects and shopkeeper, with Tag's rules: shared gold and stock, one cart per player
  // that both can see, and Buy, Reroll and Next duel happen only once both players lock in the same choice (2026-11-08).
  shop() {
    const view = this.view,
      run = view.run,
      seat = view.seat,
      canAct = this.session.connected && !view.paused,
      characterInfo = this.content.characters[run.character],
      fixed = characterInfo.copycat || characterInfo.engine_deck;

    announceShopUltra(
      fixed ? { ...run, shop: run.shop.filter(item => item.kind === 'artifact') } : run,
      this.content.cards
    );

    const shopping = view.shopping || { carts: [[], []], locks: [null, null], choosing: [false, false] },
      partnerCart = new Set(shopping.carts?.[1 - seat] || []),
      myLock = shopping.locks?.[seat] ?? null,
      theirLock = shopping.locks?.[1 - seat] ?? null;
    // Banish requests waiting for an answer (2026-12-10): index -> the seat that asked. Those relics can't be picked.
    const asked = new Map(
      (shopping.banishes || [])
        .filter(banish => run.shop[banish.index]?.id === banish.id && !run.shop[banish.index].sold)
        .map(banish => [banish.index, banish.seat])
    );

    for (const i of this.selection)
      if (
        !run.shop[i] ||
        run.shop[i].sold ||
        (fixed && run.shop[i].kind !== 'artifact') ||
        partnerCart.has(i) ||
        asked.has(i)
      )
        this.selection.delete(i);

    const price = i => run.shop[i]?.price || 0,
      total = [...this.selection, ...partnerCart].reduce((sum, i) => sum + price(i), 0),
      coins = '<img src="assets/ui/coins.png" alt="Gold">',
      reroll = shopRerollPrice(run);
    const owned = new Map();
    for (const id of run.pool || []) owned.set(id, (owned.get(id) || 0) + 1);
    const copyLimit = run.artifacts?.includes('broken_limiter') ? 0 : 3;
    const partner = this.content.characters[view.characters[1 - seat]],
      partnerName = esc(partner?.name || 'Your teammate'),
      partnerArt = `<img src="assets/${esc(partner?.sprite || '')}" alt="">`;

    // One shop item's tile (card, relic, deck or pack): sold, too expensive, in this player's cart, or the
    // partner's pick.
    const product = (item, i) => {
      const name =
          item.kind === 'single'
            ? this.cardById(item.id)?.name
            : item.kind === 'artifact'
              ? this.content.artifacts[item.id][0]
              : item.kind === 'deck'
                ? item.name
                : item.id === RANDOM_PACK.id
                  ? RANDOM_PACK.name
                  : this.content.packs.find(candidate => candidate.id === item.id)?.name,
        theirs = partnerCart.has(i);

      const art =
        item.kind === 'single'
          ? this.image(item.id)
          : item.kind === 'artifact'
            ? relicImage(this.content.artifactInfo[item.id].art)
            : item.kind === 'deck'
              ? `assets/decks/${item.art}.jpg`
              : `assets/packs/${item.id}.jpg`;

      return `<div class="shop-product ${item.sold ? 'sold' : ''} ${!item.sold && item.price > run.gold ? 'fx-cant-afford' : ''} ${this.selection.has(i) ? 'chosen' : ''} ${theirs ? 'teammate-pick' : ''} ${isShopUltra(item, this.content.cards) ? 'shop-ultra' : ''}${item.kind === 'pack' && isFavouritePack(item.id) ? ' favourite-pack' : ''}${item.kind === 'deck' ? ' shop-deck' : ''}${relicLockClass(run, item)}${this.banishArmed?.index === i && this.banishArmed.id === item.id && item.kind === 'artifact' && !item.sold && !asked.has(i) ? ' banish-armed' : ''}${asked.has(i) ? ' banish-asked' : ''}">${item.kind === 'pack' ? packStar(item.id, name, 'shop-pack-fav') : ''}<div class="product-art" data-shop-item="${i}">${relicLockButton(run, item, i, 'data-tag="relic-lock"')}${asked.has(i) ? relicBanishRequest(i, asked.get(i) === seat, `<span>${relicBanishPrice(run)}</span><img class="price-coin" src="assets/ui/coins.png" alt="gold">`, run.gold >= relicBanishPrice(run), partnerArt) : relicBanishButton(item, i, this.banishArmed?.index === i && this.banishArmed.id === item.id, `<span>${relicBanishPrice(run)}</span><img class="price-coin" src="assets/ui/coins.png" alt="gold">`, run.gold >= relicBanishPrice(run), 'data-tag', 'Ask to banish')}${item.kind === 'artifact' ? relicArtwork(art, `data-tag="item" data-index="${i}"`) : `<img data-tag="item" data-index="${i}" src="${art}" alt="${esc(name)}">`}<span class="price-badge">${item.sold ? 'SOLD' : `<span>${item.price}</span><img class="price-coin" src="assets/ui/coins.png" alt="gold">`}</span>${item.kind === 'single' && owned.get(item.id) ? ownedBadge(owned.get(item.id), copyLimit) : ''}${theirs ? `<span class="tag-cart-badge" title="${partnerName} picked this">${partnerArt}</span>` : ''}<button class="purchase-check" role="checkbox" aria-checked="${this.selection.has(i)}" aria-label="${theirs ? partnerName + ' picked ' + esc(name) : 'Select ' + esc(name)}" data-tag="select" data-index="${i}" ${!canAct || item.sold || theirs || asked.has(i) || (fixed && item.kind !== 'artifact') ? 'disabled' : ''}><span class="purchase-tick" aria-hidden="true"></span></button></div>${item.kind === 'artifact' ? `<small>${esc(name)}</small>` : ''}</div>`;
    };

    // A lock-in button: pressing it again cancels. Locked, it greys out and says who it waits for.
    // The Next duel arrow is clipped to a triangle, so its state shows in the header and as an hourglass, not as a note.
    const lock = (intent, className, inner, label, blocked = false, note = true) => {
      const active = myLock === intent,
        ready = theirLock === intent;
      return `<button class="${className} tag-lock ${active ? 'tag-locked' : ''} ${ready ? 'tag-partner-locked' : ''}" data-tag="shop-lock" data-intent="${intent}" aria-pressed="${active}" aria-label="${active ? 'Cancel: ' + label + ', waiting for ' + partnerName : label + (ready ? ', ' + partnerName + ' is ready' : '')}" ${!canAct || this.working || (blocked && !active) ? 'disabled' : ''}>${inner}${note && (active || ready) ? `<small class="tag-lock-note">${active ? 'Waiting…' : '1/2 ✓'}</small>` : ''}</button>`;
    };

    const singles = run.shop.map((item, i) => ({ x: item, i })).filter(({ x: item }) => item.kind === 'single');
    const rerollButton = className =>
      lock(
        'reroll',
        className,
        `<b>REROLL</b><span>${coins}<strong>${reroll}</strong></span>`,
        `Reroll entire shop for ${reroll} coins`,
        run.gold < reroll || (fixed && run.challenge_level === -1)
      );
    const buyButton = lock(
      'buy',
      'primary shop-buy',
      `<b>BUY</b><span>${coins}<strong>${total}</strong></span>`,
      `Buy both players' picks for ${total} coins`,
      !(this.selection.size || partnerCart.size) || total > run.gold
    );
    const hourglass =
      '<svg class="shop-next-swords" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9s10 4 10 9"/></svg>';
    const nextButton = lock(
      'next',
      'shop-next',
      myLock === 'next' ? hourglass : swordsIcon('shop-next-swords'),
      'Next duel',
      !!shopping.choosing?.[seat],
      false
    );
    // Who the shop waits for sits in the header, where the solo shop shows only LP. Lock-ins only: a general teammate
    // status line was turned down (2026-11-03), and the item badges already show who picked what.
    const wants = { buy: 'is ready to buy', reroll: 'wants to reroll', next: 'is ready for the next duel' },
      press = { buy: 'Buy', reroll: 'Reroll', next: 'Next duel' };
    const theirAsk = [...asked].find(([, who]) => who !== seat)?.[0],
      askName = theirAsk === undefined ? '' : esc(this.content.artifacts[run.shop[theirAsk].id]?.[0] || 'a relic');
    const doing =
      myLock && theirLock !== myLock
        ? `Waiting for ${partnerName} to press ${press[myLock]}`
        : theirLock
          ? `${partnerName} ${wants[theirLock]}`
          : theirAsk !== undefined
            ? `${partnerName} asks to banish ${askName}`
            : shopping.choosing?.[1 - seat]
              ? `${partnerName} is making a relic choice`
              : 'Shopping together';
    // Small screens show a short form, so the chip leaves the Edit deck button uncovered.
    const short =
      myLock && theirLock !== myLock
        ? 'Waiting'
        : theirLock
          ? press[theirLock] + ' ✓'
          : theirAsk !== undefined
            ? 'Banish?'
            : shopping.choosing?.[1 - seat]
              ? 'Choosing'
              : 'Together';
    const turn = `<span class="tag-shop-turn ${(theirLock && theirLock !== myLock) || (!theirLock && !myLock && theirAsk !== undefined) ? 'your-turn' : 'teammate-turn'}" role="status" aria-live="polite" title="Buy, Reroll and Next duel happen when both players press them">${partnerArt}<b class="tag-turn-long">${doing}</b><b class="tag-turn-short" aria-hidden="true">${short}</b></span>`;
    this.root.innerHTML = this.header(
      `<div class="shop-layout">${
        fixed
          ? ''
          : `<div class="shop-stock"><h3>${esc(run.shop_rerolls > 0 ? 'General stock' : run.shop_reward?.label || 'Featured stock')}</h3><div class="shelf singles-featured">${singles
              .slice(0, 5)
              .map(({ x: item, i }) => product(item, i))
              .join(
                ''
              )}</div><h3 class="general-stock-heading">General stock</h3><div class="shelf singles-general" style="--single-columns:${Math.max(1, singles.length - 5)}">${singles
              .slice(5)
              .map(({ x: item, i }) => product(item, i))
              .join(
                ''
              )}</div><h3>Booster packs${favouritesInStock(run.shop.filter(item => item.kind === 'pack' && !item.sold && isFavouritePack(item.id)).length)}</h3><div class="packs" style="--pack-columns:${run.shop.filter(item => ['pack', 'deck'].includes(item.kind)).length}">${favouritesFirst(
              run.shop.map((item, i) => ({ x: item, i })).filter(({ x: item }) => ['pack', 'deck'].includes(item.kind)),
              ({ x: item }) => (item.kind === 'pack' ? item.id : '')
            )
              .map(({ x: item, i }) => product(item, i))
              .join('')}</div></div>`
      }<aside><div class="shop-counter"><button class="keeper secret-shopkeeper" data-tag="poke" aria-label="Shopkeeper"><img src="assets/shopkeeper.png" alt="Shopkeeper"><span class="keeper-hit" data-tag="poke" aria-hidden="true"></span></button><div class="shop-balance" aria-label="${coinLabel(run.gold)} gold"><img src="assets/ui/coins.png" alt=""><strong>${coinLabel(run.gold)}</strong></div>${buyButton}${rerollButton('shop-reroll-counter')}${fixedDeck(run, characterInfo) ? button('View deck', characterInfo.copycat ? 'view-deck' : 'deck', 'class="shop-edit-deck"') : button('Edit deck', 'deck', 'class="shop-edit-deck"')}${nextButton}</div>${run.challenge_level === -1 ? '' : `<h3>Relics${fixed ? ' — relics only' : ''}</h3><div class="relics">${run.shop.map((item, i) => (item.kind === 'artifact' ? product(item, i) : '')).join('')}</div>`}<div class="shop-reference-buttons">${chatSlot('landscape')}${button('Coin scorecard', 'scorecard')}${button('Relics', 'relics')}${rerollButton('shop-reroll-landscape')}</div></aside></div>`,
      turn + `<span class="shop-header-lp">${run.lp.toLocaleString()} LP</span>`,
      'shop shop-compact tag-shop' +
        (fixed ? ' relic-only-shop' : '') +
        (fixed && !characterInfo.copycat ? ' deck-editing-shop' : '') +
        (run.challenge_level === -1 ? ' relicless-shop' : '')
    );
    mountRunProgress(
      this.root.querySelector('.tag-page'),
      run,
      { content: this.content, dialog: (title, html) => this.dialog(title, html) },
      { shop: true }
    );
    polishShop(this.root, 'tag:' + this.session?.code + ':' + run.started_at, run.gold);
    requestAnimationFrame(() => {
      keeperTalk.placeHitArea(this.root.querySelector('.secret-shopkeeper'));
      keeperTalk.place();
    });
    // He greets each shop visit once the duel's card reward is done, like in solo play.
    const visit = [this.session?.code, run.started_at, run.loop, run.round].join(':');
    if (visit !== this.shopVisit && !run.reward_slots?.pending) {
      this.shopVisit = visit;
      keeperTalk.say('welcome');
    }
  }

  // A cart travels to the host a moment after the last tap, so a burst of taps costs one message.
  queueCart() {
    this.cartDirty = true;
    this.cartEdit = (this.cartEdit || 0) + 1;
    clearTimeout(this.cartTimer);
    this.cartTimer = setTimeout(() => this.flushCart().catch(error => this.error(error)), CART_DELAY_MS);
  }
  // Sends the ticked shop items to the host ('shop-cart') unless a newer edit happened meanwhile.
  async flushCart() {
    clearTimeout(this.cartTimer);
    this.cartTimer = null;
    if (!this.cartDirty || this.view?.phase !== 'shop') return;
    const edit = this.cartEdit;
    try {
      await this.session.request('shop-cart', { items: [...this.selection] });
    } catch (error) {
      if (edit === this.cartEdit) {
        this.cartDirty = false;
        this.selection = new Set(this.view?.shopping?.carts?.[this.view.seat] || []);
        this.render();
      }
      throw error;
    }
    if (edit === this.cartEdit) this.cartDirty = false;
  }
  // Deck edits made from the shop reach the host when the player goes back to the shop.
  async flushShopDeck() {
    const shopDeck = this.shopDeck;
    if (!shopDeck || shopDeck.sent || this.view?.phase !== 'shop' || shopDeck.code !== this.session?.code) return;
    shopDeck.sent = true;
    try {
      await this.session.request('deck', [...shopDeck.selected]);
    } catch (error) {
      shopDeck.sent = false;
      throw error;
    }
  }
  // The deck editor changed the deck: in the shop it is sent when the player returns to the shop, else saved as a local draft.
  editDeck(selected) {
    const view = this.view;
    view.run.selected = selected;
    if (view.phase === 'shop') {
      this.shopDeck = { code: this.session.code, round: view.run.round, selected: [...selected], sent: false };
      if (view.trade?.votes?.[view.seat]) this.flushShopDeck().catch(error => this.error(error));
    } else this.saveDraft();
  }
  // A purchase or reroll runs when the second player locks in, so both screens play it from the view.
  async playShopEvent(event, previous) {
    const view = this.view,
      seat = view.seat,
      shop = view.run.shop;
    if (event.kind === 'reroll') {
      this.selection.clear();
      if (!juice.reroll(this.root, previous)) playRerollSound();
      keeperTalk.say('reroll');
      return;
    }
    if (event.kind !== 'buy') return;
    const boughtIndexes = [...(event.items?.[0] || []), ...(event.items?.[1] || [])];
    purchaseCoins();
    requestAnimationFrame(() =>
      juice.buy(
        boughtIndexes.map(i => this.root.querySelector(`[data-shop-item="${i}"]`)?.closest('.shop-product')),
        this.root.querySelector('.shop-balance'),
        boughtIndexes.map(i => shop[i]?.price || 0)
      )
    );
    const mine = event.results?.[seat] || [],
      cards = mine.flatMap(result => result.cards || []),
      items = (event.items?.[seat] || []).map(i => ({ ...shop[i], ultra: isShopUltra(shop[i], this.content.cards) }));
    await this.packQueue;
    await this.onGoldenCards();
    if (!this.alive) return;
    if (!mine.some(result => result.kind === 'pack') && cards.length)
      this.dialog(
        'Your purchases',
        `<div class="cardgrid">${cards.map(id => `<button class="cardbtn" data-tag="inspect" data-id="${id}"><img src="${this.image(id)}"></button>`).join('')}</div>`
      );
    if (items.length) keeperTalk.say(keeperTalk.purchaseLine(items));
  }

  // Owned relics as in the solo Relics window; on your shop turn each one can be sold for half its price.
  relicsDialog() {
    const view = this.view,
      run = view.run,
      sell = view.phase === 'shop' && this.session.connected && !view.paused,
      cursed = new Set(run.cursed_artifacts || []),
      ids = [...new Set(run.artifacts || [])];
    const copies = id => run.artifacts.filter(key => key === id).length;
    const curses =
      view.phase !== 'duel' && run.challenge_level >= 6
        ? permanentCurseEntries(this.content, run.persistent_curses, key =>
            curseDescription(this.content, key, run.challenge_level)
          )
        : [];
    this.dialog(
      'Run relics',
      relicLedger(this.content, ids, {
        intro: 'Shared run relics · Effects apply when their listed conditions are met.',
        counts: copies,
        curses,
        level: run.challenge_level ?? 0,
        cards: id => {
          const [name, price = 0] = this.content.artifacts[id] || [id],
            coins = Math.floor(price / 2);
          return relicCard(this.content, id, {
            count: copies(id),
            action:
              sell && !cursed.has(id)
                ? `<button class="sell-owned-relic" data-tag="sell-relic" data-relic="${esc(id)}" aria-label="Sell ${esc(name)} for ${coins} coins">Sell · ${coins} coins</button>`
                : ''
          });
        }
      })
    );
  }

  // The card trade screen between the two players.
  renderTrade() {
    const view = this.view,
      trade = view.trade,
      run = view.run,
      waiting = !this.session.connected || view.paused;

    if (this.tradeId !== trade.id) {
      this.tradeId = trade.id;
      this.tradeSelection = new Set(trade.selected || []);
      this.tradeFilter = 'All';
      this.tradeSide = 'mine';
      this.tradeRequests = new Set(trade.requested || []);
    }

    const sent = trade.sent[view.seat],
      received = trade.status === 'received';

    if (received) {
      this.tab = 'deck';
      this.renderContent(true);
      const tradeButton = this.root.querySelector('[data-tag="trade-vote"]');
      if (tradeButton) {
        tradeButton.textContent = trade.ack[view.seat] ? 'Waiting for teammate' : 'Cards received';
        tradeButton.dataset.tag = 'trade-receipt';
      }
      if (this.receivedTradeId !== trade.id) {
        this.receivedTradeId = trade.id;
        this.dialog(
          'Cards received',
          `<div class="cardgrid">${trade.received.map(id => `<button class="cardbtn" data-tag="inspect" data-id="${id}"><img src="${this.image(id)}"><span>${esc(this.cardById(id)?.name || id)}</span></button>`).join('') || '<p>No cards received.</p>'}</div>${button('Back to deck', 'trade-ack', `class="primary" ${waiting ? 'disabled' : ''}`)}`
        );
        document
          .querySelector('#modal')
          ?.addEventListener('close', () => this.acknowledgeTrade().catch(e => this.error(e)), { once: true });
      }
      return;
    }

    // Teammate's cards (Nemu on Discord, user 2026-11-20): while both pick, their collection and deck show read-only and a tap
    // requests a copy. Requests are only a wish list; each player still picks what to send.
    const partner = !received && trade.partner,
      theirs = partner && this.tradeSide === 'theirs',
      partnerSent = trade.sent[1 - view.seat],
      asked = new Set(trade.requestedMine || []),
      partnerDeck = new Set(partner?.deck || []),
      partnerMods = new Set(partner?.mods || []);
    const rows = received
      ? trade.received.map((id, i) => ({ id, i }))
      : (theirs ? partner.pool : run.pool).map((id, i) => ({ id, i }));

    const lookup = id => this.cardById(id);

    const filters = theirs
      ? [
          ['All', 'All'],
          ['Monster', 'Monster'],
          ['Spell', 'Spell'],
          ['Trap', 'Trap'],
          ['Deck', 'In their deck'],
          ['Requested', 'Requested']
        ]
      : [
          ['All', 'All'],
          ['Monster', 'Monster'],
          ['Spell', 'Spell'],
          ['Trap', 'Trap'],
          ...(partner ? [['Requested', 'Requested']] : []),
          ['Selected', 'Selected']
        ];
    if (!filters.some(([filterKey]) => filterKey === this.tradeFilter)) this.tradeFilter = 'All';
    const filtered = rows.filter(({ id, i }) =>
      this.tradeFilter === 'Selected'
        ? this.tradeSelection.has(i)
        : this.tradeFilter === 'Requested'
          ? theirs
            ? this.tradeRequests.has(i)
            : asked.has(i)
          : this.tradeFilter === 'Deck'
            ? partnerDeck.has(i)
            : this.tradeFilter === 'All' ||
              lookup(id)?.data.type & ({ Monster: 1, Spell: 2, Trap: 4 }[this.tradeFilter] || 0)
    );
    const requested = '<small class="trade-requested">Requested</small>';
    // A trade tile: the partner's cards can be requested, this player's own are offered (or inspected once received).
    const tile = ({ id, i }) =>
      theirs
        ? `<button class="cardbtn ${this.tradeRequests.has(i) ? 'selected' : ''}" data-tag="trade-request" data-id="${id}" data-index="${i}" ${partnerSent || waiting ? 'disabled' : ''}><img draggable="false" loading="lazy" src="${this.image(id)}"><span>${esc(lookup(id)?.name || id)}</span>${partnerDeck.has(i) ? '<small>In their deck</small>' : ''}${partnerMods.has(i) ? '<small>Modified copy</small>' : ''}${this.tradeRequests.has(i) ? requested : ''}</button>`
        : `<button class="cardbtn ${!received && this.tradeSelection.has(i) ? 'selected' : ''}" data-tag="${received ? 'inspect' : 'trade-card'}" data-id="${id}" data-index="${i}" ${!received && sent ? 'disabled' : ''}><img draggable="false" loading="lazy" src="${this.image(id)}"><span>${esc(lookup(id)?.name || id)}</span>${!received && run.selected.includes(i) ? '<small>In your deck</small>' : ''}${!received && run.card_mods?.[i] ? '<small>Modified copy</small>' : ''}${!received && asked.has(i) ? requested : ''}</button>`;

    const controls = received
      ? button(
          trade.ack[view.seat] ? 'Waiting for teammate' : 'Back to shop',
          'trade-ack',
          `class="primary trade-send" ${waiting || trade.ack[view.seat] ? 'disabled' : ''}`
        )
      : button('Cancel', 'trade-cancel', `class="trade-cancel" ${waiting ? 'disabled' : ''}`) +
        button(
          sent ? 'Sent — waiting for teammate' : 'Send',
          'trade-send',
          `class="primary trade-send" ${waiting || sent ? 'disabled' : ''}`
        );

    this.root.innerHTML = this.header(
      `<div class="trade-heading"><h1>${received ? 'Cards received' : 'Trade cards'}</h1><p>${received ? `${trade.received.length} cards received from your teammate. Added to your collection; edit your deck to use them.` : theirs ? (partnerSent ? 'Your teammate has already sent their cards.' : 'Tap to request · Hold to inspect') : sent ? 'Your offer is locked. Cards transfer when your teammate presses Send.' : 'Tap copies to select · Hold to inspect · Sending zero cards is allowed.'}</p><b>${received ? 'Exchange complete' : trade.sent.filter(Boolean).length + '/2 players sent'}</b></div>${
        partner
          ? `<div class="draft-tabs trade-sides">${[
              ['mine', 'Your cards'],
              ['theirs', 'Teammate’s cards']
            ]
              .map(([side, label]) =>
                button(
                  label,
                  'trade-side',
                  `data-side="${side}" class="${(theirs ? 'theirs' : 'mine') === side ? 'active' : ''}"`
                )
              )
              .join('')}</div>`
          : ''
      }${!received ? `<div class="draft-tabs">${filters.map(([filterKey, label]) => button(label, 'trade-filter', `data-filter="${filterKey}" class="${this.tradeFilter === filterKey ? 'active' : ''}"`)).join('')}</div>` : ''}<div class="scroll draft-scroll tag-deck-scroll"><div class="trade-cards cardgrid">${(received ? rows : filtered).map(tile).join('') || '<p>No cards ' + (received ? 'received.' : 'match this filter.') + '</p>'}</div></div><footer class="tag-lock-in"><span>${received ? 'Cards belong to you now' : theirs ? this.tradeRequests.size + ' cards requested' : this.tradeSelection.size + ' cards selected to send'}</span>${controls}${waiting ? '<small>Waiting for connection. Your trade is saved.</small>' : ''}</footer>`,
      '',
      'tag-trade'
    );
  }

  // All [data-tag] button actions (a very long switch; the action name is the data-tag value).
  async action(action, el) {
    // Discord Dec 11 (Iceberg): a lost Tag run's card swaps its cause of defeat for this player's final deck.
    if (action === 'run-card-deck') {
      if (this.runCard) void toggleRunCardDeck(this.runCard.box);
      return;
    }
    // No await before copying: Safari only allows the clipboard write inside the tap.
    if (action === 'copy-run-card' || action === 'save-run-card') {
      const card = this.runCard,
        status = card?.box.querySelector('.run-card-status');
      if (!card) return;
      (action === 'save-run-card' ? saveRunCard : copyRunCard)(
        card.box.querySelector('.run-card-canvas'),
        runCardName(card.run, this.content)
      )
        .then(message => {
          if (status) status.textContent = message;
        })
        .catch(e => {
          if (status) status.textContent = e.message || 'Could not copy the image.';
        });
      return;
    }

    if (action === 'poke') {
      keeperTalk.say('poke');
      return;
    }
    // Relic banish (2026-11-24): the cross arms it on this screen only; the confirm sends {index,id} so a shop the teammate
    // just changed never banishes a different relic.
    if (action === 'relic-banish-arm') {
      const i = Number(el.dataset.index),
        item = this.view?.run?.shop?.[i];
      this.banishArmed = this.banishArmed?.index === i || !item ? null : { index: i, id: item.id };
      this.render();
      return;
    }
    // Since 2026-12-10 the first relic-banish only asks the teammate; theirs on an asked relic agrees and banishes it.
    // relic-banish-cancel withdraws one's own request or declines the teammate's.
    if (action === 'relic-banish' || action === 'relic-banish-cancel') {
      const view = this.view,
        i = Number(el.dataset.index),
        item = view?.run?.shop?.[i];
      this.banishArmed = null;
      if (view?.paused || !this.session?.connected || view?.phase !== 'shop' || this.relicLocking || !item) {
        this.render();
        return;
      }
      this.relicLocking = true;
      try {
        const result = await this.session.request(action, { index: i, id: item.id });
        playUISound(result?.banished || action === 'relic-banish-cancel' ? 'window-close' : 'shop-select');
      } catch (error) {
        this.error(error);
      } finally {
        this.relicLocking = false;
        this.render();
      }
      return;
    }
    if (action === 'relic-lock') {
      const view = this.view;
      if (view?.paused || !this.session?.connected || view?.phase !== 'shop' || this.relicLocking) return;
      this.relicLocking = true;
      try {
        await this.session.request('relic-lock', Number(el.dataset.index));
      } catch (error) {
        this.error(error);
      } finally {
        this.relicLocking = false;
      }
      return;
    }
    if (action === 'rejoin-saved-room' || action === 'forget-saved-room') {
      document.querySelector('#modal')?.close();
      if (action === 'forget-saved-room') {
        forgetRoom();
        this.render();
        return;
      }
      await this.rejoinSavedRoom();
      return;
    }
    if (action === 'curse-info') {
      this.dialog(
        this.content.curses[el.dataset.curse]?.[0] || 'Curse',
        curseInfoMarkup(this.content, el.dataset.curse, this.view?.run?.challenge_level, +el.dataset.count || 1)
      );
      return;
    }

    if (
      this.working &&
      !['item', 'pack', 'relics', 'scorecard', 'return-title', 'exit', 'confirm-exit', 'cancel-exit'].includes(action)
    )
      return;

    if (action === 'return-title') action = 'exit';

    const id = Number(el.dataset.id),
      index = Number(el.dataset.index);

    if (['code-key', 'code-delete', 'code-clear'].includes(action)) {
      if (!this.desktop || this.screen !== 'join' || this.session) return;

      if (action === 'code-clear') this.joinCode = '';
      else if (action === 'code-delete') this.joinCode = this.joinCode.slice(0, -1);
      else if (/^[A-Z2-9]$/.test(el.dataset.key) && this.joinCode.length < 5) this.joinCode += el.dataset.key;

      const input = this.root.querySelector('#tag-code');
      if (input) input.value = this.joinCode;

      return;
    }

    if (action === 'trade-ack') return this.acknowledgeTrade();

    if (action === 'trade-cancel') {
      this.working = true;
      try {
        await this.session.request('trade-cancel', { id: this.view.trade.id });
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'trade-vote' || action === 'trade-send') {
      this.working = true;
      try {
        const trade = this.view.trade;
        const value = { id: trade.id };
        if (action === 'trade-vote') {
          value.ready = !trade.votes[this.view.seat];
          if (value.ready) await this.flushShopDeck();
        }
        if (action === 'trade-send') value.cards = [...this.tradeSelection];
        await this.session.request(action, value);
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'trade-receipt') {
      this.receivedTradeId = null;
      this.renderTrade();
      return;
    }

    if (action === 'trade-side') {
      this.tradeSide = el.dataset.side;
      this.render();
      const area = tradeScroller(this.root);
      if (area) area.scrollTop = 0;
      return;
    }
    if (action === 'trade-request') {
      const trade = this.view.trade;
      if (trade.sent[1 - this.view.seat]) return;
      if (this.tradeRequests.has(index)) this.tradeRequests.delete(index);
      else this.tradeRequests.add(index);
      this.render();
      this.session.request('trade-request', { id: trade.id, cards: [...this.tradeRequests] }).catch(error => {
        this.tradeRequests = new Set(this.view?.trade?.requested || []);
        this.error(error);
        this.render();
      });
      return;
    }
    if (action === 'trade-filter') {
      this.tradeFilter = el.dataset.filter;
      this.render();
      const area = tradeScroller(this.root);
      if (area) area.scrollTop = 0;
      return;
    }

    if (action === 'trade-card') {
      if (this.view.trade.sent[this.view.seat]) return;
      if (this.tradeSelection.has(index)) this.tradeSelection.delete(index);
      else this.tradeSelection.add(index);
      this.render();
      return;
    }

    // A lost run (or one that ended by skipping the final 1v1) has nothing left to play, so its Exit leaves at once: the
    // confirmation's "Keep playing" only closed itself there and left the team on the ending (MonkehestMan, Discord 2026-11-25).
    const runOver =
      this.view?.phase === 'gameover' || (this.view?.phase === 'complete' && this.view.finale?.status === 'skipped');
    if (action === 'exit' && this.session && !runOver) {
      this.dialog(
        'Exit tag duels?',
        `<p>Leave this room and end your connection to your teammate?</p>${button('Keep playing', 'cancel-exit')}${button('Exit room', 'confirm-exit')}`
      );
      return;
    }

    if (action === 'cancel-exit') {
      document.querySelector('#modal')?.close();
      return;
    }

    if (action === 'confirm-exit') document.querySelector('#modal')?.close();

    // Exit always reaches the menu, even if leaving the room fails. After the teammate left, the room is also dropped
    // from auto-rejoin, which used to pull the guest back into it on every visit (Discord, Nov 15).
    // Exit room forgets the room, so opening Tag never drops the player back into it (Discord 2026-11-29: the host left
    // during connection trouble and every Tag tap rejoined that dead room). The host's run stays in its save slot.
    if (action === 'exit' || action === 'confirm-exit') {
      this.working = true;
      try {
        if (this.session)
          try {
            await this.session.exit();
          } catch (error) {
            console.warn('Leaving the tag room failed', error);
          }
        forgetRoom();
        this.destroy();
        await this.onExit();
      } finally {
        this.working = false;
        if (this.alive) this.render();
      }
      return;
    }

    if (action === 'character') {
      if (this.session) return;
      this.character = id;
      this.level = rememberedLevel(this.profile, id);
      this.render();
      return;
    }
    // Random: an unlocked character, picked like a tap on its portrait, so it reaches the partner with the room hello as usual.
    if (action === 'random-character') {
      if (this.session) return;
      const pick = pickRandomCharacter(
        this.content.playable.filter(i => this.profile.unlocked.includes(i)),
        this.character
      );
      this.character = pick;
      this.level = rememberedLevel(this.profile, pick);
      this.render();
      this.root.querySelector(`.tag-character-grid [data-id="${pick}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (action === 'variant') {
      if (this.session) return;
      (this.variants ??= {})[this.character] = id;
      this.render();
      return;
    }

    if (action === 'reconnect') {
      await this.session?.reconnect();
      return;
    }

    if (action === 'back') {
      if (!this.session && this.screen === 'join') {
        this.screen = 'select';
        this.status = '';
        this.render();
        this.sceneChanged();
        return;
      }

      if (
        !this.session ||
        (this.session.seat ?? this.session.peer.seat) !== 0 ||
        (this.view && this.view.phase !== 'lobby')
      )
        return;

      this.working = true;
      clearTimeout(this.tap?.timer);
      this.tap = null;

      try {
        const session = this.session;

        if (session) {
          session.onView = () => {};
          session.onDuel = () => {};
          session.onStatus = () => {};
          await session.pause();
          await session.peer.close();
          session.engine?.destroy();
        }

        this.session = null;
        this.view = null;
        this.screen = 'select';
        this.status = '';
        this.tab = 'deck';
        this.selection.clear();

        await this.onBack(this.profile);
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'join') {
      this.hostSlot = this.resumeSlot = this.resumeRun = null;
      this.screen = 'join';
      this.status = '';
      (this.roomBrowser ??= new RoomBrowser()).reset();
      this.render();
      this.sceneChanged();
      this.loadRooms();
      return;
    }
    // Room list (room-list.js): a listed room joins like a typed code.
    if (action === 'room-refresh') {
      this.loadRooms();
      return;
    }
    if (action === 'room-page') {
      this.roomBrowser?.setPage(el.dataset.page);
      this.redrawRooms();
      return;
    }
    // Full and running rooms are listed to watch (spectate-ui.js); a join answered with a watch ticket opens it too.
    if (action === 'watch-listed') {
      if (this.working || !/^[A-Z2-9]{5}$/.test(el.dataset.code || '')) return;
      const endpoint = await this.endpoint();
      this.onSpectate({ kind: 'tag', code: el.dataset.code, endpoint });
      return;
    }
    if (action === 'join-listed') {
      if (this.working || !/^[A-Z2-9]{5}$/.test(el.dataset.code || '')) return;
      this.joinCode = el.dataset.code;
      return this.action('join-room', el);
    }

    if (action === 'finale-mode' || action === 'finale-pick') {
      this.working = true;
      try {
        await this.session.request(action, action === 'finale-mode' ? el.dataset.mode : Number(el.dataset.index));
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'loop-vote') {
      this.working = true;
      try {
        await this.session.request('loop-vote', !this.view.loopVotes?.[this.view.seat]);
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }
    if (action === 'finale-vote' || action === 'finale-skip') {
      this.working = true;
      try {
        await this.session.request(
          action,
          action === 'finale-vote' ? !this.view.finale?.votes?.[this.view.seat] : null
        );
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'cursed-choose' || action === 'cursed-reroll' || action === 'cursed-skip') {
      this.working = true;
      try {
        await this.session.request(action, el.dataset.relic);
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    if (action === 'sell-relic') {
      if (this.view.paused || !this.session.connected) return;
      this.working = true;
      try {
        const result = await this.session.request('sell-relic', el.dataset.relic);
        this.notice?.(`Sold ${this.content.artifacts[result.relic]?.[0] || 'relic'} for ${result.coins} coins.`);
      } finally {
        this.working = false;
        this.render();
      }
      if (document.querySelector('#modal[open] .relic-ledger')) this.relicsDialog();
      return;
    }
    if ((action === 'shop-lock' || action === 'select') && /changed their picks/.test(this.status)) this.status = '';
    if (action === 'shop-lock') {
      const view = this.view;
      if (view.paused || !this.session.connected || view.phase !== 'shop') return;
      if (el.dataset.intent === 'next' && view.run.reward_slots?.kind === 'deck' && view.run.reward_slots.pending) {
        this.showRewards?.();
        return;
      }
      this.working = true;
      try {
        await this.flushCart();
        const intent = this.view.shopping?.locks?.[this.view.seat] === el.dataset.intent ? null : el.dataset.intent;
        await this.session.request('shop-lock', { intent, cartRev: this.view.shopping?.cartRev });
        playUISound('shop-select');
      } finally {
        this.working = false;
        if (this.alive && this.view?.phase !== 'duel') this.render();
      }
      return;
    }

    if (action === 'start') {
      this.working = true;
      try {
        await this.session.request('start');
      } finally {
        this.working = false;
        this.render();
      }
      return;
    }

    // Tag save slots (user, 2026-11-29): Host opens the slot window (tagSlotsWindow); Continue hosts the saved run in a new
    // room where whoever joins plays Player 2 (storage.tag_slots, tag-resume in mobile_backend.py).
    if (action === 'host-pick') {
      if (this.working) return;
      await this.tagSlotsWindow();
      return;
    }
    // Quick Match (quick-match.js): a new run in the first empty save slot, or the slot the player picks to overwrite.
    if (action === 'quick') {
      if (this.working || this.session) return;
      const slots = await this.backend('tag-slots');
      this.tagSlotList = slots;
      const free = slots.find(entry => !entry.run);
      if (!free) {
        await this.tagSlotsWindow(true);
        return;
      }
      this.startQuickMatch(free.slot);
      return;
    }
    if (action === 'quick-slot') {
      if (this.working || this.session) return;
      this.startQuickMatch(+el.dataset.slot);
      return;
    }
    if (action === 'quick-cancel') {
      this.quick?.cancel();
      return;
    }
    if (action === 'slot-choice') {
      this.slotChoiceWindow(+el.dataset.slot);
      return;
    }
    if (action === 'host-slot' || action === 'resume-slot') {
      const slot = +el.dataset.slot,
        saved = this.tagSlotList?.find(entry => entry.slot === slot)?.run || null;
      if (action === 'resume-slot' && !saved) return;
      document.querySelector('#modal')?.close();
      this.hostSlot = action === 'host-slot' ? slot : null;
      this.resumeSlot = action === 'resume-slot' ? slot : null;
      this.resumeRun = action === 'resume-slot' ? saved : null;
      await this.action('host', el);
      return;
    }
    if (['host', 'join-room', 'rejoin'].includes(action)) {
      // Enter in the code box, or a second tap, used to send another join while the first was still waiting.
      if (this.working) return;

      const code = action === 'rejoin' ? el.code : this.joinCode.trim().toUpperCase();
      if (action === 'join-room' && !/^[A-Z2-9]{5}$/.test(code)) throw Error('Enter the five-character room code.');

      this.working = true;
      this.status = '';
      this.render();

      try {
        const endpoint = await this.endpoint();

        const hosting = action === 'host' || action === 'rejoin';
        // Quick Match rooms (user, 2026-12-10: "disable the cheat menu in matchmaking"): mobile.js cheatVisible hides the cheat
        // panel while this is set. A rejoin keeps the saved room's mark (rejoinSavedRoom); any other host or join clears it.
        if (action !== 'rejoin') this.quickRoom = !!(this.quickHosting || this.quickJoining);
        this.session = new TagSession({
          endpoint,
          sleeve: this.sleeve(),
          character: this.character,
          variant: this.chosenVariant(),
          profile: this.profile,
          level: this.level,
          easy: !!this.easy,
          mode: this.mode || '',
          slot: hosting && !this.resumeSlot ? (this.hostSlot ?? null) : null,
          resumeSlot: hosting ? (this.resumeSlot ?? null) : null,
          content: this.content,
          backend: this.backend,
          onView: nextView => this.update(nextView),
          onDuel: (snapshot, cues) => this.onDuel(snapshot, cues),
          onAbandoned: () => {
            this.status = 'Your tag partner abandoned you';
            this.dialog(
              'Your tag partner abandoned you',
              `<p>Your partner left the tag room.</p>${button('Return to title', 'return-title', 'class="primary"')}`
            );
          },
          randomCards: this.randomCards,
          onPacks: event => {
            this.packQueue = this.packQueue
              .then(async () => {
                await this.onGoldenCards();
                return !this.alive || !this.openPacks
                  ? undefined
                  : new Promise(resolve =>
                      this.openPacks(
                        event.packs,
                        resolve,
                        event.buyer === this.view?.seat ? ownedBefore(this.view?.run?.pool, event.packs) : null
                      )
                    );
              })
              .catch(error => this.error(error));
          },
          onStatus: (state, detail) => {
            this.status =
              state === 'connected' || state === 'waiting'
                ? ''
                : state === 'error'
                  ? friendlyError(detail)
                  : ['disconnected', 'failed', 'reconnecting'].includes(state)
                    ? ''
                    : state === 'signaling-error'
                      ? 'Room service unavailable — retrying'
                      : '';

            this.onStatus(state, detail);
            if (this.view?.phase !== 'duel' && state !== 'route') this.render();
          }
        });

        // A resumed run is listed under its own host duelist and level, not the one picked on this screen.
        const resumed = action === 'host' && this.resumeSlot ? this.resumeRun : null,
          listCharacter = resumed?.characters?.[0] ?? this.character,
          listEasy = resumed ? resumed.easy : !!this.easy,
          listLevel = resumed ? resumed.challenge_level : this.level;
        const listing =
          action === 'host' && !this.quickHosting ? listingBody(this.content.characters[listCharacter]?.name) : {};
        const room = await this.session[action === 'host' ? 'host' : 'join'](
          ...(action === 'join-room' || action === 'rejoin'
            ? [code]
            : [
                listing.listed
                  ? {
                      ...listing,
                      version: roomVersion(replayVersion),
                      character: listCharacter,
                      level: listEasy ? 0 : listLevel,
                      ...(listEasy ? { easy: true } : {})
                    }
                  : {}
              ])
        );
        localStorage.setItem('tag-last-code', room.code);
        if (action !== 'rejoin')
          rememberRoom({
            code: room.code,
            character: this.character,
            variant: this.chosenVariant(),
            level: this.level,
            easy: !!this.easy,
            mode: this.mode || '',
            started: false,
            ...(this.quickRoom ? { quick: true } : {}),
            ...(action === 'host'
              ? {
                  slot: this.resumeSlot ? null : (this.hostSlot ?? null),
                  resumeSlot: this.resumeSlot ?? null,
                  resumeRun: this.resumeRun ?? null
                }
              : {})
          });
      } catch (error) {
        this.session?.peer.suspend();
        this.session = null;
        if (error.spectate) {
          const spec = { ...error.spectate, ticket: { watch: error.spectate.key }, notice: error.message };
          setTimeout(() => this.onSpectate(spec), 0);
          return;
        }
        throw error;
      } finally {
        this.working = false;
        this.render();
        this.sceneChanged();
      }
      return;
    }

    if (action === 'deck-filter') {
      this.deckFilter = el.dataset.filter;
      this.render();
      return;
    }

    if (action === 'view-deck' && fixedDeck(this.view.run, this.content.characters[this.view.run.character])) {
      this.dialog(
        'Your deck',
        `<p>${this.content.characters[this.view.run.character].copycat ? "Copy of opponent's deck" : 'Chosen reward deck'}</p>`
      );
      return;
    }

    if (action === 'view-deck') {
      this.dialog(
        'Your deck',
        `<div class="cardgrid">${this.view.run.selected.map(i => `<button data-tag="inspect" data-id="${this.view.run.pool[i]}"><img src="${this.image(this.view.run.pool[i])}"></button>`).join('')}</div>`
      );
      return;
    }

    if (action === 'inspect') {
      this.inspect(id);
      return;
    }

    if (action === 'pack') {
      this.inspectPack(el.dataset.pack);
      return;
    }

    if (action === 'shop-back' || (action === 'opponents' && this.view?.phase === 'shop')) {
      this.tab = 'opponents';
      this.render();
      this.flushShopDeck().catch(error => this.error(error));
      return;
    }

    if (action === 'deck' || action === 'opponents') {
      if (action === 'deck') this.deckOrderKey = null;
      this.tab = this.content.characters[this.view?.run?.character]?.copycat ? 'opponents' : action;
      this.render();
      return;
    }

    if (action === 'item') {
      const item = this.view.run.shop[index];
      if (item.kind === 'single') {
        this.inspect(item.id);
        return;
      }

      if (item.kind === 'artifact') {
        this.dialog(
          '',
          relicCard(this.content, item.id, {
            price: item.sold ? '' : `<span>${item.price}</span><img src="assets/ui/coins.png" alt="coins">`
          })
        );
        return;
      }

      if (item.kind === 'pack') {
        this.inspectPack(item.id);
        return;
      }

      this.dialog(
        item.name,
        `<p>Adds these cards to your collection. ${item.price} gold</p><div class="cardgrid">${[...new Set(item.cards)].map(id => `<button class="cardbtn" data-tag="inspect" data-id="${id}"><img loading="lazy" src="${this.image(id)}"><span>${esc(this.cardById(id)?.name || id)}</span></button>`).join('')}</div>`
      );
      return;
    }

    if (action === 'relics') {
      this.relicsDialog();
      return;
    }

    if (action === 'scorecard') {
      if (this.showScorecard) await this.showScorecard();
      return;
    }

    if (action === 'select') {
      const view = this.view,
        stock = view.run.shop[index],
        theirs = view.shopping?.carts?.[1 - view.seat] || [];
      if (
        !stock ||
        stock.sold ||
        view.phase !== 'shop' ||
        !this.session.connected ||
        view.paused ||
        theirs.includes(index)
      )
        return;
      if (
        (this.content.characters[view.run.character].copycat ||
          this.content.characters[view.run.character].engine_deck) &&
        stock.kind !== 'artifact'
      )
        return;
      if (this.selection.has(index)) this.selection.delete(index);
      else {
        if (
          stock.price + [...this.selection, ...theirs].reduce((sum, i) => sum + (view.run.shop[i]?.price || 0), 0) >
          view.run.gold
        ) {
          playUISound('count-coins');
          throw Error('Not enough gold for both carts');
        }
        this.selection.add(index);
      }
      playUISound('shop-select');
      this.render();
      this.queueCart();
      return;
    }

    // Saved decks (deck-slots.js, user 2026-11-27): this player's own 3 slots, kept in their run by the host (deck-slots action).
    if (action === 'deck-slots') {
      if (this.view?.run) this.dialog('Saved decks', this.deckSlotsWindow());
      return;
    }
    if (action === 'deck-slot-save' || action === 'deck-slot-overwrite') {
      const slotNumber = Number(el.dataset.slot),
        run = this.view?.run;
      if (!run || !this.session?.connected) return;
      if (action === 'deck-slot-save' && deckSlots(run)[slotNumber]) {
        this.dialog(`Save over Deck ${slotNumber + 1}?`, saveOverMarkup(slotNumber, button));
        return;
      }
      const slots = withSlot(run, slotNumber, slotFromDeck(run.pool, run.selected));
      this.working = true;
      try {
        await this.session.request('deck-slots', slots);
        run.deck_slots = slots;
      } finally {
        this.working = false;
      }
      this.dialog('Saved decks', this.deckSlotsWindow());
      this.toast?.(`Deck ${slotNumber + 1} saved.`);
      return;
    }
    if (action === 'deck-slot-load') {
      const slotNumber = Number(el.dataset.slot),
        view = this.view,
        run = view?.run,
        slot = run && deckSlots(run)[slotNumber];
      if (!slot || fixedDeck(run, this.content.characters[run.character]) || !['draft', 'shop'].includes(view.phase))
        return;
      document.querySelector('#modal')?.close();
      if (view.phase === 'draft' && view.ready[view.seat]) await this.unlockForEdit();
      this.editDeck(deckFromSlot(run.pool, slot));
      playUISound('deck-select');
      this.render();
      this.toast?.(`Deck ${slotNumber + 1} loaded.`);
      return;
    }
    if (action === 'deselect-all') {
      this.dialog(
        'Deselect all?',
        `<p>Take every card out of your deck?</p>${button('Deselect all', 'deselect-all-confirm', 'class="primary"')}`
      );
      return;
    }

    if (action === 'deselect-all-confirm') {
      document.querySelector('#modal')?.close();
      const characterInfo = this.content.characters[this.view.run.character];
      if (fixedDeck(this.view.run, characterInfo)) return;
      if (this.view.phase === 'draft' && this.view.ready[this.view.seat]) await this.unlockForEdit();
      this.editDeck([]);
      this.render();
      return;
    }

    if (action === 'card') {
      if (
        fixedDeck(this.view.run, this.content.characters[this.view.run.character]) ||
        !['draft', 'shop'].includes(this.view.phase)
      )
        return;

      // What the tap meant when it was drawn (deck-stacks.js tapIntent): a full stack takes every copy out, − one copy.
      // It is resolved against the deck after any wait, so a quick second tap on a stale tile never puts a copy back.
      const tap = steadyTap(this.view.run, tapIntent(el, 'index'));

      // Editing a locked-in deck unlocks the pick first; press the swords again when it's done.
      if (this.view.phase === 'draft' && this.view.ready[this.view.seat]) await this.unlockForEdit();

      const { selected } = applyTaps(this.view.run, this.view.run.selected, [tap]);

      // Taps that arrive within one frame redraw once (Nori, Discord 2026-11-20): the redraw still lands before the next paint.
      this.editDeck(selected);
      playUISound('deck-select');
      this.renderSoon();
      return;
    }

    this.working = true;

    try {
      if (action === 'reveal-opponent' && !el.dataset.confirmed) {
        this.dialog(
          'Confirm Reveal',
          `<div class="settings-actions">${button(`Reveal · <span class="reveal-cost-inline">${revealCostLabel(revealCost(this.view.run))}</span>`, 'reveal-opponent', `data-id="${id}" data-confirmed="1" class="primary"`)}${button('Cancel', 'cancel-exit')}</div>`
        );
        return;
      }
      if (action === 'reveal-opponent') {
        document.querySelector('#modal')?.close();
        await playPortraitReveal({
          before: this.root.querySelector(`[data-encounter="${id}"] .encounter-hero`),
          update: async () => {
            await this.session.request('reveal-opponent', id);
            this.render();
          },
          after: () => this.root.querySelector(`[data-encounter="${id}"] .encounter-hero`),
          active: () => this.alive && this.view?.phase === 'draft'
        });
      } else if (action === 'boss-reroll') {
        await this.session.request('boss-reroll', id);
      } else if (action === 'peek-deck') {
        const ids = await this.session.request('peek-deck', id);
        this.dialog(
          'Opponent deck',
          `<div class="cardgrid opponent-deck-grid">${ids.map(id => `<button class="cardbtn" data-tag="inspect" data-id="${id}"><img src="${this.image(id)}"></button>`).join('')}</div>`
        );
      } else if (action === 'choose') {
        this.view.run.opponent = id;
        this.saveDraft();
        this.render();
      } else if (action === 'auto') {
        this.view.run.selected = await this.backend('tag-auto-preview', this.view.run);
        this.saveDraft();
        this.render();
      }

      // The swords lock in at once: the deck and this opponent. On the locked opponent they unlock; on another, they move the lock.
      else if (action === 'lock-opponent') {
        const view = this.view,
          run = view.run,
          characterInfo = this.content.characters[run.character],
          main = run.selected.filter(i => !(this.cardById(run.pool[i])?.data.type & TYPE_FUSION)).length;

        if (view.ready[view.seat] && view.opponents[view.seat] === id) await this.session.request('unready');
        else {
          const minimum = deckMinimum(run, characterInfo);

          const maximum = deckMaximum(run, characterInfo);
          if (!fixedDeck(run, characterInfo) && (main < minimum || main > maximum)) {
            this.tab = 'deck';
            throw Error(
              `Your main deck has ${main} cards. Choose ${minimum} to ${maximum} cards, then press the swords again.`
            );
          }

          const over = fixedDeck(run, characterInfo) ? [] : overCopyLimit(run, id => this.cardById(id));
          if (over.length) {
            this.tab = 'deck';
            this.render();
            this.dialog(copyLimitTitle(over), copyLimitBody(over));
            return;
          }

          // Copycat Mirror's relic for this Duel, asked once the opponent is picked (mobile.js askCopycat; user Dec 11).
          await this.askCopycat(this.view?.run || run);
          run.opponent = id;
          this.saveDraft();
          await this.session.request('ready', { selected: run.selected, opponent: id });
        }
      } else if (action === 'inspect') this.inspect(id);
      else if (['unready'].includes(action)) await this.session.request(action);
    } finally {
      this.working = false;
      if (
        this.alive &&
        this.view &&
        this.view.phase !== 'duel' &&
        ['lock-opponent', 'unready', 'boss-reroll', 'reveal-opponent'].includes(action)
      )
        this.render();
    }
  }

  // Card marks (card-marks.js): shown at once, then sent to the host, which keeps them in this player's run for the
  // weighting. Marks are not deck edits, so they work while locked in and travel straight away.
  async cycleMark(el) {
    const view = this.view;
    if (
      !view?.run ||
      this.marking ||
      view.paused ||
      !this.session?.connected ||
      !['draft', 'shop'].includes(view.phase)
    )
      return;
    const id = Number(el.dataset.cardMark),
      next = nextMark(cardMark(view.run, id)),
      old = view.run.card_marks;
    view.run.card_marks = { ...(old || {}) };
    if (next) view.run.card_marks[id] = next;
    else delete view.run.card_marks[id];
    paintMarks(this.root, view.run, id);
    playUISound('deck-select');
    this.marking = true;
    try {
      await this.session.request('mark', [id, next]);
      this.onRunMark(view.run.character, id, next);
    } catch (error) {
      if (this.view === view) {
        view.run.card_marks = old;
        paintMarks(this.root, view.run, id);
      }
      this.error(error);
    } finally {
      this.marking = false;
    }
  }
  // The saved deck slots window for this run's deck.
  deckSlotsWindow() {
    const run = this.view.run;
    return deckSlotsMarkup({
      run,
      pool: run.pool,
      selected: run.selected,
      lookup: id => this.cardById(id),
      image: this.image,
      action: button
    });
  }
  // Unlocks (un-readies) this player so the deck can be edited again.
  async unlockForEdit() {
    this.working = true;
    try {
      await this.session.request('unready');
    } finally {
      this.working = false;
    }
  }

  // Keeps the draft deck choice in localStorage (draftKey) so a reload does not lose it.
  saveDraft() {
    if (!this.draftKey || this.view?.phase !== 'draft') return;

    this.localDraft = { selected: [...this.view.run.selected], opponent: this.view.run.opponent };

    localStorage.setItem(this.draftKey, JSON.stringify(this.localDraft));
  }

  // Takes each new room view from the host, keeps the 'tag-active-room' note current, and redraws what changed.
  update(view) {
    const room = savedRoom();
    if (room && room.code === this.session?.code) {
      if (['complete', 'gameover'].includes(view.phase)) forgetRoom();
      else if (view.phase !== 'lobby' && !room.started) rememberRoom({ ...room, started: true });
    }

    if (
      /That choice is stale|Wait for your teammate\.|No active duel\.|The carts changed|already picked that item|That boss has already changed|State changed/.test(
        this.status
      )
    )
      this.status = '';

    view = structuredClone(view);
    // Absolute Random in Tag (2026-11-16): open this player's free Random Packs once, then clear them on the host.
    const free = view.run?.free_packs;
    if (free?.length && this.freePacksShown !== JSON.stringify(free) && this.openPacks) {
      this.freePacksShown = JSON.stringify(free);
      this.packQueue = this.packQueue
        .then(async () => {
          await this.session?.randomLoad;
          if (!this.alive) return;
          await new Promise(resolve => this.openPacks(free, resolve));
          await this.session?.request('free-packs-seen');
        })
        .catch(error => this.error(error));
    }

    if (view.phase === 'draft') {
      const key =
        'tag-draft:' + this.session.code + ':' + view.seat + ':' + view.run.round + ':' + JSON.stringify(view.run.pool);

      if (this.draftKey !== key) {
        this.draftKey = key;
        try {
          this.localDraft = JSON.parse(localStorage.getItem(key) || 'null');
        } catch {
          this.localDraft = null;
        }
        // A deck edited in the shop that the host had not confirmed yet carries into opponent select.
        const shopDeck = this.shopDeck;
        if (
          !this.localDraft &&
          shopDeck?.code === this.session.code &&
          shopDeck.round === view.run.round &&
          shopDeck.selected.every(i => i < view.run.pool.length)
        )
          this.localDraft = { selected: [...shopDeck.selected], opponent: null };
        this.shopDeck = null;
      }

      if (this.localDraft && !view.ready[view.seat]) {
        view.run.selected = [...this.localDraft.selected];
        view.run.opponent = view.run.routes.includes(this.localDraft.opponent) ? this.localDraft.opponent : null;
      }
    } else if (this.draftKey) {
      localStorage.removeItem(this.draftKey);
      this.draftKey = null;
      this.localDraft = null;
    }

    const before = this.view?.phase,
      lastShop = before === 'shop' ? this.view.shopping : null;
    if (view.phase === 'shop') {
      // A trade renumbers the collection, so a shop deck edit the host hadn't confirmed when the trade began is dropped.
      if (view.trade && view.trade.status !== 'idle') this.shopDeck = null;
      const shopDeck = this.shopDeck;
      if (
        shopDeck &&
        (shopDeck.code !== this.session.code ||
          shopDeck.round !== view.run.round ||
          shopDeck.selected.some(i => i >= view.run.pool.length))
      )
        this.shopDeck = null;
      else if (shopDeck) {
        if (shopDeck.sent && JSON.stringify(shopDeck.selected) === JSON.stringify(view.run.selected))
          this.shopDeck = null;
        else view.run.selected = [...shopDeck.selected];
      }
      // The host's cart wins, except while this player's own taps are still on their way.
      if (!this.cartDirty) this.selection = new Set(view.shopping?.carts?.[view.seat] || []);
      const theirs = view.shopping?.carts?.[1 - view.seat] || [],
        locks = view.shopping?.locks || [];
      if (
        lastShop?.locks?.[view.seat] === 'buy' &&
        !locks[view.seat] &&
        lastShop.event?.id === view.shopping?.event?.id &&
        JSON.stringify(lastShop.carts?.[1 - view.seat]) !== JSON.stringify(theirs)
      )
        this.status = 'Your teammate changed their picks. Press Buy again.';
    } else if (before === 'shop' || !view.phase) {
      this.selection.clear();
      this.cartDirty = false;
      clearTimeout(this.cartTimer);
    }
    if (view.phase !== 'shop' && view.phase !== 'draft') this.shopDeck = null;
    const event = view.phase === 'shop' ? view.shopping?.event : null,
      fresh = !!event && this.shopEventSeen !== undefined && event.id !== this.shopEventSeen;
    this.shopEventSeen = view.phase === 'shop' ? (event?.id ?? null) : undefined;
    const previousArt = fresh && event.kind === 'reroll' && before === 'shop' ? juice.shopArt(this.root) : null;

    const entrance =
      this.view?.phase === 'lobby' && view.phase === 'draft'
        ? captureCharacterEntrance(
            this.root.querySelectorAll('.tag-player-portrait>img')[view.seat] ||
              this.root.querySelector('.duelist-hero>img')
          )
        : null;

    const scroll = saveDeckScroll(tagDeckArea(this.root));

    if (before === 'duel' && view.phase !== 'duel') this.resetDeckFilters(false);
    // After a duel the shop shows first; after the shop, opponent select. A deck editor that is open stays open.
    if (before === 'duel' && view.phase === 'shop') this.tab = 'opponents';
    this.view = view;
    if (view.phase !== 'shop') keeperTalk.hush();
    this.updateRoomBadge();
    this.profile = view.profile;
    this.saveProfile(view.profile);
    this.onView(view);

    if (view.phase !== 'duel') {
      this.render();
      restoreDeckScroll(tagDeckArea(this.root), scroll);
    }

    if (fresh) this.playShopEvent(event, previousArt).catch(error => this.error(error));
    // A golden card or DNA Rewrite choice still open (after a reload, or the teammate's Golden Sleeve) is offered again:
    // Next duel waits for it.
    else if (view.phase === 'shop' && view.shopping?.choosing?.[view.seat] && !this.offeringChoice) {
      this.offeringChoice = true;
      this.packQueue
        .then(() => this.alive && this.onGoldenCards())
        .catch(error => this.error(error))
        .finally(() => {
          this.offeringChoice = false;
        });
    }

    if (view.phase === 'draft' && view.run.round === 0) this.openStartingPacks(view, entrance);

    if ((!before || before === 'duel') && ['shop', 'complete'].includes(view.phase) && view.run.reward_slots?.pending)
      this.showRewards?.();
    // A victory deck still to choose holds the team in the shop (tag_campaign reward_waiting): with no window open, the
    // choice comes back so it can't be lost (IceRain on Discord, 2026-11-28).
    else if (
      before === 'shop' &&
      view.phase === 'shop' &&
      view.run.reward_slots?.kind === 'deck' &&
      view.run.reward_slots.pending &&
      !document.querySelector('#modal')?.open
    )
      this.showRewards?.();
  }

  // The shareable run card, as on the solo ending. View updates re-render the ending, so the drawn card is kept and put back.
  endCard(run) {
    const slot = this.root.querySelector('.tag-run-card-slot');
    if (!slot) return;
    const key = [
      this.session?.code,
      run.started_at,
      run.character,
      run.stage,
      run.round,
      run.gold,
      (run.artifacts || []).join()
    ].join(':');
    if (this.runCard?.key !== key) {
      const box = document.createElement('div');
      box.className = 'tag-run-card';
      box.innerHTML = `<figure class="run-card"><canvas class="run-card-canvas" width="1080" height="1350" role="img" aria-label="Run summary"></canvas></figure><div class="run-card-share">${button('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>Copy image', 'copy-run-card', 'class="primary run-card-copy" disabled')}${button('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/></svg>Download', 'save-run-card', 'class="run-card-copy run-card-save" disabled')}${runCardDeckButton('data-tag')}<p class="run-card-status" role="status" aria-live="polite"></p></div>`;
      const canvas = box.querySelector('canvas'),
        card = id =>
          this.cardById(Number(id)) || this.content.tokenCards?.find(candidate => candidate.id === Number(id));
      this.runCard = { key, box, run };
      mountRunCard(canvas, run, {
        content: this.content,
        character: this.content.characters[run.character],
        card,
        cardImage: this.image,
        relicImage,
        assetURL
      })
        .then(ready => {
          if (this.runCard?.box !== box) return;
          // Left the ending before the artwork loaded: draw it again on the way back.
          if (!ready) {
            this.runCard = null;
            return;
          }
          box.querySelectorAll('.run-card-copy').forEach(copyButton => (copyButton.disabled = false));
          offerRunCardDeck(box);
        })
        .catch(error => {
          console.error(error);
          const status = box.querySelector('.run-card-status');
          if (status) status.textContent = 'The run summary image could not be drawn.';
        });
    }
    slot.replaceWith(this.runCard.box);
  }

  // Plays the character entrance, then opens the run's starting packs: once per run and seat, remembered in
  // localStorage ('tag-starting-packs:...' = '1'; the key format must stay).
  openStartingPacks(view, entrance) {
    // Keyed by the run, not the room: a saved run continued in a new room (Tag save slots, 2026-11-29) has a new code and
    // must not open its starting packs again. The room-code key is still read for runs that were open before.
    const run = view.run,
      characterInfo = this.content.characters[run.character],
      key = 'tag-starting-packs:' + view.seat + ':' + run.started_at + ':' + run.character,
      roomKey = 'tag-starting-packs:' + this.session.code + ':' + view.seat + ':' + run.started_at;

    if (
      characterInfo.copycat ||
      characterInfo.engine_deck ||
      !run.packs?.length ||
      !this.openPacks ||
      (run.round || 0) > 0 ||
      this.startingPacksKey === key ||
      localStorage.getItem(key) ||
      localStorage.getItem(roomKey)
    )
      return;

    this.startingPacksKey = key;

    const packs = run.packs.map((cards, i) => ({ id: run.pack_ids[i], cards }));

    this.packQueue = this.packQueue
      .then(async () => {
        if (!this.alive) return;

        await new Promise(resolve => {
          let opened = false;

          const show = () => {
            opened = true;
            if (!this.alive) {
              resolve();
              return;
            }
            this.closeStartingPacks = this.openPacks(
              packs,
              () => {
                this.closeStartingPacks = null;
                localStorage.setItem(key, '1');
                resolve();
              },
              ownedBefore(run.pool, packs)
            );
          };

          characterEntrance(entrance, show)
            .then(() => {
              if (!opened) {
                this.startingPacksKey = null;
                resolve();
              }
            })
            .catch(error => {
              this.error(error);
              resolve();
            });
        });
      })
      .catch(error => this.error(error));
  }

  // Removes listeners and timers when the player leaves Tag.
  destroy() {
    this.quick?.cancel();
    setChatPlace(null);
    clearTimeout(this.cartTimer);
    cancelCharacterEntrance();
    this.closeStartingPacks?.();
    this.closeStartingPacks = null;
    this.root.removeEventListener('contextmenu', this.context);
    this.roomBadge?.remove();
    clearTimeout(this.finaleRollTimer);
    this.cancelTradeHold();
    this.root.removeEventListener('pointerup', this.cancelTradeHold);
    this.root.removeEventListener('pointercancel', this.cancelTradeHold);
    this.root.removeEventListener('scroll', this.cancelTradeHold, true);
    window.visualViewport?.removeEventListener('resize', this.viewport);
    window.removeEventListener('ygo-ui-scale', this.viewport);
    this.root.style.removeProperty('--tag-visible-height');
    this.alive = false;
    clearTimeout(this.tap?.timer);
    document.removeEventListener('click', this.click, true);
    this.root.removeEventListener('pointerdown', this.down);
    this.root.removeEventListener('pointermove', this.move);
  }
}
