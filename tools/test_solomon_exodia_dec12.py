"""Solomon Muto's pack gives Exodia pieces more often (user, 2026-12-12: "more common ... but not too much").
The five pieces weigh x2 in DRAFT-SOLOMON-MUTO's rarity_weights: about 1.14 pieces per pack instead of 0.81."""
import sys,random
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import campaign as g, campaign_expansion as ce, storage, unlocks
PIECES={33396948,7902349,44519536,70903634,8124921}
pack=ce.PACK_BY_ID['DRAFT-SOLOMON-MUTO']
assert {int(k):v for k,v in pack['rarity_weights'].items()}=={c:2 for c in PIECES},pack.get('rarity_weights')
assert next(c for c in ce.CHARACTERS if c['name']=='Solomon Muto')['pack']=='DRAFT-SOLOMON-MUTO'
profile=storage.profile();profile['unlocked']=list(range(200));storage.profile=lambda:profile
unlocks.available=lambda *a,**k:True;unlocks.card_allowed=lambda *a,**k:True
rng=random.Random(5);N=6000
found=sum(len(PIECES&set(g.open_pack('DRAFT-SOLOMON-MUTO',rng))) for _ in range(N))/N
assert 1.0<found<1.3,found
print(f'PASS Solomon pack: {found:.2f} Exodia pieces per pack (was 0.81)')
