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
export const label = version => {
  const match = /^v?3000\.(\d+)\.(\d+)$/.exec(String(version || ''));
  return match ? `v${match[1]}.${match[2]}` : String(version || '');
};
// True when version a is higher than b (both major.minor.patch); malformed input is never newer.
export const newer = (a, b) => {
  // "v1.2.3" as [1, 2, 3].
  const parts = version =>
    String(version || '')
      .replace(/^v/, '')
      .split('.')
      .map(Number);
  const partsA = parts(a),
    partsB = parts(b);
  if (partsA.length !== 3 || partsB.length !== 3 || [...partsA, ...partsB].some(part => !Number.isFinite(part)))
    return false;
  for (let i = 0; i < 3; i++) if (partsA[i] !== partsB[i]) return partsA[i] > partsB[i];
  return false;
};
const app = () => globalThis.ShadowBettingApp || null; // the phone app's bridge (tools/shadow-betting/android)
// The app's version (build.json) against the "shadow-betting" release on GitHub; the API answers cross-origin requests.
async function latestRelease() {
  const response = await fetch('https://api.github.com/repos/Thronior/ygo-rogue-duelist/releases/tags/shadow-betting', {
    cache: 'no-store'
  });
  if (!response.ok) throw Error('Could not check for updates.');
  const release = await response.json();
  const match = /v(\d+\.\d+\.\d+)/.exec(release.name || '');
  if (!match || !release.assets?.some(asset => asset.name === 'Shadow-Betting.apk'))
    throw Error('No update is available.');
  return match[1];
}
// The version of this install (build.json), or null.
async function installed() {
  const response = await fetch('build.json', { cache: 'no-store' });
  return response.ok ? (await response.json()).version : null;
}
const NOTE_MS = 3500; // how long a note bar stays
// A one-line bar at the bottom of the open window: tap-to-update when `onClick` is given, else a note for 3.5 s.
function bar(text, onClick = null) {
  const button = document.createElement('button');
  button.className = 'sb-update' + (onClick ? '' : ' sb-note');
  button.textContent = text;
  if (onClick)
    button.onclick = () => {
      button.remove();
      onClick();
    };
  (document.querySelector('dialog[open]') || document.body).append(button);
  if (!onClick) setTimeout(() => button.remove(), NOTE_MS);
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
    list: LANGUAGES.map(language => [language[0], language[1]]),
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
