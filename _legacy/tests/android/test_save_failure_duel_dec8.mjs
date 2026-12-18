// A failed save never stops a duel (Windows app, 2026-12-08: "Selection could not resolve: Local save timed out", then a
// freeze). mobile.js respond() applies the answer in Python (command 'response'); persist() then wrote the device copy
// and its rejection skipped scheduleAI, so the CPU never moved. Now a save failure during a duel shows the "Could not
// save" warning once per duel, the duel goes on, and the next save tries again. A rules error from Python still shows
// "Selection could not resolve".
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const source = fs.readFileSync(
  new URL("./web/mobile.js", import.meta.url),
  "utf8",
);
const line = (start) => {
  const i = source.indexOf(start);
  assert.ok(i >= 0, "missing in mobile.js: " + start);
  return source.slice(i, source.indexOf("\n", i));
};
const block = (start) => {
  const i = source.indexOf(start);
  assert.ok(i >= 0, "missing in mobile.js: " + start);
  const rest = source.slice(i),
    end = rest.search(/\r?\n\r?\n/);
  return end < 0 ? rest : rest.slice(0, end);
};
const code = [
  line("const SAVE_FAILED="),
  line("const DUEL_SAVE_ACTIONS="),
  line("function duelSaveFailed("),
  line("async function persist("),
  line("const SLOT_COMMANDS="),
  line("let slotCommands="),
  line("function command("),
  block("async function executeCommand("),
  block("async function respond("),
].join("\n");

function duel() {
  const files = { "run.json": '{"turn":1}', "profile.json": '{"wins":3}' };
  const ctx = {
    JSON,
    Error,
    Promise,
    Set,
    Object,
    console: { warn() {} },
    toasts: [],
    scheduled: 0,
    rendered: 0,
    writes: [],
    failNext: 0,
    pyError: null,
    files,
    // python-host.js: saves() is every save file as JSON text, run() answers a command.
    py: {
      async saves() {
        return JSON.stringify(files);
      },
      async run() {
        if (ctx.pyError) throw Error(ctx.pyError);
        files["run.json"] = JSON.stringify({ turn: ++ctx.turn });
        return JSON.stringify({ result: null });
      },
    },
    turn: 1,
    state: { run: { duel: { id: "duel-1" } }, profile: {} },
    lesson: null,
    sandbox: null,
    tagUI: null,
    screen: "duel",
    duelEnding: false,
    // The Windows launcher's bridge: a store that times out (rejects) or reports a failed write.
    window: { ShadowNative: {} },
    ShadowNative: {
      store: async (data) => {
        if (ctx.failNext > 0) {
          ctx.failNext--;
          throw Error("Local save timed out");
        }
        ctx.writes.push(data);
        return true;
      },
    },
    modSave: { active: () => false },
    storageWatch: { check() {} },
    storeWithRoom() {},
    localStorage: {},
    noteLocalSave() {},
    uploadAllowed: () => false,
    deviceBackup: { queue() {}, saveNow() {} },
    runPlayId: () => null,
    pendingRunSeconds: () => 0,
    clearRunSeconds() {},
    applyCommandUpdate: (s) => s,
    syncRandomCards: async () => false,
    fetchRandomCards() {},
    drawInBackground() {},
    warmLocalizedCards() {},
    announceSleeves() {},
    noteModCommand() {},
    loadActiveFavourites() {},
    noteDeviceSyncChange() {},
    recordStat() {},
    resetDraftFilters() {},
    recordCpuResult() {},
    recordRunResult() {},
    inspectionPaused: () => false,
    refusedYujo: () => false,
    freeTurnLimit() {},
    clearTimeout() {},
    removeActions() {},
    clearAnsweredPrompt() {},
    ensureFusionCue() {},
    encode: (x) => x,
    phaseCheckpoint: () => null,
    isCardWin: () => false,
    engineErrorText: (e) => (e instanceof Error ? e.message : String(e)),
    playDuelCues: async () => {},
    waitForInspection: async () => {},
    completeDuel: async () => {},
    renderDuel() {
      ctx.rendered++;
    },
    scheduleAI() {
      ctx.scheduled++;
    },
    toast(text) {
      ctx.toasts.push(String(text));
    },
    engine: {
      pending: { player: 1 },
      respond: () => ({ turn: 1, phase: 1, player: 1, finished: null }),
    },
    snapshot: { turn: 1, phase: 1, player: 1 },
  };
  vm.createContext(ctx);
  vm.runInContext(
    `let lastPersistedData=null,commandQueue=Promise.resolve(),busy=false,manualChainTimer=0,manualChainPrompt=null,heldChainPrompt=null,stagedChoice=null,promptHidden=false,tributeDefaultPrompt=null,chainOverride=false,pickSet=new Set(),placeSet=[];
${code}
globalThis.api={respond,command,persist,last:()=>lastPersistedData};`,
    ctx,
  );
  return ctx;
}
const SAVE = /^Could not save the game on this device/;

// The store times out mid-duel: the CPU still gets its turn, the warning shows once, no "Selection could not resolve".
{
  const ctx = duel();
  ctx.failNext = 2;
  await ctx.api.respond({ type: 1, index: 0 });
  assert.equal(
    ctx.scheduled,
    1,
    "the CPU is scheduled even though the save failed",
  );
  assert.equal(ctx.rendered, 1);
  assert.equal(ctx.toasts.length, 1);
  assert.match(ctx.toasts[0], SAVE);
  assert.equal(
    ctx.api.last(),
    null,
    "nothing counts as saved, so the next save tries again",
  );
  await ctx.api.respond({ type: 1, index: 0 });
  assert.equal(ctx.scheduled, 2);
  assert.equal(ctx.toasts.length, 1, "the warning shows once per duel");
  // The store works again: the latest state is written and nothing more is shown.
  await ctx.api.respond({ type: 1, index: 0 });
  assert.equal(ctx.scheduled, 3);
  assert.equal(ctx.writes.length, 1);
  assert.equal(
    JSON.parse(JSON.parse(ctx.writes[0])["run.json"]).turn,
    4,
    "the retry writes the newest state",
  );
  assert.equal(ctx.api.last(), ctx.writes[0]);
  assert.equal(ctx.toasts.length, 1);
  // A new duel warns again if its saves fail.
  ctx.state.run.duel.id = "duel-2";
  ctx.failNext = 1;
  await ctx.api.respond({ type: 1, index: 0 });
  assert.equal(ctx.toasts.length, 2);
  assert.match(ctx.toasts[1], SAVE);
  assert.equal(ctx.scheduled, 4);
}
// The pause checkpoint and the duel's finish are duel saves too: a failure warns, it does not throw.
{
  const ctx = duel();
  ctx.failNext = 2;
  await ctx.api.command("duel-checkpoint");
  await ctx.api.command("finish", { winner: 0, lp: 8000 });
  assert.equal(ctx.toasts.length, 1);
  assert.match(ctx.toasts[0], SAVE);
}
// A save outside a duel still reports its failure to the caller, as before.
{
  const ctx = duel();
  ctx.failNext = 1;
  await assert.rejects(
    () => ctx.api.command("settings", {}),
    /Local save timed out/,
  );
}
// A rules error from Python is still "Selection could not resolve", and nothing is scheduled.
{
  const ctx = duel();
  ctx.pyError = "ValueError: invalid response";
  await ctx.api.respond({ type: 1, index: 0 });
  assert.equal(ctx.toasts.length, 1);
  assert.match(
    ctx.toasts[0],
    /^Selection could not resolve: ValueError: invalid response/,
  );
  assert.equal(ctx.scheduled, 0);
  assert.equal(ctx.rendered, 1);
}
console.log(
  "PASS save failure duel dec8: a failed save mid-duel warns once per duel, the CPU still moves, the next save retries; rules errors unchanged",
);
