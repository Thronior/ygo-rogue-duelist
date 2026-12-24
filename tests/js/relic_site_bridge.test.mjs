// The relic site's "Use my game run" (user, Dec 24): the game tab replies on its BroadcastChannel with the run fields the
// weight calculators read, only to a "run-request", and with no run as null.
import { describe, expect, it } from "vitest";
import {
  RELIC_SITE_CHANNEL,
  installRelicSiteBridge,
  runForRelicSite,
} from "../../android/web/src/relics/relic-site-bridge.js";

const RUN = {
  character: 3,
  variant: 1,
  bias: "Dragon",
  artifacts: ["harpie_nest", "harpie_nest", "card_picker"],
  pool: [111, 222, 333],
  selected: [0, 2],
  round: 4,
  gold: 120,
  shop_visit_rerolls: 2,
};

describe("relic site bridge", () => {
  it("sends the calculators' fields of the current run", () => {
    expect(runForRelicSite({ run: RUN })).toEqual({
      character: 3,
      variant: 1,
      category: "Dragon",
      owned: ["harpie_nest", "card_picker"],
      deck: [111, 333],
      round: 4,
      coins: 120,
      rerolls: 2,
    });
    expect(runForRelicSite({ run: null })).toBe(null);
  });

  it("answers a run request on the channel, and nothing else", async () => {
    let state = { run: RUN };
    installRelicSiteBridge(() => state);
    const site = new BroadcastChannel(RELIC_SITE_CHANNEL);
    const replies = [];
    site.onmessage = (event) => replies.push(event.data);
    site.postMessage({ type: "something-else" });
    site.postMessage({ type: "run-request", request: "a" });
    await new Promise((done) => setTimeout(done, 50));
    state = {};
    site.postMessage({ type: "run-request", request: "b" });
    await new Promise((done) => setTimeout(done, 50));
    site.close();
    expect(replies.map((r) => [r.request, r.run?.character ?? null])).toEqual([
      ["a", 3],
      ["b", null],
    ]);
  });
});
