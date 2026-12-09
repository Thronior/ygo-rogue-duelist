"""Runs the real campaign on campaign files a mod changed (tools/tests/test_mod_changes.mjs): game duelists' loadouts and
signature cards, and code added to game relics. Prints JSON."""
import json, os, sys

folder = sys.argv[1]
os.chdir(folder)
sys.path.insert(0, folder)
import campaign as g, content, mod_hooks, passives  # noqa: E402

yugi = content.CHARACTERS[0]
out = dict(problems=mod_hooks.problems, main=dict(name=yugi['loadout_name'], cards=yugi['cards']),
           alternate={k: yugi['alternate'].get(k) for k in ('name', 'cards', 'starting_relic', 'starting_packs')},
           effects={k: content.ART_INFO[k]['effect'] for k in ('seal', 'mage', 'urn')})
run = dict(artifacts=['seal', 'mage', 'urn'], challenge_level=0, curses=[], round=0)
out['script'] = passives.script(run)
out['deck'] = content.opponent_record(0, 0)['main']  # Yami Yugi, Tier 1: the mod's deck
out['other'] = content.opponent_record(3, 0)['main']  # Yami Yugi, Tier 2: still the game's
print(json.dumps(out))
