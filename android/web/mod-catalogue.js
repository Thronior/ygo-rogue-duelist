// The mod catalogue (Discord, Dec 10: tKwNw "Having a catalog to share/download would be huge. Like mod menu in terraria";
// the user: "some sort of ingame 'catalogue' for it that accepts drive and github links or something like that", with
// no paid server). Two lists in the Mod Manager's "Mod catalogue" window:
//   - the game's catalogue: docs/modding/catalogue.json in the game's GitHub repository, read through gh-proxy.org (the
//     only hosts the game's Content-Security-Policy reaches are api.github.com and gh-proxy.org), at most once a day;
//     a mod is added to it by adding a row there, and players get it with the next release push;
//   - the player's own links: any GitHub repository whose latest release has the mod's .zip, or a .zip on GitHub.
// Google Drive and other hosts cannot be reached from the page (no CORS, and the policy above), so they are refused with
// a plain reason. A download goes through mod-updates.js downloadModZip and then the Mod Manager's own install window
// (the trust question for code included).
//   catalogue.json: {"format": 1, "mods": [{"id", "name", "author", "description", "url", "tags": [...]}]}
// Imported by mod-manager.js (the catalogue window).
import { getJSON, readRelease, updateSource, downloadModZip, PROXY } from './mod-updates.js';

export const CATALOGUE_URL =
  'https://raw.githubusercontent.com/Thronior/ygo-rogue-duelist/main/docs/modding/catalogue.json';
export const CATALOGUE_KEY = 'ygo-mod-catalogue-v1',
  LINKS_KEY = 'ygo-mod-links-v1';
const DAY = 86400000,
  MAX_LINKS = 50,
  MAX_ROWS = 500;
const store = {
  get(key, empty) {
    try {
      return JSON.parse(globalThis.localStorage?.getItem(key) || 'null') ?? empty;
    } catch {
      return empty;
    }
  },
  set(key, value) {
    try {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
    } catch {}
  }
};
// A trimmed string of at most n characters ('' for null/undefined).
const text = (v, n) =>
  String(v ?? '')
    .trim()
    .slice(0, n);

// Where a link's mod comes from: {kind: 'release', api, label} for a GitHub repository, {kind: 'zip', url, label} for a
// .zip on GitHub, or {error} in plain language.
export function linkSource(address) {
  const raw = text(address, 500);
  if (/drive\.google\.com|docs\.google\.com|dropbox\.com|mega\.nz|mediafire\.com/i.test(raw))
    return {
      error:
        "the game can only download mods from GitHub (other sites block it). Put the mod's .zip on GitHub: a release of a repository, or the .zip in it"
    };
  const source = updateSource(raw);
  if (source.error) return { error: source.error.replace(/^updates must come/, 'mods must come') };
  const url = new URL(raw.startsWith('https://') ? raw : 'https://invalid/'),
    parts = url.pathname.split('/').filter(Boolean);
  if (source.kind === 'release')
    return { kind: 'release', api: source.api, label: source.api.split('/').slice(4, 6).join('/') };
  if (/\.zip$/i.test(url.pathname))
    return { kind: 'zip', url: raw, label: decodeURIComponent(parts[parts.length - 1] || 'mod.zip') };
  return {
    error:
      "a GitHub link must be the mod's repository (https://github.com/<owner>/<repo>, with the .zip attached to its latest release) or a .zip file on GitHub"
  };
}

// The link's source, or an Error in plain language (before anything is downloaded).
export function checkLink(address) {
  const source = linkSource(address);
  if (source.error) throw Error(source.error[0].toUpperCase() + source.error.slice(1) + '.');
  return source;
}
// The ZIP behind a link: {files, info, version}. Nothing is installed.
export async function downloadFromLink(address) {
  const source = checkLink(address);
  if (source.kind === 'zip') return { ...(await downloadModZip(source.url)), version: '' };
  const release = readRelease(await getJSON([source.api, PROXY + source.api], 512 * 1024));
  return { ...(await downloadModZip(release.url, release.sha256)), version: release.version };
}

// ---- The game's catalogue -----------------------------------------------------------------------------------------------
export function cleanCatalogue(value) {
  const rows = Array.isArray(value?.mods) ? value.mods : [];
  return rows
    .slice(0, MAX_ROWS)
    .map(m =>
      m && typeof m === 'object'
        ? {
            id: text(m.id, 40),
            name: text(m.name, 80),
            author: text(m.author, 60),
            description: text(m.description, 400),
            url: text(m.url, 500),
            tags: (Array.isArray(m.tags) ? m.tags : [])
              .map(t => text(t, 24))
              .filter(Boolean)
              .slice(0, 6)
          }
        : null
    )
    .filter(m => m && m.name && !linkSource(m.url).error);
}
// {mods, at, error}: the cached list when it is less than a day old (unless force).
export async function loadCatalogue({ force = false, now = Date.now() } = {}) {
  const cached = store.get(CATALOGUE_KEY, null);
  if (!force && cached && now - cached.at < DAY) return cached;
  try {
    const mods = cleanCatalogue(await getJSON([PROXY + CATALOGUE_URL], 1 << 20));
    const fresh = { mods, at: now };
    store.set(CATALOGUE_KEY, fresh);
    return fresh;
  } catch (error) {
    // Not published yet (404) reads as an empty catalogue; anything else keeps the last list and says why.
    if (/answered 404/.test(error?.message || '')) return { mods: [], at: now };
    return {
      mods: cached?.mods || [],
      at: cached?.at || 0,
      error: error?.name === 'AbortError' ? 'no answer in time' : error?.message || String(error)
    };
  }
}

// ---- The player's own links -------------------------------------------------------------------------------------------
export const myLinks = () => {
  const list = store.get(LINKS_KEY, []);
  return Array.isArray(list) ? list.filter(l => l && typeof l.url === 'string') : [];
};
// Saves a link the player pasted (checked first; throws a plain reason when bad or the list is full). Returns the list.
export function addLink(address) {
  const url = text(address, 500),
    source = checkLink(url);
  const list = myLinks();
  if (list.some(l => l.url === url)) return list;
  if (list.length >= MAX_LINKS) throw Error(`You can keep up to ${MAX_LINKS} links. Remove one first.`);
  list.push({ url, label: source.label, added: Date.now() });
  store.set(LINKS_KEY, list);
  return list;
}
// Forgets one of the player's saved links.
export function removeLink(url) {
  store.set(
    LINKS_KEY,
    myLinks().filter(l => l.url !== url)
  );
}
// After an install from a link: the link remembers the mod's id, name and version for its row.
export function rememberLink(url, manifest) {
  const list = myLinks(),
    row = list.find(l => l.url === url);
  if (!row) return;
  Object.assign(row, { id: manifest.id, name: text(manifest.name, 80), version: text(manifest.version, 20) });
  store.set(LINKS_KEY, list);
}

// Layout only (the Mod Manager's look otherwise); pastel blue headings like mod-updates.js.
function styles() {
  if (!globalThis.document || document.querySelector('style[data-mod-catalogue]')) return;
  const s = document.createElement('style');
  s.dataset.modCatalogue = '';
  s.textContent =
    '.mod-catalogue h3{color:#bcdff6;margin:.8em 0 .3em;font-size:1.05em}.mod-link-row{display:flex;gap:.5em;flex-wrap:wrap;align-items:center;margin:.3em 0}' +
    '.mod-link-row input{flex:1 1 14em;min-width:0;padding:.5em .6em;border-radius:6px;border:1px solid #bcdff655;background:#0b1520;color:inherit;font:inherit}.mod-catalogue .mod-link{word-break:break-all}';
  document.head.append(s);
}

// ---- The window ---------------------------------------------------------------------------------------------------------
// esc and button(label, act, id, class) are the Mod Manager's; installed: Map(id -> installed mod).
export function catalogueMarkup({ catalogue, links, installed, esc, button }) {
  styles();
  // "Installed vX" beside a catalogue row whose mod is installed.
  const state = id => {
    const mod = id && installed.get(id);
    return mod ? `<small class="mod-status">Installed v${esc(mod.manifest.version)}</small>` : '';
  };
  // A link's source label (GitHub repository or ZIP), shown when the row has no name.
  const host = url => {
    const s = linkSource(url);
    return s.error ? '' : s.label;
  };
  const row = (
    m,
    act,
    extra = ''
  ) => `<li class="mod-row"><div class="mod-main"><b>${esc(m.name || host(m.url))}</b>${m.author ? ` <small>by ${esc(m.author)}</small>` : ''}${m.version ? ` <small>v${esc(m.version)}</small>` : ''}
  ${m.description ? `<p>${esc(m.description)}</p>` : ''}${m.tags?.length ? `<p class="muted">${esc(m.tags.join(' · '))}</p>` : ''}
  ${(m.name || '') !== host(m.url) && m.name ? `<p class="muted mod-link">${esc(host(m.url))}</p>` : ''}${state(m.id)}</div>
  <div class="mod-actions">${button(m.id && installed.has(m.id) ? 'Reinstall / update' : 'Install', act, m.url, 'primary')}${extra}</div></li>`;
  const featured = catalogue.mods.length
    ? `<ol class="mod-list">${catalogue.mods.map(m => row(m, 'link-install')).join('')}</ol>`
    : '<p class="muted">No mods in the game\'s catalogue yet.</p>';
  const own = links.length
    ? `<ol class="mod-list">${links.map(l => row({ ...l, name: l.name || l.label }, 'link-install', button('Remove', 'link-remove', l.url, 'danger'))).join('')}</ol>`
    : '<p class="muted">No links yet. Add a mod\'s GitHub link above to keep it here.</p>';
  return `<div class="mod-manager mod-catalogue">
  ${catalogue.error ? `<p class="mod-note warn">The catalogue could not be loaded (${esc(catalogue.error)}).</p>` : ''}
  <h3>From the game</h3>${featured}
  <h3>Install from a link</h3>
  <p class="muted">A GitHub link: the mod's repository (its latest release has the mod's .zip) or a .zip on GitHub.</p>
  <div class="mod-link-row"><input id="mod-link" type="url" inputmode="url" placeholder="https://github.com/owner/my-mod" aria-label="Mod link" autocomplete="off" spellcheck="false">
   ${button('Install', 'link-go', '', 'primary')}${button('Keep link', 'link-add')}</div>
  <h3>My links</h3>${own}
  <div class="actions">${button('Refresh', 'catalogue-refresh')}${button('Back', 'back')}</div></div>`;
}
