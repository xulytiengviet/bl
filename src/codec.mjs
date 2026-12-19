import {createHash} from 'node:crypto';
import {deflateRawSync,inflateRawSync,brotliCompressSync,brotliDecompressSync,constants as Z} from 'node:zlib';
import {internal, defaultProfile} from './trit.mjs';

export const MAX_BYTES=64*1024*1024, MAX_FILES=4096, MAX_CHUNKS=32768;
const MAX_CHUNK=65536, MAX_META=8*1024*1024, MAX_TRANSFORM=MAX_CHUNK*8+4096;
const MAGIC=Buffer.from('BLT1\r\n\x1a\n','latin1');
const TEXT=new Set('txt md markdown csv tsv json jsonl xml html htm yaml yml srt vtt trit log tex rst ini toml'.split(' '));
const OPAQUE=new Set('pdf docx odt'.split(' '));
const utf8=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
const utf16le=new TextDecoder('utf-16le',{fatal:true,ignoreBOM:true});
const utf16be=new TextDecoder('utf-16be',{fatal:true,ignoreBOM:true});
const digest=b=>createHash('sha256').update(b).digest();
const hex=b=>digest(b).toString('hex');
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const fail=m=>{throw Error(m)};
const cmp=(a,b)=>Buffer.compare(Buffer.from(a),Buffer.from(b));
function u32(n){if(!uint(n)||n>0xffffffff)fail('u32');const b=Buffer.alloc(4);b.writeUInt32LE(n);return b}
function varint(n){if(!uint(n)||n>0xffffffff)fail('varint');const a=[];do{const b=n%128;n=Math.floor(n/128);a.push(b+(n?128:0))}while(n);return Buffer.from(a)}
class Reader{
 constructor(b){this.b=b;this.i=0}
 get left(){return this.b.length-this.i}
 take(n){if(!uint(n)||n>this.left)fail('truncated');const a=this.b.subarray(this.i,this.i+n);this.i+=n;return a}
 byte(){return this.take(1)[0]}
 u32(){return this.take(4).readUInt32LE()}
 v(){let n=0;for(let k=0;k<5;k++){const b=this.byte();n+=(b&127)*128**k;if(n>0xffffffff)fail('varint range');if(b<128){if(k&&b===0)fail('noncanonical varint');return n}}fail('varint overflow')}
 end(){if(this.left)fail('trailing data')}
}
function checkName(name){
 if(typeof name!=='string'||Buffer.byteLength(name)>1024||name.includes('\\')||name.startsWith('/')||/[\u0000-\u001f\u007f<>:"|?*]/u.test(name))fail('unsafe name');
 const parts=name.split('/');
 if(parts.some(p=>!p||p==='.'||p==='..'||/[. ]$/.test(p)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)))fail('unsafe path');
 const ext=parts.at(-1).split('.').at(-1).toLowerCase();
 if(!TEXT.has(ext)&&!OPAQUE.has(ext))fail('unsupported file extension: '+ext);
 return ext;
}
function nameKey(s){return s.normalize('NFC').toLowerCase()}
function checkPaths(files){const seen=new Set();for(const f of files){checkName(f.name);const key=nameKey(f.name);if(seen.has(key))fail('duplicate path');seen.add(key)}
 for(const key of seen){const p=key.split('/');for(let i=1;i<p.length;i++)if(seen.has(p.slice(0,i).join('/')))fail('file/directory conflict')}}
function classify(name,b){
 const ext=checkName(name);
 if(OPAQUE.has(ext)){
  if(ext==='pdf'&&!b.subarray(0,5).equals(Buffer.from('%PDF-')))fail('invalid PDF signature');
  if(ext!=='pdf'&&!(b.length>=4&&b.subarray(0,4).equals(Buffer.from([80,75,3,4]))))fail('invalid ZIP-package signature');
  return 'opaque';
 }
 if(b.length>=2&&b[0]===255&&b[1]===254){utf16le.decode(b);return 'utf16'}
 if(b.length>=2&&b[0]===254&&b[1]===255){utf16be.decode(b);return 'utf16'}
 utf8.decode(b);return 'utf8';
}
// Original gear-based CDC; not a FastCDC port nor format-compatible with HyperFold.
const GEAR=Uint32Array.from({length:256},(_,i)=>{let x=(i+1)>>>0;x=Math.imul(x^(x>>>16),0x45d9f3b);x=Math.imul(x^(x>>>16),0x45d9f3b);return (x^(x>>>16))>>>0});
export function* chunks(b,p=defaultProfile){
 let h=0,start=0;
 for(let i=0;i<b.length;i++){h=((h<<1)+GEAR[b[i]])>>>0;const n=i-start+1;
  if(n>=p.min&&((h&(p.target-1))===0||n>=p.max)){yield b.subarray(start,i+1);start=i+1;h=0}}
 if(start<b.length)yield b.subarray(start);
}
export function t5Encode(raw,backend){
 const s=raw.toString('latin1'), out=[];let pos=0;
 for(const m of s.matchAll(/[a-z ]{8,}/g)){
  if(m[0].length<backend.profile.run)continue;
  if(m.index>pos){const literal=raw.subarray(pos,m.index);out.push(varint(literal.length*2),literal)}
  const ts=backend.abi.base27Encode(m[0]);const packed=Buffer.from(backend.abi.pack(ts));
  out.push(varint(m[0].length*2+1),packed);pos=m.index+m[0].length;
 }
 if(pos<raw.length){const literal=raw.subarray(pos);out.push(varint(literal.length*2),literal)}
 return Buffer.concat(out);
}
export function t5Decode(data,n){
 const r=new Reader(data),out=[];let total=0;
 while(r.left){const h=r.v(),count=h>>>1;if(!count||count>n-total)fail('T5 segment length');
  if(h&1){const packed=r.take(Math.ceil(count*3/5));out.push(Buffer.from(internal.base27Decode(internal.unpack(packed,count*3)),'ascii'))}
  else out.push(r.take(count));total+=count}
 if(total!==n)fail('T5 original length');return Buffer.concat(out,total);
}
// Fixed Vietnamese character alphabet, no normalization of input.
// Printable ASCII + TAB/LF/CR + Vietnamese precomposed vowels and stroked d.
const viLower='aàáảãạăằắẳẵặâầấẩẫậeèéẻẽẹêềếểễệiìíỉĩịoòóỏõọôồốổỗộơờớởỡợuùúủũụưừứửữựyỳýỷỹỵđ';
export const viAlphabet=Object.freeze([...new Set([...Array.from({length:95},(_,i)=>String.fromCharCode(i+32)), '\t','\n','\r',...viLower,...viLower.toUpperCase()])]);
if(viAlphabet.length>243)fail('VI-T5 alphabet');
const viMap=new Map(viAlphabet.map((c,i)=>[c,i]));
// Each known scalar maps to one canonical T5 byte. Code 243 denotes original UTF-8 literal(s).
export function vietEncode(raw,backend){
 let s;try{s=utf8.decode(raw)}catch{return null}
 if(!Buffer.from(s).equals(raw))return null;
 const out=[];let literal=[],len=0;
 const flush=()=>{if(len){out.push(Buffer.of(243),varint(len),Buffer.concat(literal,len));literal=[];len=0}};
 for(const c of s){const id=viMap.get(c);if(id!==undefined){flush();out.push(Buffer.of(backend.table[id]))}
  else{const b=Buffer.from(c);literal.push(b);len+=b.length}}
 flush();return Buffer.concat(out);
}
const viBytes=viAlphabet.map(c=>Buffer.from(c));
export function vietDecode(data,n){
 const r=new Reader(data),out=[];let total=0;
 while(r.left){const id=r.byte();let b;
  if(id===243){const len=r.v();if(!len||len>n-total)fail('VI-T5 literal length');b=r.take(len)}
  else{if(id>=viBytes.length)fail('VI-T5 ID');b=viBytes[id]}
  total+=b.length;if(total>n)fail('VI-T5 expansion');out.push(b)
 }
 if(total!==n)fail('VI-T5 output length');return Buffer.concat(out,total);
}
// Exact original UTF-8 tokens are stored once; index is canonical T5 (0..242).
// Optional oracle is a ranking hint only, never a source of reconstructed text.
export function dictEncode(raw,backend){
 let s;try{s=utf8.decode(raw)}catch{return null}
 const tokens=s.match(/\p{L}[\p{L}\p{M}\p{N}_]*|\p{N}+|[^\p{L}\p{N}]+/gu)??[];
 if(Buffer.from(tokens.join('')).compare(raw)!==0)return null;
 const counts=new Map();for(const t of tokens){const len=Buffer.byteLength(t);if(len>=1&&len<=256)counts.set(t,(counts.get(t)||0)+1)}
 const entries=[...counts].filter(([t,c])=>c>=2).map(([t,c])=>({t,len:Buffer.byteLength(t),score:c*(Buffer.byteLength(t)+1)-Buffer.byteLength(t)-2}));
 const chosen=entries.filter(e=>e.score>0).sort((a,b)=>b.score-a.score||cmp(a.t,b.t)).slice(0,243);
 if(!chosen.length)return null;
 if(backend.cvnss){for(const e of chosen){try{e.key=backend.cvnss.fromCqn(e.t).cvss??e.t}catch{e.key=e.t}}
 chosen.sort((a,b)=>b.score-a.score||cmp(a.key,b.key)||cmp(a.t,b.t))}
 const map=new Map(chosen.map((e,i)=>[e.t,backend.table[i]]));
 const out=[varint(chosen.length)];for(const e of chosen){const b=Buffer.from(e.t);out.push(varint(b.length),b)}
 let lits=[],bytes=0;
 const flush=()=>{if(bytes){out.push(Buffer.from([243]),varint(bytes),Buffer.concat(lits,bytes));lits=[];bytes=0}};
 for(const token of tokens){const id=map.get(token);if(id!==undefined){flush();out.push(Buffer.from([id]))}
 else {const b=Buffer.from(token);lits.push(b);bytes+=b.length}}
 flush();return Buffer.concat(out);
}
export function dictDecode(data,n){
 const r=new Reader(data),count=r.v(),dict=[],set=new Set();
 if(count<1||count>243)fail('dictionary count');
 for(let i=0;i<count;i++){const len=r.v();if(len<1||len>256)fail('dictionary length');const b=r.take(len);const key=b.toString('hex');if(set.has(key))fail('duplicate dictionary');set.add(key);dict.push(b)}
 const out=[];let total=0;
 while(r.left){const id=r.byte();let b;
  if(id===243){const len=r.v();if(!len||len>n-total)fail('literal length');b=r.take(len)}
  else{if(id>=dict.length)fail('dictionary ID');b=dict[id]}
  total+=b.length;if(total>n)fail('dictionary expansion');out.push(b)
 }
 if(total!==n)fail('dictionary output size');return Buffer.concat(out,total);
}
export function deltaEncode(raw,base){
 let pre=0,suf=0,n=Math.min(raw.length,base.length);
 while(pre<n&&raw[pre]===base[pre])pre++;
 while(suf<n-pre&&raw[raw.length-1-suf]===base[base.length-1-suf])suf++;
 if(pre+suf<16)return null;
 return Buffer.concat([varint(pre),varint(suf),raw.subarray(pre,raw.length-suf)]);
}
export function deltaDecode(b,n,base){
 if(!base)fail('delta without base');
 const r=new Reader(b),p=r.v(),s=r.v();if(p+s>base.length||p+s>n||r.left!==n-p-s)fail('delta range');
 return Buffer.concat([base.subarray(0,p),r.take(r.left),base.subarray(base.length-s)],n)
}
const compress=(b,kind)=>kind===1?deflateRawSync(b,{level:9}):brotliCompressSync(b,{params:{[Z.BROTLI_PARAM_QUALITY]:7}});
function decompress(b,k,cap){if(k===1)return inflateRawSync(b,{maxOutputLength:Math.max(cap,1)});if(k===2)return brotliDecompressSync(b,{maxOutputLength:Math.max(cap,1)});fail('codec')}
export const modes=['raw','deflate','brotli','t5-deflate','t5-brotli','dict-deflate','dict-brotli','delta-deflate','delta-brotli','t5-raw','dict-raw','delta-raw','vi-t5-deflate','vi-t5-brotli','vi-t5-raw'];
const baseBackend={abi:internal,table:Uint8Array.from({length:243},(_,i)=>i),profile:defaultProfile,cvnss:null,evidence:{cdc:'internal-compatible',tritlang:'reference-profile',oracle:'off'}};
function choose(raw,prev,kind,options){
 let best={mode:0,b:raw};
 const consider=(mode,b)=>{if(b.length<best.b.length)best={mode,b}};
 consider(1,compress(raw,1));consider(2,compress(raw,2));
 if(prev){const d=deltaEncode(raw,prev);if(d){consider(11,d);consider(7,compress(d,1));consider(8,compress(d,2))}}
 if(options.mode!=='baseline'&&kind!=='opaque'){
  const t=t5Encode(raw,options.backends);consider(9,t);consider(3,compress(t,1));consider(4,compress(t,2));
  if(kind==='utf8'){const vi=vietEncode(raw,options.backends);if(vi){consider(14,vi);consider(12,compress(vi,1));consider(13,compress(vi,2))}const d=dictEncode(raw,options.backends);if(d){consider(10,d);consider(5,compress(d,1));consider(6,compress(d,2))}}
 }
 return best;
}
function decode(mode,b,n,prev){
 let out;
 switch(mode){
 case 0:out=b;break;
 case 1:case 2:out=decompress(b,mode,n);break;
 case 3:case 4:out=t5Decode(decompress(b,mode-2,MAX_TRANSFORM),n);break;
 case 5:case 6:out=dictDecode(decompress(b,mode-4,MAX_TRANSFORM),n);break;
 case 7:case 8:out=deltaDecode(decompress(b,mode-6,MAX_TRANSFORM),n,prev);break;
 case 9:out=t5Decode(b,n);break;
 case 10:out=dictDecode(b,n);break;
 case 11:out=deltaDecode(b,n,prev);break;
 case 12:case 13:out=vietDecode(decompress(b,mode-11,MAX_TRANSFORM),n);break;
 case 14:out=vietDecode(b,n);break;
 default:fail('unknown codec');
 }
 if(out.length!==n)fail('chunk decoded size');return out;
}
export function pack(files,{mode='auto', backends=baseBackend}={}){
 if(!['auto','baseline'].includes(mode))fail('mode');
 if(!Array.isArray(files)||!files.length||files.length>MAX_FILES)fail('file count');
 checkPaths(files);
 const sorted=[...files].sort((a,b)=>cmp(a.name,b.name)), manifest={v:1,files:[],chunks:0},frames=[],unique=[],hashes=new Map(),stats={rawBytes:0,archiveBytes:0,totalChunks:0,uniqueChunks:0,dedupChunks:0,codecs:{},backends:backends.evidence};let prev=null;
 for(const f of sorted){
  if(!Buffer.isBuffer(f.data))fail('Buffer required');stats.rawBytes+=f.data.length;if(stats.rawBytes>MAX_BYTES)fail('input exceeds 64 MiB');
  const kind=classify(f.name,f.data),refs=[];
  for(const c of chunks(f.data,backends.profile)){
   stats.totalChunks++;if(stats.totalChunks>MAX_CHUNKS)fail('chunk count limit');
   const h=hex(c);let id=hashes.get(h);
   if(id!==undefined&&unique[id].equals(c)){stats.dedupChunks++;refs.push(id);continue}
   id=unique.length;hashes.set(h,id);unique.push(c);refs.push(id);
   const {mode:m,b}=choose(c,prev,kind,{mode,backends});prev=c;
   frames.push(Buffer.from([m]),u32(c.length),u32(b.length),b);
   stats.codecs[modes[m]]=(stats.codecs[modes[m]]||0)+1;
  }
  manifest.files.push({name:f.name,size:f.data.length,sha256:hex(f.data),refs})
 }
 manifest.chunks=unique.length;stats.uniqueChunks=unique.length;
 const meta=Buffer.from(JSON.stringify(manifest));if(meta.length>MAX_META)fail('metadata limit');
 const body=Buffer.concat([MAGIC,u32(meta.length),meta,...frames]);
 const archive=Buffer.concat([body,digest(body)]);stats.archiveBytes=archive.length;
 return {archive,stats,manifest};
}
export function unpack(archive){
 if(!Buffer.isBuffer(archive)||archive.length<44||archive.length>MAX_BYTES+MAX_META+MAX_CHUNKS*9+44)fail('archive size');
 const body=archive.subarray(0,-32);if(!digest(body).equals(archive.subarray(-32)))fail('archive SHA-256 mismatch');
 const r=new Reader(body);if(!r.take(8).equals(MAGIC))fail('magic');
 const ml=r.u32();if(ml>MAX_META)fail('metadata size');
 const m=JSON.parse(utf8.decode(r.take(ml)));
 if(!m||m.v!==1||!Array.isArray(m.files)||!m.files.length||m.files.length>MAX_FILES||!uint(m.chunks)||m.chunks>MAX_CHUNKS)fail('manifest');
 checkPaths(m.files);let declared=0,refsCount=0;
 for(const f of m.files){
  if(!uint(f.size)||typeof f.sha256!=='string'||!(/^[a-f0-9]{64}$/).test(f.sha256)||!Array.isArray(f.refs))fail('file metadata');
  declared+=f.size;refsCount+=f.refs.length;if(declared>MAX_BYTES||refsCount>MAX_CHUNKS)fail('output limits');
  if(f.refs.some(i=>!uint(i)||i>=m.chunks))fail('chunk reference');
 }
 const uniq=[],used=new Set();let total=0;
 for(let i=0;i<m.chunks;i++){
  const mode=r.byte(),n=r.u32(),len=r.u32();
  if(n<1||n>MAX_CHUNK||len>n)fail('chunk size');
  total+=n;if(total>declared||total>MAX_BYTES)fail('decoded chunks limit');
  uniq.push(decode(mode,r.take(len),n,uniq.at(-1)))
 }
 r.end();const results=[];
 for(const f of m.files){let size=0;for(const i of f.refs){size+=uniq[i].length;used.add(i);if(size>f.size)fail('file length')}
  if(size!==f.size)fail('file size');const data=Buffer.concat(f.refs.map(i=>uniq[i]),size);
  if(hex(data)!==f.sha256)fail('file SHA-256 mismatch');classify(f.name,data);results.push({name:f.name,data})
 }
 if(used.size!==uniq.length)fail('unused chunks');return {files:results,manifest:m};
}
