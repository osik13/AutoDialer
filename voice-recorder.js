(()=>{
 if(globalThis.OTLVoiceRecorder)return;
 function create(log){
  let active=null,control=Promise.resolve();
  async function send(session,action,fields={}){
   const response=await chrome.runtime.sendMessage({type:"voice-capture",id:session.id,action,...fields});
   if(!response?.ok)throw Error(response?.error||"Локальный микрофон недоступен");
   return response;
  }
  function queue(task){
   const result=control.then(task);
   control=result.catch(()=>{});
   return result;
  }
  function finish(session,data,message){
   if(session.finished)return;
   session.finished=true;
   if(active===session)active=null;
   session.onFinish(data,data?"audio/wav":null,message);
  }
  async function start(index,onStarted,onFinish){
   if(active)return;
   const session={id:crypto.randomUUID(),index,onFinish,requested:performance.now(),finished:false};
   active=session;log("voice_capture_requested",String(index));
   session.ready=queue(()=>send(session,"start"));
   try{
    const response=await session.ready;
    session.startedAt=performance.now();
    log("voice_capture_started",String(index)+"; native=true; wait_ms="+Math.round(session.startedAt-session.requested)+"; rate="+response.sampleRate);
    onStarted();
   }catch(error){finish(session,null,"Микрофон Windows: "+error.message)}
  }
  function stop(){
   if(!active)return;
   const session=active;active=null;
   log("voice_stop_requested",String(session.index)+"; elapsed_ms="+Math.round(performance.now()-session.requested));
   queue(async()=>{await session.ready;return send(session,"stop")}).then(async result=>{
    log("voice_capture_ready",String(session.index)+"; duration_ms="+Math.round(result.durationMs)+"; bytes="+result.bytes+"; peak="+Number(result.peak).toFixed(5));
    if(!result.bytes||result.peak<0.000001)throw Error("Микрофон Windows не передал звук. Попробуй ещё раз.");
    const bytes=new Uint8Array(result.bytes);
    let offset=0;
    while(offset<bytes.length){
     const chunk=await send(session,"read",{offset});
     const data=atob(chunk.data);
     if(!data.length||offset+data.length!==chunk.nextOffset||chunk.nextOffset>bytes.length)throw Error("Неполные аудиоданные");
     for(let i=0;i<data.length;i++)bytes[offset+i]=data.charCodeAt(i);
     offset=chunk.nextOffset;
    }
    finish(session,bytes.buffer,"");
   }).catch(error=>finish(session,null,error.message)).finally(()=>send(session,"discard").catch(()=>{}));
  }
  return {start,stop,release:stop};
 }
 globalThis.OTLVoiceRecorder={create};
})();
