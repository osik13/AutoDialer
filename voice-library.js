(()=>{
 if(globalThis.OTLVoiceLibrary)return;
 const extensions={wav:"audio/wav",webm:"audio/webm",mp3:"audio/mpeg",ogg:"audio/ogg",opus:"audio/ogg",m4a:"audio/mp4",mp4:"audio/mp4",aac:"audio/aac",flac:"audio/flac",aiff:"audio/aiff",aif:"audio/aiff",wma:"audio/x-ms-wma"};
 const normalize=text=>String(text||"").normalize("NFC").replace(/[<>:"/\\|?*\x00-\x1f]/g," ").replace(/\s+/g," ").trim().replace(/[. ]+$/g,"");
 const filenameTitle=text=>(normalize(text)||"Фраза").slice(0,120).trim();
 const titleKey=text=>filenameTitle(text).toLocaleLowerCase("ru-RU");
 async function request(action,fields={}){
  const response=await chrome.runtime.sendMessage({type:"voice-library",action,...fields});
  if(!response?.ok)throw Error(response?.error||"Папка голосовых записей недоступна");
  return response;
 }
 function extension(item){
  const bytes=new Uint8Array(item.data,0,Math.min(item.data.byteLength,12));
  const tag=(start,length)=>Array.from(bytes.subarray(start,start+length),c=>String.fromCharCode(c)).join("");
  if(tag(0,4)==="RIFF"&&tag(8,4)==="WAVE")return "wav";
  if(bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3)return "webm";
  if(tag(0,3)==="ID3")return "mp3";
  if(tag(0,4)==="OggS")return "ogg";
  if(tag(0,4)==="fLaC")return "flac";
  if(tag(4,4)==="ftyp")return "m4a";
  if(tag(0,4)==="FORM")return "aiff";
  const mime=(item.mime||"").split(";")[0];
  const byMime=Object.keys(extensions).find(ext=>extensions[ext]===mime);
  const byName=String(item.name||"").split(".").pop().toLowerCase();
  return byMime||(extensions[byName]?byName:null)||(bytes[0]===0xff&&(bytes[1]&0xe0)===0xe0?"mp3":null);
 }
 function encode(bytes,offset,length){
  let binary="";
  const end=Math.min(offset+length,bytes.length);
  for(let i=offset;i<end;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,Math.min(i+8192,end)));
  return btoa(binary);
 }
 async function parallel(items,handler){
  let next=0;
  const results=new Array(items.length);
  await Promise.all(Array.from({length:Math.min(3,items.length)},async()=>{
   while(next<items.length){
    const index=next++;
    try{results[index]={ok:true,value:await handler(items[index])}}
    catch(error){results[index]={ok:false,error:error.message}}
   }
  }));
  return results;
 }
 function exportPlan(groups,getVoice){
  const used=new Set(),entries=[];
  for(const group of groups){
   const title=filenameTitle(group.title);
   let basename=title,number=2;
   while(used.has(titleKey(basename))){basename=title+" ("+number+")";number++}
   used.add(titleKey(basename));
   group.keys.forEach((key,i)=>{
    const item=getVoice(key);
    if(!item?.data?.byteLength||item.data.byteLength<=128)return;
    const ext=extension(item);
    entries.push({name:ext?basename+" "+(i+1)+"."+ext:basename+" "+(i+1),ext,item,title:group.title,kind:group.kind,id:group.id,number:i+1});
   });
  }
  return entries;
 }
 async function exportVoices(groups,getVoice,progress=()=>{}){
  const planned=exportPlan(groups,getVoice);
  let done=0;
  const results=await parallel(planned,async entry=>{
   const id=crypto.randomUUID(),bytes=new Uint8Array(entry.item.data);
   try{
    if(!entry.ext)throw Error("Неизвестный формат: "+entry.name);
    await request("write-begin",{id,name:entry.name,bytes:bytes.length});
    for(let offset=0;offset<bytes.length;offset+=180000)
     await request("write-chunk",{id,data:encode(bytes,offset,180000)});
    await request("write-end",{id});
    return {name:entry.name,title:entry.title,kind:entry.kind,id:entry.id,number:entry.number,mime:entry.item.mime||extensions[entry.ext]};
   }catch(error){
    await request("discard",{id}).catch(()=>{});throw error;
   }finally{progress(++done,planned.length)}
  });
  const entries=results.filter(item=>item.ok).map(item=>item.value);
  const errors=results.filter(item=>!item.ok).map(item=>item.error);
  if(!entries.length&&errors.length)throw Error(errors[0]);
  const index={version:1,entries};
  const response=await request("write-index",{index});
  return {count:entries.length,errors,folder:response.folder};
 }
 function fromFilename(name){
  const dot=name.lastIndexOf("."),ext=name.slice(dot+1).toLowerCase();
  if(dot<0||!extensions[ext])return null;
  const match=name.slice(0,dot).match(/^(.+?)[\s_-]*([123])$/u);
  if(!match)return null;
  const title=match[1].trim().replace(/[\s_-]+$/g,"");
  if(!title)return null;
  return {title,number:Number(match[2]),mime:extensions[ext]};
 }
 function importPlan(list){
  const index=new Map();
  if(list.index?.version===1&&Array.isArray(list.index.entries)){
   for(const entry of list.index.entries){
    if(typeof entry?.name==="string"&&typeof entry.title==="string"&&[1,2,3].includes(entry.number))
     index.set(entry.name.toLocaleLowerCase("ru-RU"),entry);
   }
  }
  const descriptors=[];
  for(const file of list.files||[]){
   const parsed=fromFilename(file.name);
   if(!parsed)continue;
   const metadata=index.get(file.name.toLocaleLowerCase("ru-RU"));
   const indexed=metadata&&metadata.number===parsed.number;
   descriptors.push({...file,...parsed,...(indexed?{title:metadata.title,kind:metadata.kind,id:metadata.id,mime:metadata.mime||parsed.mime,indexed:true}:{})});
  }
  // An exported index takes precedence over any older file with the same slot name.
  descriptors.sort((a,b)=>Number(Boolean(b.indexed))-Number(Boolean(a.indexed))||(b.modifiedAt||0)-(a.modifiedAt||0));
  return descriptors;
 }
 async function readFile(file){
  const data=new Uint8Array(file.bytes);
  let offset=0;
  while(offset<data.length){
   const result=await request("read",{name:file.name,offset});
   const chunk=atob(result.data);
   if(result.bytes!==data.length||!chunk.length||offset+chunk.length!==result.nextOffset||result.nextOffset>data.length)
    throw Error("Аудиофайл изменился: "+file.name);
   for(let i=0;i<chunk.length;i++)data[offset+i]=chunk.charCodeAt(i);
   offset=result.nextOffset;
  }
  return data.buffer;
 }
 let decoder=null;
 async function validAudio(data){
  const v=new DataView(data);
  if(data.byteLength>=44&&v.getUint32(0)===0x52494646&&v.getUint32(8)===0x57415645&&v.getUint32(12)===0x666d7420&&v.getUint16(20,true)===1&&v.getUint16(34,true)===16){
   let i=12;
   while(i+8<=data.byteLength){
    const length=v.getUint32(i+4,true);
    if(length>data.byteLength-i-8)break;
    if(v.getUint32(i)===0x64617461&&length>0)return;
    i+=8+length+(length&1);
   }
  }
  decoder ||= new OfflineAudioContext(1,1,48000);
  const decoded=await decoder.decodeAudioData(data.slice(0));
  if(!decoded.length)throw Error("Пустая аудиозапись");
 }
 async function importVoices(progress=()=>{}){
  const list=await request("list");
  const descriptors=importPlan(list);
  let done=0;
  const results=await parallel(descriptors,async file=>{
   try{
    const data=await readFile(file);
    await validAudio(data);
    return {...file,item:{name:file.name,data,mime:file.mime}};
   }finally{progress(++done,descriptors.length)}
  });
  return {entries:results.filter(x=>x.ok).map(x=>x.value),errors:results.filter(x=>!x.ok).map(x=>x.error),skipped:(list.files||[]).length-descriptors.length};
 }
 globalThis.OTLVoiceLibrary={exportVoices,importVoices,titleKey};
})();
