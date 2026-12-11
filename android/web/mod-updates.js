// Mod patch notes and updates (user 2026-12-09: "mod patch notes + an auto-updater for mods").
// Patch notes: mod.json "changelog" ([{version, date, notes: [...]}]), or changes.json (the same list, or {"versions": [...]}),
// or CHANGES.md ("## 1.2.0 (2026-12-09)" headings with "- note" lines). mod-store.js installMod remembers an update
// (old and new version); at the next start the game shows "What's new in <mod> v<version>" once, with the notes of every
// version since the old one.
// Updates live on GitHub only (user 2026-12-09: "Keep GitHub only"; the game's Content-Security-Policy reaches
// api.github.com and gh-proxy.org and nothing else). mod.json "updateUrl" is one of:
//   - the mod's GitHub repository, https://github.com/<owner>/<repo>: the game reads its latest release
//     (api.github.com/repos/<owner>/<repo>/releases/latest): the tag is the version ("v1.2.0" or "1.2.0"), the first
//     .zip attached to the release is the mod, the release text is the notes, and GitHub's sha256 of the ZIP is checked;
//   - an update file on GitHub (a raw.githubusercontent.com or github.com address, read through gh-proxy.org):
//     {"version": "1.2.0", "url": "https://github.com/.../my-mod-1.2.0.zip", "notes": "What changed", "sha256": "<hex>"}
// Downloads from github.com and *.githubusercontent.com go through gh-proxy.org (GitHub's own download hosts are not
// reachable from the page); the API is asked directly first, then through gh-proxy.org.
// The game checks each mod at most once a day, a few seconds after the title screen is up, with a timeout; it never
// blocks the start. A newer version is offered in the Mod Manager ("Update to v1.2.0"), or installed straight away when
// the player turned on "Update automatically" for that mod. The ZIP goes through the normal readZip -> inspectMod ->
// install path; an update that adds or changes code is not trusted until the player trusts it again.
// Imported by mobile.js (startModUpdates), mod-manager.js (the update row and notes), mod-maker/schemas.js and tools/tests/test_mod_updates.mjs.
import { readZip, MAX_MOD_BYTES } from './mod-zip.js';
import { inspectMod, readJSON, CODE_FILE, sha256Hex } from './mod-format.js';
import { listMods, getMod, installMod, updateMod } from './mod-store.js';
import { modsReleased, modsInfo } from './mod-loader.js';

// localStorage keys (save data, keep the names). NEWS_KEY: { modId: { from, to, notes } } updates waiting for a "What's new" window.
// CHECKS_KEY: { modId: time of the last check }. OFFERS_KEY: { modId: { version, url, notes, sha256, notesFor, found } } newer versions found.
export const NEWS_KEY = 'ygo-mod-news-v1',
  CHECKS_KEY = 'ygo-mod-update-checks-v1',
  OFFERS_KEY = 'ygo-mod-update-offers-v1';
// DAY: minimum time between checks of one mod. TIMEOUT: ms to wait for an answer. MAX_ZIP: biggest accepted mod download.
// MAX_INDEX: biggest accepted update file.
const DAY = 86400000,
  TIMEOUT = 10000,
  MAX_INDEX = 65536;
const esc = s =>
  String(s ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
// Small JSON object storage over localStorage; a blocked or damaged entry reads as {}.
const store = {
  get(key) {
    try {
      return JSON.parse(globalThis.localStorage?.getItem(key) || '{}') || {};
    } catch {
      return {};
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {}
  }
};
// Tests replace fetch (a fake update server); the game uses the browser's.
let fetcher = (...args) => globalThis.fetch(...args);
// Tests swap in a fake fetch here.
export function setFetch(fn) {
  fetcher = fn;
}

// ---- Versions and patch notes ---------------------------------------------------------------------------------------
// "1.10.0" > "1.9.2"; a missing part counts as 0; letters after a number ("1.2.0-beta") sort before the plain number.
// Returns -1, 0 or 1.
export function compareVersions(a, b) {
  // A version as [number, suffix] parts ("1.2.0-beta" -> [1,''], [2,''], [0,'-beta']).
  const parts = v =>
    String(v || '0')
      .replace(/^v/i, '')
      .split(/[.+]/)
      .map(p => {
        const m = /^(\d+)(.*)$/.exec(p);
        return m ? [Number(m[1]), m[2]] : [0, p];
      });
  const x = parts(a),
    y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const [n1, s1] = x[i] || [0, ''],
      [n2, s2] = y[i] || [0, ''];
    if (n1 !== n2) return n1 < n2 ? -1 : 1;
    if (s1 !== s2) return !s1 ? 1 : !s2 ? -1 : s1 < s2 ? -1 : 1;
  }
  return 0;
}
// One changelog entry cut down to safe sizes (version 20 characters, 40 notes of 300), or null when it has no version.
const cleanEntry = e =>
  e && typeof e === 'object' && e.version != null
    ? {
        version: String(e.version).slice(0, 20),
        date: String(e.date || '').slice(0, 20),
        notes: (Array.isArray(e.notes) ? e.notes : e.notes != null ? [e.notes] : [])
          .map(n => String(n).slice(0, 300))
          .filter(Boolean)
          .slice(0, 40)
      }
    : null;
// CHANGES.md text -> [{ version, date, notes }]; a heading starts an entry, "- " lines and plain lines are its notes.
export function parseChangesMd(text) {
  const out = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim(),
      head = /^#{1,3}\s*v?(\d[\w.+-]*)\s*(?:[-–—(:]\s*([^)]*)\)?)?\s*$/.exec(line);
    if (head) {
      cur = { version: head[1], date: (head[2] || '').trim(), notes: [] };
      out.push(cur);
      continue;
    }
    const bullet = /^[-*•]\s+(.+)$/.exec(line);
    if (cur && bullet) cur.notes.push(bullet[1]);
    else if (cur && line && !line.startsWith('#')) cur.notes.push(line);
  }
  return out;
}
// Every version's notes, newest first. mod.json "changelog" first, then changes.json, then CHANGES.md.
export function changelog(files, manifest) {
  let list = Array.isArray(manifest?.changelog) && manifest.changelog.length ? manifest.changelog : null;
  if (!list)
    try {
      const j = readJSON(files, 'changes.json');
      list = Array.isArray(j) ? j : Array.isArray(j?.versions) ? j.versions : null;
    } catch {
      list = null;
    }
  if (!list) {
    const md = files.get('CHANGES.md') || files.get('changes.md');
    if (md) list = parseChangesMd(new TextDecoder().decode(md));
  }
  return (list || [])
    .map(cleanEntry)
    .filter(Boolean)
    .sort((a, b) => compareVersions(b.version, a.version));
}
// The notes of the versions after `from` up to `to`.
// Entries newer than `from` (all of them if from is empty) and not newer than `to`.
export const notesBetween = (log, from, to) =>
  log.filter(e => (!from || compareVersions(e.version, from) > 0) && compareVersions(e.version, to) <= 0);

// HTML for the notes; `extra` is plain text shown when there is no structured changelog.
export function notesMarkup(entries, extra = '') {
  const rows = entries
    .map(
      e =>
        `<section class="mod-news-version"><h3>v${esc(e.version)}${e.date ? ` <small>${esc(e.date)}</small>` : ''}</h3>${e.notes.length ? `<ul>${e.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="muted">No notes for this version.</p>'}</section>`
    )
    .join('');
  return `<div class="mod-news" data-no-i18n>${rows || (extra ? '' : '<p class="muted">This update has no patch notes.</p>')}${extra ? `<p class="mod-news-extra">${esc(extra)}</p>` : ''}</div>`;
}
// Simple styles for the window (pastel blue headings; the game's patch notes window is the model, much simpler).
// Injects the window's CSS once.
function styles() {
  if (!globalThis.document || document.querySelector('style[data-mod-news]')) return;
  const s = document.createElement('style');
  s.dataset.modNews = '';
  s.textContent =
    '.mod-news{max-height:60vh;overflow:auto;text-align:left}.mod-news h3{color:#bcdff6;margin:.6em 0 .3em;font-size:1.05em}.mod-news h3 small{opacity:.7;font-weight:400;margin-left:.5em}.mod-news ul{margin:0 0 .4em 1.2em;padding:0}.mod-news li{margin:.15em 0}.mod-news-extra{white-space:pre-line}.mod-update-note{color:#bcdff6}';
  document.head.append(s);
}

// ---- "What's new" after an update ---------------------------------------------------------------------------------------
// mod-store.js installMod writes {id: {from, to}} to NEWS_KEY when an installed mod gets another version.
// Shows the waiting "What's new" window, once per update. `dialog(title, html)` is mobile.js's window opener.
// Returns true when it showed something. Entries that no longer match the installed version are dropped.
export async function showModNews({ dialog }, { wait = true } = {}) {
  const news = store.get(NEWS_KEY),
    ids = Object.keys(news);
  if (!ids.length) return false;
  const mods = new Map((await listMods().catch(() => [])).map(m => [m.id, m]));
  const sections = [];
  for (const id of ids) {
    const mod = mods.get(id),
      n = news[id];
    if (!mod || mod.manifest.version !== n.to || compareVersions(n.to, n.from) <= 0) {
      delete news[id];
      continue;
    }
    const entries = notesBetween(changelog(mod.files, mod.manifest), n.from, n.to);
    sections.push({ mod, entries, extra: !entries.length ? String(n.notes || '') : '' });
  }
  if (!sections.length) {
    store.set(NEWS_KEY, news);
    return false;
  }
  // Never on top of another window (the game's own patch notes open at start too): wait for it to close.
  for (let tries = 0; wait && tries < 20 && globalThis.document?.querySelector('dialog[open]'); tries++)
    await new Promise(r => setTimeout(r, 1500));
  if (globalThis.document?.querySelector('dialog[open]')) return false;
  styles();
  const title =
    sections.length === 1
      ? `What's new in ${sections[0].mod.manifest.name} v${sections[0].mod.manifest.version}`
      : "What's new in your mods";
  const body = sections
    .map(
      s =>
        `${sections.length > 1 ? `<h2 class="mod-news-mod">${esc(s.mod.manifest.name)} v${esc(s.mod.manifest.version)}</h2>` : ''}${notesMarkup(s.entries, s.extra)}`
    )
    .join('');
  dialog(title, body);
  for (const s of sections) delete news[s.mod.id];
  store.set(NEWS_KEY, news);
  return true;
}

// ---- Checking for updates ---------------------------------------------------------------------------------------------
// The normalized address when it is https, otherwise null.
const httpsURL = u => {
  try {
    const x = new URL(String(u));
    return x.protocol === 'https:' ? x.href : null;
  } catch {
    return null;
  }
};
// No cookies, no referrer, no cache; aborts after `ms`.
async function fetchWithTimeout(url, ms = TIMEOUT) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null,
    timer = ctrl ? setTimeout(() => ctrl.abort(), ms) : null;
  try {
    return await fetcher(url, {
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      ...(ctrl ? { signal: ctrl.signal } : {})
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
}
// PROXY: the relay for GitHub hosts (see the header). GITHUB_HOSTS: addresses it may relay.
export const PROXY = 'https://gh-proxy.org/',
  GITHUB_HOSTS = /^(github\.com|[\w-]+\.githubusercontent\.com)$/i;
// Where a mod's updates come from: {kind: 'release', api} for a GitHub repository (or its releases/latest API address),
// {kind: 'file', url} for an update file on GitHub. Anything else is refused with a plain-language reason.
export function updateSource(address) {
  const url = httpsURL(address);
  if (!url) return { error: 'the update address must start with https://' };
  const x = new URL(url),
    path = x.pathname.replace(/\/+$/, '').replace(/\.git$/, '');
  if (x.hostname === 'github.com') {
    const m = /^\/([\w.-]+)\/([\w.-]+)(?:\/releases(?:\/latest)?)?$/.exec(path);
    if (m) return { kind: 'release', api: `https://api.github.com/repos/${m[1]}/${m[2]}/releases/latest` };
  }
  if (x.hostname === 'api.github.com') {
    const m = /^\/repos\/([\w.-]+)\/([\w.-]+)\/releases\/latest$/.exec(path);
    if (m) return { kind: 'release', api: `https://api.github.com/repos/${m[1]}/${m[2]}/releases/latest` };
    return {
      error: 'on api.github.com, use the address of the latest release (…/repos/<owner>/<repo>/releases/latest)'
    };
  }
  if (GITHUB_HOSTS.test(x.hostname)) return { kind: 'file', url: PROXY + url };
  if (x.hostname === 'gh-proxy.org') {
    const inner = httpsURL(url.slice(PROXY.length));
    if (inner && GITHUB_HOSTS.test(new URL(inner).hostname)) return { kind: 'file', url };
  }
  return {
    error: "updates must come from GitHub: the mod's repository (https://github.com/<owner>/<repo>) or a file on GitHub"
  };
}
// A download address the page can reach: GitHub's own hosts through gh-proxy.org; anything else is refused.
export function downloadURL(address) {
  const url = httpsURL(address);
  if (!url) return null;
  const host = new URL(url).hostname;
  if (host === 'gh-proxy.org') return url;
  return GITHUB_HOSTS.test(host) ? PROXY + url : null;
}
// A GitHub release (api.github.com .../releases/latest) as an update: {version, url, notes, sha256}.
export function readRelease(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('GitHub did not send a release');
  const version = String(value.tag_name || '')
    .trim()
    .replace(/^v(?=\d)/i, '')
    .slice(0, 20);
  if (!version) throw Error('the latest GitHub release has no tag (its tag is the version, e.g. v1.2.0)');
  const asset = (Array.isArray(value.assets) ? value.assets : []).find(a => /\.zip$/i.test(String(a?.name || '')));
  if (!asset) throw Error(`the GitHub release ${value.tag_name} has no .zip attached`);
  const url = downloadURL(asset.browser_download_url);
  if (!url) throw Error('the release ZIP is not on GitHub');
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(asset.digest || ''));
  return {
    version,
    url,
    notes: String(value.body || '').slice(0, 2000),
    sha256: digest ? digest[1].toLowerCase() : ''
  };
}
// The update file a mod maker hosts on GitHub. Returns {version, url, notes, sha256} or throws a plain-language error.
export function readUpdateFile(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('the update file is not a JSON object');
  const version = String(value.version || '')
      .trim()
      .slice(0, 20),
    url = downloadURL(value.url);
  if (!version) throw Error('the update file has no "version"');
  if (!url) throw Error('the update file needs a "url" of a ZIP on GitHub (https://github.com/...)');
  const sha256 = value.sha256 == null ? '' : String(value.sha256).trim().toLowerCase();
  if (sha256 && !/^[0-9a-f]{64}$/.test(sha256)) throw Error('"sha256" in the update file is not 64 hex digits');
  const notes = (Array.isArray(value.notes) ? value.notes.join('\n') : String(value.notes || '')).slice(0, 2000);
  return { version, url, notes, sha256 };
}
// Checks every installed mod with an https "updateUrl" (each at most once a day unless force). Offers are kept in
// localStorage for the Mod Manager. Mods marked "Update automatically" are installed. Returns {offers, problems, installed}.
// `force` ignores the once-a-day limit. `now` can be replaced by tests.
export async function checkModUpdates({ force = false, now = Date.now() } = {}) {
  const out = { offers: {}, problems: [], installed: [] };
  const mods = await listMods().catch(() => []),
    checks = store.get(CHECKS_KEY),
    offers = store.get(OFFERS_KEY);
  for (const mod of mods) {
    const url = String(mod.manifest.updateUrl || '');
    if (!url) {
      delete offers[mod.id];
      continue;
    }
    if (offers[mod.id] && compareVersions(offers[mod.id].version, mod.manifest.version) <= 0) delete offers[mod.id];
    const source = updateSource(url);
    if (source.error) {
      out.problems.push(`${mod.manifest.name}: ${source.error}.`);
      continue;
    }
    if (!force && now - (Number(checks[mod.id]) || 0) < DAY) continue;
    checks[mod.id] = now;
    try {
      const info =
        source.kind === 'release'
          ? readRelease(await getJSON([source.api, PROXY + source.api], 512 * 1024))
          : readUpdateFile(await getJSON([source.url], MAX_INDEX));
      if (compareVersions(info.version, mod.manifest.version) > 0)
        offers[mod.id] = { ...info, notesFor: info.version, found: now };
      else delete offers[mod.id];
    } catch (error) {
      out.problems.push(
        `${mod.manifest.name}: could not check for updates (${error?.name === 'AbortError' ? 'no answer in time' : error?.message || error}).`
      );
    }
  }
  store.set(CHECKS_KEY, checks);
  store.set(OFFERS_KEY, offers);
  for (const mod of mods)
    if (offers[mod.id] && mod.autoUpdate) {
      try {
        const record = await installUpdate(mod.id, { auto: true });
        out.installed.push(`${record.manifest.name} v${record.manifest.version}`);
      } catch (error) {
        out.problems.push(
          `${mod.manifest.name}: the update to v${offers[mod.id].version} was not installed (${error?.message || error}).`
        );
      }
    }
  out.offers = store.get(OFFERS_KEY);
  return out;
}
// The first address that answers (the API directly, then through gh-proxy.org), as JSON. Also the mod catalogue's.
// `limit` is the biggest accepted answer in characters.
export async function getJSON(urls, limit) {
  let last;
  for (const url of urls) {
    try {
      const response = await fetchWithTimeout(url);
      if (!response.ok) throw Error(`GitHub answered ${response.status}`);
      const text = await response.text();
      if (text.length > limit) throw Error('the update file is too large');
      return JSON.parse(text);
    } catch (error) {
      last = error;
    }
  }
  throw last;
}
// All waiting offers: { modId: offer }.
export const updateOffers = () => store.get(OFFERS_KEY);
// The waiting update offer of one mod, or null.
export const updateOffer = id => store.get(OFFERS_KEY)[id] || null;

// A mod ZIP on GitHub, read: {files, info}. Updates and the mod catalogue (mod-catalogue.js) download through it.
export async function downloadModZip(address, sha256 = '') {
  const url = downloadURL(address);
  if (!url) throw Error('the mod is not on GitHub');
  const response = await fetchWithTimeout(url, 60000);
  if (!response.ok) throw Error(`the download answered ${response.status}`);
  // A Blob, not bytes: a large mod (up to 2 GB, mod-zip.js) stays on disk while it is checked and read.
  const zip = typeof response.blob === 'function' ? await response.blob() : new Blob([await response.arrayBuffer()]);
  if (zip.size > MAX_MOD_BYTES) throw Error('the mod is larger than 2 GB');
  if (sha256 && (await sha256Hex(zip)) !== String(sha256).toLowerCase())
    throw Error('the download does not match its sha256');
  const files = await readZip(zip);
  return { files, info: await inspectMod(files) };
}
// Downloads and reads the offered ZIP: {files, info, old, offer}. Nothing is installed yet.
export async function downloadUpdate(id) {
  const old = await getMod(id),
    offer = updateOffer(id);
  if (!old || !offer) throw Error('No update is waiting for this mod.');
  const { files, info } = await downloadModZip(offer.url, offer.sha256);
  if (info.manifest.id !== id) throw Error(`the download is the mod "${info.manifest.id}", not "${id}"`);
  if (compareVersions(info.manifest.version, old.manifest.version) <= 0)
    throw Error(`the download is v${info.manifest.version}, not newer than v${old.manifest.version}`);
  return { files, info, old, offer };
}
// Code files that differ (added, changed or removed) between two versions of a mod.
export function codeChanged(oldFiles, newFiles) {
  // Only the code files of a mod's file map.
  const code = files => new Map([...files].filter(([p]) => CODE_FILE.test(p)));
  const a = code(oldFiles),
    b = code(newFiles);
  if (a.size !== b.size) return true;
  for (const [p, bytes] of b) {
    const o = a.get(p);
    if (!o || o.length !== bytes.length || o.some((x, i) => x !== bytes[i])) return true;
  }
  return false;
}
// Installs the offered update. A mod the player trusted stays trusted only when the update's code is the same.
export async function installUpdate(id, { auto = false } = {}) {
  const { files, info, old } = await downloadUpdate(id);
  const trusted = !!old.trusted && !codeChanged(old.files, files);
  const record = await installMod({ files, ...info }, { trusted });
  if (old.autoUpdate && !record.autoUpdate) await updateMod(id, { autoUpdate: true });
  updateInstalled(id);
  return { ...record, autoInstalled: auto, needsTrust: info.code.length > 0 && !trusted };
}
// After an update is installed (automatically or from the Mod Manager): the offer is used up, and the update file's
// notes are kept for the "What's new" window when the mod has no changelog of its own.
export function updateInstalled(id) {
  const offers = store.get(OFFERS_KEY),
    offer = offers[id];
  delete offers[id];
  store.set(OFFERS_KEY, offers);
  const news = store.get(NEWS_KEY);
  if (news[id] && offer?.notes) {
    news[id].notes = offer.notes;
    store.set(NEWS_KEY, news);
  }
}
// Turns "Update automatically" on or off for one mod.
export const setAutoUpdate = (id, on) => updateMod(id, { autoUpdate: !!on });

// The Mod Manager's row: a waiting update ("Update to v1.2.0") and the "Update automatically" switch, for mods with an
// update address. button(label, action, id, class) is the Manager's own.
export function updateRowMarkup(m, button) {
  if (!m.manifest.updateUrl) return '';
  styles();
  const offer = updateOffer(m.id),
    newer = offer && compareVersions(offer.version, m.manifest.version) > 0;
  return `<p class="mod-update">${newer ? `<span class="mod-update-note">v${esc(offer.version)} is available.</span> ${button(`Update to v${offer.version}`, 'update', m.id, 'primary')} ` : ''}${button(`Update automatically: ${m.autoUpdate ? 'On' : 'Off'}`, 'auto-update', m.id)}</p>`;
}
// The install window of a newer version: the notes since the installed one (the mod's changelog, or the update file's).
export function updateNotesMarkup(files, manifest, oldVersion) {
  if (compareVersions(manifest.version, oldVersion) <= 0) return '';
  styles();
  const entries = notesBetween(changelog(files, manifest), oldVersion, manifest.version),
    offer = updateOffer(manifest.id);
  const extra = !entries.length && offer && offer.version === manifest.version ? offer.notes : '';
  return entries.length || extra ? `<h3 class="mod-update-note">What's new</h3>${notesMarkup(entries, extra)}` : '';
}

// Called from mobile.js modStartup once the title screen is up: the "What's new" window first, then (after a pause,
// off the start's busy moment) the daily check. Never during a Mod Maker test, never before mods are released.
// started: startModUpdates runs once per page load.
let started = false;
// Called once the game is up: shows mod news after 1.5 s, then checks for mod updates after `delay` ms
// and toasts what was installed or is waiting.
export async function startModUpdates({ dialog, toast }, { delay = 8000 } = {}) {
  if (started || !modsReleased() || modsInfo().test) return;
  started = true;
  setTimeout(() => void showModNews({ dialog }).catch(error => console.warn('Mod news', error)), 1500);
  setTimeout(async () => {
    try {
      const result = await checkModUpdates();
      for (const name of result.installed) toast?.(`${name} was updated. Restart the game to use it.`);
      const waiting = Object.keys(result.offers).length - result.installed.length;
      if (waiting > 0) toast?.(`${waiting === 1 ? 'A mod update is' : `${waiting} mod updates are`} ready in Mods.`);
    } catch (error) {
      console.warn('Mod updates', error);
    }
  }, delay);
}
