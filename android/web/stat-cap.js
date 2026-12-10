// ATK, DEF and damage cap (user, 2026-12-01): "set a limit of 1M to ATK and DEF and damage values, once reached it should
// just display as the infinity sign". Relics, curses, Endless loops and stacking effects could otherwise grow them
// without bound, up to the core's 32-bit overflow.
// Loaded by engine.js into every duel (solo, Tag, Draft, PvP, Free Duels, CPU viewer, Shadow Betting and deck sims), after
// the run's passives, like lp-cap.js. In the core:
// - ATK/DEF: one field EFFECT_SET_ATTACK_FINAL and one EFFECT_SET_DEFENSE_FINAL on every monster. Field "final" effects
//   with EFFECT_FLAG_DELAY run after every other ATK/DEF change (card.cpp get_attack/get_defense), and inside their value
//   c:GetAttack() returns the value worked out so far (the core's temp.attack), so the clamp reads the finished total
//   without recursing. Below the cap it returns the same number, so nothing else changes.
// - Damage: one EFFECT_CHANGE_DAMAGE on both players. Battle damage goes through the same step as effect damage, so no
//   single instance takes more than the cap. Registered after the passives, it runs after the relics' own changes.
// - LP gain: Duel.Recover never adds more than the 10,000,000 LP cap at once (lp-cap.js locks a player there anyway),
//   so a huge gain cannot overflow the 32-bit LP total.
// Cost: one small Lua call per ATK or DEF read of a face-up monster and per damage instance; no polling.
import { LP_CAP } from './lp-cap.js';
// 1,000,000: the highest ATK, DEF or damage value; larger values display as ∞.
export const STAT_CAP = 1000000;
// One formatter for every ATK, DEF and damage number on screen: the cap and above show as ∞, the rest as before.
// format turns a number below the cap into text (String by default, e.g. n=>n.toLocaleString()).
export const statText = (value, format = String) => {
  const n = Number(value);
  return Number.isFinite(n) && Math.abs(n) >= STAT_CAP ? '∞' : format(value);
};
// A signed change ("+500", "-300", "+∞").
export const signedStatText = value => {
  const n = Number(value) || 0;
  return (n >= 0 ? '+' : '-') + statText(Math.abs(n));
};
export const statCapRules = `
do
 local CAP=${STAT_CAP}
 local function capped(get) return function(e,c) local v=get(c) if v>CAP then return CAP end return v end end
 local a=Effect.GlobalEffect()
 a:SetType(EFFECT_TYPE_FIELD) a:SetCode(EFFECT_SET_ATTACK_FINAL)
 a:SetProperty(EFFECT_FLAG_IGNORE_IMMUNE|EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE|EFFECT_FLAG_DELAY)
 a:SetTargetRange(LOCATION_MZONE,LOCATION_MZONE)
 a:SetValue(capped(Card.GetAttack)) Duel.RegisterEffect(a,0)
 local d=a:Clone() d:SetCode(EFFECT_SET_DEFENSE_FINAL) d:SetValue(capped(Card.GetDefense)) Duel.RegisterEffect(d,0)
 local m=Effect.GlobalEffect()
 m:SetType(EFFECT_TYPE_FIELD) m:SetCode(EFFECT_CHANGE_DAMAGE)
 m:SetProperty(EFFECT_FLAG_PLAYER_TARGET|EFFECT_FLAG_CANNOT_DISABLE|EFFECT_FLAG_UNCOPYABLE) m:SetTargetRange(1,1)
 m:SetValue(function(e,re,val) if val>CAP then return CAP end return val end) Duel.RegisterEffect(m,0)
 local recover=Duel.Recover
 Duel.Recover=function(p,v,...) if type(v)=='number' and v>${LP_CAP} then v=${LP_CAP} end return recover(p,v,...) end
end
`;
