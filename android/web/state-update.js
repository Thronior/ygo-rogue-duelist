// Pure helpers that fold backend command replies into the client state. Imported by mobile.js and tag-session.js
// (tests: tools/test_state_update.mjs, tools/test_phase_resume.mjs).
// Small command replies must preserve unrelated data and screen-owned state.
// Merges one backend command reply into the screen state. A "partial" reply carries only run/settings patches or a
// duel response to queue (so unrelated state is kept); device-sync replies replace profile and achievements only;
// Tag actions ("tag-...") leave the current state unchanged; anything else
// is the full new state.
export function applyCommandUpdate(state, result, action) {
  if (result.partial) {
    if (result.runPatch) state = { ...state, run: { ...state.run, ...result.runPatch } };
    if (result.settings) state = { ...state, settings: result.settings };
    if (result.duelResponse !== undefined && state.run?.mobile_duel)
      state.run.mobile_duel.responses.push(result.duelResponse);
    return state;
  }
  if (action.startsWith('device-sync-'))
    return { ...state, profile: result.profile, achievements: result.achievements };
  return action.startsWith('tag-') ? state : result;
}
// True when the duel moved to another turn or phase between two snapshots. mobile.js and tag-session.js send it as
// the "checkpoint" flag with a duel response; the backend only writes the run save to disk when it is true.
export const phaseCheckpoint = (before, after) => before.turn !== after.turn || before.phase !== after.phase;
