// Discord reports, 2026-12-01 (third batch). Run from the repo root: runtime\ai\node.exe android\test_discord_dec1c.mjs
// 1. "the discord button in the game doesn't work" (Windows app): launcher build 5 opens clicked https links in the
//    browser; the game copies the link on older launchers instead of a dead click.
// 2. "Sound effects work, no music" (v0.2.52): web music is plain HTMLAudio again (native audio reverted), and Shadow
//    Betting's Performance mode never forces the music choices off.
// 3. Cyndia's (Cecelia Pegasus) duel theme ygo-tf3-46 ended in a Japanese voice clip: trimmed to 85.9 s.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { hasCode, matchingBrace } from './source-text.mjs';
const root = fileURLToPath(new URL('../', import.meta.url)),
  read = p => fs.readFileSync(root + p, 'utf8');
globalThis.document ??= {
  addEventListener() {},
  removeEventListener() {},
  hidden: false,
  querySelector: () => null,
  querySelectorAll: () => [],
  documentElement: { dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }
};
globalThis.window ??= globalThis;

// 1a. Web fallback: the click listener from mobile.js, run against fake pages.
const mobile = read('android/web/mobile.js');
const listener = mobile.match(
  /document\.addEventListener\(\s*['"]click['"],\s*e\s*=>\s*\{\s*const [A-Za-z_$][\w$]*\s*=\s*window\.ShadowDesktop;/
);
assert.ok(listener, 'Windows app link fallback missing in mobile.js');
const listenerClose = matchingBrace(mobile, mobile.indexOf('{', listener.index));
const listenerEnd = mobile.slice(listenerClose + 1).match(/^\s*,\s*true\s*\)\s*;?/);
assert.ok(listenerEnd, 'the link fallback listens in the capture phase');
const line = mobile.slice(listener.index, listenerClose + 1 + listenerEnd[0].length);
async function click(desktop, { href = 'https://discord.gg/QD36Q3VG7F', target = '_blank', clipboard = true } = {}) {
  let handler;
  const toasts = [],
    copied = [];
  const doc = {
    addEventListener: (type, fn, capture) => {
      assert.equal(type, 'click');
      assert.equal(capture, true);
      handler = fn;
    },
    createElement: () => ({ style: {}, select() {}, remove() {} }),
    body: { append() {} },
    execCommand: () => false
  };
  const nav = {
    clipboard: clipboard
      ? {
          writeText: async url => {
            copied.push(url);
          }
        }
      : undefined
  };
  new Function('document', 'window', 'navigator', 'toast', 'tr', line)(
    doc,
    { ShadowDesktop: desktop },
    nav,
    (t, o) => toasts.push([t, o]),
    s => s
  );
  const a = { href, matches: () => true };
  const event = {
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    target: {
      closest: sel =>
        sel === 'a[target="_blank"][href^="https://"]' && target === '_blank' && href.startsWith('https://') ? a : null
    }
  };
  handler(event);
  await new Promise(r => setTimeout(r, 0));
  return { prevented: event.defaultPrevented, toasts, copied };
}
// Browser, Android (no ShadowDesktop), Linux app and launcher build 5+: the link is left alone.
for (const desktop of [
  undefined,
  { platform: 'linux', launcherBuild: 3 },
  { launcherBuild: 5 },
  { launcherBuild: 6 }
]) {
  const r = await click(desktop);
  assert.equal(r.prevented, false, JSON.stringify(desktop));
  assert.equal(r.toasts.length, 0);
}
// Windows launcher up to build 4: copied, with the existing translated "Link copied" toast.
for (const desktop of [{ launcherBuild: 4 }, { launcherBuild: 1 }, {}]) {
  const r = await click(desktop);
  assert.equal(r.prevented, true);
  assert.deepEqual(r.copied, ['https://discord.gg/QD36Q3VG7F']);
  assert.equal(r.toasts[0][0], "Link copied. Paste it into your browser's address bar.");
}
// No clipboard at all: the toast shows the link itself.
{
  const r = await click({ launcherBuild: 4 }, { clipboard: false });
  assert.equal(r.toasts[0][0], 'https://discord.gg/QD36Q3VG7F');
}
// Same-tab and non-https links are not touched.
assert.equal((await click({ launcherBuild: 4 }, { target: '' })).prevented, false);
assert.equal((await click({ launcherBuild: 4 }, { href: 'blob:https://game.shadowrun.invalid/x' })).prevented, false);
// The Discord button is still a plain target="_blank" link (browsers and Android open it as before).
assert.match(
  mobile,
  /<a class="discord-link" href="https:\/\/discord\.gg\/QD36Q3VG7F" target="_blank" rel="noopener noreferrer"/
);

// 1b. Launcher (local source, outside the repo): new windows and navigations open in the browser after a click; build 5.
const launcher = 'D:/Codex Exports/Yu-Gi-Oh! Rogue Duelist Windows/Source/Launcher/';
if (fs.existsSync(launcher + 'Program.cs')) {
  const program = fs.readFileSync(launcher + 'Program.cs', 'utf8'),
    update = fs.readFileSync(launcher + 'LauncherUpdate.cs', 'utf8');
  const has = (re, what) => assert.ok(re.test(program), what);
  has(
    /core\.NewWindowRequested \+= \(_, args\) =>\s*\{\s*args\.Handled = true;\s*if \(args\.IsUserInitiated\) OpenExternal\(args\.Uri\);/,
    'new windows open in the browser'
  );
  has(
    /if \(GameFiles\.LocalPage\(args\.Uri\)\) (?:return;|\{ pageGeneration\+\+; return; \})\s*args\.Cancel = true;\s*if \(args\.IsUserInitiated\) OpenExternal\(args\.Uri\);/,
    'navigations open in the browser'
  );
  has(
    /link\.Scheme != Uri\.UriSchemeHttps[\s\S]{0,120}link\.UserInfo\.Length > 0[\s\S]{0,600}UseShellExecute = true/,
    'OpenExternal: https only, shell open'
  );
  const build = +update.match(/public const int Build = (\d+);/)[1];
  assert.ok(build >= 5, 'raise LauncherUpdate.Build for the link fix');
} else console.log('SKIP launcher source not on this machine');

// 2. Music on web: no native audio layer in the audio path, and Performance mode keeps the music choices.
const balance = read('android/web/audio-balance.js');
assert.doesNotMatch(balance, /native-audio|nativeAudioActive/);
const fx = await import('./web/effect-options.js');
fx.applyEffectOptions([]);
fx.setForcedEffectsOff(fx.PERFORMANCE_OFF);
assert.ok(fx.effectOn('summonMusic') && fx.effectOn('bossMusic'), 'Performance mode must not turn music choices off');
fx.setForcedEffectsOff([]);
// track() starts the music element whenever the Music slider is above 0 and the game is not hidden/suspended.
assert.ok(
  hasCode(
    mobile,
    'balancedVolume(music,state.settings.music/100);if(state.settings.music&&!audioSuspended)music.play()'
  )
);

// 3. ygo-tf3-46 (Secret Ending; Cecelia Pegasus = Cyndia, Serenity Wheeler): ends at 85.9 s, before the voice at 85.98 s.
function mp4Seconds(file) {
  const b = fs.readFileSync(file),
    i = b.indexOf('mvhd');
  assert.ok(i > 0, 'no mvhd in ' + file);
  const v = b[i + 4];
  return v === 1
    ? Number(b.readBigUInt64BE(i + 4 + 4 + 16 + 4)) / b.readUInt32BE(i + 4 + 4 + 16)
    : b.readUInt32BE(i + 4 + 4 + 8 + 4) / b.readUInt32BE(i + 4 + 4 + 8);
}
const music = await import('./web/music-config.js');
assert.equal(music.duelTheme('Cecelia Pegasus'), 'ygo-tf3-46');
for (const p of ['assets/music/ygo-tf3-46.m4a', 'android/web/assets/music/ygo-tf3-46.m4a']) {
  if (!fs.existsSync(root + p)) {
    console.log('SKIP', p);
    continue;
  }
  const s = mp4Seconds(root + p);
  assert.ok(s > 85 && s < 85.95, `${p}: ${s} s`);
}
console.log('PASS test_discord_dec1c');
