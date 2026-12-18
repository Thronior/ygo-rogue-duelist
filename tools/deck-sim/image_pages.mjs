// The deck sim's result image layouts as HTML pages, shared by the PC tool (custom_image.mjs and
// tier_images.mjs screenshot them with Edge) and the phone app (draws them onto a canvas). No Node
// imports. asset(rel) turns a path under android/web into a URL the renderer can load.

export const CUSTOM_SHOW = 8,
  CUSTOM_WIDTH = 1500,
  CUSTOM_PAD = 30,
  CUSTOM_HEAD_H = 214,
  CUSTOM_TIER_H = 484;
export const TIER_COLUMNS = 6,
  TIER_CARD_W = 200,
  TIER_GAP = 18,
  TIER_CARD_H = 352,
  TIER_HEAD_H = 236,
  TIER_PAD = 34;
export const TIER_WIDTH =
  TIER_COLUMNS * TIER_CARD_W + (TIER_COLUMNS - 1) * TIER_GAP + TIER_PAD * 2;

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const rateOf = (x) =>
  x && x.w + x.l + x.d ? (x.w + x.d / 2) / (x.w + x.l + x.d) : null;
const pct = (x) => {
  const r = rateOf(x);
  return r === null ? "—" : `${(r * 100).toFixed(1)}%`;
};
const pct0 = (x) => {
  const r = rateOf(x);
  return r === null ? "—" : `${Math.round(r * 100)}%`;
};
// Red under 40%, gold around 50%, green over 60% (lightness 62% on the matchup image, 66% on the tier images).
const hue = (r) => Math.max(0, Math.min(120, ((r - 0.25) / 0.5) * 120));
const customColor = (x) => {
  const r = rateOf(x);
  return r === null ? "#9fb3b8" : `hsl(${hue(r)} 70% 62%)`;
};
const tierColor = (x) => {
  const r = rateOf(x);
  return r === null ? "#9fb3b8" : `hsl(${hue(r)} 70% 66%)`;
};

// A character's portrait and background paths under android/web. exists(rel) says whether a file is there.
export function portraitPaths(meta, id, exists) {
  const c = meta.characters?.[id] || {};
  const fallback = `character-backgrounds/${id}.jpg`;
  const background =
    c.background ||
    (exists(`assets/${fallback}`)
      ? fallback
      : "character-select-background.png");
  return {
    sprite: c.sprite ? `assets/${c.sprite}` : null,
    background: `assets/${background}`,
  };
}

// The deck's face: its most-played monsters, then anything else, five distinct card IDs.
export function keyCardIds(main, cards) {
  const count = new Map();
  for (const id of main) count.set(id, (count.get(id) || 0) + 1);
  const monster = (id) => (Number(cards.get(id)?.data?.type) & 1) === 1;
  return [...count.keys()]
    .sort(
      (a, b) =>
        monster(b) - monster(a) ||
        count.get(b) - count.get(a) ||
        (cards.get(b)?.data?.attack ?? 0) - (cards.get(a)?.data?.attack ?? 0),
    )
    .slice(0, 5);
}

export function customPage(report, look, asset) {
  const r = report.record,
    when = new Date(report.createdAt || Date.now()).toLocaleDateString(
      undefined,
      { year: "numeric", month: "long", day: "numeric" },
    );
  const games =
    report.settings?.customGamesPerMatchup ?? report.settings?.gamesPerMatchup;
  const stat = (label, x, big = false) =>
    `<div class="stat${big ? " big" : ""}"><span>${label}</span><b style="color:${customColor(x)}">${pct(x)}</b><small>${x.w}-${x.l}-${x.d}</small></div>`;
  // Tier rating: the tier whose win rate is closest to 50% (ties go to the higher tier); FAIL when none is within 40-60%.
  const rated = [3, 2, 1]
    .map((t) => ({ t, rate: rateOf(r[t]) }))
    .filter((x) => x.rate !== null)
    .sort((a, b) => Math.abs(a.rate - 0.5) - Math.abs(b.rate - 0.5))[0];
  const tierOk = rated && rated.rate >= 0.4 && rated.rate <= 0.6;
  const rating = `<div class="stat big rating"><span>Tier rating</span><b style="color:${tierOk ? "#efca79" : "#f0705f"}">${tierOk ? `T${rated.t}` : "FAIL"}</b><small>${tierOk ? `${pct(r[rated.t])} vs Tier ${rated.t}` : "no tier within 40-60%"}</small></div>`;
  const row = (o, i) => {
    const p = look.portrait(o),
      rate = rateOf(o.record) ?? 0;
    return `<div class="line"><i>${i + 1}</i><div class="face" style="background-image:url('${p.background}')">${p.sprite ? `<img src="${p.sprite}">` : ""}</div>
      <span>${esc(o.character)}</span><div class="bar"><div style="width:${rate * 100}%;background:${customColor(o.record)}"></div><em></em></div><b style="color:${customColor(o.record)}">${pct0(o.record)}</b></div>`;
  };
  const tiers = [1, 2, 3]
    .filter((t) => report.opponents.some((o) => o.tier === t))
    .map((tier) => {
      const rows = report.opponents
        .filter((o) => o.tier === tier)
        .sort((a, b) => (rateOf(b.record) ?? -1) - (rateOf(a.record) ?? -1));
      const t = r[tier];
      return `<section class="tier">
      <h2>Tier ${tier} <small>· ${pct(t)} vs ${rows.length} decks (${t.w}-${t.l}-${t.d})</small></h2>
      <div class="two"><div><div class="label good">▲ Best ${Math.min(CUSTOM_SHOW, rows.length)}</div>${rows.slice(0, CUSTOM_SHOW).map(row).join("")}</div>
      <div><div class="label bad">▼ Worst ${Math.min(CUSTOM_SHOW, rows.length)}</div>${rows.slice(-CUSTOM_SHOW).reverse().map(row).join("")}</div></div></section>`;
    });
  const height = CUSTOM_PAD * 2 + CUSTOM_HEAD_H + tiers.length * CUSTOM_TIER_H;
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:"YGO Display";src:url('${asset("assets/fonts/BebasNeue-Regular.ttf")}')}
    *{box-sizing:border-box}
    html,body{margin:0;width:${CUSTOM_WIDTH}px;height:${height}px;overflow:hidden}
    body{font-family:Arial,sans-serif;color:#e8f3f1;background:radial-gradient(ellipse at 50% 0,#1d5360cc,#020911f2 70%),url('${asset("assets/character-select-background.png")}') center/cover;padding:${CUSTOM_PAD}px}
    header{height:${CUSTOM_HEAD_H - 22}px;display:flex;justify-content:space-between;align-items:center;gap:24px;margin-bottom:22px;border-bottom:2px solid #aa9b6088}
    .who{display:flex;align-items:center;gap:22px}
    .logo{height:104px}
    h1{font-family:"YGO Display",Georgia,serif;font-weight:normal;font-size:64px;letter-spacing:3px;margin:0;color:#efca79;text-shadow:0 3px 12px #000;line-height:1;max-width:520px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    header p{margin:4px 0 8px;font-size:15px;opacity:.8}
    .keys{display:flex;gap:6px}.keys img{height:74px;border-radius:3px;box-shadow:0 3px 8px #000}
    .stats{display:flex;gap:12px}
    .stat{width:132px;text-align:center;background:#0a1d26cc;border:2px solid #628994;border-radius:8px;padding:10px 6px}
    .stat.big{width:180px;border-color:#efca79}
    .stat span{display:block;font-size:12px;letter-spacing:2px;text-transform:uppercase;opacity:.75}
    .stat b{display:block;font-family:"YGO Display",Georgia,serif;font-weight:normal;font-size:46px;line-height:1.1;text-shadow:0 2px 6px #000}
    .stat.big b{font-size:66px}
    .stat small{font-size:13px;opacity:.7}
    .tier{height:${CUSTOM_TIER_H}px}
    h2{font-family:"YGO Display",Georgia,serif;font-weight:normal;font-size:38px;letter-spacing:2px;margin:0;color:#efca79}
    h2 small{color:#e8f3f1;opacity:.8;font-size:.6em;letter-spacing:1px}
    .label{font-size:13px;letter-spacing:2px;text-transform:uppercase;font-weight:bold;margin:10px 0 6px}
    .label.good{color:#8fe08f}.label.bad{color:#f08a7a}
    .two{display:grid;grid-template-columns:1fr 1fr;gap:28px}
    .line{display:flex;align-items:center;gap:10px;height:46px;margin-bottom:4px;background:#0a1d26b3;border-radius:6px;padding:3px 12px 3px 6px}
    .line i{width:22px;text-align:right;font-style:normal;opacity:.6;font-size:13px}
    .face{width:40px;height:40px;border-radius:50%;border:2px solid #aa9b60;background-size:cover;background-position:center;position:relative;overflow:hidden;flex:none}
    .face img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 12%}
    .line span{width:190px;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .bar{flex:1;height:14px;background:#ffffff14;border-radius:7px;position:relative;overflow:hidden}.bar div{height:100%;border-radius:7px}
    .bar em{position:absolute;left:50%;top:0;bottom:0;border-left:1px dashed #ffffff66}
    .line b{width:52px;text-align:right;font-family:"YGO Display",Georgia,serif;font-weight:normal;font-size:28px}
  </style></head><body>
    <header>
      <div class="who"><img class="logo" src="${asset("assets/rogue-duelist-logo.png")}">
        <div><h1>${esc(report.name || "Custom deck")}</h1>
        <p>Custom entry · ${report.opponents.length} opponent decks · ${games} duels each · ${when}</p>
        <div class="keys">${look
          .keyCards(report.deck?.main || [])
          .map((src) => `<img src="${src}">`)
          .join("")}</div></div></div>
      <div class="stats">${rating}${[1, 2, 3].map((t) => stat(`vs Tier ${t}`, r[t])).join("")}</div>
    </header>
    ${tiers.join("")}
  </body></html>`;
  return { html, height };
}

// A tier's decks, best win rate first.
const tierRanking = (report, tier) =>
  report.decks
    .filter((d) => d.tier === tier)
    .sort(
      (a, b) => (rateOf(b.record.all) ?? -1) - (rateOf(a.record.all) ?? -1),
    );

// Places each deck moved in its tier since `previous` (an older full-list report): +n up, -n down,
// 0 unchanged, null when the deck was not in that tier then (NEW). Matched by deck ID, or by
// character when the ID changed (each character has one deck per tier).
export function rankMoves(report, previous, tier) {
  if (!previous) return null;
  const before = tierRanking(previous, tier),
    byId = new Map(),
    byChar = new Map();
  before.forEach((d, i) => {
    if (d.deckId) byId.set(d.deckId, i);
    if (!byChar.has(d.characterId)) byChar.set(d.characterId, i);
  });
  return tierRanking(report, tier).map((d, i) => {
    const was = byId.get(d.deckId) ?? byChar.get(d.characterId);
    return was === undefined ? null : was - i;
  });
}

// previous: optional older full-list report; each card then shows how many places it moved since it.
export function tierPage(report, tier, look, asset, previous = null) {
  // Within-tier reports (the current full list) have one number per deck; older all-tier reports
  // also show the vs-T1/T2/T3 chips.
  const withinTier = report.scope === "within-tier";
  const cardH = withinTier ? TIER_CARD_H - 34 : TIER_CARD_H;
  const decks = tierRanking(report, tier);
  const moves = rankMoves(report, previous, tier);
  const move = (i) => {
    if (!moves) return "";
    const m = moves[i];
    if (m === null) return '<div class="move new">NEW</div>';
    if (m === 0) return '<div class="move same">–</div>';
    return `<div class="move ${m > 0 ? "up" : "down"}">${m > 0 ? "▲" : "▼"}${Math.abs(m)}</div>`;
  };
  const prevWhen =
    previous &&
    new Date(previous.createdAt || 0).toLocaleDateString(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  const prevGames = previous?.settings?.gamesPerMatchup;
  const legend = previous
    ? `<br>▲▼ = places moved since the ${prevWhen} run${prevGames ? ` (${prevGames} duel${prevGames === 1 ? "" : "s"} per pairing)` : ""} · grey – unchanged · NEW = not in that run.`
    : "";
  const rows = Math.ceil(decks.length / TIER_COLUMNS);
  const height = TIER_HEAD_H + rows * cardH + (rows - 1) * TIER_GAP + TIER_PAD;
  const when = new Date(report.createdAt || Date.now()).toLocaleDateString(
    undefined,
    { year: "numeric", month: "long", day: "numeric" },
  );
  const games = report.settings?.gamesPerMatchup ?? 10;
  const cards = decks
    .map((d, i) => {
      const p = look(d.characterId),
        r = d.record;
      const chip = (t) =>
        `<div class="chip"><span>vs T${t}</span><b style="color:${tierColor(r[t])}">${pct(r[t])}</b></div>`;
      return `<div class="card">
      <div class="rank">${i + 1}</div>${move(i)}
      <div class="art" style="background-image:url('${p.background}')">${p.sprite ? `<img src="${p.sprite}">` : `<em>${esc(d.character)}</em>`}${
        // Ultimate Collector decks borrow another character's portrait, so they carry the collector's name.
        p.sprite && String(d.deckId || "").startsWith("collector-")
          ? `<div class="name">${esc(d.character)}</div>`
          : ""
      }</div>
      <div class="overall" style="color:${tierColor(r.all)}">${pct(r.all)}</div>
      ${withinTier ? "" : `<div class="chips">${[1, 2, 3].map(chip).join("")}</div>`}
      <div class="wld">${r.all.w}-${r.all.l}-${r.all.d}</div>
    </div>`;
    })
    .join("");
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
    @font-face{font-family:"YGO Display";src:url('${asset("assets/fonts/BebasNeue-Regular.ttf")}')}
    *{box-sizing:border-box}
    html,body{margin:0;width:${TIER_WIDTH}px;height:${height}px;overflow:hidden}
    body{font-family:Arial,sans-serif;color:#e8f3f1;background:radial-gradient(ellipse at 50% 0,#1d5360cc,#020911f2 70%),url('${asset("assets/character-select-background.png")}') center/cover;padding:${TIER_PAD}px}
    header{height:${TIER_HEAD_H - TIER_PAD}px;display:flex;align-items:center;gap:28px}
    header img{height:120px}
    h1{font-family:"YGO Display",Georgia,serif;font-weight:normal;font-size:76px;letter-spacing:3px;margin:0;color:#efca79;text-shadow:0 3px 12px #000;line-height:1}
    h1 small{font-size:40px;color:#e8f3f1;letter-spacing:2px}
    header p{margin:8px 0 0;font-size:16px;opacity:.85;line-height:1.5}
    .grid{display:grid;grid-template-columns:repeat(${TIER_COLUMNS},${TIER_CARD_W}px);gap:${TIER_GAP}px}
    .card{height:${cardH}px;position:relative;border:6px solid #aa9b60;border-radius:6px;background:linear-gradient(160deg,#173845,#0b1c24);box-shadow:0 6px 18px #000c;padding:8px;display:flex;flex-direction:column;align-items:stretch}
    .rank{position:absolute;top:-4px;left:-4px;z-index:2;min-width:42px;height:42px;padding:0 6px;border-radius:0 0 12px 0;background:#efca79;color:#211907;font-family:"YGO Display",Georgia,serif;font-size:30px;display:grid;place-items:center}
    .move{position:absolute;top:-4px;right:-4px;z-index:2;min-width:42px;height:42px;padding:0 8px;border-radius:0 0 0 12px;font-family:"YGO Display",Georgia,serif;font-size:28px;letter-spacing:1px;display:grid;place-items:center;box-shadow:0 2px 6px #0009}
    .move.up{background:#5fc96a;color:#06240b}
    .move.down{background:#e2604f;color:#2a0805}
    .move.same{background:#53666c;color:#e8f3f1}
    .move.new{background:#62b8e8;color:#04202e}
    .art{height:186px;border:3px ridge #758990;background-size:cover;background-position:center;position:relative;overflow:hidden;display:grid;place-items:center}
    .art img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:50% 12%}
    .art em{font-style:normal;font-weight:bold;text-align:center;padding:6px;text-shadow:0 2px 4px #000}
    .art .name{position:absolute;left:0;right:0;bottom:0;z-index:1;padding:14px 6px 5px;background:linear-gradient(transparent,#020911e6 45%);font-family:"YGO Display",Georgia,serif;font-size:22px;letter-spacing:1px;line-height:1;text-align:center;color:#efca79;text-shadow:0 2px 4px #000;overflow-wrap:anywhere;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
    .overall{font-family:"YGO Display",Georgia,serif;font-size:58px;line-height:1;text-align:center;margin:10px 0 6px;text-shadow:0 2px 6px #000}
    .chips{display:grid;grid-template-columns:repeat(3,1fr);gap:4px}
    .chip{background:#0a1d26;border:1px solid #628994;border-radius:4px;text-align:center;padding:4px 0}
    .chip span{display:block;font-size:10px;letter-spacing:1px;text-transform:uppercase;opacity:.75}
    .chip b{font-size:14px}
    .wld{text-align:center;font-size:12px;opacity:.7;margin-top:6px}
  </style></head><body>
    <header><img src="${asset("assets/rogue-duelist-logo.png")}">
      <div>${
        withinTier
          ? `<h1>Tier ${tier} decks <small>· win rate vs Tier ${tier}</small></h1>
      <p>${decks.length} decks ranked by win rate against the other Tier ${tier} decks (${when}). ${games} duel${games === 1 ? "" : "s"} per pairing, both sides played by the game CPU.<br>
      Win rate = (wins + draws/2) / duels · W-L-D below.${legend}</p>`
          : `<h1>Tier ${tier} decks <small>· overall win rate</small></h1>
      <p>${decks.length} decks ranked by win rate against every T1–T3 deck (${when}). ${games} duels per pairing, both sides played by the game CPU.<br>
      Big number = overall · chips = vs each tier · win rate = (wins + draws/2) / duels · W-L-D below.${legend}</p>`
      }</div>
    </header>
    <div class="grid">${cards}</div>
  </body></html>`;
  return { html, height };
}
