/* Relic site bridge (user Dec 24): answers only the relic site, asks this origin's game tabs for their run on the
   BroadcastChannel src/relics/relic-site-bridge.js listens on, and posts back the first run that answers. */
(() => {
  "use strict";
  const CHANNEL = "ygo-rogue-relic-site";
  const WAIT_MS = 1200; // background tabs answer late; a missing game tab just ends the wait
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const allowed = (origin) =>
    origin === "https://relics.ygo-rogue.pages.dev" ||
    (local && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));

  window.addEventListener("message", (event) => {
    if (!allowed(event.origin) || event.data?.type !== "relic-site-run") return;
    const request = String(event.data.request || "");
    const channel = new BroadcastChannel(CHANNEL);
    let tabs = 0,
      run = null;
    const finish = () => {
      channel.close();
      event.source.postMessage(
        { type: "relic-site-run", request, run, tabs },
        event.origin,
      );
    };
    const timer = setTimeout(finish, WAIT_MS);
    channel.onmessage = (reply) => {
      if (reply.data?.type !== "run" || reply.data.request !== request) return;
      tabs += 1;
      if (!run && reply.data.run) {
        run = reply.data.run;
        clearTimeout(timer);
        finish();
      }
    };
    channel.postMessage({ type: "run-request", request });
  });
})();
