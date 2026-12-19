import {Buffer} from './bytes.mjs';
import {pack,unpack,MAX_BYTES,MAX_FILES} from './codec.mjs';
import {capabilities} from './platform.mjs';
const MAX_ARCHIVE=MAX_BYTES+8*1024*1024+32768*9+44;
self.onmessage=async ({data:message})=>{
 try{
  const {action,files,mode}=message;
  if(!capabilities().sha256)throw Error('Cần HTTPS hoặc localhost để kiểm tra SHA-256.');
  if(!Array.isArray(files)||!files.length||files.length>MAX_FILES)throw Error('Số lượng tệp không hợp lệ.');
  if(action==='pack'){
   const total=files.reduce((s,f)=>s+f.size,0);if(total>MAX_BYTES)throw Error('Tổng dung lượng tối đa 64 MiB.');
   let bytes=0;const input=[];
   for(const f of files){const data=Buffer.from(await f.arrayBuffer());input.push({name:f.name,data});bytes+=data.length;postMessage({type:'progress',value:.08*bytes/Math.max(1,total),label:'Đọc tệp vào RAM…'})}
   const {archive,stats}=await pack(input,{mode,onProgress:p=>postMessage({type:'progress',value:.08+.76*p,label:'Phân đoạn và nén…'})});
   postMessage({type:'progress',value:.85,label:'Kiểm tra khôi phục từng byte…'});
   const restored=await unpack(archive,{onProgress:p=>postMessage({type:'progress',value:.85+.15*p,label:'Đối chiếu SHA-256…'})});
   const original=new Map(input.map(f=>[f.name,f.data]));
   if(restored.files.length!==input.length||restored.files.some(f=>!original.get(f.name)?.equals(f.data)))throw Error('Kiểm thử khôi phục thất bại.');
   postMessage({type:'packed',archive:archive.buffer,stats,verified:true},[archive.buffer]);
  }else if(action==='unpack'){
   if(files.length!==1||files[0].size>MAX_ARCHIVE)throw Error('Chọn một tệp .bl hợp lệ (tối đa khoảng 73 MiB).');
   const archive=Buffer.from(await files[0].arrayBuffer());
   const restored=await unpack(archive,{onProgress:p=>postMessage({type:'progress',value:.08+.9*p,label:'Giải nén và kiểm tra SHA-256…'})});
   const output=restored.files.map(({name,data})=>({name,data:data.buffer}));
   postMessage({type:'unpacked',files:output,archiveBytes:archive.length,verified:true},output.map(f=>f.data));
  }else throw Error('Tác vụ không được hỗ trợ.');
 }catch(e){postMessage({type:'error',message:e instanceof Error?e.message:String(e)})}
};
