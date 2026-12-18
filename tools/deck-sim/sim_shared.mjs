// Environment-neutral pieces of the deck balance simulator, shared by the PC tool (sim_core.mjs,
// deck_sim_worker.mjs) and the phone app (phone/web/). No Node imports: everything here also runs
// in a browser page or Web Worker, so both tools play and score duels exactly the same way.

// Same setup as the game's Watch CPU Duel (cpu-viewer.js): no campaign passives.
export const NEUTRAL_PASSIVES =
  "-- SHADOW_RUN_RNG 2\nif Duel.EnableRogueAntiStreak then Duel.EnableRogueAntiStreak() end";

// Result is from deck A's point of view: 'win', 'loss', 'draw' (finished draw or turn cap) or 'failed'.
// 8,000 LP, five-card hands, seeded CPU shuffle; engine.auto() answers whichever seat the prompt belongs to.
export function playGame(
  engine,
  shuffleCPUDeck,
  deckA,
  deckB,
  seed,
  aSeat,
  maxTurns,
  maxDecisions,
) {
  const seats = aSeat === 0 ? [deckA, deckB] : [deckB, deckA];
  let state,
    decisions = 0;
  try {
    state = engine.start(
      shuffleCPUDeck(seats[0].main, seed, 0),
      shuffleCPUDeck(seats[1].main, seed, 1),
      8000,
      8000,
      5,
      seed,
      seats[0].extra || [],
      seats[1].extra || [],
      NEUTRAL_PASSIVES,
    );
    while (
      !state.finished &&
      decisions < maxDecisions &&
      state.turn <= maxTurns
    ) {
      state = engine.respond(engine.auto());
      decisions++;
    }
    if (!state.finished)
      return { result: "draw", capped: true, turns: state.turn };
    const winner = state.finished.player;
    return {
      result:
        winner !== 0 && winner !== 1
          ? "draw"
          : winner === aSeat
            ? "win"
            : "loss",
      turns: state.turn,
    };
  } catch (error) {
    return {
      result: "failed",
      error: String(error?.message || error),
      turns: state?.turn ?? 0,
    };
  } finally {
    try {
      engine.destroy();
    } catch {}
  }
}

// One pairing's games; each game alternates who goes first. onGame() runs after every duel.
export function playPairing(
  engine,
  shuffleCPUDeck,
  decks,
  job,
  maxTurns,
  maxDecisions,
  onGame = () => {},
) {
  const games = [];
  for (let g = 0; g < job.games; g++) {
    const seed = (job.seed + Math.imul(g + 1, 0x9e3779b9)) >>> 0;
    games.push(
      playGame(
        engine,
        shuffleCPUDeck,
        decks[job.a],
        decks[job.b],
        seed,
        g % 2,
        maxTurns,
        maxDecisions,
      ),
    );
    onGame();
  }
  return { done: true, a: job.a, b: job.b, games };
}

export const rateOf = (x) =>
  x && x.w + x.l + x.d ? (x.w + x.d / 2) / (x.w + x.l + x.d) : null;
export const pct = (x) => {
  const r = rateOf(x);
  return r === null ? "—" : `${(r * 100).toFixed(1)}%`;
};
export const fmtTime = (s) =>
  s >= 3600
    ? `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`
    : s >= 60
      ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`
      : `${Math.round(s)}s`;
export const seedFor = (base, pair) =>
  (base + Math.imul(pair + 1, 0x85ebca6b)) >>> 0;
// Decks per tier: T1, T2, T3 and T4 (T4 is 0 unless the full list was asked to include it).
export const tierCounts = (decks) =>
  [1, 2, 3, 4].map((t) => decks.filter((d) => d.tier === t).length);
// "T1 42, T2 54, T3 50" plus ", T4 55" or "; T4 excluded".
export const tierCountText = (counts, sep = ", ") =>
  [1, 2, 3].map((t) => `T${t} ${counts[t - 1]}`).join(sep) +
  (counts[3] ? `${sep}T4 ${counts[3]}` : "; T4 excluded");

// Parses .ydk text. `catalog` maps card ID -> card; `aliases` maps alternate IDs to the pool's IDs.
export function parseYdkText(text, label, catalog, aliases = {}) {
  const deck = { main: [], extra: [] };
  let zone = "main";
  for (const raw of String(text).replace(/^﻿/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (line === "#main" || line === "#extra") {
      zone = line.slice(1);
      continue;
    }
    if (line === "!side") {
      zone = null;
      continue;
    }
    if (!line || line.startsWith("#") || line.startsWith("!") || !zone)
      continue;
    if (!/^\d+$/.test(line))
      throw new Error(`Invalid card ID in ${label}: ${line}`);
    const id = Number(aliases[line] ?? line);
    const card = catalog.get(id);
    if (!card)
      throw new Error(
        `${label}: card ID ${line} is not in the game's card pool.`,
      );
    // Extra Deck monsters (Fusion) go to the Extra Deck whichever section they were listed in.
    deck[Number(card.data?.type) & 0x40 ? "extra" : zone].push(id);
  }
  if (deck.main.length < 20)
    throw new Error(
      `${label} has ${deck.main.length} Main Deck cards; the game needs at least 20.`,
    );
  return deck;
}

// A pasted decklist ("3x Summoned Skull [70781052]", one card per line) becomes .ydk text.
// Each line's card ID is the number in [brackets], or else its longest number of 5+ digits;
// a leading "3x" / "3 x" / "x3" sets the copies. Lines without an ID (headings) are skipped.
// Returns null when the text is already a .ydk (section markers or bare ID lines only).
export function decklistToYdk(text) {
  const lines = String(text)
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (
    lines.some((l) => /^(#main|#extra|!side)$/.test(l)) ||
    lines.every(
      (l) => /^\d+$/.test(l) || l.startsWith("#") || l.startsWith("!"),
    )
  )
    return null;
  const ids = [];
  for (const line of lines) {
    const id =
      line.match(/\[(\d+)\]/)?.[1] ??
      (line.match(/\d{5,}/g) || []).sort((a, b) => b.length - a.length)[0];
    if (!id) continue;
    const copies = Number(
      line.match(/^(\d{1,2})\s*x\b/i)?.[1] ??
        line.match(/^x\s*(\d{1,2})\b/i)?.[1] ??
        1,
    );
    for (let i = 0; i < copies; i++) ids.push(id);
  }
  if (!ids.length) throw new Error("No card IDs found in the pasted list.");
  return `#created by YGO Rogue Duelist deck sim\n#main\n${ids.join("\n")}\n#extra\n!side\n`;
}

export function checkDecks(
  decks,
  catalog,
  rebuildHint = "Rebuild content.json first.",
) {
  for (const deck of decks)
    for (const id of [...deck.main, ...deck.extra]) {
      if (!catalog.has(Number(id)))
        throw new Error(
          `${deck.character} T${deck.tier} (${deck.deckId}) has card ${id}, which the packaged card data does not know. ${rebuildHint}`,
        );
    }
}

// Card scripts a set of decks needs: every shared utility script plus those decks' card scripts.
// Anything else (a token, a card an effect creates) loads on first use.
export function pruneScripts(all, decks) {
  const needed = new Set(
    decks
      .flatMap((deck) => [...deck.main, ...deck.extra])
      .map((id) => `c${id}.lua`),
  );
  const kept = {};
  for (const [name, text] of Object.entries(all))
    if (!/^c\d+\.lua$/.test(name) || needed.has(name)) kept[name] = text;
  return kept;
}

// Pairings for the full list (within each tier) and for a custom entry (deck 0 vs every other deck).
export function fullJobs(decks, games, seed) {
  const jobs = [];
  for (let a = 0; a < decks.length; a++)
    for (let b = a + 1; b < decks.length; b++)
      if (decks[a].tier === decks[b].tier)
        jobs.push({ a, b, games, seed: seedFor(seed, jobs.length) });
  return jobs;
}
export const customJobs = (opponentCount, games, seed) =>
  Array.from({ length: opponentCount }, (_, i) => ({
    a: 0,
    b: i + 1,
    games,
    seed: seedFor(seed, i),
  }));

const emptyRecord = () => ({
  1: { w: 0, l: 0, d: 0 },
  2: { w: 0, l: 0, d: 0 },
  3: { w: 0, l: 0, d: 0 },
  4: { w: 0, l: 0, d: 0 },
  all: { w: 0, l: 0, d: 0 },
  failed: 0,
  capped: 0,
});
const short = { win: "w", loss: "l", draw: "d" };

// Each deck's record against every tier from pair results (each result is A's view).
export function tally(decks, results, onlyDeck = null) {
  const rows = decks.map(emptyRecord);
  const add = (row, tier, result) => {
    for (const key of [tier, "all"]) row[key][short[result]]++;
  };
  for (const { a, b, games } of results)
    for (const game of games) {
      if (game.result === "failed") {
        rows[a].failed++;
        rows[b].failed++;
        continue;
      }
      if (game.capped) {
        rows[a].capped++;
        rows[b].capped++;
      }
      add(rows[a], decks[b].tier, game.result);
      if (onlyDeck === null)
        add(
          rows[b],
          decks[a].tier,
          { win: "loss", loss: "win", draw: "draw" }[game.result],
        );
    }
  return rows;
}

// Full list: each deck only plays its own tier, so a deck has one win rate (record.all).
export function textTable(rows) {
  const label = (row) => `T${row.tier} ${row.character}`;
  const width = Math.max(10, ...rows.map((row) => label(row).length));
  const head = `${"Deck".padEnd(width)}  ${"Win rate".padStart(8)}  ${"W-L-D".padStart(11)}  Notes`;
  const lines = [head, "-".repeat(head.length + 10)];
  for (const row of rows) {
    const r = row.record;
    const notes = [
      r.capped ? `${r.capped} turn-cap draws` : "",
      r.failed ? `${r.failed} failed` : "",
    ]
      .filter(Boolean)
      .join(", ");
    lines.push(
      `${label(row).padEnd(width)}  ${pct(r.all).padStart(8)}  ${`${r.all.w}-${r.all.l}-${r.all.d}`.padStart(11)}  ${notes}`,
    );
  }
  return lines.join("\n");
}

export const csvCell = (v) =>
  /[",\r\n]/.test(String(v))
    ? `"${String(v).replaceAll('"', '""')}"`
    : String(v);
export const csvRate = (x) => {
  const r = rateOf(x);
  return r === null ? "" : (r * 100).toFixed(1);
};

// Full-list report parts: {header, body, csvText, json} (json still needs its saved file names).
// run = {results, seconds, workers, total}; where = 'on N workers' text is built from run.workers.
export function fullReport({ decks, run, settings, source, seed }) {
  const games = settings.gamesPerMatchup;
  const counts = tierCounts(decks);
  const records = tally(decks, run.results);
  const rows = decks
    .map(({ main, extra, ...deck }, i) => ({ ...deck, record: records[i] }))
    .sort(
      (x, y) =>
        x.tier - y.tier ||
        (rateOf(y.record.all) ?? -1) - (rateOf(x.record.all) ?? -1),
    );
  const header = [
    `Deck balance simulation — full list (${new Date().toLocaleString()})`,
    `Decks: ${decks.length} (${tierCountText(counts)}) from ${source}`,
    `Each deck plays only the other decks of its own tier, ${games} duels per pairing, ${run.total} duels total, seed ${seed}. Both sides use the game CPU; 8,000 LP, 5-card hands, no relics or curses.`,
    `Win rate = (wins + draws/2) / finished duels against its own tier. Duels past turn ${settings.maxTurns} count as draws. Run time ${fmtTime(run.seconds)} on ${run.workers} workers.`,
  ].join("\n");
  const body = textTable(rows);
  const csvText =
    [
      [
        "tier",
        "character",
        "deck_id",
        "win_rate_pct",
        "wins",
        "losses",
        "draws",
        "turn_cap_draws",
        "failed",
      ].join(","),
      ...rows.map(({ tier, character, deckId, record: r }) =>
        [
          tier,
          character,
          deckId,
          csvRate(r.all),
          r.all.w,
          r.all.l,
          r.all.d,
          r.capped,
          r.failed,
        ]
          .map(csvCell)
          .join(","),
      ),
    ].join("\r\n") + "\r\n";
  const pairings = run.results.map(({ a, b, games }) => ({
    tier: decks[a].tier,
    a: decks[a].deckId,
    aCharacter: decks[a].character,
    b: decks[b].deckId,
    bCharacter: decks[b].character,
    aWins: games.filter((g) => g.result === "win").length,
    bWins: games.filter((g) => g.result === "loss").length,
    draws: games.filter((g) => g.result === "draw").length,
    failed: games.filter((g) => g.result === "failed").length,
  }));
  const json = {
    mode: "full",
    scope: "within-tier",
    includesTier4: counts[3] > 0,
    createdAt: new Date().toISOString(),
    source,
    seed,
    settings,
    seconds: run.seconds,
    workers: run.workers,
    totalDuels: run.total,
    decks: rows,
    pairings,
  };
  return { header, body, csvText, json };
}

// Custom-entry report parts. decks[0] is the custom deck; decks[1..] the opponents.
export function customReport({
  decks,
  run,
  settings,
  source,
  seed,
  name,
  file,
  custom,
}) {
  const opponents = decks.length - 1;
  const games = settings.customGamesPerMatchup;
  const r = tally(decks, run.results, 0)[0];
  const opponentRows = run.results
    .map(({ b, games }) => {
      const record = { w: 0, l: 0, d: 0 };
      for (const g of games) if (short[g.result]) record[short[g.result]]++;
      return {
        tier: decks[b].tier,
        characterId: decks[b].characterId,
        character: decks[b].character,
        deckId: decks[b].deckId,
        record,
        failed: games.filter((g) => g.result === "failed").length,
        capped: games.filter((g) => g.capped).length,
      };
    })
    .sort((x, y) => x.tier - y.tier || x.character.localeCompare(y.character));
  const header = [
    `Deck balance simulation — custom entry (${new Date().toLocaleString()})`,
    `Deck: ${file || name}`,
    `${opponents} opponent decks (T4 excluded) from ${source}; ${games} duels each, ${run.total} total, seed ${seed}.`,
    `Both sides use the game CPU; 8,000 LP, 5-card hands, no relics or curses. Win rate counts draws as half; duels past turn ${settings.maxTurns} count as draws. Run time ${fmtTime(run.seconds)}.`,
  ].join("\n");
  const summary =
    [1, 2, 3]
      .map((t) => `vs T${t}: ${pct(r[t])}  (${r[t].w}-${r[t].l}-${r[t].d})`)
      .join("\n") +
    `\nOverall: ${pct(r.all)}  (${r.all.w}-${r.all.l}-${r.all.d})${r.capped ? `, ${r.capped} turn-cap draws` : ""}${r.failed ? `, ${r.failed} failed` : ""}`;
  const body = `${summary}\n\nPer opponent:\n${opponentRows.map((o) => `  T${o.tier} ${o.character.padEnd(28)} ${pct(o.record).padStart(7)}  ${o.record.w}-${o.record.l}-${o.record.d}`).join("\n")}`;
  const csvText =
    [
      "tier,opponent,deck_id,win_rate_pct,wins,losses,draws,failed",
      ...opponentRows.map((o) =>
        [
          o.tier,
          o.character,
          o.deckId,
          csvRate(o.record),
          o.record.w,
          o.record.l,
          o.record.d,
          o.failed,
        ]
          .map(csvCell)
          .join(","),
      ),
    ].join("\r\n") + "\r\n";
  const json = {
    mode: "custom",
    createdAt: new Date().toISOString(),
    name,
    deck: { file: file || null, ...custom },
    source,
    seed,
    settings,
    seconds: run.seconds,
    workers: run.workers,
    totalDuels: run.total,
    record: r,
    opponents: opponentRows,
  };
  return { header, body, csvText, json };
}

// Report names: deck-sim-<kind>-<local time>, as the PC tool names its run folders and files.
export function reportStamp(now = new Date()) {
  const two = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}_${two(now.getHours())}-${two(now.getMinutes())}-${two(now.getSeconds())}`;
}
export const customKind = (name) => `custom-${name.replace(/[^\w-]+/g, "_")}`;
