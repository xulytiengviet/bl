import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const pins = Object.freeze({
  cdc: 'bb23c70323f0b69c0b1c7a6043e6b05a839e9e0a4982440144c4a2c232c56b0c',
  tritlang:'7a2a7cb3b876fab2644cbaadbcad22c22330399b2f543e915a105e2225796807',
  oracle:'8137cdf0949444f5e7cec215befc9391d768701c9dafc5f93adcf3d0e58ba708'
});
export const alphabet='abcdefghijklmnopqrstuvwxyz ';
export const defaultProfile=Object.freeze({min:4096,target:16384,max:65536,run:8,radix5:243});
const digits=(v,n)=>Array.from({length:n},(_,i)=>Math.floor(v/3**(n-1-i))%3-1);
export const internal={
  base27Encode(s){return Int8Array.from(Array.from(s).flatMap(c=>{const d=alphabet.indexOf(c);if(d<0)throw Error('Base27 symbol');return digits(d,3)}))},
  base27Decode(t){if(t.length%3)throw Error('Base27 count');let s='';for(let i=0;i<t.length;i+=3){const d=(t[i]+1)*9+(t[i+1]+1)*3+t[i+2]+1;if(d<0||d>26)throw Error('Base27 digit');s+=alphabet[d]}return s},
  pack(t){const a=Buffer.alloc(Math.ceil(t.length/5));for(let i=0;i<a.length;i++){let d=0;for(let j=0;j<5;j++){const x=t[i*5+j]??-1;if(![-1,0,1].includes(x))throw Error('invalid trit');d=d*3+x+1}a[i]=d}return a},
  unpack(b,n){if(!Number.isSafeInteger(n)||n<0||b.length!==Math.ceil(n/5))throw Error('T5 length');const t=new Int8Array(n);for(let i=0;i<b.length;i++){if(b[i]>242)throw Error('T5 byte');const d=digits(b[i],5);for(let j=0;j<5;j++){const p=i*5+j;if(p<n)t[p]=d[j];else if(d[j]!==-1)throw Error('T5 padding')}}return t}
};
async function pinned(path,sha){
  const p=resolve(path), bytes=readFileSync(p);
  if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('Upstream SHA-256 mismatch: '+p);
  return import(pathToFileURL(p).href);
}
export async function loadBackends({cdc,tritlang,oracle}={}){
  let abi=internal, profile=defaultProfile, table=Uint8Array.from({length:243},(_,i)=>i), cvnss=null;
  if(cdc){
    abi=await pinned(cdc,pins.cdc);
    for(let i=0;i<243;i++){
      const d=digits(i,5);
      if(abi.pack(d)[0]!==i||String(abi.unpack(Uint8Array.of(i),5))!==String(d))throw Error('CDCABI T5 parity');
    }
    if(abi.base27Decode(abi.base27Encode(alphabet))!==alphabet)throw Error('CDCABI B27 parity');
  }
  if(tritlang){
    const {core}=await pinned(tritlang,pins.tritlang);
    const source=readFileSync(new URL('../trit/profile.trit',import.meta.url),'utf8');
    const [min,target,max,run,radix5]=core.run(source).split('\n').map(Number);
    if(JSON.stringify({min,target,max,run,radix5})!==JSON.stringify(defaultProfile))throw Error('TritLang profile drift');
    profile={min,target,max,run,radix5};
    let p=readFileSync(new URL('../trit/t5.trit',import.meta.url),'utf8')+'\n';
    const symbols=v=>v.map(x=>'-0+'[x+1]).join('');
    for(let i=0;i<243;i++){
      const d=digits(i,5);
      p+='<pack("'+symbols(d.slice(0,3))+'") * radix * radix + pack("-'+symbols(d.slice(3))+'")>;\n';
    }
    const values=core.run(p).split('\n').map(Number);
    if(values.length!==243||values.some((v,i)=>v!==i))throw Error('TritLang T5 parity');
    table=Uint8Array.from(values);
  }
  if(oracle){
    const mod=await pinned(oracle,pins.oracle); cvnss=mod.default??mod;
    if(cvnss.VERSION!=='5.0.0-audit-safe'||!cvnss.selfTest().ok)throw Error('CVNSS oracle self-test');
  }
  return {
    abi, profile, table, cvnss,
    evidence:{cdc:cdc?'pinned-upstream':'internal-compatible',tritlang:tritlang?'executed-vm':'reference-profile',oracle:oracle?'pinned-self-test':'off'}
  };
}
