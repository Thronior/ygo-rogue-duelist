// 50K player survey (user, 2026-12-09: "add a 50k player survey ... make it the same as the 10k one but with an
// updated list for everything ... collect the replies separately, not in the same replies file as the old survey").
// The 10K survey's form (closed 2026-11-27; its results were removed on 2026-12-11) with its own ID, storage keys and
// Worker route: answers go to POST /v1/survey-50k, which keeps them in their own Durable Object ("survey-50k", next to
// the 10K "survey-v1"), exported on their own by tools/export_survey.mjs --survey 50k.
// It opens once on the main menu, after the new version's patch notes, and stays in the bell's patch notes window until
// it is sent. Every step can be skipped. Only what the player picks is sent: a random response ID (so a retry never
// counts twice), the optional country and the answers, as English names. The game never sends its language, version,
// device or save. Answers wait in localStorage until the server takes them.
// Every list is built from the shipped content, so it always has the current characters, opponents and relics. While
// mods that change the game are on, the survey waits (its lists would hold the mods' cards and relics).
// Grids stay cheap on low-end phones: one grid in the DOM at a time, lazy images, and a tap only touches two tiles.
// Imported by mobile.js (main menu and bell window) and patch-notes.js. The receiving side is multiplayer/global-stats/survey.mjs.
import { currentLanguage, t as translate, foldSearch } from './i18n.js';
import { servers } from './servers.js';
import { relicImage } from './ui-art.js';
import { COLLECTOR_MENU_CARD } from './collector-roster.js';
// Sent with every answer row so the Worker keeps this survey apart from the 10K one.
export const SURVEY_ID = '50k-2026';
// localStorage keys (save data, keep the names). SEEN: the intro was shown. DRAFT: { step, answers, country, wish } of an unfinished
// survey. OUTBOX: the finished row waiting for the server to confirm. DONE: the survey was completed on this device.
const SEEN = 'ygo-survey-50k-seen',
  DRAFT = 'ygo-survey-50k-draft',
  OUTBOX = 'ygo-survey-50k-outbox',
  DONE = 'ygo-survey-50k-done';
// A popup that lost its turn to another window tries again this long after that window closes (notices wait ~300 ms).
const RETRY_AFTER_CLOSE_MS = 450;
const esc = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// JSON read and write on localStorage; a blocked or broken entry reads as null, and writing null removes the key.
const read = key => {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null');
  } catch {
    return null;
  }
};
const write = (key, value) => {
  try {
    value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};
// Local QA (tools/serve_qa.py) points this at its own CSV recorder. Releases send to the stats Worker.
const endpoint = () => globalThis.YGO_SURVEY_ENDPOINT || servers.stats + '/v1/survey-50k';
// ISO 3166-1 alpha-2; names come from the browser in the player's language (Intl.DisplayNames).
const COUNTRIES =
  'AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR XK KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW'.split(
    ' '
  );
// Intl.DisplayNames for country names in the given language, or null where the browser lacks it.
const regionNames = lang => {
  try {
    return new Intl.DisplayNames([lang], { type: 'region' });
  } catch {
    return null;
  }
};
// A region code's name in this language (Intl.DisplayNames), or the code itself.
const countryName = (code, lang = 'en') => {
  try {
    return regionNames(lang)?.of(code) || code;
  } catch {
    return code;
  }
};

// dialogFn: mobile.js's window opener. contentRef: the game content the lists are built from. modal: the shared #modal <dialog>.
// state: the survey in progress { step, answers, country, wish }. bound: listeners attached. sending: an upload is running.
let dialogFn = null,
  contentRef = null,
  modal = null,
  state = null,
  bound = false,
  sending = false;
// mobile.js calls this on every main menu; only the first call binds anything.
// `unmodded()` (mod-loader.js resultsAllowed) is false while mods that change the game are on.
export function initSurvey50k(dialog, content, { unmodded: unmoddedCheck } = {}) {
  dialogFn = dialog;
  contentRef = content;
  if (unmoddedCheck) unmoddedFn = unmoddedCheck;
  if (!bound) {
    bound = true;
    modal = document.querySelector('#modal');
    modal?.addEventListener('click', onClick);
    modal?.addEventListener('input', onInput);
    modal?.addEventListener('close', onClose);
    void flush();
  }
  syncSurveyBell50k();
}
// True once the survey was completed on this device.
export const surveyDone = () => !!read(DONE);
let unmoddedFn = null;
// True unless the mods check says game-changing mods are on (a failing check counts as no mods).
const unmodded = () => {
  try {
    return unmoddedFn ? unmoddedFn() !== false : true;
  } catch {
    return true;
  }
};
// Set true in the release that closes the survey (with the stats Worker's SURVEY_50K_CLOSED): no popup, no bell card,
// no bell dot. Local QA can preview that with globalThis.YGO_SURVEY_50K_CLOSED.
const SURVEY_50K_CLOSED = false;
const closed = () => SURVEY_50K_CLOSED || globalThis.YGO_SURVEY_50K_CLOSED === true;
// Offered to this player: open, not sent from this device, the content loaded and no game-changing mods on.
export const surveyOpen50k = () => !closed() && !surveyDone() && !!contentRef && unmodded();
// A small red dot on the main menu's bell while the survey is offered (user, 2026-12-10: "Just put a little notification
// circle on the bell if the survey wasn't taken yet"). A class on the button (mobile.css .has-survey::after), set on each
// main menu (initSurvey50k) and when the survey is sent: nothing runs per frame.
export function syncSurveyBell50k() {
  document.querySelector?.('.title .patch-notes-button')?.classList.toggle('has-survey', surveyOpen50k());
}
// HTML of the survey card at the top of the bell window until the survey is sent, or "" when it is not offered.
export function surveyBanner50k() {
  if (!surveyOpen50k()) return '';
  const started = read(DRAFT)?.step > 1;
  return `<div class="survey-banner"><div><h3>50K player survey</h3><p>Tell me your favourite characters, opponents and relics, and what to add next.</p></div><button class="primary" data-survey="start50k">${started ? 'Continue survey' : 'Take survey now'}</button></div>`;
}
// Once per player, on the main menu when nothing else is open. It counts as seen only when the player closes it, says
// "No thank you" or starts it (user, 2026-11-24: "make sure it doesn't disappear because of the new update patch
// notes"). It waits for the new version's notes to close, and if another window (the notes, a notice queued behind
// them) takes its place, it comes back when that window closes, or at the next start.
// retryCanShow: the last canShow() check mobile.js gave, kept so onClose can try again when another window closes.
let retryCanShow = null;
// Patch notes are showing: remember canShow so the survey opens after they (and anything queued behind them) close.
export function queueSurvey50k(canShow) {
  retryCanShow = canShow;
}
// Opens the intro once per player when canShow() allows it. Returns true if it opened.
export function maybeShowSurvey50k(canShow) {
  retryCanShow = canShow;
  if (!dialogFn || read(SEEN) || !surveyOpen50k() || !canShow()) return false;
  open(0);
  return true;
}
// When the survey window closes: marks the survey seen, drops its styling, and retries a pending popup.
function onClose() {
  if (modal.querySelector('.survey-50k')) {
    modal.classList.remove('survey-modal');
    if (modal.querySelector('.survey-intro')) write(SEEN, 1);
  }
  // Let any window queued behind the one that closed open first (notices wait ~300 ms), then try again.
  if (retryCanShow && !read(SEEN) && !surveyDone())
    setTimeout(() => {
      if (retryCanShow && !modal.open) maybeShowSurvey50k(retryCanShow);
    }, RETRY_AFTER_CLOSE_MS);
}

// The questions. Each grid is built from the shipped content, so new characters and relics join on their own.
// asked: cache of the question list for one (content, language).
let asked = null;
// The eight grid questions, in order: { id, q, items: [{ key, name, src }], search?, wide? }. The ids and the English item
// names are what the Worker stores, so keep them. Items: playable characters; opponents (anyone with a CPU deck, boss deck or tier,
// except Ultimate Collector duelists and Copycats); normal, shadow and fused relics (not retired ones); the four online modes.
function questions() {
  const lang = currentLanguage();
  if (asked?.content === contentRef && asked.lang === lang) return asked.list;
  const content = contentRef,
    characters = content.characters,
    fused = new Set(content.fusedRelics || []),
    retired = new Set(content.retiredArtifacts || []);
  // Drops empty entries and repeated names (the first one stays).
  const uniq = list => {
    const seen = new Set();
    return list.filter(item => item && !seen.has(item.name) && seen.add(item.name));
  };
  // A character's tile: index as key, name and sprite.
  const person = index =>
    characters[index] && {
      key: String(index),
      name: characters[index].name,
      src: `assets/${characters[index].sprite}`,
      face: true
    };
  const playable = uniq(content.playable.map(person));
  // Opponents: every character with its own CPU deck, boss decks or a tier, minus the Fallen Collectors (player decks).
  const collectors = new Set(content.ultimateCollectors || []);
  const ids = [
    ...new Set(
      [
        ...Object.keys(content.cpuDecks || {}),
        ...Object.keys(content.bossDeckNames || {}),
        ...characters.map((character, index) => ('tier' in character ? String(index) : null))
      ]
        .filter(Boolean)
        .map(Number)
    )
  ];
  const opponents = uniq(
    ids
      .filter(index => !collectors.has(index) && !characters[index]?.copycat)
      .sort((a, b) => a - b)
      .map(person)
  );
  // A relic's tile: key, name and picture.
  const relic = key => ({
    key,
    name: content.artifacts[key][0],
    src: relicImage(content.artifactInfo[key]?.art)
  });
  const keys = Object.keys(content.artifacts).filter(key => !retired.has(key) && content.artifactInfo[key]);
  // Relics sort by the name the player reads (i18n translates the tiles' text on screen).
  const shown = new Map(),
    label = name => shown.get(name) ?? shown.set(name, String(translate(name) || name)).get(name),
    byName = (a, b) => label(a.name).localeCompare(label(b.name), lang);
  const normal = keys
    .filter(key => !key.startsWith('cursed_') && !fused.has(key))
    .map(relic)
    .sort(byName);
  const shadow = keys
    .filter(key => key.startsWith('cursed_'))
    .map(relic)
    .sort(byName);
  const fusedList = keys
    .filter(key => fused.has(key))
    .map(relic)
    .sort(byName);
  const modes = [
    ['tag', 'Tag Duels', 81332143],
    ['draft', 'Draft Duels', 3549275],
    ['draft2v2', 'Draft Duels (2v2)', 3549275],
    ['collector', 'Ultimate Collector', COLLECTOR_MENU_CARD[1]]
  ].map(([key, name, art]) => ({ key, name, src: `assets/menu/${art}.jpg` }));
  const list = [
    { id: 'fav_character', q: 'Who is your favourite character to play as?', items: playable },
    { id: 'least_character', q: 'Who is your least favourite character to play as?', items: playable },
    { id: 'fav_relic', q: 'What is your favourite normal relic?', items: normal, search: true },
    { id: 'fav_shadow_relic', q: 'What is your favourite shadow relic?', items: shadow, search: true },
    { id: 'fav_fused_relic', q: 'What is your favourite fused relic?', items: fusedList, search: true },
    { id: 'fav_opponent', q: 'Who is your favourite opponent?', items: opponents, search: true },
    { id: 'least_opponent', q: 'Who is your least favourite opponent?', items: opponents, search: true },
    { id: 'fav_online_mode', q: 'What is your favourite online game mode?', items: modes, wide: true }
  ];
  asked = { content, lang, list };
  return list;
}
// Steps: 0 intro, 1 country, 2..9 the eight grids, 10 the wish box, 11 thanks.
// LAST_GRID: step of the last grid question. WISH: step of the free-text box. THANKS: final step (no close button).
const LAST_GRID = 9,
  WISH = 10,
  THANKS = 11;
// Opens at `step`. Step 0 (the intro) starts fresh; any other step resumes the saved draft if there is one, so the
// bell's button continues an unfinished survey where it stopped.
function open(step) {
  if (step) write(SEEN, 1);
  const saved = read(DRAFT);
  state = step === 0 || !saved ? { step, answers: {}, country: '' } : saved;
  render();
}
// Stores the current state as the draft.
function save() {
  write(DRAFT, state);
}
// Back / Skip / Next buttons (data-survey="back", "skip", "next"). nextOn false disables Next until an answer is chosen.
function footer({ back = true, skip = true, next = 'Next', nextOn = true } = {}) {
  return `<div class="survey-actions">${back ? '<button data-survey="back">Back</button>' : '<span></span>'}<span class="survey-spacer"></span>${skip ? '<button data-survey="skip">Skip</button>' : ''}<button class="primary" data-survey="next" ${nextOn ? '' : 'disabled'}>${next}</button></div>`;
}
const counter = number => `<p class="survey-count">Question ${number} of 9</p>`;
// The first question asks "Where are you from?", not "Which country": the list has regions such as Hong Kong and
// Taiwan, and the wording should take no stance on any of them (Discord, 2026-11-25; user). Answers are unchanged.
// Draws the current step into the shared window.
function render() {
  const step = state.step;
  let title = '50K player survey',
    body = '';
  if (step === 0) {
    title = '50K players!';
    body = `<div class="survey survey-50k survey-intro"><p>To celebrate 50K total players, I'm running a new player survey to find out what your favourite and least favourite characters, opponents and relics are now, and what I can still implement to make the game better.</p><div class="survey-actions"><span class="survey-spacer"></span><button data-do="close">No thank you</button><button class="primary" data-survey="begin">Take survey now</button></div></div>`;
  } else if (step === 1) {
    const lang = currentLanguage(),
      names = regionNames(lang),
      list = COUNTRIES.map(code => ({ code, name: names?.of(code) || code })).sort((a, b) =>
        a.name.localeCompare(b.name, lang)
      );
    body = `<div class="survey survey-50k"><p class="survey-count">Before we start</p><h3>Where are you from?</h3><p class="muted">Optional. You can skip this, like every question.</p><select class="survey-country" data-no-i18n aria-label="Where are you from?"><option value="">—</option>${list.map(country => `<option value="${country.code}" ${country.code === state.country ? 'selected' : ''}>${esc(country.name)}</option>`).join('')}</select>${footer({ back: false, nextOn: !!state.country })}</div>`;
  } else if (step <= LAST_GRID) {
    const question = questions()[step - 2],
      picked = state.answers[question.id]?.key;
    body = `<div class="survey survey-50k">${counter(step - 1)}<h3>${esc(question.q)}</h3>${question.search ? '<input class="survey-search" type="search" placeholder="Search" aria-label="Search">' : ''}<div class="survey-grid ${question.wide ? 'wide' : ''}">${question.items.map(item => `<button class="survey-tile ${item.face ? 'face' : ''} ${item.key === picked ? 'picked' : ''}" data-survey="pick" data-key="${esc(item.key)}" aria-pressed="${item.key === picked}"><img loading="lazy" decoding="async" src="${esc(item.src)}" alt=""><span>${esc(item.name)}</span></button>`).join('')}</div>${footer({ nextOn: !!picked })}</div>`;
  } else if (step === WISH) {
    body = `<div class="survey survey-50k">${counter(9)}<h3>What would you like to see added to the game?</h3><p class="muted">GX and later cards will come in a sequel, which I&#39;ll make once this game reaches version 1.0. The sequel will keep all the cards from this game and add lots of new characters, game modes and more.</p><textarea class="survey-wish" maxlength="1000" rows="6" placeholder="Your ideas"></textarea>${footer({ next: 'Send', nextOn: true })}</div>`;
  } else {
    body = `<div class="survey survey-50k survey-thanks"><h3>Thank you for taking the survey!</h3><p>I'll share what everyone picked once the survey closes.</p><div class="survey-actions"><span class="survey-spacer"></span><button class="primary" data-do="close">Close</button></div></div>`;
  }
  dialogFn(title, body, step !== THANKS);
  modal?.classList.add('survey-modal');
  // Set as a value, not markup, so the translator never rewrites what the player wrote.
  const wish = modal?.querySelector('.survey-wish');
  if (wish) wish.value = state.wish || '';
}
// Moves to another step and scrolls the survey back to its top.
function go(step) {
  state.step = step;
  save();
  render();
  modal?.querySelector('.survey')?.scrollIntoView?.({ block: 'start' });
}
// Keeps the country, the search filter and the wish text in step with the fields.
function onInput(e) {
  const target = e.target;
  if (target.matches?.('.survey-country')) {
    state.country = target.value;
    modal.querySelector('[data-survey="next"]').disabled = !target.value;
    save();
  } else if (target.matches?.('.survey-search')) {
    const query = foldSearch(target.value.trim());
    for (const tile of modal.querySelectorAll('.survey-tile'))
      tile.hidden = !!query && !foldSearch(tile.textContent).includes(query);
  }
  // Kept in the draft as it is typed (itch Dec 10, Xer7: the window closed while typing), so Continue survey restores it.
  // 1000 characters at most, the box's maxlength.
  else if (target.matches?.('.survey-wish')) {
    state.wish = target.value.slice(0, 1000);
    save();
  }
}
// One delegated handler for every data-survey button and grid tile (data-survey="pick" with data-key).
function onClick(e) {
  const button = e.target.closest?.('[data-survey]');
  if (!button || !modal.contains(button)) return;
  const action = button.dataset.survey;
  // The banner's "Take survey now" / "Continue survey" button.
  if (action === 'start50k') {
    open(1);
    return;
  }
  if (!modal.querySelector('.survey-50k')) return;
  // The intro's "Take survey now": a fresh survey from question 1.
  if (action === 'begin') {
    write(SEEN, 1);
    state = { step: 1, answers: {}, country: '' };
    go(1);
    return;
  }
  if (!state) return;
  const step = state.step;
  // A grid tile: it becomes the answer (one per question) and Next is enabled.
  if (action === 'pick') {
    const question = questions()[step - 2],
      item = question?.items.find(entry => entry.key === button.dataset.key);
    if (!item) return;
    const old = modal.querySelector('.survey-tile.picked');
    if (old && old !== button) {
      old.classList.remove('picked');
      old.setAttribute('aria-pressed', 'false');
    }
    button.classList.add('picked');
    button.setAttribute('aria-pressed', 'true');
    state.answers[question.id] = { key: item.key, name: item.name };
    modal.querySelector('[data-survey="next"]').disabled = false;
    save();
    return;
  }
  if (action === 'back') {
    go(Math.max(1, step - 1));
    return;
  }
  // Skip clears this step's answer; on the last step it sends the survey.
  if (action === 'skip') {
    if (step === 1) state.country = '';
    else if (step <= LAST_GRID) delete state.answers[questions()[step - 2].id];
    else if (step === WISH) state.wish = '';
    if (step === WISH) {
      submit();
      return;
    }
    go(step + 1);
    return;
  }
  // Next: the last step (the wish box) sends the survey.
  if (action === 'next') {
    if (step === WISH) {
      state.wish = (modal.querySelector('.survey-wish')?.value || '').slice(0, 1000);
      submit();
      return;
    }
    go(step + 1);
  }
}
// One row per player: the answers (names in English, "" for skipped questions) replace the draft in the outbox, which
// waits until the server confirms it.
function submit() {
  const answers = Object.fromEntries(
    questions().map(question => [question.id, state.answers[question.id]?.name || ''])
  );
  const row = {
    survey: SURVEY_ID,
    id: crypto.randomUUID?.() || String(Date.now()) + Math.random().toString(16).slice(2),
    country: state.country || '',
    countryName: state.country ? countryName(state.country) : '',
    answers,
    wish: (state.wish || '').trim().slice(0, 1000)
  };
  write(OUTBOX, row);
  write(DONE, 1);
  write(DRAFT, null);
  syncSurveyBell50k();
  state.step = THANKS;
  render();
  void flush();
}
// Sends the outbox row. It is dropped once the server accepted it or refused it for good (400, 409, 410);
// any other failure keeps it for the next start.
async function flush() {
  const row = read(OUTBOX);
  if (!row || sending) return;
  sending = true;
  try {
    const response = await fetch(endpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(row)
    });
    if (response.ok || [400, 409, 410].includes(response.status)) write(OUTBOX, null);
  } catch {
  } finally {
    sending = false;
  }
}
