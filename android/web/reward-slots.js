// The card-reward screen after a duel: slot-machine style reels that spin to the card the backend already chose.
// Imported by mobile.js and engine-rewards.js (both with the ?v=reward-persistent-1 cache-busting suffix; keep it in
// step with the importers). Needs the CSS classes reward-*, reel-* and ultra-* from mobile.css.
import { rewardAudio } from './reward-slot-audio.js';
import { deckRewardRarities } from './reward-rarity.js';
import { coinLabel } from './coin-label.js';
import { relicEyeIcon } from './relic-eye-icon.js';
import { pageRect } from './ui-zoom.js';

const LP_PER_COIN = 10; // under Blood Toll a reroll costs this many LP per coin of its price
const CARD_WIDTH_SHARE = 0.66; // a reel card is at most this share of the slot's width
const CARD_ASPECT = 0.685; // card width / height
const REEL_CARD_GAP_PX = 5; // space between reel cards
const STOP_JITTER_SHARE = 0.22; // a reel may stop this share of a card off centre (cosmetic)
const REEL_KEYFRAME_COUNT = 41; // keyframes of a reel slide (REEL_KEYFRAME_STEPS + 1)
const REEL_KEYFRAME_STEPS = 40;
const SLOT_GAP_PX = 8; // grid gap between slots
const SLOT_WIDTH_PX = 120; // a slot's natural size
const SLOT_HEIGHT_PX = 220;
const PORTRAIT_SLOT_HEIGHT_PX = 160; // the same for square prizes such as sleeves
const MIN_SLOT_WIDTH_PX = 76; // narrower columns are not used
const COMPACT_SLOT_HEIGHT_PX = 110; // shorter slots get the compact-cards layout
const MIN_FONT_PX = 8; // --reward-font range
const MAX_FONT_PX = 14;
const SHINE_COOLDOWN_MS = 700; // the Ultra Rare light show runs at most this often
const SHINE_MS = 3500; // how long the light show stays
const REDUCED_SHINE_MS = 800; // the same with reduced motion
const SPIN_MS = 3200; // a reel's spin
const REDUCED_SPIN_MS = 180; // the same with reduced motion
const SPIN_STAGGER_MS = 80; // each later slot spins this much longer...
const MAX_STAGGERED_SLOTS = 6; // ...up to this many slots
const PASSING_CARDS = 14; // random cards that roll past before the prize
const MAX_REPEAT_TRIES = 4; // tries to avoid the same card twice in a row
const PRELOAD_WAIT_MS = 1200; // a reel waits at most this long for its pictures to decode
const LAND_SOUND_GAP_MS = 80; // slots landing closer together play one landing sound
const WARMUP_MS = 600; // the effect warm-up stays this long
// Line icon in the deck editor's style (2026-11-05, replaces the old cut-out deck image).
const DECK_ICON =
  '<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="2.5" width="12" height="16" rx="1.8"/><path d="M5 6v13.5A2 2 0 0 0 7 21.5h9"/><path d="m11.5 9.5 2.5-2.5 2.5 2.5-2.5 2.5Z"/></svg>';
// Presentation never chooses a reward. Every final card comes from the backend.
// True once the one-time effect warm-up (end of mountRewardSlots) has run.
let warmed = false;
// Discord Dec 10 (R.Pfunden): with Blood Toll (payment.py) a reroll costs 150 LP, not 15 coins. The button showed coins and
// only checked coins, so a run short on LP got a backend error instead of a greyed button. Tag runs always pay coins.
const REROLL_PRICE = 15,
  lpRun = run => !!run?.artifacts?.includes('cursed_blood_toll') && run.history_mode !== 'tag';
// A reroll costs 15 coins, or 150 LP (15 x 10) under Blood Toll; the LP version must leave at least 1 LP.
export const canReroll = run =>
  lpRun(run) ? Number(run.lp) - REROLL_PRICE * LP_PER_COIN >= 1 : Number(run.gold) >= REROLL_PRICE;
// Price markup for the Reroll button.
export const rerollPrice = run =>
  lpRun(run)
    ? `<b>${(REROLL_PRICE * LP_PER_COIN).toLocaleString()} LP</b>`
    : `<img src="assets/ui/coins.png" alt="coins"><b>${REROLL_PRICE}</b>`;
// HTML of the reward screen: one waiting slot per reward card in run.last_reward_cards (a single older card id is also
// accepted). image/name/esc are the caller's helpers for card pictures, names and HTML escaping.
export function rewardMarkup(run, { image, name, esc }) {
  const ids = run.last_reward_cards || (run.last_reward_card ? [run.last_reward_card] : []);
  return `<section class="reward-screen${ids.length === 1 ? ' single-reward' : ''}"><header><div><strong>+${Number(run.last_gold || 0).toLocaleString()} <img class="earned-coin" src="assets/ui/coins.png" alt="coins"></strong><small>LP ${Number(run.last_healing?.before ?? run.lp).toLocaleString()} → ${Number(run.lp).toLocaleString()}</small></div><div class="reward-wallet"><img src="assets/ui/coins.png" alt="Coins"><b>${coinLabel(run.gold)}</b></div></header><div class="reward-slot-grid">${ids.map((id, i) => `<article class="reward-slot waiting" data-slot="${i}"><div class="reward-slot-frame"><button class="reward-card" data-reward-start="${i}" aria-label="Spin reward slot ${i + 1}"><img alt="" src="assets/card-back.jpg"><span class="reward-start-label">Tap to spin</span></button><span class="reward-rarity" aria-hidden="true">ULTRA RARE</span><strong class="reward-name">Ready to spin</strong></div><button class="reward-reroll" data-reward-reroll="${i}" disabled><span>Reroll</span>${rerollPrice(run)}</button></article>`).join('')}</div><button class="primary reward-confirm" data-do="reward-accept" disabled>Confirm</button><p class="reward-status" role="status"></p><footer>${ids.length > 1 ? '<button class="reward-spin-all" data-reward-spin-all>Spin all</button>' : ''}<nav class="reward-shortcuts" aria-label="Run shortcuts"><button class="reward-shortcut" data-do="relic-ledger" aria-label="View relics" title="View relics">${relicEyeIcon}</button><button class="reward-shortcut" data-do="reward-details" aria-label="Coin breakdown" title="Coin breakdown"><img src="assets/ui/coins.png" alt=""></button><button class="reward-shortcut" data-do="reward-deck" aria-label="Deck editor" title="Deck editor">${DECK_ICON}</button></nav></footer></section>`;
}

// Makes the markup above work. getRun() returns the current run, reroll(i) asks the backend for a new card in slot i,
// tick(progress) and land() are sound hooks (the defaults use reward-slot-audio.js); ultra(id), when given, says
// whether a card counts as Ultra Rare (the default reads the deck's rarities).
// onSelect/onView switch the slots to pick-one mode (portraitPrize = square prizes such as sleeves). Returns
// {refresh, destroy}; destroy() must be called when the screen closes.
export function mountRewardSlots(
  root,
  {
    getRun,
    reroll,
    image,
    name,
    tick,
    land,
    volume = () => 0.7,
    ultra,
    card = () => null,
    reduced = false,
    onSelect = null,
    onView = null,
    canConfirm = () => true,
    portraitPrize = false
  }
) {
  // Rarity of each card in the offered pool (ultra, rare or common); `ultra(id)` overrides it when given.
  const rarity = deckRewardRarities(getRun().reward_slots?.source || getRun().last_reward_cards || [], card);
  const audio = rewardAudio(volume);
  tick ??= progress => audio.tick(progress);
  land ??= () => audio.land();
  const slots = [...root.querySelectorAll('.reward-slot')],
    grid = root.querySelector('.reward-slot-grid'),
    working = new Set(),
    unrevealed = new Set(slots.map((_, i) => i)),
    frames = new Set(),
    pendingReveals = new Set();
  let disposed = false,
    lastLand = 0;
  // Enables or disables Reroll, View, Confirm and Spin all from the current state (nothing rerolls while a slot spins).
  function controls() {
    if (disposed) return;
    const run = getRun();
    root.querySelector('.reward-wallet b').textContent = coinLabel(run.gold);
    slots.forEach((slot, i) => {
      slot.querySelector('.reward-reroll').disabled =
        unrevealed.has(i) || working.has(i) || !run.reward_slots?.pending || !canReroll(run);
      const view = slot.querySelector('[data-reward-view]');
      if (view) view.disabled = unrevealed.has(i) || working.has(i) || !run.reward_slots?.pending;
    });
    root.querySelector('[data-do="reward-accept"]').disabled = working.size > 0 || unrevealed.size > 0 || !canConfirm();
    const all = root.querySelector('[data-reward-spin-all]');
    if (all) {
      all.disabled = ![...unrevealed].some(i => !working.has(i));
      all.hidden = unrevealed.size === 0;
    }
    if (!working.size) audio.stopSpin();
  }
  // Lays out the cards of a reel strip and returns how far (px) it must move to put the winner under the centre pointer.
  function reelPosition(strip) {
    const button = strip.parentElement,
      frameWidth = button.clientWidth,
      frameHeight = button.clientHeight,
      cardWidth = Math.max(1, Math.min(frameWidth * CARD_WIDTH_SHARE, frameHeight * (portraitPrize ? 1 : CARD_ASPECT))),
      step = cardWidth + REEL_CARD_GAP_PX,
      offset = (frameWidth - cardWidth) / 2;
    [...strip.children].forEach((card, index) => {
      card.style.width = cardWidth + 'px';
      card.style.left = offset + index * step + 'px';
    });
    // Cosmetic stopping variance never selects the prize. Keep its entire frame
    // inside the viewport and keep the fixed pointer over the winning card.
    const room = Math.max(0, (frameWidth - cardWidth) / 2 - REEL_CARD_GAP_PX),
      jitter = Number(strip.dataset.stopBias || 0) * Math.min(room, cardWidth * STOP_JITTER_SHARE);
    return Number(strip.dataset.winner) * step - jitter;
  }
  // REEL_KEYFRAME_COUNT keyframes of an ease-out (cubic) slide; a long list is used so the stop can be re-aimed after a resize.
  const reelFrames = distance =>
    Array.from({ length: REEL_KEYFRAME_COUNT }, (_, index) => {
      const progress = index / REEL_KEYFRAME_STEPS;
      return { offset: progress, transform: `translateX(${-distance * (1 - (1 - progress) ** 3)}px)` };
    });
  // After a resize: re-aim finished reels and rewrite the keyframes of reels still spinning.
  function resizeReels() {
    root.querySelectorAll('.reward-reel-strip').forEach(strip => {
      const distance = reelPosition(strip);
      if (strip.classList.contains('settled')) strip.style.transform = `translateX(${-distance}px)`;
      else strip.getAnimations()[0]?.effect?.setKeyframes(reelFrames(distance));
    });
  }
  // Style pixels: UI Scale zooms the page (ui-zoom.js).
  // Picks the number of columns that makes the slots largest (a slot is about 120x220 px, 120x160 for portrait prizes,
  // and at least 76 px wide) and sets --reward-font.
  function layout() {
    const { width: gridWidth, height: gridHeight } = pageRect(grid);
    if (gridWidth <= 0 || gridHeight <= 0 || !slots.length) return;
    let best = 0,
      columns = 1;
    for (let count = 1; count <= slots.length; count++) {
      const rows = Math.ceil(slots.length / count),
        slotWidth = (gridWidth - SLOT_GAP_PX * (count - 1)) / count,
        slotHeight = (gridHeight - SLOT_GAP_PX * (rows - 1)) / rows,
        scale = Math.min(
          slotWidth / SLOT_WIDTH_PX,
          slotHeight / (portraitPrize ? PORTRAIT_SLOT_HEIGHT_PX : SLOT_HEIGHT_PX)
        );
      if (count > 1 && slotWidth < MIN_SLOT_WIDTH_PX) continue;
      if (scale > best) {
        best = scale;
        columns = count;
      }
    }
    grid.classList.toggle(
      'compact-cards',
      (gridHeight - SLOT_GAP_PX * (Math.ceil(slots.length / columns) - 1)) / Math.ceil(slots.length / columns) <
        COMPACT_SLOT_HEIGHT_PX
    );
    grid.style.gridTemplateColumns = `repeat(${columns},minmax(0,1fr))`;
    grid.style.gridTemplateRows = `repeat(${Math.ceil(slots.length / columns)},minmax(0,1fr))`;
    if (portraitPrize)
      grid.style.setProperty(
        '--deck-slot-size',
        Math.max(
          1,
          Math.floor(
            Math.min(
              (gridWidth - SLOT_GAP_PX * (columns - 1)) / columns,
              (gridHeight - SLOT_GAP_PX * (Math.ceil(slots.length / columns) - 1)) / Math.ceil(slots.length / columns) -
                (onView ? 72 : 40)
            )
          )
        ) + 'px'
      );
    grid.style.setProperty('--reward-font', Math.max(MIN_FONT_PX, Math.min(MAX_FONT_PX, MAX_FONT_PX * best)) + 'px');
    resizeReels();
  }
  const resize = new ResizeObserver(layout);
  resize.observe(grid);
  let ultraLights = null,
    ultraTimer = null,
    lastLight = -Infinity;
  // The full-screen light show for an Ultra Rare, at most once per SHINE_COOLDOWN_MS.
  function screenShine() {
    if (disposed || document.hidden || performance.now() - lastLight < SHINE_COOLDOWN_MS) return;
    lastLight = performance.now();
    clearTimeout(ultraTimer);
    ultraLights?.remove();
    ultraLights = document.createElement('div');
    ultraLights.className = 'reward-ultra-screen' + (reduced ? ' reduced' : '');
    ultraLights.setAttribute('aria-hidden', 'true');
    ultraLights.innerHTML =
      '<i class="ultra-beam beam-one"></i><i class="ultra-beam beam-two"></i><i class="ultra-beam beam-three"></i><i class="ultra-beam beam-four"></i><i class="ultra-screen-glow"></i><i class="ultra-confetti-sheet"></i>';
    // A manual popover paints above the reward dialog without taking focus.
    ultraLights.setAttribute('popover', 'manual');
    document.body.append(ultraLights);
    try {
      ultraLights.showPopover?.();
    } catch {}
    ultraTimer = setTimeout(
      () => {
        ultraLights?.remove();
        ultraLights = null;
        ultraTimer = null;
      },
      reduced ? REDUCED_SHINE_MS : SHINE_MS
    );
  }

  // Spins slot i and lands on card `id`. The prize is decided by the backend before this runs; the strip is only show.
  async function reveal(i, id) {
    if (disposed) return;
    const slot = slots[i],
      button = slot.querySelector('.reward-card'),
      img = button.querySelector('img'),
      label = slot.querySelector('.reward-name');
    slot.classList.remove('waiting', 'landed', 'ultra-reward', 'rare-reward', 'common-reward');
    button.removeAttribute('data-reward-start');
    slot.querySelector('.reward-rarity').setAttribute('aria-hidden', 'true');
    audio.spin();
    button.removeAttribute('data-inspect');
    button.disabled = true;
    label.textContent = 'Revealing…';
    img.style.visibility = 'visible';
    slot.classList.add('spinning');
    button.querySelector('.reward-reel-strip')?.remove();
    button.querySelector('.reward-center-arrow')?.remove();
    const pool = [...new Set(getRun().reward_slots?.source || getRun().last_reward_cards || [id])],
      duration = reduced ? REDUCED_SPIN_MS : SPIN_MS + Math.min(i, MAX_STAGGERED_SLOTS) * SPIN_STAGGER_MS;
    const strip = document.createElement('span');
    strip.dataset.stopBias = String(Math.random() * 2 - 1);
    strip.className = 'reward-reel-strip';
    strip.setAttribute('aria-hidden', 'true');
    // The prize is already decided; the strip is cosmetic. It rolls past a fresh random order of the other options and
    // never shows the prize anywhere but where it lands (player report, 2026-11-05: the same fixed order every spin).
    const others = pool.filter(option => String(option) !== String(id)),
      pick = () => (others.length ? others[Math.floor(Math.random() * others.length)] : id);
    const passing = [];
    for (let index = 0; index < PASSING_CARDS; index++) {
      let next = pick();
      for (let tries = 0; others.length > 1 && next === passing[index - 1] && tries < MAX_REPEAT_TRIES; tries++)
        next = pick();
      passing.push(next);
    }
    // PASSING_CARDS random cards pass by, then the prize, then one more so the next card shows beside it.
    const winnerIndex = passing.length;
    let after = pick();
    if (others.length > 1 && after === passing[winnerIndex - 1]) after = pick();
    passing.push(id, after);
    const cardWidth = Math.max(
        1,
        Math.min(button.clientWidth * CARD_WIDTH_SHARE, button.clientHeight * (portraitPrize ? 1 : CARD_ASPECT))
      ),
      stepWidth = cardWidth + REEL_CARD_GAP_PX,
      offset = (button.clientWidth - cardWidth) / 2;
    passing.forEach((code, index) => {
      const card = document.createElement('img');
      card.src = image(code);
      card.alt = '';
      card.style.width = cardWidth + 'px';
      card.style.left = offset + index * stepWidth + 'px';
      if (index === winnerIndex) card.className = 'reel-winner';
      strip.append(card);
    });
    const arrow = document.createElement('i');
    arrow.className = 'reward-center-arrow';
    arrow.setAttribute('aria-hidden', 'true');
    button.append(arrow);
    strip.dataset.winner = winnerIndex;
    button.append(strip);
    img.style.visibility = 'hidden';
    // Decode the bounded strip first, instead of replacing one not-yet-decoded image each tick.
    let preloadTimer;
    await Promise.race([
      Promise.all([...strip.children].map(reelCard => reelCard.decode?.().catch(() => {}))),
      new Promise(resolve => {
        preloadTimer = setTimeout(resolve, PRELOAD_WAIT_MS);
      })
    ]);
    clearTimeout(preloadTimer);
    if (disposed) {
      strip.remove();
      return;
    }
    strip.dataset.winner = winnerIndex;
    const distance = reelPosition(strip);
    const animation = strip.animate(reelFrames(distance), { duration, fill: 'forwards' });
    await new Promise(resolve => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        pendingReveals.delete(finish);
        strip.style.transform = `translateX(${-reelPosition(strip)}px)`;
        strip.classList.add('settled');
        animation.cancel();
        resolve();
      };
      pendingReveals.add(finish);
      let last = -1;
      function step() {
        if (disposed || document.hidden) {
          finish();
          return;
        }
        const progress = Math.min(1, Number(animation.currentTime || 0) / duration),
          index = Math.round(winnerIndex * (1 - (1 - progress) ** 3));
        if (index !== last) {
          last = index;
          tick(progress);
        }
        if (progress >= 1) {
          finish();
          return;
        }
        const raf = requestAnimationFrame(() => {
          frames.delete(raf);
          step();
        });
        frames.add(raf);
      }
      step();
    });
    if (disposed) return;
    img.src = image(id);
    img.alt = name(id);
    img.style.visibility = 'hidden';
    label.textContent = name(id);
    slot.classList.remove('spinning');
    slot.classList.add('landed');
    const tier = ultra ? (ultra(id) ? 'ultra' : 'common') : rarity.get(Number(id)) || 'common';
    slot.classList.add(tier + '-reward');
    slot.querySelector('.reward-rarity').textContent =
      tier === 'ultra' ? 'ULTRA RARE' : tier === 'rare' ? 'RARE' : 'COMMON';
    slot.querySelector('.reward-rarity').removeAttribute('aria-hidden');
    if (tier === 'ultra') {
      slot.classList.add('ultra-reward');
      slot.querySelector('.reward-rarity').removeAttribute('aria-hidden');
      audio.ultra();
      screenShine();
    }
    button.disabled = false;
    if (onSelect) button.dataset.rewardSelect = i;
    else button.dataset.inspect = id;
    button.setAttribute(
      'aria-label',
      'Inspect ' +
        name(id) +
        ' (' +
        (tier === 'ultra' ? 'Ultra Rare' : tier === 'rare' ? 'Rare' : 'Common') +
        ' reward)'
    );
    if (performance.now() - lastLand > LAND_SOUND_GAP_MS) {
      lastLand = performance.now();
      land();
    }
  }
  controls();
  // Starts one waiting slot.
  async function startSlot(i) {
    if (working.has(i) || !unrevealed.has(i)) return;
    if (!working.size) audio.newRoll();
    working.add(i);
    controls();
    try {
      await reveal(i, getRun().last_reward_cards?.[i] ?? getRun().last_reward_card);
      unrevealed.delete(i);
    } finally {
      working.delete(i);
      controls();
    }
  }
  // One delegated click handler for view, select, spin all, spin and reroll buttons.
  async function click(event) {
    const view = event.target.closest('[data-reward-view]');
    if (view) {
      if (!view.disabled && onView) onView(Number(view.closest('[data-slot]').dataset.slot));
      return;
    }
    const selected = event.target.closest('[data-reward-select]');
    if (selected && !selected.disabled && onSelect) {
      onSelect(Number(selected.dataset.rewardSelect));
      controls();
      return;
    }
    const all = event.target.closest('[data-reward-spin-all]');
    if (all) {
      if (!all.disabled) await Promise.all([...unrevealed].map(startSlot));
      return;
    }
    const start = event.target.closest('[data-reward-start]');
    if (start) {
      if (!start.disabled) await startSlot(Number(start.dataset.rewardStart));
      return;
    }
    const button = event.target.closest('[data-reward-reroll]');
    if (!button || button.disabled) return;
    const i = Number(button.dataset.rewardReroll);
    if (working.has(i)) return;
    audio.newRoll();
    working.add(i);
    controls();
    const slot = slots[i];
    slot.querySelector('.reward-card').disabled = true;
    slot.querySelector('.reward-card img').style.visibility = 'hidden';
    slot.querySelector('.reward-name').textContent = 'Rolling…';
    slot.querySelector('.reward-reel-strip')?.remove();
    try {
      await reroll(i);
      await reveal(i, getRun().last_reward_cards[i]);
    } catch (error) {
      if (disposed) return;
      root.querySelector('.reward-status').textContent = error.message || 'Unable to reroll.';
      await reveal(i, getRun().last_reward_cards[i]);
    } finally {
      working.delete(i);
      controls();
    }
  }
  root.addEventListener('click', click);
  layout();
  // The first Ultra Rare of a session stalled for 0.2 to 0.3 s as it landed (measured 2026-11-11, player reports of lag
  // on Ultra Rares): the browser set up its glow, foil and light effects for the first time on that frame. They are
  // drawn once, almost invisibly, while the screen opens, so that cost is paid before any reel moves.
  if (!reduced && !warmed && slots.length) {
    warmed = true;
    const ghost = slots[0].cloneNode(true);
    ghost.className = 'reward-slot landed ultra-reward';
    ghost.removeAttribute('data-slot');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.inert = true;
    ghost.style.cssText =
      'position:fixed;left:0;top:0;width:120px;height:200px;opacity:.01;pointer-events:none;z-index:-1';
    ghost.querySelectorAll('[data-reward-start],[data-reward-reroll]').forEach(element => {
      element.removeAttribute('data-reward-start');
      element.removeAttribute('data-reward-reroll');
    });
    const strip = document.createElement('span');
    strip.className = 'reward-reel-strip settled';
    strip.innerHTML =
      '<img alt="" src="assets/card-back.jpg" class="reel-winner" style="left:0;width:50%"><img alt="" src="assets/card-back.jpg" style="left:50%;width:50%">';
    ghost.querySelector('.reward-card')?.append(strip);
    const lights = document.createElement('div');
    lights.className = 'reward-ultra-screen';
    lights.setAttribute('aria-hidden', 'true');
    lights.style.opacity = '.01';
    lights.innerHTML =
      '<i class="ultra-beam beam-one"></i><i class="ultra-beam beam-two"></i><i class="ultra-beam beam-three"></i><i class="ultra-beam beam-four"></i><i class="ultra-screen-glow"></i><i class="ultra-confetti-sheet"></i>';
    root.append(ghost, lights);
    setTimeout(() => {
      ghost.remove();
      lights.remove();
    }, WARMUP_MS);
  }
  return {
    refresh: controls,
    destroy() {
      if (disposed) return;
      disposed = true;
      clearTimeout(ultraTimer);
      ultraLights?.remove();
      ultraLights = null;
      audio.destroy();
      resize.disconnect();
      root.removeEventListener('click', click);
      for (const frameId of frames) cancelAnimationFrame(frameId);
      frames.clear();
      for (const finish of pendingReveals) finish();
      pendingReveals.clear();
      root.querySelectorAll('.reward-reel-strip,.reward-center-arrow').forEach(element => element.remove());
    }
  };
}
