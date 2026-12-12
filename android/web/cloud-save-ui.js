// HTML for the cloud save screens in Settings and the first-start prompt. Imported by mobile.js. `btn(label, action)` makes a
// button with that data-do action, `esc` escapes text for HTML (both passed in by mobile.js).
// Cloud save screens (2026-10-29): one code to save on your PC, restore by typing it in. The save is encrypted on
// the device with that code (device-backup.js), so the wording promises only what the design guarantees.
import { saveDeckImage } from './save-deck-image.js';

const CODE_IMAGE_WIDTH = 1000; // the code image saved on Android
const CODE_IMAGE_HEIGHT = 420;
const CODE_IMAGE_CENTER = 500; // half of CODE_IMAGE_WIDTH: the text is centred there
const REVOKE_DELAY_MS = 30000; // keeps the text file's URL alive while the download starts

const PRIVACY =
  '<p>Cloud save is off unless you turn it on.</p><p>Your save is encrypted on this device with your code before it is uploaded. The server only keeps that encrypted file and when it was last updated: no name, email or account. It cannot read your save or work out your code.</p><p>Only someone with your code can open your save, so keep it private. If you lose it, nobody can recover your cloud save for you, not even the developer.</p><p>A cloud save that has not been updated for a year is deleted. You can delete yours at any time under Reset Progress.</p>';

// The Cloud Save row in Settings: on/off switch, the code, the last backup time, and the replaced-save restore button.
export function cloudSettingsMarkup({ enabled, code, updatedAt, error, replaced }, btn, esc) {
  const last = updatedAt
    ? `Last backup: ${esc(new Date(updatedAt).toLocaleString())}`
    : 'Your progress is backed up after your next duel while online.';
  const on =
    enabled && code
      ? `<p>Cloud save is on. Your code: <strong class="cloud-code-inline">${esc(code)}</strong></p><p class="muted">${last}${error ? ' The last upload failed and will be retried.' : ''}</p><div class="settings-actions">${btn('Show my code', 'cloud-code-show')}</div>`
      : '';
  // The save a "saves are different" choice replaced (2026-12-01) stays on this device until the next such choice, for at
  // most 7 days (device-backup.js pruneReplacedSave, 2026-12-08).
  const kept = replaced
    ? `<p class="muted">${esc(`Replaced save kept on this device: ${new Date(replaced.at).toLocaleString()}`)}</p><div class="settings-actions">${btn('Bring back the replaced save', 'cloud-replaced-open')}</div>`
    : '';
  const desc =
    enabled && code
      ? 'On: backed up after each duel while online.'
      : 'Backs up after each duel; a code restores it on any device.';
  return `<label class="set-row"><span class="set-text"><b>Cloud Save</b><small>${desc}</small></span><input type="checkbox" class="switch" id="cloud-saves-enabled" ${enabled ? 'checked' : ''}></label>${on}<div class="settings-actions">${btn('Restore from code', 'cloud-restore-open')}</div>${kept}<details><summary>How cloud save works</summary>${PRIVACY}</details>`;
}

// Shows a new cloud code, with copy and save buttons (the save button saves an image in the Android app).
export function cloudCodeMarkup(code, intro, btn, esc) {
  const native = !!globalThis.ShadowNative?.saveDeckImage;
  return `<p>${intro}</p><p class="cloud-code" aria-label="Your cloud save code">${esc(code)}</p><p><strong>Save this code somewhere on your PC</strong>, like a text file or a note. It is the only way to get your save back: on any device, open Settings, Saved Data, Restore from code and type it in.</p><p class="muted">Nobody else can see your save. It is encrypted with this code before it leaves this device.</p><p class="cloud-code-status muted" role="status"></p><div class="settings-actions cloud-code-actions">${btn('Copy code', 'cloud-copy-code')}${btn(native ? 'Save as image' : 'Save as text file', 'cloud-save-code-file')}${btn('Done', 'close')}</div>`;
}

// Form to type a cloud save code and restore it. `message` is an error or status line.
export function cloudRestoreMarkup(btn, message = '') {
  return `<p>Type your cloud save code to bring your progress to this device.</p><label class="cloud-restore-field">Cloud save code <input id="cloud-restore-code" maxlength="13" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="K7QXM-4TB9R"></label><p class="cloud-restore-status ${message ? '' : 'muted'}" role="status">${message}</p><div class="settings-actions">${btn('Find my save', 'cloud-restore-find')}</div>`;
}

// Summary of a save found for the typed code (wins, runs, characters, run in progress), with the confirm button.
export function cloudFoundMarkup(found, btn, esc) {
  const summary = found.summary,
    when = found.savedAt ? new Date(found.savedAt).toLocaleString() : 'an unknown time';
  const facts = [
    `${summary.wins} ${summary.wins === 1 ? 'win' : 'wins'}`,
    `${summary.runs} ${summary.runs === 1 ? 'run' : 'runs'}`,
    `${summary.characters} ${summary.characters === 1 ? 'character' : 'characters'} unlocked`
  ];
  if (summary.inRun) facts.push('a run in progress');
  return `<p>${found.replaced ? 'The replaced save from' : 'Found your cloud save from'} <strong>${esc(when)}</strong>: ${esc(facts.join(', '))}.</p><p>${found.replaced ? 'Restoring replaces the progress on this device with it, and the next upload sends it to your cloud save.' : 'Restoring replaces the progress on this device with it, and this device keeps saving to the same code.'}</p><div class="settings-actions">${btn('Restore this save', 'cloud-restore-confirm', '', 'danger')}${btn('Cancel', 'close')}</div>`;
}

// Two devices on one code (NickDemon, Discord 2026-12-01): both saves changed since they last matched, so the player
// picks one before anything uploads or downloads. Each line is its own text so the 8 languages translate it.
const count = value => Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('en-US');
// Shadow Betting's own short form (K, M, B, T...) without loading the minigame's model at the start.
const coins = value => {
  const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
  let amount = Math.max(0, Number(value) || 0),
    unit = 0;
  while (amount >= 1000 && unit < units.length - 1) {
    amount /= 1000;
    unit++;
  }
  return unit
    ? (Math.floor(amount * 100) / 100).toLocaleString('en-US') + units[unit]
    : Math.floor(amount).toLocaleString('en-US');
};
// One side (this device or the cloud) of the "saves are different" choice, listing what that save has.
export function cloudSyncSideMarkup(title, side, esc) {
  const when = side.savedAt ? new Date(side.savedAt).toLocaleString() : '';
  const rows = [
    when ? `Last saved: ${when}` : '',
    `Duelists unlocked: ${count(side.characters)}`,
    `Achievements: ${count(side.achievements)}`,
    `Wins: ${count(side.wins)}`,
    side.coins !== null && side.coins !== undefined ? `Shadow Betting coins: ${coins(side.coins)}` : '',
    side.inRun ? 'A run in progress' : ''
  ].filter(Boolean);
  return `<section class="cloud-sync-side"><h3>${esc(title)}</h3>${side.platform && title === 'Cloud save' ? `<p class="muted">${esc(`Saved from: ${side.platform}`)}</p>` : ''}<ul>${rows.map(row => `<li>${esc(row)}</li>`).join('')}</ul></section>`;
}
// The "saves are different" choice (see the comment above): keep the cloud save or the one on this device.
export function cloudSyncMarkup(found, esc) {
  return `<p>Your cloud save and this device's save are different.</p><p class="muted">Both changed since they last matched. Choose the save to keep; the other one is kept on this device as a backup.</p><div class="cloud-sync-sides">${cloudSyncSideMarkup('Cloud save', found.cloud, esc)}${cloudSyncSideMarkup('This device', found.device, esc)}</div><div class="settings-actions cloud-sync-actions"><button type="button" data-cloud-sync="cloud">Use cloud save</button><button type="button" data-cloud-sync="device">Keep this device's save</button></div>`;
}

// The first-start offer to turn on cloud save.
export function cloudFirstBootMarkup(btn) {
  return `<p>Turn on cloud save to keep a copy of your progress online. You get a code to save on your PC, and that code brings your save back on any device or browser.</p><p class="muted">Your save is encrypted on this device, so nobody without your code can read it. You can change this later in Settings.</p><div class="settings-actions">${btn('Turn on cloud save', 'cloud-first-on')}${btn('I have a code', 'cloud-restore-open')}${btn('Not now', 'cloud-first-later')}</div>`;
}

// Copies the code to the clipboard; returns the message to show.
export async function copyCloudCode(code) {
  try {
    await navigator.clipboard.writeText(code);
    return 'Code copied.';
  } catch {
    return 'Copy failed. Select the code and copy it yourself.';
  }
}

// A text file on PC, an image on Android (the app can save images, not text files).
// Saves the code for the player; returns the message to show. 1000x420 image on Android, .txt download elsewhere.
export async function saveCloudCode(code) {
  if (globalThis.ShadowNative?.saveDeckImage) {
    const canvas = document.createElement('canvas');
    canvas.width = CODE_IMAGE_WIDTH;
    canvas.height = CODE_IMAGE_HEIGHT;
    const context = canvas.getContext('2d');
    context.fillStyle = '#102833';
    context.fillRect(0, 0, CODE_IMAGE_WIDTH, CODE_IMAGE_HEIGHT);
    context.fillStyle = '#ffffff';
    context.font = '600 40px Georgia,serif';
    context.textAlign = 'center';
    context.fillText('YGO Rogue Duelist cloud save code', CODE_IMAGE_CENTER, 90);
    context.fillStyle = '#ffffff';
    context.font = '800 96px "Courier New",monospace';
    context.fillText(code, CODE_IMAGE_CENTER, 230);
    context.fillStyle = '#b9d2da';
    context.font = '28px Arial,sans-serif';
    context.fillText('Settings › Saved Data › Restore from code', CODE_IMAGE_CENTER, 320);
    context.fillText('Keep this private: it unlocks your save.', CODE_IMAGE_CENTER, 365);
    const blob = await new Promise((resolve, reject) =>
      canvas.toBlob(blob => (blob ? resolve(blob) : reject(Error('Could not prepare the image.'))), 'image/png')
    );
    return saveDeckImage(blob, 'YGO Rogue cloud save code');
  }
  const text = `YGO Rogue Duelist cloud save code: ${code}\r\n\r\nTo get your save back, open Settings, Saved Data, Restore from code and type it in.\r\nKeep this code private: anyone with it can open your save.\r\n`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' })),
    link = document.createElement('a');
  link.href = url;
  link.download = 'YGO Rogue cloud save code.txt';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
  return 'Text file download started.';
}
