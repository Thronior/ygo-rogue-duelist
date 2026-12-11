// Shadow Betting's standalone app and site (user, 2026-11-30 hotfix: Destiny Duels in the Free Duel screen): since v1.1 the
// standalone is the game's own app (mobile.js) started in Shadow Betting mode, straight into the minigame with no main menu.
// This module adds what only the standalone has: its Settings links (Discord, Android app download / update check), its own
// cloud save (idle-bets-cloud.js), the Language choice, and its update notes popping up once (the bell, idle-bets-notes.js).
import { createSbCloud } from './idle-bets-cloud.js';

// Global set by the standalone build's page (true = run as the Shadow Betting app).
export const SB_MODE_FLAG = 'SHADOW_BETTING_APP';
// The standalone build sets window.SHADOW_BETTING_APP (tools/build_shadow_betting.py); ?shadow-betting tries it in the game.
export const isStandalone = () =>
  globalThis[SB_MODE_FLAG] === true || new URLSearchParams(globalThis.location?.search || '').has('shadow-betting');

// Public invites and release locations; the main game's Discord and the GitHub 'shadow-betting' release holding the APK.
const DISCORD = 'https://discord.gg/QD36Q3VG7F'; // the main game's invite
const RELEASE = 'https://github.com/Thronior/ygo-rogue-duelist/releases/download/shadow-betting/';
// Update numbers 3000.<major>.<minor> are shown as v<major>.<minor> (tools/shadow_betting_version.py).
// Display form of an update number: 3000.1.2 -> v1.2.
export const label = v => {
  const m = /^v?3000\.(\d+)\.(\d+)$/.exec(String(v || ''));
  return m ? `v${m[1]}.${m[2]}` : String(v || '');
};
// True when version a is higher than b (both major.minor.patch); malformed input is never newer.
export const newer = (a, b) => {
  // "v1.2.3" as [1, 2, 3].
  const p = v =>
    String(v || '')
      .replace(/^v/, '')
      .split('.')
      .map(Number);
  const x = p(a),
    y = p(b);
  if (x.length !== 3 || y.length !== 3 || [...x, ...y].some(n => !Number.isFinite(n))) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
};
const app = () => globalThis.ShadowBettingApp || null; // the phone app's bridge (tools/shadow-betting/android)
// The app's version (build.json) against the "shadow-betting" release on GitHub; the API answers cross-origin requests.
async function latestRelease() {
  const r = await fetch('https://api.github.com/repos/Thronior/ygo-rogue-duelist/releases/tags/shadow-betting', {
    cache: 'no-store'
  });
  if (!r.ok) throw Error('Could not check for updates.');
  const rel = await r.json();
  const m = /v(\d+\.\d+\.\d+)/.exec(rel.name || '');
  if (!m || !rel.assets?.some(a => a.name === 'Shadow-Betting.apk')) throw Error('No update is available.');
  return m[1];
}
// The version of this install (build.json), or null.
async function installed() {
  const r = await fetch('build.json', { cache: 'no-store' });
  return r.ok ? (await r.json()).version : null;
}
// A one-line bar at the bottom of the open window: tap-to-update when `onClick` is given, else a note for 3.5 s.
function bar(text, onClick = null) {
  const el = document.createElement('button');
  el.className = 'sb-update' + (onClick ? '' : ' sb-note');
  el.textContent = text;
  if (onClick)
    el.onclick = () => {
      el.remove();
      onClick();
    };
  (document.querySelector('dialog[open]') || document.body).append(el);
  if (!onClick) setTimeout(() => el.remove(), 3500);
}
// Compares the installed build with the GitHub release; `manual` also reports 'up to date' and errors.
export async function checkAppUpdate(manual = false) {
  try {
    const [latest, mine] = await Promise.all([latestRelease(), installed()]);
    if (mine && newer(latest, mine)) {
      if (!document.querySelector('.sb-update:not(.sb-note)'))
        bar(`Shadow Betting ${label(latest)} is out · tap to update`, () => app()?.openUpdate());
    } else if (manual) bar(`You have the latest version${mine ? ` (${label(mine)})` : ''}.`);
  } catch (error) {
    if (manual) bar(error.message);
  }
}

let cloud = null,
  checked = false;
// DuelBets options for the standalone (mobile.js openDuelBets in Shadow Betting mode).
// Settings extras for the standalone, passed to DuelBets: links, cloud save, language list.
export function standaloneOptions({ LANGUAGES, setLanguage, currentLanguage }) {
  cloud ??= createSbCloud();
  if (app() && !checked) {
    checked = true;
    void checkAppUpdate();
  } // the phone app looks for a new version at start, as the game's app does
  const links = [
    { label: 'Join the Discord', href: DISCORD },
    app()
      ? { label: 'Check for updates', action: () => checkAppUpdate(true) }
      : { label: 'Download the Android app', href: RELEASE + 'Shadow-Betting.apk' }
  ];
  const languages = {
    list: LANGUAGES.map(l => [l[0], l[1]]),
    current: currentLanguage,
    set: async code => {
      if (code === currentLanguage()) return;
      try {
        await setLanguage(code);
      } catch {}
      location.reload();
    }
  };
  return { links, cloud, languages, notesPopup: true, onMinute: null };
}
