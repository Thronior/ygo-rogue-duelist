// Ritual material Confirm over the hand (Discord Dec 11, R.Pfunden: stuck on a Contract with the Abyss material pick at
// "0 / 8"; the only Confirm was the small ✓ in the phase bar). A pick whose materials can come from your hand and the
// field (SELECT_SUM, SELECT_TRIBUTE, SELECT_UNSELECT_CARD, SELECT_CARD with max>1) now has a Confirm/Cancel in its hint
// (mobile.js handFieldConfirm); mobile.css "Dec 11 ritual confirm" keeps it off the cards you must tap.
// Static checks always; with a game URL a real Free Duel Ritual Summon is played in headless Edge, so run it from
// PowerShell (Edge started from Git Bash fails silently on this machine):
//   runtime/ai/node.exe android/test_ritual_confirm_dec11c.mjs [game URL, e.g. http://localhost:4181/]
// SHOTS=<folder> saves the material pick at 915x412, 412x915 and 1280x800.
import fs from 'node:fs';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
const root=fileURLToPath(new URL('../',import.meta.url)),read=p=>fs.readFileSync(root+p,'utf8').replace(/^\uFEFF/,'');
const gameURL=process.argv.slice(2).find(a=>/^https?:/.test(a));
let checks=0;const ok=(v,why)=>{assert(v,why);checks++};

// --- 1. R.Pfunden, Discord Dec 11: which picks get the Confirm in the hint ------------------------------------------------
{const mobile=read('android/web/mobile.js'),line=mobile.split(/\r?\n/).find(l=>l.startsWith('function handFieldConfirm(m){'));
 ok(line,'mobile.js has handFieldConfirm');
 ok(/fromHand\)return[^]*?\$\{handFieldConfirm\(m\)\?`<div class="selection-actions">\$\{fieldSelectionControls\(m\)\}<\/div>`:''\}<\/div>`\}/.test(mobile),'the hint over the hand adds the Confirm row only when handFieldConfirm says so');
 const M={SELECT_CARD:15,SELECT_TRIBUTE:20,SELECT_SUM:23,SELECT_UNSELECT_CARD:26};
 const hand={location:2},field={location:4};
 const f=new Function('M','selectionEntries','handEntry','fieldEntry',line+';return handFieldConfirm')(M,m=>m.cards.map((c,i)=>({c,i})),c=>c===hand,c=>c===field);
 ok(f({player:0,type:M.SELECT_SUM,cards:[hand,field]}),'a Ritual material pick from hand and field');
 ok(f({player:0,type:M.SELECT_TRIBUTE,cards:[field,hand]})&&f({player:0,type:M.SELECT_UNSELECT_CARD,cards:[hand,field]}),'tributes and the add/remove pick from hand and field');
 ok(f({player:0,type:M.SELECT_CARD,max:2,cards:[hand,field]}),'a 2+ card pick from hand and field');
 ok(!f({player:0,type:M.SELECT_CARD,max:1,cards:[hand,field]}),'a single-card pick keeps tap-to-pick (no row)');
 ok(!f({player:0,type:M.SELECT_SUM,cards:[field,field]})&&!f({player:0,type:M.SELECT_SUM,cards:[hand,hand]}),'only-field and only-hand picks look as before');
 ok(!f({player:1,type:M.SELECT_SUM,cards:[hand,field]})&&!f(null),'never the opponent\'s pick');
 const css=read('android/web/mobile.css');
 ok(css.includes('Dec 11 ritual confirm')&&css.includes('.duel .field-selection.field-hint>.selection-actions .duel-decision-label{display:none}'),'the orbs take only their own room');
 ok(/@media \(orientation:landscape\)\{\r?\n\.duel \.field-selection\.field-hint:has\(>\.selection-actions\)\{max-width:80%\}/.test(css),'landscape: the hint with the orbs stays clear of the Log/Options buttons')}

if(gameURL){
 const EDGE='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',PORT=9300+Math.floor(Math.random()*500);
 const edge=spawn(EDGE,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${mkdtempSync(join(tmpdir(),'ritual-dec11c-'))}`,'--no-first-run','--window-size=915,412','about:blank'],{stdio:'ignore'});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const edgeJSON=async p=>{for(let i=0;i<60;i++){try{return await (await fetch(`http://127.0.0.1:${PORT}${p}`,{method:p.startsWith('/json/new')?'PUT':'GET'})).json()}catch{await sleep(500)}}throw Error('Edge did not start (run from PowerShell)')};
 let send,evaluate;try{
  await edgeJSON('/json/version');const tab=await edgeJSON('/json/new?about:blank');
  const socket=new WebSocket(tab.webSocketDebuggerUrl);let id=0;const waiting=new Map();
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m);waiting.delete(m.id)}};
  await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject});
  send=(method,params={})=>new Promise(resolve=>{const n=++id;waiting.set(n,resolve);socket.send(JSON.stringify({id:n,method,params}))});
  evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true});const d=r.result?.exceptionDetails;if(d)throw Error(d.exception?.description||d.text);return r.result.result.value};
  const until=async(expr,label,timeout=240000)=>{const end=Date.now()+timeout;let last;while(Date.now()<end){try{last=await evaluate(expr);if(last)return last}catch(e){last=e.message}await sleep(500)}throw Error(`timed out: ${label} (${JSON.stringify(last)})`)};
  const size=(w,h)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:true});
  const RETRY=`(()=>{const s=[...document.querySelectorAll('.loading button')].find(b=>/start sooner/i.test(b.innerText));if(s)s.click();const r=[...document.querySelectorAll('.loading button')].find(b=>/retry/i.test(b.innerText)&&/could not|failed/i.test(document.querySelector('.loading')?.innerText||''));if(r)r.click();return !!document.querySelector('.title')})()`;
  const closeDialogs=async()=>{for(let i=0;i<8;i++){await sleep(700);const open=await evaluate(`(()=>{const d=[...document.querySelectorAll('dialog[open]')].pop();if(!d)return false;(d.querySelector('[data-do="close"]')||[...d.querySelectorAll('button')].find(b=>/close|not now|later|no thanks|skip/i.test(b.innerText)))?.click();if(d.open)d.close();return true})()`);if(!open&&i>2)break}};
  const menu=(name,done)=>until(`(()=>{if(${done})return true;const b=[...document.querySelectorAll('.menu-card')].find(b=>new RegExp(${JSON.stringify(name)},'i').test(b.innerText));if(b)b.click();else document.querySelector('[data-do="menu-next"]')?.click();return false})()`,name,60000);
  await size(915,412);await send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:5});
  await send('Page.navigate',{url:gameURL});await until(RETRY,'the title',420000);await closeDialogs();
  // Free Duels ("heartofthecards") and cheat mode ("wieniehutjunior", whose Duel tab adds cards to the hand).
  await menu('^\\s*Settings','!!document.querySelector("#cheat-code,[role=tab]")&&!document.querySelector(".title")');
  await until(`(()=>{if(document.querySelector('#cheat-code'))return true;document.querySelector('[data-tab="about"]')?.click();return false})()`,'the testing code field',30000);
  for(const code of ['heartofthecards','wieniehutjunior']){await evaluate(`(()=>{const i=document.querySelector('#cheat-code');i.closest('details')&&(i.closest('details').open=true);i.value='${code}';document.querySelector('[data-do="cheat"]').click();return true})()`);await sleep(1500);await closeDialogs()}
  await evaluate(`(document.querySelector('[data-do="settings-back"]')||document.querySelector('header [data-do="title"]'))?.click(),true`);
  await until(`!!document.querySelector('.title')`,'back to the title',30000);
  await menu('Free Duels','!!document.querySelector("[data-cpu=start]")');
  await evaluate(`document.querySelector('[data-cpu="start"]').click(),true`);
  await until(`document.querySelectorAll('.duel .hand [data-hand]').length>=4&&!document.querySelector('.encounter-cinematic,.loading')`,'the duel');
  await sleep(3000);await evaluate(`(()=>{const m=document.querySelector('#modal');if(m?.open){m.querySelector('[data-do="close"]')?.click();if(m.open)m.close()}return true})()`);
  await evaluate(`(async()=>{const c=await (await fetch('content.json')).json();window.__cards=Object.fromEntries(c.cards.map(x=>[x.id,x]));return true})()`);
  const NAME=`(b=>window.__cards[b.dataset.code]?.name||'')`;
  // Wait for our Main Phase: a hand monster that can be Summoned (the CPU may go first; its chain offers are declined).
  const summonable=`(()=>{for(const b of document.querySelectorAll('.duel .hand [data-hand]')){b.click();const s=[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Summon');document.querySelector('.action-pop')?.remove();if(s)return b.dataset.hand}
   [...document.querySelectorAll('.reaction-prompt button,.field-reaction button,.prompt button')].find(x=>/^(no|pass|don.t|skip|cancel)/i.test(x.innerText.trim()))?.click();return ''})()`;
  await until(summonable,'our Main Phase',300000);
  // Black Luster Ritual (Levels 8 or more from hand or field), its Black Luster Soldier, and a De-Spell + Book of Secret
  // Arts for the field-only single pick. Cheat cards show in the hand from the next prompt on.
  const addToHand=async names=>{await evaluate(`document.querySelector('.cheat-button').click(),true`);await sleep(800);
   await evaluate(`document.querySelector('[data-do="cheat-tab"][data-tab="duel"]').click(),true`);await sleep(800);
   for(const name of names){await evaluate(`(()=>{const i=document.querySelector('.cheat-card-name[data-kind="hand"]');i.value=${JSON.stringify(name)};document.querySelector('[data-do="cheat-add-hand"]').click();return true})()`);await sleep(1200)}
   await evaluate(`(()=>{const m=document.querySelector('#modal');if(m.open)m.close();return true})()`)};
  await addToHand(['Black Luster Ritual','Black Luster Soldier','De-Spell','Book of Secret Arts']);
  // Normal Summon the highest-Level monster that can be, then add the hand material that makes exactly 8 with it
  // (with an extra one the field monster would be an unnecessary material, which the Ritual refuses).
  const level=await until(`(()=>{let best=null;for(const b of document.querySelectorAll('.duel .hand [data-hand]')){b.click();const s=[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Summon');document.querySelector('.action-pop')?.remove();const l=(window.__cards[b.dataset.code]?.data.level||0)&255;if(s&&(!best||l>best.l))best={b,l}}
   if(!best)return false;best.b.click();[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Summon').click();return best.l})()`,'a Normal Summon',30000);
  const material={4:'Gemini Elf',3:'30,000-Year White Turtle',2:'Air Eater',1:'Gaia The Fierce Knight'}[level];
  await until(`(()=>{document.querySelector('.prompt [data-response="0"]')?.click();return [...document.querySelectorAll('.duel .hand [data-hand]')].some(b=>${NAME}(b)==='Black Luster Ritual')&&!document.querySelector('.prompt,.field-selection')})()`,'the cheat cards in hand',30000);
  await addToHand([material]);
  await until(`(()=>{const b=[...document.querySelectorAll('.duel .hand [data-hand]')].find(b=>${NAME}(b)==='Black Luster Ritual');b.click();const a=[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Activate');a?.click();return !!a})()`,'Black Luster Ritual',30000);
  await until(`(()=>{const d=document.querySelector('.selection-dialog [data-target]');if(d){d.click();document.querySelector('.selection-dialog [data-do="confirm-target"]')?.click()}return !!document.querySelector('.field-selection.field-hint .selection-actions')})()`,'the material pick',30000);

  // Every selectable card must still be reachable where it shows (outside the hint panel); under the panel only its own
  // orbs may take a tap. The orbs never cover the Log/Options/C/chain buttons, and in landscape sit inside the hint.
  const MEASURE=`(()=>{const R=e=>e.getBoundingClientRect(),hint=document.querySelector('.field-selection.field-hint'),panel=R(hint.querySelector('.field-selection-panel')),row=hint.querySelector('.selection-actions'),btns=[...row.querySelectorAll('button')];
   const inPanel=(x,y)=>x>=panel.left&&x<=panel.right&&y>=panel.top&&y<=panel.bottom,bad=[],hand=[...document.querySelectorAll('.duel .hand>[data-hand]')];
   for(const t of document.querySelectorAll('[data-field-target]')){const r=R(t),i=hand.indexOf(t),next=i>=0&&hand[i+1]?R(hand[i+1]):null,right=next?Math.min(r.right,next.left):r.right;let reach=0;
    for(const fx of [.15,.5,.85])for(const fy of [.2,.5,.8]){const x=r.left+(right-r.left)*fx,y=r.top+r.height*fy;if(x<0||y<0||x>=innerWidth||y>=innerHeight)continue;const e=document.elementFromPoint(x,y);if(e&&t.contains(e)){reach++;continue}
     if(!inPanel(x,y)||!btns.some(b=>b.contains(e)))bad.push((i>=0?'hand ':'field ')+(window.__cards[t.dataset.code]?.name||'?')+' @'+fx+','+fy+' under '+(e?.closest('button,div')?.className||e?.tagName))}
    if(!reach)bad.push('no reachable point on '+(window.__cards[t.dataset.code]?.name||'?'))}
   const tools=[...document.querySelectorAll('.duel-tools button,.cheat-button,#chain-toggle,.floating-chain-control')].filter(t=>{const r=R(t);return r.width&&btns.some(b=>{const q=R(b);return q.left<r.right-1&&q.right>r.left+1&&q.top<r.bottom-1&&q.bottom>r.top+1})}).map(t=>t.className);
   const c=R(btns[0]),inside=c.left>=panel.left-1&&c.right<=panel.right+1&&c.top>=panel.top-2&&c.bottom<=panel.bottom+2;
   return {bad,tools,inside,landscape:innerWidth>innerHeight,hand:[...hand].some(b=>b.dataset.fieldTarget!==undefined),field:!!document.querySelector('[data-zone][data-field-target]'),disabled:btns[0].disabled,status:hint.querySelector('.selection-status')?.textContent||''}})()`;
  const first=await evaluate(MEASURE);
  ok(first.hand&&first.field,'R.Pfunden: the Ritual pick offers hand and field materials');
  ok(first.disabled&&/0 \/ 8/.test(first.status),'the hint\'s Confirm stays disabled at "0 / 8" ('+first.status+')');
  // Pick the field monster (Confirm still disabled), then the hand material: 8 Levels, and Confirm is enabled.
  await evaluate(`document.querySelector('[data-zone][data-field-target]').click(),true`);await sleep(400);
  let state=await evaluate(MEASURE);
  ok(state.disabled&&!/Valid materials/.test(state.status),'Confirm stays disabled while the Levels are short: '+state.status);
  await evaluate(`(()=>{const g=[...document.querySelectorAll('.duel .hand [data-field-target]')].find(b=>${NAME}(b)===${JSON.stringify(material)});g.click();return true})()`);await sleep(400);
  state=await evaluate(MEASURE);
  ok(!state.disabled&&/Valid materials/.test(state.status),'Confirm is enabled once the Levels are valid ('+state.status+')');
  for(const [w,h] of [[1280,800],[412,915],[915,412]]){await size(w,h);await sleep(1200);const r=await evaluate(MEASURE);
   ok(r.bad.length===0,`${w}x${h}: every material can be tapped where it shows:\n   `+r.bad.join('\n   '));
   ok(r.tools.length===0,`${w}x${h}: the orbs leave the Log/Options/C/chain buttons free (${r.tools.join(', ')})`);
   ok(!r.landscape||r.inside,`${w}x${h}: in landscape the orbs sit inside the hint`);
   if(process.env.SHOTS){const {result}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(join(process.env.SHOTS,`ritual-confirm-${w}x${h}.png`),Buffer.from(result.data,'base64'))}}
  // Confirm from the hint completes the Ritual Summon.
  const hit=await evaluate(`(()=>{const c=document.querySelector('.field-selection.field-hint [data-do="confirm-target"]'),r=c.getBoundingClientRect(),e=document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2);const hit=c.contains(e);c.click();return hit})()`);
  ok(hit,'the hint\'s Confirm is on top where it shows');
  await until(`(()=>{document.querySelector('.prompt [data-response="0"]')?.click();return [...document.querySelectorAll('[data-zone][data-code]')].some(z=>z.dataset.zone.startsWith('0,4,')&&+z.dataset.code===5405694)})()`,'Black Luster Soldier on the field',30000);
  ok(true,'Black Luster Soldier was Ritual Summoned with the hint\'s Confirm');

  // A field-only single pick looks as before: Set Book of Secret Arts, then De-Spell targets it (no Confirm row).
  await until(`(()=>{const b=[...document.querySelectorAll('.duel .hand [data-hand]')].find(b=>${NAME}(b)==='Book of Secret Arts');if(!b)return false;b.click();const s=[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Set');s?.click();return !!s})()`,'Set Book of Secret Arts',30000);
  await until(`(()=>{if(document.querySelector('.prompt,.field-selection'))return false;const b=[...document.querySelectorAll('.duel .hand [data-hand]')].find(b=>${NAME}(b)==='De-Spell');b.click();const a=[...document.querySelectorAll('.action-pop button')].find(x=>x.innerText==='Activate');a?.click();document.querySelector('.action-pop')?.remove();return !!a})()`,'De-Spell',30000);
  const single=await until(`(()=>{const t=document.querySelector('[data-zone][data-field-target]');if(!t)return false;return {row:document.querySelectorAll('.field-selection .selection-actions').length,hand:document.querySelectorAll('.hand [data-field-target]').length}})()`,'the De-Spell target',30000);
  ok(single.row===0&&single.hand===0,'a field-only single pick has no Confirm row ('+JSON.stringify(single)+')');
  await evaluate(`document.querySelector('[data-zone][data-field-target]').click(),true`);
 }catch(error){
  // What the screen showed when a step failed (SHOTS saves a screenshot too).
  try{console.log('  screen:',await evaluate(`JSON.stringify({prompt:document.querySelector('.field-selection,.prompt,.selection-dialog,.action-pop')?.outerHTML.slice(0,600),hand:[...document.querySelectorAll('.duel .hand [data-hand]')].map(b=>window.__cards?.[b.dataset.code]?.name),phases:document.querySelector('.phases')?.innerText,toast:document.querySelector('.toast')?.innerText})`));
   if(process.env.SHOTS){const {result}=await send('Page.captureScreenshot',{format:'png'});fs.writeFileSync(join(process.env.SHOTS,'ritual-confirm-failed.png'),Buffer.from(result.data,'base64'))}}catch{}
  throw error;
 }finally{edge.kill()}
}else console.log('  (no game URL: the browser checks were skipped)');
console.log(`test_ritual_confirm_dec11c: ${checks} checks passed`);
