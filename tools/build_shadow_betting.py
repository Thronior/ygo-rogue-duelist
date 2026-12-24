"""Build the standalone Shadow Betting app/site (since v1.1: the game's own web app started in Shadow Betting mode).

User, 2026-11-30 hotfix: "make it use the free duel UI for destiny duels" and Free Duels as a secret in the standalone. The Free
Duel screen only exists in the game's app (mobile.js and its Python runtime), so the standalone is now that app: the game's web
package (tools/build_pwa.py, from the main checkout) with a small sb-mode.js that sets window.SHADOW_BETTING_APP before the game
boots. mobile.js then starts straight in Shadow Betting with no main menu, plays Destiny Duels in the Free Duel screen and opens
Free Duels from the secret (idle-bets-standalone.js). Its own origin / app, so its save is separate from the main game's.

Usage: python/python.exe -B tools/build_shadow_betting.py --output <new empty directory> [--itch] [--version 3000.1.1] [--base <game build>]
  --base: start from an existing game build folder (e.g. releases/web-0.2.54-itch) instead of building the main checkout.
  --itch: the itch.io upload (artwork in bundles for itch's 1,000-file limit); writes <output>.zip next to the folder.
Deploy and publish: tools/publish_shadow_betting.py (GitHub, itch.io, https://shadow-betting.ygo-rogue.pages.dev).
"""
from pathlib import Path
import argparse,hashlib,json,re,sys,time,zipfile
from PIL import Image

ROOT=Path(__file__).resolve().parents[1]
# The game's web app is built from the main checkout (a worktree of the shadow-betting branch has an older copy of it).
MAIN=next(p for p in [ROOT,*ROOT.parents] if (p/'dependencies/android/sdk').is_dir())# the checkout with the SDK: the main one
ICON_ART=next(p for p in (MAIN/'android/web/public/assets/menu/83241722.jpg',MAIN/'android/web/assets/menu/83241722.jpg') if p.is_file())# Dice Re-Roll, the Shadow Betting menu card (public/ since the game's Dec 23 folder layout)
TITLE='Shadow Betting'

def icon(size,dest):
 with Image.open(ICON_ART) as im:
  im=im.convert('RGB');w,h=im.size;side=min(w,h)
  im.crop(((w-side)//2,(h-side)//2,(w-side)//2+side,(h-side)//2+side)).resize((size,size),Image.LANCZOS).save(dest)

def patch_sw(out,changed):
 """The offline worker lists every file with a content hash; the files changed after the game's build get their new hashes."""
 sw=out/'sw.js';text=sw.read_text(encoding='utf8')
 m=re.search(r'HASHES\s*=\s*(\{.*?\}),\s*FILES\s*=',text,re.S)# one line before the game's Dec 23 code formatting, spaced after it
 if not m:return
 hashes=json.loads(m[1])
 for name in changed:
  p=out/name
  if p.is_file():hashes[name]=hashlib.sha256(p.read_bytes()).hexdigest()[:16]
 sw.write_text(text[:m.start(1)]+json.dumps(hashes,separators=(',',':'))+text[m.end(1):],encoding='utf8')

def build(out,cache=None,version=None,itch=False,base=None):
 """cache is accepted for the older callers and unused (the game's build has its own asset packaging)."""
 out=Path(out);sys.path.insert(0,str(MAIN/'tools'))
 if base:
  # An existing game build (e.g. releases/web-X.Y.Z-itch): the released code only, not the main checkout's unfinished edits.
  import shutil
  assert not out.exists() or not any(out.iterdir()),f'{out} is not empty'
  shutil.copytree(base,out,dirs_exist_ok=True)
 else:
  import build_pwa
  build_pwa.build(MAIN,out,MAIN/'tools/pwa',bundle_artwork=itch)
 # ---- Shadow Betting mode ----
 # This branch's update notes, not the game's copy (main's stops at the version it last merged): the app pops the newest one up.
 (out/'idle-bets-notes.json').write_bytes((ROOT/'android/web/idle-bets-notes.json').read_bytes())
 (out/'sb-mode.js').write_text('// Shadow Betting standalone (tools/build_shadow_betting.py): the game boots straight into Shadow Betting.\nwindow.SHADOW_BETTING_APP=true;\n',encoding='utf8')
 page=out/'index.html';text=page.read_text(encoding='utf8')
 first=re.search(r'<script type="module"',text);assert first,'no module script in index.html'
 text=text[:first.start()]+'<script src="sb-mode.js"></script>'+text[first.start():]
 text=re.sub(r'<title>.*?</title>',f'<title>{TITLE}</title>',text,count=1,flags=re.S)
 text=text.replace('content="YGO Rogue"',f'content="{TITLE}"')
 # The loading screen shows Shadow Betting, not the game's logo (styles in sb-mode.css: the page's CSP allows only files).
 text,logos=re.subn(r'<img\s+class="game-logo"\s+src="assets/rogue-duelist-logo.png"\s+alt="Yu-Gi-Oh: Rogue Duelist"\s*/?>','<img class="game-logo sb-logo" src="assets/menu/83241722.jpg" alt=""><h1 class="sb-title">Shadow Betting</h1>',text,count=1)
 assert logos,'no game logo in index.html'
 text=text.replace('Preparing the offline campaign…','Starting Shadow Betting…').replace('</head>','<link rel="stylesheet" href="sb-mode.css"></head>',1)
 (out/'sb-mode.css').write_text('.sb-logo{width:min(220px,46vw);height:auto;aspect-ratio:1;object-fit:cover;border-radius:14px;box-shadow:0 8px 30px #000a}.sb-title{margin:.4em 0 .2em;font:400 clamp(30px,7vw,54px)/1 Georgia,serif;letter-spacing:.08em;color:#f2cf83;text-align:center;text-transform:uppercase}.startup-loading .loading-wizard{display:none}\n',encoding='utf8')
 page.write_text(text,encoding='utf8')
 manifest=out/'manifest.webmanifest'
 if manifest.is_file():
  data=json.loads(manifest.read_text(encoding='utf8'));data.update(name=TITLE,short_name=TITLE);manifest.write_text(json.dumps(data,indent=2),encoding='utf8')
 for size in (180,192,512):
  if (out/f'icon-{size}.png').is_file():icon(size,out/f'icon-{size}.png')
 changed=['idle-bets-notes.json','sb-mode.js','sb-mode.css','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png']
 # The phone app's update check reads its version here (update number 3000.1.1, name v1.1: tools/shadow_betting_version.py).
 if not itch and version:
  import shadow_betting_version as sbv
  public=sbv.public_of(version);(out/'build.json').write_text(json.dumps({'id':time.strftime('%Y%m%d%H%M%S'),'version':version,**({'name':sbv.name(public)} if public else {})}),encoding='utf8');changed.append('build.json')
 patch_sw(out,changed)
 # build_pwa zipped the folder before these changes: zip it again (the itch upload is that ZIP); drop it for other builds.
 zipped=out.parent/(out.name+'.zip');report=out.parent/(out.name+'-build.json')
 if itch:
  # itch.io refuses ZIPs with 1,000 entries or more and counts folders as well as files (v1.5 had 958 + 52 = 1,010).
  files=[p.relative_to(out) for p in out.rglob('*') if p.is_file()];folders={q for f in files for q in f.parents if str(q)!='.'}
  assert len(files)+len(folders)<990,f'itch ZIP would have {len(files)} files + {len(folders)} folders (limit 1,000)'
  zipped.unlink(missing_ok=True)
  with zipfile.ZipFile(zipped,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as archive:
   for p in out.rglob('*'):
    if p.is_file():archive.write(p,p.relative_to(out).as_posix())
 else:zipped.unlink(missing_ok=True)
 report.unlink(missing_ok=True)
 files=[p for p in out.rglob('*') if p.is_file()]
 print(f'{len(files)} files, {sum(p.stat().st_size for p in files)/1048576:.1f} MB -> {out}'+(f' (+ {zipped.name})' if itch else ''),flush=True)

if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True);p.add_argument('--cache',type=Path,default=None);p.add_argument('--itch',action='store_true');p.add_argument('--version');p.add_argument('--base',type=Path,help='copy this game build instead of building the main checkout')
 a=p.parse_args();build(a.output,a.cache,a.version,itch=a.itch,base=a.base)
