// Sound effects for the duel screen (imported by mobile.js): which file plays for each animation cue, where its audible part
// starts and how long it lasts. Plays through audio-balance.js's decoded buffers, or a simple fallback without Web Audio.
import { bufferedEffects } from './audio-balance.js';
// Duel sounds reuse the buffers decoded during startup and may overlap one another.
// Offsets skip each file's silent lead-in so a sound lands with its animation; caps
// fade long tails out instead of cutting them (a 200 ms cut left Destroy nearly silent).
// Sounds stored in assets/sfx/; all others are in sound/ (see duelSoundPath)
const sfxAssets = new Set(['card-reveal', 'negation', 'rare-shimmer', 'shop-select']);
const names = [
  'activate',
  'addcounter',
  'attack',
  'coinflip',
  'damage',
  'destroyed',
  'diceroll',
  'draw',
  'equip',
  'flip',
  'gainlp',
  'nextturn',
  'phase',
  'playerenter',
  'removecounter',
  'set',
  'shuffle',
  'specialsummon',
  'summon',
  ...sfxAssets
];
// Sound file path for a sound name
export const duelSoundPath = name => (sfxAssets.has(name) ? 'assets/sfx/' : 'sound/') + name + '.wav';
// Seconds. Measured lead-ins: damage 0.2, destroyed 0.16, draw 0.32, flip 0.26, addcounter 0.24.
// Per-sound playback: offset = skip the silent lead-in, duration = cut and fade after this long, jitter = random pitch variation
export const duelSoundProfiles = {
  activate: { duration: 1.6 },
  addcounter: { offset: 0.22, duration: 0.8 },
  attack: { offset: 0.08, duration: 1.1 },
  damage: { offset: 0.2, duration: 0.85, jitter: 0.04 },
  destroyed: { offset: 0.15, duration: 0.75, jitter: 0.05 },
  draw: { offset: 0.3, duration: 0.5, jitter: 0.06 },
  equip: { offset: 0.06, duration: 1.1 },
  flip: { offset: 0.26, duration: 0.5, jitter: 0.05 },
  gainlp: { offset: 0.06, duration: 1.2 },
  phase: { jitter: 0.03 },
  removecounter: { duration: 0.8 },
  'rare-shimmer': { duration: 0.9 },
  set: { jitter: 0.05 },
  shuffle: { offset: 0.1, duration: 0.9 },
  specialsummon: { offset: 0.06 },
  summon: { offset: 0.1, duration: 1.6 }
};
// Same loudness scale as the former single-element player: 0.3 is full emphasis.
export const duelSoundEmphasis = gain => Math.max(0.5, Math.min(1, gain / 0.3));

// What each cue says aloud: [name, gain, {duration, delay, rate}] entries.
// cue = an animation cue from the duel screen ({kind, ...}); removal = how a moved card left ("destroy", "tribute", ...).
// Gains are tuned by ear. A move to location 32 (banished) plays flip pitched lower (rate 0.88). delay is in ms.
export function cueSounds(cue, removal = null) {
  if (!cue) return [];
  if (cue.kind === 'turn') return [['nextturn', 0.25]];
  if (cue.kind === 'phase') return [['phase', 0.25]];
  if (cue.kind === 'draw') return [['draw', 0.25]];
  if (cue.kind === 'set') return [['set', 0.25]];
  if (cue.kind === 'attack') return [['attack', 0.4]];
  if (cue.kind === 'summon')
    return [[cue.method === 'special' ? 'specialsummon' : cue.method === 'flip' ? 'flip' : 'summon', 0.25]];
  if (cue.kind === 'flip-reveal' || cue.kind === 'flip-hide') return [['flip', 0.22]];
  if (cue.kind === 'reveal') return [['card-reveal', 0.22]];
  if (cue.kind === 'move') {
    if (removal === 'destroy') return [['destroyed', 0.25]];
    if (removal === 'tribute') return [['specialsummon', 0.2, { duration: 0.45 }]];
    return [['flip', 0.25, cue.to?.location === 32 ? { rate: 0.88 } : {}]];
  }
  if (cue.kind === 'lp') {
    if (cue.amount > 0) return [['gainlp', 0.25]];
    // Direct hits keep the sword strike under the impact.
    return cue.directDamage
      ? [
          ['attack', 0.18, { duration: 0.5 }],
          ['damage', 0.25]
        ]
      : [['damage', cue.cost ? 0.15 : 0.22]];
  }
  if (cue.kind === 'chain')
    return cue.stage === 'activate' ? [['activate', 0.25]] : cue.stage === 'negated' ? [['negation', 0.3]] : [];
  if (cue.kind === 'fusion-summon')
    return [
      ['activate', 0.25],
      ['specialsummon', 0.3, { delay: 1540 }]
    ];
  if (cue.kind === 'signature-summon') return [['rare-shimmer', 0.2]];
  if (cue.kind === 'lethal-hit') return [['damage', 0.3, { rate: 0.92 }]];
  if (cue.kind === 'effect-action') {
    if (cue.negated) return [['negation', 0.3]];
    if (cue.statChange || cue.choice) return [];
    if (/counter/.test(cue.text || '')) return [[cue.increase === false ? 'removecounter' : 'addcounter', 0.22]];
    if (cue.text === 'Equipped') return [['equip', 0.22]];
    if (/shuffled|exchanged|reversed/i.test(cue.text || '')) return [['shuffle', 0.25]];
    if (cue.text === 'Cards switched') return [['flip', 0.22]];
    if (/selected/i.test(cue.text || '')) return [[cue.random ? 'card-reveal' : 'shop-select', 0.2]];
  }
  return [];
}

// volume() reads the Sound slider (0..1). fallback(name,gain,durationMs) plays one
// sound without Web Audio, where overlap is unavailable.
// Returns {play, stopAll, cue}. Sounds are skipped while the page is hidden or the volume is 0; stopAll runs when the page hides.
export function createDuelSounds(volume, fallback = () => {}) {
  const paths = Object.fromEntries(names.map(name => [name, duelSoundPath(name)]));
  const webAudio = !!(globalThis.AudioContext || globalThis.webkitAudioContext),
    timers = new Set();
  // Created on first use, after startup has decoded the same files into the shared cache.
  let voices = null;
  function play(name, gain = 0.3, { duration, delay = 0, rate = 1 } = {}) {
    if (document.hidden || !volume()) return;
    if (delay > 0) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        play(name, gain, { duration, rate });
      }, delay);
      timers.add(timer);
      return;
    }
    const profile = duelSoundProfiles[name] || {},
      length = duration ?? profile.duration ?? 0;
    if (!webAudio || !paths[name]) return fallback(name, gain, length * 1000);
    voices ??= bufferedEffects(paths, volume);
    const jitter = profile.jitter ? 1 + (Math.random() * 2 - 1) * profile.jitter : 1;
    voices.play(name, duelSoundEmphasis(gain), rate * jitter, false, { offset: profile.offset || 0, duration: length });
  }
  const stopAll = () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    voices?.stopAll();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stopAll();
  });
  return {
    play,
    stopAll,
    cue(cue, removal) {
      for (const [name, gain, options] of cueSounds(cue, removal)) play(name, gain, options);
    }
  };
}
