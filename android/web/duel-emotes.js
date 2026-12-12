// Emotes (the heart, tongue and eggplant emoji, plus mod emotes) and mod speech bubbles beside the duel portraits.
// Imported by mobile.js, the Tag/Draft/Collector UIs, spectate-ui.js, mod-events.js and mod-cosmetics-ui.js. Bubbles are
// plain divs on document.body positioned over the .field-character portrait, so positionDuelEmotes runs on resize.
import { pageRect, pageWidth, pageHeight } from './ui-zoom.js';
import { bufferedEffects } from './audio-balance.js';

const EMOTE_MS = 1400; // how long a built-in emote bubble stays
const MOD_EMOTE_MS = 2400; // mod emotes stay longer
const PICKER_MS = 8000; // the picker closes itself after this long
const MOD_EMOTE_TEXT_MAX = 60; // characters
const SPEECH_TEXT_MAX = 80;
const MAX_SPEECH_SECONDS = 15;
const BUBBLE_GAP = 8; // px between a bubble and its portrait
const PAGE_MARGIN = 4; // px kept free at the page edges
const EMOTE_EMPHASIS = 5; // bufferedEffects play() emphasis for emote sounds
const HEART_RATE = 1.5; // the heart plays faster and higher
// The ids the picker offers; registerModEmotes appends mod ids. The emoji ids travel in room messages, so they stay.
export const EMOTES = ['❤️', '😜', '🍆'];
// True for one of the three built-in emoji emotes.
export const validEmote = emoji => EMOTES.includes(emoji);
// Mod emotes (events.json "emotes", mod-events.js, 2026-12-07): a short text or a picture, with an optional sound. They join
// the picker after the three emoji; online partners have the same mods (rooms pair only equal mod sets), so the id travels.
const MOD_EMOTES = new Map();
// Adds the mod's emotes ({id, text|image, sound}) to the picker once; later copies of an id are ignored.
export function registerModEmotes(list) {
  for (const emote of list) {
    if (!emote?.id || MOD_EMOTES.has(emote.id) || !(emote.text || emote.image)) continue;
    MOD_EMOTES.set(emote.id, emote);
    EMOTES.push(emote.id);
    if (emote.sound) emotePaths[emote.id] = emote.sound;
  }
}
// Shows an emote id in an element: the emoji itself, or the mod's picture or text (up to 60 characters).
function fillEmote(target, id) {
  const emote = MOD_EMOTES.get(id);
  if (!emote) {
    target.textContent = id;
    return;
  }
  if (emote.image) {
    const img = document.createElement('img');
    img.src = emote.image;
    img.alt = emote.text || '';
    target.append(img);
  } else {
    target.textContent = String(emote.text).slice(0, MOD_EMOTE_TEXT_MAX);
    target.classList.add('duel-speech');
  }
}
// A mod emote's text, or the id itself (the emoji).
const emoteLabel = id => MOD_EMOTES.get(id)?.text || id;
// picker: the open emote picker element; bubbles: key (own: true/false, "friendly" for an ally, "speech-..." for
// mod speech) -> the one bubble shown for that seat.
let picker = null,
  pickerTimer = null;
const bubbles = new Map();
// The duel portrait element of the local player or of the other side.
function portrait(own) {
  return document.querySelector(own ? '.field-character.own' : '.field-character:not(.own)');
}
const clamp = (value, min, max) => Math.max(min, Math.min(Math.max(min, max), value));
// Puts each bubble beside its portrait (right of a friendly one, left of an opponent's) and the picker above the
// player's own, always inside the page.
export function positionDuelEmotes() {
  for (const { el, own, ally } of bubbles.values()) {
    const anchor = portrait(own || ally);
    if (!anchor) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    const rect = pageRect(anchor),
      size = el.offsetWidth || 80,
      friendly = own || ally;
    el.style.left =
      clamp(
        friendly ? rect.right + size / 2 + BUBBLE_GAP : rect.left - size / 2 - BUBBLE_GAP,
        size / 2 + PAGE_MARGIN,
        pageWidth() - size / 2 - PAGE_MARGIN
      ) + 'px';
    el.style.top =
      clamp(rect.top + rect.height / 2, size / 2 + PAGE_MARGIN, pageHeight() - size / 2 - PAGE_MARGIN) + 'px';
  }
  if (picker) {
    const anchor = portrait(true);
    if (!anchor) {
      closeEmotePicker();
      return;
    }
    const rect = pageRect(anchor),
      box = pageRect(picker);
    picker.style.left = clamp(rect.left, PAGE_MARGIN, pageWidth() - box.width - PAGE_MARGIN) + 'px';
    picker.style.top = clamp(rect.top - box.height - 6, PAGE_MARGIN, pageHeight() - box.height - PAGE_MARGIN) + 'px';
  }
}
// Shows an emote bubble for the local player (own), the opponent, or a Tag teammate (ally). Only valid emotes, only
// while a duel is on screen; a new bubble replaces the previous one of that seat. Mod emotes stay longer (2.4 s vs 1.4 s).
export function showDuelEmote(emoji, own = true, { ally = false } = {}) {
  if (!validEmote(emoji) || document.hidden || !document.querySelector('.field-wrap')) return;
  const key = ally ? 'friendly' : own,
    previous = bubbles.get(key);
  if (previous) {
    clearTimeout(previous.timer);
    previous.el.remove();
  }
  const el = document.createElement('div');
  el.className = 'duel-emote ' + (own ? 'local' : 'remote');
  fillEmote(el, emoji);
  el.setAttribute('role', 'status');
  el.setAttribute('aria-label', (own ? 'You: ' : ally ? 'Teammate: ' : 'Opponent: ') + emoteLabel(emoji));
  document.body.append(el);
  playEmoteSound(emoji);
  const timer = setTimeout(
    () => {
      el.remove();
      if (bubbles.get(key)?.el === el) bubbles.delete(key);
    },
    MOD_EMOTES.has(emoji) ? MOD_EMOTE_MS : EMOTE_MS
  );
  bubbles.set(key, { el, timer, own, ally });
  positionDuelEmotes();
}
// A speech bubble from a mod event (mod-events.js) beside a duel portrait; false when no duel is on screen.
export function showSpeechBubble(text, own = true, seconds = 3) {
  if (document.hidden || !document.querySelector('.field-wrap')) return false;
  const key = 'speech-' + own,
    previous = bubbles.get(key);
  if (previous) {
    clearTimeout(previous.timer);
    previous.el.remove();
  }
  const el = document.createElement('div');
  el.className = 'duel-emote duel-speech ' + (own ? 'local' : 'remote');
  el.textContent = String(text).slice(0, SPEECH_TEXT_MAX);
  el.setAttribute('role', 'status');
  document.body.append(el);
  const timer = setTimeout(
    () => {
      el.remove();
      if (bubbles.get(key)?.el === el) bubbles.delete(key);
    },
    Math.max(1, Math.min(MAX_SPEECH_SECONDS, seconds)) * 1000
  );
  bubbles.set(key, { el, timer, own, ally: false });
  positionDuelEmotes();
  return true;
}
// Closes the picker (it also closes itself after 8 s).
export function closeEmotePicker() {
  clearTimeout(pickerTimer);
  picker?.remove();
  picker = null;
}
// builtInOnly: Draft Duels and Ultimate Collector send emotes through the rooms server, which knows the three emoji only.
export function openEmotePicker(send, { builtInOnly = false } = {}) {
  if (picker) {
    closeEmotePicker();
    return;
  }
  unlockEmoteSound();
  picker = document.createElement('div');
  picker.className = 'duel-emote-picker';
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Choose an emote');
  for (const emoji of EMOTES) {
    if (builtInOnly && MOD_EMOTES.has(emoji)) continue;
    const button = document.createElement('button');
    fillEmote(button, emoji);
    button.setAttribute('aria-label', 'Send ' + emoteLabel(emoji));
    button.onclick = () => {
      closeEmotePicker();
      send(emoji);
    };
    picker.append(button);
  }
  const cancel = document.createElement('button');
  cancel.textContent = '×';
  cancel.setAttribute('aria-label', 'Close emotes');
  cancel.onclick = closeEmotePicker;
  picker.append(cancel);
  document.body.append(picker);
  pickerTimer = setTimeout(closeEmotePicker, PICKER_MS);
  positionDuelEmotes();
}
// Removes every bubble and the picker and stops the sound; also runs when the tab is hidden.
export function clearDuelEmotes() {
  closeEmotePicker();
  emoteAudio?.stopAll();
  for (const { el, timer } of bubbles.values()) {
    clearTimeout(timer);
    el.remove();
  }
  bubbles.clear();
}
globalThis.document?.addEventListener('visibilitychange', () => {
  if (document.hidden) clearDuelEmotes();
});

// soundVolume: set by mobile.js (setEmoteVolumeReader); emoteAudio: created on first use (unlockEmoteSound).
let soundVolume = () => 0,
  emoteAudio = null;
const emotePaths = {
  '❤️': 'assets/sfx/emote-heart.mp3',
  '😜': 'assets/sfx/emote-tongue.mp3',
  '🍆': 'assets/sfx/emote-eggplant.mp3'
};
// mobile.js passes a function returning the current effects volume (0 mutes emote sounds).
export function setEmoteVolumeReader(reader) {
  soundVolume = reader;
}
// Phones only allow audio after a tap, so the sounds are set up when the picker opens or the first emote plays.
function unlockEmoteSound() {
  if (!emoteAudio) emoteAudio = bufferedEffects(emotePaths, () => soundVolume());
  emoteAudio.unlock();
}
// Plays an emote's sound, stopping the previous one; the heart plays at 1.5x speed (higher pitch).
function playEmoteSound(emoji) {
  if (!soundVolume() || document.hidden) return;
  unlockEmoteSound();
  emoteAudio.stopAll();
  // AudioBufferSource playback rate naturally changes both speed and pitch.
  emoteAudio.play(emoji, EMOTE_EMPHASIS, emoji === '❤️' ? HEART_RATE : 1);
}

window.addEventListener('resize', positionDuelEmotes);
