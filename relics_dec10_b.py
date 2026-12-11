"""Copycat Mirror and Destiny Draw, two of the user's Dec 11 fused relic picks (rows in relics_dec10.FUSED; recipes secret).

Copycat Mirror (#36B, the user's version): before each Duel the player chooses 1 other relic they own and it is copied
for that Duel; once per turn, when the opponent Normal or Special Summons a face-up monster, the player can Special
Summon a copy of it. The copy rides on Magic Mirror's run field, mirror_copy, so every rule that already counts Magic
Mirror's copy (approved_relics.has/copies, campaign_expansion.amount, the shop and coin relics) counts this one too.
The choice is run['copycat_choice']: asked once the opponent is picked, just before the Duel (user, Dec 11; client:
mobile.js askCopycat with copycat-mirror-ui.js, solo startDuel and Tag ready), cleared after each Duel, picked
by itself when only one relic can be copied, and random if a Duel starts without one (Draft-like paths with no prompt).

Destiny Draw (#47B): 2 more cards in the opening hand (campaign_expansion.amount 'opening' and the Tag finale add them),
and once per Duel the normal draw can be replaced by adding any card from the Deck.
"""

import random

KEY = 'copycat_mirror'
# Relics with nothing to copy for one Duel, as for Magic Mirror (campaign_expansion.prepare_duel), and the mirrors.
NOT_COPIED = ('copycat_mirror', 'magic_mirror', 'blank_relic', 'deck_thinning', 'cursed_singleton_pact')


def owns(run):
    """Whether the run owns Copycat Mirror and relics act (challenge_level -1 runs have no relic effects)."""
    return run.get('challenge_level') != -1 and KEY in run.get('artifacts', [])


def options(run):
    """Relics Copycat Mirror can copy: each other owned relic once, in the order they were gained."""
    import approved_relics as ar

    out = []
    for key in run.get('artifacts', []):
        if key not in NOT_COPIED and key not in ar.CHOICE_RELICS and key not in out:
            out.append(key)
    return out


def pending(run):
    """The relic choice waiting for the player, or None: {'kind':'copycat_mirror','relics':[keys]}. One option needs no
    question (before_duel takes it)."""
    if not owns(run):
        return None
    choices = options(run)
    if len(choices) < 2 or run.get('copycat_choice') in choices:
        return None
    return dict(kind=KEY, relics=choices)


def choose(run, value):
    """value: {'kind':'copycat_mirror','relic':key}."""
    key = str((value or {}).get('relic') or '')
    if not owns(run):
        raise ValueError('Copycat Mirror is required.')
    if key not in options(run):
        raise ValueError('Choose one of the relics shown.')
    run['copycat_choice'] = key


def before_duel(run, rng=random):
    """campaign_expansion.prepare_duel, after Magic Mirror's random pick: the chosen relic becomes this Duel's copy. With
    both mirrors owned the choice wins and Magic Mirror copies the same relic (there is one copy field)."""
    if not owns(run):
        return
    choices = options(run)
    pick = run.get('copycat_choice')
    if pick not in choices:
        pick = choices[0] if len(choices) == 1 else (rng.choice(choices) if choices else None)
    run['mirror_copy'] = pick


def after_duel(run):
    """The choice holds for one Duel: the next one asks again."""
    run.pop('copycat_choice', None)


def copycat_mirror():
    """Once per turn: any face-up monster the opponent Normal or Special Summoned (Flip Summons and Sets are neither) can be
    copied, from outside the Duel, ignoring its Summoning conditions (so it is not properly Summoned, official ruling).
    The optional pick is the question: cancel keeps the turn's use."""
    from approved_relic_effects import event

    foe = 'function(c) return c:IsFaceup() and c:IsSummonPlayer(1) end'
    op = f'''if Duel.GetLocationCount(0,LOCATION_MZONE)<=0 then return end local g=eg:Filter({foe},nil) if #g==0 then return end
 --[[relic-ask]] Duel.Hint(HINT_SELECTMSG,0,HINTMSG_SPSUMMON) local s=g:Select(0,0,1,nil) if #s==0 then return end used=Duel.GetTurnCount()
 local copy=Duel.CreateToken(0,s:GetFirst():GetOriginalCode()) --[[relic-hint]] Duel.SpecialSummon(copy,0,0,0,true,false,POS_FACEUP)'''
    cond = f'used~=Duel.GetTurnCount() and Duel.GetLocationCount(0,LOCATION_MZONE)>0 and eg:IsExists({foe},1,nil)'
    return (
        'do local used=-1 '
        + event('EVENT_SUMMON_SUCCESS', op, cond)
        + ' '
        + event('EVENT_SPSUMMON_SUCCESS', op, cond)
        + ' end'
    )


def destiny_draw():
    """EVENT_PREDRAW comes before each normal draw. On a yes, EFFECT_DRAW_COUNT 0 for this Draw Phase stops the normal
    draw and the chosen card is added instead (an add, not a draw). Once per Duel: once per team in Tag. The extra opening
    cards are not Lua (campaign_expansion.amount)."""
    return '''do local used=false local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_PREDRAW)
e:SetCondition(function() return not used and Duel.GetTurnPlayer()==0 and Duel.GetDrawCount(0)>0 and Duel.IsExistingMatchingCard(Card.IsAbleToHand,0,LOCATION_DECK,0,1,nil) end)
e:SetOperation(function(e) --[[relic-ask]] if not Duel.SelectYesNo(0,94) then return end
 Duel.Hint(HINT_SELECTMSG,0,HINTMSG_ATOHAND) local s=Duel.SelectMatchingCard(0,Card.IsAbleToHand,0,LOCATION_DECK,0,1,1,nil) if #s==0 then return end used=true
 local n=Effect.GlobalEffect() n:SetType(EFFECT_TYPE_FIELD) n:SetCode(EFFECT_DRAW_COUNT) n:SetProperty(EFFECT_FLAG_PLAYER_TARGET) n:SetTargetRange(1,0) n:SetValue(0) n:SetReset(RESET_PHASE|PHASE_DRAW) Duel.RegisterEffect(n,0)
 --[[relic-hint]] Duel.SendtoHand(s,nil,REASON_EFFECT) Duel.ShuffleDeck(0) end) Duel.RegisterEffect(e,0) end'''


# Destiny Draw's extra opening-hand cards per copy (campaign_expansion.amount 'opening').
OPENING_BONUS = 2


def fused(key):
    """Lua for one of this file's fused relics (relics_dec10.fused dispatches here), or None."""
    if key == 'copycat_mirror':
        return copycat_mirror()
    if key == 'destiny_draw':
        return destiny_draw()
    return None
