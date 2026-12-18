// The device save is one JSON object, {file name: file text}, of the campaign's save folder (python-core.js saves()).
// An itch.io player lost power on a duel's reward screen; from then on every start stopped at "restoring the campaign"
// with "Cannot convert undefined or null to object" (2026-12-13): the save read back as null, and the restore listed its
// files with Object.entries. readSaveFiles keeps every readable file and reports the rest as damaged, so the game starts;
// Python reads a skipped file's .bak copy, and a run it still cannot load is set aside (mobile_backend.py restore_run).
// Text that is not JSON at all still throws: the caller stops and leaves that save untouched.
const SAVE_NAME = /^[\w-]+\.(json|bak)$/;
export function readSaveFiles(stored) {
  const value = typeof stored === "string" ? JSON.parse(stored) : stored,
    files = {};
  let damaged = !value || typeof value !== "object" || Array.isArray(value);
  // Names that are not save files were never restored (python-core.js); a save file whose text is missing is damage.
  if (!damaged)
    for (const [name, text] of Object.entries(value)) {
      if (!SAVE_NAME.test(name)) continue;
      if (typeof text === "string") files[name] = text;
      else damaged = true;
    }
  return { files, damaged };
}
