"""Local-only fixture server. No fixture code is bundled in either release."""

import os
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT / "android/web")

# android/web/public (Vite's publicDir) ships at the app's root: serve a file from there when android/web has none.
_translate = SimpleHTTPRequestHandler.translate_path


def _translate_with_public(self, path):
    found = _translate(self, path)
    if not os.path.exists(found):
        public = _translate(self, "/public" + path)
        if os.path.isfile(public):
            return public
    return found


SimpleHTTPRequestHandler.translate_path = _translate_with_public
# The local survey demo's answers (survey_csv.py); outside the repository.
SURVEY_CSV = Path(
    os.environ.get(
        "SURVEY_CSV",
        "D:/Codex Exports/Demos/2026-11-24-player-survey/survey-answers.csv",
    )
)


class QA(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split("?")[0] == "/mobile.js":
            text = Path("mobile.js").read_text(encoding="utf8")
            fixture = r"""screen='title';const scenario=new URLSearchParams(location.search).get('scenario');if(['shop','boss','huge','misprints','stacks','cursed','cursed-trophy','cursed-trophies','weighted','rewards','ritual'].includes(scenario)){await command('new',{character:Number(new URLSearchParams(location.search).get('character')||0),level:Number(new URLSearchParams(location.search).get('level')||0),replace:true});if(scenario==='stacks')await py.runPythonAsync("r=mobile_backend.run;base=list(r['pool'][:6]);n=len(r['pool']);r['pool']=r['pool']+base+base[:4];r['selected']=sorted(set(r['selected'])|{n,n+1,n+6});r.setdefault('card_mods',{})[str(n+2)]=[200,-300,32,4]");if(scenario==='ritual')await py.runPythonAsync(`import campaign;r=mobile_backend.run;names=['Black Illusion Ritual','Relinquished','Gearfried the Iron Knight','Dream Clown'];ids=[next(k for k,c in campaign.BY_ID.items() if c['name']==x) for x in names];n=len(r['pool']);r['pool']=r['pool']+ids*3
from collections import Counter
sel=list(range(n,n+12));cnt=Counter(r['pool'][i] for i in sel)
for i in range(n):
 if len(sel)>=40:break
 c=r['pool'][i]
 if campaign.BY_ID[c]['name'] not in names and cnt[c]<3 and not campaign.is_extra(c):sel.append(i);cnt[c]+=1
r['selected']=sel
if 'gy' in __import__('js').location.search:r['artifacts']=r['artifacts']+['corpse_ritual']`);if(scenario==='misprints')await py.runPythonAsync("import content;content.ART_INFO['faulty_printer']['amount']=100;r=mobile_backend.run;r['artifacts']=r['artifacts']+['faulty_printer'];r.setdefault('card_mods',{}).update({str(i):[200,-300,[32,8192,2,16384][i%4],[4,16,2,1][i%4]] for i,cid in enumerate(r['pool'][:16]) if mobile_backend.g.BY_ID[cid]['data']['type']&1 and i%2==0})");await py.runPythonAsync("mobile_backend.run.update(stage='shop',gold=999,round=5,gold_leaving_shop=9999)\nmobile_backend.g.restock(mobile_backend.run)\nmobile_backend.g.routes(mobile_backend.run)");if(scenario==='huge')await py.runPythonAsync(`r=mobile_backend.run;ids=[k for k,c in mobile_backend.g.BY_ID.items() if not c['data']['type']&0x4000 and k<100000000];n=${Number(new URLSearchParams(location.search).get('n')||9000)};r['pool']=r['pool']+[ids[i%len(ids)] for i in range(n)]`);{const qaCurses=new URLSearchParams(location.search).get('curses');if(qaCurses)await py.runPythonAsync(`import boss_preview;r=mobile_backend.run;cs=${JSON.stringify(qaCurses.split(','))};r['route_curses']={str(i):list(cs) for i in r['routes']};boss_preview.record(r)`)}if(scenario==='cursed')await py.runPythonAsync('import cursed_relics;cursed_relics.create_offer(mobile_backend.run)');if(scenario==='cursed-trophy')await py.runPythonAsync("import cursed_relics;r=mobile_backend.run;r['artifacts']=r['artifacts']+['champion_trophy'];cursed_relics.create_offer(r)");if(scenario==='cursed-trophies')await py.runPythonAsync("import cursed_relics;r=mobile_backend.run;r['artifacts']=r['artifacts']+['champion_trophy']*2;cursed_relics.create_offer(r)");if(scenario==='rewards')await py.runPythonAsync("import reward_slots\nr=mobile_backend.run;r['duel']=dict(r.get('duel') or {},id='qa-reward');src=r['pool'][:6];start=len(r['pool']);r['pool']+=src[:3];reward_slots.prepare(r,src,start);r['last_reward_cards']=src[:3];r['last_reward_card']=src[0];r['last_gold']=40");if(scenario==='weighted')await py.runPythonAsync("mobile_backend.run['shop']+=[dict(kind='artifact',id=k,price=100,sold=False) for k in ('weighted_coins','weighted_dice')]");state=JSON.parse(await py.runPythonAsync('mobile_backend.json.dumps(mobile_backend.state())'));screen=scenario==='boss'?'routes':scenario==='huge'?'draft':'shop'}if(['won','lost'].includes(scenario)){const won=scenario==='won',level=Number(new URLSearchParams(location.search).get('level')??(won?3:2));await command('new',{character:0,replace:true});await py.runPythonAsync(`import time\nr=mobile_backend.run;now=time.time();won=${won?'True':'False'};level=${level}\nr.update(character=0 if won else 35,stage='complete' if won else 'gameover',round=9 if won else 7,challenge_level=level,gold=360 if won else 292,lp=3200 if won else 0,started_at=now-(4440 if won else 3120),finished_at=now,level_unlocked=level+1 if won and level<6 else None)\nr['stats']=dict(damage_dealt=71350 if won else 49700,attacks_declared=52 if won else 33,monsters_summoned=41 if won else 28,cards_activated=37 if won else 28,bosses_defeated=3 if won else 2,packs_bought=22 if won else 17,coins_earned=2140 if won else 1384,coins_spent=1780 if won else 1032)\nr['selected']=list(range(min(40,len(r['pool']))))\nr['artifacts']=['dragon','dragon','light','halo','buckler','sword','normal','tribute','chalice','interest','prism','eye','flame','ankh'] if won else ['pierce','blade','fossil','earth','light','light','gear','buckler','sword','spring','map','interest','satchel','bandage','chalice','tribute']\nops,lps=([18,10,4,16,15,6,14,3,11],[7600,6900,5200,6100,4800,3900,5500,4700,3200]) if won else ([22,8,58,54,20,47,45,41],[7800,4400,3500,2500,1500,4900,3900,0])\nr['timeline']=[dict(duel=i+1,loop=1,opponent=o,won=won or i<7,lp_before_healing=lp,lp_after_healing=lp,coins=40,turns=7) for i,(o,lp) in enumerate(zip(ops,lps))]\nif not won:r['loss']=dict(text='Defeated by the effect of Magic Cylinder — 2,975 damage',card=62279055,damage=2975,reason=1)`);state=JSON.parse(await py.runPythonAsync('mobile_backend.json.dumps(mobile_backend.state())'));screen='ending'}render();await notices();"""
            # Scenarios start right after loading finishes, in place of the title screen.
            # The title start can show save notices between render() and notices() (c4711dfc); the fixture replaces all of it.
            import re

            found = re.search(
                r"screen='title';render\(\);(?:for\(const notice of \[[^\]]*\]\)if\(notice\)toast\(notice\);)?await notices\(\);",
                text,
            )
            assert found, "mobile.js startup changed; update the QA fixture"
            text = text[: found.start()] + fixture + text[found.end() :]
            # 10K survey demo: answers go to this server's CSV recorder (do_POST); ?survey-reset shows the popup again.
            text = (
                "globalThis.YGO_SURVEY_ENDPOINT='/qa/survey';if(new URLSearchParams(location.search).has('survey-reset'))for(const k of ['ygo-survey-10k-seen','ygo-survey-10k-draft','ygo-survey-10k-outbox','ygo-survey-10k-done'])localStorage.removeItem(k);"
                + text
            )
            data = text.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.end_headers()
            self.wfile.write(data)
        elif self.path.split("?")[0] == "/qa/survey.csv" and SURVEY_CSV.exists():
            data = SURVEY_CSV.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "text/csv; charset=utf-8")
            self.send_header(
                "Content-Disposition", 'attachment; filename="survey-answers.csv"'
            )
            self.end_headers()
            self.wfile.write(data)
        else:
            super().do_GET()

    def do_POST(self):
        if self.path.split("?")[0] != "/qa/survey":
            self.send_error(404)
            return
        import json
        import sys

        sys.path.insert(0, str(ROOT / "tools"))
        import survey_csv

        try:
            fresh = survey_csv.append(
                SURVEY_CSV,
                json.loads(
                    self.rfile.read(
                        min(int(self.headers.get("Content-Length") or 0), 8192)
                    )
                ),
            )
            status = 200 if fresh else 409
        except ValueError as e:
            status = 400
            print("survey answer refused:", e, flush=True)
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b"{}")


QA.extensions_map.update(
    {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}
)


def serve(handler, default):
    """Serve on $PORT, else the default port, moving to the next free one so parallel sessions don't collide."""
    import os
    import socket

    wanted = os.environ.get("PORT")
    for port in [int(wanted)] if wanted else range(default, default + 20):
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), handler)
        except OSError:
            continue
        print(f"Serving on http://127.0.0.1:{port}", flush=True)
        server.serve_forever()
        return
    raise SystemExit(f"No free port from {wanted or default}")


serve(QA, 4191)
