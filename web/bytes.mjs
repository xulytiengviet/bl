// Minimal browser-only byte helper for the generated BLT1 codec. No global patch.
const encoder=new TextEncoder(), decoder=new TextDecoder('utf-8',{ignoreBOM:true});
const compare=(a,b)=>{const n=Math.min(a.length,b.length);for(let i=0;i<n;i++)if(a[i]!==b[i])return a[i]<b[i]?-1:1;return Math.sign(a.length-b.length)};
export class Buffer extends Uint8Array{
 static from(value,encoding='utf8'){
  if(typeof value==='string'){
   if(encoding==='utf8'||encoding==='utf-8')return new Buffer(encoder.encode(value));
   if(encoding==='ascii'||encoding==='latin1'){const a=new Buffer(value.length);for(let i=0;i<value.length;i++)a[i]=value.charCodeAt(i)&255;return a}
   throw Error('Unknown byte encoding')
  }
  return value instanceof ArrayBuffer?new Buffer(value.slice(0)):new Buffer(value);
 }
 static alloc(n){return new Buffer(n)}
 static of(...a){return Buffer.from(a)}
 static isBuffer(b){return b instanceof Buffer}
 static byteLength(s){return encoder.encode(s).length}
 static compare(a,b){return compare(a,b)}
 static concat(parts,n=parts.reduce((s,b)=>s+b.length,0)){
  const result=new Buffer(n);let offset=0;
  for(const p of parts){if(offset+p.length>n)throw Error('byte concat length');result.set(p,offset);offset+=p.length}
  if(offset!==n)throw Error('byte concat length');return result;
 }
 equals(b){return compare(this,b)===0}
 compare(b){return compare(this,b)}
 readUInt32LE(i=0){return new DataView(this.buffer,this.byteOffset,this.byteLength).getUint32(i,true)}
 writeUInt32LE(v,i=0){new DataView(this.buffer,this.byteOffset,this.byteLength).setUint32(i,v,true);return i+4}
 toString(encoding='utf8'){
  if(encoding==='hex')return Array.from(this,x=>x.toString(16).padStart(2,'0')).join('');
  if(encoding==='utf8'||encoding==='utf-8')return decoder.decode(this);
  if(encoding==='latin1'||encoding==='ascii'){let s='';for(let i=0;i<this.length;i+=8192)s+=String.fromCharCode(...this.subarray(i,i+8192));return s}
  throw Error('Unknown byte encoding')
 }
}
