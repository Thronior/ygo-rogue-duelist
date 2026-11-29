// Shadow Betting fixes from itch.io feedback (2026-11-29): "Before they even began to fight I had to fill the bar, which
// takes way too many clicks", "I have no idea what which upgrade does", and a full screen button for the web version.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const rows=new Map();globalThis.localStorage={getItem:k=>rows.get(k)??null,setItem:(k,v)=>rows.set(k,String(v)),removeItem:k=>rows.delete(k)};
globalThis.location={hostname:'127.0.0.1',href:'http://127.0.0.1/'};globalThis.window={addEventListener(){}};globalThis.addEventListener=()=>{};
globalThis.document={hidden:false,addEventListener(){},documentElement:{classList:{contains:()=>false}},createElement:()=>({})};
if(!globalThis.navigator)globalThis.navigator={};
const M=await import('./web/idle-bets-model.js');
const {DuelBets}=await import('./web/idle-bets.js');

// ---- the first-time tips and the Cheering/Cheats tutorial are visible and clickable ----
// They share the tooltip class .db-tip, which is invisible until hovered; that froze the first duel behind an unseen tutorial.
{const css=fs.readFileSync(new URL('./web/idle-bets.css',import.meta.url),'utf8').replace(/\r/g,'');
 const fix=css.lastIndexOf('.db-tier-tip.db-tip{opacity:1;pointer-events:auto');assert.ok(fix>0,'tips and the tutorial override the hidden tooltip style');
 const later=css.slice(fix+10);assert.ok(!/\.db-tier-tip[^{]*\{[^}]*opacity:0/.test(later)&&!/\.db-tip\{[^}]*opacity:0/.test(later),'nothing after it hides them again')}

// ---- a tip that waits on the board releases it after 20 s at most ----
{const timers=[];const real=globalThis.setTimeout;globalThis.setTimeout=(fn,ms)=>{timers.push({fn,ms});return timers.length};
 try{const g=Object.create(DuelBets.prototype);Object.assign(g,{state:{...M.newState(),tips:{}},cheerTutorial:()=>true});
  const replay={hold:0},icon={classList:{add(){},remove(){}},remove(){}};
  assert.equal(g.cheatTip('heal',replay,icon),true,'the first cheat shows the tutorial');assert.equal(replay.hold,Infinity,'and the board waits');
  const safety=timers.find(t=>t.ms===20000);assert.ok(safety,'with a 20 s safety release');safety.fn();assert.equal(replay.hold,0,'the duel goes on even if the tip is never closed')}
 finally{globalThis.setTimeout=real}}

// ---- the cheer bar: about 50 taps at first, and cheering is optional ----
{const s=M.newState();let taps=0,ev=null;while(!ev&&taps<1000){ev=M.cheerTap(s);taps++}assert.ok(taps>=45&&taps<=55,'about 50 taps: '+taps);
 const js=fs.readFileSync(new URL('./web/idle-bets.js',import.meta.url),'utf8');assert.ok(js.includes('It is optional: the duels play on by themselves.'),'the tutorial says cheering is optional')}

// ---- no cheats (and no tutorial pause) before the first-steps guide is done ----
{const js=fs.readFileSync(new URL('./web/idle-bets.js',import.meta.url),'utf8');
 const body=js.slice(js.indexOf(' maybeCheat(view'),js.indexOf(' maybeCheat(view')+400);assert.match(body,/state\.guide<M\.GUIDE_DONE\)return/,'cheats wait for the guide')}

// ---- every upgrade says what it does, right in the shop row ----
{const g=Object.create(DuelBets.prototype);g.state=M.newState();g.buyLabel=()=>'1';
 for(const it of M.ITEMS){const d=g.itemDesc(it.id);assert.ok(d&&d.length>8,'a description for '+it.id+': '+d)}
 const html=g.shopRows(M.ITEMS.slice(0,3));assert.equal((html.match(/class="db-item-desc"/g)||[]).length,3,'shown under each name')}
// ---- Destiny Duel skip (user, 2026-11-29: "a small skip button to the bottom right") ----
{const {DestinyDuel}=await import('./web/idle-bets.js');
 const d=Object.create(DestinyDuel.prototype);let finished=0,closed=0,painted=null;
 const frames=[[[],{b:1}],[[],{b:2}],[[],{b:3}]];
 Object.assign(d,{phase:'play',view:{frame:b=>{painted=b}},finish(){finished++;this.phase='result'},close(){closed++},
  replay:{t:1000,sched:{total:90000},tl:{frames},ticks:[],tick(dt,view){this.ticks.push([dt,view]);this.t+=dt},lastBoard:i=>frames[i][1]}});
 d.skip();assert.equal(finished,1,'skip during the duel goes straight to the result');assert.deepEqual(d.replay.ticks,[[89000,null]],'the rest of the duel runs at once, unpainted');
 assert.deepEqual(painted,{b:3},'the final board is shown');
 d.skip();assert.equal(closed,1,'skip on the result closes it');
 const c=Object.create(DestinyDuel.prototype);let any=0;Object.assign(c,{phase:'choose',finish(){any++},close(){any++}});c.skip();assert.equal(any,0,'nothing to skip while a duelist must be picked')
 const js=fs.readFileSync(new URL('./web/idle-bets.js',import.meta.url),'utf8');assert.ok(js.includes("this.skipEl.hidden=false;this.view=new BoardView"),'the button shows once the bet is placed')}
// ---- shop tooltips (itch.io report 2026-11-29: hover/click showed nothing until the game was reopened) ----
{const {tipPlacement}=await import('./web/idle-bets.js');
 const inside=(at,box,w,h)=>at.left>=8&&at.top>=8&&at.left+w<=box.width-8+0.5&&at.top+h<=box.height-8+0.5;
 const box={left:0,top:0,width:1024,height:768,right:1024,bottom:768},R=(l,t,r,b)=>({left:l,top:t,right:r,bottom:b});
 let at=tipPlacement(R(717,200,1024,270),box,300,140,false);assert.ok(inside(at,box,300,140));assert.equal(at.left,717-300-8,'landscape: left of the row');
 at=tipPlacement(R(0,200,1024,270),box,300,140,false);assert.ok(inside(at,box,300,140),'a full-width row: still on screen, not off the left edge');
 at=tipPlacement(R(717,740,1024,768),box,300,140,false);assert.ok(inside(at,box,300,140),'a row at the bottom: pulled up');
 const phone={left:0,top:0,width:375,height:812};at=tipPlacement(R(9,571,367,663),phone,340,139,true);assert.ok(inside(at,phone,340,139));assert.ok(at.top+139<=571,'portrait: above the row');
 at=tipPlacement(R(9,20,367,90),phone,340,139,true);assert.ok(inside(at,phone,340,139));assert.ok(at.top>=90,'portrait, row at the top: below it');
 at=tipPlacement(R(0,0,10,10),{left:0,top:0,width:200,height:100},340,300,false);assert.equal(at.left,8);assert.equal(at.top,8,'a tip bigger than the box starts at the corner');
 // A tip removed from the page is put back, and a tip that is hidden is never "toggled" off by the next tap.
 const made=[];const el=()=>{const cls=new Set();return {style:{},isConnected:true,offsetWidth:300,offsetHeight:120,innerHTML:'',set className(v){for(const c of v.split(' '))cls.add(c)},classList:{add:c=>cls.add(c),remove:c=>cls.delete(c),contains:c=>cls.has(c)},cls}};
 const realDoc=globalThis.document;globalThis.document={...realDoc,createElement:()=>{const e=el();made.push(e);return e}};globalThis.matchMedia=()=>({matches:false});
 const host={append:e=>{e.isConnected=true},getBoundingClientRect:()=>box};
 const g=Object.create(DuelBets.prototype);Object.assign(g,{state:M.newState(),root:{querySelector:q=>q==='.duel-bets'?host:null},el:{tip:{...el(),isConnected:false}}});
 const row={dataset:{item:'calls1'},getBoundingClientRect:()=>R(717,200,1024,270)};
 g.showTip(row);assert.equal(made.length,1,'a detached tip is replaced');assert.ok(g.el.tip.isConnected&&g.tipShown(),'and shown');assert.ok(g.el.tip.cls.has('db-shop-tip'),'above the in-game overlays');
 assert.match(g.el.tip.innerHTML,/Lucky Calls|Board 1/);g.hideTip();assert.equal(g.tipShown(),false);assert.equal(g.tipFor,null);
 g.tipFor='calls1';assert.equal(g.tipShown(),false,'tipFor alone does not count as shown');globalThis.document=realDoc;
 const css=fs.readFileSync(new URL('./web/idle-bets.css',import.meta.url),'utf8');assert.match(css,/\.db-tip\.db-shop-tip\{z-index:50\}/);
 const js=fs.readFileSync(new URL('./web/idle-bets.js',import.meta.url),'utf8');assert.ok(js.includes("this.root.addEventListener('pointerover',this.onTipOver);this.root.addEventListener('click',this.onTipClick);"),'listeners on the root')}
console.log('Shadow Betting feedback fixes tests passed');
