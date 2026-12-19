import {pack,unpack} from '../src/codec.mjs';
import {gzipSync,brotliCompressSync,constants as Z} from 'node:zlib';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
const f=(name,s)=>({name,data:Buffer.isBuffer(s)?s:Buffer.from(s)});
const line='Việt Nam có nhiều tài nguyên thiên nhiên. Tiếng Việt, CVNSS4.0 và kiến trúc tam phân là các hướng nghiên cứu.\r\n';
let state=123456789;function rng(n){const b=Buffer.alloc(n);for(let i=0;i<n;i++){state^=state<<13;state^=state>>>17;state^=state<<5;b[i]=state>>>0&255}return b}
const corpus=Array.from({length:2500},(_,i)=>`${i}\t${line}`).join('');
const words=['Bến','Tre','Vĩnh','Long','đồng','bằng','sông','Cửu','Long','nghiên','cứu','tiếng','Việt','tài','nguyên','môi','trường','khoa','học','công','nghệ','dữ','liệu','không','gian','bản','đồ','tam','phân','CVNSS'];
const sample=Array.from(rng(12000),x=>words[x%words.length]).join(' ');
const cases={repetitive:[f('a.txt',line.repeat(2500))],varied:[f('a.tsv',corpus)],words:[f('a.txt',sample)],duplicate:[f('a.txt',corpus),f('b.txt',corpus),f('c.txt',corpus)],shifted:[f('a.txt',corpus),f('b.txt','inserted!'+corpus)],tiny:[f('a.txt','Tiếng Việt')],opaque:[f('a.pdf',Buffer.concat([Buffer.from('%PDF-1.7\n'),rng(131072)]))]};
const rows=[];
for(const [name,files] of Object.entries(cases)){
 const t=performance.now(),{archive,stats}=pack(files),packMs=performance.now()-t;
 const d=performance.now(),decoded=unpack(archive).files,unpackMs=performance.now()-d;
 for(const file of files)assert.deepEqual(decoded.find(x=>x.name===file.name).data,file.data);
 const baseline=pack(files,{mode:'baseline'}).archive.length;
 rows.push({name,raw:stats.rawBytes,bl:archive.length,baseline,gzip:files.reduce((s,f)=>s+gzipSync(f.data,{level:9}).length,0),brotli:files.reduce((s,f)=>s+brotliCompressSync(f.data,{params:{[Z.BROTLI_PARAM_QUALITY]:7}}).length,0),savingPct:+(100*(1-archive.length/stats.rawBytes)).toFixed(2),dedup:stats.dedupChunks,codecs:stats.codecs,packMs:+packMs.toFixed(2),unpackMs:+unpackMs.toFixed(2),roundtrip:true});
}
console.log(JSON.stringify({node:process.version,platform:process.platform,cases:rows,notes:'Synthetic fixture, non-archive gzip/brotli sums, full BL container overhead included. No claim of universal compression advantage.'},null,2));
