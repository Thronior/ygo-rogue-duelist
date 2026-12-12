// Reminder to upload saved duel replays. Imported by mobile.js, which calls remindReplayUpload when the main menu shows.
import { replayRows, uploadReplays } from './replays.js';
// localStorage: time (ms) of the newest replay when the reminder was last shown. Part of the save data, keep the name.
const KEY = 'replay-upload-reminder-at-v1';
const REMINDER_BATCH = 100; // new, not uploaded replays before the reminder shows (the text below says 100)
// checking: a check is running. dialog: the reminder is on screen. sessionAt: same as KEY, kept in memory in case storage is blocked.
let checking = false,
  dialog = null,
  sessionAt = 0;
// Ask after a full batch of 100 new local journals; never upload without a click.
export async function remindReplayUpload(isMenu) {
  if (checking || dialog || !isMenu()) return;
  checking = true;
  try {
    const rows = await replayRows();
    let remindedAt = sessionAt;
    try {
      remindedAt = Math.max(remindedAt, Number(localStorage.getItem(KEY)) || 0);
    } catch {}
    if (
      rows.filter(row => !row.uploaded && row.at > remindedAt).length < REMINDER_BATCH ||
      !isMenu() ||
      document.querySelector('dialog[open]')
    )
      return;
    const latest = Math.max(...rows.map(row => row.at));
    sessionAt = latest;
    try {
      localStorage.setItem(KEY, String(latest));
    } catch {}
    const reminder = (dialog = document.createElement('dialog'));
    reminder.className = 'replay-upload-reminder';
    reminder.innerHTML =
      '<h2>Help improve the CPU</h2><p>You have 100 saved duel replays. Upload them to help improve CPU decisions?</p><p>Replays include decks, actions and results. No profile or account details.</p><p role="status" aria-live="polite"></p><div class="choices"><button data-later>Not now</button><button data-upload>Upload replays</button></div>';
    document.body.append(reminder);
    reminder.querySelector('[data-later]').onclick = () => reminder.close();
    reminder.onclose = () => {
      reminder.remove();
      dialog = null;
    };
    reminder.querySelector('[data-upload]').onclick = async e => {
      const button = e.currentTarget;
      button.disabled = true;
      try {
        await uploadReplays(progress => {
          if (reminder.isConnected) reminder.querySelector('[role=status]').textContent = progress;
        });
        button.textContent = 'Uploaded';
        reminder.querySelector('[data-later]').textContent = 'Close';
      } catch (err) {
        if (reminder.isConnected) {
          reminder.querySelector('[role=status]').textContent = err.message;
          button.disabled = false;
          button.textContent = 'Retry upload';
        }
      }
    };
    reminder.showModal();
  } catch (err) {
    console.warn('Replay reminder:', err.message);
  } finally {
    checking = false;
  }
}
