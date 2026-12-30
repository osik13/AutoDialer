(()=>{
 if(window.__otlAudioBridgeInstalled)return;
 window.__otlAudioBridgeInstalled=true;
 window.addEventListener("beforeunload",event=>{
  if(window.__otlAllowReload){event.stopImmediatePropagation();window.onbeforeunload=null}
 },true);
 const send=(type,data={})=>document.dispatchEvent(new CustomEvent("otl-audio",{detail:{type,...data}}));
 const pcs=new Set(), originals=new Map();
 let ctx,out,gain,source,remote,rec,armed=false,listening=false,epoch=0,volume=.65,recordingSession=null,manualPlayback=false,playbackEpoch=0,mutePromise=null,restorePromise=null;
 const Native=window.RTCPeerConnection;
 if(Native){
  const Wrapped=new Proxy(Native,{construct(target,args,newTarget){
   const pc=Reflect.construct(target,args,newTarget);pcs.add(pc);
   pc.addEventListener("track",e=>{if(e.track.kind==="audio"){remote=e.track;recognize()}});
   pc.addEventListener("connectionstatechange",()=>{if(["closed","failed"].includes(pc.connectionState))pcs.delete(pc)});
   return pc;
  }});
  window.RTCPeerConnection=Wrapped;
  if(window.webkitRTCPeerConnection===Native)window.webkitRTCPeerConnection=Wrapped;
 }
 const voiceBuffers=new Map();
 function ensureContext(){if(!ctx||ctx.state==="closed"){ctx=new AudioContext({sinkId:{type:"none"}});out=ctx.createMediaStreamDestination();gain=ctx.createGain();gain.gain.value=volume;gain.connect(ctx.destination)}}
 async function prepare(){ensureContext();await ctx.resume()}
 function activatePlayback(){
  ensureContext();
  ctx.resume().catch(error=>send("error",{message:error.message}));
 }
 function voiceBuffer(d){
  ensureContext();
  const key=d.voiceKey;
  if(key!==undefined&&voiceBuffers.has(key))return voiceBuffers.get(key);
  const decoded=ctx.decodeAudioData(d.data.slice(0));
  if(key!==undefined){voiceBuffers.set(key,decoded);decoded.catch(()=>{if(voiceBuffers.get(key)===decoded)voiceBuffers.delete(key)})}
  return decoded;
 }
 const routingEnabled=()=>armed||manualPlayback;
 function mute(){
  if(!routingEnabled()||!out)return Promise.resolve(false);
  if(restorePromise)return restorePromise.then(()=>mute());
  if(mutePromise)return mutePromise;
  mutePromise=(async()=>{
   const outputTrack=out.stream.getAudioTracks()[0];
   const senders=[...pcs].filter(p=>!["closed","failed"].includes(p.connectionState)).flatMap(p=>p.getSenders()).filter(s=>s.track?.kind==="audio"&&s.track.readyState==="live");
   for(const sender of senders){
    if(!routingEnabled())break;
    if(sender.track===outputTrack)continue;
    const track=sender.track;originals.set(sender,track);
    try{
     await sender.replaceTrack(outputTrack);
     if(!routingEnabled()){await sender.replaceTrack(track);originals.delete(sender)}
    }catch(error){originals.delete(sender);throw error}
   }
   return routingEnabled()&&senders.some(sender=>sender.track===outputTrack);
  })().finally(()=>{mutePromise=null});
  return mutePromise;
 }
 function restoreSenders(){
  if(restorePromise)return restorePromise;
  restorePromise=(async()=>{
   if(mutePromise)await mutePromise.catch(()=>{});
   for(const [sender,track] of originals){
    if(routingEnabled())break;
    try{await sender.replaceTrack(track);originals.delete(sender)}catch{}
   }
  })().finally(()=>{restorePromise=null});
  return restorePromise;
 }
 function stopSound(){if(source){try{source.stop()}catch{}source.disconnect();source=null}}
 function endManualPlayback(){if(manualPlayback){manualPlayback=false;if(!armed)restoreSenders().catch(()=>{})}}
 function cancelPlayback(){playbackEpoch++;stopSound();endManualPlayback()}
 function stopListening(abort=false){listening=false;if(rec){const r=rec;rec=null;try{abort?r.abort():r.stop()}catch{}}}
 async function restore(){
  armed=false;epoch++;cancelPlayback();stopListening(true);await restoreSenders();
 }
 function recognize(){
  if(!listening||rec)return;
  const track=[...pcs].flatMap(p=>p.getReceivers()).map(r=>r.track).find(t=>t?.kind==="audio"&&t.readyState==="live"&&!t.muted)||remote;
  if(!track||track.readyState!=="live")return;
  const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Speech){listening=false;send("speech-error",{message:"Распознавание недоступно"});return}
  const r=new Speech(),current=epoch;rec=r;r.lang="ru-RU";r.continuous=true;r.interimResults=true;
  r.onresult=e=>{if(current!==epoch)return;for(let i=e.resultIndex;i<e.results.length;i++)send("speech",{text:e.results[i][0].transcript,final:e.results[i].isFinal})};
  r.onerror=e=>{if(current!==epoch)return;if(!["aborted","no-speech"].includes(e.error)){listening=false;send("speech-error",{message:"Распознавание: "+e.error})}};
  r.onend=()=>{if(rec===r)rec=null;if(listening&&current===epoch)setTimeout(recognize,350)};
  try{r.start(track)}catch(e){rec=null;listening=false;send("speech-error",{message:e.message})}
 }
 function refreshCallRecording(){
  const session=recordingSession;if(!session?.destination)return;
  const connected=[...pcs].filter(pc=>!["closed","failed","disconnected"].includes(pc.connectionState));
  const outgoing=connected.flatMap(pc=>pc.getSenders()).map(sender=>sender.track).filter(track=>track?.kind==="audio"&&track.readyState==="live");
  const incoming=connected.flatMap(pc=>pc.getReceivers()).map(receiver=>receiver.track).filter(track=>track?.kind==="audio"&&track.readyState==="live");
  const tracks=new Set([...outgoing,...incoming]);
  for(const [track,node] of session.nodes){if(!tracks.has(track)){node.disconnect();session.nodes.delete(track)}}
  for(const track of tracks){
   if(session.nodes.has(track))continue;
   try{const node=ctx.createMediaStreamSource(new MediaStream([track]));node.connect(session.destination);session.nodes.set(track,node);session.hadAudio=true}catch(error){send("call-recording-error",{id:session.id,message:error.message})}
  }
  const signature=outgoing.length+"/"+incoming.length;
  if(signature!==session.signature){session.signature=signature;send("recording-tracks",{outgoing:outgoing.length,incoming:incoming.length})}
 }
 async function startCallRecording(id){
  if(recordingSession)stopCallRecording(recordingSession.id);
  const session={id,nodes:new Map(),chunks:[],hadAudio:false,signature:null,stopRequested:false};recordingSession=session;
  try{
   await prepare();if(recordingSession!==session||session.stopRequested)return;
   session.destination=ctx.createMediaStreamDestination();
   const mime="audio/webm;codecs=opus";
   const recorder=MediaRecorder.isTypeSupported(mime)?new MediaRecorder(session.destination.stream,{mimeType:mime}):new MediaRecorder(session.destination.stream);
   session.recorder=recorder;
   recorder.ondataavailable=event=>{if(event.data.size)session.chunks.push(event.data)};
   recorder.onerror=()=>send("call-recording-error",{id,message:"Ошибка MediaRecorder"});
   recorder.onstop=async()=>{
    for(const node of session.nodes.values())node.disconnect();session.nodes.clear();
    session.destination.stream.getTracks().forEach(track=>track.stop());
    if(recordingSession===session)recordingSession=null;
    if(!session.hadAudio){send("call-recording-error",{id,message:"Аудиоканалы звонка не обнаружены"});return}
    try{const data=await new Blob(session.chunks,{type:recorder.mimeType}).arrayBuffer();send("call-recorded",{id,data})}catch(error){send("call-recording-error",{id,message:error.message})}
   };
   refreshCallRecording();recorder.start(1000);
  }catch(error){if(recordingSession===session)recordingSession=null;send("call-recording-error",{id,message:error.message})}
 }
 function stopCallRecording(id){
  const session=recordingSession;if(!session||session.id!==id)return;
  session.stopRequested=true;
  if(session.recorder?.state==="recording")session.recorder.stop();
  else{recordingSession=null;send("call-recording-error",{id,message:"Запись не успела начаться"})}
 }
 document.addEventListener("otl-command",async e=>{
  const d=e.detail;if(!d)return;
  try{
   switch(d.type){
    case "arm":{const token=epoch;await prepare();if(token!==epoch)return;armed=true;await mute();if(token===epoch)send("armed");break;}
    case "disarm":await restore();send("restored");break;
    case "allow-reload":window.__otlAllowReload=true;window.onbeforeunload=null;break;
    case "volume":volume=d.value;if(gain)gain.gain.value=volume;break;
    case "listen":listening=true;recognize();break;
    case "call-record-start":await startCallRecording(d.id);break;
    case "call-record-stop":stopCallRecording(d.id);break;
    case "finish":cancelPlayback();stopListening();break;
    case "stop-playback":cancelPlayback();break;
    case "invalidate-voice":voiceBuffers.delete(d.voiceKey);break;
    case "play":
    case "play-phrase":{
     const manual=d.type==="play-phrase";
     if(!manual&&manualPlayback)break;
     if(manual)manualPlayback=true;
     const token=epoch,playback=++playbackEpoch;
     const active=()=>token===epoch&&playback===playbackEpoch&&(manual?manualPlayback:armed&&!manualPlayback);
     try{
      stopSound();activatePlayback();
      let buffer;
      try{buffer=await voiceBuffer(d)}catch(error){
       if(!active())return;
       if(manual)endManualPlayback();
       if(d.voiceKey!==undefined)send("voice-invalid",{key:d.voiceKey,id:d.phraseId,message:error.message});
       if(!manual)throw error;
       break;
      }
      if(!active())return;
      let senderReady=await mute();
      for(let attempt=0;manual&&!senderReady&&attempt<10&&active();attempt++){
       await new Promise(resolve=>setTimeout(resolve,100));senderReady=await mute();
      }
      if(!active())return;
      if(!senderReady)throw Error("Исходящий WebRTC-канал не найден");
      stopSound();refreshCallRecording();
      source=ctx.createBufferSource();const playingSource=source;
      source.buffer=buffer;source.connect(out);source.connect(gain);
      source.onended=()=>{
       if(source!==playingSource||!active())return;
       source.disconnect();source=null;
       if(manual){endManualPlayback();send("phrase-ended",{id:d.phraseId})}
      };
      source.start();send("playing");send("voice-playback-started",{key:d.voiceKey,duration:buffer.duration,state:ctx.state});break;
     }catch(error){
      if(!active())return;
      if(manual){endManualPlayback();send("phrase-error",{id:d.phraseId,message:error.message});break}
      throw error;
     }
    }

   }
  }catch(e){send("error",{message:e.message})}
 });
 setInterval(()=>{if(routingEnabled())mute().catch(e=>send("error",{message:e.message}));if(listening)recognize();if(recordingSession)refreshCallRecording()},250);
})();
