// Room list (user, 2026-11-26; built 2026-11-27 for the release after v0.2.47). A host may list a lobby under a name
// ("Show in room list" next to Host); each Join screen shows the listed rooms still waiting for players, on this game
// version. Tag, Draft Duels and Ultimate Collector share this. Listed is the default (user, 2026-12-07: a live test
// showed the list works but stays empty because few hosts ticked the box); unticking it, which is remembered, makes a
// private room: code only.
// The list is fetched when a Join screen opens, on Refresh, and every LIST_REFRESH while that screen stays open.
// Layout (user, 2026-11-27): a 3×3 grid, PAGE_SIZE rooms per page with page buttons, sorted by connection quality. The
// rooms Worker estimates each room's ping from distance (registry.mjs estimatePing); a room keeps the estimate it had
// when this search first saw it, so the order never jumps between refreshes. Players see signal bars, never a number.
// Spectating (user, 2026-12-07): every Join screen asks with watch:true, so full or playing rooms come too, marked
// `watch`. They are listed after the open rooms with a Watch tag, and their button sends "watch-listed" instead of
// "join-listed" (spectate-ui.js), so a room that fills up between refreshes is watched, never joined.
// Imported by tag-ui.js, draft-ui.js, draft-character-select.js and collector-ui.js.
// localStorage 'ygo-room-listing' = {listed, name}: the host's "Show in room list" choice and room name (key must stay).
const KEY = 'ygo-room-listing',
  NAME_MAX = 24;
// Refresh interval in ms and rooms per page (the 3x3 grid).
export const LIST_REFRESH = 20000,
  PAGE_SIZE = 9;
// Escapes text for HTML.
const esc = text =>
  String(text ?? '').replace(
    /[&<>"']/g,
    character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]
  );
// Strips control characters and < >, collapses spaces and cuts to NAME_MAX characters.
export const cleanRoomName = name =>
  String(name ?? '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
// The saved choice; listed is true unless the host switched it off.
export function listingChoice() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    return {
      listed: saved.listed !== false,
      name: typeof saved.name === 'string' ? saved.name.slice(0, NAME_MAX) : ''
    };
  } catch {
    return { listed: true, name: '' };
  }
}
// Saves the choice to localStorage (ignored when storage is blocked).
function saveChoice(choice) {
  try {
    localStorage.setItem(KEY, JSON.stringify(choice));
  } catch {}
}
// The host's choice, sent with host/create. An empty name falls back to `fallback` (the host's duelist name).
export function listingBody(fallback = '') {
  const choice = listingChoice();
  if (!choice.listed) return {};
  const name = cleanRoomName(choice.name) || cleanRoomName(fallback);
  return name ? { listed: true, name } : {};
}
// The checkbox and name box shown next to Host. They keep their own state, so screens need no handlers for them.
export function listingFields() {
  const choice = listingChoice();
  return `<span class="room-listing"><label><input type="checkbox" class="room-listed-box" ${choice.listed ? 'checked' : ''}> <span>Show in room list</span></label><input class="room-name-input" maxlength="${NAME_MAX}" placeholder="Room name" aria-label="Room name" value="${esc(choice.name)}" ${choice.listed ? '' : 'hidden'}></span>`;
}
// Listeners are on document (delegated) and installed once, so any screen that renders listingFields works.
let wired = false;
// Installs the delegated listeners once: the "listed" box shows the name field, and both are saved as typed.
function wire() {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  document.addEventListener('change', e => {
    const box = e.target;
    if (!box?.classList?.contains('room-listed-box')) return;
    const field = box.closest('.room-listing')?.querySelector('.room-name-input');
    saveChoice({ ...listingChoice(), listed: box.checked });
    if (field) {
      field.hidden = !box.checked;
      if (box.checked) field.focus();
    }
  });
  document.addEventListener('input', e => {
    const field = e.target;
    if (!field?.classList?.contains('room-name-input')) return;
    saveChoice({ ...listingChoice(), name: field.value.slice(0, NAME_MAX) });
  });
}
wire();
// Signal bars (user, 2026-11-27): 3 green up to 60 ms, 2 yellow up to 150 ms, 1 red above; grey and empty when unknown.
// 0 unknown, 1 weak, 2 fair, 3 good.
const GOOD_PING = 60;
const FAIR_PING = 150;
export function signalLevel(ping) {
  return !Number.isFinite(ping) ? 0 : ping <= GOOD_PING ? 3 : ping <= FAIR_PING ? 2 : 1;
}
// Text for screen readers and the tooltip, indexed by signal level.
const SIGNAL_LABEL = ['Connection unknown', 'Weak connection', 'Fair connection', 'Good connection'];
// Three-bar icon markup for a ping in ms.
export function signalBars(ping) {
  const level = signalLevel(ping),
    label = SIGNAL_LABEL[level];
  return `<span class="room-signal room-signal-${level}" role="img" aria-label="${label}" title="${label}">${[1, 2, 3].map(bar => `<i class="${bar <= level ? 'on' : ''}"></i>`).join('')}</span>`;
}
// One line of details per room: duelist, players, options. `content` gives character names and sprites.
function roomDetails(room, content) {
  const character = content?.characters?.[room.character],
    parts = [];
  if (room.host && room.host !== character?.name) parts.push(esc(room.host));
  if (character) parts.push(esc(character.name));
  if (room.size) parts.push(room.size === 4 ? `<span>2v2</span> · ${room.players}/4` : `${room.players}/${room.size}`);
  if (room.easy) parts.push('<span>Easy</span>');
  else if (Number.isInteger(room.level)) parts.push(`<span>LVL</span> ${room.level}`);
  if (room.noRelics) parts.push('<span>No relics</span>');
  if (room.starterRelics) parts.push('<span>Starter relics</span>');
  return parts.join(' · ');
}
// One Join screen's search: the rooms, each room's first ping, and the page shown. `attr` is the screen's action
// attribute (data-tag or data-collector): rooms send "join-listed" with data-code, "room-refresh" reloads and
// "room-page" with data-page turns the page.
export class RoomBrowser {
  constructor() {
    this.reset();
  }
  reset() {
    this.rooms = null;
    this.pings = new Map();
    this.page = 0;
  }
  // Takes the Worker's room list (or an Error). Keeps the first ping seen per room code so the order stays steady;
  // open rooms come before watch-only rooms, then by ping, then by name.
  update(rooms) {
    if (rooms instanceof Error || !Array.isArray(rooms)) {
      this.rooms = rooms instanceof Error ? rooms : Error('Room list unavailable.');
      return;
    }
    for (const room of rooms)
      if (!this.pings.has(room.code)) this.pings.set(room.code, Number.isFinite(room.ping) ? room.ping : null);
    // A room's measured ping (unknown ones last).
    const ping = room => this.pings.get(room.code) ?? Infinity;
    this.rooms = rooms
      .slice()
      .sort(
        (a, b) =>
          (a.watch ? 1 : 0) - (b.watch ? 1 : 0) || ping(a) - ping(b) || String(a.name).localeCompare(String(b.name))
      );
    this.page = Math.min(this.page, this.pages() - 1);
  }
  pages() {
    return Array.isArray(this.rooms) ? Math.max(1, Math.ceil(this.rooms.length / PAGE_SIZE)) : 1;
  }
  setPage(page) {
    this.page = Math.max(0, Math.min(this.pages() - 1, Number(page) || 0));
  }
  // HTML for the list; `attr` is the data attribute name the screen listens to for its actions.
  markup(content, attr) {
    const rooms = this.rooms;
    let body;
    if (rooms === null) body = '<p class="room-list-note">Loading open rooms…</p>';
    else if (rooms instanceof Error) body = '<p class="room-list-note">The room list is not available right now.</p>';
    else if (!rooms.length)
      body = '<p class="room-list-note">No open rooms right now. Host one, or enter a code below.</p>';
    else {
      const shown = rooms.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE),
        pages = this.pages();
      body =
        `<ul>${shown
          .map(room => {
            const character = content?.characters?.[room.character],
              watch = room.watch === true;
            return `<li${watch ? ' class="room-watch"' : ''}><button ${attr}="${watch ? 'watch-listed' : 'join-listed'}" data-code="${esc(room.code)}">${signalBars(this.pings.get(room.code))}${watch ? '<span class="room-watch-tag">Watch</span>' : ''}${character ? `<img src="assets/${esc(character.sprite)}" alt="">` : ''}<strong>${esc(room.name)}</strong><small>${roomDetails(room, content)}</small></button></li>`;
          })
          .join('')}</ul>` +
        (pages > 1
          ? `<nav class="room-pages"><button ${attr}="room-page" data-page="${this.page - 1}" aria-label="Previous page" ${this.page ? '' : 'disabled'}>‹</button><span>${this.page + 1} / ${pages}</span><button ${attr}="room-page" data-page="${this.page + 1}" aria-label="Next page" ${this.page < pages - 1 ? '' : 'disabled'}>›</button></nav>`
          : '');
    }
    return `<section class="room-list"><header><h3>Open rooms</h3><button ${attr}="room-refresh" aria-label="Refresh">Refresh</button></header>${body}</section>`;
  }
}
