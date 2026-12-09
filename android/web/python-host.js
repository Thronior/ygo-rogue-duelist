// The page's side of the campaign's Python (perf, 2026-12-08). startPython() runs Pyodide in python-worker.js, so its
// long steps no longer freeze animations (a duel's finish took 2 s of frozen screen at 4x CPU); when a module worker
// cannot start, or Python fails to start inside one, it starts Python on the page as before (python-core.js either way).
// Every call is async: start, files(campaign files), restoreSaves(saved), saves() -> JSON text, run(code, globals).
import {pythonCore} from './python-core.js';

const UNPACKED_KEY='ygo-stdlib-unpacked';
function remembered(){try{return localStorage.getItem(UNPACKED_KEY)==='1'}catch{return false}}
function remember(key,value){try{localStorage.setItem(key,value)}catch{}}

function workerPython(stderr){
 const worker=new Worker(new URL('./python-worker.js',import.meta.url),{type:'module'});
 const calls=new Map();let next=0,broken=null;
 const fail=error=>{broken=error;for(const {reject} of calls.values())reject(error);calls.clear()};
 worker.onerror=event=>{event.preventDefault?.();fail(Error('Python worker: '+(event.message||'could not start')))};
 worker.onmessageerror=()=>fail(Error('Python worker: unreadable message'));
 worker.onmessage=({data})=>{
  if(data.type==='stderr'){stderr(data.line);return}
  if(data.type==='remember'){remember(data.key,data.value);return}
  const call=calls.get(data.id);if(!call)return;calls.delete(data.id);
  if(data.error)call.reject(Object.assign(Error(data.error.message),{name:data.error.name,report:data.error.report}));else call.resolve(data.result);
 };
 const call=(op,...args)=>broken?Promise.reject(broken):new Promise((resolve,reject)=>{const id=++next;calls.set(id,{resolve,reject});worker.postMessage({id,op,args})});
 return {mode:'worker',call,close(){worker.terminate();fail(Error('Python worker closed'))}};
}

function pagePython(stderr){
 const core=pythonCore({stderr,remember});
 return {mode:'page',call:async(op,...args)=>core[op](...args),close(){}};
}

// stderr(line) gets Python's output lines. Resolves to the Python object; rejects (with .report) when Python cannot start
// anywhere.
export async function startPython({indexURL,retry=false,fromBytes=false,stderr=()=>{},worker=typeof Worker==='function'}={}){
 const options={indexURL,retry,remembered:remembered(),fromBytes};
 let host=null;
 if(worker){
  try{host=workerPython(stderr);await host.call('start',options)}
  catch(error){console.warn('Python worker unavailable, starting Python on the page:',error?.message||error);host?.close();host=null;options.remembered=remembered()}
 }
 if(!host){host=pagePython(stderr);await host.call('start',options)}
 const {call}=host;
 return {
  mode:host.mode,
  files:files=>call('files',files),
  restoreSaves:saved=>call('restoreSaves',saved),
  saves:()=>call('saves'),
  run:(code,globals)=>call('run',code,globals),
  // mod-loader.js reads content through Pyodide's own name.
  runPythonAsync:code=>call('run',code),
 };
}
