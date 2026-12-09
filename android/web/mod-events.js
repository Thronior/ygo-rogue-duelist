// Mod events, menus and screen edits (docs/modding/DESIGN.md step 6). Everything here is code-free data from mods:
//   events.json  {"events": [{"on", "screen", "if", "once", "do": [actions]}], "emotes": [{"text" | "image", "sound"}]}
//   menus.json   {"menus": {"<id>": {"title", "items": [...], "code"}}, "main": [{"label", "art", "subtitle", "menu"}]}
//   ui/layout.json [{"screen", "selector", "hide", "text", "style", "class"}]
// Texts go in with textContent and styles one property at a time, so a mod without code can never run code here. The one
// exception is a menu's "code" (menus/<id>.js), which runs only for mods the player trusted (mod-loader.js).
import {modFiles,modAssetURL,modMenuCodeURL} from './mod-loader.js';
import {registerModEmotes} from './duel-emotes.js';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const ONS=['title','screen','run_start','duel_start','duel_won','duel_lost','boss_won','shop','run_won','run_lost'];
let game=null,events=[],menus=new Map(),layout=[],last={screen:null,run:null,timeline:0,stage:null};

// game: {toast, dialog, go, showText, playSound, showBubble, baseMenu, state, screen}
export function setupModUI(api){
 game=api;events=[];menus=new Map();layout=[];
 for(const {mod,data} of modFiles('events.json'))for(const e of data.events||[])if(ONS.includes(e.on))events.push({...e,mod:mod.id,key:`${mod.id}:${events.length}`});
 for(const {mod,data} of modFiles('menus.json')){
  for(const [id,menu] of Object.entries(data.menus||{}))if(!id.startsWith('_'))menus.set(`${mod.id}:${id}`,{...menu,mod:mod.id});
  for(const entry of data.main||[])if(entry.label&&entry.menu)api.baseMenu.push([String(entry.label).slice(0,30),entry.art||'mod-menu',entry.frame||'spell',String(entry.subtitle||'').slice(0,80),`mod-menu:${mod.id}:${entry.menu}`]);
 }
 for(const {data} of modFiles('ui/layout.json'))if(Array.isArray(data))layout.push(...data);
 for(const {mod,data} of modFiles('events.json'))registerModEmotes((data.emotes||[]).map((e,i)=>({id:`mod:${mod.id}:${i}`,text:e.text?String(e.text).slice(0,60):'',image:e.image?modAssetURL(e.image)||e.image:'',sound:e.sound?modAssetURL(e.sound)||e.sound:''})));
 return {events:events.length,menus:menus.size,layout:layout.length};
}

// ---- When events fire ------------------------------------------------------------------------------------------------
// Called after every render with the screen and the game state; compares with what it saw last time.
export function observe(screen,state){
 if(!game)return;
 applyLayout(screen);
 if(!events.length)return;
 const run=state?.run,fired=[];
 // The first look after the game starts only notes where things are: a saved run is not a new run.
 if(last.screen===null&&run){last.run=run.started_at;last.timeline=(run.timeline||[]).length;last.stage=run.stage}
 if(screen!==last.screen){
  if(screen==='title'&&last.screen===null)fired.push('title');
  fired.push('screen');
  if(screen==='duel')fired.push('duel_start');
  if(screen==='shop')fired.push('shop');
 }
 if(run){
  if(run.started_at!==last.run&&run.started_at){fired.push('run_start');last.timeline=(run.timeline||[]).length;last.stage=run.stage}
  const timeline=run.timeline||[];
  if(timeline.length>last.timeline){const entry=timeline.at(-1);fired.push(entry.won?'duel_won':'duel_lost');if(entry.won&&entry.duel%3===0)fired.push('boss_won')}
  if(run.stage!==last.stage&&(run.stage==='complete'||run.stage==='gameover')&&last.stage)fired.push(run.stage==='complete'?'run_won':'run_lost');
  last.run=run.started_at;last.timeline=timeline.length;last.stage=run.stage;
 }
 last.screen=screen;
 for(const on of fired)for(const e of events)if(e.on===on&&(!e.screen||e.screen===screen)&&holds(e,state))fire(e,run);
}

function holds(e,state){
 const c=e.if||{},run=state?.run||{},timeline=run.timeline||[],entry=timeline.at(-1);
 const duel=e.on.startsWith('duel_w')||e.on==='duel_lost'||e.on==='boss_won'?entry?.duel:(run.round||0)+1;
 const num=(spec,value)=>spec&&typeof spec==='object'&&!Array.isArray(spec)?(spec.min??value)<=value&&value<=(spec.max??value):Array.isArray(spec)?spec.includes(value):spec===value;
 const list=v=>Array.isArray(v)?v.map(String):[String(v)];
 if('character' in c&&!list(c.character).includes(String(run.character)))return false;
 if('opponent' in c&&!list(c.opponent).includes(String(entry&&e.on!=='duel_start'?entry.opponent:run.opponent)))return false;
 if('loadout' in c&&!num(c.loadout,run.variant||0))return false;
 if('challenge_level' in c&&!num(c.challenge_level,run.challenge_level||0))return false;
 if('duel' in c&&!num(c.duel,duel))return false;
 if('boss' in c&&!!c.boss!==(duel%3===0))return false;
 if('chance' in c&&Math.random()>=Number(c.chance))return false;
 return true;
}

function fire(e,run){
 if(e.once){
  const scope=e.once==='run'?`ygo-mod-once:${run?.started_at||'none'}`:'ygo-mod-once:ever',store=e.once==='run'?sessionStorage:localStorage;
  let seen=[];try{seen=JSON.parse(store.getItem(scope)||'[]')}catch{}
  if(seen.includes(e.key))return;
  try{store.setItem(scope,JSON.stringify([...seen,e.key].slice(-200)))}catch{}
 }
 run_actions(e.do,e.mod);
}

// ---- What events and menu buttons do ---------------------------------------------------------------------------------
export function run_actions(actions,mod){
 for(const a of Array.isArray(actions)?actions:[actions]){
  if(!a||typeof a!=='object')continue;
  const delay=Math.max(0,Math.min(30000,Number(a.delay)||0)),run=()=>act(a,mod);
  if(delay)setTimeout(run,delay);else run();
 }
}
const asset=path=>modAssetURL(path)||path;
function act(a,mod){
 const seconds=Math.max(1,Math.min(15,Number(a.seconds)||4));
 if(a.text)game.showText(String(a.text).slice(0,140),seconds);
 if(a.toast)game.toast(String(a.toast).slice(0,200));
 if(a.bubble)game.showBubble(String(a.bubble).slice(0,80),a.side!=='opponent',seconds);
 if(a.sound)game.playSound(asset(String(a.sound)),Number(a.volume)||1);
 if(a.image)showImage(asset(String(a.image)),seconds);
 if(a.menu)openModMenu(String(a.menu).includes(':')?String(a.menu):`${mod}:${a.menu}`);
 if(a.go&&['title','characters','collection','achievements','settings','gallery','stats'].includes(a.go))game.go(a.go);
}
function showImage(url,seconds){
 const el=document.createElement('div');el.className='mod-image';el.setAttribute('role','img');
 const img=document.createElement('img');img.src=url;img.alt='';el.append(img);
 el.addEventListener('click',()=>el.remove());document.body.append(el);setTimeout(()=>el.remove(),seconds*1000);
}

// ---- Menus -----------------------------------------------------------------------------------------------------------
// items: {"text"}, {"title"}, {"image"}, {"button", "do": [actions]}
export function openModMenu(id){
 const menu=menus.get(id);if(!menu){game.toast('This mod menu does not exist.');return false}
 const items=(menu.items||[]).map((item,i)=>item.title?`<h3>${esc(item.title)}</h3>`:item.text?`<p>${esc(item.text)}</p>`:item.image?`<img class="mod-menu-image" src="${esc(asset(item.image))}" alt="">`:item.button?`<button data-mod-menu="${esc(id)}" data-item="${i}">${esc(item.button)}</button>`:'').join('');
 game.dialog(String(menu.title||'Mod'),`<div class="mod-menu">${items}</div>`);
 if(menu.code)runMenuCode(id,menu);
 return true;
}
// menu.code: a JS module (menus/<id>.js) of a trusted mod. Its default export gets {root, menu, close, actions, asset,
// toast, go} after the menu opens: root is the menu's box, which it may fill with its own buttons and texts.
async function runMenuCode(id,menu){
 const url=modMenuCodeURL(menu.mod,String(menu.code)),root=document.querySelector('#modal .mod-menu');
 if(!url||!root){if(!url)console.warn('Mod menu code missing or not trusted:',id);return}
 try{
  const module=await import(url);
  await module.default?.({root,menu,close:()=>document.querySelector('#modal')?.close?.(),actions:list=>run_actions(list,menu.mod),
   asset,toast:text=>game.toast(String(text).slice(0,200)),go:screen=>game.go(screen)});
 }catch(error){console.error('Mod menu code',id,error);game.toast('The code of this mod menu failed.')}
}
document.addEventListener('click',e=>{
 const el=e.target?.closest?.('[data-mod-menu]');if(!el||!game)return;
 const menu=menus.get(el.dataset.modMenu),item=menu?.items?.[Number(el.dataset.item)];if(!item)return;
 e.preventDefault();e.stopPropagation();
 if(item.close!==false&&!item.do?.some?.(a=>a.menu))document.querySelector('#modal')?.close?.();
 run_actions(item.do||[],menu.mod);
},true);
export const isModMenuAction=a=>typeof a==='string'&&a.startsWith('mod-menu:');

// ---- Screen edits ----------------------------------------------------------------------------------------------------
const CSS_PROPERTY=/^[a-z-]{2,40}$/;
function applyLayout(screen){
 for(const rule of layout){
  if(rule.screen&&rule.screen!=='*'&&rule.screen!==screen)continue;
  let nodes;try{nodes=document.querySelectorAll(String(rule.selector))}catch{continue}
  for(const el of nodes){
   if(rule.hide)el.hidden=true;
   if(typeof rule.text==='string')el.textContent=rule.text;
   if(rule.class)for(const c of String(rule.class).split(/\s+/).filter(Boolean))el.classList.add(c.replace(/[^\w-]/g,''));
   for(const [k,v] of Object.entries(rule.style||{}))if(CSS_PROPERTY.test(k)&&!/url\(|expression|javascript:/i.test(String(v)))el.style.setProperty(k,String(v));
  }
 }
}
