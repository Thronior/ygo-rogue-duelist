// Settings › Sound › Mute all sounds (user, 2026-12-01: "sound is completely broken on mobile now, just revert it" and
// "just add a mute button that makes it not stop other sounds anymore, in settings"). Native Android audio is gone; muted
// means Master Volume 0, which suspends the audio engine and starts no sound element, so other apps keep playing.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { hasCode, hasCodeAnyName, looseCode } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8').replace(/^﻿/, '');
const mobile = read('android/web/mobile.js'),
  audio = read('android/web/audio-balance.js'),
  java = read('android/src/com/shadowrun/game/MainActivity.java');
assert.ok(
  !fs.existsSync(root + 'android/web/native-audio.js') &&
    !fs.existsSync(root + 'android/src/com/shadowrun/game/NativeAudio.java'),
  'native audio removed'
);
assert.doesNotMatch(audio, /native-audio|nativeAudio/, 'audio-balance.js is the WebView version again');
assert.doesNotMatch(java, /NativeAudio|AndroidAudio/, 'MainActivity no longer bridges native players');
assert.ok(
  // Prettier wraps the returned expression in parentheses, so they are optional here.
  new RegExp(
    looseCode('function soundSettings(){return').source +
      '\\s*\\(?\\s*' +
      looseCode(
        `settingToggle('Mute all sounds',"Other apps' music and videos keep playing.",'data-mute-all',!(state.settings.master??100))`
      ).source
  ).test(mobile),
  'the switch is first in Sound'
);
assert.ok(
  hasCodeAnyName(
    mobile,
    'if(e.target.checked){if(NAME.master??100)NAME.unmuteMaster=NAME.master??100;NAME.master=0}else NAME.master=Number(NAME.unmuteMaster)||100;'
  ),
  'muting keeps the level to bring back'
);
assert.ok(hasCode(mobile, 'setAudioSilent(!(set.master??100)||'), 'Master Volume 0 means silent');
assert.ok(
  hasCode(audio, 'export function setAudioSilent(on){silent=!!on;if(silent)context?.suspend()'),
  'silent suspends the engine'
);
assert.ok(
  new RegExp(
    looseCode('HTMLMediaElement.prototype.play=function(){if(').source +
      '\\s*\\(?\\s*' +
      looseCode('silent&&!(this instanceof HTMLVideoElement)').source
  ).test(audio),
  'and no sound element starts'
);
assert.ok(hasCode(read('storage.py'), "unmuteMaster=volume('unmuteMaster',100)"), 'the level to bring back is saved');
for (const l of ['de', 'es', 'fr', 'it', 'ja', 'ko', 'pt', 'zh']) {
  const ui = JSON.parse(read(`android/web/i18n/${l}.json`)).ui;
  for (const s of ['Mute all sounds', "Other apps' music and videos keep playing."]) assert(ui[s], l + ' ' + s);
}
console.log(
  'PASS mute setting: native audio reverted, Settings › Sound › Mute all sounds silences the game so other apps keep playing, 8 languages'
);
