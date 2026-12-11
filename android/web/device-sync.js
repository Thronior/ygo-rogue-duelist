// Syncs progress between the player's linked devices through the rooms Worker (/progress/* endpoints); used by mobile.js.
// `backend` is the Python bridge: device-sync-read / -link / -unlink / -merge commands.
import { quotaExhausted, pauseForQuota, clearQuotaPause } from './quota-pause.js';
// localStorage: the last sync result {at, error}, shown in Settings. Keep the name.
const STATUS_KEY = 'ygo-device-sync-status';
// Last sync result or null.
export function syncStatus() {
  try {
    return JSON.parse(localStorage.getItem(STATUS_KEY) || 'null');
  } catch {
    return null;
  }
}
// Stores the last sync result ({ at, error }) for Settings.
function saveStatus(value) {
  try {
    localStorage.setItem(STATUS_KEY, JSON.stringify(value));
  } catch {}
}
// op is one of create, join, sync, unlink or status; calls are queued so they never overlap.
export class DeviceSync {
  // afterSync(link, op): runs after every successful create/join/sync with this device's link (mobile.js: Shadow Betting's save,
  // idle-bets-link.js). Its failure never fails the unlock sync. link: this device's link once known, null when not linked.
  constructor(backend, { afterSync = null } = {}) {
    this.backend = backend;
    this.afterSync = afterSync;
    this.link = undefined;
    this.queue = Promise.resolve();
  }
  // The last sync and its error stay on this device, shown in Settings › Link devices (Sir Renity, 2026-11-26: two linked PCs
  // never synced and nothing said why).
  run(op, code) {
    const job = this.queue.then(() => this.request(op, code));
    this.queue = job.catch(() => {});
    if (op !== 'status')
      job.then(
        () => saveStatus({ at: Date.now(), error: '' }),
        e => saveStatus({ at: Date.now(), error: String(e?.message || e) })
      );
    return job;
  }
  // One device-sync call: reads local progress, posts it to the Worker, merges what comes back. Returns {linked, ...}.
  async request(op, code) {
    const local = await this.backend('device-sync-read');
    this.linked = !!local.link.group;
    this.link = local.link.group ? local.link : null;
    if (op === 'unlink') {
      await this.backend('device-sync-unlink');
      this.linked = false;
      this.link = null;
      return { linked: false };
    }
    if (op === 'status') return { linked: !!local.link.group, group: local.link.group || '', last: syncStatus() };
    if (op === 'sync' && !local.link.group) return { linked: false };
    // Joining while linked moves this device to the other link; progress only ever merges, so nothing is lost. A device
    // that generated its own code before joining used to stay alone on its own link (Sir Renity, 2026-11-26).
    const config = await fetch('multiplayer-config.json').then(r => r.json());
    // text/plain: a simple CORS request with no OPTIONS preflight; the Worker reads the raw body.
    const response = await fetch(config.signalingUrl.replace(/\/$/, '') + '/progress/' + op, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({
        ...local.link,
        code: code?.toUpperCase().replace(/[\s-]/g, ''),
        progress: local.progress
      }),
      signal: AbortSignal.timeout(15000)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (quotaExhausted(response.status, result.error, result)) pauseForQuota('progress');
      throw Error(result.error || 'Could not sync. Try again.');
    }
    clearQuotaPause('progress');
    if (result.group) await this.backend('device-sync-link', { group: result.group, token: result.token });
    if (JSON.stringify(local.progress) !== JSON.stringify(result.progress))
      await this.backend('device-sync-merge', result.progress);
    this.linked = true;
    if (result.group) this.link = { group: result.group, token: result.token };
    if (this.afterSync && this.link)
      try {
        await this.afterSync(this.link, op);
      } catch (error) {
        console.warn('Shadow Betting link sync', error);
      }
    return { ...result, linked: true };
  }
}
