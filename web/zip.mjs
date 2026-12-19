// ZIP STORE writer, UTF-8 filenames and CRC32. No filesystem/remote/storage calls.
// BL validates names and data before ZIP export. ZIP is a convenience export only.
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export const crc32=data=>{let c=0xffffffff;for(const b of data)c=table[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0};
const header=n=>{const b=new Uint8Array(n);return {b,v:new DataView(b.buffer)}};
const text=new TextEncoder();
export function makeZip(files){
 const chunks=[],directory=[];let offset=0,totalDir=0;
 if(!files.length||files.length>65535)throw Error('Số tệp ZIP không hợp lệ.');
 for(const f of files){
  const name=text.encode(f.name),data=new Uint8Array(f.data),crc=crc32(data);
  if(name.length>65535||data.length>0xffffffff||offset>0xffffffff)throw Error('ZIP quá lớn.');
  const {b:l,v:lv}=header(30);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(6,0x800,true);
  lv.setUint16(12,33,true);lv.setUint32(14,crc,true);lv.setUint32(18,data.length,true);lv.setUint32(22,data.length,true);lv.setUint16(26,name.length,true);
  chunks.push(l,name,data);
  const {b:c,v:cv}=header(46);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(8,0x800,true);
  cv.setUint16(14,33,true);cv.setUint32(16,crc,true);cv.setUint32(20,data.length,true);cv.setUint32(24,data.length,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
  directory.push(c,name);totalDir+=c.length+name.length;offset+=l.length+name.length+data.length;
 }
 const {b:e,v}=header(22);v.setUint32(0,0x06054b50,true);v.setUint16(8,files.length,true);v.setUint16(10,files.length,true);v.setUint32(12,totalDir,true);v.setUint32(16,offset,true);
 return new Blob([...chunks,...directory,e],{type:'application/zip'});
}
