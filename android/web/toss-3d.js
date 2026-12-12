// The 3D coin and dice toss animation. Imported by collector-ui.js, duel-presentation.js and mobile.js (and a test).
// Presentation only: results always come from the duel/room, never from this module.
// Pip positions of each die face (1-6) on a 3x3 grid, numbered 1-9 left to right, top to bottom.
const ROLL_MS = 650; // the spin before the toss settles, plus up to ROLL_JITTER_MS
const ROLL_JITTER_MS = 500;
const REDUCED_ROLL_MS = 100; // reduced motion: no spin
const LANDING_MS = 520; // the settle onto the result, plus up to LANDING_JITTER_MS
const LANDING_JITTER_MS = 240;
const COIN_SPIN_MS = 480; // one turn of the spin loop, plus up to SPIN_JITTER_MS
const DIE_SPIN_MS = 560;
const SPIN_JITTER_MS = 360;
const COIN_HOLD_MS = 850; // the result stays on screen this long
const DICE_HOLD_MS = 1100;
const TOSS_VOLUME = 0.45;
const pips = [[5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9]];
// faceAngles[i]: where face i sits on the cube. resultAngles[i]: the opposite turn, which brings that face to the front.
const faceAngles = [
  'rotateY(0deg)',
  'rotateY(90deg)',
  'rotateX(90deg)',
  'rotateX(-90deg)',
  'rotateY(-90deg)',
  'rotateY(180deg)'
];
const resultAngles = [
  'rotateY(0deg)',
  'rotateY(-90deg)',
  'rotateX(-90deg)',
  'rotateX(90deg)',
  'rotateY(90deg)',
  'rotateY(180deg)'
];
// The toss CSS is injected once, on first use.
function ensureStyles() {
  if (document.getElementById('toss-3d-styles')) return;
  const style = document.createElement('style');
  style.id = 'toss-3d-styles';
  style.textContent = `
.toss3d-row{--size:clamp(42px,10vmin,76px);display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:18px;max-width:86vw;padding:16px}
.toss3d-item{display:flex;flex-direction:column;align-items:center;gap:12px;min-width:0}
.toss3d-stage{width:var(--size);height:var(--size);perspective:600px;margin:8px}
.toss3d-object{display:block;position:relative;width:100%;height:100%;transform-style:preserve-3d;transform:var(--result)}
.toss3d-face{position:absolute;inset:0;box-sizing:border-box;backface-visibility:hidden;-webkit-backface-visibility:hidden}
.toss3d-die .toss3d-face{display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);gap:6%;padding:17%;border:1.5px solid #a6e5ef;border-radius:7%;background:#0c2832e8;box-shadow:inset 0 0 12px #71d4df22;transform:var(--face) translateZ(calc(var(--size)/2))}
.toss3d-pip{border:1.5px solid #bceef3;border-radius:50%;background:#71d4df20}
.toss3d-coin .toss3d-face{border-radius:50%;border:1.5px solid #e8cc89;background:#30291ae8;box-shadow:inset 0 0 12px #e8cc8922;display:grid;place-items:center;transform:translateZ(5px)}
.toss3d-coin .toss3d-face.back{transform:rotateY(180deg) translateZ(5px)}
.toss3d-coin svg{width:100%;height:100%;display:block;fill:none;stroke:#eddaa7;stroke-width:1.6;stroke-linejoin:round;stroke-linecap:round}
.toss3d-rim{position:absolute;inset:0;border-radius:50%;border:1.5px solid #a58b58;background:transparent;transform:translateZ(var(--depth))}
.toss3d-owner{font-size:13px;color:#bcdff6;font-weight:bold;line-height:1.1;text-transform:uppercase;letter-spacing:.04em}
.toss3d-label{font-size:15px;color:#fff0c2;font-weight:bold;line-height:1.2}
.toss3d-row.rolling .toss3d-label,.toss3d-row.settling .toss3d-label{visibility:hidden}
.toss3d-row.rolling .toss3d-die{animation:toss3d-roll .65s linear infinite}
.toss3d-row.rolling .toss3d-coin{animation:toss3d-flip .55s linear infinite}
.toss-start .toss3d-row{--size:76px;pointer-events:none}.toss-start .toss3d-label{display:none}
.toss3d-paused *{animation-play-state:paused!important}
@keyframes toss3d-roll{from{transform:rotateX(-25deg) rotateY(0) rotateZ(12deg)}to{transform:rotateX(335deg) rotateY(360deg) rotateZ(372deg)}}
@keyframes toss3d-flip{from{transform:rotateX(15deg) rotateY(0)}to{transform:rotateX(15deg) rotateY(360deg)}}
@media(prefers-reduced-motion:reduce){.toss3d-row *{animation:none!important;transition:none!important}}
`;
  document.head.append(style);
}
// owners (flag Dec 8): one caption per die/coin saying whose toss it is (Dice Jar rolls one die per player).
// HTML for a row of dice or coins. kind is "coin" (results are true for heads) or "dice" (1-6). Without `rolling` the
// objects rest showing their result.
export function toss3DMarkup(kind, results, { rolling = false, owners = null } = {}) {
  ensureStyles();
  return `<div class="toss3d-row ${rolling ? 'rolling' : ''}" role="status" aria-label="${rolling ? (kind === 'coin' ? 'Flipping coins' : 'Rolling dice') : 'Results'}">${results
    .map((raw, index) => {
      const value = kind === 'coin' ? (raw ? 1 : 0) : Math.max(1, Math.min(6, Number(raw) || 1));
      const label = kind === 'coin' ? (value ? 'HEADS' : 'TAILS') : String(value);
      const faces =
        kind === 'coin'
          ? `${[-4, -3, -2, -1, 0, 1, 2, 3, 4].map(depth => `<span class="toss3d-rim" style="--depth:${depth}px"></span>`).join('')}<span class="toss3d-face"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="33"/><path d="M25 59H54L47 52V46L52 43V38L57 36L52 29C53 16 32 13 27 26C22 34 28 43 32 47V52Z"/></svg></span><span class="toss3d-face back"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="33"/><path d="M40 18L46 33L63 34L50 45L54 62L40 53L26 62L30 45L17 34L34 33Z"/></svg></span>`
          : pips
              .map(
                (dots, i) =>
                  `<span class="toss3d-face" style="--face:${faceAngles[i]}">${dots.map(pip => `<i class="toss3d-pip" style="grid-area:${Math.ceil(pip / 3)}/${((pip - 1) % 3) + 1}"></i>`).join('')}</span>`
              )
              .join('');
      return `<span class="toss3d-item">${owners?.[index] ? `<small class="toss3d-owner">${owners[index]}</small>` : ''}<span class="toss3d-stage" aria-hidden="true"><span class="toss3d-object toss3d-${kind === 'coin' ? 'coin' : 'die'}" style="--result:${kind === 'coin' ? `rotateY(${value ? 0 : 180}deg)` : resultAngles[value - 1]}">${faces}</span></span><b class="toss3d-label">${rolling ? '' : label}</b></span>`;
    })
    .join('')}</div>`;
}
// Shows the toss over `field`, spins, settles on the results, holds a moment, then removes itself. Resolves early if
// active() turns false. `wait` and `sound` can be replaced by tests. With reduced motion the spin is skipped.
export async function play3DToss(
  field,
  kind,
  results,
  {
    wait = ms => new Promise(resolve => setTimeout(resolve, ms)),
    active = () => true,
    sound = () => {},
    owners = null
  } = {}
) {
  const overlay = document.createElement('div');
  overlay.className = kind === 'coin' ? 'coin-toss' : 'dice-toss';
  overlay.innerHTML = toss3DMarkup(kind, results, { rolling: true, owners });
  field.append(overlay);
  const settling = [],
    spins = [];
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // Cosmetic randomness only; neither values nor their order are changed.
  const rollingMs = ROLL_MS + Math.floor(Math.random() * ROLL_JITTER_MS),
    landingMs = LANDING_MS + Math.floor(Math.random() * LANDING_JITTER_MS);
  try {
    if (!reduced)
      for (const node of overlay.querySelectorAll('.toss3d-object')) {
        const coin = kind === 'coin',
          direction = Math.random() < 0.5 ? -1 : 1;
        const start = coin
          ? [(Math.random() - 0.5) * 50, Math.random() * 360, (Math.random() - 0.5) * 50]
          : Array.from({ length: 3 }, () => Math.random() * 360);
        const turns = coin
          ? [0, 360 * direction, 0]
          : Array.from({ length: 3 }, () => 360 * (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.25 ? 2 : 1));
        const rotation = values => `rotateX(${values[0]}deg) rotateY(${values[1]}deg) rotateZ(${values[2]}deg)`;
        spins.push(
          node.animate(
            [{ transform: rotation(start) }, { transform: rotation(start.map((angle, i) => angle + turns[i])) }],
            {
              duration: (coin ? COIN_SPIN_MS : DIE_SPIN_MS) + Math.random() * SPIN_JITTER_MS,
              iterations: Infinity,
              easing: 'linear'
            }
          )
        );
      }
    sound(kind === 'coin' ? 'coinflip' : 'diceroll', TOSS_VOLUME);
    await wait(reduced ? REDUCED_ROLL_MS : rollingMs);
    if (!active() || !overlay.isConnected) return;
    const row = overlay.querySelector('.toss3d-row'),
      objects = [...row.querySelectorAll('.toss3d-object')];
    // Capture the displayed orientation before removing the spin: no jump to the result.
    const from = objects.map(node => getComputedStyle(node).transform);
    spins.forEach(animation => animation.cancel());
    row.classList.add('settling');
    row.classList.remove('rolling');
    if (!reduced) {
      objects.forEach((node, i) =>
        settling.push(
          node.animate([{ transform: from[i] }, { transform: getComputedStyle(node).transform }], {
            duration: landingMs,
            easing: 'cubic-bezier(.18,.7,.25,1)',
            fill: 'forwards'
          })
        )
      );
      await Promise.allSettled(settling.map(animation => animation.finished));
    }
    if (!active() || !overlay.isConnected) return;
    settling.forEach(animation => animation.cancel());
    row.querySelectorAll('.toss3d-label').forEach((label, i) => {
      label.textContent = kind === 'coin' ? (results[i] ? 'HEADS' : 'TAILS') : String(results[i]);
    });
    row.classList.remove('settling');
    row.setAttribute(
      'aria-label',
      kind === 'coin' ? results.map(heads => (heads ? 'Heads' : 'Tails')).join(', ') : `Rolled ${results.join(', ')}`
    );
    await wait(kind === 'coin' ? COIN_HOLD_MS : DICE_HOLD_MS);
  } finally {
    spins.forEach(animation => animation.cancel());
    settling.forEach(animation => animation.cancel());
    overlay.remove();
  }
}
// flag Dec 8: whose die it is. A card that rolls one die per player (Dice Jar) sends two tosses back to back; the second
// one is drawn with the first (pair) so both land together. Player 0 is always the viewer's side.
// Caption for who the toss belongs to (player 0 is the viewer).
export const tossOwner = player => (player === 0 ? 'You' : player === 1 ? 'Opponent' : '');
// The next queued toss if it is the other player's die from the same card, else null.
export function tossPair(cue, next = []) {
  const following = next[0];
  return cue?.kind === 'dice' &&
    following?.kind === 'dice' &&
    !cue.relic &&
    !following.relic &&
    following.player !== cue.player &&
    following.results?.length
    ? following
    : null;
}
// Each die of a dice cue (and of its pair) gets its owner's caption; coins and the Time Wizard wheel stay as they were.
export function diceOwners(cue, pair = null) {
  if (cue?.kind !== 'dice') return cue;
  const own = toss => (toss.results || []).map(() => tossOwner(toss.player));
  return pair
    ? { ...cue, results: [...cue.results, ...pair.results], owners: [...own(cue), ...own(pair)] }
    : { ...cue, owners: own(cue) };
}
