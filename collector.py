"""Collector local save ownership. Server receipts decide elimination and prizes.

Ultimate Collector keeps up to 9 duelists in one local file, collector.json. Each duelist is a run imported from a save
slot, with its card pool, its deck draft and its record. Called from android/mobile_backend.py ('collector-*' actions
from the Collector screen, collector-ui.js); the online side lives in the rooms Worker."""

import copy, time, uuid
import storage, content, random_cards

MAX_NAME_LENGTH = 32  # characters in a duelist's name
# Sanity cap on client-sent card lists: marked cards per duelist, and cards per zone of a deck draft.
MAX_LIST_LENGTH = 30000


def load():
    """Read collector.json (finishing any interrupted import first) and return its dict {'duelists': [...]}."""
    data = storage.read(storage.ROOT / 'collector.json', {'duelists': []})
    storage.register_collection(data)
    # An import saves the new duelist, then clears the source slot; 'pending_move' remembers the run in between so a
    # crash cannot lose it or duplicate it.
    # Complete an interrupted move before either roster can be used again.
    pending = data.get('pending_move')
    if pending:
        current = storage.read(storage.run_path(pending['slot']))
        if current == pending['run']:
            storage.clear_run(pending['slot'])
        data.pop('pending_move', None)
        save(data)
    return data


def save(data):
    """Write collector.json."""
    storage.write(storage.ROOT / 'collector.json', data)


# Import refusals (also checked against the run in memory by android/mobile_backend.py).
BETWEEN_DUELS = (
    'You can only import a run between duels, not during a duel. Finish the duel first, then import the run.'
)
EMPTY_SLOT = 'This save slot has no run to import. Choose another saved run.'
# Cheat mode (user, 2026-11-29): a run changed with the cheat menu is marked cheated and never enters Ultimate Collector.
CHEATED = 'Runs changed with the cheat menu cannot enter Ultimate Collector.'
RUN_OVER = 'This run has ended and cannot be imported. Choose a run that is still going.'


def dispatch(action, value):
    """Run one Collector action ('list', 'import', 'delete', 'mark', 'draft', 'sync') and return the updated data.

    Raises ValueError with a message the player sees."""
    data = load()
    value = value or {}
    # Card marks (★/✕, card-marks.js) in Ultimate Collector (CITYDRIVER, user 2026-11-24): each duelist keeps the marks of
    # the run it came from. Duelists imported before that start from their character's saved marks (Character settings).
    for entry in data['duelists']:
        if entry.get('status') == 'alive' and not isinstance(entry.get('card_marks'), dict):
            entry['card_marks'] = storage.saved_marks(entry.get('character'))
    if action == 'list':
        return data
    if action == 'import':
        slot = int(value['source'])
        source = storage.read(storage.run_path(slot))
        # Plain sentences, shown as they are (collector-ui.js): a raw traceback reached a player importing a run mid-duel
        # (Discord, 2026-11-25). A run is saved with stage 'duel' (and its moves in mobile_duel) until the duel ends.
        if not source:
            raise ValueError(EMPTY_SLOT)
        if source.get('stage') == 'gameover':
            raise ValueError(RUN_OVER)
        if source.get('stage') == 'duel' or source.get('mobile_duel'):
            raise ValueError(BETWEEN_DUELS)
        if content.CHARACTERS[source['character']].get('copycat'):
            raise ValueError('Copycat saves cannot enter Ultimate Collector.')
        # Randomized cards are banned in Ultimate Collector (user, 2026-11-16): they only exist in the run that made them.
        # A Randomizer run (all of its cards randomized) cannot enter; any other run leaves its randomized cards behind.
        if content.randomized_run(source):
            raise ValueError('Randomizer saves cannot enter Ultimate Collector.')
        if source.get('cheated'):
            raise ValueError(CHEATED)
        source_pool = [cid for cid in source['pool'] if not random_cards.is_random(cid)]
        name = str(value.get('name', '')).strip()
        if not name or len(name) > MAX_NAME_LENGTH:
            raise ValueError('Use a duelist name with 1–32 characters.')
        # Collector slots are numbered 1-9; a slot is taken while its duelist is alive.
        occupied = {entry['slot'] for entry in data['duelists'] if entry['status'] == 'alive'}
        target = int(value['slot'])
        if target not in range(1, 10) or target in occupied:
            raise ValueError('Choose an empty Collector slot.')
        marks = {str(card): value for card, value in (source.get('card_marks') or {}).items() if value in (1, -1)}
        duelist = dict(
            id=uuid.uuid4().hex,
            token=uuid.uuid4().hex + uuid.uuid4().hex,  # auth secret sent to the rooms server for this duelist
            slot=target,
            name=name,
            character=source['character'],
            pool=source_pool,
            status='alive',
            wins=0,
            history=[],
            deck={'main': [], 'side': [], 'extra': []},
            created=int(time.time() * 1000),
            card_marks=marks,
        )
        data['duelists'].append(duelist)
        # Save the duelist before clearing the source slot; load() finishes the move if we stop in between.
        data['pending_move'] = {'slot': slot, 'run': source}
        save(data)
        storage.clear_run(slot)
        data.pop('pending_move')
        save(data)
        return data
    duelist = next((entry for entry in data['duelists'] if entry['id'] == value.get('id')), None)
    if not duelist:
        raise ValueError('Collector not found.')
    if action == 'delete':
        if duelist.get('status') != 'deleted':
            # Only a duelist the server already marked 'deleted' may be removed locally.
            raise ValueError('Confirm deletion with the server first.')
        data['duelists'] = [entry for entry in data['duelists'] if entry['id'] != duelist['id']]
        save(data)
        storage.write((storage.ROOT / 'collector.json').with_suffix('.bak'), data)
        return data
    if action == 'mark':
        # value: {id, card: one card id or a list, mark: 1 (★), -1 (✕) or 0 (none)}. Local only; the server never sees marks.
        if duelist['status'] != 'alive':
            raise ValueError('This duelist has been eliminated.')
        ids = value.get('card')
        ids = ids if isinstance(ids, list) else [ids]
        mark = value.get('mark')
        if (
            mark not in (-1, 0, 1)
            or not ids
            or len(ids) > MAX_LIST_LENGTH
            or any(not isinstance(cid, int) or isinstance(cid, bool) for cid in ids)
        ):
            raise ValueError('Unknown card')
        marks = dict(duelist.get('card_marks') or {})
        for cid in ids:
            if mark:
                marks[str(cid)] = mark
            else:
                marks.pop(str(cid), None)
        if len(marks) > MAX_LIST_LENGTH:
            raise ValueError('Too many marked cards.')
        duelist['card_marks'] = marks
        save(data)
        return data
    if action == 'draft':
        if duelist['status'] != 'alive':
            raise ValueError('This duelist has been eliminated.')
        deck = value.get('deck', {})
        if any(
            not isinstance(deck.get(zone), list)
            or len(deck[zone]) > MAX_LIST_LENGTH
            or any(not isinstance(cid, int) for cid in deck[zone])
            for zone in ('main', 'side', 'extra')
        ):
            raise ValueError('Invalid deck draft.')
        duelist['draftDeck'] = copy.deepcopy(deck)
        save(data)
        return data
    if action == 'sync':
        # Copies the server's record over the local duelist (status, wins, history, pool, deck, room, defeat info).
        # Transport supplies the authenticated server record, never a local timeout.
        record = value['record']
        if record.get('id') != duelist['id']:
            raise ValueError('Wrong Collector receipt.')
        for key in ('status', 'wins', 'history', 'pool', 'deck', 'room', 'defeatedDeck', 'defeatedAt', 'defeatReason'):
            if key in record:
                duelist[key] = record[key]
        if duelist['status'] != 'alive':
            duelist.pop('pool', None)
            duelist.pop('deck', None)
            duelist.pop('draftDeck', None)
        save(data)
        # Scrub eliminated collections from the recovery backup, too.
        if duelist['status'] != 'alive':
            storage.write((storage.ROOT / 'collector.json').with_suffix('.bak'), data)
        return data
    raise ValueError('Unknown Collector operation.')
