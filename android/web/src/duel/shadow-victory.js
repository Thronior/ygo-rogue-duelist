// Victory celebration for clearing Challenge Level 6 ("You Have Conquered the Shadow Realm"): a rainbow banner with
// light beams and confetti that shows over the ending screen for a few seconds and then fades away, and the smaller
// banner that stays on that screen. Imported by mobile.js.
import { rewardAudio } from "../rewards/reward-slot-audio.js";
// The level whose clear this celebrates (mobile.js shows it from this level up).
export const SHADOW_VICTORY_LEVEL = 6;
// Wall-clock length of the overlay at normal speed (ms), and with Reduce Motion on.
const OVERLAY_MS = 6500,
  REDUCED_OVERLAY_MS = 3000;
// Teardown for the overlay on screen (null when none), so a second call can replace it.
let current = null;
// The gold "★ Challenge Level 6 Completed! ★" line under both banners.
const levelLine = () =>
  `<div class="shadow-victory-seal">★<span>Challenge Level ${SHADOW_VICTORY_LEVEL} Completed!</span>★</div>`;
// Number of sparkles rising through an unlock banner.
const SPARKLE_COUNT = 40;
// The sweeping light stripes and rising sparkles of an unlock banner (.unlock-lights and .unlock-motes in
// _04-character-select.scss): the "Challenge level unlocked" card on the ending screen and both victory banners here.
export function unlockSparkles() {
  const motes = Array.from(
    { length: SPARKLE_COUNT },
    (_, i) =>
      `<i style="--x:${(i * 37 + 11) % 100}%;--y:${(i * 53 + 5) % 100}%;--delay:-${(i * 0.35).toFixed(2)}s;--duration:${(2.2 + (i % 7) * 0.3).toFixed(2)}s"></i>`,
  ).join("");
  return `<div class="unlock-lights" aria-hidden="true"></div><div class="unlock-motes" aria-hidden="true">${motes}</div>`;
}
// The rainbow plate of a banner; `extra` is more markup inside it after the title.
const bannerPlate = (title, extra = "") =>
  `<div class="shadow-victory-panel">${unlockSparkles()}${title}${extra}</div>`;
// The ending screen's banner that stays there after the celebration; `name` is the duelist's name, already escaped.
export function shadowVictoryMarkup(name) {
  return `<section class="shadow-conquered-card" aria-label="Shadow Realm conquered">${bannerPlate("<h2>You Have Conquered the Shadow Realm</h2>", `<p class="conquered-note">${name} cleared every Challenge Level.</p>`)}${levelLine()}</section>`;
}
// Removes the overlay early (e.g. when leaving the screen).
export function clearShadowVictory() {
  current?.();
  current = null;
}
// Presentation time: animation-speed.js slows every CSS animation by this factor, so the timer must match it.
const scaled = (ms) => ms * (globalThis.presentationScale || 1);
// Full-screen celebration shown after the last level; `volume` is read when the sound starts.
// Uses the .reward-ultra-screen beams and confetti from _17-rewards.scss and the ultra fanfare from reward-slot-audio.js.
export function showShadowVictory(volume = () => 0.7) {
  clearShadowVictory();
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches,
    audio = rewardAudio(volume),
    el = document.createElement("div");
  el.className =
    "reward-ultra-screen shadow-conquered" + (reduced ? " reduced" : "");
  el.setAttribute("role", "status");
  // Popover puts the overlay in the browser top layer, above every other overlay.
  el.setAttribute("popover", "manual");
  el.innerHTML = `<i class="ultra-beam beam-one"></i><i class="ultra-beam beam-two"></i><i class="ultra-beam beam-three"></i><i class="ultra-beam beam-four"></i><i class="ultra-screen-glow"></i><i class="ultra-confetti-sheet"></i><i class="shadow-victory-scrim"></i><div class="shadow-victory-crest">${bannerPlate('<div class="shadow-victory-banner">You Have Conquered the Shadow Realm</div>')}${levelLine()}</div>`;
  document.body.append(el);
  try {
    el.showPopover?.();
  } catch {}
  audio.ultra();
  const done = () => {
    clearTimeout(timer);
    el.remove();
    audio.destroy();
    if (current === done) current = null;
  };
  const timer = setTimeout(
    done,
    scaled(reduced ? REDUCED_OVERLAY_MS : OVERLAY_MS),
  );
  current = done;
}
