(()=>{
 if(window.__otlAudioBridgeInstalled)return;
 window.__otlAudioBridgeInstalled=true;
 window.addEventListener("beforeunload",event=>{
  if(window.__otlAllowReload){event.stopImmediatePropagation();window.onbeforeunload=null}
 },true);
 const send=(type,data={})=>document.dispatchEvent(new CustomEvent("otl-audio",{detail:{type,...data}}));
 const pcs=new Set(), originals=new Map();
 let ctx,out,gain,source,remote,rec,armed=false,listening=false,epoch=0,volume=.65,recordingSession=null;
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
 async function prepare(){
  if(!ctx){ctx=new AudioContext();out=ctx.createMediaStreamDestination();gain=ctx.createGain();gain.gain.value=volume;gain.connect(ctx.destination)}
  await ctx.resume();
 }
 async function mute(){
  if(!armed||!out)return false;
  const senders=[...pcs].filter(p=>!["closed","failed"].includes(p.connectionState)).flatMap(p=>p.getSenders()).filter(s=>s.track?.kind==="audio");
  for(const s of senders){
   if(originals.has(s))continue;
   const track=s.track; originals.set(s,track);
   try{await s.replaceTrack(out.stream.getAudioTracks()[0]);if(!armed){await s.replaceTrack(track);originals.delete(s)}}catch(e){originals.delete(s);throw e}
  }
  return senders.length>0;
 }
 function stopSound(){if(source){try{source.stop()}catch{}source.disconnect();source=null}}
 function stopListening(abort=false){listening=false;if(rec){const r=rec;rec=null;try{abort?r.abort():r.stop()}catch{}}}
 async function restore(){
  armed=false;epoch++;stopSound();stopListening(true);
  for(const [sender,track] of originals){try{await sender.replaceTrack(track)}catch{}}
  originals.clear();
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
    case "finish":stopSound();stopListening();break;
    case "play":{const token=epoch;await prepare();const b=await ctx.decodeAudioData(d.data.slice(0));if(!armed||token!==epoch)return;if(!await mute())throw Error("Исходящий WebRTC-канал не найден");if(!armed||token!==epoch)return;stopSound();source=ctx.createBufferSource();source.buffer=b;source.connect(out);source.connect(gain);source.start();send("playing");break}
    case "preview":{await prepare();const b=await ctx.decodeAudioData(d.data.slice(0));const s=ctx.createBufferSource();s.buffer=b;s.connect(gain);s.start();break}
   }
  }catch(e){send("error",{message:e.message})}
 });
 setInterval(()=>{if(armed)mute().catch(e=>send("error",{message:e.message}));if(listening)recognize();if(recordingSession)refreshCallRecording()},250);
})();
