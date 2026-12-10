"""Cheat mode (testing code "wieniehutjunior", user 2026-11-28/29): debug_codes.cheat_run applies the room tool's run
actions to a solo run, and the backend only accepts them while the profile has cheat mode on."""

import random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
import campaign as g, content, debug_codes

sys.path.insert(0, str(Path(__file__).resolve().parent))
from source_text import has_code

checks = 0


def ok(value, why):
    global checks
    assert value, why
    checks += 1


run = g.new_run(0, random.Random(5))
gold, lp = run['gold'], run['lp']
debug_codes.cheat_run(run, {'kind': 'coins', 'amount': 100})
ok(run['gold'] == gold + 100, 'coins go up')
debug_codes.cheat_run(run, {'kind': 'coins', 'amount': -(10**6)})
ok(run['gold'] == 0, 'coins never below 0')
debug_codes.cheat_run(run, {'kind': 'run-lp', 'amount': -(10**6)})
ok(run['lp'] == 1, 'run LP never below 1')
debug_codes.cheat_run(run, {'kind': 'run-lp', 'amount': 999})
ok(run['lp'] == 1000, 'run LP goes up')

relic = next(
    k for k in content.ARTIFACTS if k not in run['artifacts'] and not k.startswith('cursed_') and k in content.ART_INFO
)
debug_codes.cheat_run(run, {'kind': 'relic-add', 'key': relic})
ok(relic in run['artifacts'], 'relic added')
try:
    debug_codes.cheat_run(run, {'kind': 'relic-add', 'key': relic})
    ok(False, 'a second copy is refused')
except ValueError:
    ok(True, 'a second copy is refused')
debug_codes.cheat_run(run, {'kind': 'relic-remove', 'key': relic})
ok(relic not in run['artifacts'], 'relic removed')

shadow = next(k for k in content.ARTIFACTS if k.startswith('cursed_') and k not in run['artifacts'])
debug_codes.cheat_run(run, {'kind': 'relic-add', 'key': shadow})
ok(shadow in run.get('cursed_artifacts', []), 'a shadow relic is marked like a bought one')
debug_codes.cheat_run(run, {'kind': 'relic-remove', 'key': shadow})
ok(shadow not in run.get('cursed_artifacts', []), 'and unmarked when removed')

curse = next(iter(content.CURSES))
debug_codes.cheat_run(run, {'kind': 'curse-add', 'key': curse})
ok(curse in run['curses'], 'curse added')
debug_codes.cheat_run(run, {'kind': 'curse-remove', 'key': curse})
ok(curse not in run['curses'], 'curse removed')

card = next(iter(g.BY_ID))
before = run['pool'].count(card)
debug_codes.cheat_run(run, {'kind': 'pool', 'code': card, 'count': 3})
ok(run['pool'].count(card) == before + 3, '3 copies added to the pool')
for bad in (
    {'kind': 'pool', 'code': card, 'count': 4},
    {'kind': 'pool', 'code': -1},
    {'kind': 'curse-add', 'key': 'nope'},
    {'kind': 'text'},
):
    try:
        debug_codes.cheat_run(run, bad)
        ok(False, f'refused {bad}')
    except (ValueError, KeyError):
        ok(True, f'refused {bad}')

backend = (ROOT / 'android/mobile_backend.py').read_text(encoding='utf8')
ok(
    has_code(backend, "elif action=='cheat-run':")
    and has_code(backend, "if not storage.profile().get('cheat_mode'):raise ValueError('Cheat mode is off.')"),
    'the backend checks cheat mode first',
)
ok(has_code(backend, "elif value=='wieniehutjunior':"), 'the testing code toggles cheat mode')
web = (ROOT / 'android/web/mobile.js').read_text(encoding='utf8')
ok(
    has_code(web, "const CHEAT_SCREENS=new Set(['draft','shop','routes','duel','ending','tag']);"),
    'only on run screens',
)
ok(has_code(web, 'if(tag){const result=await tagUI.session.admin(act)'), 'the Tag host goes through TagSession.admin')
ok(
    has_code((ROOT / 'android/web/duel.js').read_text(encoding='utf8'), 'adminApply(op){'),
    'solo duels can apply duel changes',
)
print(f'PASS cheat mode Nov 29: {checks} checks')
