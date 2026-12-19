import {capabilities} from './platform.mjs';
import {makeZip} from './zip.mjs';

const $=id=>document.getElementById(id);
const EXT='.txt,.md,.markdown,.csv,.tsv,.json,.jsonl,.xml,.html,.htm,.yaml,.yml,.srt,.vtt,.trit,.log,.tex,.rst,.ini,.toml,.pdf,.docx,.odt';
const allowed=new Set(EXT.split(','));
const MAX=64*1024*1024,MAX_ARCHIVE=MAX+8*1024*1024+32768*9+44;
const nf=new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
const fmt=n=>n<1024?nf.format(n)+' B':n<1024**2?nf.format(n/1024)+' KiB':nf.format(n/1024**2)+' MiB';
const cap=capabilities();
const supported=cap.sha256&&typeof Worker!=='undefined';
let action='pack',selection=[],result=null,worker=null,busy=false,urls=new Set();
const hidden=(el,v)=>el.hidden=v;
function clearURLs(){for(const url of urls)URL.revokeObjectURL(url);urls.clear()}
function error(message){
 const map={'archive SHA-256 mismatch':'Archive bị lỗi hoặc bị sửa đổi: SHA-256 không khớp.','magic':'Tệp không phải định dạng BLT1.','archive size':'Dung lượng archive không hợp lệ.','unsafe path':'Tên tệp chứa đường dẫn không an toàn.','duplicate path':'Có tên tệp trùng lặp. Hãy đổi tên trước khi nén.','invalid PDF signature':'Tệp PDF không có chữ ký định dạng hợp lệ.','invalid ZIP-package signature':'Tệp DOCX/ODT không có chữ ký gói ZIP hợp lệ.'};
 const msg=map[message]??message;
 $('error').textContent=msg;hidden($('error'),false)
}
function clearError(){hidden($('error'),true);$('error').textContent=''}
function clearResult(){
 result=null;clearURLs();$('output-list').replaceChildren();$('codec-info').textContent='';
 hidden($('result'),true);hidden($('empty'),false);hidden($('clear-result'),true)
}
function clearSelection(){
 selection=[];$('files').value='';renderSelection()
}
function setBusy(v){
 busy=v;$('run').disabled=v||!selection.length||!supported;$('files').disabled=v;
 $('archive-name').disabled=v;$('mode').disabled=v;
 $('tab-pack').disabled=v;$('tab-unpack').disabled=v;$('clear-selection').disabled=v;
 $('drop').classList.toggle('busy',v);hidden($('cancel'),!v)
}
function renderSelection(){
 const list=$('selected-list');list.replaceChildren();
 const total=selection.reduce((s,f)=>s+f.size,0);
 $('selection-summary').textContent=selection.length+' tệp · '+fmt(total);
 for(const f of selection){
  const li=document.createElement('li'),icon=document.createElement('span'),name=document.createElement('span'),size=document.createElement('span');
  icon.className='icon-file';icon.textContent='▤';icon.setAttribute('aria-hidden','true');
  name.className='filename';name.textContent=f.name;size.className='filesize';size.textContent=fmt(f.size);li.append(icon,name,size);list.append(li)
 }
 hidden($('list-box'),!selection.length);$('run').disabled=busy||!selection.length||!supported;
}
function chooseFiles(files){
 if(busy)return;
 const chosen=Array.from(files);
 clearError();clearResult();clearSelection();
 if(!chosen.length)return;
 if(action==='unpack'){
  if(chosen.length!==1||!chosen[0].name.toLowerCase().endsWith('.bl')){error('Chọn đúng một tệp .bl để giải nén.');return}
  if(chosen[0].size>MAX_ARCHIVE){error('Archive vượt giới hạn dung lượng khoảng 73 MiB.');return}
 }else{
  if(chosen.length>4096||chosen.reduce((s,f)=>s+f.size,0)>MAX){error('Tổng dung lượng tài liệu tối đa 64 MiB, không quá 4.096 tệp.');return}
  const invalid=chosen.find(f=>!allowed.has('.'+f.name.split('.').at(-1).toLowerCase()));
  if(invalid){error('Định dạng chưa hỗ trợ: '+invalid.name);return}
  const names=new Set();for(const f of chosen){const key=f.name.normalize('NFC').toLowerCase();if(names.has(key)){error('Tên tệp trùng: '+f.name);return}names.add(key)}
  const suggested=chosen.length===1?chosen[0].name.replace(/\.[^.]+$/,''):'tai-lieu';
  $('archive-name').value=suggested||'tai-lieu'
 }
 selection=chosen;renderSelection()
}
function switchMode(next){
 if(busy||action===next)return;
 action=next;clearError();clearResult();clearSelection();hidden($('progress-box'),true);
 const packMode=action==='pack';
 for(const [id,active] of [['tab-pack',packMode],['tab-unpack',!packMode]]){$(id).classList.toggle('active',active);$(id).setAttribute('aria-selected',String(active))}
 $('tool').setAttribute('aria-labelledby',packMode?'tab-pack':'tab-unpack');
 $('input-title').textContent=packMode?'Chọn tài liệu':'Chọn archive BL';
 $('drop-title').textContent=packMode?'Kéo thả tệp vào đây':'Kéo thả tệp .bl vào đây';
 $('drop-description').textContent=packMode?'Hoặc bấm để chọn một hoặc nhiều tệp':'Hoặc bấm để chọn một archive BLT1';
 $('limit').textContent=packMode?'Tối đa 64 MiB':'Một tệp .bl';
 $('files').multiple=packMode;$('files').accept=packMode?EXT:'.bl';
 $('format-help').textContent=packMode?'TXT, MD, CSV, TSV, JSON, XML, HTML, YAML, SRT, VTT, TRIT và các định dạng văn bản khác. PDF, DOCX, ODT được nén nguyên byte.':'BLT1 từ công cụ web hoặc BL CLI. Giải nén và kiểm tra toàn vẹn trước khi tải.';
 hidden($('settings'),!packMode);
 $('run').textContent=packMode?'Nén tài liệu →':'Giải nén →';
 $('empty-text').textContent=packMode?'Chọn tệp rồi bấm Nén tài liệu để tạo archive BLT1.':'Chọn archive .bl để khôi phục tài liệu gốc.';
}
function progress(value,label){
 hidden($('progress-box'),false);
 const n=Math.round(Math.max(0,Math.min(1,value))*100);$('progress').value=n;$('percent').textContent=n+'%';$('progress-label').textContent=label
}
function safeArchiveName(){
 let s=$('archive-name').value.trim().replace(/\.bl$/i,'').replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g,'_').replace(/[. ]+$/,'').slice(0,150);
 if(!s||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s))s='tai-lieu';return s+'.bl'
}
function download(blob,name){
 const url=URL.createObjectURL(blob);urls.add(url);
 const a=document.createElement('a');a.href=url;a.download=name;a.rel='noopener';document.body.append(a);a.click();a.remove();
 setTimeout(()=>{URL.revokeObjectURL(url);urls.delete(url)},30000)
}
function showResult(data,name){
 clearResult();result={...data,name};
 hidden($('empty'),true);hidden($('result'),false);hidden($('clear-result'),false);
 $('verified-text').textContent='Đã xác minh SHA-256 · khả nghịch';
 if(data.type==='packed'){
  const s=data.stats;
  $('before-label').textContent='Dung lượng gốc';$('after-label').textContent='Dung lượng nén';
  $('before').textContent=fmt(s.rawBytes);$('after').textContent=fmt(s.archiveBytes);
  const saved=s.rawBytes?100*(1-s.archiveBytes/s.rawBytes):null;
  $('saving').textContent=saved===null?'—':nf.format(saved)+'%';
  $('saving').classList.toggle('grew',saved!==null&&saved<0);
  $('meter').style.width=(saved===null?0:Math.max(0,Math.min(100,saved)))+'%';
  hidden($('saving-box'),false);hidden($('meter-box'),false);
  $('codec-info').textContent=s.totalChunks+' khối · '+s.dedupChunks+' khối trùng · '+Object.entries(s.codecs).map(([k,v])=>k+': '+v).join(' · ')+(saved!==null&&saved<0?' · Tệp nhỏ hoặc khó nén: header có thể làm tăng kích thước.':'');
  hidden($('output-list'),true);$('download').textContent='Tải '+name+' ↓'
 }else{
  $('before-label').textContent='Archive BL';$('after-label').textContent='Dung lượng khôi phục';
  $('before').textContent=fmt(data.archiveBytes);$('after').textContent=fmt(data.files.reduce((s,f)=>s+f.data.byteLength,0));
  hidden($('saving-box'),true);hidden($('meter-box'),true);$('codec-info').textContent=data.files.length+' tệp đã khôi phục và kiểm tra toàn vẹn.';
  const list=$('output-list');list.replaceChildren();hidden(list,false);
  for(const f of data.files){
   const row=document.createElement('div'),label=document.createElement('span'),size=document.createElement('span'),btn=document.createElement('button');
   row.className='output-row';label.className='filename';size.className='filesize';label.textContent=f.name;size.textContent=fmt(f.data.byteLength);btn.type='button';btn.className='text-button';btn.textContent='Tải ↓';btn.setAttribute('aria-label','Tải '+f.name);
   btn.addEventListener('click',()=>download(new Blob([f.data],{type:'application/octet-stream'}),f.name.split('/').at(-1)));row.append(label,size,btn);list.append(row)
  }
  $('download').textContent=data.files.length===1?'Tải tệp gốc ↓':'Tải tất cả (.zip) ↓';
 }
}
function stop(resetProgress=true){
 if(worker){worker.terminate();worker=null}
 setBusy(false);if(resetProgress)hidden($('progress-box'),true);
}
function run(){
 if(busy||!selection.length||!supported)return;
 clearError();clearResult();setBusy(true);progress(0,'Bắt đầu…');
 const name=action==='pack'?safeArchiveName():selection[0].name.replace(/\.bl$/i,'');
 try{
  const w=new Worker(new URL('./worker.mjs',import.meta.url),{type:'module'});worker=w;
  w.onmessage=({data})=>{
   if(worker!==w)return;
   if(data.type==='progress'){progress(data.value,data.label);return}
   stop();
   if(data.type==='error'){error(data.message);clearSelection();return}
   if(data.type==='packed'||data.type==='unpacked'){clearSelection();showResult(data,name);return}
   error('Phản hồi không hợp lệ.');clearSelection()
  };
  w.onerror=e=>{if(worker!==w)return;stop();clearSelection();error('Không thể chạy lõi BL: '+(e.message||'kiểm tra trình duyệt.'))};
  w.postMessage({action,files:selection,mode:$('mode').value})
 }catch(e){stop();clearSelection();error(e.message)}
}
$('tab-pack').addEventListener('click',()=>switchMode('pack'));
$('tab-unpack').addEventListener('click',()=>switchMode('unpack'));
for(const id of ['tab-pack','tab-unpack'])$(id).addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();if(!busy){switchMode(action==='pack'?'unpack':'pack');$(action==='pack'?'tab-pack':'tab-unpack').focus()}}});
$('files').addEventListener('change',e=>chooseFiles(e.target.files));
$('drop').tabIndex=0;$('drop').addEventListener('keydown',e=>{if(!busy&&(e.key==='Enter'||e.key===' ')){e.preventDefault();$('files').click()}});
for(const type of ['dragenter','dragover'])$('drop').addEventListener(type,e=>{e.preventDefault();if(!busy)$('drop').classList.add('drag')});
for(const type of ['dragleave','drop'])$('drop').addEventListener(type,e=>{e.preventDefault();$('drop').classList.remove('drag')});
$('drop').addEventListener('drop',e=>chooseFiles(e.dataTransfer.files));
window.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
window.addEventListener('drop',e=>{if(e.dataTransfer.types.includes('Files'))e.preventDefault()});
$('run').addEventListener('click',run);
$('cancel').addEventListener('click',()=>{stop();clearSelection();clearResult();clearError()});
$('clear-selection').addEventListener('click',()=>{clearSelection();clearError()});
$('clear-result').addEventListener('click',clearResult);
$('download').addEventListener('click',()=>{
 if(!result)return;
 try{
  if(result.type==='packed')download(new Blob([result.archive],{type:'application/octet-stream'}),result.name);
  else if(result.files.length===1){const f=result.files[0];download(new Blob([f.data],{type:'application/octet-stream'}),f.name.split('/').at(-1))}
  else download(makeZip(result.files),result.name+'-restored.zip')
 }catch(e){error(e.message)}
});
window.addEventListener('pagehide',()=>{stop();clearSelection();clearResult()});
$('browser-info').textContent=supported?'Môi trường: SHA-256 khả dụng. DEFLATE '+(cap.deflate?'✓':'không hỗ trợ')+' · Brotli '+(cap.brotli?'✓':'không hỗ trợ')+'. Lõi web sử dụng profile tham chiếu CDCABI/TritLang, không nạp oracle bên ngoài.':'Trình duyệt thiếu Web Worker hoặc WebCrypto. Hãy dùng trình duyệt hiện đại qua HTTPS.';
if(!supported)error('Trình duyệt này không hỗ trợ các tính năng BL cần thiết.');
renderSelection();
