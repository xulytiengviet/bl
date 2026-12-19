import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {deflateRawSync,brotliCompressSync} from 'node:zlib';
import {pack as nodePack,unpack as nodeUnpack} from '../src/codec.mjs';
import {pack,unpack,t5Encode,dictEncode,vietEncode,deltaEncode} from '../web/codec.mjs';
import {Buffer as Bytes} from '../web/bytes.mjs';
import {internal,defaultProfile} from '../web/trit.mjs';
import {capabilities} from '../web/platform.mjs';
import {makeZip,crc32} from '../web/zip.mjs';
const cap=capabilities();
const be={abi:internal,profile:defaultProfile,table:Uint8Array.from({length:243},(_,i)=>i),cvnss:null};
const sha=b=>createHash('sha256').update(b).digest();
const files=[
 {name:'tiếng Việt.txt',data:Buffer.from(('Tiếng Việt có dấu.\r\n'+'tiếng Việt'.normalize('NFD')+'😀漢字\n').repeat(400))},
 {name:'BOM.json',data:Buffer.from('\ufeff{"name":"Bến Tre"}')},
 {name:'UTF16.txt',data:Buffer.concat([Buffer.from([255,254]),Buffer.from('Việt Nam\r\n','utf16le')])},
 {name:'empty.md',data:Buffer.alloc(0)},
 {name:'doc.pdf',data:Buffer.concat([Buffer.from('%PDF-1.7\n'),randomBytes(2048)])}
];
files.push({name:'copy.md',data:files[0].data});
test('web->CLI roundtrip + dedup and integrity',async()=>{
 const result=await pack(files.map(f=>({...f,data:Bytes.from(f.data)})));
 const restored=nodeUnpack(Buffer.from(result.archive)).files;
 for(const f of files)assert.deepEqual(restored.find(x=>x.name===f.name).data,f.data);
 assert.ok(result.stats.dedupChunks>0)
});
test('CLI->web roundtrip and integrity',async t=>{
 if(!cap.unbrotli||!cap.inflate){t.skip('Host lacks a native decoder');return}
 const a=nodePack(files).archive,restored=(await unpack(Bytes.from(a))).files;
 for(const f of files)assert.deepEqual(Buffer.from(restored.find(x=>x.name===f.name).data),f.data);
});
function archiveWith(raw,frames) {
 const magic=Buffer.from('BLT1\r\n\x1a\n','latin1');
 const manifest={v:1,files:[{name:'mode.txt',size:raw.length,sha256:sha(raw).toString('hex'),refs:frames.map((_,i)=>i)}],chunks:frames.length};
 const meta=Buffer.from(JSON.stringify(manifest)),ml=Buffer.alloc(4);ml.writeUInt32LE(meta.length);
 const body=Buffer.concat([magic,ml,meta,...frames.flatMap(({mode,b,n})=>{const h=Buffer.alloc(9);h[0]=mode;h.writeUInt32LE(n,1);h.writeUInt32LE(b.length,5);return [h,Buffer.from(b)]})]);
 return Bytes.from(Buffer.concat([body,sha(body)]))
}
test('BLT1 all 15 frame mode decoders with forced frames',async t=>{
 const base=Bytes.from('abcdefghijklmnopqrstuvwxyz '.repeat(500));
 const vi=Bytes.from('Tiếng Việt có dấu. '.repeat(400));
 const dict=Bytes.from('sẽ sẽ hề hề mồ mồ mộ mộ võ võ '.repeat(600));
 const modified=Bytes.from(base);modified[4000]=88;
 const t5=t5Encode(base,be),v=vietEncode(vi,be),d=dictEncode(dict,be),delta=deltaEncode(modified,base);
 // Test valid frames independently; raw payload must not be larger than source.
 for(const [mode,original,transform,kind] of [
  [0,base,base,0],[1,base,base,1],[2,base,base,2],
  [3,base,t5,1],[4,base,t5,2],[5,dict,d,1],[6,dict,d,2],
  [7,modified,delta,1],[8,modified,delta,2],[9,base,t5,0],
  [10,dict,d,0],[11,modified,delta,0],[12,vi,v,1],[13,vi,v,2],[14,vi,v,0]
 ]){
  if(kind===1&&!cap.inflate||kind===2&&!cap.unbrotli){t.diagnostic('Host skipped mode '+mode);continue}
  const b=kind===1?deflateRawSync(transform):kind===2?brotliCompressSync(transform):transform;
  const needsBase=[7,8,11].includes(mode);
  const frames=[...(needsBase?[{mode:0,b:base,n:base.length}]:[]),{mode,b,n:original.length}];
  const raw=needsBase?Buffer.concat([base,original]):Buffer.from(original);
  const restored=await unpack(archiveWith(raw,frames));assert.deepEqual(Buffer.from(restored.files[0].data),raw,'mode '+mode)
 }
});
test('Reject corruption and unsafe paths',async()=>{
 const a=await pack([{name:'a.txt',data:Bytes.from('Việt Nam')}]);const b=Bytes.from(a.archive);b[20]^=1;
 await assert.rejects(unpack(b),/SHA-256/);await assert.rejects(pack([{name:'../x.txt',data:Bytes.from('x')}]),/unsafe/)
});
test('ZIP STORE export CRC and UTF-8 filenames',async()=>{
 assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
 const f=[{name:'sub/tiếng Việt.txt',data:new TextEncoder().encode('Việt Nam').buffer},{name:'empty.txt',data:new ArrayBuffer(0)}];
 const b=Buffer.from(await makeZip(f).arrayBuffer());
 assert.equal(b.readUInt32LE(0),0x04034b50);assert.equal(b.readUInt32LE(b.length-22),0x06054b50);
 assert.equal(b.readUInt16LE(b.length-12),2);assert.ok(b.includes(Buffer.from(f[0].name)));
});
