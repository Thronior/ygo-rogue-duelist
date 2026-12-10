// Boss intros of mods (user 2026-12-09, Mod Maker batch 2 item 18a): bosses.json "intro": {"image", "line", "sound"}
// for an opponent shows a picture and a line in the boss reveal (encounter-reveal.js) once the reel lands, and plays a
// sound. Python resolves the opponent refs (mod_events.ui_data -> content.modBossIntros). Boss music is elsewhere.
import { modAssetURL } from './mod-loader.js';
import * as juice from './juice.js';

// Extra ms encounter-reveal.js adds to the reveal while the intro is shown.
export const INTRO_MS = 2200;
// Mod asset path to a loadable URL ('' when the mod file is missing).
const url = path => modAssetURL(path) || '';

// The mod intro {image, line, sound} for this opponent id, or null.
export const modBossIntro = (content, opponent) => content?.modBossIntros?.[String(opponent)] || null;

// Adds the intro to the reveal after `delay` ms. Returns the timer, cleared with the overlay.
export function showModBossIntro(overlay, intro, delay = 0) {
  return setTimeout(() => {
    if (!overlay.isConnected) return;
    const box = document.createElement('div');
    box.className = 'mod-boss-intro';
    const src = intro.image && url(intro.image);
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      box.append(img);
    }
    if (intro.line) {
      const p = document.createElement('p');
      p.textContent = intro.line;
      box.append(p);
    }
    if (box.childNodes.length) overlay.append(box);
    const sound = intro.sound && url(intro.sound);
    if (sound) juice.effectSound(sound, 1);
  }, delay);
}
