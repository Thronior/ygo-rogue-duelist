"""Exercise trusted lifecycle hooks through campaign creation and profile updates."""
import random
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import campaign as game
import mod_hooks
import storage


HOOKS = """
def on_profile_loaded(profile):
    profile.setdefault('mod:lifecycle_vault', [123])

def on_run_started(run, profile, rng):
    run['test_vault'] = profile['mod:lifecycle_vault'][:]
    run['test_start_roll'] = rng.randrange(10)

def on_run_ended(run, profile, won):
    profile.setdefault('mod:lifecycle_outcomes', []).append(won)
    profile['mod:lifecycle_vault'] = run['pool'][:1]
"""


def main():
    with TemporaryDirectory() as folder:
        root = Path(folder)
        for package, code in (('lifecycle_trusted', HOOKS), ('lifecycle_untrusted', 'raise AssertionError("untrusted hook loaded")')):
            module = root / 'mods' / package / 'hooks.py'
            module.parent.mkdir(parents=True)
            module.write_text(code, encoding='utf8')
        enabled = [
            dict(package='lifecycle_trusted', name='Trusted fixture', trusted=True),
            dict(package='lifecycle_untrusted', name='Untrusted fixture', trusted=False),
        ]
        with (
            patch.object(storage, 'ROOT', root / 'saves'),
            patch.object(mod_hooks, 'ROOT', root),
            patch.object(mod_hooks, '_enabled', enabled),
            patch.object(mod_hooks, '_modules', None),
            patch.object(sys, 'path', [str(root), *sys.path]),
        ):
            run = game.new_run(0, random.Random(42))
            assert run['test_vault'] == [123]
            assert 0 <= run['test_start_roll'] < 10
            run['stage'] = 'shop'
            game.update_profile(run, True)
            assert 'mod:lifecycle_outcomes' not in storage.profile()

            run.update(stage='complete', reward_slots={'pending': True})
            game.update_profile(run, True)
            assert 'mod:lifecycle_outcomes' not in storage.profile()

            run['reward_slots']['pending'] = False
            game.update_profile(run)  # The shared client's reward-accept call omits won.
            game.update_profile(run, True)
            assert storage.profile()['mod:lifecycle_outcomes'] == [True]
            next_run = game.new_run(0, random.Random(43), easy=True)
            assert next_run['test_vault'] == run['pool'][:1]
            next_run.update(stage='gameover', lp=0)
            game.update_profile(next_run)
            game.update_profile(next_run)
            assert storage.profile()['mod:lifecycle_outcomes'] == [True, False]
            assert not mod_hooks.problems, mod_hooks.problems
    print('PASS trusted profile lifecycle and terminal persistence')


if __name__ == '__main__':
    main()
