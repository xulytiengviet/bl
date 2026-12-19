import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {pack,unpack,t5Encode,t5Decode,dictEncode,dictDecode,deltaEncode,deltaDecode,chunks,vietEncode,vietDecode,viAlphabet} from '../src/codec.mjs';
import {loadBackends,internal,alphabet} from '../src/trit.mjs';
const input=(name,text)=>({name,data:Buffer.isBuffer(text)?text:Buffer.from(text)});
const pair=async files=>{const b=pack(files);const u=unpack(b.archive);assert.equal(u.files.length,files.length);for(const f of files)assert.deepEqual(u.files.find(x=>x.name===f.name).data,f.data);return b};
const sha=b=>createHash('sha256').update(b).digest();
const forge=(archive,mutate)=>{const body=Buffer.from(archive.subarray(0,-32));mutate(body);return Buffer.concat([body,sha(body)])};

test('CDC-T5: 243 canonical codes, Base27 and padding',()=>{
 for(let i=0;i<243;i++)assert.equal(internal.pack(internal.unpack(Buffer.of(i),5))[0],i);
 assert.equal(internal.base27Decode(internal.base27Encode(alphabet)),alphabet);
 assert.throws(()=>internal.unpack(Buffer.of(243),5));assert.throws(()=>internal.unpack(Buffer.of(1),1));
});
test('T5 mixed bytes, no UTF8 normalization',async()=>{
 const b=Buffer.concat([Buffer.from('tieng viet co dau   tiếng Việt\r\n'),Buffer.from([0,255]),Buffer.from('abcdefghijklmnopqrstuvwxyz '.repeat(10))]);
 const be=await loadBackends();const t=t5Encode(b,be);assert.deepEqual(t5Decode(t,b.length),b);
 assert.throws(()=>t5Decode(t,b.length-1));assert.throws(()=>t5Decode(Buffer.of(3,1),1));
});
test('dictionary preserves collisions, uppercase, combining marks and punctuation',async()=>{
 const b=Buffer.from('sẽ sẽ hề hề mồ mồ mộ mộ võ võ tôi tôi TÔI Tôi tiếng Tiếng\r\n'.repeat(20));
 const be=await loadBackends();const d=dictEncode(b,be);assert.ok(d.length<b.length);assert.deepEqual(dictDecode(d,b.length),b);
 assert.throws(()=>dictDecode(d,b.length-1));assert.throws(()=>dictDecode(Buffer.of(1,3,97,98,99,242),3));
});
test('delta prefix suffix lossless, rejects overflow',()=>{
 const a=Buffer.from('a'.repeat(128)+'old'+'z'.repeat(128)),b=Buffer.from('a'.repeat(128)+'new longer'+'z'.repeat(128));
 assert.deepEqual(deltaDecode(deltaEncode(b,a),b.length,a),b);
 assert.throws(()=>deltaDecode(Buffer.from([127,127]),10,a));
});
test('8 file profiles incl empty, BOM, UTF16 and opaque packages',async()=>{
 await pair([input('nfc.txt','Việt Nam!\r\n'),input('nfd.md','Việt Nam!'.normalize('NFD')),input('empty.csv',''),
 input('bom.json',Buffer.concat([Buffer.of(239,187,191),Buffer.from('{"t":"Tôi"}')])),
 input('utf16.txt',Buffer.concat([Buffer.of(255,254),Buffer.from('Tôi\r\n','utf16le')])),
 input('doc.pdf',Buffer.concat([Buffer.from('%PDF-1.7\n'),randomBytes(4096)])),
 input('archive.docx',Buffer.concat([Buffer.of(80,75,3,4),randomBytes(4096)])),
 input('sub/doc.trit','let x=1;\n<x>;')]);
});
test('dedup across snapshot and insertion, adaptive never larger than baseline',async()=>{
 const data=Buffer.from(Array.from({length:10000},(_,i)=>`${i}\tBến Tre, tiếng Việt: dữ liệu\r\n`).join(''));
 const files=[input('a.tsv',data),input('b.tsv',data),input('c.tsv',Buffer.concat([Buffer.from('insertion'),data]))];
 const auto=await pair(files),base=pack(files,{mode:'baseline'});
 assert.ok(auto.stats.dedupChunks>0);
 assert.ok(auto.archive.length<=base.archive.length);
});
test('random valid Unicode + malformed input extension paths',async()=>{
 for(let i=0;i<12;i++){const s=Array.from(randomBytes(500),x=>String.fromCodePoint(32+x)).join('');await pair([input('t.txt',s)])}
 for(const name of ['../x.txt','/x.txt','C:/x.txt','a\\b.txt','con.txt','x.exe'])assert.throws(()=>pack([input(name,'x')]));
 assert.throws(()=>pack([input('A.txt','a'),input('a.txt','a')]));
 assert.throws(()=>pack([input('a.txt','x'),input('a.txt/b.txt','x')]));
 assert.throws(()=>pack([input('bad.txt',Buffer.of(255,255,255))]));
 assert.throws(()=>pack([input('bad.pdf','not PDF')]));
});
test('corrupt archive; forged checksums; unknown codec; truncation',()=>{
 const a=pack([input('x.txt','hello world'.repeat(500))]).archive;
 const b=Buffer.from(a);b[20]^=1;assert.throws(()=>unpack(b),/SHA-256/);
 assert.throws(()=>unpack(a.subarray(0,-1)));
 assert.throws(()=>unpack(forge(a,b=>{b[12+b.readUInt32LE(8)]=255})),/unknown codec/);
 assert.throws(()=>unpack(forge(a,b=>{b.writeUInt32LE(0xffffffff,8)})),/metadata size/);
 assert.throws(()=>unpack(forge(a,b=>{b.writeUInt32LE(0xffffffff,13+b.readUInt32LE(8))})),/chunk size/);
});
test('format deterministic and chunk caps',()=>{
 const f=[input('a.txt','a '.repeat(80000))];assert.deepEqual(pack(f).archive,pack(f).archive);
 const buffers=[...chunks(f[0].data)];assert.ok(buffers.every(b=>b.length<=65536));assert.deepEqual(Buffer.concat(buffers),f[0].data);
});

test('VI-T5 fixed alphabet and escapes: accents, decomposed and non-Vietnamese',async()=>{
 const be=await loadBackends();
 const s=viAlphabet.join('')+'\r\nTôi yêu tiếng Việt. '+ 'tiếng Việt'.normalize('NFD')+'\u0000漢字😀';
 const raw=Buffer.from(s), enc=vietEncode(raw,be);
 assert.ok(viAlphabet.length<=243);assert.equal(new Set(viAlphabet).size,viAlphabet.length);
 assert.ok(enc.length<raw.length);assert.deepEqual(vietDecode(enc,raw.length),raw);
 assert.throws(()=>vietDecode(Buffer.of(244),1));assert.throws(()=>vietDecode(enc,raw.length-1));
});
