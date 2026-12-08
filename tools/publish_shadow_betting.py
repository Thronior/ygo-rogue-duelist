"""Publish a Shadow Betting update (user, 2026-11-27; numbering 2026-11-29: "whenever i ask you to push an update also push
the update for shadow betting, start numbering the shadow betting versions and naming them Shadow-Betting-v1.0 [1.1/1.2/...]").

Each run publishes the next version (tools/shadow-betting/VERSION + one minor number, tools/shadow_betting_version.py) to:
- GitHub: the pre-release under the fixed tag "shadow-betting" (never "latest", so the game's own updater never sees it),
  titled "Shadow-Betting-v1.1 (v3000.1.1)", with Shadow-Betting.apk (the name the app's updater downloads),
  Shadow-Betting-v1.1.apk (the same file, for people) and shadow-betting-manifest.json (update number + SHA-256);
- itch.io: Shadow-Betting-v1.1.zip pushed with butler to thronior/ygo-bets:html5 (user version v1.1);
- the website: a Pages deployment of branch shadow-betting (https://shadow-betting.ygo-rogue.pages.dev).
The bell's newest update notes entry (android/web/idle-bets-notes.json) must already be this version.
Push the shadow-betting branch with the release (AGENTS.md).

Usage (repository root): python/python.exe -B tools/publish_shadow_betting.py [--version 1.1] [--no-release] [--no-itch]
  [--no-itch-push] [--no-site]
"""
from pathlib import Path
import argparse,hashlib,json,os,shutil,stat,subprocess,sys
ROOT=Path(__file__).resolve().parents[1];sys.path.insert(0,str(ROOT/'tools'))
import build_shadow_betting,build_shadow_betting_apk as apk_build,shadow_betting_version as sbv
TAG='shadow-betting';REPO='Thronior/ygo-rogue-duelist';ITCH='thronior/ygo-bets:html5'
BUTLER=Path(os.environ.get('LOCALAPPDATA',''))/'butler/butler.exe'

def wipe(folder):
 # Some sources are read-only (assets/fonts), and their copies too; Windows refuses to delete those until the flag is off.
 def unlock(func,path,_):os.chmod(path,stat.S_IWRITE);func(path)
 if folder.exists():shutil.rmtree(folder,onerror=unlock)

def gh(*args,check=True):return subprocess.run(['gh',*args,'--repo',REPO],capture_output=True,text=True,check=check)

def notes_version():
 entries=json.loads((ROOT/'android/web/idle-bets-notes.json').read_text(encoding='utf8'))['entries'];return entries[0]['version'] if entries else ''

def main():
 p=argparse.ArgumentParser();p.add_argument('--version',help='public version, e.g. 1.1 (default: the next one)')
 for flag in ('--no-release','--no-itch','--no-itch-push','--no-site'):p.add_argument(flag,action='store_true')
 # The itch ZIP must stay under 1,000 entries (itch counts folders): build it from the released game's itch build
 # (releases/web-<version>-itch, artwork bundled), not the main checkout (v1.5 had 1,010 entries that way).
 p.add_argument('--base',type=Path,help='released game itch build to start the itch ZIP from, e.g. releases/web-0.2.55-itch')
 a=p.parse_args()
 public=sbv.name(a.version or sbv.following())[1:];name=f'Shadow-Betting-{sbv.name(public)}'
 if notes_version()!=public:raise SystemExit(f'The newest update notes entry is {notes_version()!r}: add the {public} entry to android/web/idle-bets-notes.json first.')
 out=apk_build.APK.parent
 version=apk_build.build(public);apk=apk_build.APK
 named=out/f'{name}.apk';shutil.copyfile(apk,named)
 data=apk.read_bytes();manifest={'version':version,'name':sbv.name(public),'files':{'Shadow-Betting.apk':{'bytes':len(data),'sha256':hashlib.sha256(data).hexdigest()}}}
 mf=out/'shadow-betting-manifest.json';mf.write_text(json.dumps(manifest,indent=1),encoding='utf8')
 cache=apk_build.MAIN/'temp/build/packaged-assets'
 if not a.no_itch:
  site=out/'itch';wipe(site);zipped=out/'itch.zip';zipped.unlink(missing_ok=True)
  build_shadow_betting.build(site,cache if cache.is_dir() else None,version=version,itch=True,base=a.base)
  final=out/f'{name}.zip';final.unlink(missing_ok=True);zipped.rename(final);wipe(site)
  print(f'itch.io ZIP: {final}',flush=True)
  if not a.no_itch_push:
   subprocess.run([str(BUTLER),'push',str(final),ITCH,'--userversion',sbv.name(public)],check=True)
   print(f'itch.io: pushed to {ITCH} as {sbv.name(public)} (on the edit page: played in the browser, older ZIPs hidden)',flush=True)
 if not a.no_site:
  site=apk_build.MAIN/'temp/shadow-betting-site';wipe(site)
  build_shadow_betting.build(site,cache if cache.is_dir() else None,version=version)
  node=apk_build.MAIN/'runtime/ai/node.exe';cf=apk_build.MAIN/'multiplayer/cloudflare'
  subprocess.run([str(node),'node_modules/wrangler/bin/wrangler.js','pages','deploy',str(site),'--project-name','ygo-rogue','--branch','shadow-betting','--commit-message',name],check=True,cwd=cf)
  wipe(site);print('Website: https://shadow-betting.ygo-rogue.pages.dev',flush=True)
 if not a.no_release:
  # The "(v3000.1.1)" is the update number the page's update check reads; apps from before v1.0 compare it with theirs.
  title=f'{name} (v{version})';notes=f'{name}: Shadow Betting, the betting minigame on its own. Install {named.name} (or Shadow-Betting.apk, the same file) on Android; the app updates itself from this release.'
  if gh('release','view',TAG,check=False).returncode==0:
   gh('release','upload',TAG,str(apk),str(named),str(mf),'--clobber');gh('release','edit',TAG,'--title',title,'--notes',notes,'--prerelease','--latest=false')
  else:
   gh('release','create',TAG,str(apk),str(named),str(mf),'--title',title,'--notes',notes,'--prerelease','--latest=false','--target','shadow-betting')
  print(f'Released {title} on {REPO} (tag {TAG}, pre-release)',flush=True)
 sbv.remember(public);print(f'Published {name} (update number {version}); tools/shadow-betting/VERSION is now {public}.',flush=True)

if __name__=='__main__':main()
