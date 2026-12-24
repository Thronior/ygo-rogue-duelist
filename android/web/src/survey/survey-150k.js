// 150K player + Christmas popularity poll (user, 2026-12-24: "replace the in-game 50K player survey with a 150K player +
// Christmas Popularity poll"). The 50K survey's flow with everything added since: loadouts, curses, sleeves and packs join
// the character, relic, opponent and online mode picks, and the free-text wish becomes a "Christmas wish shadow relic":
// a name, a positive and a negative effect, and a card picture from the game's cards. I look through the relics and add up
// to 20 of them to the game.
// Answers go to POST /v1/survey-150k on the stats Worker, which keeps them in their own Durable Object ("survey-150k"),
// read with the --150k tools (tools/survey_report.py, survey_live.py, survey_site.py, export_survey.mjs).
// It opens once on the main menu, after the new version's patch notes, and stays at the top of the bell's patch notes
// window until it is sent. Every step can be skipped. Only what the player picks is sent: a random response ID, the
// optional country, the answers as English names and the wish relic. The game never sends its language, version, device
// or save. Answers wait in localStorage until the server takes them. While mods that change the game are on, the poll
// waits (its lists would hold the mods' cards and relics).
// Low-end phones: one grid in the DOM at a time, lazy images, a tap only touches two tiles, and the card picker shows at
// most CARD_RESULTS cards at once.
import { currentLanguage, t as translate, foldSearch } from "../core/i18n.js";
import { servers } from "../core/servers.js";
import { assetURL } from "../core/startup-assets.js";
import { relicImage } from "../cosmetics/ui-art.js";
import { allSleeves, sleeveImage, sleeveName } from "../cosmetics/sleeves.js";
import { curseIconFile } from "../packs/experience-ui.js";
import { loadoutList } from "../campaign/loadouts.js";
import { COLLECTOR_MENU_CARD } from "../collector/collector-roster.js";
import {
  esc,
  read,
  write,
  COUNTRIES,
  regionNames,
  countryName,
  responseId,
} from "./survey-common.js";

// Sent with every answer row so the Worker keeps this poll apart from the earlier surveys.
export const SURVEY_ID = "150k-2026";
// localStorage keys (save data, keep the names). SEEN: the intro was shown. DRAFT: { step, answers, country, relic } of
// an unfinished poll. OUTBOX: the finished row waiting for the server. DONE: the poll was completed on this device.
const SEEN = "ygo-survey-150k-seen",
  DRAFT = "ygo-survey-150k-draft",
  OUTBOX = "ygo-survey-150k-outbox",
  DONE = "ygo-survey-150k-done";
// Set true in the release that closes the poll (with the stats Worker's SURVEY_150K_CLOSED): no popup, no bell card, no
// bell dot. Local QA can preview either state with globalThis.YGO_SURVEY_150K_CLOSED (true or false).
const SURVEY_150K_CLOSED = false;
// A popup that lost its turn to another window tries again this long after that window closes (notices wait ~300 ms).
const RETRY_AFTER_CLOSE_MS = 450;
// Longest wish relic name and effect texts (characters); the stats Worker keeps the same limits (survey.mjs).
const NAME_MAX = 80,
  EFFECT_MAX = 1000;
// Cards the card picker shows at once (the rest are a search away).
const CARD_RESULTS = 60;
// The wish relic's fields: state.relic key -> input class.
const RELIC_FIELDS = {
  name: "poll-relic-name",
  positive: "poll-relic-positive",
  negative: "poll-relic-negative",
};
// Local QA (tools/serve_qa.py) points this at its own CSV recorder. Releases send to the stats Worker.
const endpoint = () =>
  globalThis.YGO_SURVEY_150K_ENDPOINT || servers.stats + "/v1/survey-150k";

// dialogFn: mobile.js's window opener. contentRef: the game content the lists are built from. modal: the shared #modal
// <dialog>. state: the poll in progress. bound: listeners attached. sending: an upload is running.
let dialogFn = null,
  contentRef = null,
  modal = null,
  state = null,
  bound = false,
  sending = false,
  unmoddedFn = null;
// mobile.js calls this on every main menu; only the first call binds anything.
// `unmodded()` (mod-loader.js resultsAllowed) is false while mods that change the game are on.
export function initSurvey150k(dialog, content, { unmodded } = {}) {
  dialogFn = dialog;
  contentRef = content;
  if (unmodded) unmoddedFn = unmodded;
  if (!bound) {
    bound = true;
    modal = document.querySelector("#modal");
    modal?.addEventListener("click", onClick);
    modal?.addEventListener("input", onInput);
    modal?.addEventListener("close", onClose);
    void flush();
  }
  syncPollBell();
}
const surveyDone = () => !!read(DONE);
// True unless the mods check says game-changing mods are on (a failing check counts as no mods).
const unmodded = () => {
  try {
    return unmoddedFn ? unmoddedFn() !== false : true;
  } catch {
    return true;
  }
};
const closed = () =>
  (globalThis.YGO_SURVEY_150K_CLOSED ?? SURVEY_150K_CLOSED) === true;
// Offered to this player: open, not sent from this device, the content loaded and no game-changing mods on.
export const surveyOpen150k = () =>
  !closed() && !surveyDone() && !!contentRef && unmodded();
// The bell's red dot while the poll is offered (.has-poll::after, the 50K survey's dot): set on each main menu and when
// the poll is sent, so nothing runs per frame.
function syncPollBell() {
  document
    .querySelector?.(".title .patch-notes-button")
    ?.classList.toggle("has-poll", surveyOpen150k());
}
// HTML of the poll card at the top of the bell window until the poll is sent, or "" when it is not offered.
export function surveyBanner150k() {
  if (!surveyOpen150k()) return "";
  const started = read(DRAFT)?.step > 1;
  return `<div class="survey-banner poll-banner"><div><h3>150K player Christmas poll</h3><p>Vote for your favourites and design a Christmas wish shadow relic.</p></div><button class="primary" data-survey="start150k">${started ? "Continue poll" : "Take the poll now"}</button></div>`;
}
// Once per player, on the main menu when nothing else is open. It counts as seen only when the player closes it, says
// "No thank you" or starts it. It waits for the new version's notes to close, and if another window takes its place, it
// comes back when that window closes, or at the next start.
// retryCanShow: the last canShow() check mobile.js gave, kept so onClose can try again when another window closes.
let retryCanShow = null;
// Patch notes are showing: remember canShow so the poll opens after they (and anything queued behind them) close.
export function queueSurvey150k(canShow) {
  retryCanShow = canShow;
}
// Opens the intro once per player when canShow() allows it. Returns true if it opened.
export function maybeShowSurvey150k(canShow) {
  retryCanShow = canShow;
  if (!dialogFn || read(SEEN) || !surveyOpen150k() || !canShow()) return false;
  open(0);
  return true;
}
// When the poll window closes: marks the poll seen, drops its styling, and retries a pending popup.
function onClose() {
  if (closed() || !modal.querySelector(".survey-150k")) {
    if (retryCanShow && !read(SEEN) && !surveyDone()) retryLater();
    return;
  }
  modal.classList.remove("survey-modal");
  if (modal.querySelector(".survey-intro")) write(SEEN, 1);
}
// Lets any window queued behind the one that closed open first (notices wait ~300 ms), then tries again.
function retryLater() {
  setTimeout(() => {
    if (retryCanShow && !modal.open) maybeShowSurvey150k(retryCanShow);
  }, RETRY_AFTER_CLOSE_MS);
}

// ---- The questions ----
// Each grid is built from the shipped content, so new characters, relics, curses, sleeves and packs join on their own.
// asked: cache of the question list for one (content, language).
let asked = null;
// Drops empty entries and gives repeated names a number ("Dark Magician (2)"), so every stored answer names one item.
function uniqueNames(list) {
  const seen = new Map();
  return list.filter(Boolean).map((item) => {
    const count = (seen.get(item.name) || 0) + 1;
    seen.set(item.name, count);
    return count > 1 ? { ...item, name: `${item.name} (${count})` } : item;
  });
}
// name -> how many items carry it.
function countNames(list) {
  const count = new Map();
  for (const item of list)
    count.set(item.name, (count.get(item.name) || 0) + 1);
  return count;
}
// A pack sold in two regions under one name says which one it is ("Labyrinth of Nightmare (JP)").
function packName(pack, count) {
  return count.get(pack.name) > 1 && pack.region
    ? `${pack.name} (${pack.region})`
    : pack.name;
}
// Drops empty entries and repeated names (the first one stays).
function firstOfEachName(list) {
  const seen = new Set();
  return list.filter(
    (item) => item && !seen.has(item.name) && seen.add(item.name),
  );
}
// The grid questions, in order: { id, q, items: [{ key, name, src, face?, sub? }], search?, wide?, tall? }. The ids and
// the English item names are what the Worker stores, so keep them.
function questions() {
  const lang = currentLanguage();
  if (asked?.content === contentRef && asked.lang === lang) return asked.list;
  const content = contentRef,
    characters = content.characters,
    fused = new Set(content.fusedRelics || []),
    retired = new Set(content.retiredArtifacts || []);
  // A character's tile: index as key, name and sprite.
  const person = (index) =>
    characters[index] && {
      key: String(index),
      name: characters[index].name,
      src: `assets/${characters[index].sprite}`,
      face: true,
    };
  const playable = firstOfEachName(content.playable.map(person));
  // Every loadout of every playable character (main, alternate and any extra), named "Character: Loadout".
  const loadouts = content.playable.flatMap((index) =>
    loadoutList(characters[index]).map((loadout) => ({
      key: `${index}:${loadout.variant}`,
      name: `${characters[index].name}: ${loadout.name}`,
      src: `assets/${characters[index].sprite}`,
      face: true,
      title: characters[index].name,
      sub: loadout.name,
    })),
  );
  // Opponents: every character with its own CPU deck, boss decks or a tier, minus the Fallen Collectors and Copycats.
  const collectors = new Set(content.ultimateCollectors || []);
  const ids = [
    ...new Set(
      [
        ...Object.keys(content.cpuDecks || {}),
        ...Object.keys(content.bossDeckNames || {}),
        ...characters.map((character, index) =>
          "tier" in character ? String(index) : null,
        ),
      ]
        .filter(Boolean)
        .map(Number),
    ),
  ];
  const opponents = firstOfEachName(
    ids
      .filter((index) => !collectors.has(index) && !characters[index]?.copycat)
      .sort((a, b) => a - b)
      .map(person),
  );
  // Names sort by what the player reads (i18n translates the tiles' text on screen).
  const shown = new Map(),
    label = (name) =>
      shown.get(name) ??
      shown.set(name, String(translate(name) || name)).get(name),
    byName = (a, b) => label(a.name).localeCompare(label(b.name), lang);
  const relic = (key) => ({
    key,
    name: content.artifacts[key][0],
    src: relicImage(content.artifactInfo[key]?.art),
  });
  const keys = Object.keys(content.artifacts).filter(
    (key) => !retired.has(key) && content.artifactInfo[key],
  );
  const relicsWhere = (test) => keys.filter(test).map(relic).sort(byName);
  const normal = relicsWhere(
    (key) => !key.startsWith("cursed_") && !fused.has(key),
  );
  const shadow = relicsWhere((key) => key.startsWith("cursed_"));
  const fusedList = relicsWhere((key) => fused.has(key));
  const curses = Object.entries(content.curses || {})
    .map(([key, [name]]) => ({ key, name, src: curseIconFile(key) }))
    .sort(byName);
  const sleeves = uniqueNames(
    allSleeves(content).map((key) => ({
      key: String(key),
      name: sleeveName(content, key),
      src: sleeveImage(content, key),
      tall: true,
    })),
  );
  const packList = content.packs || [];
  const packCount = countNames(packList);
  const packs = uniqueNames(
    packList.map((pack) => ({
      key: pack.id,
      name: packName(pack, packCount),
      src: `assets/packs/${pack.id}.jpg`,
      tall: true,
    })),
  );
  const modes = [
    ["tag", "Tag Duels", 81332143],
    ["draft", "Draft Duels", 3549275],
    ["draft2v2", "Draft Duels (2v2)", 3549275],
    ["collector", COLLECTOR_MENU_CARD[0], COLLECTOR_MENU_CARD[1]],
  ].map(([key, name, art]) => ({ key, name, src: `assets/menu/${art}.jpg` }));
  const list = [
    {
      id: "fav_character",
      q: "Who is your favourite character to play as?",
      items: playable,
    },
    {
      id: "least_character",
      q: "Who is your least favourite character to play as?",
      items: playable,
    },
    {
      id: "fav_loadout",
      q: "What is your favourite loadout?",
      items: loadouts,
      search: true,
    },
    {
      id: "fav_relic",
      q: "What is your favourite normal relic?",
      items: normal,
      search: true,
    },
    {
      id: "fav_shadow_relic",
      q: "What is your favourite shadow relic?",
      items: shadow,
      search: true,
    },
    {
      id: "fav_fused_relic",
      q: "What is your favourite fused relic?",
      items: fusedList,
      search: true,
    },
    {
      id: "fav_curse",
      q: "What is your favourite curse?",
      items: curses,
      search: true,
    },
    {
      id: "fav_opponent",
      q: "Who is your favourite opponent?",
      items: opponents,
      search: true,
    },
    {
      id: "least_opponent",
      q: "Who is your least favourite opponent?",
      items: opponents,
      search: true,
    },
    {
      id: "fav_online_mode",
      q: "What is your favourite online game mode?",
      items: modes,
      wide: true,
    },
    {
      id: "fav_sleeve",
      q: "What is your favourite card sleeve?",
      items: sleeves,
      search: true,
    },
    {
      id: "fav_pack",
      q: "What is your favourite booster pack?",
      items: packs,
      search: true,
    },
  ];
  asked = { content, lang, list };
  return list;
}
// The thanks screen shows how the previous poll ended (user, 2026-12-24: shown after a player finishes the new poll).
const PREVIOUS_RESULTS_IMAGE = "assets/survey/survey-50k-results.webp";
const PREVIOUS_RESULTS_TEXT =
  "Meanwhile, here's how the previous poll (the 50K player survey) ended:";
// Steps: 0 intro, 1 country, 2.. the grids, then the wish relic and the thanks.
const FIRST_GRID = 2;
const gridCount = () => questions().length;
const wishStep = () => FIRST_GRID + gridCount();
const thanksStep = () => wishStep() + 1;
const questionTotal = () => gridCount() + 1;

// Opens at `step`. Step 0 (the intro) starts fresh; any other step resumes the saved draft if there is one, so the
// bell's button continues an unfinished poll where it stopped.
function open(step) {
  if (step) write(SEEN, 1);
  const saved = read(DRAFT);
  state =
    step === 0 || !saved
      ? { step, answers: {}, country: "", relic: {} }
      : saved;
  state.relic ??= {};
  render();
}
function save() {
  write(DRAFT, state);
}
// Back / Skip / Next buttons. nextOn false disables Next until an answer is chosen.
function footer({
  back = true,
  skip = true,
  next = "Next",
  nextOn = true,
} = {}) {
  return `<div class="survey-actions">${back ? '<button data-survey="back">Back</button>' : "<span></span>"}<span class="survey-spacer"></span>${skip ? '<button data-survey="skip">Skip</button>' : ""}<button class="primary" data-survey="next" ${nextOn ? "" : "disabled"}>${next}</button></div>`;
}
const counter = (number) =>
  `<p class="survey-count">Question ${number} of ${questionTotal()}</p>`;
// One grid tile; `sub` is a second line (a loadout's name under its character).
const tile = (item, picked) =>
  `<button class="survey-tile ${item.face ? "face" : ""} ${item.tall ? "tall" : ""} ${item.key === picked ? "picked" : ""}" data-survey="pick" data-key="${esc(item.key)}" aria-pressed="${item.key === picked}"><img loading="lazy" decoding="async" src="${esc(item.src)}" alt=""><span>${esc(item.title || item.name)}${item.sub ? `<small>${esc(item.sub)}</small>` : ""}</span></button>`;

// ---- The card picker of the wish relic ----
// The game's cards (no Tokens), with a folded name for search: built once per content.
let cardIndex = null;
function cards() {
  if (cardIndex?.content === contentRef) return cardIndex.list;
  const list = (contentRef.cards || [])
    .filter((card) => card?.id && card.name && !/Token/.test(card.type || ""))
    .map((card) => ({
      id: card.id,
      name: card.name,
      folded: foldSearch(card.name),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  cardIndex = { content: contentRef, list };
  return list;
}
// A card's small picture (assets/cards-thumb), falling back to the full picture when there is no thumbnail.
const cardThumb = (id) => assetURL(`assets/cards-thumb/${id}.jpg`);
const cardFull = (id) => assetURL(`assets/cards/${id}.jpg`);
// The picker's tiles for a search: the first CARD_RESULTS cards whose name holds every typed word.
function cardTiles(query) {
  const words = foldSearch(query.trim()).split(/\s+/).filter(Boolean),
    found = cards().filter((card) =>
      words.every((word) => card.folded.includes(word)),
    ),
    picked = state.relic.card;
  const tiles = found
    .slice(0, CARD_RESULTS)
    .map(
      (card) =>
        `<button class="survey-tile tall poll-card ${String(card.id) === String(picked) ? "picked" : ""}" data-survey="card" data-card="${card.id}" aria-pressed="${String(card.id) === String(picked)}"><img loading="lazy" decoding="async" src="${esc(cardThumb(card.id))}" data-full="${esc(cardFull(card.id))}" alt=""><span>${esc(card.name)}</span></button>`,
    )
    .join("");
  const note = !found.length
    ? '<p class="muted poll-card-note">No card matches.</p>'
    : found.length > CARD_RESULTS
      ? `<p class="muted poll-card-note">Showing ${CARD_RESULTS} of ${found.length} cards. Type a card name to find more.</p>`
      : "";
  return note + `<div class="survey-grid poll-card-grid">${tiles}</div>`;
}
// The chosen card above the picker, or a hint when none is chosen yet.
function chosenCard() {
  const { card, cardName } = state.relic;
  return card
    ? `<div class="poll-chosen"><img src="${esc(cardThumb(card))}" data-full="${esc(cardFull(card))}" alt=""><span>${esc(cardName)}</span></div>`
    : '<p class="muted poll-chosen">No card picked yet.</p>';
}
// The wish relic step: the explanation, the three text fields and the card picker.
function wishMarkup() {
  return `<div class="survey survey-150k poll-wish">${counter(questionTotal())}<h3>Christmas wish shadow relic</h3><p>Design your own shadow relic: give it a name, a positive effect and a negative effect, then pick a card picture for it. Be as creative or rule-breaking as you like!</p><p class="muted">I'll look through every relic you send in and add up to 20 of them to the main game.</p><label class="poll-field"><b>Relic name</b><input class="survey-search ${RELIC_FIELDS.name}" maxlength="${NAME_MAX}" placeholder="Name your shadow relic"></label><label class="poll-field"><b>Positive effect</b><textarea class="survey-wish ${RELIC_FIELDS.positive}" maxlength="${EFFECT_MAX}" rows="3" placeholder="What does it do for you?"></textarea></label><label class="poll-field"><b>Negative effect</b><textarea class="survey-wish ${RELIC_FIELDS.negative}" maxlength="${EFFECT_MAX}" rows="3" placeholder="What does it cost you?"></textarea></label><div class="poll-field"><b>Card picture</b><div class="poll-chosen-slot">${chosenCard()}</div><input class="survey-search poll-card-search" type="search" placeholder="Search for a card" aria-label="Search for a card"><div class="poll-card-results">${cardTiles("")}</div></div>${footer({ next: "Send", nextOn: true })}</div>`;
}

// Draws the current step into the shared window.
function render() {
  const step = state.step;
  let title = "150K player Christmas poll",
    body = "";
  if (step === 0) {
    title = "150K players and Merry Christmas!";
    body = `<div class="survey survey-150k survey-intro"><p>To celebrate 150K total players and Christmas, I'm running a new popularity poll! Tell me your favourite characters, loadouts, opponents, relics, curses, sleeves and packs.</p><p>At the end, you can design your own Christmas wish shadow relic. I'll add up to 20 of the relics players send in to the main game.</p><div class="survey-actions"><span class="survey-spacer"></span><button data-do="close">No thank you</button><button class="primary" data-survey="begin150k">Take the poll now</button></div></div>`;
  } else if (step === 1) {
    const lang = currentLanguage(),
      names = regionNames(lang),
      list = COUNTRIES.map((code) => ({
        code,
        name: names?.of(code) || code,
      })).sort((a, b) => a.name.localeCompare(b.name, lang));
    body = `<div class="survey survey-150k"><p class="survey-count">Before we start</p><h3>Where are you from?</h3><p class="muted">Optional. You can skip this, like every question.</p><select class="survey-country" data-no-i18n aria-label="Where are you from?"><option value="">—</option>${list.map((country) => `<option value="${country.code}" ${country.code === state.country ? "selected" : ""}>${esc(country.name)}</option>`).join("")}</select>${footer({ back: false, nextOn: !!state.country })}</div>`;
  } else if (step < wishStep()) {
    const question = questions()[step - FIRST_GRID],
      picked = state.answers[question.id]?.key;
    body = `<div class="survey survey-150k">${counter(step - 1)}<h3>${esc(question.q)}</h3>${question.search ? '<input class="survey-search survey-grid-search" type="search" placeholder="Search" aria-label="Search">' : ""}<div class="survey-grid ${question.wide ? "wide" : ""}">${question.items.map((item) => tile(item, picked)).join("")}</div>${footer({ nextOn: !!picked })}</div>`;
  } else if (step === wishStep()) {
    body = wishMarkup();
  } else {
    body = `<div class="survey survey-150k survey-thanks"><h3>Thank you for taking the poll! Merry Christmas!</h3><p>I'll share what everyone picked once the poll closes, and the shadow relics I pick will come to the game in a future update.</p><p>${PREVIOUS_RESULTS_TEXT}</p><img class="poll-results-image" src="${PREVIOUS_RESULTS_IMAGE}" alt="Previous poll results: 50K Player Survey" decoding="async"><div class="survey-actions"><span class="survey-spacer"></span><button class="primary" data-do="close">Close</button></div></div>`;
  }
  dialogFn(title, body, step !== thanksStep());
  modal?.classList.add("survey-modal");
  // Set as values, not markup, so the translator never rewrites what the player wrote.
  for (const [key, cls] of Object.entries(RELIC_FIELDS)) {
    const field = modal?.querySelector("." + cls);
    if (field) field.value = state.relic[key] || "";
  }
  if (step === wishStep()) bindThumbFallback();
}
// Moves to another step and scrolls the poll back to its top.
function go(step) {
  state.step = step;
  save();
  render();
  modal?.querySelector(".survey")?.scrollIntoView?.({ block: "start" });
}
// A missing thumbnail falls back to the full card picture (cards-thumb does not hold every card).
function thumbFallback(e) {
  const img = e.target;
  if (img?.dataset?.full && img.src !== img.dataset.full)
    img.src = img.dataset.full;
}
// Keeps the country, the grid search, the card search and the wish relic's text in step with the fields.
function onInput(e) {
  if (!modal.querySelector(".survey-150k")) return;
  const target = e.target;
  if (target.matches?.(".survey-country")) {
    state.country = target.value;
    modal.querySelector('[data-survey="next"]').disabled = !target.value;
    save();
  } else if (target.matches?.(".survey-grid-search")) {
    const query = foldSearch(target.value.trim());
    for (const tile of modal.querySelectorAll(".survey-tile"))
      tile.hidden = !!query && !foldSearch(tile.textContent).includes(query);
  } else if (target.matches?.(".poll-card-search")) {
    modal.querySelector(".poll-card-results").innerHTML = cardTiles(
      target.value,
    );
    bindThumbFallback();
  } else {
    // Kept in the draft as it is typed, so Continue poll restores it.
    const key = Object.keys(RELIC_FIELDS).find((field) =>
      target.matches?.("." + RELIC_FIELDS[field]),
    );
    if (!key) return;
    state.relic[key] = target.value.slice(
      0,
      key === "name" ? NAME_MAX : EFFECT_MAX,
    );
    save();
  }
}
// Error events do not bubble, so the picker's images get the fallback each time they are drawn.
function bindThumbFallback() {
  for (const img of modal.querySelectorAll(".poll-wish img[data-full]"))
    img.addEventListener("error", thumbFallback, { once: true });
}
// One delegated handler for every data-survey button and tile.
function onClick(e) {
  const button = e.target.closest?.("[data-survey]");
  if (!button || !modal.contains(button)) return;
  const action = button.dataset.survey;
  // The banner's "Take the poll now" / "Continue poll" button.
  if (action === "start150k") {
    open(1);
    return;
  }
  if (!modal.querySelector(".survey-150k")) return;
  // The intro's "Take the poll now": a fresh poll from question 1.
  if (action === "begin150k") {
    write(SEEN, 1);
    state = { step: 1, answers: {}, country: "", relic: {} };
    go(1);
    return;
  }
  if (!state) return;
  const step = state.step;
  if (action === "pick") pickTile(button, step);
  else if (action === "card") pickCard(button);
  else if (action === "back") go(Math.max(1, step - 1));
  // Skip clears this step's answer; on the wish relic it sends the poll without one.
  else if (action === "skip") {
    if (step === 1) state.country = "";
    else if (step < wishStep())
      delete state.answers[questions()[step - FIRST_GRID].id];
    if (step === wishStep()) {
      state.relic = {};
      submit();
    } else go(step + 1);
  }
  // Next: the wish relic step sends the poll.
  else if (action === "next") {
    if (step === wishStep()) submit();
    else go(step + 1);
  }
}
// A grid tile becomes the answer (one per question) and Next is enabled.
function pickTile(button, step) {
  const question = questions()[step - FIRST_GRID],
    item = question?.items.find((entry) => entry.key === button.dataset.key);
  if (!item) return;
  markPicked(button);
  state.answers[question.id] = { key: item.key, name: item.name };
  modal.querySelector('[data-survey="next"]').disabled = false;
  save();
}
// A card in the picker becomes the wish relic's picture.
function pickCard(button) {
  const card = cards().find(
    (entry) => String(entry.id) === button.dataset.card,
  );
  if (!card) return;
  markPicked(button);
  state.relic.card = card.id;
  state.relic.cardName = card.name;
  modal.querySelector(".poll-chosen-slot").innerHTML = chosenCard();
  bindThumbFallback();
  save();
}
// Moves the "picked" look from the old tile to this one (only two tiles change).
function markPicked(button) {
  const old = modal.querySelector(".survey-tile.picked");
  if (old && old !== button) {
    old.classList.remove("picked");
    old.setAttribute("aria-pressed", "false");
  }
  button.classList.add("picked");
  button.setAttribute("aria-pressed", "true");
}
// One row per player: the answers (English names, "" for skipped questions) and the wish relic replace the draft in
// the outbox, which waits until the server confirms it.
function submit() {
  const relic = state.relic || {},
    text = (value, limit) =>
      String(value || "")
        .trim()
        .slice(0, limit);
  const row = {
    survey: SURVEY_ID,
    id: responseId(),
    country: state.country || "",
    countryName: state.country ? countryName(state.country) : "",
    answers: Object.fromEntries(
      questions().map((question) => [
        question.id,
        state.answers[question.id]?.name || "",
      ]),
    ),
    relic_name: text(relic.name, NAME_MAX),
    relic_positive: text(relic.positive, EFFECT_MAX),
    relic_negative: text(relic.negative, EFFECT_MAX),
    relic_card: relic.card ? String(relic.card) : "",
    relic_card_name: relic.card ? text(relic.cardName, NAME_MAX) : "",
  };
  write(OUTBOX, row);
  write(DONE, 1);
  write(DRAFT, null);
  syncPollBell();
  state.step = thanksStep();
  render();
  void flush();
}
// Sends the outbox row. It is dropped once the server accepted it or refused it for good (400, 409, 410); any other
// failure keeps it for the next start.
async function flush() {
  const row = read(OUTBOX);
  if (!row || sending) return;
  sending = true;
  try {
    const response = await fetch(endpoint(), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(row),
    });
    if (response.ok || [400, 409, 410].includes(response.status))
      write(OUTBOX, null);
  } catch {
  } finally {
    sending = false;
  }
}
