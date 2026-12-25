// Installing a mod from a GitHub link instead of a .zip file (user, Dec 12: "remove the mod catalogue and just allow for
// importing mods with a github link instead of a zip file"). The Mods window has a link field next to "Install a mod…":
//   - a GitHub repository: the .zip attached to its latest release, checked against GitHub's sha256;
//   - a .zip file on GitHub (a release download or a file in a repository).
// Google Drive and other hosts cannot be reached from the page (no CORS, and the game's Content-Security-Policy only
// reaches api.github.com and gh-proxy.org), so they are refused with a plain reason. The download goes through
// mod-updates.js downloadModZip, then the Mod Manager's own install window (the trust question for code included).
import {
  getJSON,
  readRelease,
  updateSource,
  downloadModZip,
  PROXY,
} from "./mod-updates.js";

const text = (v, n) =>
  String(v ?? "")
    .trim()
    .slice(0, n);

// Where a link's mod comes from: {kind: 'release', api, label} for a GitHub repository, {kind: 'zip', url, label} for a
// .zip on GitHub, or {error} in plain language.
export function linkSource(address) {
  const raw = text(address, 500);
  if (
    /drive\.google\.com|docs\.google\.com|dropbox\.com|mega\.nz|mediafire\.com/i.test(
      raw,
    )
  )
    return {
      error:
        "the game can only download mods from GitHub (other sites block it). Put the mod's .zip on GitHub: a release of a repository, or the .zip in it",
    };
  const source = updateSource(raw);
  if (source.error)
    return {
      error: source.error.replace(/^updates must come/, "mods must come"),
    };
  const url = new URL(raw.startsWith("https://") ? raw : "https://invalid/"),
    parts = url.pathname.split("/").filter(Boolean);
  if (source.kind === "release")
    return {
      kind: "release",
      api: source.api,
      label: source.api.split("/").slice(4, 6).join("/"),
    };
  if (/\.zip$/i.test(url.pathname))
    return {
      kind: "zip",
      url: raw,
      label: decodeURIComponent(parts[parts.length - 1] || "mod.zip"),
    };
  return {
    error:
      "a GitHub link must be the mod's repository (https://github.com/<owner>/<repo>, with the .zip attached to its latest release) or a .zip file on GitHub",
  };
}

// The link's source, or an Error in plain language (before anything is downloaded).
export function checkLink(address) {
  const source = linkSource(address);
  if (source.error)
    throw Error(source.error[0].toUpperCase() + source.error.slice(1) + ".");
  return source;
}
// The ZIP behind a link: {files, info, version}. Nothing is installed. task: a mod-status.js task told each step.
export async function downloadFromLink(address, task = null) {
  const source = checkLink(address);
  if (source.kind === "zip")
    return { ...(await downloadModZip(source.url, "", task)), version: "" };
  const release = readRelease(
    await getJSON([source.api, PROXY + source.api], 512 * 1024),
  );
  return {
    ...(await downloadModZip(release.url, release.sha256, task)),
    version: release.version,
  };
}

// The link row under the Mods window's buttons (esc and button are the Mod Manager's).
export function linkRowMarkup(button) {
  styles();
  return `<p class="muted">Or paste a mod's GitHub link: its repository (the .zip of its latest release) or a .zip on GitHub.</p>
  <div class="mod-link-row"><input id="mod-link" type="url" inputmode="url" placeholder="https://github.com/owner/my-mod" aria-label="Mod's GitHub link" autocomplete="off" spellcheck="false">
   ${button("Install from link", "link-go", "", "primary")}</div>`;
}
function styles() {
  if (!globalThis.document || document.querySelector("style[data-mod-link]"))
    return;
  const s = document.createElement("style");
  s.dataset.modLink = "";
  s.textContent =
    ".mod-link-row{display:flex;gap:.5em;flex-wrap:wrap;align-items:center;margin:.3em 0 .6em}" +
    ".mod-link-row input{flex:1 1 14em;min-width:0;padding:.5em .6em;border-radius:6px;border:1px solid #bcdff655;background:#0b1520;color:inherit;font:inherit}";
  document.head.append(s);
}
