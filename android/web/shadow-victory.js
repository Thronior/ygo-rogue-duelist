// Full-screen victory banner for clearing the last level ("You Have Conquered the Shadow Realm").
// Imported by mobile.js.
import { rewardAudio } from './reward-slot-audio.js';
// Teardown for the banner on screen (null when none), so a second call can replace it.
let current = null;
// Removes the victory banner early (e.g. when leaving the screen).
export function clearShadowVictory() {
  current?.();
  current = null;
}
// Full-screen "conquered" banner shown after the last level; `volume` is read when the sound starts.
// Uses the .reward-ultra-screen classes from mobile.css and the ultra fanfare from reward-slot-audio.js.
export function showShadowVictory(volume = () => 0.7) {
  clearShadowVictory();
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches,
    audio = rewardAudio(volume),
    el = document.createElement('div');
  el.className = 'reward-ultra-screen shadow-conquered' + (reduced ? ' reduced' : '');
  el.setAttribute('role', 'status');
  // Popover puts the banner in the browser top layer, above every other overlay.
  el.setAttribute('popover', 'manual');
  el.innerHTML =
    '<i class="ultra-beam beam-one"></i><i class="ultra-beam beam-two"></i><i class="ultra-beam beam-three"></i><i class="ultra-beam beam-four"></i><i class="ultra-screen-glow"></i><i class="ultra-confetti-sheet"></i><div class="shadow-victory-banner">You Have Conquered the Shadow Realm</div><div class="shadow-victory-seal" aria-hidden="true">★<span>LEVEL 6 COMPLETE</span>★</div>';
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
  // Auto-closes after 7 s (3.5 s when the player prefers reduced motion).
  const timer = setTimeout(done, reduced ? 3500 : 7000);
  current = done;
}
