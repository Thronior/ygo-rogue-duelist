// Shadow Betting update notes (user, 2026-11-29: "add a bell icon to shadow betting that shows shadow betting updates
// every time it's updated. on the standalone version those should pop up, in the full version those should just be
// part of the normal patchnotes and be available for reading only the shadow betting stuff in shadowbetting").
// One source: idle-bets-notes.json, newest entry first, each with its lines in all 9 languages. It is fetched only when
// the bell is opened or, on the standalone app/site, once at start to see whether there is something new.
// Used by idle-bets.js (the bell and its window) and tested by test_idle_bets_notes.mjs.
// localStorage key holding the version of the newest notes the player has already seen. The name must stay.
export const NOTES_SEEN_KEY = 'sb-notes-seen';
// Fetches and filters the entries once; later calls reuse the same promise (resetNotesCache clears it).
let cache = null;
// The entries that have a version and notes; [] when the file cannot be read.
export function loadNotes(request = fetch) {
  cache ??= request('idle-bets-notes.json', { cache: 'no-cache' })
    .then(response => (response.ok ? response.json() : { entries: [] }))
    .catch(() => ({ entries: [] }))
    .then(data =>
      Array.isArray(data?.entries) ? data.entries.filter(entry => entry && entry.version && entry.notes) : []
    );
  return cache;
}
export const resetNotesCache = () => {
  cache = null;
};
// An entry's lines in the player's language (English when that language is missing).
export const linesFor = (entry, lang) => {
  const lines = entry.notes?.[lang];
  return Array.isArray(lines) && lines.length ? lines : entry.notes?.en || [];
};
// Version string of the newest entry, or null when there are none.
export const newest = entries => entries[0]?.version || null;
// What the player has not seen yet: the entries newer than the last one seen (just the newest if that one is gone).
export const unseen = (entries, seen) => {
  const seenIndex = entries.findIndex(entry => entry.version === seen);
  return seenIndex < 0 ? entries.slice(0, 1) : entries.slice(0, seenIndex);
};
// Something the player has not seen yet: the newest entry differs from the last one they saw.
export const hasUnread = (entries, seen) => !!newest(entries) && newest(entries) !== seen;
// The standalone pops the newest notes up once. A brand-new player has nothing to compare with, so their first start only
// remembers the current version (the notes stay under the bell).
export function popupDecision(entries, seen, { freshPlayer = false } = {}) {
  if (!hasUnread(entries, seen)) return 'none';
  return freshPlayer ? 'mark' : 'show';
}
// HTML for the notes window: one article per entry, with its date and lines in the player's language.
export function notesHtml(entries, lang, esc) {
  if (!entries.length) return '<p>No update notes yet.</p>';
  // A "YYYY-MM-DD" date in the player's language (read at noon, so no time zone moves it to another day).
  const date = day => {
    try {
      return new Date(day + 'T12:00:00').toLocaleDateString(lang, { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      return day;
    }
  };
  // Already in the player's language: the page's translation layer skips it (data-no-i18n).
  return `<div class="db-notes" data-no-i18n>${entries
    .map(
      entry =>
        `<article class="db-note"><h3>${esc(date(entry.date))} <small>v${esc(entry.version)}</small></h3><ul>${linesFor(
          entry,
          lang
        )
          .map(line => `<li>${esc(line)}</li>`)
          .join('')}</ul></article>`
    )
    .join('')}</div>`;
}
