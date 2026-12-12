// Ultimate Collector turn clock, pauses and the prize screen's deck view (CITYDRIVER, user 2026-11-24). The rooms
// Worker runs the clock (multiplayer/cloudflare/hub.mjs): plays add time, a timeout loses only that duel, and a pause the
// opponent accepted freezes the clock. These helpers only draw it, so they stay cheap: no timers or DOM of their own.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]
  );
// The timer turns red at a minute left.
export const LOW_TIME = 60000;
// Mirrors PAUSE_RETRY in hub.mjs: how long a declined asker waits before asking again.
export const PAUSE_RETRY = 60000;
const DECLINED_NOTICE_MS = 5000; // the asker sees "declined" for the first 5 s of the retry wait
const DEFAULT_PAUSE_MS = 180000; // 3 minutes, when the Worker sends no allowance
// m:ss for a number of ms, counting up to the next full second
export const clockText = ms => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};
// true once the clock is at or below LOW_TIME (compared in whole seconds so it matches the display)
export const isLow = ms => Math.ceil(ms / 1000) * 1000 <= LOW_TIME;
// The pause as one player sees it, or null when the server has no pauses (older Worker, Draft rooms).
// `pause` is the Worker's pause record: left[seat] pauses left, until = pause end time, ask = pending request {seat, until},
// retryAt[seat], asks[seat], from, by = who paused, time = allowance in ms; `seat` is this player's seat.
export function pauseInfo(pause, now, seat) {
  if (!pause || !Array.isArray(pause.left)) return null;
  const paused = pause.until != null && pause.until > now,
    ask = pause.ask && pause.ask.until > now ? pause.ask : null,
    left = pause.left[seat] ?? 0;
  const retry = pause.retryAt?.[seat] || 0,
    declined = !paused && !ask && retry > now && retry - now > PAUSE_RETRY - DECLINED_NOTICE_MS;
  return {
    paused,
    mine: paused && pause.by === seat,
    remaining: paused ? pause.until - now : 0,
    asking: !!ask && ask.seat === seat,
    asked: !!ask && ask.seat !== seat,
    askLeft: ask ? ask.until - now : 0,
    left,
    declined,
    canAsk: !paused && !ask && left > 0 && (pause.asks?.[seat] ?? 1) > 0 && now >= retry,
    time: pause.time || DEFAULT_PAUSE_MS
  };
}
// Allowance an away opponent has used, leaving out time inside an accepted pause (the hub never charges it).
export function awayCharged(now, chargeFrom, pause) {
  let away = Math.max(0, now - chargeFrom);
  if (pause?.from != null && pause.until != null) {
    const pausedFrom = Math.max(pause.from, chargeFrom),
      pausedUntil = Math.min(now, pause.until);
    if (pausedUntil > pausedFrom) away -= pausedUntil - pausedFrom;
  }
  return away;
}
// The bar at the top of the duel: an ask to answer, the asker waiting, or the running pause. `key` changes only when
// the buttons change, so the caller redraws the bar then and only updates the countdown every second.
export function pauseBar(info) {
  if (!info) return null;
  if (info.asked)
    return {
      key: 'asked',
      text: 'Your opponent asks for a pause of up to 3 minutes.',
      buttons: [
        ['Accept', 'pause-accept'],
        ['Decline', 'pause-decline']
      ]
    };
  if (info.asking) return { key: 'asking', text: 'Pause requested. Waiting for your opponent…', buttons: [] };
  if (info.paused)
    return {
      key: info.mine ? 'mine' : 'theirs',
      text: 'Duel paused',
      clock: clockText(info.remaining),
      buttons: info.mine ? [['Resume', 'pause-resume']] : []
    };
  if (info.declined) return { key: 'declined', text: 'Your opponent declined the pause.', buttons: [] };
  return null;
}
// Inner HTML of the pause bar; buttons carry data-collector actions handled in collector-ui.js.
export function pauseBarMarkup(bar) {
  return `<span class="collector-pause-text">${esc(bar.text)}</span>${bar.clock ? ` <b class="collector-pause-clock">${bar.clock}</b>` : ''}${bar.buttons.map(([label, action]) => `<button type="button" data-collector="${action}">${esc(label)}</button>`).join('')}`;
}
const TYPE_MONSTER = 1; // EDOPro card type bits
const TYPE_SPELL = 2;
// Your own deck on the prize screen, so you pick cards that fit it: one tile per card with its copies, Monsters,
// then Spells, then Traps, each by name. Tapping a tile opens the card (data-collector="inspect").
// `badge(card)` adds a mark to each tile: the prize screen passes the Limited / Semi-limited icon (CITYDRIVER, 2026-11-26).
export function ownDeckMarkup(deck, lookup, image, badge = () => '') {
  const kind = card => (card?.data?.type & TYPE_MONSTER ? 0 : card?.data?.type & TYPE_SPELL ? 1 : 2);
  const section = (title, ids) => {
    const counts = new Map();
    for (const id of ids || []) counts.set(id, (counts.get(id) || 0) + 1);
    const rows = [...counts]
      .map(([id, n]) => ({ id, n, c: lookup(id) }))
      .sort((a, b) => kind(a.c) - kind(b.c) || String(a.c?.name || '').localeCompare(String(b.c?.name || '')));
    return `<h3>${esc(title)} <span>${(ids || []).length}</span></h3>${rows.length ? `<div class="cardgrid collector-own-grid">${rows.map(({ id, n, c }) => `<button class="cardbtn" data-collector="inspect" data-id="${id}">${badge(c)}<img src="${image(id)}" loading="lazy" draggable="false" alt=""><span>${esc(c?.name || '')}</span>${n > 1 ? `<b class="collector-own-count">×${n}</b>` : ''}</button>`).join('')}</div>` : ''}`;
  };
  return `<section class="collector-own-deck" aria-label="Your deck">${section('Main Deck', deck?.main)}${deck?.side?.length ? section('Side Deck', deck.side) : ''}${deck?.extra?.length ? section('Fusion Deck', deck.extra) : ''}</section>`;
}
