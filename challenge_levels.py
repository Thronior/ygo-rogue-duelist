"""Shared per-character challenge progression; missing levels remain level zero.

Challenge Level (LVL) 0 to 6 sets a run's difficulty; LVL -1 is the relicless run (no relics or curses). The profile
keeps each duelist's best cleared level in profile['character_levels'] (string duelist index -> level).
campaign_expansion.py checks and awards levels, android/mobile_backend.py serves the pickers and the modifier list."""

import storage

AMPLIFIED_LEVEL = 2  # Amplified Boss Curses: curses count twice from this level
ENGINE_UNLOCK_LEVEL = 5  # clearing this level with any duelist unlocks the Dueling Engine duelists
SLEEVE_LEVEL = 6  # clearing this level gives the duelist's card sleeve
# Short-Handed: cards lost from the opening hand per copy (more when amplified).
SHORT_HANDED_CARDS = 2
AMPLIFIED_SHORT_HANDED_CARDS = 3
# Withering Soul: LP lost per copy (times the curse scale), and the LP it never takes you below (lower when amplified).
DRAIN_LP = 1000
DRAIN_FLOOR = 2000
AMPLIFIED_DRAIN_FLOOR = 1000

# Player-facing text of each level, indexed by level number.
DESCRIPTIONS = [
    "No modifiers",
    "All enemies start with 8000 LP",
    "Amplified Boss Curses",
    "Duel coin rewards reduced by 25%",
    "Start with 4000 LP; between-duel healing capped at 4000 LP",
    "Opponents receive a thematic combat relic",
    "Start with a chosen curse. Curses persist through every duel; each boss adds one.",
]


# Mods may add levels after 6 (challenges.json, mod_hooks.content_loaded appends their texts; user 2026-12-07): the top
# level is the last text. Level 6 keeps its own rewards (the sleeve) and sharing stops at SHARED_CAP as before.
def top():
    """The highest level there is (6, or more when a mod adds levels)."""
    return len(DESCRIPTIONS) - 1


def highest(profile, character):
    """Best level this duelist has cleared; -1 when none."""
    return max(-1, min(top(), int(profile.get('character_levels', {}).get(str(character), -1))))


# Shared Challenge Level starts (user, 2026-11-26): once 3 different characters have beaten Level X, every character can
# start at X, up to 5 (Level 6 is never shared). This only unlocks levels: character_levels still holds each character's
# own clears, which the roster colours, "Completed" marks, sleeves and alternates read (user: colours change only when that
# character beats a run). android/web/difficulty-preference.js sharedStart mirrors this.
SHARED_CHARACTERS, SHARED_CAP = 3, 5


def shared_start(profile):
    """The highest level every duelist may start at because enough different duelists cleared the one before."""
    levels = []
    for value in (profile.get('character_levels') or {}).values():
        try:
            levels.append(max(-1, min(top(), int(value))))
        except (TypeError, ValueError):
            pass
    # User, 2026-11-30: 3 characters beating Level X let every character try the NEXT level (X+1), still capped at 5 (Level 6
    # is never shared). Before, they could only start at X itself.
    return min(
        SHARED_CAP,
        max(
            [
                level + 1
                for level in range(0, SHARED_CAP + 1)
                if sum(best >= level for best in levels) >= SHARED_CHARACTERS
            ],
            default=0,
        ),
    )


def unlocked(profile, character):
    """Highest level this duelist may start now: one above their own best, or the shared start if that is higher."""
    return min(top(), max(highest(profile, character) + 1, shared_start(profile)))


def validate(character, level):
    """Return the chosen level as an int, or raise ValueError when it is not open to this duelist yet."""
    level = int(level)
    if level == -1 and storage.profile().get('relicless_unlocked'):
        return -1
    if not 0 <= level <= unlocked(storage.profile(), character):
        raise ValueError('Beat the previous level with this character first.')
    return level


def award(profile, run):
    """After a cleared run: record its level as the duelist's best and flag what it unlocked on the run (level_unlocked, sleeve_unlocked)."""
    level = int(run.get('challenge_level', 0))
    if level < 0:
        return
    before = highest(profile, run['character'])
    new = max(before, level)
    levels = profile.setdefault('character_levels', {})
    levels[str(run['character'])] = new
    # Level 6 cleared for the first time: this character's card sleeve (android/web/sleeves.js).
    if new >= SLEEVE_LEVEL > before:
        run['sleeve_unlocked'] = True
    if new > before and new + 1 <= top():
        run['level_unlocked'] = new + 1
        profile.setdefault('character_last_levels', {})[str(run['character'])] = new + 1


def curse_scale(run):
    """Curse strength multiplier: 2 from Level 2 up (Amplified Boss Curses), else 1."""
    return 2 if run.get('challenge_level', 0) >= AMPLIFIED_LEVEL else 1


def curse_opening_hand(run, hand):
    """Opening hand size after the 'short_handed' curse (2 fewer cards per copy, 3 from Level 2)."""
    penalty = AMPLIFIED_SHORT_HANDED_CARDS if run.get('challenge_level', 0) >= AMPLIFIED_LEVEL else SHORT_HANDED_CARDS
    return max(0, int(hand) - penalty * run.get('curses', []).count('short_handed'))


def curse_description(run, key, default):
    """Text of curse `key` for this run: the amplified wording from Level 2 up, else `default`."""
    if run.get('challenge_level', 0) < AMPLIFIED_LEVEL:
        return default
    # Discord Dec 9 (Nori): amplified Time Limit reads "after 15 turns ... (counting that turn as the 1st turn)", not "20 turns
    # (counting that turn as the 6th turn)"; same count (approved_relic_effects.time_limit starts at 5 passed).
    return {
        'frailty': 'Your monsters lose 400 ATK during this duel.',
        'enemy_power': "The opponent's monsters gain 400 ATK.",
        'hunger': 'Your monsters lose 600 DEF.',
        'tax': 'Take 500 damage at the end of each of your turns.',
        'mercy': 'Your outgoing battle damage is reduced to one third.',
        'drain': 'Start this duel with 2000 fewer LP, minimum 1000.',
        'brittle': 'Your monsters lose 200 ATK and 400 DEF.',
        'short_handed': 'Start this duel with 3 fewer cards in your hand, minimum 0.',
        'exposed': 'You take twice as much battle damage during this duel.',
        'fireproof_vest': 'Your opponent takes no effect damage during this duel.',
        'spell_jammer': 'Activating a Spell Card costs 600 LP.',
        'trap_jammer': 'Activating a Trap Card costs 600 LP.',
        'monster_jammer': 'Activating a monster effect costs 600 LP.',
        'shield_breaker': 'You cannot Summon or Set monsters in Defense Position. Effects that would Summon a monster in Defense Position cannot be activated.',
        'relic_mirror': 'Your opponent gets 4 random relics you have during this duel.',
        'hand_limiter': 'Your hand size limit is reduced by 3 (min. 0).',
        'no_specials': 'You cannot Special Summon monsters.',
        'miller': 'Once per Duel, during your Standby Phase, send the top 50% of your Deck to the GY (rounded down).',
        'effect_reverser': 'Effect damage you inflict to your opponent becomes healing, and healing you give your opponent becomes damage.',
        'no_recovery': 'You cannot recover LP during this duel.',
        'rain_of_mercy': "At the start of your opponent's Standby Phase, they gain 800 LP.",
        'mirror_stats': 'Swap the original ATK and DEF of only your monsters.',
        'time_limit': "At the start of your opponent's first turn, they apply the effect of \"Final Countdown\" without paying its cost: after 15 turns have passed (counting that turn as the 1st turn), they win the Duel.",
        'junk': 'At the start of the Duel, shuffle 10 random cards from the Stinkers pack into your Deck. They are only in your Deck for this Duel.',
        'tribute_payment': 'You cannot Tribute Summon or Tribute Set monsters.',
        'ashen_droll': "You cannot add cards to your hand, except by drawing them, and you cannot draw cards, except for your normal draw (1 card) in your Draw Phase.",
        'ojamagic': "At the start of the Duel: Special Summon 3 \"Ojama Tokens\" (Beast/LIGHT/Level 2/ATK 0/DEF 1000) to your field in Defense Position. They cannot be Tributed for a Tribute Summon. Each time one of these Tokens leaves the field, its controller takes 1000 damage.",
    }.get(key, default)


def active_modifiers(run):
    """Rows ({kind, name, description, ...}) the run's modifier list shows: mode, curses, levels, opponent relics."""
    from content import CURSES

    if run.get('challenge_level') == -1:
        return [dict(kind='level', name='LVL -1', description='Disable all relics or curses')]
    rows = []
    import easy_mode

    if easy_mode.active(run):
        rows.append(easy_mode.modifier_row())
    import mod_modes

    rows.extend(mod_modes.modifier_rows(run))
    keys = run.get('curses') or ([run['boss_curse']] if run.get('boss_curse') else [])
    for key in dict.fromkeys(keys):
        if key in CURSES:
            name, description = CURSES[key]
            count = keys.count(key)
            rows.append(
                dict(
                    kind='curse',
                    key=key,
                    name=name + (' ×' + str(count) if count > 1 else ''),
                    description=curse_description(run, key, description)
                    + (' Applies ' + str(count) + ' times.' if count > 1 else ''),
                )
            )
    for level in range(1, min(top(), run.get('challenge_level', 0)) + 1):
        rows.append(dict(kind='level', name='LVL ' + str(level), description=DESCRIPTIONS[level]))
    from feedback_update import opponent_relic
    from content import ARTIFACTS

    key = opponent_relic(run)
    copied = run.get('mirrored_relics', []) if 'relic_mirror' in keys else []
    for relic in dict.fromkeys(([key] if key else []) + copied):
        # Keep the canonical effect wording so the client can translate it from the catalog.
        # A string rewritten here would no longer match the localized relic text.
        rows.append(dict(kind='opponent-relic', id=relic, name=ARTIFACTS[relic][0], description=ARTIFACTS[relic][2]))
    return rows


def suppress(run):
    """Enforce the relicless difficulty at campaign boundaries, including old saves."""
    # Easy mode (2026-11-24): no boss curses, enforced at the same boundaries (easy_mode.py).
    # Mod modes with "curses": 0 too, and Easy only while its curses are not tuned up (mod_modes.py).
    import mod_modes

    mod_modes.suppress(run)
    if run.get('challenge_level') != -1:
        return run
    run.update(
        artifacts=[],
        cursed_artifacts=[],
        curses=[],
        boss_curse=None,
        route_curses={},
        mirror_copy=None,
        starting_relic='none',
    )
    run.pop('cursed_offer', None)
    run['shop'] = [item for item in run.get('shop', []) if item.get('kind') != 'artifact']
    return run


def sync_engine_unlock(profile):
    """Derive progress from completed levels; preserve previously earned unlocks."""
    from content import CHARACTERS

    best = max((highest(profile, i) for i in range(len(CHARACTERS))), default=-1)
    profile['highest_challenge_level'] = best
    if best >= ENGINE_UNLOCK_LEVEL:
        profile['unlocked'] = sorted(
            set(profile.get('unlocked', [0, 1]))
            | {index for index, character in enumerate(CHARACTERS) if character.get('engine_deck')}
        )


def drained_lp(run, start):
    """Starting LP after Withering Soul. It never takes you below its floor, and LP already below that stay put."""
    scale = curse_scale(run)
    cost = DRAIN_LP * scale * run.get('curses', []).count('drain')
    return max(min(start, AMPLIFIED_DRAIN_FLOOR if scale >= 2 else DRAIN_FLOOR), start - cost) if cost else start
