"""Early-duel tables and the NPC deck lookup for the campaign.

campaign_expansion.py reads TUTORIALS (the opening-duel decks) and LP (the opponent's starting LP by round);
tag_campaign.py and tools/cpu_stats_seed.py use TUTORIALS too. tools/test_beginner_update.py reads EARLY_IDS.
"""

import json
from pathlib import Path

ROOT = Path(__file__).parent
# The opening-duel decks (data/tutorial-decks.json); a run picks one by its tutorial variant number.
TUTORIALS = json.loads((ROOT / 'data/tutorial-decks.json').read_text())
# Opponent ids (the values look like an early-duel order, unconfirmed); only tools/test_beginner_update.py reads it.
EARLY_IDS = {22: 0, 12: 1, 13: 3, 9: 2, 16: 4}
# The opponent's starting LP for each campaign round (round 0 is the first duel); Endless and Challenge Levels use 8000.
LP = [3000, 4000, 4500, 6000, 6000, 6500, 7500, 7500, 8000]
# Power staple -> weaker stand-in cards. Nothing reads it any more: adapt() below returns each deck unchanged.
REPLACEMENTS = {
    'Raigeki': ['Fissure', 'Raigeki Break'],
    'Dark Hole': ['Fissure', 'Two-Pronged Attack'],
    'Harpie\'s Feather Duster': ['Remove Trap', 'De-Spell'],
    'Heavy Storm': ['De-Spell', 'Remove Trap'],
    'Mirror Force': ['Reinforcements', 'Castle Walls', 'Waboku'],
    'Change of Heart': ['Brain Control', 'Block Attack'],
    'Snatch Steal': ['Brain Control', 'Block Attack'],
    'Monster Reborn': ['The Shallow Grave', 'Monster Recovery'],
    'Premature Burial': ['The Shallow Grave', 'Monster Recovery'],
    'Call of the Haunted': ['The Shallow Grave', 'Monster Recovery'],
    'Pot of Greed': ['Jar of Greed', 'Reckless Greed'],
    'Graceful Charity': ['Jar of Greed', 'Reckless Greed'],
    'United We Stand': ['Malevolent Nuzzler', 'Sword of Deep-Seated'],
    'Mage Power': ['Black Pendant', 'Malevolent Nuzzler'],
    'Axe of Despair': ['Sword of Deep-Seated', 'Malevolent Nuzzler'],
    'Delinquent Duo': ['Robbin\' Goblin', 'Robbin\' Zombie'],
    'Confiscation': ['Robbin\' Goblin', 'Robbin\' Zombie'],
    'The Forceful Sentry': ['Robbin\' Goblin', 'Robbin\' Zombie'],
}


def adapt(record, round_index, byid, byname):
    """The main deck to use for an NPC: a copy of the record's own main deck (the arguments are unused)."""
    # Tier-specific YDK files are authoritative. Runtime substitution homogenized
    # otherwise distinct NPC decks and could break ritual/fusion combinations.
    return record['main'][:]
