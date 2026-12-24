// 50K player survey (user, 2026-12-09), closed on 2026-12-13 with v0.2.60 for its results reveal (user, 2026-12-12: "a
// higher or lower minigame based on the results of this survey for the next update as a part of the reveal of who won
// what"). Its form was replaced by the 150K + Christmas poll (survey-150k.js, user 2026-12-24); what stays here is the
// results card in the bell's patch notes window, which offers the Higher or Lower minigame and the results
// (survey-50k-results.js, loaded only when opened), and the bell's dot until they have been opened once.
// The answers stay in the stats Worker's "survey-50k" object (SURVEY_50K_CLOSED=true), read with the --50k tools.
import { read, write } from "./survey-common.js";

// dialogFn: mobile.js's window opener. contentRef: the game content. modal: the shared #modal <dialog>.
// bound: listeners attached. hooks.music(id|null) plays a track over the menu theme while the results are open.
let dialogFn = null,
  contentRef = null,
  modal = null,
  bound = false,
  hooks = {};
// The results reveal: seen once the results or the minigame were opened; the best minigame score.
const REVEAL_SEEN = "ygo-survey-50k-results-seen",
  GAME = "ygo-survey-50k-game";
// mobile.js calls this on every main menu; only the first call binds anything.
export function initSurvey50k(dialog, content, { music } = {}) {
  dialogFn = dialog;
  contentRef = content;
  if (music) hooks.music = music;
  if (!bound) {
    bound = true;
    modal = document.querySelector("#modal");
    modal?.addEventListener("click", onClick);
    modal?.addEventListener("close", onClose);
  }
  syncSurveyBell50k();
}
// A small red dot on the main menu's bell until the results were opened once (user, 2026-12-15: the results are only in
// the bell's patch notes window, no popup). A class on the button (.has-survey::after): nothing runs per frame.
export function syncSurveyBell50k() {
  document
    .querySelector?.(".title .patch-notes-button")
    ?.classList.toggle("has-survey", !!contentRef && !read(REVEAL_SEEN));
}
// When the results window closes: drops its styling and stops its music.
function onClose() {
  if (!modal.classList.contains("hol-modal")) return;
  modal.classList.remove("hol-modal");
  hooks.music?.(null);
  if (modal.querySelector(".hol-reveal")) markRevealSeen();
}
// The results card's two buttons (data-survey="hol-game" and "hol-results").
function onClick(e) {
  const button = e.target.closest?.("[data-survey]");
  if (!button || !modal.contains(button)) return;
  const action = button.dataset.survey;
  if (action === "hol-game" || action === "hol-results")
    openResults(action === "hol-game" ? "game" : "results");
}

const gameResult = () => read(GAME);
function markRevealSeen() {
  write(REVEAL_SEEN, 1);
  syncSurveyBell50k();
}
// The card in the bell window: play Higher or Lower, or go straight to the results.
export function surveyBanner50k() {
  if (!contentRef) return "";
  const best = gameResult();
  return `<div class="survey-banner"><div><h3>50K player survey results</h3><p>${best ? `Your Higher or Lower score: ${best.right}` : "See who won what, then test yourself in a game of Higher or Lower."}</p></div><div class="survey-banner-actions"><button data-survey="hol-results">See results</button><button class="primary" data-survey="hol-game">${best ? "Play again" : "Results minigame"}</button></div></div>`;
}
let loading = null;
function load() {
  return (loading ??= import("./survey-50k-results.js").catch((err) => {
    loading = null;
    throw err;
  }));
}
// What survey-50k-results.js needs from the game.
function context() {
  return {
    dialog: dialogFn,
    content: contentRef,
    modal,
    hooks,
    gameResult,
    markSeen: () => {
      if (!read(REVEAL_SEEN)) markRevealSeen();
    },
    // Only a better score replaces the saved one.
    saveGame: (v) => {
      const old = gameResult();
      if (!old || v.right >= old.right) write(GAME, v);
    },
  };
}
function openResults(what) {
  markRevealSeen();
  load()
    .then((m) => m.openSurveyResults50k(what, context()))
    .catch((err) => console.error(err));
}
