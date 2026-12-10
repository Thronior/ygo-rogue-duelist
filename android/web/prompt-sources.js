// Where a card choice or a locked Battle Phase comes from (developer, 2026-12-01). Loaded by engine.js into every duel,
// like lp-cap.js. Both scripts only send hints: no game state changes, so replays and online duels play the same.
//
// 1. Mandatory effects ("only pop it up for a couple seconds and only with mandatory effects that trigger"): while a
//    mandatory effect resolves on its own (forced trigger, forced quick effect, or a continuous rule such as The
//    Unfriendly Amazon's Standby Phase Tribute) and makes the local player choose cards, its card's code is sent once,
//    just before the choice. Effects the player chose to activate, optional ones (a Yes/No asked first) and summons the
//    player started send nothing. Loaded before the cards, so every card's operation is covered.
// 2. Battle Phase locks: the card whose effect keeps the local player out of the Battle Phase (EFFECT_CANNOT_BP: Soul
//    Charge, Thunder of Ruler, D.D. Borderline...) or skips it (EFFECT_SKIP_BP: Great Long Nose, Frozen Soul), sent when
//    it changes. The client names it only when the player taps the Battle Phase button.
// Hints are sent as HINT_MESSAGE values. These bases are far above any real message id; the card code is added to them.
// FORCED_SOURCE_HINT + code = source of a forced effect; BATTLE_LOCK_HINT + kind*SPAN + code = Battle Phase lock.
export const FORCED_SOURCE_HINT = 3500000000000,
  BATTLE_LOCK_HINT = 3600000000000;
// Gap between lock kinds inside the battle-lock hint (card codes are far below this).
const SPAN = 10000000000;
// Card code from a forced-effect hint, or 0 when the hint is something else.
export function forcedSourceCode(hint) {
  const v = Number(hint) - FORCED_SOURCE_HINT;
  return v > 0 && v < SPAN ? v : 0;
}
// {kind:'cannot'|'skip'|null, code} or null when the hint is something else.
export function battleLockState(hint) {
  const v = Number(hint) - BATTLE_LOCK_HINT;
  if (!(v >= 0 && v < 3 * SPAN)) return null;
  const kind = Math.floor(v / SPAN);
  return { kind: kind === 1 ? 'cannot' : kind === 2 ? 'skip' : null, code: v % SPAN };
}

// Lua appended to the duel scripts (engine.js loads it). Wraps Effect.SetOperation/SetTarget and the card-selection
// functions, so the first selection of a mandatory effect sends its card code once.
export const forcedSourceRules = `
do
 local FORCED=EFFECT_TYPE_TRIGGER_F|EFFECT_TYPE_QUICK_F|EFFECT_TYPE_CONTINUOUS
 local source,told=nil,false
 -- Never names a card the chooser cannot see (the other player's hand, Deck, Extra Deck or face-down cards).
 local function public(c,p)
  return c:GetCode()>0 and not (c:IsControler(1-p) and (c:IsLocation(LOCATION_HAND|LOCATION_DECK|LOCATION_EXTRA) or c:IsFacedown()))
 end
 local function done(was,wastold,...) source,told=was,wastold return ... end
 local function wrap(set,types)
  return function(e,fn,...)
   if type(fn)~='function' then return set(e,fn,...) end
   return set(e,function(e,tp,eg,ep,ev,re,r,rp,chk,chkc,...)
    if types~=nil and (chk==0 or chkc~=nil) then return fn(e,tp,eg,ep,ev,re,r,rp,chk,chkc,...) end
    local was,wastold=source,told
    -- flag Dec 9 (6ec9fe4d4c): the core can call an operation without its effect (e=nil); nothing to name then.
    local h=e~=nil and e:GetType()&(types or FORCED)~=0 and e:GetHandler() or nil
    if h and type(h.GetCode)~='function' then h=nil end
    source,told=h,false
    return done(was,wastold,fn(e,tp,eg,ep,ev,re,r,rp,chk,chkc,...))
   end,...)
  end
 end
 Effect.SetOperation=wrap(Effect.SetOperation)
 Effect.SetTarget=wrap(Effect.SetTarget,EFFECT_TYPE_TRIGGER_F|EFFECT_TYPE_QUICK_F)
 local function tell(p)
  if source and not told and (p==0 or p==1) and public(source,p) then told=true Duel.Hint(HINT_MESSAGE,p,${FORCED_SOURCE_HINT}+source:GetCode()) end
 end
 local function first(lib,name)
  local f=lib[name] if type(f)~='function' then return end
  lib[name]=function(p,...) tell(p) return f(p,...) end
 end
 local function second(lib,name)
  local f=lib[name] if type(f)~='function' then return end
  lib[name]=function(g,p,...) tell(p) return f(g,p,...) end
 end
 for _,n in ipairs({'SelectMatchingCard','SelectReleaseGroup','SelectReleaseGroupEx','SelectReleaseGroupCost','SelectTribute','SelectTarget','SelectFusionMaterial'}) do first(Duel,n) end
 for _,n in ipairs({'Select','FilterSelect','SelectWithSumEqual','SelectWithSumGreater'}) do second(Group,n) end
 local unselect=Group.SelectUnselect
 if type(unselect)=='function' then Group.SelectUnselect=function(g,sg,p,...) tell(p) return unselect(g,sg,p,...) end end
 -- "You can ...": a Yes/No first makes the rest of that effect the player's choice.
 for _,n in ipairs({'SelectYesNo','SelectEffectYesNo'}) do
  local f=Duel[n] if type(f)=='function' then Duel[n]=function(p,...) if source then told=true end return f(p,...) end end
 end
end
`;

// Lua: on every EVENT_ADJUST it checks player 0's Battle Phase restrictions and sends a hint when they change.
// kind 0 = none, 1 = cannot enter Battle Phase, 2 = skips it.
export const battleLockRules = `
do
 local last=-1
 local e=Effect.GlobalEffect() e:SetType(EFFECT_TYPE_FIELD|EFFECT_TYPE_CONTINUOUS) e:SetCode(EVENT_ADJUST)
 e:SetOperation(function()
  local kind,x=1,Duel.IsPlayerAffectedByEffect(0,EFFECT_CANNOT_BP)
  if not x then kind,x=2,Duel.IsPlayerAffectedByEffect(0,EFFECT_SKIP_BP) end
  local code=0
  if x then local h=x:GetHandler() or x:GetOwner() code=h and h:GetOriginalCode() or 0 else kind=0 end
  local v=kind*${SPAN}+code
  if v~=last then last=v Duel.Hint(HINT_MESSAGE,0,${BATTLE_LOCK_HINT}+v) end
 end)
 Duel.RegisterEffect(e,0)
end
`;
