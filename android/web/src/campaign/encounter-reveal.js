// The route screen's opponent cards (portraits that are reveal buttons, rewards, packs), the boss banner and reroll
// controls, and the duel intro / boss reel cinematics. Imported by mobile.js and tag-ui.js.
import { freeJarUse, revealPrice } from "../relics/jar-relics.js";
import { isBossRound, duelTier } from "./run-shape.js";
import { rewardIcon } from "../rewards/reward-icons.js";
import { coinLabel } from "../shop/coin-label.js";
import { isFavouritePack } from "../packs/pack-favourites.js";
import { pageRect } from "../ui/ui-zoom.js";
import { relicImage } from "../cosmetics/ui-art.js";
import {
  modBossIntro,
  showModBossIntro,
  INTRO_MS,
} from "../mods/mod-boss-intro.js";
import { packStarMark } from "../cards/card-marks.js";
// Favourite packs show a star on the opponent's guaranteed pack (Discord, Nov 15: players opened each pack to check).
// Favourite packs show a star on the opponent's guaranteed pack (Discord, Nov 15: players opened each pack to check).
// Under Blood Toll a reveal costs this many LP per coin of its price.
const LP_PER_COIN = 10;
// Duel 9 (round 8, counted from 0) ends the route: its boss gets the finale instead of the reel.
const FINAL_ROUND = 8;
// How often the cinematic checks whether it is over or was left (ms).
const WATCH_MS = 50;
export const favouriteMark = (id) =>
  isFavouritePack(id)
    ? ' <span class="pack-fav-mark" title="Favourite pack" aria-label="Favourite pack">★</span>'
    : "";
// HTML-escapes a value for the route screen's markup.
export const escapeEncounter = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ],
  );
const esc = escapeEncounter;
// Shop category card lists (the dev's #Glossary idea, user 2026-12-09): the SHOP BOOST row opens the list of every card that
// category can feature (mobile.js inspectShopCategory). Cards only; its relics stay secret. A div with role="button", since
// it holds the relic chip's own button; solo and Tag (tag-ui.js) share it.
export const shopCategoryAttrs = (reward) =>
  reward?.key
    ? ` data-do="shop-category" data-category="${esc(reward.key)}" data-label="${esc(reward.label || reward.key)}" role="button" tabindex="0" aria-label="${esc(reward.label || reward.key)}: view cards"`
    : "";
// 'View cards' under a SHOP BOOST row whose category has a card list (reward.key).
export const shopCategoryHint = (reward) =>
  reward?.key ? '<small class="reward-view-cards">View cards</small>' : "";
// Guaranteed shop relic (user, 2026-11-26): the relic art alone at the end of the SHOP BOOST row, no border, no glow, no
// label. Tapping it shows the relic's effect (mobile.js 'route-relic'); the shop after this opponent stocks it.
// No title attribute: the browser's own tooltip covered the hover card (route-relic-hover.js; Beda, Discord Dec 24b).
export function routeRelicChip(content, reward) {
  const key = reward?.relic,
    info = key && content.artifactInfo?.[key],
    name = content.artifacts?.[key]?.[0];
  if (!info || !name) return "";
  return `<button type="button" class="route-relic-chip" data-do="route-relic" data-relic="${esc(key)}" aria-label="Shop relic: ${esc(name)}"><span class="route-relic-art" style="background-image:url('${relicImage(info.art)}')"></span></button>`;
}
const ucTag =
  '<span class="uc-opponent-tag" title="Ultimate Collector opponent" aria-label="Ultimate Collector opponent">UC</span>';
// True when the run has Deck Spyglass, or a mirror relic copying it.
export const hasSpyglass = (run) =>
  (run.artifacts || []).includes("deck_spyglass") ||
  run.mirror_copy === "deck_spyglass";
// Discord Dec 22 (Dingosig; dev: "if an opponent is revealed you can check their deck list"): View deck shows for every
// revealed opponent, not only with Deck Spyglass. Bosses are always revealed (mobile_backend / tag_campaign peek-deck).
export const canPeekDeck = (r, i) =>
  hasSpyglass(r) || isBossRound(r) || (r.revealed_opponents || []).includes(i);
// Coins for the next boss reroll: 30, 50, then 100 rising by 50 each time; 0 when a Cyber Jar use makes it free.
export const bossRerollPrice = (run) => {
  if (freeJarUse(run, "cyber_jar", "boss")) return 0;
  const rerolls = Math.max(0, Number(run.boss_rerolls) || 0);
  return rerolls < 2 ? [30, 50][rerolls] : 100 + (rerolls - 2) * 50;
};
// What revealing costs: coins, or LP under Blood Toll in solo runs (payment.py), keeping 1 LP.
export function revealCost(run) {
  const price = revealPrice(run),
    lp =
      (run.artifacts || []).includes("cursed_blood_toll") &&
      run.history_mode !== "tag";
  return lp
    ? {
        amount: price * LP_PER_COIN,
        unit: "LP",
        can: run.lp - price * LP_PER_COIN >= 1,
      }
    : { amount: price, unit: "coins", can: run.gold >= price };
}
// The cost on the portrait frame: Free, an LP amount or a coin amount.
export const revealCostLabel = (cost) =>
  cost.amount === 0
    ? "Free"
    : cost.unit === "LP"
      ? `<img class="price-lp" src="assets/icons/yugipedia/genres-reduce-life-points.png" alt="LP">${cost.amount}`
      : `<img src="assets/ui/coins.png" alt="coins">${cost.amount}`;
// An unknown opponent's portrait is itself the reveal button, with the cost on the frame (2026-10-29).
// Tag passes tag:true so its own handler answers the reveal; data-do reached the solo one (Discord 2026-11-08).
export function encounterPortrait(
  content,
  run,
  opponent,
  { revealAttr = "data-opponent", disabled = false, tag = false } = {},
) {
  const character = content.characters[opponent],
    boss = isBossRound(run),
    tier = Math.max(1, duelTier(run));
  if (
    boss ||
    hasSpyglass(run) ||
    (run.revealed_opponents || []).includes(opponent)
  )
    return `<div data-tier="${tier}" class="duelist-hero encounter-hero" style="background-image:url('assets/${esc(character.background || "character-backgrounds/" + opponent + ".jpg")}')"><img src="assets/${esc(character.sprite)}" alt="${esc(character.name)}"><h2>${esc(character.name)}</h2>${character.ultimate_collector || run.fallen_routes?.[opponent] ? ucTag : ""}</div>`;
  const cost = revealCost(run);
  return `<button type="button" data-tier="${tier}" class="duelist-hero encounter-hero encounter-mystery encounter-reveal" ${tag ? "data-tag" : "data-do"}="reveal-opponent" ${revealAttr}="${opponent}" ${!cost.can || disabled ? "disabled" : ""} aria-label="Unknown opponent. Reveal for ${cost.amount === 0 ? "free" : cost.amount + " " + cost.unit}"><span>?</span><b class="reveal-cost"><span>Reveal</span><span class="reveal-sep"> · </span><span>${revealCostLabel(cost)}</span></b></button>`;
}
// The crossed swords mark every "start the next duel" control; the rows show only the swords, the text stays for the
// button's name.
export const swordsIcon = (className) =>
  `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l4 4M7 17l-3 3M3 19l2 2"/></svg>`;
const START_LABEL =
  '<span class="start-label">Start duel</span>' + swordsIcon("start-swords");
// One opponent on the route screen: the portrait (the reveal button) and its reward rows.
export function encounterCard(
  content,
  run,
  opponent,
  { button, curseIcons } = {},
) {
  // A missing reward or pack leaves its row out instead of stopping the screen (Discord, 2026-11-16: the relicless
  // hidden fight had no reward for its opponent, so "Cannot read 'pack'" stuck the run on load).
  const reward = run.route_rewards?.[opponent],
    pack = reward && content.packs.find((entry) => entry.id === reward.pack),
    boss = isBossRound(run);
  return `<section class="opponent${canPeekDeck(run, opponent) ? " can-peek" : ""}" data-encounter="${opponent}">${encounterPortrait(content, run, opponent)}${reward ? `<div class="reward shop-category${reward.relic ? " has-relic-chip" : ""}"${shopCategoryAttrs(reward)}><img class="boost-icon" src="${rewardIcon(reward.key)}" alt=""><span>SHOP BOOST<br><b>${esc(reward.label)}</b>${shopCategoryHint(reward)}</span>${routeRelicChip(content, reward)}</div>` : ""}${pack ? `<button type="button" class="reward encounter-pack${isFavouritePack(pack.id) ? " favourite-pack" : ""}" data-do="inspect-pack" data-pack="${esc(pack.id)}" aria-label="Inspect ${esc(pack.name)} pack contents"><img src="assets/packs/${esc(pack.id)}.jpg" alt=""><span>GUARANTEED PACK<br>${esc(pack.name)}${favouriteMark(pack.id)}${packStarMark(content.packs, run, pack.id)}<small>View contents</small></span></button>` : ""}${run.route_curses?.[opponent]?.length ? curseIcons(content, run.route_curses[opponent]) : ""}${canPeekDeck(run, opponent) ? button("View deck", "peek-deck", `data-opponent="${opponent}"`) : ""}${boss ? button("Challenge boss", "start", `data-opponent="${opponent}"`, "primary") : button(START_LABEL, "start", `data-opponent="${opponent}" aria-label="Start duel"`, "primary")}</section>`;
}
// The deck name a boss is revealed with; empty for ordinary duels. Kept as data, not shown since 2026-11-03.
export function bossDeckName(content, run, opponent) {
  if (!run || !isBossRound(run)) return "";
  const names = content.bossDeckNames?.[opponent];
  return names?.[Math.max(1, duelTier(run))] || names?.["*"] || "";
}
// Recorded lines say the boss's name: boss-<character>, or one ultimate-collector line for all of them. The build
// lists whichever exist.
export function bossVoice(content, run, opponent, collector = false) {
  if (!run || !isBossRound(run)) return null;
  const name =
      collector || content.ultimateCollectors?.includes(opponent)
        ? "ultimate-collector."
        : `boss-${opponent}.`,
    voices = content.bossVoices || [];
  const own = voices.find((file) => file.startsWith(name));
  if (own || name.startsWith("ultimate")) return own || null;
  // A duelist listed twice (Shadi, Anubis, Duke Devlin, Rebecca, Ryou...) says the line recorded for its other entry.
  const said = content.characters?.[opponent]?.name;
  if (!said) return null;
  for (const f of voices) {
    const j = +(/^boss-(\d+)\./.exec(f)?.[1] ?? -1);
    if (j >= 0 && j !== opponent && content.characters[j]?.name === said)
      return f;
  }
  return null;
}
// The "Boss Duel" banner (the run is not read).
export function bossBanner(run) {
  return `<div class="boss-banner"><h2>Boss Duel</h2></div>`;
}
// The boss screen's coin wallet and the reroll button with its price.
export function bossControls(
  run,
  { tag = false, disabled = false, action = "boss-reroll" } = {},
) {
  const cost = bossRerollPrice(run);
  return `<div class="boss-economy"><div class="boss-wallet" aria-label="${coinLabel(run.gold)} coins"><img src="assets/ui/coins.png" alt=""><div><small>YOUR COINS</small><strong>${coinLabel(run.gold)}</strong></div></div><button class="boss-reroll-shop" ${tag ? "data-tag" : "data-do"}="${action}" ${disabled || run.gold < cost ? "disabled" : ""} aria-label="Reroll ${tag ? "bosses" : "boss"} for ${cost} coins"><span class="boss-reroll-label"><span aria-hidden="true">↻</span> REROLL</span><span class="boss-reroll-price"><img src="assets/ui/coins.png" alt="Coins"><strong>${cost}</strong></span></button></div>`;
}
// The duel intro (versus) or, with `slot`, the boss reel; resolves when it ends or the player leaves. Every timer and
// animation is owned by the overlay and cleaned up on navigation.
export async function playEncounterReveal({
  content,
  opponents,
  run = null,
  voice = () => {},
  players = [0],
  collectors = {},
  lp = [8000, 8000],
  slot = false,
  sound = () => {},
  tickSound = () => {},
  stopTick = () => {},
  active = () => true,
  reduced = matchMedia("(prefers-reduced-motion: reduce)").matches,
}) {
  const overlay = document.createElement("section");
  overlay.className =
    "encounter-cinematic " + (slot ? "boss-reel" : "duel-intro");
  overlay.setAttribute("role", "status");
  // A versus portrait; `uc` adds the Ultimate Collector tag.
  const portrait = (characterId, uc = false) => {
    const character = content.characters[characterId];
    return `<div class="versus-portrait"><img src="assets/${esc(character.sprite)}" alt="${esc(character.name)}"><strong>${esc(character.name)}</strong>${uc ? ucTag : ""}</div>`;
  };
  const life = (side) =>
    `<div class="versus-lp"><small>LP</small><strong>${Number(lp[side]).toLocaleString()}</strong></div>`;
  overlay.innerHTML = `<div class="encounter-aura"></div><div class="cinematic-copy"><h1>${slot ? "FATE IS TURNING" : "IT’S TIME TO DUEL"}</h1></div>${slot ? `<div class="cinematic-reels">${opponents.map((_) => `<div class="cinematic-window slot-window"><img alt=""><strong></strong></div>`).join("")}</div>` : `<div class="versus-stage"><div class="versus-side versus-player"><div class="versus-portraits">${players.map((i) => portrait(i)).join("")}</div>${life(0)}</div><strong class="versus-mark">VS</strong><div class="versus-side versus-opponent" aria-hidden="true" style="visibility:hidden;opacity:0"><div class="versus-portraits">${opponents.map((i) => portrait(i, !!collectors[i])).join("")}</div>${life(1)}</div></div>`}<div class="cinematic-line"></div>`;
  // Duel 9's boss comes out of the dark instead of the reel. The boss screen, and its reroll, follow as usual.
  const finale = slot && run?.round === FINAL_ROUND && opponents.length === 1;
  if (finale) {
    const character = content.characters[opponents[0]];
    overlay.classList.add("final-reveal");
    overlay.innerHTML = `<div class="encounter-aura"></div><h1 class="final-title">ONE LAST DUELIST</h1><div class="final-figure"><img src="assets/${esc(character.sprite)}" alt=""><img class="final-lit" src="assets/${esc(character.sprite)}" alt=""></div><strong class="final-name">${esc(character.name)}</strong>`;
  }
  const concealed = slot
    ? [...document.querySelectorAll(".page.boss .routes")].map((el) => ({
        el,
        visibility: el.style.visibility,
        hidden: el.getAttribute("aria-hidden"),
      }))
    : [];
  for (const routes of concealed) {
    routes.el.style.visibility = "hidden";
    routes.el.setAttribute("aria-hidden", "true");
  }
  document.body.append(overlay);
  const windows = [...overlay.querySelectorAll(".slot-window")],
    animations = [];
  let timer, watch, spin;
  // Puts characters `ids` in the reel windows.
  const show = (ids) =>
    windows.forEach((reelWindow, position) => {
      const character = content.characters[ids[position]];
      reelWindow.querySelector("img").src = "assets/" + character.sprite;
      reelWindow.querySelector("img").alt = character.name;
      reelWindow.querySelector("strong").textContent = character.name;
    });
  // A mod's boss intro (bosses.json "intro", mod-boss-intro.js) shows when the reel lands and holds the reveal longer.
  const intro =
      slot && opponents.length === 1
        ? modBossIntro(content, opponents[0])
        : null,
    introTimer = intro
      ? showModBossIntro(overlay, intro, reduced ? 0 : finale ? 2100 : 1450)
      : 0;
  const duration =
      (reduced ? 1500 : finale ? 4000 : slot ? 2300 : 2800) +
      (intro ? INTRO_MS : 0),
    playBossVoice = () => {
      const file = bossVoice(
        content,
        run,
        opponents[0],
        !!collectors[opponents[0]],
      );
      if (file) voice(file);
    };
  try {
    sound(
      slot && !finale ? "diceroll" : "nextturn",
      slot && !finale ? 0.18 : 0.25,
      slot && !finale ? 1450 : 0,
    );
    // The reels start on other characters, never on the opponents they land on.
    const initial = (
      content.playable || content.characters.map((_, i) => i)
    ).filter((i) => !opponents.includes(i));
    show(
      slot && !reduced
        ? opponents.map((_, position) => initial[position % initial.length])
        : opponents,
    );
    if (finale && !reduced) {
      animations.push(
        overlay
          .querySelector(".final-figure")
          .animate([{ transform: "scale(1.2)" }, { transform: "scale(1)" }], {
            duration: 2100,
            fill: "both",
            easing: "linear",
          }),
      );
      timer = setTimeout(() => {
        overlay.classList.add("landed");
        sound("specialsummon", 0.3);
        playBossVoice();
      }, 2100);
    } else if (slot && !reduced) {
      let tick = 0;
      const pool = (
          content.playable || content.characters.map((_, i) => i)
        ).filter((characterId) => !opponents.includes(characterId)),
        shown = opponents.map(() => -1);
      // Random faces each tick, never the opponent it lands on (player report, 2026-11-05: same fixed order every spin).
      const face = (position) => {
        if (!pool.length) return opponents[position];
        let pick;
        for (let tries = 0; tries < 4; tries++) {
          pick = pool[Math.floor(Math.random() * pool.length)];
          if (pick !== shown[position]) break;
        }
        return (shown[position] = pick);
      };
      spin = setInterval(() => {
        tick++;
        show(opponents.map((_, position) => face(position)));
        windows.forEach((reelWindow) =>
          animations.push(
            reelWindow
              .querySelector("img")
              .animate(
                [
                  { transform: "translateY(-45%)" },
                  { transform: "translateY(45%)" },
                ],
                { duration: 90 },
              ),
          ),
        );
        // The tick sound plays every third face.
        if (tick % 3 === 0) tickSound();
      }, 90);
      timer = setTimeout(() => {
        clearInterval(spin);
        show(opponents);
        overlay.classList.add("landed");
        windows.forEach((reelWindow, position) => {
          if (collectors[opponents[position]])
            reelWindow.insertAdjacentHTML("beforeend", ucTag);
        });
        sound("specialsummon", 0.3);
        playBossVoice();
      }, 1450);
    } else {
      overlay.classList.add("landed");
      if (slot) playBossVoice();
      if (!slot) {
        const left = overlay.querySelector(".versus-player"),
          right = overlay.querySelector(".versus-opponent");
        if (!reduced)
          animations.push(
            left.animate(
              [
                { opacity: 0, transform: "translateX(-90px)" },
                { opacity: 1, transform: "translateX(0)" },
              ],
              { duration: 450, fill: "both", easing: "ease-out" },
            ),
          );
        timer = setTimeout(
          () => {
            right.style.visibility = "visible";
            right.style.opacity = "1";
            right.removeAttribute("aria-hidden");
            if (!reduced)
              animations.push(
                right.animate(
                  [
                    {
                      opacity: 0,
                      transform: "translateX(110px) scale(.85)",
                      filter: "brightness(3)",
                    },
                    {
                      opacity: 1,
                      transform: "translateX(0) scale(1)",
                      filter: "brightness(1)",
                    },
                  ],
                  {
                    duration: 550,
                    fill: "both",
                    easing: "cubic-bezier(.16,1,.3,1)",
                  },
                ),
              );
            sound("specialsummon", 0.3);
          },
          reduced ? 350 : 850,
        );
      }
    }
    if (!reduced)
      animations.push(
        overlay.animate(
          [
            { opacity: 0 },
            { opacity: 1, offset: 0.15 },
            { opacity: 1, offset: 0.83 },
            { opacity: 0 },
          ],
          { duration, fill: "both" },
        ),
      );
    await new Promise((resolve) => {
      let elapsed = 0;
      watch = setInterval(() => {
        elapsed += WATCH_MS;
        if (
          elapsed >= duration ||
          !active() ||
          document.hidden ||
          !overlay.isConnected
        )
          resolve();
      }, WATCH_MS);
    });
  } finally {
    stopTick();
    clearTimeout(timer);
    clearTimeout(introTimer);
    clearInterval(watch);
    clearInterval(spin);
    animations.forEach((animation) => animation.cancel());
    overlay.remove();
    for (const routes of concealed) {
      routes.el.style.visibility = routes.visibility;
      if (routes.hidden === null) routes.el.removeAttribute("aria-hidden");
      else routes.el.setAttribute("aria-hidden", routes.hidden);
    }
  }
}

// Flashes over the hidden portrait (before), runs update() (the reveal and redraw), then fades the flash out over the
// new portrait that after() returns. Without `before`, only update() runs.
export async function playPortraitReveal({
  before,
  update,
  after,
  active = () => true,
}) {
  if (!before) {
    await update();
    return;
  }
  const flash = document.createElement("div");
  flash.className = "portrait-reveal-flash";
  const animations = [];
  const position = (element) => {
    const rect = pageRect(element);
    Object.assign(flash.style, {
      position: "fixed",
      inset: "auto",
      left: rect.left + "px",
      top: rect.top + "px",
      width: rect.width + "px",
      height: rect.height + "px",
      zIndex: "1001",
    });
  };
  try {
    position(before);
    document.body.append(flash);
    let fade = flash.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 100,
      fill: "both",
    });
    animations.push(fade);
    await fade.finished.catch(() => {});
    if (!active()) return;
    await update();
    const target = after();
    if (!target || !active()) return;
    position(target);
    flash.style.opacity = "1";
    fade.cancel();
    fade = flash.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 300,
      fill: "both",
      easing: "ease-out",
    });
    animations.push(fade);
    await fade.finished.catch(() => {});
  } finally {
    animations.forEach((animation) => animation.cancel());
    flash.remove();
  }
}
