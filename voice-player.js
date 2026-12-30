(()=>{
 if(globalThis.OTLVoicePlayer)return;
 function create(){
  let current=null,decoder=null;
  async function send(session,action,fields={}){
   const response=await chrome.runtime.sendMessage({type:"voice-preview",id:session?.id,action,...fields});
   if(!response?.ok)throw Error(response?.error||"Аудиовыход Windows недоступен");
   return response;
  }
  async function wavData(data){
   const head=new DataView(data);
   if(data.byteLength>=44&&head.getUint32(0)===0x52494646&&head.getUint32(8)===0x57415645&&head.getUint32(12)===0x666d7420&&head.getUint16(20,true)===1&&head.getUint16(34,true)===16)return data;
   decoder ||= new OfflineAudioContext(1,1,48000);
   const audio=await decoder.decodeAudioData(data.slice(0));
   const channels=audio.numberOfChannels,count=audio.length*channels;
   const wav=new ArrayBuffer(44+count*2),view=new DataView(wav);
   const tag=(i,text)=>{for(let n=0;n<text.length;n++)view.setUint8(i+n,text.charCodeAt(n))};
   tag(0,"RIFF");view.setUint32(4,36+count*2,true);tag(8,"WAVE");tag(12,"fmt ");
   view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,channels,true);
   view.setUint32(24,audio.sampleRate,true);view.setUint32(28,audio.sampleRate*channels*2,true);
   view.setUint16(32,channels*2,true);view.setUint16(34,16,true);tag(36,"data");view.setUint32(40,count*2,true);
   const buffers=Array.from({length:channels},(_,i)=>audio.getChannelData(i));
   let offset=44;
   for(let i=0;i<audio.length;i++)for(const samples of buffers){
    const sample=Math.max(-1,Math.min(1,samples[i]));view.setInt16(offset,sample*(sample<0?32768:32767),true);offset+=2;
   }
   return wav;
  }
  function stop(){
   if(!current)return;
   const session=current;current=null;
   send(session,"stop").catch(()=>{});
  }
  function changeVolume(value){if(current)send(current,"volume",{volume:value}).catch(()=>{})}
  async function play(data,volume,onStarted,onFinish){
   stop();
   const session={id:crypto.randomUUID(),requested:performance.now()};current=session;
   try{
    let wav;
    try{wav=await wavData(data)}catch(error){if(current===session){current=null;onFinish(error.message,true)}return}
    if(current!==session)return;
    const bytes=new Uint8Array(wav);
    await send(session,"begin");
    for(let offset=0;offset<bytes.length;offset+=180000){
     if(current!==session)return;
     const chunk=bytes.subarray(offset,offset+180000);let binary="";
     for(let i=0;i<chunk.length;i+=8192)binary+=String.fromCharCode(...chunk.subarray(i,i+8192));
     await send(session,"chunk",{data:btoa(binary)});
    }
    if(current!==session)return;
    await send(session,"play",{volume});
    let started=false;
    while(current===session){
     const result=await send(session,"status");
     if(current!==session)return;
     if(result.state==="playing"&&!started){started=true;onStarted(result.durationMs,Math.round(performance.now()-session.requested))}
     if(result.state==="ended"||result.state==="stopped"){
      current=null;onFinish("",false);return;
     }
     if(result.state==="error")throw Error(result.error||"Ошибка воспроизведения Windows");
     await new Promise(resolve=>setTimeout(resolve,started?150:60));
    }
   }catch(error){if(current===session){current=null;onFinish(error.message,false)}}
   finally{if(current!==session)send(session,"stop").catch(()=>{})}
  }
  return {play,stop,changeVolume};
 }
 globalThis.OTLVoicePlayer={create};
})();
