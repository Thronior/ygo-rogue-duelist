// Answers the relic site's weight calculators (relics.ygo-rogue.pages.dev, user Dec 24): after the player agrees there,
// the site's hidden relic-bridge.html (same origin as this tab) asks on a BroadcastChannel, and this tab replies with
// the run the calculators need. Nothing leaves the device and nothing runs until a request arrives.
export const RELIC_SITE_CHANNEL = "ygo-rogue-relic-site";

// The fields of the current run the calculators read (tools/relic-site/shop_odds.py _run), or null with no run.
export function runForRelicSite(state) {
  const run = state?.run;
  if (!run || run.character == null) return null;
  return {
    character: run.character,
    variant: run.variant || 0,
    category: run.bias || "",
    owned: [...new Set(run.artifacts || [])],
    deck: (run.selected || []).map((i) => run.pool[i]).filter(Boolean),
    round: run.round || 0,
    coins: run.gold || 0,
    rerolls: run.shop_visit_rerolls || 0,
  };
}

// getState: returns the latest backend state. Replies only to the bridge's "run-request" message.
export function installRelicSiteBridge(getState) {
  if (typeof BroadcastChannel !== "function") return;
  const channel = new BroadcastChannel(RELIC_SITE_CHANNEL);
  channel.onmessage = (event) => {
    if (event.data?.type !== "run-request") return;
    channel.postMessage({
      type: "run",
      request: event.data.request,
      run: runForRelicSite(getState()),
    });
  };
}
