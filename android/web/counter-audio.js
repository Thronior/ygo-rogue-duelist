import { balancedVolume, bufferedEffects } from './audio-balance.js';
// Sounds for the coin, LP and stat counters that tick up and down on screen. Imported by mobile.js,
// presentation-polish.js, tag-ui.js and ui-sounds.js.
// One preloaded voice per sound; counter ticks never switch sources or reload decoders.
const voices = new Map(
  ['coins', 'lp-heal', 'lp-damage', 'stat-boost', 'stat-nerf'].map(kind => {
    const a = new Audio('assets/sfx/count-' + kind + '.wav');
    a.preload = 'auto';
    return [kind, a];
  })
);
const purchaseVoice = new Audio('assets/sfx/purchase.mp3');
purchaseVoice.preload = 'auto';
let purchaseEffects = null;
// Plays the shop purchase sound (Web Audio when available, otherwise an <audio> element). Silent when muted or hidden.
export function purchaseCoins() {
  const gain = volume();
  if (!gain || document.hidden) return;
  if (purchaseEffects) {
    purchaseEffects.play('purchase', 0.85);
    return;
  }
  purchaseVoice.pause();
  purchaseVoice.currentTime = 0;
  balancedVolume(purchaseVoice, gain, 0.65);
  purchaseVoice.play().catch(() => {});
}
// Stops the purchase sound at once.
export function stopPurchaseCoins() {
  purchaseEffects?.stopAll();
  purchaseVoice.pause();
}
// Last tick time per sound kind, used to rate-limit ticks.
const last = new Map();
// Returns the effects volume (0 = muted); configureCounterAudio replaces it.
let volume = () => 0;
// mobile.js passes a function that returns the current effects volume (0 = muted).
export function configureCounterAudio(readVolume) {
  volume = readVolume;
  if (!purchaseEffects && (globalThis.AudioContext || globalThis.webkitAudioContext))
    purchaseEffects = bufferedEffects({ purchase: 'assets/sfx/purchase.mp3' }, () => volume());
}
// Silences every counter voice and forgets the tick times.
export function stopCounterAudio() {
  for (const a of voices.values()) a.pause();
  last.clear();
}
// One tick of a counting number; kind is coins, lp-heal, lp-damage, stat-boost or stat-nerf. At most one every 78 ms.
export function counterTick(kind) {
  const gain = volume();
  if (!gain || document.hidden) return;
  const now = performance.now();
  if (now - (last.get(kind) ?? -Infinity) < 78) return;
  last.set(kind, now);
  const a = voices.get(kind);
  if (!a) return;
  a.pause();
  a.currentTime = 0;
  balancedVolume(a, gain, 0.24);
  a.play().catch(() => {});
}
// Stop everything when the app goes to the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopCounterAudio();
    stopPurchaseCoins();
  }
});
