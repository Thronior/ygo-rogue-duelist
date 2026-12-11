// Plain-language reasons when online play fails (user, 2026-11-13). Cloudflare's free plan stops the online servers
// once a daily allowance is used up; players only saw "Failed to fetch". A failure that names the limit says so with
// the 00:00 UTC reset (no countdown: it was not accurate, user 2026-11-15); any other failure asks the rooms server's /status (one small request, only after
// a failure) to tell "servers at their limit" from "you are offline" from "servers not answering".
// Blocked for this device (Discord, 2026-11-23: Windows app, cloud save and Tag never connected; the Workers answered
// the launcher's origin fine): on Workers Paid a server at its limit or in trouble still answers /status with JSON, so a
// /status that never arrives while GitHub does means a firewall, antivirus web filter, VPN or DNS filter on the
// player's side blocks the workers.dev servers. The Windows app connects through msedgewebview2.exe, not the game's exe.
// Imported by mobile.js, tag-ui.js, collector-ui.js and spectate-ui.js.
import { nextUtcMidnight } from './quota-pause.js';
const LIMIT = /today's usage limit|exceeded allowed|daily (?:limit|allowance)|allowance|quota/i;
let base = null;
// The rooms server's address from multiplayer-config.json (read once).
async function endpoint() {
  if (base) return base;
  const config = await fetch('./multiplayer-config.json').then(r => r.json());
  return (base = String(config.signalingUrl || '').replace(/\/$/, ''));
}
// Time left until the 00:00 UTC reset as [hours, minutes] (minutes at least 1).
export function resetIn(now = Date.now()) {
  const ms = Math.max(0, nextUtcMidnight(now) - now);
  return [Math.floor(ms / 3600000), Math.max(1, Math.ceil((ms % 3600000) / 60000))];
}
// What to say when the servers hit their daily free limit.
export function limitMessage() {
  return "The online servers have reached today's free usage limit, so online play, cloud saves and global stats are paused. They come back after the daily reset at 00:00 UTC. Your progress on this device is safe.";
}
export const OFFLINE = "You're offline. Online play needs an internet connection.";
// What to say when the servers do not answer and the cause is unknown.
export function unreachableMessage() {
  return "Can't reach the online servers right now. If they have reached today's usage limit, they come back after the daily reset at 00:00 UTC. Your progress on this device is safe.";
}
// An outdated WebView2 runtime also blocks the Windows app (IceRain, Discord 2026-11-27: about 17 months old; nothing
// else was wrong). Edge and WebView2 ship a major version every 4 weeks (131 on 2024-11-12), so a runtime 10+ versions
// behind today's expected one is reported instead of the firewall advice.
export function webView2Outdated(ua = globalThis.navigator?.userAgent || '', now = Date.now()) {
  const major = Number(/\bEdg\/(\d+)/.exec(ua)?.[1]);
  if (!major) return false;
  const expected = 131 + Math.floor((now - Date.UTC(2024, 10, 12)) / (28 * 864e5));
  return major < expected - 10;
}
export const OUTDATED_WEBVIEW2 =
  "Your Microsoft Edge WebView2 Runtime is out of date, which stops the game from reaching its online servers. Update it from Microsoft's WebView2 Runtime download page, then restart the game. Your progress on this device is safe.";
export function blockedMessage(desktop = !!globalThis.ShadowDesktop) {
  if (desktop && webView2Outdated()) return OUTDATED_WEBVIEW2;
  return desktop
    ? "Your internet works, but this PC can't reach the game's online servers. A firewall, antivirus web protection, VPN or DNS filter is probably blocking them. The Windows app connects through Microsoft Edge WebView2 (msedgewebview2.exe), so allow that program too, not only the game. Your progress on this device is safe."
    : "Your internet works, but this device can't reach the game's online servers. A firewall, antivirus web protection, VPN or DNS filter is probably blocking them. Your progress on this device is safe.";
}
// One small request, at most once a minute, and only after the rooms server did not answer at all.
let probe = null;
// Whether the internet works at all (a HEAD request to GitHub), cached for a minute.
export async function internetWorks({ request = fetch, now = Date.now() } = {}) {
  if (probe && now - probe.at < 60000) return probe.ok;
  const ok = await request('https://api.github.com/', {
    method: 'HEAD',
    mode: 'no-cors',
    cache: 'no-store',
    signal: AbortSignal.timeout(6000)
  }).then(
    () => true,
    () => false
  );
  probe = { at: now, ok };
  return ok;
}
// A refusal from the campaign Python (collector.py and the rest) is a plain sentence after "ValueError: "; the whole
// traceback reached a player importing a run into Ultimate Collector mid-duel (Discord, 2026-11-25). Returns null for
// anything else, which is then explained as an online failure.
export function campaignMessage(error) {
  const text = String(error?.message || error || ''),
    found = [...text.matchAll(/(?:ValueError|AssertionError): ([^\n]+)/g)];
  if (found.length) return found.at(-1)[1].trim();
  return /Traceback \(most recent call last\)/.test(text)
    ? 'That action could not be completed. Please try again.'
    : null;
}
// The text to show for an online failure; returns the original message when the servers are fine.
export async function explainOnlineError(error) {
  const text = String(error?.message || error || '');
  if (error?.serverLimit || LIMIT.test(text)) return limitMessage();
  // The servers answered that this build may not play online (HTTP 426: an old or modified build): that message stands,
  // instead of "can't reach the servers" (2026-11-27).
  if (error?.status === 426 || error?.unofficial) return text;
  if (globalThis.navigator?.onLine === false) return OFFLINE;
  // Any other failure asks /status: a working server means the original message stands (a room not found, etc.).
  try {
    const r = await fetch((await endpoint()) + '/status', { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (r.ok) return text;
    const body = await r.json().catch(() => ({}));
    if (r.status === 426 && body.error) return body.error;
    return body.serverLimit ? limitMessage() : unreachableMessage();
  } catch {
    if (globalThis.navigator?.onLine === false) return OFFLINE;
    return (await internetWorks()) ? blockedMessage() : unreachableMessage();
  }
}
// Cloud save restore and other plain fetches: only a failure that never reached a server (fetch's TypeError or a
// timeout) is explained; the game's own messages ("No cloud save matches this code") stand as they are.
export async function explainNetworkError(error) {
  return error?.name === 'TypeError' || error?.name === 'TimeoutError' || error?.name === 'AbortError'
    ? await explainOnlineError(error)
    : String(error?.message || error || '');
}
