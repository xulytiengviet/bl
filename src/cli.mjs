#!/usr/bin/env node
import {readFileSync,writeFileSync,readdirSync,lstatSync,mkdirSync,rmSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {resolve,basename,join} from 'node:path';
import {pack,unpack,MAX_BYTES,MAX_FILES} from './codec.mjs';
import {loadBackends} from './trit.mjs';
const help=`BL 0.1.1 — nén tài liệu tiếng Việt, khả nghịch từng byte
  node src/cli.mjs pack -o FILE.bl [--mode auto|baseline] [--cdc FILE.mjs] [--tritlang core.mjs] [--oracle converter.js] INPUT...
  node src/cli.mjs verify FILE.bl
  node src/cli.mjs list FILE.bl
  node src/cli.mjs unpack FILE.bl -o NEW_DIRECTORY
Không ghi đè dữ liệu. Input tối đa 64 MiB. Tệp TXT, MD, CSV, JSON, HTML, XML, SRT, TRIT...; PDF/DOCX/ODT chỉ dạng binary opaque.`;
function collect(paths){
 const files=[];let size=0;
 function one(p,name){
  const st=lstatSync(p);if(st.isSymbolicLink())throw Error('symlink input refused: '+p);
  if(st.isDirectory()){for(const entry of readdirSync(p).sort())one(join(p,entry),name+'/'+entry);return}
  if(!st.isFile())throw Error('not regular file: '+p);
  if(files.length>=MAX_FILES||size+st.size>MAX_BYTES)throw Error('input limit');
  const data=readFileSync(p);size+=data.length;if(size>MAX_BYTES)throw Error('input limit');files.push({name,data})
 }
 for(const path of paths){const p=resolve(path);one(p,basename(p))}return files
}
function readArchive(p){const st=lstatSync(p);if(!st.isFile()||st.size>MAX_BYTES+9*1024*1024)throw Error('archive size or type');return readFileSync(p)}
function exclusiveWrite(output,data){
 const fd=openSync(output,'wx');let ok=false;
 try{writeFileSync(fd,data);ok=true}finally{closeSync(fd);if(!ok)unlinkSync(output)}
}
function extract(files,dest){
 // Only create a new root. Never overwrite an existing file or follow archive-supplied symlinks.
 mkdirSync(dest);
 try{for(const f of files){const parts=f.name.split('/'),p=join(dest,...parts);if(parts.length>1)mkdirSync(join(dest,...parts.slice(0,-1)),{recursive:true});exclusiveWrite(p,f.data)}}
 catch(e){rmSync(dest,{recursive:true,force:true});throw e}
}
async function main(){
 const [command,...args]=process.argv.slice(2);
 if(!command||command==='--help'||command==='help'){console.log(help);return}
 const values={},inputs=[];const allowed=new Set(['-o','--mode','--cdc','--tritlang','--oracle']);
 for(let i=0;i<args.length;i++){
  const a=args[i];if(a==='--'){inputs.push(...args.slice(i+1));break}
  if(allowed.has(a)){if(values[a]||!args[i+1])throw Error('missing/duplicate option '+a);values[a]=args[++i]}
  else if(a.startsWith('-'))throw Error('unknown option '+a);else inputs.push(a)
 }
 if(command==='pack'){
  if(!values['-o']||!inputs.length)throw Error('pack needs -o and inputs');
  const backends=await loadBackends({cdc:values['--cdc'],tritlang:values['--tritlang'],oracle:values['--oracle']});
  const {archive,stats}=pack(collect(inputs),{mode:values['--mode']||'auto',backends});
  unpack(archive); // exact file verification before publishing output
  exclusiveWrite(values['-o'],archive);console.log(JSON.stringify(stats,null,2));return
 }
 if(!['verify','list','unpack'].includes(command)||inputs.length!==1||Object.keys(values).some(k=>k!=='-o')||(command==='unpack')!==Boolean(values['-o']))throw Error('invalid command arguments');
 const {files,manifest}=unpack(readArchive(inputs[0]));
 if(command==='unpack')extract(files,values['-o']);
 console.log(JSON.stringify(command==='list'?manifest:{ok:true,files:files.length,bytes:files.reduce((s,f)=>s+f.data.length,0)},null,2))
}
main().catch(e=>{console.error('BL:',e.message);process.exitCode=1});
