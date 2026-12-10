// Publishes an engine response as a JSON file: write to a .tmp file, then rename it, so a reader never sees a
// half-written file; retries while Windows reports the target as busy. No browser module imports it; only
// android/test_ai_delivery.mjs uses it.
// Keep the computed move intact while the Windows game briefly holds the file open.
// Retrying publication must never replay duel messages or compute another move.
// Writes `result` to `file` and returns how many retries it needed. `io` is a fs-like object (writeFileSync,
// renameSync); `wait` is injectable so tests need no real delays.
export async function publishNativeResponse(
  io,
  file,
  result,
  { wait = ms => new Promise(resolve => setTimeout(resolve, ms)), maxRetries = 120 } = {}
) {
  const temporary = file + '.tmp',
    payload = JSON.stringify(result);
  let retries = 0,
    written = false;
  for (;;) {
    try {
      if (!written) {
        io.writeFileSync(temporary, payload);
        written = true;
      }
      io.renameSync(temporary, file);
      return retries;
    } catch (error) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || retries >= maxRetries) throw error;
      retries++;
      await wait(Math.min(100, 10 * retries));
    }
  }
}
