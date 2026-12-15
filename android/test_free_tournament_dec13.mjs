// Free Duels tournaments (user, Dec 13: a tournament mode in Free Duels where the player enters a bracket against CPU
// duelists and plays their own matches; the CPU matches can be watched or played out at once, no relics, no reward, the
// bracket survives closing the app). android/web/cpu-tournament.js player mode, android/web/sandbox-setup.js (the
// player's slot, their duel and its result), android/web/cpu-viewer.js (Skip to my duel, Quit), the mobile.js wiring
// and the 10 languages. Ends with one real duel of the player's own deck played in the core.
import fs from 'node:fs';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
const el=()=>({style:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},setAttribute(){},addEventListener(){},removeEventListener(){},appendChild(){},querySelector:()=>null,querySelectorAll:()=>[],dataset:{}});
globalThis.window??=globalThis;globalThis.addEventListener??=()=>{};globalThis.removeEventListener??=()=>{};
globalThis.document??={createElement:el,getElementById:()=>null,querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){},body:el(),documentElement:el()};
globalThis.Audio??=class{play(){return Promise.resolve()}pause(){}};globalThis.Image??=class{};globalThis.navigator??={};globalThis.matchMedia??=()=>({matches:false,addEventListener(){}});
const store=new Map();globalThis.localStorage??={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const T=await import('./web/cpu-tournament.js'),S=await import('./web/sandbox-setup.js');
const root=fileURLToPath(new URL('../',import.meta.url)),text=p=>fs.readFileSync(root+p,'utf8').replace(/^﻿/,''),json=p=>JSON.parse(text(p));
let checks=0;const ok=(value,message)=>{assert.ok(value,message);checks++};
const content={characters:{},cpuDecks:{}};
for(let i=1;i<=16;i++){content.characters[i]={name:'Duelist '+i,sprite:i+'.png'};content.cpuDecks[i]=[{label:'Tier 1',main:[1]}]}
const view={...content,watchIds:Object.keys(content.cpuDecks).map(Number)};
const you={id:1,tier:0,you:true,title:'My Deck',deck:{main:[5,6],extra:[7]}};
const bracket=(size,settings,at=0)=>{const t=T.newTournament(size,settings);t.slots=t.slots.map((_,i)=>({id:i+1,tier:0}));t.slots[at]={...you};t.started=true;return t};

// --- The player in the bracket -------------------------------------------------------------------------------------------
{const t=bracket(8);const n=T.nextMatch(t);
 ok(T.playerSide(n)===0&&T.playerSide({a:{id:2},b:{...you}})===1&&T.playerSide({a:{id:2},b:{id:3}})===-1,'the player\'s side of a match');
 ok(T.playerLosses(t)===0&&!T.playerOut(t),'nobody lost yet');
 T.recordDuel(t,n.key,1);ok(T.playerLosses(t)===1&&T.playerOut(t),'single elimination: one lost match and the player is out');}
{const t=bracket(8,{format:'double'});T.recordDuel(t,'0:0',1);
 ok(T.playerLosses(t)===1&&!T.playerOut(t),'double elimination: still in after one lost match');
 for(let n;(n=T.nextMatch(t));){const p=T.playerSide(n);T.recordDuel(t,n.key,p>=0?1-p:0)}
 ok(T.playerLosses(t)===2&&T.playerOut(t)&&T.champion(t)&&!T.isYou(T.champion(t)),'out after the second loss; a CPU wins');}
{const t=bracket(4,{format:'double'},3);
 for(let n;(n=T.nextMatch(t));){const p=T.playerSide(n);T.recordDuel(t,n.key,p>=0?p:0)}
 ok(T.isYou(T.champion(t))&&T.playerLosses(t)===0,'the player can win from any slot');}

// --- Result notes ----------------------------------------------------------------------------------------------------------
{const n={a:{...you},b:{id:4}},name=e=>e?.you?'You':'Duelist '+e.id;
 ok(T.resultNote({coin:true,winner:0},2,null,n,name)==='After 3 draws in one match, a coin toss sent you through.','coin toss for the player');
 ok(T.resultNote({coin:true,winner:1},2,null,n,name)==='After 3 draws in one match, a coin toss sent Duelist 4 through.','coin toss for a CPU');
 ok(T.resultNote({winner:null},0,{turnLimit:true},n,name)==='You win on LP at the turn limit.','the player wins at the turn limit');
 ok(T.resultNote({winner:null},1,{turnLimit:true},n,name)==='Duelist 4 wins on LP at the turn limit.','a CPU wins at the turn limit');
 ok(T.resultNote({winner:null},2,{turnLimit:true},n,name).startsWith('Equal LP')&&T.resultNote({winner:0},0,null,n,name)==='','draws and plain wins');}

// --- Markup ----------------------------------------------------------------------------------------------------------------
{const size=T.tournamentMarkup(null,view,{player:true});
 ok(['4','8','16'].every(n=>size.includes(`data-size="${n}"`))&&!size.includes('data-size="32"'),'player mode offers 4, 8 and 16 duelists');
 ok(size.includes('t-player-note')&&size.includes('<i>No relics</i>')&&size.includes('t-player-mode'),'the note and "No relics"');
 ok(T.tournamentMarkup(null,view).includes('data-size="32"')&&!T.tournamentMarkup(null,view).includes('No relics'),'Watch CPU duel tournaments are unchanged');
 const t=T.newTournament(8);t.slots[0]={...you};let html=T.tournamentMarkup(t,view,{player:true});
 ok(html.includes('t-you-tag')&&!html.includes('data-slot="0"')&&html.includes('data-slot="1"'),'the player\'s face has a "You" tag and cannot be picked');
 ok(html.includes('title="You · My Deck"'),'the player\'s face names their deck');
 t.slots=t.slots.map((s,i)=>s||{id:i+1,tier:0});t.started=true;html=T.tournamentMarkup(t,view,{player:true});
 ok(html.includes('data-cpu="t-play"')&&!html.includes('data-cpu="t-next"')&&html.includes('data-cpu="t-quit"'),'the player\'s match: Play my duel, Quit tournament');
 ok(html.includes('Quarterfinals: You vs Duelist 2'),'the status names the player');
 T.recordDuel(t,'0:0',0);html=T.tournamentMarkup(t,view,{player:true});
 ok(['t-next','t-skip','t-ahead'].every(a=>html.includes(`data-cpu="${a}"`))&&html.includes('>Skip to my duel<')&&html.includes('>Watch the duel<'),'a CPU match: watch, skip, skip to my duel');
 ok(!html.includes('t-out'),'still in');
 T.recordDuel(t,'1:0',1);html=T.tournamentMarkup(t,view,{player:true});
 ok(html.includes('class="t-out"')&&html.includes('>Finish the tournament<'),'out: the note and Finish the tournament');
 const won=bracket(4);for(let n;(n=T.nextMatch(won));)T.recordDuel(won,n.key,Math.max(0,T.playerSide(n)));won.celebrate=true;html=T.tournamentMarkup(won,view,{player:true});
 ok(html.includes('You win the tournament!')&&html.includes('<h2>You</h2>')&&html.includes('My Deck · 4 duelists')&&!html.includes('t-quit'),'the player as champion');
 const bo3=bracket(4,{bestOf:3});T.recordDuel(bo3,'0:0',0);ok(T.tournamentMarkup(bo3,view,{player:true}).includes('data-cpu="t-play"'),'a best-of match goes on with Play my duel');
 ok(!T.settingsMarkup(T.TOURNAMENT_DEFAULTS,false,true).includes('autoNext')&&T.settingsMarkup(T.TOURNAMENT_DEFAULTS).includes('autoNext'),'player mode has no auto-start setting');}

// --- Saved on the device -------------------------------------------------------------------------------------------------
{const fake=new Map(),st={getItem:k=>fake.get(k)??null,setItem:(k,v)=>fake.set(k,v),removeItem:k=>fake.delete(k)};
 const t=bracket(8,{bestOf:3,turnLimit:20});T.recordDuel(t,'0:0',0);T.recordDuel(t,'0:0',0);T.recordDuel(t,'0:1',2);t.note='a note';t.fresh={key:'0:0'};t.picking=3;
 T.saveTournament(t,st);const back=T.loadTournament(()=>true,st);
 ok(back&&back.size===8&&back.started&&back.won['0:0']===0&&back.score['0:0'].join()==='2,0'&&back.drawn['0:1']===1&&back.note==='a note','the bracket comes back');
 ok(back.settings.bestOf===3&&back.settings.turnLimit===20&&back.picking===null&&!back.fresh,'its settings; nothing on screen is kept');
 ok(JSON.stringify(back.slots[0])===JSON.stringify(you),'the player\'s own deck is kept');
 ok(T.nextMatch(back).key==='0:1','play goes on where it stopped');
 ok(T.loadTournament(e=>e.id!==5,st)===null||T.loadTournament(e=>e.id!==5,st).started===false,'a deck that no longer exists leaves the bracket unstarted');
 const raw=JSON.parse(fake.get(T.FREE_TOURNAMENT_KEY));
 for(const [label,bad] of [['no player',{...raw,slots:raw.slots.map(s=>({...s,you:false}))}],['wrong size',{...raw,size:6}],['short',{...raw,slots:raw.slots.slice(1)}],['damaged','{oops']]){
  fake.set(T.FREE_TOURNAMENT_KEY,typeof bad==='string'?bad:JSON.stringify(bad));ok(T.loadTournament(()=>true,st)===null,'refused: '+label)}
 fake.set(T.FREE_TOURNAMENT_KEY,JSON.stringify({...raw,won:{'0:0':5,'x':1,'1:0':1}}));ok(JSON.stringify(T.loadTournament(()=>true,st).won)==='{"1:0":1}','bad results are dropped');
 T.saveTournament(null,st);ok(!fake.has(T.FREE_TOURNAMENT_KEY),'a quit tournament is forgotten');
 const broken={getItem:()=>{throw Error('denied')},setItem:()=>{throw Error('full')},removeItem:()=>{throw Error('x')}};
 T.saveTournament(t,broken);ok(T.loadTournament(()=>true,broken)===null,'storage errors are harmless');
 const store2=new Map(),st2={getItem:k=>store2.get(k)??null,setItem:(k,v)=>store2.set(k,v)};T.saveSettings({lp:4000},st2,T.FREE_SETTINGS_KEY);
 ok(T.loadSettings(st2,T.FREE_SETTINGS_KEY).lp===4000&&T.loadSettings(st2).lp===8000,'Free Duels tournament settings are kept apart from Watch CPU duel\'s');}

// --- The player's duel result (sandbox-setup.js recordFreeTournamentDuel) -------------------------------------------------
{const name=e=>'Duelist '+e.id,put=t=>T.saveTournament(t),get=()=>T.loadTournament(()=>true);
 let t=bracket(4);put(t);
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},0,{player:0},name).join()==='You win the match and move on.'&&get().won['0:0']===0,'a win: the player moves on');
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},0,{player:0},name).length===0,'the same duel cannot be recorded twice');
 ok(S.recordFreeTournamentDuel({key:'0:1',side:0},0,{player:0},name).length===0,'a match the player is not in is refused');
 t=get();T.recordDuel(t,'0:1',0);put(t);
 ok(S.recordFreeTournamentDuel({key:'1:0',side:0},0,{player:0},name).join()==='You win the tournament!'&&T.isYou(T.champion(get())),'the final: the player is champion');
 t=bracket(4,{},1);put(t);
 ok(S.recordFreeTournamentDuel({key:'0:0',side:1},1,{player:1},name).join()==='You are out of the tournament.'&&get().won['0:0']===0,'the player on side b loses: the other side wins the match');
 t=bracket(4,{bestOf:3});put(t);
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},1,{player:1},name).join()==='Match score: 0–1','best of 3: the score from the player\'s side');
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},2,{player:2,turnLimit:true},name).join().startsWith('Equal LP at the turn limit'),'a draw at the turn limit is played again');
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},0,{player:0,turnLimit:true},name).join(' | ')==='You win on LP at the turn limit. | Match score: 1–1','a turn-limit win');
 t=bracket(8,{format:'double'});put(t);
 ok(S.recordFreeTournamentDuel({key:'0:0',side:0},1,{player:1},name).join()==="You drop to the losers' bracket.",'double elimination: the losers\' bracket');
 T.saveTournament(null);ok(S.recordFreeTournamentDuel({key:'0:0',side:0},0,{player:0},name).length===0,'no saved tournament: nothing happens');}

// --- Wiring: Free Duels screen, the duel, Options, turn limit -------------------------------------------------------------
{const sandbox=text('android/web/sandbox-setup.js'),viewer=text('android/web/cpu-viewer.js'),mobile=text('android/web/mobile.js');
 ok(/get playerMode\(\)\{return true\}/.test(sandbox)&&/get playerMode\(\)\{return false\}/.test(viewer),'player mode only in Free Duels');
 ok(sandbox.includes("relics:[[],[]],allowed:[]")&&sandbox.includes('tournament:{key:n.key,side,turnLimit:rules.turnLimit}'),'the player\'s duel: no relics, the tournament\'s rules');
 ok(sandbox.includes('lp:[rules.lp,rules.lp],draw:[rules.hand,rules.hand]'),'starting LP and opening hand');
 ok(/new SandboxSetup\(\{[^)]*presenter:watchPresenter/.test(mobile)&&mobile.includes('if(bracket)cpuViewer.openBracket()'),'CPU matches can be watched; back from a duel opens the bracket');
 ok(mobile.includes('snapshot=engine.respond(response);freeTurnLimit();')&&/function freeTurnLimit\(\)\{const limit=sandbox\?\.setup\?\.tournament\?\.turnLimit/.test(mobile),'the turn limit ends the player\'s duel');
 ok(mobile.includes("if(sandbox.setup.tournament){const name=")&&mobile.includes("btn('Back to the bracket','sandbox-bracket','','primary')"),'the result window leads back to the bracket');
 ok(mobile.includes("sandbox.setup.tournament?'':`${btn('Your relics','relic-ledger')}")&&mobile.includes("${btn('Back to the bracket','sandbox-bracket')}"),'Options: no relic buttons, Back to the bracket');
 ok(mobile.includes("if(next==='bracket')return openSandbox({bracket:true});"),'leaving goes back to the bracket');
 ok(viewer.includes("if(action==='t-play')return this.playMatch();")&&viewer.includes('if(!this.playerMode&&this.tournamentOpen&&nextMatch(t)'),'the player starts each duel; nothing starts by itself');}

// --- Every new text in 10 languages ------------------------------------------------------------------------------------------
{const texts=['Quit tournament','Play my duel','Watch the match','Watch the duel','Finish the tournament','Skip to my duel','You are out of the tournament.','You win the tournament!','Back to the bracket','You take the first slot with your Free Duel deck. Choose your opponents or fill the slots at random.','Match score: {0}–{1}','You win the match and move on.',"You drop to the losers' bracket.",'After {0} draws in one match, a coin toss sent you through.','You win on LP at the turn limit.','Playing the CPU matches… {0} left','Quit this tournament? Its bracket will be lost.','No relics','You'];
 const sources=['cpu-tournament.js','cpu-viewer.js','sandbox-setup.js','mobile.js'].map(f=>text('android/web/'+f)).join('\n');
 for(const s of texts.slice(0,17))ok(sources.includes(s.replace('{0}','${').split('${')[0]),'used in the code: '+s);
 for(const lang of ['de','es','fr','it','pt','ja','ko','zh','zh-tw','ar']){const ui=json(`data/i18n/ui/${lang}.json`),bundle=json(`android/web/i18n/${lang}.json`).ui;
  for(const s of texts)ok(ui[s]&&bundle[s]===ui[s],`${lang}: ${s}`);
  for(const s of ['Tournament','Skip duel','Fill empty slots','Start tournament','{0} duelists','Leave Free Duels','Restart duel'])ok(ui[s],`${lang}: ${s}`)}}

// --- One real duel: the player's own deck against a CPU deck, played in the core the way Skip does ------------------------
{const meta=json('android/web/content.json'),{MobileDuel}=await import('./web/duel.js'),cpuDecks=meta.cpuWatchDecks||meta.cpuDecks;
 const data=json('android/web/engine-data.json'),scripts=json('android/web/scripts.json');
 const ids=Object.keys(cpuDecks).filter(id=>cpuDecks[id]?.[0]?.main?.length);const own=cpuDecks[ids[0]][0],cpu=cpuDecks[ids[1]][0];
 const e=await new MobileDuel([...meta.cards,...meta.tokenCards]).init([data,scripts]);
 try{const r=await T.playOutDuel(e,[own.main,cpu.main],[own.extra||[],cpu.extra||[]],4242,{lp:4000,hand:5,turnLimit:6});
  ok(r&&[0,1,2].includes(r.player),'the duel ends with a result: '+JSON.stringify(r));
  const t=bracket(4,{lp:4000,turnLimit:6});T.saveTournament(t);
  const lines=S.recordFreeTournamentDuel({key:'0:0',side:0},r.player,r,e2=>'Duelist '+e2.id);
  ok(lines.length>0&&(T.loadTournament(()=>true).won['0:0']!=null||r.player===2),'its result goes on the bracket: '+lines.join(' | '))}
 finally{e.destroy()}}

console.log(`PASS Free Duels tournaments: ${checks} checks`);
