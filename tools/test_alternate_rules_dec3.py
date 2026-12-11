"""Alternate Rules (alternate_rules.py): Best of 3 makes every encounter a match of up to three duels; Legacy
keeps the cards a run owned for the next Legacy run. Both count for achievements and unlocks."""
import json, random, sys, tempfile
from pathlib import Path
from unittest.mock import patch
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import campaign as g, storage, challenge_levels, alternate_rules as ar
from content import BOSS_EVERY

(ROOT / 'temp').mkdir(exist_ok=True)
base = Path(tempfile.mkdtemp(prefix='alternate-rule-', dir=ROOT / 'temp'))
storage.ROOT = base; g.SAVE = base / 'run.json'; g.RUNTIME = base / 'runtime'; g.RUNTIME.mkdir()


def fresh(rules=None, character=0, seed=7, level=0, easy=False):
    run = g.new_run(character, random.Random(seed), level=level, easy=easy, rules=rules)
    run['_save_slot'] = 1
    return run


def ready(run):
    g.auto_deck(run)
    assert g.validate(run) is None, g.validate(run)


def duel(run, rng, won, lp=None):
    g.prepare_duel(run, rng)
    g.finish_duel(run, dict(protocol=1, id=run['duel']['id'], winner=0 if won else 1,
                            lp=(4000 if won else 0) if lp is None else lp, events=[]), rng)


def profile():
    return storage.read(storage.ROOT / 'profile.json', {}) or {}


# Choosing the mode: unknown modes are refused, Easy mode never joins a alternate_rules run, ordinary runs stay ordinary.
try:
    fresh('forever'); raise AssertionError('unknown modes are refused')
except ValueError:
    pass
both = fresh(ar.BEST_OF_3, easy=True)
assert both['alternate_rules'] == ar.BEST_OF_3 and not both.get('easy'), 'Alternate Rules runs are never easy runs'
plain = fresh()
assert not ar.active(plain) and 'alternate_rules' not in plain
assert challenge_levels.active_modifiers(fresh(ar.LEGACY))[0]['kind'] == 'alternate_rules', 'the run shows its mode'

# 1. Best of 3: each opponent is a match; the first to two duel wins takes it.
run = fresh(ar.BEST_OF_3, seed=21); ready(run); rng = random.Random(5)
start_lp, opponent = run['lp'], run['opponent']
pool, relics = list(run['pool']), list(run['artifacts'])
duel(run, rng, won=False)
assert run['stage'] == 'shop' and run['round'] == 0 and run['lp'] == start_lp, (run['stage'], run['round'], run['lp'])
assert run['match'] == dict(wins=0, losses=1, lp=start_lp) and run['last_match']['decided'] is False, run['match']
assert run['routes'] == [opponent] and run['opponent'] == opponent, 'the match goes on against the same opponent'
assert run['pool'] == pool and run['artifacts'] == relics and run['duels_lost'] == 1, 'nothing is lost'
assert run['shop'], 'the shop is stocked even when the match began from the draft'
assert 'finished_at' not in run and storage.run_path(1).exists(), 'the run is still saved, not archived as over'
assert any(r['name'] == 'Best of 3 match' for r in challenge_levels.active_modifiers(run)), 'the score is shown'
loaded = g.load_run(1)
assert loaded and loaded['stage'] == 'shop' and loaded['match']['losses'] == 1, 'the match survives a reload'
gold, cards = loaded['gold'], len(loaded['pool'])
duel(loaded, rng, won=True, lp=3000)
assert loaded['round'] == 0 and loaded['stage'] == 'shop' and loaded['match'] == dict(wins=1, losses=1, lp=start_lp)
assert loaded['lp'] == start_lp, 'every duel of the match starts with the LP the match began with'
assert loaded['gold'] >= gold and len(loaded['pool']) == cards, 'an undecided win pays coins but no reward cards'
assert 'loss' not in loaded, "the lost duel's text belongs to that duel only"
duel(loaded, rng, won=True, lp=3000)
assert loaded['round'] == 1 and 'match' not in loaded and loaded['last_match'] == dict(wins=2, losses=1, decided=True, won=True)
assert len(loaded['pool']) > cards and loaded['lp'] >= 3000, 'the match win pays the usual rewards'
assert [t['won'] for t in loaded['timeline']] == [False, True, True], loaded['timeline']
# Two straight wins take the match; two losses end the run.
sweep = fresh(ar.BEST_OF_3, seed=24); ready(sweep); r = random.Random(8)
duel(sweep, r, won=True)
assert sweep['round'] == 0 and sweep['match']['wins'] == 1
duel(sweep, r, won=True)
assert sweep['round'] == 1 and 'match' not in sweep
lost = fresh(ar.BEST_OF_3, seed=25); ready(lost); r = random.Random(9)
duel(lost, r, won=False); duel(lost, r, won=False)
assert lost['stage'] == 'gameover' and 'match' not in lost and lost['last_match']['decided'], lost['stage']
# A boss match: an undecided win brings no shadow relic, the boss cannot be rerolled mid-match.
boss = fresh(ar.BEST_OF_3, seed=22); ready(boss); boss['round'] = BOSS_EVERY - 1; g.routes(boss, rng)
boss_id = boss['opponent']
duel(boss, rng, won=True)
assert boss['stage'] == 'shop' and boss['round'] == BOSS_EVERY - 1 and boss['opponent'] == boss_id
assert not boss.get('cursed_offer'), 'the shadow relic comes with the match win'
import boss_selection
boss['gold'] = 999
try:
    boss_selection.reroll(g, boss); raise AssertionError('no boss reroll mid-match')
except ValueError as e:
    assert 'best-of-3' in str(e), e
duel(boss, rng, won=True)
assert boss['round'] == BOSS_EVERY and 'match' not in boss
# Fixed-deck duelists get Best of 3 too.
storage.write(storage.ROOT / 'profile.json', dict(unlocked=[0, 1, 37]))
copycat = fresh(ar.BEST_OF_3, character=37)
assert copycat['alternate_rules'] == ar.BEST_OF_3
storage.write(storage.ROOT / 'profile.json', {})

# 2. Achievements, unlocks, records and collection count like a Normal run (community PR, 2026-12-03).
before = profile().get('victories', 0)
won = fresh(ar.BEST_OF_3, seed=23); ready(won); r = random.Random(2)
duel(won, r, won=True); duel(won, r, won=True)
assert profile().get('victories', 0) == before + 2, 'each won duel counts'
assert profile().get('best_payout') is not None, 'personal records count'
storage.register_collection(won)
assert (storage.ROOT / 'registered-cards.json').exists(), 'alternate_rules cards join the collection'

# 3. Legacy: a defeat ends the run and keeps its cards for the next Legacy run.
storage.write(storage.ROOT / 'profile.json', {})
first = fresh(ar.LEGACY, seed=31); ready(first)
assert first['vault_cards'] == 0, 'the first run has nothing saved yet'
duel(first, random.Random(4), won=False)
assert first['stage'] == 'gameover', 'Legacy still ends the run'
vault = profile().get(ar.VAULT_KEY)
assert vault and first['vault_saved'] == len(vault), vault
assert vault == ar.kept_cards(first, g.limit_identity)
signatures = len(first['guaranteed'])
assert vault[0] == first['pool'][signatures], 'the signature cards come back with the duelist, not the vault'
second = fresh(ar.LEGACY, seed=32)
assert second['vault_cards'] == len(vault) and second['pool'][-len(vault):] == vault, 'the vault joins the new pool'
kept = set(range(len(second['pool']) - len(vault), len(second['pool'])))
assert not kept & set(second['selected']), 'kept cards wait outside the deck'
ready(second)
# The vault keeps at most three copies of a card and becomes the cards the run owned at its end.
many = g.BY_NAME['Dark Magician']['id']
second['pool'].extend([many] * 5)
duel(second, random.Random(6), won=False)
vault2 = profile()[ar.VAULT_KEY]
assert sum(g.limit_identity(c) == g.limit_identity(many) for c in vault2) <= ar.COPIES, vault2
assert len(vault2) <= ar.VAULT_MAX and set(vault) - {many} <= set(vault2), 'the previous cards are still kept'
# Other runs never see the vault, and Best of 3 runs do not touch it.
assert fresh(ar.BEST_OF_3, seed=33)['vault_cards'] == 0 and len(fresh(seed=33)['pool']) < len(fresh(ar.LEGACY, seed=33)['pool'])
# Fixed-deck duelists have no pool to carry.
storage.write(storage.ROOT / 'profile.json', dict(unlocked=[0, 1, 37], legacy_vault=vault2))
copycat = fresh(ar.LEGACY, character=37)
assert copycat['vault_cards'] == 0 and copycat['legacy_carries'] is False
# Cards that left the card pool are dropped from the vault quietly.
assert ar.vault({ar.VAULT_KEY: [vault2[0], 12345, 'x', 195_000_000]}, g.BY_ID) == [vault2[0]]

# Legacy counts too.
storage.write(storage.ROOT / 'profile.json', {})
carry_win = fresh(ar.LEGACY, seed=34); ready(carry_win); duel(carry_win, random.Random(3), won=True)
assert profile().get('victories') == 1 and carry_win['round'] == 1, 'a Legacy win counts'

# The shared client backend still starts installed Mod modes, and retains the Alternate Rules selection on restart.
from android import mobile_backend
import mod_modes

def start_from_client(**option):
    return json.loads(mobile_backend.dispatch(json.dumps(dict(
        action='new', value=dict(character=0, slot=2, replace=True, **option),
    ))))['run']

mode_id = 'test-mode'
mode_spec = mod_modes._check_mode(dict(id=mode_id, name='Test Mode', lp=6000), 'Test Mod', {})
with patch.dict(mod_modes.modes(), {mode_id: mode_spec}):
    modded = start_from_client(mode=mode_id)
    assert modded['mode'] == mode_id and modded['lp'] == 6000 and not ar.active(modded)

match_run = start_from_client(alternate_rules=ar.BEST_OF_3)
assert ar.best_of_3(match_run) and not match_run.get('mode')
restarted = json.loads(mobile_backend.dispatch('{"action":"restart-run"}'))['run']
assert ar.best_of_3(restarted) and mobile_backend.restartable(restarted)
ready(restarted)
duel(restarted, random.Random(5), won=False)
assert not mobile_backend.restartable(restarted), 'restart must stop after game one of the opening match'

print('PASS Alternate Rules: Best of 3 matches, Legacy keeps cards between runs, progress counts')
