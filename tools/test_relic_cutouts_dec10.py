"""Deds' relic cutouts (Discord #Relic Cutouts, 2026-12-10; the user: put them in the game for their relics).
Each of these relics shows a transparent 500x500 cutout from assets/relics instead of a card-art crop or a square image."""
import json,sys
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT))
import content
DEDS={'spring_growth':'Spring Growth.png','bounty_list':'Bounty List.png','solemn_relic':'Solemn Relic.png','mimicry':'Mimicry.png',
 'divine_might':'Divine Might.png','tyrants_throne':"Tyrant's Throne.png",'riptide':'Riptide.png','commoners_crown':"Commoner's Crown.png",
 'gaia_plate':'Gaia Plate.png','spell_counter_engine':'Spell Counter Engine.png','soul_fusion':'Soul Fusion.png',
 'grimoire_of_greed':'Grimoire of Greed.png','pyramid_of_lightning':'Pyramid of Lightning.png','cursed_anime_rule_2':'Anime Rule #2.png',
 'labyrinth_bastion':'Labyrinth Bastion.png','duelist_kingdom_rules':'Duelist Kingdom Rules.png','maelstrom':'Maelstrom.png',
 'desert_sunlight':'Desert Sunlight.png','territory':'Territory.png','fusion_gate':'Fusion Gate.png','cursed_jesters_coin':"Jester's Coin.png",
 'terraforming_relic':'Terraforming.png','harpie_nest':"Harpie Lady Sisters' Nest.png",'scorpion_emblem':'archetype-scorpion_emblem.png',
 'zaloog_hideout':"Don Zaloog's Hideout.png",'almighty':'Almighty.png','machine_kings_coating':"Machine King's Coating.png",
 'sun_gods_ascension':"Sun God's Ascension.png",'dragon_blood_fusion':'Dragon Blood Fusion.png',
 'ultimate_gate_combination':'Ultimate Gate Combination.png','gate_calling':'Gate Calling.png','jin_trio':'Jin Trio.png',
 'vampires_feast':"Vampire's Feast.png",'tactical_espionage':'Tactical Espionage.png','ojama_gang':'Ojama Gang.png',
 'cursed_heartstrings':'Heartstrings.png','name_changer':'Name Changer.png','dragon_lords_decree':"Dragon Lord's Decree.png",
 'amazoness_hunters':'Amazoness Hunters.png','cursed_mulligans_offer':"Mulligan's Offer.png",'cursed_spell_sanctuary':'Spell Sanctuary.png',
 'cursed_anime_rule_3':'Anime Rule #3.png','cursed_sands_of_time':'Sands of Time.png','guardians_armory':"Guardian's Armory.png",
 'gadget_gadget':'Gadget Gadget.png','gold_sarcophagus':"Pharaoh's Hoard.png",'bedrock':'Bedrock.png','cursed_set_it_up':'Set It Up.png',
 'cold_blood':'Cold Blood.png',
 # Relics whose custom art Deds' cut of their card replaces (the user, Dec 10: "Use Deds' versions"); not where another
 # relic already shows that cut (Treasure Map, Travel Satchel, Scapegoat Pasture, Fusion Fever, Amazoness Standard, Gale Orb, Invincible).
 'cursed_collectors_burden':"Collector's Burden.png",'cursed_wounded_merchant':'Wounded Merchant.png','attribute_dark':'Dark Transplant.png',
 'halo':'Silver Halo.png','fossil':'Amber Fossil.png','cursed_brittle_armor':'Brittle Armor.png','desperate':"Underdog's Banner.png",
 'anime_rule':'Anime Rule 1.png','gear':'Ancient Gear.png','token_defender':'Token Defender.png','tide':'Tide Orb.png',
 'sacrifice_the_weak':'Sacrifice the Weak.png','dragon':'Dragon Crest.png','traps_no_more':'Traps No More.png'}
custom=json.loads((ROOT/'data/relic-custom-art.json').read_text(encoding='utf8'))
checks=0
for key,name in DEDS.items():
    assert key in content.ART_INFO,f'{key} is not a relic'
    assert custom.get(key)==name,f'{key}: custom art {custom.get(key)!r}, want {name!r}'
    im=Image.open(ROOT/'assets/relics'/name)
    assert im.size==(500,500) and im.mode=='RGBA',f'{name}: {im.size} {im.mode}'
    alpha=im.getchannel('A')
    assert all(alpha.getpixel(p)==0 for p in [(0,0),(499,0),(0,499),(499,499)]),f'{name}: corners are not transparent (not a cutout)'
    assert alpha.getbbox(),f'{name}: empty image'
    checks+=4
# No two relics show the same cutout file.
vals=[custom[k] for k in DEDS];assert len(vals)==len(set(vals)),'two relics share a cutout'
# Every custom relic art file the game names exists (the build reads data/relic-custom-art.json).
for key,name in custom.items():
    assert (ROOT/'assets/relics'/name).is_file(),f'{key}: missing {name}'
    checks+=1
print(f'PASS Deds relic cutouts: {len(DEDS)} relics, {checks} checks')
