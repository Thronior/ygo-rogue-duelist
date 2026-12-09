// ZIP files for mods (docs/modding/DESIGN.md, 2026-12-01). Read and written with the browser's own
// (De)CompressionStream, so the game ships no archive library. Only what mods need: stored and deflated entries, no
// ZIP64, no encryption.
const CRC_TABLE=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
export function crc32(bytes){let c=0xFFFFFFFF;for(let i=0;i<bytes.length;i++)c=CRC_TABLE[(c^bytes[i])&255]^(c>>>8);return (c^0xFFFFFFFF)>>>0}
const pipe=async(bytes,stream)=>new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
export const MAX_MOD_BYTES=256*1024*1024,MAX_MOD_FILES=20000;

// A path inside a mod: forward slashes, no leading slash, no "." or ".." parts, no drive letters.
export function cleanPath(name){
 const parts=String(name).replace(/\\/g,'/').split('/').filter(p=>p&&p!=='.');
 if(!parts.length||parts.some(p=>p==='..'||/[:*?"<>|\u0000-\u001f]/.test(p)))return null;
 return parts.join('/');
}

// Returns Map(path -> Uint8Array). Folders are skipped. A ZIP made by zipping the mod's folder (every path starts
// with the same folder and mod.json is inside it) is read as if the files were at the top.
export async function readZip(input){
 const bytes=input instanceof Uint8Array?input:new Uint8Array(input instanceof Blob?await input.arrayBuffer():input);
 if(bytes.length>MAX_MOD_BYTES)throw Error('This mod is larger than 256 MB.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 let end=-1;for(let i=bytes.length-22;i>=Math.max(0,bytes.length-65557);i--)if(view.getUint32(i,true)===0x06054b50){end=i;break}
 if(end<0)throw Error('This file is not a ZIP archive.');
 const count=view.getUint16(end+10,true),dirOffset=view.getUint32(end+16,true);
 if(count>MAX_MOD_FILES)throw Error('This mod has too many files.');
 const utf8=new TextDecoder(),files=new Map();let p=dirOffset,total=0;
 for(let n=0;n<count;n++){
  if(view.getUint32(p,true)!==0x02014b50)throw Error('The ZIP archive is damaged.');
  const flags=view.getUint16(p+8,true),method=view.getUint16(p+10,true),crc=view.getUint32(p+16,true),size=view.getUint32(p+20,true),plain=view.getUint32(p+24,true),nameLength=view.getUint16(p+28,true),extraLength=view.getUint16(p+30,true),commentLength=view.getUint16(p+32,true),local=view.getUint32(p+42,true);
  const rawName=utf8.decode(bytes.subarray(p+46,p+46+nameLength));p+=46+nameLength+extraLength+commentLength;
  if(rawName.endsWith('/'))continue;
  if(flags&1)throw Error('Encrypted ZIP archives are not supported.');
  const name=cleanPath(rawName);if(!name)throw Error('The mod contains an unsafe file path: '+rawName);
  if(view.getUint32(local,true)!==0x04034b50)throw Error('The ZIP archive is damaged.');
  const start=local+30+view.getUint16(local+26,true)+view.getUint16(local+28,true),packed=bytes.subarray(start,start+size);
  total+=plain;if(total>MAX_MOD_BYTES)throw Error('This mod unpacks to more than 256 MB.');
  let data;if(method===0)data=packed.slice();else if(method===8)data=await pipe(packed,new DecompressionStream('deflate-raw'));else throw Error('Unsupported compression in '+name+'. Save the ZIP with normal (Deflate) compression.');
  if(data.length!==plain||crc32(data)!==crc)throw Error('The ZIP archive is damaged: '+name);
  files.set(name,data);
 }
 if(!files.has('mod.json')){
  const roots=new Set([...files.keys()].map(k=>k.split('/')[0]));
  if(roots.size===1){const root=[...roots][0]+'/';if(files.has(root+'mod.json'))return new Map([...files].map(([k,v])=>[k.slice(root.length),v]))}
 }
 return files;
}

const STORED=/\.(jpe?g|png|webp|gif|m4a|mp3|ogg|mp4|webm|zip|gz)$/i;
// entries: Map or object of path -> Uint8Array | string. Returns a Blob (application/zip).
export async function writeZip(entries){
 const list=entries instanceof Map?[...entries]:Object.entries(entries),encoder=new TextEncoder(),parts=[],central=[];let offset=0;
 const stamp=new Date(),time=(stamp.getHours()<<11)|(stamp.getMinutes()<<5)|(stamp.getSeconds()>>1),date=((stamp.getFullYear()-1980)<<9)|((stamp.getMonth()+1)<<5)|stamp.getDate();
 for(const [rawName,value] of list){
  const name=cleanPath(rawName);if(!name)throw Error('Unsafe file path: '+rawName);
  const data=typeof value==='string'?encoder.encode(value):value,crc=crc32(data);
  let method=0,packed=data;if(!STORED.test(name)&&data.length>64){const deflated=await pipe(data,new CompressionStream('deflate-raw'));if(deflated.length<data.length){method=8;packed=deflated}}
  const nameBytes=encoder.encode(name),header=new Uint8Array(30+nameBytes.length),h=new DataView(header.buffer);
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint16(8,method,true);h.setUint16(10,time,true);h.setUint16(12,date,true);h.setUint32(14,crc,true);h.setUint32(18,packed.length,true);h.setUint32(22,data.length,true);h.setUint16(26,nameBytes.length,true);header.set(nameBytes,30);
  const entry=new Uint8Array(46+nameBytes.length),c=new DataView(entry.buffer);
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint16(10,method,true);c.setUint16(12,time,true);c.setUint16(14,date,true);c.setUint32(16,crc,true);c.setUint32(20,packed.length,true);c.setUint32(24,data.length,true);c.setUint16(28,nameBytes.length,true);c.setUint32(42,offset,true);entry.set(nameBytes,46);
  parts.push(header,packed);central.push(entry);offset+=header.length+packed.length;
 }
 const size=central.reduce((n,e)=>n+e.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);
 e.setUint32(0,0x06054b50,true);e.setUint16(8,central.length,true);e.setUint16(10,central.length,true);e.setUint32(12,size,true);e.setUint32(16,offset,true);
 return new Blob([...parts,...central,end],{type:'application/zip'});
}
