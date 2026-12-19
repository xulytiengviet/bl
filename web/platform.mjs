import {Buffer} from './bytes.mjs';
export const digest=async b=>Buffer.from(await crypto.subtle.digest('SHA-256',b));
export const hex=async b=>(await digest(b)).toString('hex');
const names={1:'deflate-raw',2:'brotli'};
function supports(ctor,name){try{new ctor(name);return true}catch{return false}}
export function capabilities(){
 return {sha256:!!globalThis.crypto?.subtle,deflate:typeof CompressionStream!=='undefined'&&supports(CompressionStream,names[1]),brotli:typeof CompressionStream!=='undefined'&&supports(CompressionStream,names[2]),inflate:typeof DecompressionStream!=='undefined'&&supports(DecompressionStream,names[1]),unbrotli:typeof DecompressionStream!=='undefined'&&supports(DecompressionStream,names[2])}
}
async function streamBytes(bytes,stream,cap,overflowReturnsNull=false){
 const reader=new Blob([bytes]).stream().pipeThrough(stream).getReader();let total=0;const parts=[];
 try{
  for(;;){const {value,done}=await reader.read();if(done)break;total+=value.byteLength;
   if(total>cap){await reader.cancel();if(overflowReturnsNull)return null;throw Error('Dữ liệu giải nén vượt giới hạn an toàn')}
   parts.push(value)
  }
  return Buffer.concat(parts,total)
 }finally{reader.releaseLock()}
}
export async function compress(b,k,cap){
 if(typeof CompressionStream==='undefined'||!supports(CompressionStream,names[k]))return null;
 // Compressed output is useful only if smaller than the current raw frame.
 return streamBytes(b,new CompressionStream(names[k]),cap,true)
}
export async function decompress(b,k,cap){
 if(typeof DecompressionStream==='undefined'||!supports(DecompressionStream,names[k]))throw Error('Trình duyệt không hỗ trợ giải nén '+names[k]+'. Dùng trình duyệt mới hơn hoặc BL CLI.');
 return streamBytes(b,new DecompressionStream(names[k]),cap)
}
