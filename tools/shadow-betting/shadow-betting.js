// Standalone Shadow Betting page (built by tools/build_shadow_betting.py): straight into the minigame, with no main
// menu and no campaign runtime. Its own origin, so its save is separate from the main game's.
import {DuelBets} from './idle-bets.js';
import {balancedVolume} from './audio-balance.js';
import {createSbCloud} from './idle-bets-cloud.js';
import {LANGUAGES,setLanguage,savedLanguage,browserLanguage,currentLanguage,attachContent} from './i18n.js';

// A tab left open keeps running the old version after an update (Discord 2026-11-26: players needed Ctrl+Shift+R).
// The build writes build.json and puts the same id here; every 5 minutes the page compares them and, when a new
// version is out, offers a reload. The phone app ships its own files, so its id never changes.
const BUILD='__SB_BUILD__';
function checkUpdate(){fetch('build.json',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(b=>{if(!b||!b.id||b.id===BUILD||document.querySelector('.sb-update'))return;
 const el=document.createElement('button');el.className='sb-update';el.textContent='A new version is out · tap to reload';el.onclick=()=>location.reload();document.body.append(el)}).catch(()=>{})}
if(!window.ShadowBettingApp)setInterval(checkUpdate,5*60000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});

// Settings links (user, 2026-11-27): the game's Discord, the Android app on the web, update checks in the app.
const DISCORD='https://discord.gg/QD36Q3VG7F';// the main game's invite
const RELEASE='https://github.com/Thronior/ygo-rogue-duelist/releases/download/shadow-betting/';
const APP=window.ShadowBettingApp||null;// the phone app's bridge (tools/shadow-betting/android)
// Update numbers 3000.<major>.<minor> are shown as v<major>.<minor> (tools/shadow_betting_version.py).
const label=v=>{const m=/^v?3000\.(\d+)\.(\d+)$/.exec(String(v||''));return m?`v${m[1]}.${m[2]}`:String(v||'')};
const newer=(a,b)=>{const p=v=>String(v||'').replace(/^v/,'').split('.').map(Number);const x=p(a),y=p(b);if(x.length!==3||y.length!==3||[...x,...y].some(n=>!Number.isFinite(n)))return false;for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false};
// The app's version (build.json) against the "shadow-betting" release on GitHub; the API answers cross-origin requests.
async function latestRelease(){const r=await fetch('https://api.github.com/repos/Thronior/ygo-rogue-duelist/releases/tags/shadow-betting',{cache:'no-store'});if(!r.ok)throw Error('Could not check for updates.');const rel=await r.json();const m=/v(\d+\.\d+\.\d+)/.exec(rel.name||'');if(!m||!rel.assets?.some(a=>a.name==='Shadow-Betting.apk'))throw Error('No update is available.');return m[1]}
async function installed(){const r=await fetch('build.json',{cache:'no-store'});return r.ok?(await r.json()).version:null}
function updateBar(version){if(document.querySelector('.sb-update'))return;const el=document.createElement('button');el.className='sb-update';el.textContent=`Shadow Betting ${label(version)} is out · tap to update`;el.onclick=()=>{el.remove();APP.openUpdate()};(document.querySelector('dialog[open]')||document.body).append(el)}
// A short note at the bottom (WebView shows no alert() dialogs).
function note(text){const el=document.createElement('div');el.className='sb-update sb-note';el.textContent=text;(document.querySelector('dialog[open]')||document.body).append(el);setTimeout(()=>el.remove(),3500)}
async function checkAppUpdate(manual=false){try{const [latest,mine]=await Promise.all([latestRelease(),installed()]);if(mine&&newer(latest,mine))updateBar(latest);else if(manual)note(`You have the latest version${mine?` (${label(mine)})`:''}.`)}catch(error){if(manual)note(error.message)}}
const links=[{label:'Join the Discord',href:DISCORD},APP?{label:'Check for updates',action:()=>checkAppUpdate(true)}:{label:'Download the Android app',href:RELEASE+'Shadow-Betting.apk'}];

const KEY='shadow-betting-audio';
const vol={music:40,sound:70,mute:false};// Settings › Volume: music, sound effects, mute (user, 2026-11-29)
try{Object.assign(vol,JSON.parse(localStorage.getItem(KEY)||'{}'))}catch{}

// Music: a random soundtrack track, then another random one (never the same twice in a row) when it ends.
// Browsers only allow sound after the first tap or key press.
const music=new Audio();let tracks=[],last=null,started=false;
// The cheer bar's double income plays the soundtrack's "Minigame" track (user, 2026-11-29). It keeps playing until 3 s after
// the bar runs out, then fades into the next random track, unless the bar fills again first. It is not in the random rotation.
const FRENZY_TRACK='ygo-tf3-35';
const ROTATION=new Set(['ygo-tf3-08','ygo-tf3-15','ygo-tf3-17','ygo-tf3-18','ygo-tf3-22','ygo-tf3-23','ygo-tf3-27','ygo-tf3-29','ygo-tf3-30','ygo-tf3-31','ygo-tf3-33','ygo-tf3-36','ygo-tf3-39','ygo-tf3-40','ygo-tf3-42','ygo-tf3-45','ygo-wc11-06','ygo-wc11-07','ygo-wc11-08','ygo-wc11-09','ygo-wc11-10','ygo-wc11-11','ygo-wc11-12','ygo-wc11-13','ygo-wc11-14','ygo-wc11-15','ygo-wc11-16','ygo-wc11-17','ygo-wc11-44','ygo-wc11-45']);let frenzy=false,frenzyStop=0,fading=0;
function next(){if(!tracks.length)return;const list=tracks.filter(t=>t!==FRENZY_TRACK),pool=list.length>1?list.filter(t=>t!==last):list;last=pool[Math.floor(Math.random()*pool.length)];
 music.loop=false;music.src='assets/music/'+last+'.m4a';play()}
function play(){if(fading)return;balancedVolume(music,vol.mute?0:vol.music/100);if(!started||!vol.music||vol.mute||document.hidden){music.pause();return}if(!music.src)return next();music.play().catch(()=>{})}
// Fades the music out over `ms`, then runs `then` (which starts the next track at the normal volume).
function fadeOut(ms,then){clearInterval(fading);const from=music.volume,t0=performance.now();
 fading=setInterval(()=>{const k=Math.min(1,(performance.now()-t0)/ms);music.volume=from*(1-k);if(k>=1){clearInterval(fading);fading=0;then()}},50)}
function frenzyMusic(on){
 if(on){clearTimeout(frenzyStop);frenzyStop=0;if(frenzy)return;frenzy=true;if(last===FRENZY_TRACK&&!music.paused&&!fading)return;
  fadeOut(400,()=>{last=FRENZY_TRACK;music.src='assets/music/'+FRENZY_TRACK+'.m4a';music.loop=true;play()});return}
 if(!frenzy||frenzyStop)return;
 frenzyStop=setTimeout(()=>{frenzyStop=0;frenzy=false;if(last!==FRENZY_TRACK)return;fadeOut(1500,next)},3000)}
music.addEventListener('ended',next);
for(const type of ['pointerdown','keydown'])addEventListener(type,()=>{if(!started){started=true;play()}},{capture:true});
document.addEventListener('visibilitychange',play);
const audio={get:k=>vol[k],set(k,v){vol[k]=v;try{localStorage.setItem(KEY,JSON.stringify(vol))}catch{}if(k==='music'||k==='mute')play()}};
// Its own cloud save, off until the player turns it on (asked once after some progress, or in Settings).
const cloud=createSbCloud();

try{
 const content=await fetch('content.json').then(r=>{if(!r.ok)throw Error('Could not load the game data');return r.json()});
 // Languages (user, 2026-11-29): the game's 8 translations; the saved choice, else the browser's language. The page is
 // translated as it is drawn (i18n.js), so English costs nothing. Changing it in Settings saves it and reloads.
 attachContent(content);try{await setLanguage(savedLanguage()||browserLanguage(),{remember:false})}catch{await setLanguage('en',{remember:false})}
 const languages={list:LANGUAGES.map(l=>[l[0],l[1]]),current:currentLanguage,set:async code=>{if(code===currentLanguage())return;try{await setLanguage(code)}catch{}location.reload()}};
 // A tight rotation of 30 exciting tracks (user, 2026-11-29): menus, shops, calm areas and jingles are out.
 tracks=(content.soundtrack||[]).map(t=>t.id).filter(id=>ROTATION.has(id));if(!tracks.length)tracks=(content.soundtrack||[]).map(t=>t.id).filter(Boolean);
 // A start screen first (Discord 2026-11-26: opening the link went straight into a 10 s bet timer).
 const root=document.getElementById('app'),saved=!!localStorage.getItem('ygo-duel-bets-v1');
 root.innerHTML=`<div class="sb-start"><img src="assets/menu/83241722.jpg" alt=""><h1>Shadow Betting</h1><p>Bet on CPU duels. Grow your winnings.</p><button>${saved?'Continue':'Start'}</button></div>`;
 await new Promise(resolve=>root.querySelector('.sb-start button').addEventListener('click',resolve,{once:true}));
 started=true;play();root.textContent='';
 new DuelBets({root,content,catalog:{cpuWatchDecks:content.cpuWatchDecks,cpuWatchOpponents:content.cpuWatchOpponents},volume:()=>vol.sound/100,audio,links,onFrenzy:frenzyMusic,languages,cloud,language:currentLanguage,notesPopup:true});
 if(APP)checkAppUpdate();// the phone app looks for a new version at start, as the game's app does
}catch(error){console.error('Shadow Betting could not start',error);const m=document.querySelector('.sb-loading small');if(m)m.textContent=(error?.message||'Could not start')+'. Reload the page to try again.'}
