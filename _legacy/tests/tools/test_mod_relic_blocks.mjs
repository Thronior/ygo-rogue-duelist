// Every relic block (mod_relic_blocks.py, user 2026-12-07) in a real duel: their Lua, written for the player (relics,
// Challenge Level "blocks") and for the opponent (Challenge Level "opponent_blocks"), runs through a whole duel the
// CPU plays for both sides without a Lua error, and the "After a duel" blocks change the run.
//   runtime/ai/node.exe tools/tests/test_mod_relic_blocks.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { MobileDuel } from "../../android/web/duel.js";
import { shuffleCPUDeck } from "../../android/web/cpu-deck-model.js";

const ROOT = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  ),
  WEB = path.join(ROOT, "android/web");
const readJson = (file) =>
  JSON.parse(fs.readFileSync(file, "utf8").replace(/^﻿/, ""));
const PY = String.raw`
import json, random, sys
sys.path.insert(0, '.');sys.path.insert(0,'game')
import mod_relic_blocks as m
C = m.CATALOGUE
def block(part, k):
    b = {'k': k}
    for key, kind in C[part][k]['params'].items():
        if kind == 'to':  # the named-card blocks: where to send it (the first choice for each place)
            b[key] = m.NAMED_TO[k][0]; continue
        if kind == 'choice':  # menus of words ({mult}, {count}...): the first one
            b[key] = m.PARAM_CHOICES[key][0][0]; continue
        b[key] = kind[1] if isinstance(kind, tuple) and kind[1] > 0 else (kind[2] if isinstance(kind, tuple) else {'whose': 'each', 'side': 'opponent', 'monster': 'any', 'card': 'Blue-Eyes White Dragon', 'from': 'hand_deck', 'from_field': 'hand_field'}[kind])
    return b
# Summon procedures, their costs and the "it" blocks have their own test (test_mod_relic_procedure.mjs), so has
# redirect_attack (test_mod_redirect_attack.mjs: only at the opponent's attack declaration).
# The blocks of the moment's monster, battle and amount (foe_move, *_event) run at their moments in test_relic_ideas.mjs.
regular = [block('do', k) for k in C['do'] if k not in m.ALWAYS_ACTIONS | m.CAMPAIGN_ACTIONS | m.IT_ACTIONS | set(m.EVENT_AMOUNT) | {'redirect_attack', 'negate_attack', 'foe_move'}]
# "your LP become 1" then "lose 1 LP" at every trigger would end the duel on turn 1.
regular = [dict(b, n=8000) if b['k'] == 'set_lp' else b for b in regular] + [block('do', k) for k in ('boost_atk', 'weaken_def')]
# Archetype monsters (player question, Dec 10): "set:<name>" checks the set code and quotes the name in the text.
regular += [dict(block('do', 'boost_atk'), monster='set:Harpie'), dict(block('do', 'revive'), monster='set:Harpie')]
assert m.text([{'do': [{'k': 'boost_atk', 'monster': 'set:Harpie', 'n': 300}]}]) == '"Harpie" monsters you control gain 300 ATK.'
assert 'c:IsSetCard(0x64)' in m.lua([{'do': [{'k': 'boost_atk', 'monster': 'set:Harpie', 'n': 300}]}])
assert 'Harpie' in m.catalogue()['archetypes']
# Drawing, milling and searching at every trigger empties both Decks on turn 1: they run once, at the end of each turn.
deck_actions = {'draw', 'opponent_draw', 'mill_self', 'mill_opponent', 'search_deck', 'search_spell', 'search_trap', 'search_deck_choose', 'set_spell_trap', 'summon_from_deck', 'gy_to_deck', 'draw_until', 'search_choose', 'search_spell_choose', 'search_trap_choose'}
effects = [dict(when=block('when', k), do=[b for b in regular if b['k'] not in deck_actions]) for k in C['when'] if k not in m.CAMPAIGN_WHENS | {'always'} | m.PROCEDURES]
effects.append(dict(when={'k': 'end_phase', 'whose': 'each'}, do=[b for b in regular if b['k'] in deck_actions]))
# "negate the attack" only at attack moments (mod_relic_blocks.ATTACK_WHENS).
effects += [dict(when={'k': k, 'side': 'opponent'}, do=[{'k': 'negate_attack'}]) for k in sorted(m.ATTACK_WHENS)]
effects += [dict(when={'k': 'turn_start', 'whose': 'each'}, **{'if': [block('if', k)]}, do=[{'k': 'gain_lp', 'n': 1}]) for k in C['if'] if k not in m.COSTS | m.IT_CONDITIONS]
# The moment's monster at every moment that has one, the opposing monster and the damage at battle moments.
effects += [dict(when=block('when', k), **{'if': [{'k': 'it_level_at_least', 'n': 1}]}, do=[{'k': 'it_gain_lp', 'mult': 'half'}]) for k in sorted(m.IT_WHENS - m.PROCEDURES)]
# Its Level is N or lower (Earth Dragon Alaba, Discord Dec 15).
effects += [dict(when=block('when', k), **{'if': [{'k': 'it_level_at_most', 'n': 12}]}, do=[{'k': 'it_gain_lp', 'mult': 'half'}]) for k in sorted(m.IT_WHENS - m.PROCEDURES)]
effects += [dict(when=block('when', k), do=[{'k': 'foe_move', 'foe': 'banish'}]) for k in sorted(m.FOE_WHENS)]
effects += [dict(when={'k': 'battle_damage', 'side': 'opponent'}, do=[{'k': 'gain_lp_event', 'mult': 'half'}, {'k': 'damage_event', 'mult': 'half'}])]
effects += [dict(when={'k': 'always'}, **{'if': [{'k': 'lp_at_least', 'n': 0}]}, do=[block('do', k) for k in sorted(m.ALWAYS_ACTIONS - set(m.PASSIVE_ACTIONS))])]
# Shop and after-victory blocks (user 2026-12-07): no Lua, they add to the game's own relic totals and pay at shop moments.
shop = [dict(when={'k': 'always'}, do=[block('do', k) for k in sorted(m.PASSIVE_ACTIONS)])] + [dict(when={'k': w}, do=[{'k': 'gain_coins', 'n': 2}]) for w in ('acquired', 'shop_opened', 'shop_rerolled', 'item_bought', 'relic_bought', 'pack_bought', 'single_bought')]
effects += shop
won = [dict(when={'k': 'duel_won'}, do=[{'k': 'gain_coins', 'n': 30}, {'k': 'heal_run', 'n': 500}]), dict(when={'k': 'duel_lost'}, do=[{'k': 'lose_coins', 'n': 5}])]
run = dict(gold=10, lp=1000)
m.apply_campaign(won, 'duel_won', run, random.Random(1))
more = dict(gold=200, lp=300, shop_rerolls=4)
m.apply_campaign([dict(when={'k': 'shop_rerolled'}, do=[{'k': 'gain_coins_percent', 'n': 10}, {'k': 'lose_lp_run', 'n': 1000}, {'k': 'reset_reroll'}])], 'shop_rerolled', more, random.Random(1))
bad = []
for e in ([dict(when={'k': 'standby'}, do=[{'k': 'pierce'}])], [dict(when={'k': 'duel_won'}, do=[{'k': 'draw', 'n': 1}])], [dict(when={'k': 'always'}, do=[{'k': 'draw', 'n': 1}])]):
    try:
        m.check(e); bad.append(None)
    except ValueError as error:
        bad.append(str(error))
import campaign as g, mod_hooks
shop_run = dict(artifacts=['urn', 'bargain'], gold=0, lp=100)
before = {k: g.amount(shop_run, k) for k in set(m.PASSIVE_ACTIONS.values())}
mod_hooks._keep_blocks('urn', shop)
added = {k: g.amount(shop_run, k) - before[k] for k in before}
for w in ('shop_opened', 'shop_rerolled'):
    mod_hooks.relic_moment(shop_run, w)
mod_hooks.relic_moment(shop_run, 'acquired', only='urn')
mod_hooks.item_bought(shop_run, {'kind': 'pack'})
for e in ([dict(when={'k': 'always'}, **{'if': [{'k': 'your_turn'}]}, do=[{'k': 'shop_discount', 'n': 10}])], [dict(when={'k': 'shop_opened'}, do=[{'k': 'shop_discount', 'n': 10}])]):
    try:
        m.check(e); bad.append(None)
    except ValueError as error:
        bad.append(str(error))
# An effect with no "when" block is always active (user, 2026-12-07): same Lua, text and shop amounts as "always".
loose = [dict(do=[{'k': 'lower_atk', 'monster': 'any', 'n': 100}]), {'when': None, 'do': [{'k': 'shop_discount', 'n': 10}]}]
same = [dict(e, when={'k': 'always'}) for e in loose]
m.check(loose)
nowhen = dict(lua=m.lua(loose) == m.lua(same) and 'EFFECT_UPDATE_ATTACK' in m.lua(loose), text=m.text(loose), passives=m.passives(loose))
try:
    m.check([dict(do=[{'k': 'draw', 'n': 1}])]); nowhen['draw'] = None
except ValueError as error:
    nowhen['draw'] = str(error)
print(json.dumps(dict(nowhen=nowhen, more=more, passive_kinds=len(set(m.PASSIVE_ACTIONS.values())), added=added, shop_gold=shop_run['gold'], shop_lua=m.lua(shop), lua0=m.lua(effects + won, 0), lua1=m.lua(effects, 1), text=m.text(effects + won), run=run, bad=bad,
                      counts={p: len(C[p]) for p in C})))
`;
const out = JSON.parse(
  execFileSync(path.join(ROOT, "python/python.exe"), ["-B", "-c", PY], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 1 << 26,
  })
    .trim()
    .split("\n")
    .pop(),
);
assert.equal(out.nowhen.lua, true, 'no "when" block: the always-active Lua');
assert.equal(
  out.nowhen.text,
  "Monsters you control lose 100 ATK. Shop prices are 10% lower.",
); // sentence starts upper case
assert.deepEqual(out.nowhen.passives, { discount: 10 });
assert.match(
  out.nowhen.draw || "",
  /While you own this relic/,
  'no "when" block takes only always-active actions',
);
assert.deepEqual(
  out.run,
  { gold: 40, lp: 1500 },
  "After you win a duel: coins and healing",
);
assert.deepEqual(
  out.more,
  { gold: 220, lp: 1, shop_rerolls: 0 },
  "percent coins, LP loss (not below 1) and the reroll price",
);
assert.ok(
  Object.keys(out.added).length === out.passive_kinds &&
    Object.values(out.added).every((n) => n === 1),
  "shop blocks add to the relic totals (discount, extra relic, coins...)",
);
assert.equal(
  out.shop_gold,
  10,
  "get the relic, shop opened, reroll, bought a pack: coins each time",
);
assert.equal(out.shop_lua, "", "shop blocks write no duel Lua");
assert.ok(
  out.bad.every(Boolean),
  "continuous, campaign and regular blocks stay in their own kind of effect",
);
assert.ok(
  !/\{(n|s|side|whose|monster|card|from|from_field)\}/.test(out.text),
  "every block text is filled in",
);
assert.ok(
  out.counts.when >= 20 && out.counts.if >= 20 && out.counts.do >= 30,
  "the bigger block set",
);

const cards = readJson(path.join(ROOT, "data/era-cards.json"));
const resources = [
  readJson(path.join(WEB, "engine-data.json")),
  readJson(path.join(WEB, "scripts.json")),
];
const ydk = (file) => {
  const d = { main: [], extra: [] };
  let s = null;
  for (const l of fs
    .readFileSync(path.join(ROOT, "data/decks", file), "utf8")
    .split(/\r?\n/)
    .map((x) => x.trim())) {
    if (l === "#main" || l === "#extra") s = l.slice(1);
    else if (l.startsWith("!")) s = null;
    else if (s && /^\d+$/.test(l)) d[s].push(Number(l));
  }
  return d;
};
const decks = [ydk("bonz-tier-1.ydk"), ydk("espa-roba-tier-1.ydk")];
let turns = 0,
  lpChanges = 0;
for (const seed of [3, 11]) {
  const duel = await new MobileDuel(cards).init(resources);
  const main = decks.map((d, i) => shuffleCPUDeck(d.main, seed, i));
  let state = duel.start(
    main[0],
    main[1],
    8000,
    8000,
    5,
    seed,
    decks[0].extra,
    decks[1].extra,
    out.lua0 + "\n" + out.lua1,
    5,
  );
  for (let i = 0; i < 4000 && !state.finished; i++)
    state = duel.respond(duel.auto());
  assert.deepEqual(
    duel.errors.map(String).filter((e) => !/^\d+$/.test(e)),
    [],
    `seed ${seed}: every block runs without a Lua error`,
  );
  turns += duel.turn || 0;
  lpChanges += Number(duel.lp[0] !== 8000) + Number(duel.lp[1] !== 8000);
}
assert.ok(turns >= 4, "the duels went on for several turns");
console.log(
  `PASS mod relic blocks: ${out.counts.when} triggers, ${out.counts.if} conditions, ${out.counts.do} actions; Lua for both owners through 2 CPU duels (${turns} turns), campaign blocks, block kinds checked`,
);
