// Sounds of the reward slot machine (reel, spin, ticks, landing, Ultra fanfare), played through one voice pool.
// Imported by reward-slots.js and shadow-victory.js.

import { bufferedEffects } from './audio-balance.js';
// Reuse a bounded voice pool across reward screens; never accumulate audio nodes.
const paths = {
  reel: 'assets/sfx/reward-reel.wav',
  spin: 'sound/diceroll.wav',
  tick: 'sound/draw.wav',
  land: 'sound/coin-pickup.wav',
  ultra: 'assets/sfx/pack-rare.mp3',
  shine: 'assets/sfx/rare-shimmer.wav',
  dingA: 'assets/sfx/reward-ding.wav',
  dingB: 'assets/sfx/reward-ding.wav',
  passA: 'assets/sfx/reward-ding.wav',
  passB: 'assets/sfx/reward-ding.wav'
};
// One sound set for a reward screen: newRoll, spin, tick(progress), land, ultra, stopSpin, destroy. A
// hidden page stops every sound.
export function rewardAudio(volume) {
  let lastSpin = -Infinity,
    lastRare = -Infinity,
    dingIndex = 0,
    passIndex = 0,
    lastDraw = -Infinity,
    disposed = false;
  const voices = bufferedEffects(paths, volume);
  // Plays a sound unless destroyed; the reel loops.
  const play = (key, gain, rate = 1) => {
    if (!disposed) voices.play(key, gain, rate, key === 'reel');
  };
  const stop = () => voices.stopAll();
  const hidden = () => {
    if (document.hidden) stop();
  };
  document.addEventListener('visibilitychange', hidden);
  return {
    newRoll() {
      if (disposed) return;
      voices.unlock();
      stop();
      lastSpin = -Infinity;
      lastRare = -Infinity;
      dingIndex = 0;
      passIndex = 0;
      lastDraw = -Infinity;
    },
    spin() {
      if (!voices.playing('reel')) play('reel', 0.3, 1.5);
      const now = performance.now();
      if (now - lastSpin > 250) {
        lastSpin = now;
        play('spin', 0.3);
      }
    },
    tick(progress = 0) {
      play(passIndex++ % 2 ? 'passB' : 'passA', 0.12, 1.5 - 0.4 * progress);
      if (performance.now() - lastDraw > 85) {
        lastDraw = performance.now();
        play('tick', 0.16, 1.12 - 0.24 * progress);
      }
    },
    land() {
      const rare = performance.now() - lastRare < 700;
      if (!rare) play('land', 0.3, 0.95);
    },
    ultra() {
      const now = performance.now();
      if (now - lastRare < 650) return;
      lastRare = now;
      voices.stop('land');
      play('ultra', 0.5);
      play('shine', 0.18, 0.9);
    },
    stopSpin() {
      for (const key of ['spin', 'reel', 'tick', 'passA', 'passB']) voices.stop(key);
    },
    destroy() {
      disposed = true;
      voices.destroy();
      document.removeEventListener('visibilitychange', hidden);
    }
  };
}
