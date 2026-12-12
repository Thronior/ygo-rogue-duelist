// Imported by collector-ui.js, draft-ui.js, mobile.js, spectate-ui.js, tag-session.js and tag-ui.js.
// Online text chat (user, 2026-11-30): a speech-bubble button on every online screen opens a chat window over the
// screen. Tag rooms carry messages on the partner link (tag-session.js), Draft and Ultimate Collector rooms on the room
// hub (collector-ui.js, multiplayer/cloudflare/hub.mjs). The rules (cleaning, limits, rate) live in chat-core.js.
//
// One button for the whole room (never re-created by a screen redraw, so the badge never flickers). Each screen names
// its place (data-place): the button sits in the screen's chat slot when it has one, else it floats where mobile.css
// puts that place in portrait or landscape. Duels draw their own square button in the Log/Options stack
// (chatDuelButton) and hide this one.
//
// Security: messages, names and the room code reach the page only through textContent / createTextNode, and
// attributes only through setAttribute with our own strings. innerHTML is used for the fixed icons alone. Player text
// carries data-no-i18n, so the translator never rewrites it or reads {0} in it. No links, no emoji or image markup.
//
// Team chat (POKE2950 on Discord, user 2026-12-08): in a 2v2 Draft room a Team/All switch beside the text box sends a
// line to the partner only (hub.mjs routes it by the registry's teams); team lines show a [Team] tag. Spectators
// (user, 2026-12-08) read and write the room's chat from spectate-ui.js; their lines show as [Spectator] #n, the number
// the room hub gave their socket.
import {
  CHAT_MAX,
  CHAT_HISTORY,
  cleanChat,
  cleanName,
  readChatFrame,
  frameTooLarge,
  newChatId,
  ChatRate,
  ChatLog,
  ChatUnread,
  isSpectatorSeat,
  spectatorNumber,
  spectatorSeat,
  validSender
} from './chat-core.js';
// ICON, CLOSE: fixed SVG icons (the only markup set through innerHTML here).
const ICON =
  '<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 4.5h14A2.5 2.5 0 0 1 21.5 7v8a2.5 2.5 0 0 1-2.5 2.5h-7.5L6.5 21.5v-4H5A2.5 2.5 0 0 1 2.5 15V7A2.5 2.5 0 0 1 5 4.5Z"/><path d="M7.5 9.5h9M7.5 13h6"/></svg>';
const CLOSE =
  '<svg class="navigation-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18"/></svg>';
// Receiving guard of the Tag link: at most INBOUND_BURST lines per INBOUND_WINDOW_MS (ms).
const INBOUND_WINDOW_MS = 1000;
const INBOUND_BURST = 15;
// The badge shows "99+" above this.
const BADGE_MAX = 99;
// Most seats in a room (2v2 Draft).
const MAX_ROOM_SEATS = 4;
// How long (ms) a flashed note stays.
const NOTE_MS = 4000;
// History lines older than this (ms, 24 hours) take the arrival time instead of their own.
const HISTORY_MAX_AGE_MS = 86400000;
// Messages sent with a report.
const REPORT_MESSAGES = 50;
// Longest report error shown, in characters.
const MAX_ERROR_CHARS = 200;
// Longest message the input accepts (the limit lives in chat-core.js).
export const CHAT_MAX_LENGTH = CHAT_MAX;
// button: the one chat button for the room. panel: the chat window (null when closed). place: which screen the room is on
// (see chatPlace). installed: the click handler is attached. note: a passing message under the messages. confirmReport: the
// Report confirmation is showing.
let button = null,
  panel = null,
  place = null,
  installed = false,
  note = null,
  confirmReport = false;
// Team/All switch of a 2v2 Draft room: 'all' (every seat and spectator) or 'team' (the partner only). A new room starts on All.
let channel = 'all';
// log: messages and muted seats. unread: unread count for the badge.
const log = new ChatLog(),
  unread = new ChatUnread();
// rate: limit on our own sending. seq: our frame counter (no meaning outside this module). link: the current room link (see linkFor).
// linkKey: identifies the room; chat is cleared when it changes.
let rate = new ChatRate(),
  seq = 0,
  link = null,
  linkKey = null;
// Receiving side of the Tag link: an honest partner sends at most CHAT_BURST at once, but frames held during a drop
// arrive together, so the guard is looser than the sender's.
let inbound = new ChatRate(INBOUND_WINDOW_MS, INBOUND_BURST);
// mobile.js: enabled() reads the "Online chat" setting, sound() plays the arrival sound, report(payload) uploads.
let config = { enabled: () => true, sound: () => {}, report: null };
// Called by mobile.js once with the three hooks.
export function configureChat({ enabled, sound, report } = {}) {
  if (typeof enabled === 'function') config.enabled = enabled;
  if (typeof sound === 'function') config.sound = sound;
  if (typeof report === 'function') config.report = report;
}
// The unread count on the chat button (capped at "99+"); badgeMarkup hides the badge at 0.
const badgeText = () => (unread.count > BADGE_MAX ? '99+' : String(unread.count));
const badgeMarkup = () => `<span class="online-chat-badge" ${unread.count ? '' : 'hidden'}>${badgeText()}</span>`;

// Which online screen a Tag, Draft or Ultimate Collector UI shows, or null outside a room (character select, room list,
// Join screen, the Collector roster): there is nobody to talk to there. Draft and Collector rooms need their hub.
// Returns one of lobby, duel, pick, deck, shop, reward, trade, end (CSS positions the button per place) or null.
export function chatPlace(ui) {
  if (!ui || ui.alive === false) return null;
  // Spectators (spectate-ui.js): the duel's button while a duel shows, else the watching screen's header.
  if (ui.spectating) return ui.code ? (ui.mode === 'duel' ? 'duel' : 'lobby') : null;
  if (ui.isCollector) {
    const room = ui.room,
      mode = ui.mode;
    if (!room?.code || !ui.hub) return null;
    if (mode === 'duel') return 'duel';
    if (mode === 'waiting' || mode === 'paused' || mode === 'reconnect') return 'lobby';
    if (mode === 'picking') return 'pick';
    if (mode === 'editor' || (mode === 'siding' && ui.draft)) return 'deck';
    if (mode === 'siding') return 'lobby';
    if (['decided', 'result', 'victory', 'prizes', 'shadow'].includes(mode)) return 'end';
    return null;
  }
  if (!ui.session?.code) return null;
  const view = ui.view;
  if (!view || view.phase === 'lobby') return 'lobby';
  if (view.phase === 'duel') return 'duel';
  if (view.trade && view.trade.status !== 'idle') return 'trade';
  if (view.phase === 'complete' || view.phase === 'gameover') return 'end';
  if (view.phase === 'shop' && view.run?.cursed_offer) return 'reward';
  if (ui.tab === 'deck') return 'deck';
  return view.phase === 'shop' ? 'shop' : 'pick';
}

// The room's chat link. Seats and names come from the room (the hub's own seat record, the Tag seat), never from a
// message. `ready` is false while the partner is away, or for a hub that predates chat (it never says chat:1).
// teams: a 2v2 Draft player's link, which offers the Team/All switch once the hub said it routes team lines (teamChat:1). spectator: a spectator's own link; its seat is
// SPECTATOR_SEAT + the number the hub gave it (spectate-ui.js chatMe), and it is ready once the hub said chat:1.
// Builds the link object for the current screen: { via: "tag" | "hub", room, seat, size, spectator?, teams, ready, old, send(frame), name(seat) }.
function linkFor(ui) {
  if (ui.spectating) {
    const names = ui.chatNames?.() || [],
      me = spectatorSeat(ui.chatMe);
    return {
      via: ui.kind === 'tag' ? 'tag' : 'hub',
      room: String(ui.code || ''),
      seat: me ?? -1,
      size: Math.min(MAX_ROOM_SEATS, Math.max(names.length, 2)),
      spectator: true,
      teams: false,
      ready: ui.chatReady === true && me !== null && !!ui.hub?.isOpen,
      old: ui.chatReady === false,
      send: frame => !!ui.chatSend?.(frame),
      name: seat => cleanName(names[seat]) || `Player ${seat + 1}`
    };
  }
  if (ui.isCollector) {
    const room = ui.room,
      players = room?.players || [];
    return {
      via: 'hub',
      room: String(room?.code || ''),
      seat: ui.seat,
      size: players.length || 2,
      teams: !!ui.isDraft && room?.size === 4 && ui.hubTeamChat === true,
      ready: ui.hubChat === true && !!ui.hub?.isOpen,
      old: ui.hubChat === false,
      send: frame =>
        !!ui.hubSend?.({
          t: 'chat',
          id: frame.id,
          seq: frame.seq,
          text: frame.text,
          ...(frame.team ? { team: true } : {})
        }),
      name: seat => cleanName(players[seat]?.name) || `Player ${seat + 1}`
    };
  }
  const session = ui.session,
    seat = session?.seat ?? session?.peer?.seat ?? 0,
    characterIds = ui.view?.characters || [];
  // A Tag line goes to the partner over the partner link, and a copy goes to the room hub for spectators.
  return {
    via: 'tag',
    room: String(session?.code || ''),
    seat,
    size: 2,
    teams: false,
    ready: !!session?.connected,
    old: false,
    send: frame => {
      try {
        session.send({ kind: 'chat', id: frame.id, seq: frame.seq, text: frame.text });
        session.chatToSpectators?.(frame);
        return true;
      } catch {
        return false;
      }
    },
    name: nameSeat =>
      cleanName(ui.content?.characters?.[characterIds[nameSeat]]?.name) || (nameSeat === seat ? 'You' : 'Teammate')
  };
}
// Switches to another room link; a different room clears the chat, the unread count and the rate limits.
function setLink(next) {
  const key = next ? next.via + ':' + next.room + (next.spectator ? ':watch' : '') : null;
  if (key !== linkKey) {
    log.clear();
    unread.clear();
    rate = new ChatRate();
    inbound = new ChatRate(INBOUND_WINDOW_MS, INBOUND_BURST);
    seq = 0;
    note = null;
    confirmReport = false;
    channel = 'all';
    linkKey = key;
    updateBadges();
  }
  link = next;
  if (panel) drawState();
}

// Called by every online screen redraw; a string compare when nothing changed. A screen can hold empty
// <span class="online-chat-slot"> places (chatSlot); the button then sits in the last one that fits the orientation
// instead of floating. The slot is looked up after the redraw finishes (microtask, before paint).
// Screens that redraw without render() (the Draft deck editor) still replace the root's children, which wakes rootWatch.
// root: the screen element holding the chat slots. pending: a rehost is already queued. rootWatch: watches root for redraws.
let root = null,
  pending = false,
  rootWatch = null;
// Called with the active online UI on each redraw; installs, moves or removes the chat button.
export function syncOnlineChat(ui) {
  const next = ui && config.enabled() ? chatPlace(ui) : null;
  setLink(next ? linkFor(ui) : null);
  setChatPlace(next);
  const nextRoot = place ? ui?.root || null : null;
  if (nextRoot !== root) {
    rootWatch?.disconnect();
    rootWatch = null;
    root = nextRoot;
    if (root && typeof MutationObserver === 'function') {
      rootWatch = new MutationObserver(() => {
        if (place !== 'duel') rehost();
      });
      rootWatch.observe(root, { childList: true });
    }
  }
  if (place && !pending) {
    pending = true;
    queueMicrotask(() => {
      pending = false;
      rehost();
    });
  }
}
// Markup for a place in a screen where the chat button should sit. data-orient limits it to portrait or landscape.
export const chatSlot = (orient = 'any') =>
  `<span class="online-chat-slot" data-orient="${orient === 'portrait' || orient === 'landscape' ? orient : 'any'}"></span>`;
// portrait: the cached matchMedia query for orientation.
let portrait = null;
const isPortrait = () =>
  (portrait ??= typeof matchMedia === 'function' ? matchMedia('(orientation: portrait)') : null)?.matches || false;
// Lobby and run-end headers have room in portrait too (only the room title and Exit), so those always use the header.
const ROOMY = new Set(['lobby', 'end']);
// A screen can hold more than one slot (the header's, and one of its own such as the shop's button row): the last
// one that fits the current orientation wins, so a screen's own slot overrides its header. data-orient="portrait"
// slots are used in portrait only.
const slotFits = slot => {
  const orient = slot.dataset.orient,
    portraitNow = isPortrait();
  return orient === 'portrait' ? portraitNow : orient !== 'landscape' || ROOMY.has(place) || !portraitNow;
};
// Where the chat button goes on this screen: the last .online-chat-slot that fits the orientation (none in a duel).
const slotFor = () => {
  if (!root || !place || place === 'duel') return null;
  const slots = root.querySelectorAll?.('.online-chat-slot') || [];
  for (let i = slots.length - 1; i >= 0; i--) if (slotFits(slots[i])) return slots[i];
  return null;
};

// Shows the button for a place, or removes the chat entirely for null.
export function setChatPlace(next) {
  if (next === place) return;
  place = next;
  if (!next) {
    button?.remove();
    button = null;
    closeChat();
    setLink(null);
    overlays?.disconnect();
    overlays = null;
    hostWatch?.disconnect();
    hostWatch = null;
    watched = null;
    rootWatch?.disconnect();
    rootWatch = null;
    root = null;
    return;
  }
  install();
  if (!button) {
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'online-chat-button navigation-icon-button';
    button.dataset.onlineChat = 'open';
    button.setAttribute('aria-label', 'Chat');
    button.setAttribute('title', 'Chat');
    button.innerHTML = ICON + badgeMarkup();
  }
  button.dataset.place = next;
  rehost();
  watchOverlays();
}

// Pack openings and the after-duel reward window are modal <dialog>s (the browser's top layer), which cover anything on
// <body>. While one is open the button moves inside it: the reward window's row of icon buttons (relics, coins,
// deck) takes it first; a pack opening shows it beside Close (landscape) or above its footer (portrait). Only dialogs
// opening or closing wake this (attributeFilter 'open'), and only while a room is open. A redraw of that dialog's
// content (innerHTML) would drop the button, so the dialog's own children are watched too.
// overlays: watches dialogs opening and closing. hostWatch: watches the dialog the button moved into. watched: that dialog.
let overlays = null,
  hostWatch = null,
  watched = null;
// The topmost open pack-opening or reward dialog, or null.
const overlayHost = () =>
  [...document.querySelectorAll('dialog[open]')]
    .reverse()
    .find(
      dialog =>
        dialog.classList.contains('pack-theatre') || (dialog.id === 'modal' && dialog.querySelector('.reward-screen'))
    ) || null;
// Where the button goes inside such a dialog.
const overlayAnchor = host => {
  if (!host) return null;
  const row = host.querySelector('.reward-shortcuts');
  if (row) return { kind: 'row', parent: row, before: () => row.firstChild };
  const close = host.querySelector(':scope>header>.pack-close');
  if (!close) return null;
  // A long pack name already fills a portrait header, so there the button sits above the theatre's footer.
  return isPortrait()
    ? { kind: 'pack-corner', parent: host, before: () => null }
    : { kind: 'pack', parent: close.parentNode, before: () => close };
};
// Puts the button (and the window) in the right place: an overlay dialog, a screen slot, or floating on the page.
function rehost() {
  if (!button) return;
  const host = overlayHost(),
    anchor = overlayAnchor(host),
    row = anchor?.kind === 'row',
    slot = host ? null : slotFor(),
    parent = anchor?.parent || host || slot || document.body;
  if (anchor) {
    if (button.parentNode !== parent || (button.nextSibling !== anchor.before() && anchor.before() !== button))
      parent.insertBefore(button, anchor.before());
  } else if (button.parentNode !== parent) parent.append(button);
  if (watched !== host) {
    hostWatch?.disconnect();
    hostWatch = null;
    watched = host;
    if (host && typeof MutationObserver === 'function') {
      hostWatch = new MutationObserver(() => {
        if (!button?.isConnected || (panel && !panel.isConnected)) rehost();
      });
      hostWatch.observe(host, { childList: true, subtree: true });
    }
  }
  button.dataset.host = anchor ? anchor.kind : host ? 'overlay' : slot ? 'header' : 'page';
  // In the reward row it wears that row's button look.
  button.classList.toggle('reward-shortcut', !!row);
  button.classList.toggle('navigation-icon-button', !row);
  // The duel draws its own button in the Log/Options stack; a reward or pack window over the duel shows this one.
  button.hidden = place === 'duel' && !host;
  // The window opens over the screen (or inside the overlay), never inside a header.
  const panelParent = host || document.body;
  if (panel && panel.parentNode !== panelParent) {
    panelParent.append(panel);
  }
  if (panel) panel.dataset.host = host ? 'overlay' : 'page';
}
// Rehosts when a dialog opens or closes.
function watchOverlays() {
  if (overlays || typeof MutationObserver !== 'function') return;
  overlays = new MutationObserver(() => rehost());
  overlays.observe(document.body, { subtree: true, childList: false, attributes: true, attributeFilter: ['open'] });
}

// Square duel button, drawn with the duel's Log and Options buttons (empty outside a room). Only fixed markup and a
// number.
export function chatDuelButton() {
  return place
    ? `<button class="duel-square-button online-chat-duel" data-online-chat="open" aria-label="Chat" title="Chat">${ICON}${badgeMarkup()}</button>`
    : '';
}

// Shows the unread count on every chat badge; `pulse` plays the arrival animation.
function updateBadges(pulse = false) {
  if (typeof document === 'undefined') return;
  for (const badge of document.querySelectorAll('.online-chat-badge')) {
    badge.hidden = !unread.count;
    badge.textContent = badgeText();
    if (pulse) {
      badge.classList.remove('pulse');
      void badge.offsetWidth;
      badge.classList.add('pulse');
      badge.addEventListener('animationend', () => badge.classList.remove('pulse'), { once: true });
    }
  }
}
// Number of unread messages.
export function chatUnreadCount() {
  return unread.count;
}

// Attaches the single document click handler for every [data-online-chat] action.
function install() {
  if (installed) return;
  installed = true;
  isPortrait();
  portrait?.addEventListener?.('change', () => rehost());
  document.addEventListener(
    'click',
    e => {
      const control = e.target.closest?.('[data-online-chat]');
      if (!control) return;
      e.preventDefault();
      e.stopPropagation();
      const action = control.dataset.onlineChat;
      if (action === 'open') openChat();
      else if (action === 'close') closeChat();
      else if (action === 'send') send();
      else if (action === 'report') {
        confirmReport = true;
        note = null;
        drawState();
      } else if (action === 'report-cancel') {
        confirmReport = false;
        drawState();
      } else if (action === 'report-send') void sendReport();
      else if (action === 'channel') {
        channel = channel === 'team' ? 'all' : 'team';
        drawState();
        panel?.querySelector('.online-chat-form input')?.focus({ preventScroll: true });
      } else if (action === 'mute') {
        const seat = Number(control.dataset.seat);
        if (validSender(seat) && seat !== link?.seat) {
          if (log.muted.has(seat)) log.unmute(seat);
          else log.mute(seat);
          drawPanel();
        }
      }
    },
    true
  );
}

// The window's frame is built from our own strings only; player text is added by drawMessages.
const makeElement = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
// Builds the chat window on first use and shows it; opening clears the unread count.
export function openChat() {
  if (!place) return;
  if (!panel) {
    panel = makeElement('section', 'online-chat-window');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Chat');
    const head = makeElement('header'),
      title = makeElement('h2', null, 'Chat'),
      report = makeElement('button', 'online-chat-report', 'Report'),
      close = makeElement('button', 'navigation-icon-button');
    report.type = 'button';
    report.dataset.onlineChat = 'report';
    report.setAttribute('title', 'Report these messages');
    close.type = 'button';
    close.dataset.onlineChat = 'close';
    close.setAttribute('aria-label', 'Close chat');
    close.setAttribute('title', 'Close chat');
    close.innerHTML = CLOSE;
    head.append(title, report, close);
    const people = makeElement('div', 'online-chat-people'),
      list = makeElement('ol', 'online-chat-messages'),
      status = makeElement('div', 'online-chat-note'),
      form = makeElement('form', 'online-chat-form');
    list.setAttribute('aria-live', 'polite');
    status.setAttribute('role', 'status');
    const input = makeElement('input');
    input.type = 'text';
    input.maxLength = CHAT_MAX;
    input.setAttribute('enterkeyhint', 'send');
    input.autocomplete = 'off';
    input.setAttribute('autocapitalize', 'sentences');
    input.spellcheck = true;
    input.setAttribute('placeholder', 'Type a message');
    input.setAttribute('aria-label', 'Message');
    const sendButton = makeElement('button', 'primary', 'Send');
    sendButton.type = 'submit';
    sendButton.dataset.onlineChat = 'send';
    // The Team/All switch (2v2 Draft only; drawState shows it): a plain button, so touch, mouse, Tab and the gamepad reach it.
    const switcher = makeElement('button', 'online-chat-channel', 'All');
    switcher.type = 'button';
    switcher.dataset.onlineChat = 'channel';
    switcher.hidden = true;
    switcher.setAttribute('title', 'Who sees your message: everyone (All) or only your partner (Team)');
    form.append(switcher, input, sendButton);
    panel.append(head, people, list, status, form);
    form.addEventListener('submit', e => {
      e.preventDefault();
      send();
    });
    panel.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeChat();
      }
    });
    const host = overlayHost();
    (host || document.body).append(panel);
    panel.dataset.host = host ? 'overlay' : 'page';
  }
  panel.dataset.place = place;
  panel.hidden = false;
  unread.clear();
  updateBadges();
  drawPanel();
  panel.querySelector('input')?.focus({ preventScroll: true });
}
// Removes the chat window.
export function closeChat() {
  if (!panel) return;
  panel.remove();
  panel = null;
  confirmReport = false;
}
// Redraws mute buttons, messages and the status line.
function drawPanel() {
  drawPeople();
  drawMessages();
  drawState();
}

// A sender's name as nodes: a player's name (never translated), or a spectator's [Spectator] tag (translated) and the
// hub's number for them.
const tagNode = word => makeElement('span', 'online-chat-tag', word);
// A message's sender: a "Spectator" tag and the hub's number for spectators, else the player's name (never translated).
function nameNodes(seat) {
  if (isSpectatorSeat(seat)) {
    const nameSpan = makeElement('span', 'online-chat-name', '#' + spectatorNumber(seat));
    nameSpan.dataset.noI18n = '';
    return [tagNode('Spectator'), document.createTextNode(' '), nameSpan];
  }
  const nameSpan = makeElement('span', 'online-chat-name', link?.name(seat) || '');
  nameSpan.dataset.noI18n = '';
  return [nameSpan];
}
// Mute buttons, one per other player and per spectator who spoke (or is muted): the label word and the name are
// separate nodes, so a name is never formatted.
function drawPeople() {
  const box = panel?.querySelector('.online-chat-people');
  if (!box) return;
  const players = link ? Array.from({ length: link.size }, (_, i) => i).filter(i => i !== link.seat) : [];
  const watchers = link
    ? [...new Set([...log.items.map(message => message.seat), ...log.muted])]
        .filter(seat => isSpectatorSeat(seat) && seat !== link.seat)
        .sort((a, b) => a - b)
    : [];
  const others = [...players, ...watchers];
  box.replaceChildren(
    ...others.map(seat => {
      const muted = log.muted.has(seat),
        muteButton = makeElement('button', 'online-chat-mute');
      muteButton.type = 'button';
      muteButton.dataset.onlineChat = 'mute';
      muteButton.dataset.seat = String(seat);
      muteButton.setAttribute('aria-pressed', String(muted));
      muteButton.append(
        makeElement('span', null, muted ? 'Unmute' : 'Mute'),
        document.createTextNode(' '),
        ...nameNodes(seat)
      );
      return muteButton;
    })
  );
  box.hidden = !others.length;
}
// Plain text only: each name and message is a text node in its own element marked data-no-i18n. Links stay text.
// A team line starts with a [Team] tag; a spectator's line is marked [Spectator] (nameNodes).
function drawMessages() {
  const list = panel?.querySelector('.online-chat-messages');
  if (!list) return;
  list.replaceChildren(
    ...log.items.map(message => {
      const li = makeElement('li', message.mine ? 'mine' : 'theirs');
      if (message.pending) li.classList.add('pending');
      if (message.team) li.classList.add('team');
      if (isSpectatorSeat(message.seat)) li.classList.add('spectator');
      const who = makeElement('b'),
        plain = !message.team && !isSpectatorSeat(message.seat);
      if (plain) {
        who.textContent = message.mine ? 'You' : link?.name(message.seat) || '';
        if (!message.mine) who.dataset.noI18n = '';
      } else {
        if (message.team) who.append(tagNode('Team'), document.createTextNode(' '));
        who.append(...(message.mine ? [makeElement('span', null, 'You')] : nameNodes(message.seat)));
      }
      const text = makeElement('span', 'online-chat-text');
      text.dataset.noI18n = '';
      text.append(document.createTextNode(message.text));
      li.append(who, text);
      return li;
    })
  );
  list.scrollTop = list.scrollHeight;
}
// The line under the messages: report confirmation, a passing note, or why sending is off.
function drawState() {
  const box = panel?.querySelector('.online-chat-note'),
    input = panel?.querySelector('.online-chat-form input'),
    sendButton = panel?.querySelector('.online-chat-form button.primary'),
    report = panel?.querySelector('.online-chat-report');
  if (!box) return;
  const ready = !!link?.ready;
  if (input) input.disabled = !ready;
  if (sendButton) sendButton.disabled = !ready;
  if (report) report.disabled = !log.items.some(message => !message.mine) || !config.report;
  const switcher = panel.querySelector('.online-chat-channel'),
    team = !!link?.teams && channel === 'team';
  if (switcher) {
    switcher.hidden = !link?.teams;
    switcher.disabled = !ready;
    switcher.textContent = team ? 'Team' : 'All';
    switcher.setAttribute('aria-pressed', String(team));
  }
  if (input) input.setAttribute('placeholder', team ? 'Message your team' : 'Type a message');
  if (confirmReport) {
    const ask = makeElement('span', null, 'Send the last messages of this chat to the developer as a report?'),
      confirm = makeElement('button', 'primary', 'Send report'),
      cancel = makeElement('button', null, 'Cancel');
    confirm.type = cancel.type = 'button';
    confirm.dataset.onlineChat = 'report-send';
    cancel.dataset.onlineChat = 'report-cancel';
    box.replaceChildren(ask, confirm, cancel);
    box.hidden = false;
    return;
  }
  const text =
    note ||
    (link?.old
      ? 'Chat is not available in this room yet.'
      : !ready
        ? 'Chat opens when the other players are connected.'
        : !log.items.length
          ? 'Messages in this room show here.'
          : '');
  box.replaceChildren(...(text ? [makeElement('span', null, text)] : []));
  box.hidden = !text;
}
// noteTimer: hides the flashed note after 4 seconds.
let noteTimer = 0;
// Shows a short note in the chat's state line for 4 seconds.
function flash(text) {
  note = text;
  drawState();
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => {
    note = null;
    drawState();
  }, NOTE_MS);
}

// Sends the typed line: cleaned, rate-limited, then handed to the link. Team lines only in a 2v2 room with Team selected.
function send() {
  const input = panel?.querySelector('.online-chat-form input');
  if (!input || !link?.ready) return;
  const text = cleanChat(input.value);
  if (!text) {
    input.value = '';
    return;
  }
  if (!rate.take()) {
    flash('Slow down: wait a moment before the next message.');
    return;
  }
  const team = !!link.teams && channel === 'team',
    frame = { id: newChatId(), seq: ++seq, text, ...(team ? { team: true } : {}) };
  if (!link.send(frame)) {
    flash('Not connected. Your message was not sent.');
    return;
  }
  // A line through a room hub stays pending until the hub echoes it (a spectator's Tag line comes back the same way).
  log.add({ id: frame.id, seat: link.seat, text, mine: true, pending: link.via === 'hub' || !!link.spectator, team });
  input.value = '';
  drawMessages();
  drawState();
}

// A message from the room. `seat` is the hub's record of the sender's socket (Draft, Collector, spectators: chat-core.js
// hubChatSender) or the partner's seat (Tag), never a field of the message. The frame is checked again here even though
// the carrier already checked it. history: a returning player's catch-up list (kept times, no sound). team: the hub
// marked it a 2v2 team line (shown only on a 2v2 link).
// Returns true when the message was added.
export function receiveChatFrame({ via, room, seat, frame, at, history = false, team = false }) {
  if (!config.enabled() || !link || link.via !== via || link.room !== String(room ?? '')) return false;
  if (frameTooLarge(frame)) return false;
  const parsed = readChatFrame(frame);
  if (!parsed) return false;
  const spectator = isSpectatorSeat(seat);
  if (!spectator && (!Number.isInteger(seat) || seat < 0 || seat >= Math.max(link.size, 2))) return false;
  // The partner link's own guard; lines through a room hub were already rate-limited there.
  if (via === 'tag' && !history && !spectator && !link.spectator && !inbound.take()) return false;
  const now = Date.now(),
    when = history && Number.isFinite(at) && at <= now && at > now - HISTORY_MAX_AGE_MS ? at : now;
  const mine = seat === link.seat,
    item = log.add({ id: parsed.id, seat, text: parsed.text, at: when, mine, team: team === true && !!link.teams });
  if (!item) {
    if (panel) drawMessages();
    return false;
  }
  if (spectator && panel) drawPeople();
  if (!mine && !panel && !history) {
    const alert = unread.arrive(now);
    updateBadges(alert);
    if (alert)
      try {
        config.sound();
      } catch {}
  } else if (!mine && !panel) {
    unread.count++;
    updateBadges();
  }
  if (panel) {
    drawMessages();
    drawState();
  }
  return true;
}
// This player's own recent messages (up to CHAT_HISTORY), for a Tag partner who comes back (a partner's list is never
// taken as ours).
export function chatHistoryFrames(via, room) {
  if (!link || link.via !== via || link.room !== String(room ?? '')) return [];
  return log.items
    .filter(message => message.mine)
    .slice(-CHAT_HISTORY)
    .map(message => ({ id: message.id, seq: 0, text: message.text, at: message.at }));
}
// The report: the room's last messages as plain strings (seat, cleaned name, text, time), for the behaviour-flag
// channel (mobile.js uploads it with replays.js uploadBehaviour).
// The report body: { kind: "chat-report", via, room, reporter, muted, messages: [{ seat, name, mine, text, at, team? }] }, last 50 messages.
export function chatReportPayload() {
  if (!link) return null;
  return {
    kind: 'chat-report',
    via: link.via,
    room: link.room,
    reporter: link.seat,
    muted: [...log.muted],
    messages: log.items.slice(-REPORT_MESSAGES).map(message => ({
      seat: message.seat,
      name: message.mine
        ? '(reporter)'
        : isSpectatorSeat(message.seat)
          ? 'Spectator #' + spectatorNumber(message.seat)
          : link.name(message.seat),
      mine: message.mine,
      text: message.text,
      at: message.at,
      ...(message.team ? { team: true } : {})
    }))
  };
}
// Uploads the report through the hook from mobile.js and flashes the result.
async function sendReport() {
  confirmReport = false;
  const payload = chatReportPayload();
  if (!payload || !config.report) {
    drawState();
    return;
  }
  flash('Sending report…');
  try {
    const result = await config.report(payload);
    flash(
      result?.ok === false
        ? 'Report saved on this device; it will be sent when the service is reachable.'
        : 'Report sent. Thank you.'
    );
  } catch (error) {
    flash(String(error?.message || 'The report could not be sent.').slice(0, MAX_ERROR_CHARS));
  }
}
