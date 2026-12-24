// "Use my game run" for both weight calculators (user, Dec 24). After the player agrees in a dialog, a hidden frame of
// the game's relic-bridge.html (android/web/public) asks the game tabs open in this browser for their current run
// (android/web/src/relics/relic-site-bridge.js). Nothing is looked at before the player agrees, nothing is stored, and
// the run never leaves the device. Loaded by index.html and cards.html.
(() => {
  "use strict";
  const LIVE_GAME = "https://ygo-rogue.pages.dev";
  const ANSWER_MS = 5000; // the frame's load plus the bridge's own wait for the game tabs
  // A local test can point at a local game build: ?game=http://127.0.0.1:<port> (only when the site itself is local).
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const asked = new URLSearchParams(location.search).get("game");
  const GAME =
    local && asked && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(asked)
      ? asked
      : LIVE_GAME;

  const CONSENT = `<form method="dialog">
    <h3>Use your game run?</h3>
    <p>This page will look for <b>Rogue Duelist</b> open in another tab of this browser on this device and read your
    current run: duelist, loadout, Deck, relics, shop category, Duel number, coins and shop rerolls. It fills in the
    calculator with them.</p>
    <p>Nothing is sent anywhere or saved, and no other tabs or sites are read. You are asked every time.</p>
    <div class="actions"><button value="yes" class="go">Allow</button><button value="no">Cancel</button></div>
  </form>`;

  // Resolves true only when the player presses Allow (a button press, not the dialog's close event, which a page in
  // the background may not fire). Escape or Cancel answers no.
  function consent() {
    const dialog = document.createElement("dialog");
    dialog.className = "consent";
    dialog.innerHTML = CONSENT;
    document.body.append(dialog);
    return new Promise((done) => {
      const answer = (yes) => {
        dialog.close();
        dialog.remove();
        done(yes);
      };
      dialog.onclick = (event) => {
        const button = event.target.closest("button");
        if (button) {
          event.preventDefault();
          answer(button.value === "yes");
        }
      };
      dialog.oncancel = (event) => {
        event.preventDefault();
        answer(false);
      };
      dialog.showModal();
    });
  }

  function readRun() {
    const request = Math.random().toString(36).slice(2);
    const frame = document.createElement("iframe");
    frame.hidden = true;
    frame.src = `${GAME}/relic-bridge.html`;
    return new Promise((done, fail) => {
      const end = (error, run) => {
        clearTimeout(timer);
        window.removeEventListener("message", onReply);
        frame.remove();
        error ? fail(new Error(error)) : done(run);
      };
      const onReply = (event) => {
        if (event.origin !== GAME || event.data?.type !== "relic-site-run")
          return;
        if (event.data.request !== request) return;
        if (event.data.run) end(null, event.data.run);
        else
          end(
            event.data.tabs
              ? "The game is open but has no run going. Start or continue a run, then try again."
              : `No game tab found. Open ${LIVE_GAME} in another tab of this browser and continue your run, then try again.`,
          );
      };
      const timer = setTimeout(
        () => end("The game did not answer. Is it open in this browser?"),
        ANSWER_MS,
      );
      window.addEventListener("message", onReply);
      frame.onload = () =>
        frame.contentWindow.postMessage(
          { type: "relic-site-run", request },
          GAME,
        );
      document.body.append(frame);
    });
  }

  // Wires a page's "Use my game run" button: asks first, reads the run (see relic-site-bridge.js runForRelicSite) and
  // hands it to fill(run), which fills the page's fields and returns a short summary for the status line.
  window.useGameRun = (button, status, fill) => {
    button.onclick = async () => {
      if (!(await consent())) return;
      button.disabled = true;
      status.textContent = "Looking for the game…";
      try {
        status.textContent = fill(await readRun());
      } catch (error) {
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    };
  };
})();
