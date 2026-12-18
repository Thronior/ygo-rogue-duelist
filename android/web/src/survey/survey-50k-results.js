// 50K player survey results reveal (user, 2026-12-12: "work on a higher or lower minigame based on the results of this
// survey for the next update as a part of the reveal of who won what"). Loaded only when opened, from the popup or the
// bell card (survey-50k.js). Three screens share the one dialog:
//  1. The reveal popup: the results are in, thank you to 50K+ players; a big colourful [Results minigame] button and a
//     plain [Skip to results] one.
//  2. Higher or Lower over every question, in the user's order: favourite then least favourite character, the same for
//     opponents, favourite normal, shadow and fused relic, then where players are from. Each question shuffles every
//     answer that got a vote and shows two with different counts; the player picks the one with more votes. Right: both
//     counts show, the right one stays and the other side gets the next answer. One wrong pick (or every answer done)
//     ends the question: the next question's title and a Start button follow. A score tally image (run-card.js's copy /
//     download helpers) ends the game.
//  3. The results page: the 6 most asked-for things with my reply to each, then the full results like the 10K reveal.
// The numbers are a frozen snapshot (survey-50k-results.json from tools/survey_50k_results_snapshot.py); nothing is
// fetched from a server and nothing is sent. Low-end phones: one screen in the DOM at a time, lazy images, only
// transform/opacity animate, and the count-up touches one text node per frame for under a second.
import { t, currentLocale, currentLanguage } from "../core/i18n.js";
import { relicImage } from "../cosmetics/ui-art.js";
import { COLLECTOR_MENU_CARD } from "../collector/collector-roster.js";
import { copyRunCard, saveRunCard, displayFont } from "../campaign/run-card.js";
import { replayVersion } from "../generated/replay-version.js";
// juice.js plays at the game's volumes; it touches the page when loaded, so it loads with the first sound.
let juice = null;
const effectSound = (path, gain) => {
  (juice ??= import("../duel/juice.js"))
    .then((m) => m.effectSound(path, gain))
    .catch(() => {});
};

// The pack-opening track plays while these screens are open (mobile.js screenMusic, through hooks.music).
export const RESULTS_MUSIC = "packs";
// The questions of the minigame, in the user's order (user, 2026-12-12). `title` is also the row label on the score image.
export const ROUNDS = [
  {
    id: "fav_character",
    title: "Favourite character",
    ask: "Which character got more favourite votes?",
  },
  {
    id: "least_character",
    title: "Least favourite character",
    ask: "Which character got more least favourite votes?",
  },
  {
    id: "fav_opponent",
    title: "Favourite opponent",
    ask: "Which opponent got more favourite votes?",
  },
  {
    id: "least_opponent",
    title: "Least favourite opponent",
    ask: "Which opponent got more least favourite votes?",
  },
  {
    id: "fav_relic",
    title: "Favourite normal relic",
    ask: "Which relic got more favourite votes?",
  },
  {
    id: "fav_shadow_relic",
    title: "Favourite shadow relic",
    ask: "Which shadow relic got more favourite votes?",
  },
  {
    id: "fav_fused_relic",
    title: "Favourite fused relic",
    ask: "Which fused relic got more favourite votes?",
  },
  {
    id: "places",
    title: "Where players are from",
    ask: "Which place has more players?",
  },
];
// My reply to each of the 6 most asked-for things, keyed by the theme's English name (tools/survey_report.py
// WISH_THEMES). The user's own words (2026-12-12); translations in tools/i18n/add_dec12_survey_replies_terms.py.
export const REPLIES = {
  "GX, 5D's and later eras":
    "Once v1.0 of this game is finished, I'm planning to make a GX sequel, followed by another sequel covering 5D's and beyond.",
  "Archetype and card support":
    "I'm not planning to add any more cards to this game. Instead, I've given many archetypes extra support through relics. Archetypes that had no support in the DM era and only got it later will be playable in the sequel once this game is done, so look forward to that!",
  "More cards and packs":
    "Same as above: I'm not adding any more cards to this game, but you can look forward to the cards from later eras in the sequel.",
  "Balance, difficulty and luck":
    "I got a lot of feedback saying the game is either too hard or too easy. It definitely has a learning curve: players who come from roguelike deckbuilders tend to pick it up faster than competitive Yu-Gi-Oh! players, since this game plays very differently from regular Yu-Gi-Oh! Once you get used to its systems and learn how to prepare your deck for a run, it gets a lot easier, especially on the lower difficulties. I believe the balance is in a good spot right now, but if you disagree, please tell me on the Discord. I really appreciate all the feedback I get, and I try to reply to everyone there and talk through their feedback and suggestions to see whether they fit the game.",
  "More relics and relic ideas":
    "This game is nearing its final stages, and with almost 400 relics already in it, I'm not planning to add many more so the pool doesn't get diluted. That said, if I get an exceptionally good idea, especially for a new fused relic or shadow relic, I'm happy to add it, so please send yours on the Discord. The new mod support also makes adding relics very easy: if you want more, make your own or try someone else's mod. For now, the Discord is also the only place to find mods.",
  "More playable characters":
    "I'm absolutely not planning to add any more playable characters to this game. 36 is already a lot, and I'm still fine-tuning the balance of each one. That said, the Mod Maker and mod loader make it extremely easy to add your own character ideas to the game, so give them a try!",
};
// The first thing on the results page (user, 2026-12-12: "start the results page with a message thanking all the feedback
// support from the community and shaped this game into what it is today").
// The game's Discord invite, as on the main menu (user, 2026-12-12: "add a join the discord button to the top of the survey answers").
const DISCORD = "https://discord.gg/QD36Q3VG7F";
export const THANKS =
  "Thank you to the whole community for all the feedback and support. You shaped this game into what it is today.";

// ---- The minigame's rules, kept apart from the screens so tests can play it ----
// Every answer of a question that got at least one vote (places: those with 2+ players, user: "ignore countries with
// only 1 player"; the snapshot lists only those with counts).
export function roundEntries(data, id) {
  const rows =
    id === "places" ? data.places.top : data.questions[id]?.counts || [];
  return rows
    .filter(([, n]) => n >= 1)
    .map(([name, count]) => ({ name, count }));
}
export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// The partner for `kept`: the first answer waiting whose count differs (never two with the same number). An answer that
// ties stays in the queue for a later pair.
export function takeNext(queue, kept) {
  const i = queue.findIndex((e) => e.count !== kept.count);
  return i < 0 ? null : queue.splice(i, 1)[0];
}
// Never opens with Kaiba or Yugi (user, 2026-12-12: "make sure it doesn't start with kaiba or yugi in any of the
// categories"; "just kaiba and yami yugi since they have overwhelming amounts more in votes than others"): the first pair
// comes from everyone else; they still show up later in the question.
export const NOT_FIRST = new Set(["Seto Kaiba", "Yami Yugi"]);
function takeOpener(queue, kept) {
  const i = queue.findIndex(
    (e) => !NOT_FIRST.has(e.name) && (!kept || e.count !== kept.count),
  );
  return i < 0
    ? kept
      ? takeNext(queue, kept)
      : queue.shift() || null
    : queue.splice(i, 1)[0];
}
// Every right pick brings a new pair of 2, nothing stays (user, 2026-12-12: "rather than keeping the winner make it always
// show a new set of 2 to make it harder"). The pairs are drawn once from the shuffled answers; an answer left with only
// ties to face is not shown.
export function newRound(entries, rand = Math.random) {
  const queue = shuffle(entries, rand),
    pairs = [],
    a = takeOpener(queue, null),
    b = a ? takeOpener(queue, a) : null;
  if (b) pairs.push([a, b]);
  while (pairs.length && queue.length) {
    const x = queue.shift(),
      y = takeNext(queue, x);
    if (y) pairs.push([x, y]);
  }
  return {
    pairs,
    index: 0,
    sides: pairs[0] ? [...pairs[0]] : [null, null],
    right: 0,
    over: !pairs.length,
    missed: false,
  };
}
// The player picks side 0 or 1. Right when it got more votes. A wrong pick ends the question; `lost` is the answer picked.
export function guess(round, side) {
  const ok = round.sides[side].count > round.sides[1 - side].count;
  if (ok) round.right++;
  else {
    round.missed = true;
    round.over = true;
    round.lost = round.sides[side];
  }
  return ok;
}
// After a right pick: the next pair (null after the last one).
export function advance(round) {
  const next = round.pairs[++round.index];
  if (!next) {
    round.over = true;
    return null;
  }
  round.sides = [...next];
  return round.sides;
}
// The most right picks a question allows: one per pair.
export function maxRight(round) {
  return round?.pairs?.length || 0;
}

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const num = (n) => Number(n).toLocaleString(currentLocale?.() || undefined);
const pct = (n, total) => (total ? Math.round((n * 1000) / total) / 10 : 0);
const reduced = () =>
  !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

let data = null,
  ctx = null,
  game = null,
  run = 0,
  bound = false,
  css = null,
  map = null,
  shapes = null,
  regions = null;
const loadData = () =>
  data
    ? Promise.resolve(data)
    : fetch("survey-50k-results.json")
        .then((r) => {
          if (!r.ok) throw Error("Survey results missing");
          return r.json();
        })
        .then((d) => (data = d));
// The stylesheet loads with the module, never at boot.
function loadCss() {
  css ??= new Promise((resolve) => {
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "survey-50k-results.css";
    l.onload = l.onerror = resolve;
    document.head.append(l);
  });
  return css;
}
const loadMap = () =>
  (map ??= fetch("survey-map.json")
    .then((r) => {
      if (!r.ok) throw Error("Map missing");
      return r.json();
    })
    .catch((e) => {
      map = null;
      throw e;
    }));
// Each place's own outline for the places question and the score sheet (tools/survey_quiz_shapes.py: {code: [w, h, d]}),
// loaded only when one is needed. A place without one falls back to its shape on the world map.
const loadShapes = () =>
  (shapes ??= fetch("survey-50k-shapes.json")
    .then((r) => {
      if (!r.ok) throw Error("Shapes missing");
      return r.json();
    })
    .then((j) => j.shapes)
    .catch((e) => {
      shapes = null;
      throw e;
    }));
// An outline drawn on the score sheet, fitted inside the box and centred.
function drawShape(c, [w, h, d], x, y, bw, bh, color) {
  const s = Math.min(bw / w, bh / h);
  c.save();
  c.translate(x + (bw - w * s) / 2, y + (bh - h * s) / 2);
  c.scale(s, s);
  c.fillStyle = color;
  c.fill(new Path2D(d));
  c.restore();
}
// Timers of a screen that was replaced or closed never fire.
const later = (ms, fn) => {
  const id = run;
  setTimeout(() => {
    if (
      id === run &&
      ctx.modal.open &&
      ctx.modal.classList.contains("hol-modal")
    )
      fn();
  }, ms);
};

function regionName(code) {
  if (regions?.lang !== currentLanguage()) {
    let f = null;
    try {
      f = new Intl.DisplayNames([currentLanguage()], { type: "region" });
    } catch {}
    regions = { lang: currentLanguage(), f };
  }
  try {
    return regions.f?.of(code) || code;
  } catch {
    return code;
  }
}
// English answer name -> picture, the same ones the survey's tiles showed.
let art = null;
function picture(name) {
  if (!art) {
    art = new Map();
    const c = ctx.content;
    for (const ch of c.characters || [])
      if (ch?.sprite && !art.has(ch.name))
        art.set(ch.name, { src: `assets/${ch.sprite}`, face: true });
    for (const [k, row] of Object.entries(c.artifacts || {})) {
      const a = c.artifactInfo?.[k]?.art;
      if (a && !art.has(row[0])) art.set(row[0], { src: relicImage(a) });
    }
    for (const [name, code] of [
      ["Tag Duels", 81332143],
      ["Draft Duels (1v1)", 3549275],
      ["Draft Duels (2v2)", 3549275],
      ["Ultimate Collector", COLLECTOR_MENU_CARD[1]],
    ])
      art.set(name, { src: `assets/menu/${code}.jpg` });
  }
  return art.get(name) || { src: "" };
}
const img = (name, cls = "", eager = false) => {
  const p = picture(name);
  return p.src
    ? `<img class="${cls} ${p.face ? "face" : ""}" loading="${eager ? "eager" : "lazy"}" decoding="async" src="${esc(p.src)}" alt="">`
    : `<span class="${cls}"></span>`;
};

export async function openSurveyResults50k(what, context) {
  ctx = context;
  if (!bound) {
    bound = true;
    ctx.modal.addEventListener("click", onClick);
    ctx.modal.addEventListener("close", () => setStage(null));
  }
  await Promise.all([loadData(), loadCss()]);
  if (what === "reveal" && !ctx.canShow?.()) return false;
  ctx.hooks.music?.(RESULTS_MUSIC);
  if (what === "results") results();
  else if (what === "game") startGame();
  else reveal();
  return true;
}
function show(html, cls = "") {
  run++;
  ctx.dialog("", `<div class="hol ${cls}">${html}</div>`);
  ctx.modal.classList.remove("survey-modal", "patch-notes-modal");
  ctx.modal.classList.add("hol-modal");
  setStage(cls);
  ctx.modal.scrollTop = 0;
}
// Each screen names itself on the window (hol-at-…). The controller (gamepad.js) remembers its selection per window
// class and title, so a new screen starts on its main (.primary) button instead of the control nearest the old one.
let stage = null;
function setStage(name) {
  if (stage) ctx.modal.classList.remove(stage);
  stage = name ? "hol-at-" + name.replace(/^hol-stage-/, "") : null;
  if (stage) ctx.modal.classList.add(stage);
}

// ---- 1. The reveal popup ----
// Rays turn behind a big "50K" that pops in, sparks burst, then the thanks and the two buttons rise.
function reveal() {
  const sparks = Array.from(
    { length: 14 },
    (_, i) => `<i style="--a:${(i * 360) / 14}deg;--d:${(i % 4) * 0.07}s"></i>`,
  ).join("");
  show(
    `<div class="hol-reveal ${reduced() ? "still" : ""}"><div class="hol-burst" aria-hidden="true"><div class="hol-rays"></div><div class="hol-sparks">${sparks}</div><b class="hol-50k">50K</b></div><div class="hol-thanks"><p class="hol-kicker">50K player survey</p><h2>The results are in!</h2><p>Thank you to all 50K+ players!</p><p class="hol-answered">${esc(t(`${num(data.players)} players answered`))}</p><button class="primary hol-go" data-hol="game">Results minigame</button><button class="hol-plain" data-hol="results">Skip to results</button></div></div>`,
    "hol-stage-reveal",
  );
  effectSound("assets/sfx/rare-shimmer.wav", 0.8);
  later(reduced() ? 0 : 650, () =>
    effectSound("assets/sfx/perfect-chime.wav", 0.6),
  );
}

// ---- 2. Higher or Lower ----
function startGame() {
  game = { i: 0, results: [], total: 0 };
  intro();
}
// The title of the question to come, with a Start button.
function intro(after = "") {
  const r = ROUNDS[game.i],
    n = roundEntries(data, r.id).length;
  show(
    `<div class="hol-intro"><p class="hol-kicker">${esc(t(`Question ${game.i + 1} of ${ROUNDS.length}`))}</p><h2>${esc(r.title)}</h2><p>${esc(r.ask)}</p><p class="hol-muted">${esc(t(`${num(n)} answers to sort`))}</p><button class="primary hol-go small" data-hol="start">Start</button>${after}</div>`,
    "hol-stage-intro",
  );
}
function startRound() {
  const r = ROUNDS[game.i];
  game.entries = roundEntries(data, r.id);
  game.round = newRound(game.entries);
  game.busy = false;
  if (game.round.over) {
    endRound(false);
    return;
  }
  show(
    `<div class="hol-round"><div class="hol-top"><span class="hol-kicker">${esc(t(`Question ${game.i + 1} of ${ROUNDS.length}`))}</span><span class="hol-score"><span>Score</span> <b>${game.total}</b></span></div><h3 class="hol-title">${esc(r.title)}</h3><p class="hol-ask">${esc(r.ask)}</p><div class="hol-pair">${side(0, false, true)}<div class="hol-vs" aria-hidden="true"><b>VS</b></div>${side(1)}</div><p class="hol-streak"></p><div class="hol-after"></div><button class="hol-plain hol-skip" data-hol="skip">Skip this question</button></div>`,
    "hol-stage-round",
  );
  places();
}
// One side: a button with the answer's picture and name; its count shows once picked (and stays on the side that won).
// `first`: the controller starts on it (gamepad.js prefers [autofocus] on a screen it has not seen yet).
function side(i, known = false, first = false) {
  const e = game.round.sides[i],
    place = ROUNDS[game.i].id === "places";
  const pic = place
    ? `<span class="hol-pic hol-place" data-code="${esc(e.name)}"><b>${esc(e.name)}</b></span>`
    : `<span class="hol-pic">${img(e.name, "", true)}</span>`;
  return `<button class="hol-side" data-hol="pick" data-side="${i}" style="--side:${i}" ${first ? "autofocus" : ""}><span class="hol-card">${pic}<span class="hol-name" ${place ? "data-no-i18n" : ""}>${esc(place ? regionName(e.name) : e.name)}</span><span class="hol-count ${known ? "shown" : ""}" data-no-i18n>${known ? esc(votes(e.count)) : "?"}</span></span></button>`;
}
const votes = (n) => t(`${num(n)} ${n === 1 ? "vote" : "votes"}`);
// Places show the country's own shape from the world map (survey-map.json), sized to fit the card.
function places() {
  if (ROUNDS[game.i].id !== "places") return;
  loadShapes()
    .catch(() => ({}))
    .then((own) => {
      for (const el of ctx.modal.querySelectorAll(".hol-place:not(.drawn)")) {
        const o = own[el.dataset.code];
        if (!o) continue;
        el.classList.add("drawn");
        el.insertAdjacentHTML(
          "afterbegin",
          `<svg viewBox="-2 -2 ${o[0] + 4} ${o[1] + 4}" aria-hidden="true"><path d="${o[2]}"/></svg>`,
        );
      }
      if (ctx.modal.querySelector(".hol-place:not(.drawn)"))
        return loadMap().then(fallback);
    })
    .catch(() => {});
}
// Places with no outline of their own: the shape from the world map, cut to its own size.
function fallback(m) {
  const paths = new Map(m.paths.map(([c, d]) => [c, d]));
  for (const el of ctx.modal.querySelectorAll(".hol-place:not(.drawn)")) {
    const d = paths.get(el.dataset.code);
    if (!d) continue;
    el.classList.add("drawn");
    el.insertAdjacentHTML(
      "afterbegin",
      `<svg aria-hidden="true"><path d="${d}"/></svg>`,
    );
    const svg = el.firstElementChild,
      b = svg.firstElementChild.getBBox?.();
    if (!b || !b.width) {
      svg.remove();
      continue;
    }
    const pad = Math.max(b.width, b.height) * 0.08;
    svg.setAttribute(
      "viewBox",
      `${b.x - pad} ${b.y - pad} ${b.width + 2 * pad} ${b.height + 2 * pad}`,
    );
  }
}
// The count runs up to its number in about half a second.
function countUp(el, n) {
  el.classList.add("shown");
  if (reduced() || n < 10) {
    el.textContent = votes(n);
    return;
  }
  const start = performance.now(),
    ms = 550,
    step = (now) => {
      if (!el.isConnected) return;
      const k = Math.min(1, (now - start) / ms);
      el.textContent = votes(Math.round(n * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
  requestAnimationFrame(step);
}
function pick(sideIndex) {
  const round = game.round;
  if (game.busy || round.over) return;
  game.busy = true;
  const root = ctx.modal,
    buttons = [...root.querySelectorAll(".hol-side")],
    ok = guess(round, sideIndex),
    win = ok ? sideIndex : 1 - sideIndex;
  buttons.forEach((b, i) => {
    b.disabled = true;
    b.classList.toggle("picked", i === sideIndex);
    countUp(b.querySelector(".hol-count"), round.sides[i].count);
  });
  later(reduced() ? 100 : 600, () => {
    buttons[win]?.classList.add("right");
    if (!ok) buttons[sideIndex]?.classList.add("wrong");
    const vs = root.querySelector(".hol-vs");
    if (vs) {
      vs.classList.add(ok ? "ok" : "no");
      vs.innerHTML = `<b>${ok ? "✓" : "✕"}</b>`;
    }
    effectSound(
      ok ? "assets/sfx/reward-ding.wav" : "assets/sfx/negation.wav",
      ok ? 0.7 : 0.8,
    );
    if (ok) {
      game.total++;
      const s = root.querySelector(".hol-score b");
      if (s) {
        s.textContent = game.total;
        s.parentElement.classList.remove("bump");
        void s.offsetWidth;
        s.parentElement.classList.add("bump");
      }
    }
    const streak = root.querySelector(".hol-streak");
    if (streak) streak.textContent = t(`${round.right} right in a row`);
    if (!ok) {
      endRound(true);
      return;
    }
    later(reduced() ? 300 : 1000, () => {
      const next = advance(round);
      if (!next) {
        endRound(false);
        return;
      }
      // Both sides slide out and the next pair slides in.
      buttons.forEach((b) => b.classList.add("leaving"));
      later(reduced() ? 0 : 260, () => {
        buttons.forEach((old, i) => {
          const fresh = document.createElement("div");
          fresh.innerHTML = side(i);
          const b = fresh.firstElementChild;
          b.classList.add("arriving");
          old.replaceWith(b);
        });
        // Keyboard focus goes back to the side the player picked (the controller finds it by position on its own).
        if (!document.activeElement || document.activeElement === document.body)
          root
            .querySelectorAll(".hol-side")
            [sideIndex]?.focus?.({ preventScroll: true });
        const vs = root.querySelector(".hol-vs");
        if (vs) {
          vs.className = "hol-vs";
          vs.innerHTML = "<b>VS</b>";
        }
        places();
        game.busy = false;
      });
    });
  });
}
// A question ends on a wrong pick, when every answer was shown, or when it is skipped. The next one's title and Start
// follow (user: "when they get one wrong, show the title of the next question and a start button").
function endRound(missed, skipped = false) {
  const r = ROUNDS[game.i],
    round = game.round;
  game.results.push({
    id: r.id,
    right: round?.right || 0,
    max: maxRight(round),
    missed,
    skipped,
    done: !missed && !skipped,
    lost: round?.lost?.name || null,
  });
  const last = game.i + 1 >= ROUNDS.length;
  const head = skipped
    ? ""
    : missed
      ? `<p class="hol-miss">Wrong!</p>`
      : `<p class="hol-all">You sorted them all!</p>`;
  const say = `<p class="hol-tally">${esc(t(`${round?.right || 0} right in this question`))}</p>`;
  const next = last
    ? `<button class="primary hol-go small" data-hol="finish">See your score</button>`
    : `<p class="hol-kicker">${esc(t(`Next: question ${game.i + 2} of ${ROUNDS.length}`))}</p><h3>${esc(ROUNDS[game.i + 1].title)}</h3><button class="primary hol-go small" data-hol="next">Start</button>`;
  if (skipped) {
    game.i++;
    if (last) finish();
    else {
      intro();
      setTimeout(() => {
        const s = ctx.modal.querySelector('[data-hol="start"]');
        s?.focus?.();
      }, 0);
    }
    return;
  }
  const after = ctx.modal.querySelector(".hol-after");
  ctx.modal.querySelector(".hol-skip")?.remove();
  // The finished pair becomes plain boxes: a controller's selection on a card then moves to the nearest control, Start.
  for (const b of ctx.modal.querySelectorAll("button.hol-side")) {
    const box = document.createElement("div");
    box.className = b.className + " done";
    box.innerHTML = b.innerHTML;
    b.replaceWith(box);
  }
  setStage("next");
  if (after) {
    after.innerHTML = `<div class="hol-next">${head}${say}${next}</div>`;
    after.scrollIntoView?.({
      block: "nearest",
      behavior: reduced() ? "auto" : "smooth",
    });
  }
  if (!missed) effectSound("assets/sfx/perfect-chime.wav", 0.7);
}
function nextQuestion() {
  game.i++;
  if (game.i < ROUNDS.length) startRound();
  else finish();
}

// The score is in the image itself, so the page shows only the image, as big as the screen allows (user, 2026-12-12:
// "remove the number from the top since it's already in the image itself as well. That way the image can be bigger too").
function finish() {
  const right = game.results.reduce((n, r) => n + r.right, 0),
    max = game.results.reduce((n, r) => n + r.max, 0),
    result = {
      right,
      max,
      rounds: game.results.map(({ id, right, max, missed, skipped, lost }) => ({
        id,
        right,
        max,
        missed,
        skipped,
        lost,
      })),
      at: Date.now(),
    };
  ctx.saveGame(result);
  const best = ctx.gameResult();
  show(
    `<div class="hol-final"><p class="hol-kicker">50K player survey</p><h2>Higher or Lower</h2>${best && best.right > right ? `<p class="hol-muted">${esc(t(`Your best: ${num(best.right)}`))}</p>` : ""}<canvas class="run-card-canvas hol-canvas" width="1080" height="1350" aria-label="Your Higher or Lower score"></canvas><p class="run-card-status hol-status" role="status"></p><div class="survey-actions hol-share"><button data-hol="copy" disabled>Copy image</button><button data-hol="save" disabled>Download</button><span class="survey-spacer"></span><button class="primary" data-hol="results">See results</button></div></div>`,
    "hol-stage-final",
  );
  effectSound("assets/sfx/perfect-chime.wav");
  const canvas = ctx.modal.querySelector(".hol-canvas");
  drawShareImage(canvas, result)
    .then(() => {
      if (canvas.isConnected)
        ctx.modal
          .querySelectorAll('[data-hol="copy"],[data-hol="save"]')
          .forEach((b) => (b.disabled = false));
    })
    .catch((e) => {
      console.error(e);
      const s = ctx.modal.querySelector(".hol-status");
      if (s) s.textContent = t("The score image could not be drawn.");
    });
}

// ---- Score image (1080 × 1350, like the run card): one row per question with how many picks were right ----
const W = 1080,
  H = 1350,
  ACCENT = "#bcdff6",
  INK = "#f4f8ff",
  SOFT = "#a9bde0",
  DISPLAY = 'Impact,"YGO Display","Arial Black",sans-serif',
  UI = 'Arial,"Helvetica Neue",sans-serif';
const loadImage = (src) =>
  new Promise((resolve) => {
    if (!src) return resolve(null);
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = () => resolve(null);
    i.src = src;
  });
function rr(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function fit(c, text, max, size, font) {
  let s = size;
  do {
    c.font = font.replace("{s}", s);
  } while (c.measureText(text).width > max && --s > 12);
  return s;
}
// Each row's picture: the winner of that question (its top answer).
export async function drawShareImage(canvas, { right, max, rounds }) {
  // Each row shows the answer the player lost on (user, 2026-12-12: "show the image of the one the player lost at in the
  // shareable sheet"): its picture, or for places the country's shape; a ✓ when every pair was right, a dash when skipped.
  const pics = await Promise.all(
    rounds.map((r) =>
      r.lost && r.id !== "places" ? loadImage(picture(r.lost).src) : null,
    ),
  );
  const outlines = rounds.some((r) => r.lost && r.id === "places")
    ? await loadShapes().catch(() => null)
    : null;
  await displayFont();
  const c = canvas.getContext("2d");
  let g = c.createRadialGradient(W / 2, H * 0.3, 80, W / 2, H * 0.45, H * 0.85);
  g.addColorStop(0, "#2b4fb3");
  g.addColorStop(0.55, "#101f58");
  g.addColorStop(1, "#050a1e");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  // Two soft rays from the top, white and pink (no yellow: user, 2026-11-30).
  for (const [x, dir, col] of [
    [0, 1, "255,255,255"],
    [W, -1, "255,159,224"],
  ]) {
    c.save();
    c.globalCompositeOperation = "lighter";
    const b = c.createLinearGradient(x, 0, x + dir * 700, H * 0.8);
    b.addColorStop(0, `rgba(${col},.18)`);
    b.addColorStop(1, `rgba(${col},0)`);
    c.fillStyle = b;
    c.beginPath();
    c.moveTo(x, 0);
    c.lineTo(x + dir * 760, H * 0.85);
    c.lineTo(x + dir * 420, H * 0.95);
    c.closePath();
    c.fill();
    c.restore();
  }
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = SOFT;
  fit(c, t("50K player survey").toUpperCase(), W - 200, 40, `700 {s}px ${UI}`);
  c.fillText(t("50K player survey").toUpperCase(), W / 2, 110);
  c.fillStyle = ACCENT;
  fit(c, t("Higher or Lower"), W - 200, 104, `700 {s}px ${DISPLAY}`);
  c.fillText(t("Higher or Lower"), W / 2, 212);
  const bx = 240,
    by = 250,
    bw = W - 480,
    bh = 200;
  g = c.createLinearGradient(0, by, 0, by + bh);
  g.addColorStop(0, "#3a6ae0");
  g.addColorStop(1, "#16307f");
  c.fillStyle = g;
  rr(c, bx, by, bw, bh, 28);
  c.fill();
  c.fillStyle = SOFT;
  fit(c, t("Right picks").toUpperCase(), bw - 40, 30, `700 {s}px ${UI}`);
  c.fillText(t("Right picks").toUpperCase(), W / 2, by + 50);
  c.fillStyle = "#ffffff";
  c.font = `130px ${DISPLAY}`;
  c.fillText(String(right), W / 2, by + 170);
  const top = by + bh + 34,
    rowH = (H - top - 110) / Math.max(1, rounds.length),
    P = Math.min(64, rowH - 18);
  rounds.forEach((r, i) => {
    const y = top + i * rowH,
      round = ROUNDS.find((x) => x.id === r.id),
      pic = pics[i],
      h = rowH - 10;
    c.fillStyle = i % 2 ? "rgba(20,40,100,.75)" : "rgba(30,58,140,.75)";
    rr(c, 70, y, W - 140, h, 14);
    c.fill();
    const px = 84,
      py = y + (h - P) / 2,
      shape = r.id === "places" && r.lost ? outlines?.[r.lost] : null;
    if (pic) {
      c.save();
      rr(c, px, py, P, P, 10);
      c.clip();
      const s = Math.max(P / pic.width, P / pic.height),
        w = pic.width * s,
        ph = pic.height * s;
      c.drawImage(
        pic,
        px + (P - w) / 2,
        py + (picture(r.lost).face ? 0 : (P - ph) / 2),
        w,
        ph,
      );
      c.restore();
    } else {
      c.fillStyle = "#16307f";
      rr(c, px, py, P, P, 10);
      c.fill();
      if (shape)
        drawShape(
          c,
          shape,
          px + P * 0.1,
          py + P * 0.1,
          P * 0.8,
          P * 0.8,
          ACCENT,
        );
      else {
        const done = !r.lost && !r.skipped && !r.missed;
        c.fillStyle = done ? "#7dff9c" : SOFT;
        c.font = `700 ${Math.round(P * 0.5)}px ${UI}`;
        c.fillText(
          r.lost ? "🌍" : done ? "✓" : "–",
          px + P / 2,
          y + h / 2 + P * 0.18,
        );
      }
    }
    c.textAlign = "left";
    c.fillStyle = INK;
    fit(c, t(round?.title || ""), W - 470, 30, `700 {s}px ${UI}`);
    c.fillText(t(round?.title || ""), 84 + P + 20, y + h / 2 + 11);
    // The count, with a bar of how far into the answers it got.
    const bw2 = 160,
      bx2 = W - 110 - bw2,
      frac = r.max ? Math.min(1, r.right / r.max) : 0;
    c.fillStyle = "rgba(5,12,40,.8)";
    rr(c, bx2, y + h / 2 + 16, bw2, 8, 4);
    c.fill();
    if (frac) {
      c.fillStyle = r.missed ? ACCENT : "#7dff9c";
      rr(c, bx2, y + h / 2 + 16, Math.max(8, bw2 * frac), 8, 4);
      c.fill();
    }
    // "12 / 35": the right picks big, out of the most the question allows small, right-aligned above the bar.
    c.textAlign = "right";
    c.fillStyle = SOFT;
    c.font = `22px ${UI}`;
    const out = ` / ${r.max}`;
    c.fillText(out, W - 110, y + h / 2 + 4);
    const gap = c.measureText(out).width;
    c.fillStyle = "#ffffff";
    c.font = `46px ${DISPLAY}`;
    c.fillText(String(r.right), W - 110 - gap, y + h / 2 + 6);
    c.textAlign = "center";
  });
  c.fillStyle = SOFT;
  c.font = `24px ${UI}`;
  c.fillText(
    `YGO Rogue Duelist · v${replayVersion} · ${t(`${num(data.players)} players answered`)}`,
    W / 2,
    H - 48,
  );
  canvas.dataset.ready = "1";
  // Shown as an <img> too, so a long-press / right-click "Copy image" works where scripts can't copy.
  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (blob && canvas.isConnected) {
    const im = new Image();
    im.className = "hol-canvas-image";
    im.alt = t("Your Higher or Lower score");
    im.src = URL.createObjectURL(blob);
    await im.decode().catch(() => {});
    if (canvas.isConnected) {
      canvas.style.display = "none";
      canvas.after(im);
    }
  }
}

// ---- 3. Results: the most asked-for things first, then the results like the 10K reveal ----
// Shares are of the wishes written (user, 2026-12-12: "wasn't it like 40% or so of wishes being about adding GX").
function suggestions() {
  const w = data.wishes;
  return `<section class="svr-card svr-wishes"><h3>Most popular suggestions</h3><p class="svr-sub">${esc(t(`The 6 things players asked for most, out of ${num(w.answered)} wishes`))}</p>${w.themes
    .map(([label, n], i) => {
      const reply = REPLIES[label];
      return `<div class="svr-wish"><div class="svr-wish-head"><b class="svr-rank">${i + 1}</b><span class="svr-wish-name">${esc(label)}</span><span class="svr-wish-pct">${pct(n, w.answered)}%</span></div><div class="svr-wish-bar"><i style="width:${(n / (w.themes[0][1] || 1)) * 100}%"></i></div><p class="svr-wish-n">${esc(t(`${num(n)} answers asked for it`))}</p><div class="svr-reply ${reply ? "" : "empty"}"><span class="svr-reply-who">My reply</span><p>${esc(reply || "Reply coming soon")}</p></div></div>`;
    })
    .join("")}</section>`;
}
function diverging(favKey, leastKey, all = false) {
  const f = data.questions[favKey],
    l = data.questions[leastKey],
    fm = new Map(f.counts),
    lm = new Map(l.counts);
  const names = [...new Set([...fm.keys(), ...lm.keys()])];
  const rows = names
    .map((n) => ({ n, f: fm.get(n) || 0, l: lm.get(n) || 0 }))
    .sort((a, b) => b.f - b.l - (a.f - a.l) || b.f - a.f);
  const max = Math.max(1, ...rows.map((r) => Math.max(r.f, r.l))),
    limit = 8,
    shown =
      all || rows.length <= limit * 2
        ? rows
        : [...rows.slice(0, limit), ...rows.slice(-limit)];
  const row = (r) =>
    `<div class="svr-row"><div class="svr-who">${img(r.n, "svr-face")}<span>${esc(r.n)}</span></div><div class="svr-half l" title="${pct(r.l, l.answered)}%">${r.l ? `<span class="svr-n">${r.l}</span>` : ""}<i style="width:${(r.l / max) * 85}%"></i></div><div class="svr-half r" title="${pct(r.f, f.answered)}%"><i style="width:${(r.f / max) * 85}%"></i>${r.f ? `<span class="svr-n">${r.f}</span>` : ""}</div><div class="svr-net">${r.f - r.l > 0 ? "+" : ""}${r.f - r.l}</div></div>`;
  return `<div class="svr-legend"><span><i class="svr-key least"></i><span>Least favourite</span> (${num(l.answered)})</span><span><i class="svr-key fav"></i><span>Favourite</span> (${num(f.answered)})</span></div><div class="svr-dv">${shown.map(row).join("")}</div>${rows.length > limit * 2 ? `<button class="hol-plain" data-hol="${all ? "less" : "more"}" data-pair="${favKey}">${all ? esc("Show top and bottom only") : esc(t(`Show all ${rows.length}`))}</button>` : ""}`;
}
// Relic podiums: names and votes only (fused relic recipes stay secret).
// Relic votes as numbers, not shares (user, 2026-12-12: "make the results for the relic votes absolute numbers not %").
// Top 3 on a podium, then places 4-27 as a grid of relic pictures with their vote counts (user, 2026-12-12: "use a grid
// of icons for the relic votes instead of a list of names under the top 3"); the name shows on hover and to screen readers.
const GRID_LAST = 27;
function podium(key, title) {
  const q = data.questions[key],
    top = q.counts.slice(0, GRID_LAST),
    [a, b, c] = top;
  const step = (x, cls, place) =>
    x
      ? `<div class="svr-step ${cls}">${img(x[0])}<span class="svr-nm">${esc(x[0])}</span><div class="svr-plinth">${place} · ${esc(votes(x[1]))}</div></div>`
      : "<div></div>";
  return `<div class="svr-card"><h3>${esc(title)}</h3><p class="svr-sub">${esc(t(`${num(q.answered)} answers`))}</p><div class="svr-podium">${step(b, "second", 2)}${step(a, "first", 1)}${step(c, "third", 3)}</div>${
    top.length > 3
      ? `<div class="svr-icons">${top
          .slice(3)
          .map(
            ([n, v], i) =>
              `<div class="svr-icon" title="${esc(`${i + 4}. ${n} · ${votes(v)}`)}" aria-label="${esc(`${i + 4}. ${n}, ${votes(v)}`)}">${img(n)}<b>${num(v)}</b></div>`,
          )
          .join("")}</div>`
      : ""
  }</div>`;
}
function results() {
  const q = data.questions,
    modes = q.fav_online_mode,
    colors = [
      "var(--svr-s1)",
      "var(--svr-s2)",
      "var(--svr-s3)",
      "var(--svr-s4)",
    ];
  const places = data.places,
    placeMax = places.top[0]?.[1] || 1,
    mine = ctx.gameResult();
  show(
    `<div class="svr"><header class="svr-head"><div><h2>50K player survey results</h2><p class="svr-sub">${esc(t(`${num(data.players)} players answered. Thank you!`))}</p></div>${mine ? `<p class="svr-mine"><span>Your Higher or Lower score</span> <b>${mine.right}</b></p>` : ""}</header>
<section class="svr-thanks"><p>${esc(THANKS)}</p><a class="svr-discord" href="${DISCORD}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20.3 4.4a19.8 19.8 0 0 0-4.9-1.5l-.6 1.2a18.3 18.3 0 0 0-5.6 0l-.6-1.2a20 20 0 0 0-4.9 1.5C.6 9 .1 13.5.4 18a20 20 0 0 0 6 3l1.2-2a12 12 0 0 1-1.9-.9l.5-.4c3.8 1.8 7.9 1.8 11.6 0l.5.4-1.9.9 1.2 2a20 20 0 0 0 6-3c.4-5.2-.7-9.6-3.3-13.6ZM8.3 15.4c-1.1 0-2-1-2-2.3s.9-2.3 2-2.3 2 1 2 2.3-.9 2.3-2 2.3Zm7.4 0c-1.1 0-2-1-2-2.3s.9-2.3 2-2.3 2 1 2 2.3-.9 2.3-2 2.3Z"/></svg><span>Join the Discord</span></a></section>
${suggestions()}
<section class="svr-tiles"><div class="svr-tile"><b>${num(data.players)}</b><span>players answered</span></div><div class="svr-tile"><b>${num(places.count)}</b><span>places represented</span></div><div class="svr-tile"><b class="word">${esc(q.fav_character.counts[0]?.[0] || "—")}</b><span>most loved character</span></div><div class="svr-tile"><b class="word">${esc(modes.counts[0]?.[0] || "—")}</b><span>favourite online mode</span></div></section>
<section class="svr-card"><h3>Characters: loved vs. disliked</h3><p class="svr-sub">Favourite picks grow right, least favourite picks grow left.</p><div data-pair-box="fav_character">${diverging("fav_character", "least_character")}</div></section>
<section class="svr-card"><h3>Opponents: loved vs. disliked</h3><p class="svr-sub">Who players enjoy facing, and who they dread.</p><div data-pair-box="fav_opponent">${diverging("fav_opponent", "least_opponent")}</div></section>
<h3 class="svr-section">Favourite relics</h3><section class="svr-grid3">${podium("fav_relic", "Favourite normal relic")}${podium("fav_shadow_relic", "Favourite shadow relic")}${podium("fav_fused_relic", "Favourite fused relic")}</section>
<section class="svr-card"><h3>Favourite online mode</h3><p class="svr-sub">${esc(t(`${num(modes.answered)} answers`))}</p><div class="svr-stack">${modes.counts.map(([n, v], i) => `<div style="flex:${v};background:${colors[i % 4]}">${pct(v, modes.answered)}%</div>`).join("")}</div><div class="svr-modes">${modes.counts.map(([n, v], i) => `<div class="svr-mode">${img(n)}<div><b style="color:${colors[i % 4]}">${pct(v, modes.answered)}%</b><span>${esc(n)}</span></div></div>`).join("")}</div></section>
<section class="svr-card"><h3>Where players are from</h3><p class="svr-sub">${esc(t(`${num(places.answered)} players told us`))}</p><div class="svr-places"><div class="svr-map-box"><div class="svr-map" data-no-i18n aria-label="${esc(t("World map of where players are from"))}"></div><div class="svr-map-tip" data-no-i18n role="status" hidden></div><div class="svr-zoom"><button type="button" data-zoom="in" aria-label="Zoom in" title="Zoom in">+</button><button type="button" data-zoom="out" aria-label="Zoom out" title="Zoom out">−</button><button type="button" data-zoom="reset" aria-label="Reset zoom" title="Reset zoom">⟲</button></div><div class="svr-legend svr-map-legend"><i class="svr-swatch"></i><span>No players</span><i class="svr-ramp" style="background:${RAMP_CSS}"></i><span>25%+</span><span class="svr-map-hint">Hover or tap a country. Scroll or pinch to zoom.</span></div></div><div class="svr-place-list" data-no-i18n>${places.top
      .slice(0, 12)
      .map(
        ([code, v]) =>
          `<div class="svr-hbar" data-c="${code}"><span class="svr-t">${esc(regionName(code))}</span><span class="svr-track"><i style="width:${(v / placeMax) * 100}%"></i><em>${pct(v, places.answered)}%</em></span></div>`,
      )
      .join("")}</div></div></section>
<div class="survey-actions svr-actions"><button data-hol="game">${mine ? "Play Higher or Lower again" : "Play Higher or Lower"}</button><span class="survey-spacer"></span><button class="primary" data-do="close">Close</button></div></div>`,
    "hol-stage-results",
  );
  void drawMap();
}

// ---- Where players are from: a world map (survey-map.json, tools/survey_map.py; Natural Earth, public domain) ----
// Each country's blue deepens with its share of the players who answered: white at 0%, dark blue at 25% or more (user,
// 2026-11-27, for the 10K results). Hover or tap shows the count. One SVG, colours set once; hovering only moves the tooltip.
const RAMP = [
  [105, 195, 255],
  [40, 130, 235],
  [16, 76, 160],
  [8, 48, 107],
];
export function placeColor(share) {
  if (!(share > 0)) return "rgb(255,255,255)";
  const k = Math.sqrt(Math.min(1, share / 25)) * (RAMP.length - 1),
    i = Math.min(RAMP.length - 2, Math.floor(k)),
    f = k - i;
  return `rgb(${RAMP[i].map((a, j) => Math.round(a + (RAMP[i + 1][j] - a) * f)).join(",")})`;
}
export const RAMP_CSS = `linear-gradient(90deg,${RAMP.map((c) => `rgb(${c})`).join(",")})`;
function placeInfo(code) {
  const p = data.places,
    n = new Map(p.top).get(code);
  if (n)
    return {
      n,
      share: (n * 100) / p.answered,
      text: t(`${num(n)} players (${pct(n, p.answered)}%)`),
    };
  if (p.few.includes(code))
    return { n: 0, share: 100 / p.answered, text: t("1 player") };
  return { n: 0, share: 0, text: t("No players") };
}
async function drawMap() {
  const box = ctx.modal.querySelector(".svr-map");
  if (!box) return;
  let m;
  try {
    m = await loadMap();
  } catch {
    box.closest(".svr-map-box")?.remove();
    return;
  }
  if (!box.isConnected) return;
  const shape = ([code, d]) =>
    `<path d="${d}" data-c="${code}" fill="${code ? placeColor(placeInfo(code).share) : "#ffffff"}"/>`;
  const dot = ([code, x, y]) =>
    `<circle cx="${x}" cy="${y}" r="3.2" data-c="${code}" fill="${placeColor(placeInfo(code).share)}"/>`;
  box.style.aspectRatio = `${m.w}/${m.h}`;
  box.innerHTML = `<svg viewBox="0 0 ${m.w} ${m.h}" role="img" aria-hidden="true"><g class="svr-lands">${m.paths.map(shape).join("")}</g><g class="svr-dots">${m.dots.map(dot).join("")}</g></svg>`;
  const svg = box.firstElementChild,
    tip = ctx.modal.querySelector(".svr-map-tip"),
    dots = [...svg.querySelectorAll("circle")];
  let pinned = null,
    current = null;
  const showTip = (el, e) => {
    const code = el?.dataset.c;
    if (current && current !== el) current.classList.remove("on");
    if (!code) {
      current = null;
      tip.hidden = true;
      return;
    }
    if (el !== current) {
      current = el;
      el.classList.add("on");
      if (el.tagName === "path") el.parentNode.append(el);
      const info = placeInfo(code);
      tip.innerHTML = `<b>${esc(regionName(code))}</b><span>${esc(info.text)}</span>`;
      tip.hidden = false;
    }
    const r = box.parentElement.getBoundingClientRect(),
      w = tip.offsetWidth,
      h = tip.offsetHeight,
      er = el.getBoundingClientRect();
    const x = e ? e.clientX - r.left : er.left + er.width / 2 - r.left,
      y = e ? e.clientY - r.top : er.top + er.height / 2 - r.top;
    tip.style.left = Math.max(4, Math.min(r.width - w - 4, x + 12)) + "px";
    tip.style.top = Math.max(4, y - h - 10) + "px";
  };
  // Zoom and pan by moving the viewBox: mouse wheel, pinch, drag, and the + / − / reset buttons. Up to 12×.
  const W = m.w,
    H = m.h,
    MAX = 12,
    view = { x: 0, y: 0, w: W, h: H };
  let frame = 0;
  const apply = () => {
    frame = 0;
    svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.w} ${view.h}`);
    const r = ((3.2 * view.w) / W).toFixed(2);
    for (const c of dots) c.setAttribute("r", r);
    const zoomed = view.w < W - 0.5;
    svg.style.touchAction = zoomed ? "none" : "pan-y";
    box.classList.toggle("zoomed", zoomed);
  };
  const clamp = () => {
    view.w = Math.max(W / MAX, Math.min(W, view.w));
    view.h = (view.w * H) / W;
    view.x = Math.max(0, Math.min(W - view.w, view.x));
    view.y = Math.max(0, Math.min(H - view.h, view.y));
  };
  const schedule = () => {
    clamp();
    frame ||= requestAnimationFrame(apply);
  };
  const point = (cx, cy) => {
    const r = svg.getBoundingClientRect();
    return [(cx - r.left) / r.width, (cy - r.top) / r.height];
  };
  const zoomAt = (factor, fx = 0.5, fy = 0.5) => {
    const nw = Math.max(W / MAX, Math.min(W, view.w / factor)),
      nh = (nw * H) / W;
    view.x += (view.w - nw) * fx;
    view.y += (view.h - nh) * fy;
    view.w = nw;
    schedule();
  };
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const [fx, fy] = point(e.clientX, e.clientY);
      zoomAt(
        Math.pow(1.0015, -e.deltaY * (e.deltaMode === 1 ? 33 : 1)),
        fx,
        fy,
      );
    },
    { passive: false },
  );
  const touches = new Map();
  let drag = null,
    moved = false,
    pinch = null;
  svg.addEventListener("pointerdown", (e) => {
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = false;
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, w: view.w };
      drag = null;
    } else if (touches.size === 1)
      drag = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  });
  svg.addEventListener("pointermove", (e) => {
    const p = touches.get(e.pointerId);
    if (p) {
      p.x = e.clientX;
      p.y = e.clientY;
      const r = svg.getBoundingClientRect();
      if (pinch && touches.size === 2) {
        const [a, b] = [...touches.values()],
          [fx, fy] = point((a.x + b.x) / 2, (a.y + b.y) / 2),
          target =
            (pinch.w * pinch.d) / (Math.hypot(a.x - b.x, a.y - b.y) || 1);
        moved = true;
        zoomAt(view.w / target, fx, fy);
        return;
      }
      if (
        drag &&
        (moved || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) &&
        view.w < W - 0.5
      ) {
        if (!moved) {
          moved = true;
          svg.setPointerCapture?.(e.pointerId);
          showTip(null);
          pinned = null;
        }
        view.x = drag.vx - ((e.clientX - drag.x) * view.w) / r.width;
        view.y = drag.vy - ((e.clientY - drag.y) * view.h) / r.height;
        schedule();
        return;
      }
    }
    if (e.pointerType === "mouse" && !pinned && !moved)
      showTip(e.target.closest("[data-c]"), e);
  });
  const lift = (e) => {
    touches.delete(e.pointerId);
    if (touches.size < 2) pinch = null;
    if (!touches.size) drag = null;
  };
  svg.addEventListener("pointerup", lift);
  svg.addEventListener("pointercancel", lift);
  svg.addEventListener("pointerleave", () => {
    if (!pinned && !touches.size) showTip(null);
  });
  // A tap (or click) keeps the country shown until another one, or the sea, is tapped. A drag is not a tap.
  svg.addEventListener("click", (e) => {
    if (moved) {
      moved = false;
      return;
    }
    const el = e.target.closest("[data-c]");
    pinned = el?.dataset.c ? el : null;
    showTip(pinned, e);
  });
  box.parentElement
    .querySelector(".svr-zoom")
    ?.addEventListener("click", (e) => {
      const b = e.target.closest("[data-zoom]");
      if (!b) return;
      const z = b.dataset.zoom;
      if (z === "reset") {
        view.x = view.y = 0;
        view.w = W;
        schedule();
      } else zoomAt(z === "in" ? 1.6 : 1 / 1.6);
    });
  const list = ctx.modal.querySelector(".svr-place-list");
  list?.addEventListener("pointerover", (e) => {
    const row = e.target.closest("[data-c]");
    if (!row || pinned) return;
    const el = svg.querySelector(`[data-c="${row.dataset.c}"]`);
    if (el) showTip(el);
  });
  list?.addEventListener("pointerleave", () => {
    if (!pinned) showTip(null);
  });
  apply();
}

function onClick(e) {
  const el = e.target.closest?.("[data-hol]");
  if (
    !el ||
    !ctx.modal.contains(el) ||
    !ctx.modal.classList.contains("hol-modal")
  )
    return;
  const a = el.dataset.hol;
  ctx.markSeen?.();
  if (a === "game") startGame();
  else if (a === "start") startRound();
  else if (a === "pick") pick(Number(el.dataset.side));
  else if (a === "next") nextQuestion();
  else if (a === "skip") {
    if (!game.busy) {
      game.round.over = true;
      endRound(false, true);
    }
  } else if (a === "finish") finish();
  else if (a === "results") results();
  else if (a === "more" || a === "less") {
    const box = el.closest("[data-pair-box]"),
      fav = box?.dataset.pairBox;
    if (fav)
      box.innerHTML = diverging(
        fav,
        fav === "fav_character" ? "least_character" : "least_opponent",
        a === "more",
      );
  } else if (a === "copy" || a === "save") {
    const canvas = ctx.modal.querySelector(".hol-canvas"),
      status = ctx.modal.querySelector(".hol-status");
    (a === "copy" ? copyRunCard : saveRunCard)(
      canvas,
      "ygo-rogue-50k-higher-or-lower",
    )
      .then((m) => {
        if (status) status.textContent = m;
      })
      .catch((err) => {
        if (status)
          status.textContent = err.message || "Could not copy the image.";
      });
  }
}
