import { pageRect, pageWidth, pageHeight } from "../ui/ui-zoom.js";
import { bufferedEffects } from "../audio/audio-balance.js";
export const EMOTES = ["❤️", "😜", "🍆"];
export const validEmote = (emoji) => EMOTES.includes(emoji);
// Mod emotes (events.json "emotes", mod-events.js, 2026-12-07): a short text or a picture, with an optional sound. They join
// the picker after the three emoji; online partners have the same mods (rooms pair only equal mod sets), so the id travels.
const MOD_EMOTES = new Map();
export function registerModEmotes(list) {
  for (const e of list) {
    if (!e?.id || MOD_EMOTES.has(e.id) || !(e.text || e.image)) continue;
    MOD_EMOTES.set(e.id, e);
    EMOTES.push(e.id);
    if (e.sound) emotePaths[e.id] = e.sound;
  }
}
function fillEmote(el, id) {
  const m = MOD_EMOTES.get(id);
  if (!m) {
    el.textContent = id;
    return;
  }
  if (m.image) {
    const img = document.createElement("img");
    img.src = m.image;
    img.alt = m.text || "";
    el.append(img);
  } else {
    el.textContent = String(m.text).slice(0, 60);
    el.classList.add("duel-speech");
  }
}
const emoteLabel = (id) => MOD_EMOTES.get(id)?.text || id;
let picker = null,
  pickerTimer = null;
const bubbles = new Map();
function portrait(own) {
  return document.querySelector(
    own ? ".field-character.own" : ".field-character:not(.own)",
  );
}
const clamp = (value, min, max) =>
  Math.max(min, Math.min(Math.max(min, max), value));
export function positionDuelEmotes() {
  for (const { el, own, ally } of bubbles.values()) {
    const anchor = portrait(own || ally);
    if (!anchor) {
      el.hidden = true;
      continue;
    }
    el.hidden = false;
    const r = pageRect(anchor),
      size = el.offsetWidth || 80,
      friendly = own || ally;
    el.style.left =
      clamp(
        friendly ? r.right + size / 2 + 8 : r.left - size / 2 - 8,
        size / 2 + 4,
        pageWidth() - size / 2 - 4,
      ) + "px";
    el.style.top =
      clamp(r.top + r.height / 2, size / 2 + 4, pageHeight() - size / 2 - 4) +
      "px";
  }
  if (picker) {
    const anchor = portrait(true);
    if (!anchor) {
      closeEmotePicker();
      return;
    }
    const r = pageRect(anchor),
      box = pageRect(picker);
    picker.style.left = clamp(r.left, 4, pageWidth() - box.width - 4) + "px";
    picker.style.top =
      clamp(r.top - box.height - 6, 4, pageHeight() - box.height - 4) + "px";
  }
}
export function showDuelEmote(emoji, own = true, { ally = false } = {}) {
  if (
    !validEmote(emoji) ||
    document.hidden ||
    !document.querySelector(".field-wrap")
  )
    return;
  const key = ally ? "friendly" : own,
    previous = bubbles.get(key);
  if (previous) {
    clearTimeout(previous.timer);
    previous.el.remove();
  }
  const el = document.createElement("div");
  el.className = "duel-emote " + (own ? "local" : "remote");
  fillEmote(el, emoji);
  el.setAttribute("role", "status");
  el.setAttribute(
    "aria-label",
    (own ? "You: " : ally ? "Teammate: " : "Opponent: ") + emoteLabel(emoji),
  );
  document.body.append(el);
  playEmoteSound(emoji);
  const timer = setTimeout(
    () => {
      el.remove();
      if (bubbles.get(key)?.el === el) bubbles.delete(key);
    },
    MOD_EMOTES.has(emoji) ? 2400 : 1400,
  );
  bubbles.set(key, { el, timer, own, ally });
  positionDuelEmotes();
}
// A speech bubble from a mod event (mod-events.js) beside a duel portrait; false when no duel is on screen.
export function showSpeechBubble(text, own = true, seconds = 3) {
  if (document.hidden || !document.querySelector(".field-wrap")) return false;
  const key = "speech-" + own,
    previous = bubbles.get(key);
  if (previous) {
    clearTimeout(previous.timer);
    previous.el.remove();
  }
  const el = document.createElement("div");
  el.className = "duel-emote duel-speech " + (own ? "local" : "remote");
  el.textContent = String(text).slice(0, 80);
  el.setAttribute("role", "status");
  document.body.append(el);
  const timer = setTimeout(
    () => {
      el.remove();
      if (bubbles.get(key)?.el === el) bubbles.delete(key);
    },
    Math.max(1, Math.min(15, seconds)) * 1000,
  );
  bubbles.set(key, { el, timer, own, ally: false });
  positionDuelEmotes();
  return true;
}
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
  picker = document.createElement("div");
  picker.className = "duel-emote-picker";
  picker.setAttribute("role", "group");
  picker.setAttribute("aria-label", "Choose an emote");
  for (const emoji of EMOTES) {
    if (builtInOnly && MOD_EMOTES.has(emoji)) continue;
    const b = document.createElement("button");
    fillEmote(b, emoji);
    b.setAttribute("aria-label", "Send " + emoteLabel(emoji));
    b.onclick = () => {
      closeEmotePicker();
      send(emoji);
    };
    picker.append(b);
  }
  const cancel = document.createElement("button");
  cancel.textContent = "×";
  cancel.setAttribute("aria-label", "Close emotes");
  cancel.onclick = closeEmotePicker;
  picker.append(cancel);
  document.body.append(picker);
  pickerTimer = setTimeout(closeEmotePicker, 8000);
  positionDuelEmotes();
}
export function clearDuelEmotes() {
  closeEmotePicker();
  emoteAudio?.stopAll();
  for (const { el, timer } of bubbles.values()) {
    clearTimeout(timer);
    el.remove();
  }
  bubbles.clear();
}
globalThis.document?.addEventListener("visibilitychange", () => {
  if (document.hidden) clearDuelEmotes();
});

let soundVolume = () => 0,
  emoteAudio = null;
const emotePaths = {
  "❤️": "assets/sfx/emote-heart.mp3",
  "😜": "assets/sfx/emote-tongue.mp3",
  "🍆": "assets/sfx/emote-eggplant.mp3",
};
export function setEmoteVolumeReader(reader) {
  soundVolume = reader;
}
function unlockEmoteSound() {
  if (!emoteAudio)
    emoteAudio = bufferedEffects(emotePaths, () => soundVolume());
  emoteAudio.unlock();
}
function playEmoteSound(emoji) {
  if (!soundVolume() || document.hidden) return;
  unlockEmoteSound();
  emoteAudio.stopAll();
  // AudioBufferSource playback rate naturally changes both speed and pitch.
  emoteAudio.play(emoji, 5, emoji === "❤️" ? 1.5 : 1);
}

window.addEventListener("resize", positionDuelEmotes);
