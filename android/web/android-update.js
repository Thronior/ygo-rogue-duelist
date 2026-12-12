// Checks whether a newer Android APK has been released. Imported by mobile.js (startup prompt) and
// tools/test_android_update.mjs.
// True when `remote` is a higher x.y.z than `local` (a leading "v" is fine); false for anything that is not x.y.z.
export function newerVersion(remote, local) {
  const parse = version => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  const remoteParts = parse(remote),
    localParts = parse(local);
  if (!remoteParts || !localParts) return false;
  // Match groups 1-3: major, minor, patch.
  for (let i = 1; i < 4; i++) {
    if (+remoteParts[i] !== +localParts[i]) return +remoteParts[i] > +localParts[i];
  }
  return false;
}
// GitHub release endpoints. The API gives the tag; the manifest (release-manifest.json) is the fallback through mirrors.
const API = 'https://api.github.com/repos/Thronior/ygo-rogue-duelist/releases/latest';
const MANIFEST = 'https://github.com/Thronior/ygo-rogue-duelist/releases/latest/download/release-manifest.json';
// GitHub is slow or blocked in mainland China and its API allows 60 calls an hour per shared IP (Discord, 2026-11-21).
// gh-proxy.org relays the release manifest with CORS; Chinese players ask it first, everyone else only if the API fails.
// Each mirror must also be in index.html's connect-src.
// The native updater checks the APK's SHA-256 and signing key, so a mirror can't swap the game (UpdatePolicy.MIRRORS).
export const MANIFEST_MIRRORS = ['https://gh-proxy.org/'];
const NONE = 'No Android update is available from the release service.';
const TIMEOUT_MS = 15000;
// Returns the latest release tag, only if it is a real release that carries the Android APK.
async function fromApi(fetcher) {
  const response = await fetcher(API, { cache: 'no-store', signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw Error('Could not check for updates. Please try again later.');
  const release = await response.json();
  if (release.draft || release.prerelease || !release.assets?.some(asset => asset.name === 'YGO-Rogue-Android.apk'))
    throw Error(NONE);
  return release.tag_name;
}
// Same answer from the release manifest fetched through a mirror; returns "v<version>".
async function fromMirror(fetcher, mirror) {
  const response = await fetcher(`${mirror}${MANIFEST}?t=${Date.now()}`, {
    cache: 'no-store',
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw Error('Could not check for updates. Please try again later.');
  const manifest = await response.json();
  if (!/^\d+\.\d+\.\d+$/.test(manifest.version) || !manifest.files?.['YGO-Rogue-Android.apk']) throw Error(NONE);
  return `v${manifest.version}`;
}
// Asks each source in turn (the first that answers wins; for language "zh" the mirror is tried first) and compares with the
// installed version from build.json. Returns { installed, latest, available }; throws the first error if every source failed.
export async function checkAndroidUpdate(fetcher = fetch, language = 'en') {
  const sources = [() => fromApi(fetcher), ...MANIFEST_MIRRORS.map(mirror => () => fromMirror(fetcher, mirror))];
  if (language === 'zh') sources.push(sources.shift());
  const build = fetcher('build.json').then(response => {
    if (!response.ok) throw Error('Could not read installed version.');
    return response.json();
  });
  build.catch(() => {});
  let latest, firstError;
  for (const source of sources) {
    try {
      latest = await source();
      break;
    } catch (error) {
      firstError ??= error;
    }
  }
  const installed = (await build).version;
  if (latest === undefined) throw firstError;
  return { installed, latest, available: newerVersion(latest, installed) };
}

// Startup check: only in the Android app (native.openUpdate) and when online; shows `prompt` with the new version if one is available.
export async function startupAndroidUpdate({ native, online, language = 'en', check = checkAndroidUpdate, prompt }) {
  if (!native?.openUpdate || online === false) return;
  try {
    const update = await check(undefined, language);
    if (update.available) await prompt(update.latest.replace(/^v/, ''));
  } catch {
    /* Offline startup and unavailable update services must not interrupt play. */
  }
}
