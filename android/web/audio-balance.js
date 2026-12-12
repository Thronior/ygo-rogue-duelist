// All game audio goes through here (imported by counter-audio.js, duel-emotes.js, duel-sfx.js, idle-bets.js, mobile.js,
// reward-slot-audio.js, ui-sounds.js). Sliders and Master Volume are applied with Web Audio gain nodes behind one
// compressor; per-file corrections come from audio-gains.js. Also patches HTMLMediaElement.play/pause for muting and for
// WebKitGTK (the Linux app) quirks.
import { assetURL, originalAssetPath, fetchedMediaURL } from './startup-assets.js';
import { audioGains } from './audio-gains.js';

const HAVE_ENOUGH_DATA = 4; // HTMLMediaElement readyState: can play through
const COMPRESSOR_THRESHOLD_DB = -8; // the shared compressor's tuning
const COMPRESSOR_KNEE_DB = 6;
const COMPRESSOR_RATIO = 8;
const COMPRESSOR_ATTACK_S = 0.003;
const COMPRESSOR_RELEASE_S = 0.18;
const DISCONNECT_DELAY_MS = 600; // WebKitGTK still has this much buffered after "ended" (see balancedVolume)
const EFFECT_LOADS_AT_ONCE = 2; // sound effects fetched and decoded in parallel at boot
const STOP_FADE_S = 0.025; // release fade that avoids a click when a sound is cut
const STOP_AFTER_S = 0.03; // the source stops just after that fade
const END_MARGIN_S = 0.02; // an offset stays this far before a buffer's end
const TAIL_STOP_MARGIN_S = 0.02; // a faded tail stops this long after its fade
// Master Volume (Settings › Sound, user 2026-11-14) scales everything after the compressor, so every slider below it
// keeps its own balance. Without Web Audio it scales the element volume instead.
let context,
  compressor,
  masterGain,
  masterLevel = 1,
  silent = false;
// percent 0-100 from Settings > Sound; applied after the compressor.
export function setMasterVolume(percent) {
  const value = Number(percent);
  masterLevel = Number.isFinite(value) ? Math.max(0, Math.min(1, value / 100)) : 1;
  if (masterGain) masterGain.gain.value = masterLevel;
}
// Muted means really silent (Discord, web app, 2026-11-14: other apps' music stopped although every slider was 0).
// On phones a page that starts audio, even at volume 0, takes over the phone's audio and pauses music or videos
// from other apps. So with Master Volume at 0, or every sound slider at 0, the audio engine is suspended and no
// sound element starts. Where the browser allows it (Safari 16.4+), game sound is "ambient": it mixes with other
// apps' audio and follows the silent switch instead of interrupting.
try {
  if (globalThis.navigator?.audioSession) navigator.audioSession.type = 'ambient';
} catch {}
// true suspends Web Audio and blocks every non-video element from starting (see the note above).
export function setAudioSilent(on) {
  silent = !!on;
  if (silent) context?.suspend().catch(() => {});
  else resume();
}
// Elements whose computed volume is 0; the play() patch below refuses to start them.
const quiet = new WeakSet();
// WebKitGTK: the Linux app (ygo://, ShadowDesktop.platform 'linux') and Linux WebKit browsers. GitHub #2 (Linux app):
// - play() right after load() (readyState 0) started a reused sound element with a harsh beep; waiting for
//   canplaythrough removed it (confirmed by the reporter). An element that is already loaded still starts at once.
// - <audio> cannot load from the app's ygo:// scheme at all (music never played), so the file is fetched and played
//   from a blob: URL (startup-assets.js fetchedMediaURL).
// Android, Windows and other browsers keep the direct play().
const ua = String(globalThis.navigator?.userAgent || ''),
  linuxApp = globalThis.location?.protocol === 'ygo:';
const webkitGtk =
  linuxApp ||
  globalThis.ShadowDesktop?.platform === 'linux' ||
  (/\bLinux\b/.test(ua) && /AppleWebKit/.test(ua) && !/Android|Chrom|Edg\//.test(ua));
const waiting = new WeakMap(),
  fetchedUsers = new Set(),
  fetchTracked = new WeakSet(),
  LOAD_WAIT_MS = 1500;
// True if some live element still plays a blob: URL (so fetchedMediaURL must not free it).
const fetchedInUse = url => {
  for (const ref of fetchedUsers) {
    const element = ref.deref();
    if (!element) fetchedUsers.delete(ref);
    else if (element.src === url) return true;
  }
  return false;
};
// Resolves on canplaythrough, or after LOAD_WAIT_MS (then play() starts as it used to).
function canPlayThrough(element) {
  return new Promise((resolve, reject) => {
    const done = error => {
      clearTimeout(timer);
      element.removeEventListener('canplaythrough', onLoaded);
      element.removeEventListener('error', onError);
      if (error) reject(error);
      else resolve();
    };
    const onLoaded = () => done(),
      onError = () => done(element.error || Error('Audio could not load')),
      timer = setTimeout(onLoaded, LOAD_WAIT_MS);
    element.addEventListener('canplaythrough', onLoaded);
    element.addEventListener('error', onError);
  });
}
// A pause() or a newer play() of another source drops the wait (waiting no longer holds this entry).
async function playWhenLoaded(element, entry, start) {
  const current = () => waiting.get(element) === entry;
  try {
    if (linuxApp && /^ygo:/i.test(element.src)) {
      const url = await fetchedMediaURL(element.src, originalPathsKey(new URL(element.src).pathname), fetchedInUse);
      if (!current()) return;
      if (!fetchTracked.has(element)) {
        fetchTracked.add(element);
        fetchedUsers.add(new WeakRef(element));
      }
      entry.url = url;
      element.src = url;
      element.load();
    }
    if (element.readyState < HAVE_ENOUGH_DATA) await canPlayThrough(element);
  } catch (error) {
    if (current()) waiting.delete(element);
    throw error;
  }
  if (!current()) return;
  waiting.delete(element);
  return start();
}
// Sound elements set to 0 (by their slider or Master Volume) never start; videos are muted and unaffected.
if (globalThis.HTMLMediaElement) {
  const elementPlay = HTMLMediaElement.prototype.play,
    elementPause = HTMLMediaElement.prototype.pause;
  const blocked = element => (silent && !(element instanceof HTMLVideoElement)) || quiet.has(element);
  HTMLMediaElement.prototype.play = function () {
    if ((silent && !(this instanceof HTMLVideoElement)) || quiet.has(this)) {
      this.pause();
      return Promise.resolve();
    }
    if (!webkitGtk || this instanceof HTMLVideoElement) return elementPlay.call(this);
    const pending = waiting.get(this);
    if (pending && (pending.src === this.src || pending.url === this.src)) return pending.promise;
    if (this.readyState >= HAVE_ENOUGH_DATA && !(linuxApp && /^ygo:/i.test(this.src))) return elementPlay.call(this);
    const entry = { src: this.src };
    waiting.set(this, entry);
    return (entry.promise = playWhenLoaded(this, entry, () =>
      blocked(this) ? Promise.resolve() : elementPlay.call(this)
    ));
  };
  if (webkitGtk)
    HTMLMediaElement.prototype.pause = function () {
      waiting.delete(this);
      return elementPause.call(this);
    };
}
// Current master gain (0-1).
export function masterOutputLevel() {
  return masterGain ? masterGain.gain.value : masterLevel;
}
// AudioContext state ('running', 'suspended', ...) or 'none' before the first sound.
export function audioEngineState() {
  return context?.state || 'none';
}
// Per media element: its Web Audio source and gain node (an element can only be wrapped once).
const voices = new WeakMap();
// Creates the shared AudioContext on first use: compressor (threshold -8 dB, ratio 8, 3 ms attack) -> master gain -> speakers.
function graph() {
  if (context) return context;
  const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AudioContext) return null;
  context = new AudioContext();
  compressor = context.createDynamicsCompressor();
  compressor.threshold.value = COMPRESSOR_THRESHOLD_DB;
  compressor.knee.value = COMPRESSOR_KNEE_DB;
  compressor.ratio.value = COMPRESSOR_RATIO;
  compressor.attack.value = COMPRESSOR_ATTACK_S;
  compressor.release.value = COMPRESSOR_RELEASE_S;
  masterGain = context.createGain();
  masterGain.gain.value = masterLevel;
  compressor.connect(masterGain);
  masterGain.connect(context.destination);
  return context;
}
// Wakes the context after a tap or when the page is visible again (browsers start it suspended).
function resume() {
  if (!silent && !document.hidden && context && context.state !== 'running' && context.state !== 'closed')
    context.resume().catch(() => {});
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) context?.suspend().catch(() => {});
  else resume();
});
for (const name of ['pointerdown', 'keydown', 'touchend']) document.addEventListener(name, resume, { passive: true });
// Exported wrapper of resume() for screens that start audio from their own gesture.
export function resumeBalancedAudio() {
  resume();
}
// Sets one <audio> element to slider (0-1) * emphasis * the file's correction * master volume. Volume 0 marks the
// element quiet and pauses it. Call it before every play(); the element is routed through Web Audio on first use.
export function balancedVolume(audio, slider, emphasis = 1) {
  const original = originalAssetPath(audio.src || audio.currentSrc);
  const path = new URL(original, location.href).pathname;
  const key = Object.keys(audioGains).find(key => path.endsWith('/' + key));
  const relative = originalPathsKey(path),
    ready = assetURL(relative);
  if (ready !== relative && audio.src !== ready) {
    audio.src = ready;
    audio.load();
  }
  const volume = Math.max(0, Math.min(1, Number(slider) || 0)) * emphasis * (audioGains[key] ?? 1);
  if (volume * masterLevel <= 0) {
    quiet.add(audio);
    if (!audio.paused) audio.pause();
    return;
  }
  quiet.delete(audio);
  try {
    // GitHub #5 (Linux app): WebKitGTK aborted in its Web Audio thread ("The game page crashed", Bluetooth output; not
    // with Master Volume 0, which suspends Web Audio). Its riskiest part is the GStreamer-to-Web-Audio bridge of
    // createMediaElementSource, which the audio thread reads while each pause or new source tears a pipeline down. On
    // WebKitGTK sound elements play on their own at element volume (Master Volume included); decoded effects still
    // use Web Audio.
    const ctx = webkitGtk ? null : graph();
    if (!ctx) throw Error('Web Audio unavailable');
    let voice = voices.get(audio);
    if (!voice) {
      const source = ctx.createMediaElementSource(audio),
        gain = ctx.createGain();
      voice = { source, gain, connected: false };
      voices.set(audio, voice);
      const connect = () => {
        if (!voice.connected) {
          source.connect(gain);
          gain.connect(compressor);
          voice.connected = true;
        }
        resume();
      };
      // Disconnect a moment after it stops, not at once: WebKitGTK (the Linux app) fires "ended" when GStreamer has handed
      // over the last data, while a few hundred ms are still buffered on the Web Audio side, so every sound lost its end
      // ("the sounds kind of cut off early", 2026-11-24). A finished element only outputs silence meanwhile; one that
      // starts again stays connected.
      const disconnect = () =>
        setTimeout(() => {
          if ((audio.paused || audio.ended) && voice.connected) {
            source.disconnect();
            gain.disconnect();
            voice.connected = false;
          }
        }, DISCONNECT_DELAY_MS);
      audio.addEventListener('play', connect);
      audio.addEventListener('pause', disconnect);
      audio.addEventListener('ended', disconnect);
      audio.addEventListener('error', disconnect);
      if (!audio.paused && !audio.ended) connect();
    }
    audio.volume = 1;
    voice.gain.gain.value = volume;
    resume();
  } catch {
    audio.volume = Math.min(1, volume * masterLevel);
  }
}

// Decoded effects avoid interrupted HTMLAudio play requests during rapid reel ticks.
// path -> promise of a decoded AudioBuffer.
const effectBuffers = new Map();
// Page-relative path of a URL path (strips the app's base folder and leading slash).
function originalPathsKey(path) {
  const base = new URL('./', location.href).pathname;
  return path.startsWith(base) ? path.slice(base.length) : path.replace(/^\//, '');
}
// A file this browser cannot decode stays failed: the Linux app's WebKitGTK decodes through GStreamer, and without its
// "good" plugins (WAV, MP3) every sound fails the same way. Retrying would download and decode it again on every play.
// Network failures are not remembered, so they retry.
const undecodable = new Set();
// Fetches and decodes one effect once; failures are cached only for undecodable files (see above).
function loadEffect(path, ctx) {
  if (!effectBuffers.has(path)) {
    const pending = fetch(assetURL(path))
      .then(response => {
        if (!response.ok) throw Error('Audio ' + response.status);
        return response.arrayBuffer();
      })
      .then(bytes =>
        ctx.decodeAudioData(bytes).catch(error => {
          undecodable.add(path);
          throw error;
        })
      )
      .catch(error => {
        if (!undecodable.has(path)) effectBuffers.delete(path);
        throw error;
      });
    pending.catch(() => {});
    effectBuffers.set(path, pending);
  }
  return effectBuffers.get(path);
}
// Boot step 6 (2026-11-24): a sound that cannot load never stops the game from starting (a Linux player's WebKitGTK
// could not decode any, and the start failed with "Decoding failed"); the game runs without those sounds.
// Returns how many could not be decoded and how many could not be downloaded.
export async function preloadSoundEffects(paths) {
  const ctx = graph(),
    result = { undecodable: 0, failed: 0, first: '' };
  if (!ctx) return result;
  let next = 0;
  await Promise.all(
    Array.from({ length: EFFECT_LOADS_AT_ONCE }, async () => {
      while (next < paths.length) {
        const path = paths[next++];
        try {
          await loadEffect(path, ctx);
        } catch (error) {
          if (undecodable.has(path)) result.undecodable++;
          else result.failed++;
          result.first ||= String(error?.message || error);
        }
      }
    })
  );
  return result;
}
// A set of named decoded effects: `paths` maps key -> file, `volume()` returns the slider. play(key, emphasis, rate, loop,
// {offset, duration, fade}) restarts that key's sound; stop/stopAll release with a 25 ms fade; destroy ends it for good.
export function bufferedEffects(paths, volume) {
  const ctx = graph(),
    active = new Map(),
    versions = new Map();
  let disposed = false;
  const load = path => loadEffect(path, ctx);
  if (ctx) for (const path of new Set(Object.values(paths))) load(path).catch(() => {});
  const stop = key => {
    versions.set(key, (versions.get(key) || 0) + 1);
    const voice = active.get(key);
    if (!voice) return;
    active.delete(key);
    // A 25 ms release avoids the click of cutting a waveform mid-cycle.
    voice.source.onended = () => {
      voice.source.disconnect();
      voice.gain.disconnect();
    };
    try {
      const now = ctx.currentTime,
        level = voice.gain.gain;
      level.cancelScheduledValues(now);
      level.setValueAtTime(level.value, now);
      level.linearRampToValueAtTime(0, now + STOP_FADE_S);
      voice.source.stop(now + STOP_AFTER_S);
    } catch {
      voice.source.onended = null;
      try {
        voice.source.stop();
      } catch {}
      voice.source.disconnect();
      voice.gain.disconnect();
    }
  };
  return {
    unlock() {
      resume();
    },
    playing(key) {
      return active.has(key);
    },
    // offset skips a silent lead-in; duration (wall seconds) fades the tail out instead of cutting it.
    play(key, emphasis = 1, rate = 1, loop = false, { offset = 0, duration = 0, fade = 0.08 } = {}) {
      if (disposed || !ctx || silent || !masterLevel || document.hidden || !volume()) return;
      stop(key);
      resume();
      const version = versions.get(key),
        path = paths[key];
      load(path)
        .then(buffer => {
          if (disposed || document.hidden || versions.get(key) !== version) return;
          const source = ctx.createBufferSource(),
            gain = ctx.createGain();
          source.buffer = buffer;
          source.loop = loop;
          source.playbackRate.value = rate;
          const level = Math.max(0, Math.min(1, Number(volume()) || 0)) * emphasis * (audioGains[path] ?? 1);
          gain.gain.value = level;
          source.connect(gain);
          gain.connect(compressor);
          active.set(key, { source, gain });
          source.onended = () => {
            source.disconnect();
            gain.disconnect();
            if (active.get(key)?.source === source) active.delete(key);
          };
          source.start(0, Math.min(Math.max(0, offset), Math.max(0, buffer.duration - END_MARGIN_S)));
          if (duration > 0 && !loop) {
            const now = ctx.currentTime;
            gain.gain.setValueAtTime(level, Math.max(now, now + duration - fade));
            gain.gain.linearRampToValueAtTime(0, now + duration);
            source.stop(now + duration + TAIL_STOP_MARGIN_S);
          }
        })
        .catch(() => {});
    },
    stop,
    stopAll() {
      for (const key of Object.keys(paths)) stop(key);
    },
    destroy() {
      disposed = true;
      this.stopAll();
    }
  };
}
