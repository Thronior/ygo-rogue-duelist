// Restart the run by pressing R three times in a row (decided 2026-11-28, DeathzTheAwesome; Discord Dec 15, Riku:
// "i just spammed R and nothin, holding works tho"; the user: "weird will fix"). Holding R for 3 seconds still works.
// Three presses count when each comes within GAP ms of the one before.
export const RESTART_PRESSES = 3,
  RESTART_GAP = 800;
// The presses in a row after one at `now`, and whether this one completes the three.
export function restartPress(times, now, gap = RESTART_GAP) {
  const row =
    times.length && now - times[times.length - 1] <= gap
      ? [...times, now]
      : [now];
  return row.length >= RESTART_PRESSES
    ? { times: [], fire: true }
    : { times: row, fire: false };
}
