import assert from "node:assert/strict";
(async () => {
  const root = new URL("./web/", import.meta.url).href;
  const { promptContext } = await import(root + "prompt-context.js");
  assert.equal(promptContext({ phase: 4 }), "Main Phase 1");
  assert.match(
    promptContext({ phase: 8 }, { hint_timing: 0x1000 }),
    /Attack declaration/,
  );
  assert.match(promptContext({ phase: 8, inDamageStep: true }), /Damage Step/);
  assert.match(
    promptContext({ phase: 8 }, { hint_timing: 0x4000 }),
    /Damage calculation/,
  );
  assert.match(
    promptContext({
      activeChain: [{ code: 1, link: 2 }],
      name: () => "Castle Walls",
    }),
    /Castle Walls · Link 2/,
  );
  const { MobileDuel, M } = await import(root + "duel.js");
  const e = new MobileDuel([]);
  Object.assign(e, {
    data: {},
    activeChain: [],
    visuals: [],
    events: [],
    lastSummoned: [],
    logs: [],
    pendingSummons: [],
    peak: { turns: 0 },
    lp: [8000, 8000],
    revealedHands: [{}, {}],
  });
  e.name = (c) => "Card " + c;
  e.query = () => [];
  for (const m of [
    { type: M.CHAINING, code: 1, controller: 0, chain_size: 1 },
    { type: M.CHAINING, code: 2, controller: 1, chain_size: 2 },
    { type: M.CHAIN_SOLVING, chain_size: 2 },
    { type: M.CHAIN_SOLVED, chain_size: 2 },
    { type: M.CHAIN_SOLVING, chain_size: 1 },
    { type: M.CHAIN_SOLVED, chain_size: 1 },
    { type: M.CHAIN_END },
  ])
    e.onMessage(m);
  assert.deepEqual(
    e.visuals.filter((c) => c.kind === "chain").map((c) => [c.stage, c.link]),
    [
      ["activate", 1],
      ["activate", 2],
      ["resolve", 2],
      ["resolve", 1],
    ],
  );
  console.log("PASS prompt context and core-driven chain order 1,2 → 2,1");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
