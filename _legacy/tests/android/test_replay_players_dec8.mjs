// New replays say who played (user, 2026-12-08): 'pvp' with humans on both sides, else 'pve'.
import assert from "node:assert/strict";
globalThis.localStorage ??= {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};
const { startRecording } = await import("./web/replays.js");
const args = [[1], [1], 8000, 8000, 5, 1, [], [], "", 5, null, null];
for (const [seats, want] of [
  [undefined, "pve"],
  [[0], "pve"],
  [[0, 1], "pvp"],
]) {
  const e = { humanSeats: seats };
  startRecording(e, args);
  assert.equal(e.replayRecord.players, want);
  assert.equal(e.replayRecord.format, "ygo-replay");
}
console.log("PASS replays mark players pvp/pve");
