// Settings › Sound › Mute all sounds (user, 2026-12-01: "sound is completely broken on mobile now, just revert it" and
// "just add a mute button that makes it not stop other sounds anymore, in settings"). Native Android audio is gone; muted
// means Master Volume 0, which suspends the audio engine and starts no sound element, so other apps keep playing.
import { has, squash } from "../tools/source-text.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url)),
  read = (p) => fs.readFileSync(root + p, "utf8").replace(/^﻿/, "");
const mobile = read("android/web/mobile.js"),
  audio = read("android/web/audio-balance.js"),
  java = read("android/src/com/shadowrun/game/MainActivity.java");
assert.ok(
  !fs.existsSync(root + "android/web/native-audio.js") &&
    !fs.existsSync(root + "android/src/com/shadowrun/game/NativeAudio.java"),
  "native audio removed",
);
assert.doesNotMatch(
  audio,
  /native-audio|nativeAudio/,
  "audio-balance.js is the WebView version again",
);
assert.doesNotMatch(
  java,
  /NativeAudio|AndroidAudio/,
  "MainActivity no longer bridges native players",
);
assert.match(
  mobile,
  /function soundSettings\(\)\{return settingToggle\('Mute all sounds',"Other apps' music and videos keep playing\.",'data-mute-all',!\(state\.settings\.master\?\?100\)\)/,
  "the switch is first in Sound",
);
assert.match(
  mobile,
  /if\(e\.target\.checked\)\{if\(s\.master\?\?100\)s\.unmuteMaster=s\.master\?\?100;s\.master=0\}else s\.master=Number\(s\.unmuteMaster\)\|\|100;/,
  "muting keeps the level to bring back",
);
assert.match(
  mobile,
  /setAudioSilent\(!\(set\.master\?\?100\)\|\|/,
  "Master Volume 0 means silent",
);
assert.match(
  audio,
  /export function setAudioSilent\(on\)\{silent=!!on;if\(silent\)context\?\.suspend\(\)/,
  "silent suspends the engine",
);
assert.match(
  audio,
  /HTMLMediaElement\.prototype\.play=function\(\)\{if\(silent&&!\(this instanceof HTMLVideoElement\)/,
  "and no sound element starts",
);
assert.ok(
  has(read("game/storage.py"), "unmuteMaster=volume('unmuteMaster',100)"),
  "the level to bring back is saved",
);
for (const l of ["de", "es", "fr", "it", "ja", "ko", "pt", "zh"]) {
  const ui = JSON.parse(read(`android/web/i18n/${l}.json`)).ui;
  for (const s of [
    "Mute all sounds",
    "Other apps' music and videos keep playing.",
  ])
    assert(ui[s], l + " " + s);
}
console.log(
  "PASS mute setting: native audio reverted, Settings › Sound › Mute all sounds silences the game so other apps keep playing, 8 languages",
);
