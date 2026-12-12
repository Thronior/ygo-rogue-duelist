// Duel engine for rooms with other humans: Tag (2 partners vs the CPU's team), PvP (Draft, Ultimate Collector, the Tag
// final 1v1) and 2v2 Draft ("team"). It is MobileDuel (duel.js) plus per-seat views: each remote player gets a snapshot
// with the other side's hidden cards removed. Imported by tag-session.js (which sends those views), collector-ui.js,
// spectate-ui.js, hotseat-duel.js and free-tag-duel.js.

import { MobileDuel, M, L, P } from './duel.js';

// position & POS_FACEUP is 0 for a face-down card: POS_FACEUP_ATTACK (1) | POS_FACEUP_DEFENSE (4).
const POS_FACEUP = 5;
// checksum() mixes numbers the FNV-1a way: its 32-bit offset basis and prime.
const FNV_OFFSET_BASIS = 2166136261;
const FNV_PRIME = 16777619;
// The prompt type checksum() mixes in while no prompt is open.
const NO_PROMPT_TYPE = 255;
// Mirrors a value so seat 1 sees itself as player 0: swaps 0 and 1 in the player, controller, owner and reason-player
// fields, recursively. Drops "wire" (the raw engine prompt).
export function flipPerspective(value) {
  if (Array.isArray(value)) return value.map(flipPerspective);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'wire')
      .map(([key, fieldValue]) => [
        key,
        ['player', 'controller', 'owner', 'triggering_controller', 'reason_player'].includes(key) &&
        (fieldValue === 0 || fieldValue === 1)
          ? 1 - fieldValue
          : flipPerspective(fieldValue)
      ])
  );
}
// The duel log is written from engine seat 0's side. PvP (Draft, Ultimate Collector, the Tag final 1v1) sent no log at all,
// so an Ordeal of a Traveler call never showed there (TRUANT, Discord 2026-11-25). Its lines name only public things
// (activations, face-up summons, declarations and calls, LP; the core hides face-down codes), so both humans get it, and
// seat 1 reads it with "You" and "Opponent" swapped. Only the first matching form is swapped, so no line flips back.
const LOG_SIDES = [
  [/^(Turn \d+ · )Your turn$/, '$1Opponent’s turn'],
  [/^(Turn \d+ · )Opponent’s turn$/, '$1Your turn'],
  [/^You take /, 'Opponent takes '],
  [/^Opponent takes /, 'You take '],
  [/^You pay /, 'Opponent pays '],
  [/^Opponent pays /, 'You pay '],
  [/^You recover /, 'Opponent recovers '],
  [/^Opponent recovers /, 'You recover '],
  [/^You (\w+) Summon /, 'Opponent $1 Summons '],
  [/^Opponent (\w+) Summons /, 'You $1 Summon '],
  [/^You · /, 'Opponent · '],
  [/^Opponent · /, 'You · '],
  [/^You guessed /, 'Opponent guessed '],
  [/^Opponent guessed /, 'You guessed ']
];
// The duel log as this seat reads it (seat 1 gets the You/Opponent swap).
export function seatLogs(logs, seat) {
  return (logs || []).map(line => {
    if (seat !== 1) return line;
    const side = LOG_SIDES.find(([pattern]) => pattern.test(line));
    return side ? line.replace(side[0], side[1]) : line;
  });
}
// Uses EDOPro's real extra-duelist slots, never merges partners' decks.
// mode 'team' (2v2 Draft rooms, 2026-11-26): four humans, two per engine team. A duelist is a slot, team x 2 + partner,
// and each slot answers its own prompts. Everything else follows PvP: hidden cards stay hidden per team, and team 1 sees
// the duel from its own side.
export class TagDuel extends MobileDuel {
  // mode: 'tag' (2 humans vs the CPU's team), 'pvp' (one human each side) or 'team' (2v2).
  // teams: [[deck, ...], [deck, ...]], each deck {main, extra}: two decks per team, one in PvP.
  startTag({ teams, lp, enemyLP, draw = 5, enemyDraw = 5, seed, passives = '', names, mode = 'tag', rules = null }) {
    this.presentationKey = seed;
    this.team = mode === 'team';
    this.pvp = mode === 'pvp' || this.team;
    if (
      !Array.isArray(teams) ||
      teams.length !== 2 ||
      teams.some(
        teamDecks => teamDecks.length !== (this.pvp && !this.team ? 1 : 2) || teamDecks.some(deck => !deck.main?.length)
      )
    )
      throw Error('Tag duels need four decks.');
    // Human engine seats (time-wizard-growth.js): Tag's team 0; PvP and 2v2 are humans on both sides.
    this.humanSeats = this.pvp ? [0, 1] : [0];
    this.activeSeats = [0, 0];
    this.tagNames = names || [
      ['Host', 'Partner'],
      ['Opponent 1', 'Opponent 2']
    ];
    this.responseNumber = 0;
    return this.start(
      teams[0][0].main,
      teams[1][0].main,
      lp,
      enemyLP,
      draw,
      seed,
      teams[0][0].extra || [],
      teams[1][0].extra || [],
      passives,
      enemyDraw,
      this.pvp && !this.team ? null : teams,
      rules
    );
  }
  // Tracks which partner placed each field card and the Tag swap (M.TAG_SWAP), then lets MobileDuel handle the message.
  onMessage(message) {
    // Which partner put each of the team's field cards there, so a face-down card shows its owner's sleeve (sleeves.js).
    // A card keeps its seat while it moves between field zones; anything else arriving came from the active partner.
    if (message.type === M.MOVE && !this.pvp) {
      const onField = card => card && card.controller === 0 && (card.location === L.MZONE || card.location === L.SZONE),
        zoneKey = card => card.location + ':' + card.sequence,
        seats = (this.fieldSeats ??= {});
      const carried = onField(message.from) ? seats[zoneKey(message.from)] : undefined;
      if (onField(message.from)) delete seats[zoneKey(message.from)];
      if (onField(message.to)) seats[zoneKey(message.to)] = carried ?? this.activeSeats[0];
    }
    if (message.type === M.TAG_SWAP) {
      this.activeSeats[message.player] = 1 - this.activeSeats[message.player];
      // The field is shared, but plans using the outgoing hand must not survive a swap.
      this.effect = null;
      this.materialSubject = null;
      this.selectionHint = null;
      this.attacker = null;
      // count (public) and, for your own team, the new hand's codes (non-enumerable, never sent): a Free Duels Tag Duel's
      // hand row takes the incoming duelist's hand when the swap plays (mobile.js patchHand, Dec 12 hand audit).
      const cue = {
        kind: 'tag',
        player: message.player,
        text: this.tagNames[message.player][this.activeSeats[message.player]],
        count: (message.hand || []).length
      };
      if (message.player === 0)
        Object.defineProperty(cue, 'codes', { value: (message.hand || []).map(card => Number(card.code) || 0) });
      this.visuals.push(cue);
    }
    super.onMessage(message);
  }
  // The public state plus a `tag` block: active partner per team, who placed each field card, names, response counter.
  snapshot() {
    return {
      ...super.snapshot(),
      tag: {
        presentationDuel: this.presentationKey,
        activeSeats: [...this.activeSeats],
        fieldSeats: { ...this.fieldSeats },
        names: this.tagNames,
        responseNumber: this.responseNumber
      }
    };
  }
  // The seat that must answer the pending prompt: slot 0-3 in 2v2, the engine player in PvP, else team 0's active
  // partner (null while the CPU answers).
  get respondingSeat() {
    if (this.team) {
      const player = this.pending?.player;
      return player === 0 || player === 1 ? player * 2 + this.activeSeats[player] : null;
    }
    return this.pvp ? (this.pending?.player ?? null) : this.pending?.player === 0 ? this.activeSeats[0] : null;
  }
  // Applies one player's answer. `number` must equal responseNumber, so a late or repeated message is refused instead
  // of answering a newer prompt. Side 1's answers in PvP are flipped back to the engine's view.
  respondFor(seat, number, response) {
    if (this.respondingSeat !== seat) throw Error('Wait for your teammate.');
    if (number !== this.responseNumber) throw Error('That choice is stale. Refresh the duel state.');
    if (this.pvp && (this.team ? seat >> 1 : seat) === 1) response = flipPerspective(response);
    const result = this.respond(response);
    this.responseNumber++;
    result.tag.responseNumber = this.responseNumber;
    return result;
  }
  // The team's relic and curse numbers, so the screen's stand-in engine can forecast a hand monster's field stats as
  // solo does (Mugen101, Discord 2026-11-08). Built on this device, never sent; a copy, because the inspection briefly
  // swaps activeCurses. PvP has one side's numbers only, so it sends none (aiModifiers:null) and shows no forecast.
  statModifiers() {
    const { relicFeedback, ...stats } = this.aiModifiers || {};
    return { ...stats };
  }
  // The view sent to a Tag player: their team's cards plus only what is public of the CPU's side (PvP and 2v2 have
  // their own views below).
  snapshotFor(seat) {
    if (this.team) return this.teamSnapshot(seat);
    if (this.pvp) return this.pvpSnapshot(seat);
    const state = this.snapshot();
    state.tag.rewardEvents = this.summary().filter(event =>
      [
        'summon',
        'activate',
        'set',
        'attack',
        'damage',
        'damage_taken',
        'effect_damage',
        'draw',
        'recover',
        'exact_lethal',
        'overkill',
        'duel_metrics',
        'battle_destroy',
        'destroy',
        'banish',
        'tribute_summons',
        'ancient_treasure',
        'lp_lost',
        'sleeve_metrics'
      ].includes(event.kind)
    );
    state.tag.localSeat = seat;
    state.tag.canRespond = this.respondingSeat === seat;
    state.tag.waitingForPartner = !!this.pending && this.respondingSeat === 1 - seat && !this.finished;
    state.tag.ui = {
      chainDepth: this.chainDepth,
      activeChain: (this.activeChain || []).map(chainLink => ({ code: chainLink.code, link: chainLink.link })),
      inDamageStep: !!this.inDamageStep,
      selectionHint: this.selectionHint,
      materialSubject: this.materialSubject,
      logs: this.logs,
      effect: this.effect?.code ? { code: this.effect.code } : null,
      resolvingChain: this.resolvingChain || 0,
      revealedHands: [{ ...(this.revealedHands?.[0] || {}) }, {}],
      aiModifiers: this.statModifiers()
    };
    state.players[0].extraCards = this.query(0, L.EXTRA);
    // The cards left in the Deck for the Deck's Inspect list, sorted by id so the Deck order is never sent.
    state.players[0].deckCards = this.query(0, L.DECK)
      .filter(Boolean)
      .map(card => card.code)
      .sort((x, y) => x - y);
    if (!state.tag.canRespond) state.pending = null;
    // Never transmit an AI hand, deck order, or hidden enemy card to the remote player.
    const enemy = state.players[1];
    enemy.hand = enemy.hand.map((card, sequence) =>
      card && this.handRevealed(0, { ...card, controller: 1, location: L.HAND, sequence }) ? card : { code: 0 }
    );
    // position & POS_FACEUP is 0 for a face-down card (the same test below).
    for (const zone of ['monsters', 'spells'])
      enemy[zone] = enemy[zone].map(card =>
        card && !(card.position & POS_FACEUP)
          ? {
              controller: 1,
              location: zone === 'monsters' ? L.MZONE : L.SZONE,
              sequence: card.sequence,
              position: card.position,
              code: this.knownFieldCard(0, {
                ...card,
                controller: 1,
                location: zone === 'monsters' ? L.MZONE : L.SZONE
              }),
              rememberedCode: this.knownFieldCard(0, {
                ...card,
                controller: 1,
                location: zone === 'monsters' ? L.MZONE : L.SZONE
              })
            }
          : card
      );
    enemy.banished = enemy.banished.map(card =>
      card && !(card.position & POS_FACEUP) ? { code: 0, position: card.position } : card
    );
    return state;
  }
  // canRespond: whether this side holds the prompt (2v2 passes it; PvP works it out).
  pvpSnapshot(seat, canRespond = this.respondingSeat === seat) {
    if (seat !== 0 && seat !== 1) throw Error('Invalid player seat.');
    let state = structuredClone(this.snapshot());
    const opponent = 1 - seat;
    state.players[seat].extraCards = this.query(seat, L.EXTRA);
    state.players[seat].deckCards = this.query(seat, L.DECK)
      .filter(Boolean)
      .map(card => card.code)
      .sort((x, y) => x - y);
    const enemy = state.players[opponent];
    enemy.hand = enemy.hand.map((card, sequence) =>
      card && this.handRevealed(seat, { ...card, controller: opponent, location: L.HAND, sequence })
        ? card
        : { code: 0 }
    );
    for (const zone of ['monsters', 'spells'])
      enemy[zone] = enemy[zone].map(card =>
        card && !(card.position & POS_FACEUP)
          ? {
              controller: opponent,
              location: zone === 'monsters' ? L.MZONE : L.SZONE,
              sequence: card.sequence,
              position: card.position,
              code: this.knownFieldCard(seat, {
                ...card,
                controller: opponent,
                location: zone === 'monsters' ? L.MZONE : L.SZONE
              }),
              rememberedCode: this.knownFieldCard(seat, {
                ...card,
                controller: opponent,
                location: zone === 'monsters' ? L.MZONE : L.SZONE
              })
            }
          : card
      );
    enemy.banished = enemy.banished.map(card =>
      card && !(card.position & POS_FACEUP) ? { code: 0, position: card.position } : card
    );
    if (!canRespond) state.pending = null;
    const reveals = {};
    for (const [key, code] of Object.entries(this.revealedHands?.[seat] || {})) {
      const [side, seq] = key.split(':');
      reveals[(Number(side) ^ seat) + ':' + seq] = code;
    }
    state.tag.ui = {
      chainDepth: this.chainDepth,
      activeChain: (this.activeChain || []).map(chainLink => ({ code: chainLink.code, link: chainLink.link })),
      inDamageStep: !!this.inDamageStep,
      selectionHint: this.selectionHint,
      materialSubject: this.materialSubject,
      logs: seatLogs(this.logs, seat),
      effect: this.effect?.code ? { code: this.effect.code } : null,
      resolvingChain: this.resolvingChain || 0,
      revealedHands: [reveals, {}],
      aiModifiers: null
    };
    if (seat === 1) {
      state = flipPerspective(state);
      state.players.reverse();
      state.lp.reverse();
      state.tag.names.reverse();
    }
    if (state.pending) delete state.pending.wire;
    state.tag.waitingForOpponent = !!this.pending && this.respondingSeat === opponent && !this.finished;
    state.tag.pvp = true;
    state.tag.localSeat = seat;
    state.tag.canRespond = this.respondingSeat === seat;
    state.tag.activeSeats = [0, 0];
    return state;
  }
  // A 2v2 duelist's view: the PvP view of their team, with the partners' names and who is acting.
  teamSnapshot(slot) {
    if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw Error('Invalid player seat.');
    const team = slot >> 1,
      acting = this.respondingSeat,
      state = this.pvpSnapshot(team, acting === slot);
    state.tag.team = true;
    state.tag.localSeat = slot & 1;
    state.tag.canRespond = acting === slot;
    state.tag.waitingForPartner =
      !!this.pending && acting !== null && acting !== slot && acting >> 1 === team && !this.finished;
    state.tag.waitingForOpponent = !!this.pending && acting !== null && acting >> 1 !== team && !this.finished;
    state.tag.activeSeats = team === 1 ? [this.activeSeats[1], this.activeSeats[0]] : [...this.activeSeats];
    return state;
  }
  // Spectators (spectate-ui.js, user 2026-12-07) watch from engine side 0 and see only what is public to everyone: neither
  // hand (card backs, counts kept), no face-down card or banished card, no Deck or Extra Deck list, no prompt, and no
  // reward events (a spectator earns nothing). The same for Tag, PvP and 2v2 duels.
  // hands:true (Tag rooms only; user 2026-12-08: "Spectators in tag mode should also be able to see the player hand
  // cards") keeps the humans' hands face up: in a Tag duel the partners' hand (side 0; the CPU's stays hidden), in Tag's
  // final 1v1 both partners' hands. The spectator's own engine replays every card already, so nothing more is sent and
  // the players' views are unchanged. Draft, Ultimate Collector and 2v2 never pass it: a human opponent could be told.
  spectatorSnapshot({ hands = false } = {}) {
    const state = this.team ? this.teamSnapshot(0) : this.pvp ? this.pvpSnapshot(0, false) : this.snapshotFor(0);
    const hidden = card => card && !(card.position & POS_FACEUP),
      shown = hands && !this.team ? this.humanSeats || [0] : [],
      reveals = {};
    for (const [player, side] of state.players.entries()) {
      // Side 1's hand shows through revealedHands, the way the duel screen draws a revealed opponent card.
      if (shown.includes(player)) {
        side.hand = this.query(player, L.HAND).map(card => card && { ...card });
        if (player === 1) for (const card of side.hand) if (card?.code) reveals['1:' + card.sequence] = card.code;
      } else side.hand = (side.hand || []).map(card => (card ? { code: 0 } : card));
      for (const zone of ['monsters', 'spells'])
        side[zone] = (side[zone] || []).map(card =>
          hidden(card)
            ? {
                controller: card.controller,
                location: card.location,
                sequence: card.sequence,
                position: card.position,
                code: 0
              }
            : card
        );
      side.banished = (side.banished || []).map(card => (hidden(card) ? { code: 0, position: card.position } : card));
      delete side.extraCards;
      delete side.deckCards;
    }
    state.pending = null;
    delete state.tag.rewardEvents;
    Object.assign(state.tag, {
      spectator: true,
      canRespond: false,
      waitingForPartner: false,
      waitingForOpponent: false
    });
    if (state.tag.ui)
      state.tag.ui = {
        ...state.tag.ui,
        revealedHands: [reveals, {}],
        selectionHint: null,
        materialSubject: null,
        aiModifiers: null
      };
    return state;
  }
  // A spectator's cues: like the opponent's in PvP, a card's identity shows only when it is public.
  spectatorCues(cues) {
    return cues
      .filter(cue => cue.kind !== 'reveal' || cue.public === true)
      .map(cue => (cue.kind === 'move' ? { ...cue, code: 0 } : cue));
  }
  // Animation cues for a seat: in PvP and 2v2 a moving card's identity is stripped and private reveals go only to their
  // audience.
  cuesFor(seat, cues) {
    if (this.team) seat = seat >> 1;
    if (!this.pvp) return cues;
    // Movement animations must not expose either human's private card identities.
    const safe = cues
      .filter(cue => cue.kind !== 'reveal' || cue.public === true || cue.audience === seat)
      .map(cue => (cue.kind === 'move' ? { ...cue, code: 0 } : cue));
    return seat === 1 ? flipPerspective(safe) : safe;
  }
  // adminApply (room tool changes) lives in MobileDuel (duel.js) since 2026-11-29, so cheat mode can use it in solo duels.
  // Cheap fingerprint of the shared state. Both clients compute it after every step, so a split is caught at once.
  checksum() {
    let hash = FNV_OFFSET_BASIS;
    const mix = value => {
      hash = Math.imul(hash ^ (value >>> 0), FNV_PRIME) >>> 0;
    };
    for (const value of [
      this.lp[0],
      this.lp[1],
      this.turn || 0,
      this.phase || 0,
      this.pending?.type ?? NO_PROMPT_TYPE,
      this.finished ? 1 : 0
    ])
      mix(value);
    for (let player = 0; player < 2; player++)
      for (const location of [L.DECK, L.HAND, L.MZONE, L.SZONE, L.GRAVE, L.REMOVED, L.EXTRA])
        mix(this.core.duelQueryCount(this.h, player, location));
    return hash;
  }
}
