"""Dec 11 fused relic picks, part C (user: "38 ... Ritual monsters are added to the extra deck" and "45A (force the sudden
death, and make it ignore boss LP penalties)"): Thousand-Hand Rite and Sudden Death. relics_dec10.py holds their rows and
dispatches fused() here. Campaign rules: campaign_expansion.prepare_duel (Sudden Death's 2,000 LP) and its victory payout
(Sudden Death's coins); Thousand-Hand Rite is all duel script. Recipes are SECRET: no player text names a piece.
"""

SUDDEN_LP = 2000
# Thousand-Hand Rite tells the duel screen which Ritual Monsters wait in its Extra Deck (user, Dec 11: "make it put ritual
# monsters in the extra deck somehow, or at least make it look like they are in it"): RITE_HINT-1 starts a new list, then
# RITE_HINT+code once per waiting card (duel.js riteVault; the Extra Deck pile counts and lists them).
RITE_HINT = 4200000000000


def coin_factor(run, events):
    """Sudden Death: x3 victory coins, x6 for a win by turn 6 (one turn more when going second, as Speed Duelist counts)."""
    turns = max(
        [int(e.get("turns", 0) or 0) for e in events if e.get("kind") == "duel_metrics"]
        or [0]
    )
    return 6 if turns and turns <= 6 + int(run.get("first_player") == 1) else 3


def thousand_hand_rite():
    """The core keeps Ritual Monsters out of the Extra Deck (a card added there goes to the Deck; the duel-wide
    DUEL_EXTRA_DECK_RITUAL rule would move the opponent's too), so the relic keeps its own: at the start of the Duel, and at
    the start of every Draw Phase for a Ritual Monster that came back or a Tag partner's Deck, each Ritual Monster in your Deck
    leaves the Duel (Duel.RemoveCards) and an identical card waits outside it (Duel.CreateToken; it can be Special Summoned,
    a face-down banished card cannot). The saved Deck, the deck editor and the Duel's card lists never change.
    Ritual Spells find those cards too (the Ritual Archive method on Duel.IsExistingMatchingCard / SelectMatchingCard). For
    one of them, monsters in the hand and GY count as material and are banished instead of Tributed; monsters on the field are
    still Tributed. The material check and the release go through Duel.GetRitualMaterial, Card.IsCanBeRitualMaterial and
    Duel.ReleaseRitualMaterial (proc_ritual.lua); Card.SetMaterial, which proc_ritual calls just before the release, names the
    monster being summoned. `rp==0` is the owner (the mirrored copy flips it). sync() sends the waiting list to the duel
    screen (RITE_HINT) after each change, so the Extra Deck pile shows them.
    Unbound Rite's Extra Deck summon (relics_dec9b.rite_vault_summon) reads the vault through RITE_VAULTS and is told of each
    card put aside through RITE_ON_STORE; both are empty without it, and nothing here changes because of them.
    """
    from approved_relic_effects import event

    ritual = "c:IsType(TYPE_RITUAL) and c:IsMonster()"
    procedure = (
        """do local G=(_G and _G.Duel) or Duel
local vault=Group.CreateGroup() vault:KeepAlive()
local function mine(rp) return rp==0 end
local function waiting() return vault:Filter(function(c) return c:GetLocation()==0 end,nil) end
local function rite(c) return c~=nil and c:GetLocation()==0 and vault:IsContains(c) end
RITE_VAULTS=RITE_VAULTS or {} table.insert(RITE_VAULTS,rite)
local synced=''
local function sync() local codes={} for c in waiting():Iter() do codes[#codes+1]=c:GetOriginalCode() end table.sort(codes)
 local key=table.concat(codes,',') if key==synced then return end synced=key
 Duel.Hint(HINT_MESSAGE,0,"""
        + str(RITE_HINT - 1)
        + """) for _,code in ipairs(codes) do Duel.Hint(HINT_MESSAGE,0,"""
        + str(RITE_HINT)
        + """+code) end end
local function store() local g=Duel.GetMatchingGroup(function(c) return """
        + ritual
        + """ end,0,LOCATION_DECK,0,nil) if #g==0 then return sync() end
 for c in g:Iter() do local t=Duel.CreateToken(0,c:GetOriginalCode()) vault:AddCard(t) for _,f in ipairs(RITE_ON_STORE or {}) do f(t) end end G.RemoveCards(g) sync() end
local function banishable(c) return c:IsControler(0) and c:IsLocation(LOCATION_HAND|LOCATION_GRAVE) and c:IsMonster() and c:IsAbleToRemove() end
local wrapped=setmetatable({},{__mode='k'})
local nv=aux.NecroValleyFilter
aux.NecroValleyFilter=function(f,...) local r=nv(f,...) if f==Ritual.Filter then wrapped[r]=true end return r end
local function widen(f,p,s) return mine(p) and (f==Ritual.Filter or wrapped[f]) and s&LOCATION_HAND~=0 end
local ie,sm=G.IsExistingMatchingCard,G.SelectMatchingCard
G.IsExistingMatchingCard=function(f,p,s,o,n,ex,...) if ie(f,p,s,o,n,ex,...) then return true end
 if not widen(f,p,s) then return false end return G.GetMatchingGroupCount(f,p,s,o,ex,...)+#waiting():Filter(f,ex,...)>=n end
G.SelectMatchingCard=function(sp,f,p,s,o,lo,hi,ex,...) local extra=widen(f,p,s) and waiting():Filter(f,ex,...) or nil
 if not extra or #extra==0 then return sm(sp,f,p,s,o,lo,hi,ex,...) end
 local g=G.GetMatchingGroup(f,p,s,o,ex,...) g:Merge(extra) return g:Select(sp,lo,hi,nil) end
local gm=G.GetRitualMaterial
G.GetRitualMaterial=function(p,...) local g=gm(p,...) if mine(p) and #vault>0 then g:Merge(G.GetMatchingGroup(banishable,p,LOCATION_GRAVE,0,nil)) end return g end
local cm=Card.IsCanBeRitualMaterial
Card.IsCanBeRitualMaterial=function(c,sc,...) if rite(sc) and c:IsControler(0) and c:IsLocation(LOCATION_HAND|LOCATION_GRAVE) then return banishable(c) end
 return cm(c,sc,...) end
local last=nil
local setm=Card.SetMaterial
Card.SetMaterial=function(c,...) last=c return setm(c,...) end
local rel=G.ReleaseRitualMaterial
G.ReleaseRitualMaterial=function(g,...) local sc=last last=nil
 if not rite(sc) then return rel(g,...) end
 local ban=g:Filter(function(c) return c:IsLocation(LOCATION_HAND|LOCATION_GRAVE) end,nil)
 local rest=g:Filter(function(c) return not ban:IsContains(c) end,nil)
 local n=0 if #ban>0 then --[[relic-hint]] n=G.Remove(ban,POS_FACEUP,REASON_EFFECT|REASON_MATERIAL|REASON_RITUAL) end
 if #rest>0 then n=n+(rel(rest,...) or 0) end return n end
local s=Effect.GlobalEffect() s:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) s:SetCode(EVENT_STARTUP)
s:SetOperation(function(e) e:Reset() store() local g=waiting():Filter(function(c) return c:IsCanBeSpecialSummoned(e,0,0,true,false) end,nil)
 if #g>0 and Duel.GetLocationCount(0,LOCATION_MZONE)>0 then local n,i,sg=Duel.GetRandomNumber(1,#g),0,Group.CreateGroup()
 for c in g:Iter() do i=i+1 if i==n then sg:AddCard(c) end end
 Duel.SpecialSummon(sg,0,0,0,true,false,POS_FACEUP) sync() end end) Duel.RegisterEffect(s,0)
local w=Effect.GlobalEffect() w:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) w:SetCode(EVENT_SPSUMMON_SUCCESS)
w:SetOperation(function() sync() end) Duel.RegisterEffect(w,0)
"""
        + event("EVENT_PHASE_START|PHASE_DRAW", "store()")
        + " end"
    )
    draw = event(
        "EVENT_SPSUMMON_SUCCESS",
        "Duel.Draw(0,2,REASON_EFFECT)",
        "eg:IsExists(function(c) return c:IsControler(0) and " + ritual + " end,1,nil)",
    )
    return "\n".join((procedure, draw))


def sudden_death():
    """The LP and coins are campaign rules; in the Duel the relic only shows itself at the start, so players see why both
    sides have 2,000 LP (and passives.acts_in_duel counts it, as it does Glass Shard).
    """
    from approved_relic_effects import event

    return event("EVENT_STARTUP", "e:Reset() --[[relic-hint]]")


def fused(key):
    if key == "thousand_hand_rite":
        return thousand_hand_rite()
    if key == "sudden_death":
        return sudden_death()
    return None
