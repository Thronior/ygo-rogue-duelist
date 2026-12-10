// Menu and shop sounds plus spoken shopkeeper lines, played through one shared Audio element (imported by mobile.js,
// tag-ui.js, collector-ui.js and cpu-deck-editor.js). Files live in assets/sfx/.
import { purchaseCoins } from './counter-audio.js';
import { assetURL } from './startup-assets.js';
import { balancedVolume } from './audio-balance.js';
// volume/voiceVolume are getters installed by setUISoundVolume (Menu Sounds and Voice Lines sliders). The single
// `voice` element means a new sound cuts off the previous one.
let volume = () => 0,
  voiceVolume = () => 0,
  voice,
  rerollTimer;
// Called once at startup by mobile.js with functions that read the two settings (0 means muted).
export function setUISoundVolume(read, readVoice = read) {
  volume = read;
  voiceVolume = readVoice;
}
// spoken lines follow the Voice Lines slider; everything else here follows Menu Sounds.
export function playUISound(name, { spoken = false } = {}) {
  const level = spoken ? voiceVolume() : volume();
  if (document.hidden || !level) return;
  voice ??= new Audio();
  voice.pause();
  voice.src = assetURL('assets/sfx/' + (/\.(?:wav|mp3)$/i.test(name) ? name : name + '.wav'));
  balancedVolume(voice, level, name === 'deck-select' ? 0.5 : name === 'shop-select' ? 0.8 : 1);
  voice.play().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) stopUISounds();
});
// Stops the current sound and cancels a pending reroll spend sound (also runs when the page is hidden).
export function stopUISounds() {
  clearTimeout(rerollTimer);
  voice?.pause();
}
// The chime is 280 ms; defer only the spending sound, never the game action.
// Reroll feedback: the chime plays now, the coin-spend sound follows after it.
export function playRerollSound() {
  clearTimeout(rerollTimer);
  if (document.hidden || !volume()) return;
  playUISound('inspect-open');
  rerollTimer = setTimeout(() => {
    rerollTimer = null;
    if (!document.hidden && volume()) purchaseCoins();
  }, 280);
}
