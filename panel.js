(async()=>{
 if(!location.pathname.startsWith("/work"))return;
 if(document.getElementById("otl-helper"))return;
 const TARGET=22, MIN=5000, ROBOT=6000, STUCK=4000, RING_LIMIT=50000;
 const host=document.createElement("div"); host.id="otl-helper"; document.body.append(host);
 const shadow=host.attachShadow({mode:"open"});
 shadow.innerHTML='<style>:host{position:fixed;right:14px;bottom:14px;z-index:2147483647;font:13px Arial;color:#252525}section{width:274px;background:white;border:1px solid #dcd9d4;border-radius:8px;box-shadow:0 6px 24px #0002;overflow:hidden}header{background:#171717;color:white;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;cursor:grab;touch-action:none;user-select:none}header.dragging{cursor:grabbing}header button{cursor:pointer}section{max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto}main{padding:10px}button{cursor:pointer;border:1px solid #d8d8d8;border-radius:5px;background:#fff;padding:6px;color:#242424}#mic{width:100%;background:#ff701e;color:white;font-weight:bold;border:0;padding:10px}#mic.on{background:#dc3545}#count{font-size:23px;font-weight:bold}#countRow{display:flex;align-items:center;gap:6px}#editCount{margin-left:auto;font-size:12px;padding:4px 8px}#countEditor{margin:7px 0;display:flex;gap:5px;align-items:center}#countEditor[hidden],#startEditor[hidden]{display:none}#startRow{display:flex;align-items:center;justify-content:space-between;margin-bottom:5px}#editStart{font-size:12px;padding:4px 8px}#startEditor{display:flex;gap:4px;align-items:center;margin-bottom:7px}#startEditor input{min-width:0;width:98px;font-size:12px}#startEditor button{font-size:11px;padding:4px}#countEditor input{min-width:0;width:67px;border:1px solid #d8d8d8;border-radius:4px;padding:5px}#countEditor button{font-size:11px;padding:5px}#status{margin:8px 0;color:#606973;min-height:17px}progress{width:100%;accent-color:#ff701e}details{margin-top:8px;border-top:1px solid #eee;padding-top:7px}summary{cursor:pointer}label{display:block;margin:7px 0;font-size:12px}.row{display:flex;gap:6px;align-items:center;margin:5px 0}.row input{width:110px;font-size:10px}.recording{background:#dc3545;color:white;border-color:#dc3545}.saved-voice{color:#247a3b;flex-shrink:0}.muted{color:#69727b;font-size:11px}#history{max-height:150px;overflow:auto}#history div{padding:5px 0;border-bottom:1px solid #eee}#alert{color:#a73524;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}#transcript{max-height:75px;overflow:auto;overflow-wrap:anywhere}</style><section><header><b>☎ OTL Помощник</b><button id="collapse" title="Свернуть">−</button></header><main><div id="countRow"><span id="count">0 / 22</span><span class="muted">за час</span><button id="editCount" title="Изменить количество засчитанных звонков">✎</button></div><form id="countEditor" hidden><input id="countInput" type="number" min="0" max="999" step="1" aria-label="Количество звонков" required><button type="submit">Сохранить</button><button type="button" id="cancelCount">Отмена</button></form><progress id="progress" max="22" value="0"></progress><p id="status">Ручной режим</p><div id="startRow"><span id="startTime" class="muted">Старт: —</span><button id="editStart" title="Изменить время старта">✎</button></div><form id="startEditor" hidden><input id="startInput" type="time" step="1" required aria-label="Время старта"><button type="submit">Сохранить</button><button type="button" id="cancelStart">Отмена</button></form><div id="hourCountdown" class="muted" style="margin-bottom:9px"></div><button id="mic">▶ Начать автономную работу</button><div id="alert"></div><details><summary>Голосовые записи</summary><div id="voices"></div><label>Громкость в наушниках <input id="volume" type="range" min="0" max="100" value="65"></label><p class="muted">Распознавание: аудио собеседника может обрабатываться сервисом Chrome.</p></details><details><summary>Последние звонки</summary><div id="history"></div></details><details><summary>Распознанная речь</summary><div id="transcript" class="muted"></div></details><details><summary>Записи разговоров</summary><div id="callRecordingStatus" class="muted">Засчитанные разговоры сохраняются в папку «записи» до следующего календарного дня.</div></details><details><summary>Журнал событий</summary><div id="logState" class="muted">Логи записываются при работе</div><button id="exportLog">Скачать журнал</button></details></main></section>';
 const $=id=>shadow.getElementById(id);
 host.addEventListener("otl-show",()=>{const main=shadow.querySelector("main");main.hidden=false;$("collapse").textContent="−";host.style.display="";chrome.storage.local.set({panelCollapsed:false});});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 const command=(type,data={})=>document.dispatchEvent(new CustomEvent("otl-command",{detail:{type,...data}}));
 let invalidating=false;
 function recoverContext(error){
  if(invalidating)return;
  if(error&&!/extension context invalidated/i.test(String(error.message||error)))return;
  invalidating=true;command("allow-reload");command("disarm");location.reload();
 }
 function contextActive(){
  try{if(chrome.runtime?.id)return true}catch{}
  recoverContext();return false;
 }
 const log=(event,detail="")=>{
  if(!contextActive())return;
  try{chrome.runtime.sendMessage({type:"log",event,detail:String(detail).slice(0,400)}).catch(recoverContext)}catch(error){recoverContext(error)}
 };
 const recordingJobs=new Map();
 const MODE_KEY="otl-autodialer-mode";
 function saveMode(enabled){try{sessionStorage.setItem(MODE_KEY,enabled?"auto":"manual")}catch{}}
 function savedAuto(){try{return sessionStorage.getItem(MODE_KEY)==="auto"}catch{return false}}
 const store=await chrome.storage.local.get({history:[],volume:65,panelPosition:null,panelCollapsed:false,countAdjustment:null,lastStartAt:null,startMarkerHour:null});
 $("exportLog").onclick=async()=>{const result=await chrome.storage.local.get({debugLog:[]});const link=document.createElement("a");const url=URL.createObjectURL(new Blob([result.debugLog.join("\r\n")],{type:"text/plain;charset=utf-8"}));link.href=url;link.download="логи.txt";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
 async function updateLogState(){try{const {logFileState}=await chrome.storage.local.get({logFileState:"Ожидание подключения"});$("logState").textContent=logFileState}catch(error){recoverContext(error)}}
 updateLogState();setInterval(updateLogState,4000);
 let recording=null, microphonePending=false;
 let history=store.history, auto=false, pending=false, call=null, finishing=null, busy=false, actionAt=0, dialAt=0, error="", lastVoice=-1, armed=false, lastPhase=null, lastStartAt=store.lastStartAt, startMarkerHour=store.startMarkerHour, numberRequestAt=0, numberWaitAt=0, waitingForNumber=false;
 log("panel_loaded","version="+chrome.runtime.getManifest().version);
 const hour=t=>{const d=new Date(t);d.setMinutes(0,0,0);return d.getTime()};
 function setStartTime(time){lastStartAt=time;startMarkerHour=hour(Date.now());chrome.storage.local.set({lastStartAt,startMarkerHour});render()}
 $("editStart").onclick=()=>{
  const d=new Date(lastStartAt||Date.now());$("startInput").value=[d.getHours(),d.getMinutes(),d.getSeconds()].map(v=>String(v).padStart(2,"0")).join(":");$("startEditor").hidden=false;$("startInput").focus();
 };
 $("cancelStart").onclick=()=>{$("startEditor").hidden=true};
 $("startEditor").onsubmit=e=>{
  e.preventDefault();const [h,m,seconds=0]=$("startInput").value.split(":").map(Number);if(!Number.isInteger(h)||!Number.isInteger(m))return;
  const d=new Date();d.setHours(h,m,seconds,0);setStartTime(d.getTime());$("startEditor").hidden=true;log("start_time_corrected",d.toLocaleTimeString("ru-RU"));
 };
 let countAdjustment=store.countAdjustment, editingHour=null;
 const baseCount=(time=Date.now())=>history.filter(x=>x.counted&&hour(x.end)===hour(time)).length;
 const count=()=>Math.max(0,baseCount()+(countAdjustment?.hour===hour(Date.now())?countAdjustment.offset:0));
 $("editCount").onclick=()=>{
  editingHour=hour(Date.now());$("countInput").value=count();$("countEditor").hidden=false;$("countInput").focus();$("countInput").select();
 };
 $("cancelCount").onclick=()=>{$("countEditor").hidden=true;editingHour=null};
 $("countEditor").onsubmit=async e=>{
  e.preventDefault();
  const value=$("countInput").valueAsNumber;
  if(!Number.isInteger(value)||value<0||value>999)return;
  const currentHour=hour(Date.now());
  if(editingHour!==currentHour){$("countInput").value=count();editingHour=currentHour;return}
  countAdjustment={hour:currentHour,offset:value-baseCount()};
  $("countEditor").hidden=true;editingHour=null;render();
  await chrome.storage.local.set({countAdjustment});
 };
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open("otl-audio-helper",1);r.onupgradeneeded=()=>r.result.createObjectStore("voices");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
 const files=await Promise.all([0,1,2].map(i=>new Promise(resolve=>{const r=db.transaction("voices").objectStore("voices").get(i);r.onsuccess=()=>resolve(r.result);r.onerror=()=>resolve(null)})));
 async function saveVoice(index, data, name){
  const item={name,data};
  const tx=db.transaction("voices","readwrite");
  tx.objectStore("voices").put(item,index);
  await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
  files[index]=item;
 }
 for(let i=0;i<3;i++){
  const row=document.createElement("div");row.className="row";
  const label=document.createElement("span");label.className="saved-voice";
  const input=document.createElement("input");input.type="file";input.accept="audio/*";input.title="Загрузить готовую запись";
  const recordButton=document.createElement("button");recordButton.textContent="●";recordButton.title="Записать с микрофона";
  const preview=document.createElement("button");preview.textContent="▶";
  const refresh=()=>{label.textContent=(i+1)+(files[i]?" ✓":"");preview.title=files[i]?.name||"Нет записи";preview.disabled=!files[i]};
  input.onchange=async()=>{
   if(!input.files[0])return;
   if(auto||pending||recording||microphonePending){error="Останови авторежим или запись перед заменой аудио.";render();return}
   try{const file=input.files[0];await saveVoice(i,await file.arrayBuffer(),file.name);error="";refresh();render()}
   catch(e){error="Не удалось сохранить запись: "+e.message;render()}
  };
  recordButton.onclick=async()=>{
   if(recording?.index===i){if(recording.recorder.state==="recording")recording.recorder.stop();return}
   if(auto||pending||call||finishing||recording||microphonePending){error="Запись доступна между звонками в ручном режиме.";render();return}
   microphonePending=true;let stream;
   try{
    stream=await navigator.mediaDevices.getUserMedia({audio:true});
    if(auto||pending||call||finishing)throw Error("Звонок уже начался");
    const recorder=new MediaRecorder(stream);const chunks=[];
    recording={index:i,recorder};
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder.onstop=async()=>{
     stream.getTracks().forEach(track=>track.stop());
     try{
      const blob=new Blob(chunks,{type:recorder.mimeType});
      if(!blob.size)throw Error("Пустая запись");
      await saveVoice(i,await blob.arrayBuffer(),"Запись "+(i+1));error="";refresh();
     }catch(e){error="Не удалось сохранить запись: "+e.message}
     finally{recording=null;recordButton.textContent="●";recordButton.classList.remove("recording");render()}
    };
    recorder.onerror=()=>{stream.getTracks().forEach(track=>track.stop());recording=null;recordButton.textContent="●";recordButton.classList.remove("recording");error="Ошибка записи с микрофона";render()};
    recorder.start();recordButton.textContent="■";recordButton.classList.add("recording");error="Идёт запись "+(i+1)+". Нажми ■, чтобы сохранить.";render();
   }catch(e){stream?.getTracks().forEach(track=>track.stop());recording=null;error="Микрофон: "+e.message;render()}
   finally{microphonePending=false}
  };
  preview.onclick=()=>{if(files[i]&&!recording&&!microphonePending)command("preview",{data:files[i].data})};
  refresh();row.append(label,recordButton,preview,input);$("voices").append(row);
 }
 $("volume").value=store.volume;command("volume",{value:store.volume/100});
 $("volume").oninput=()=>{const v=Number($("volume").value);command("volume",{value:v/100});chrome.storage.local.set({volume:v})};
 const header=shadow.querySelector("header"), main=shadow.querySelector("main");
 let drag=null, position=store.panelPosition;
 function movePanel(x,y){
  const rect=host.getBoundingClientRect();
  const left=Math.round(Math.max(8,Math.min(x,window.innerWidth-rect.width-8)));
  const top=Math.round(Math.max(8,Math.min(y,window.innerHeight-rect.height-8)));
  host.style.left=left+"px";host.style.top=top+"px";host.style.right="auto";host.style.bottom="auto";
  position={left,top};
 }
 function keepVisible(){if(position)movePanel(position.left,position.top)}
 function persistPosition(){if(position)chrome.storage.local.set({panelPosition:position})}
 function setCollapsed(value){main.hidden=value;$("collapse").textContent=value?"+":"−";keepVisible()}
 setCollapsed(store.panelCollapsed);
 if(position)keepVisible();
 header.addEventListener("pointerdown",e=>{
  if(e.button!==0||e.target.closest("button"))return;
  const rect=host.getBoundingClientRect();
  drag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};
  header.setPointerCapture(e.pointerId);header.classList.add("dragging");e.preventDefault();
 });
 header.addEventListener("pointermove",e=>{
  if(drag?.id===e.pointerId)movePanel(e.clientX-drag.x,e.clientY-drag.y);
 });
 function endDrag(e){if(drag?.id!==e.pointerId)return;drag=null;header.classList.remove("dragging");persistPosition()}
 header.addEventListener("pointerup",endDrag);header.addEventListener("pointercancel",endDrag);header.addEventListener("lostpointercapture",endDrag);
 $("collapse").onclick=()=>{setCollapsed(!main.hidden);chrome.storage.local.set({panelCollapsed:main.hidden});persistPosition()};
 window.addEventListener("resize",()=>{keepVisible();persistPosition()});
 new ResizeObserver(keepVisible).observe(shadow.querySelector("section"));
 function render(){
  const n=count();$("count").textContent=n+" / "+TARGET;$("progress").value=n;
  $("mic").classList.toggle("on",auto||pending);$("mic").textContent=auto||pending?"■ Остановить автономную работу":"▶ Начать автономную работу";
  $("status").textContent=recording?"Запись с микрофона":error?"Требуется внимание":pending?"Подключаю авторежим":auto?(n>=TARGET&&!call?"Пауза до следующего часа":(call?.phase||(waitingForNumber?"Получение номера…":"Ожидание номера"))):("Ручной режим"+(call?.phase?" · "+call.phase:""));
  $("alert").textContent=error;
  $("startTime").textContent="Старт: "+(lastStartAt?new Date(lastStartAt).toLocaleTimeString("ru-RU"):"—");
  const untilHour=Math.max(0,Math.ceil((hour(Date.now())+3600000-Date.now())/1000));
  $("hourCountdown").textContent="До следующего часа: "+String(Math.floor(untilHour/60)).padStart(2,"0")+":"+String(untilHour%60).padStart(2,"0");
  $("transcript").textContent=call?.text||finishing?.text||call?.interim||"Ожидание речи";
  $("history").replaceChildren(...history.slice(-12).reverse().map(x=>{const d=document.createElement("div");d.textContent=new Date(x.end).toLocaleTimeString("ru-RU")+" · "+x.seconds+" сек · "+x.status+(x.counted?" ✓":"");return d}));
 }
 function stop(reason="",preserveMode=false){if(!preserveMode)saveMode(false);log(preserveMode?"auto_paused_for_reload":"auto_stop",reason||"manual stop");auto=false;pending=false;armed=false;waitingForNumber=false;numberRequestAt=0;numberWaitAt=0;command("disarm");if(call)call.manual=true;if(finishing)finishing.manual=true;error=reason;if(reason)chrome.runtime.sendMessage({type:"notify",message:reason}).catch(()=>{});render()}
 $("mic").onclick=()=>{
  if(auto||pending){stop();return}
  if(recording||microphonePending){error="Сначала закончи запись.";log("start_blocked","recording");render();return}
  if(files.some(f=>!f)){const missing=files.filter(f=>!f).length;error=missing===3?"Голосовых записей нет. Добавь три записи перед запуском.":"Не хватает записей: "+missing+". Добавь их перед запуском.";shadow.querySelector("details").open=true;log("start_blocked","missing voices="+missing);render();return}
  error="";pending=true;saveMode(true);
  log("start_requested","phase="+(call?.phase||"none")+"; finishing="+Boolean(finishing)+"; count="+count());
  command("arm");render();
 };
 function visible(el){return el.getClientRects().length>0&&getComputedStyle(el).visibility!=="hidden"}
 function elements(){return [...document.querySelectorAll("button,a,[role=button],label,input[type=button],span,div")].filter(visible)}
 function clean(t){return (t||"").replace(/\s+/g," ").trim().replace(/^[\p{Emoji_Presentation}\u2600-\u27ff\ufe0f\s]+/u,"")}
 function exact(name){const list=elements().filter(el=>clean(el.innerText||el.value)===name);return list.find(el=>el.matches("button,a,[role=button],label,input"))||list.find(el=>!Array.from(el.children).some(c=>clean(c.innerText)===name))}
 function click(el){if(!el||el.disabled||el.getAttribute("aria-disabled")==="true")return false;el.click();return true}
 function dialerVisible(){
  return elements().some(el=>/^Звонилка(?:\s+[●•·]?\s*(?:онлайн|офлайн|звоним))?$/i.test(clean(el.innerText)));
 }
 function dialerToggle(){
  const candidates=elements().filter(el=>{
   const title=clean(el.innerText||el.value).replace(/^[●•·\s]+/,"");
   const rect=el.getBoundingClientRect();
   return /^(?:Звоним|Онлайн)$/i.test(title)&&rect.top>=0&&rect.top<100&&rect.left>window.innerWidth/2&&rect.width<240&&rect.height<60;
  });
  return candidates.find(el=>el.matches("button,a,[role=button]"))||candidates.map(el=>el.closest("button,a,[role=button]")||el).find(visible);
 }
 let dialerOpened=false,dialerAttempt=0,dialerAttempts=0;
 function ensureDialer(){
  if(dialerVisible()){dialerOpened=true;return true}
  if(dialerOpened||dialerAttempts>=3||Date.now()-dialerAttempt<2200)return false;
  const toggle=dialerToggle();
  if(toggle){dialerAttempt=Date.now();dialerAttempts++;log("dialer_open_requested","attempt="+dialerAttempts);click(toggle)}
  return false;
 }
 function phaseLabels(){
  return [...document.querySelectorAll("div,span,p,small,strong,time")].filter(visible).map(el=>clean(el.innerText)).filter(text=>text.length>0&&text.length<55);
 }
 function scan(){
  const pattern=/^(Набираем|Гудки|Разговор)(?:[\s.:…·—-]*((?:\d{1,2}:)?\d{1,2}:\d{2}))?[\s.…]*$/i;
  const found=[];
  for(const label of phaseLabels()){
   const matched=label.match(pattern);if(!matched)continue;
   const phase=matched[1][0].toUpperCase()+matched[1].slice(1).toLowerCase();
   const elapsed=matched[2]?matched[2].split(":").reduce((seconds,part)=>seconds*60+Number(part),0)*1000:0;
   found.push({phase,elapsed,label});
  }
  for(const phase of ["Разговор","Гудки","Набираем"]){
   const matches=found.filter(item=>item.phase===phase).sort((a,b)=>b.elapsed-a.elapsed);
   if(matches.length)return matches[0];
  }
  return null;
 }
 function classify(raw){
  const t=raw.toLowerCase().replace(/ё/g,"е");
  for(const [name,re] of [
   ["ЧС",/не звоните|больше не звоните|удалите мой номер|черный список|прекратите звонить/],
   ["Автоответчик",/оставьте (?:голосовое )?сообщение|абонент (?:временно |сейчас )?недоступен|после (?:звукового )?сигнала|голосово[йе] помощник|голосовая почта|голосовой ассистент|абонент не может ответить|ответить на ваш звонок/],
   ["Уже купил",/уже (?:купил[аи]?|приобрел[аи]?|взял[аи]?)/],
   ["Передумал/отложил",/передумал[аи]?|отложил[аи]? покупку|покупку отложил|через (?:полгода|год|[456789] месяцев)/],
   ["Не интересно",/не интерес(?:но|ует|уют)|не рассматрива(?:ю|ем)|не планиру(?:ю|ем) покупать|не нужна квартира|не актуально|неактуально/]
  ])if(re.test(t))return name;
  return null;
 }
 document.addEventListener("otl-audio",e=>{
  const d=e.detail;if(!d)return;
  if(d.type==="armed"&&pending){
   armed=true;auto=true;pending=false;saveMode(true);error="";actionAt=Date.now();numberRequestAt=0;numberWaitAt=0;waitingForNumber=false;
   if(call){call.manual=false;call.audioStarted=false;log("takeover","phase="+call.phase)}
   if(startMarkerHour!==hour(Date.now())||!lastStartAt)setStartTime(Date.now());log("auto_started","phase="+(call?.phase||"none"));render();
  }
  if(d.type==="error"){log("audio_error",d.message);if(auto||pending)stop(d.message);else{error=d.message;render()}}
  if(d.type==="speech-error"&&auto){log("speech_error",d.message);error=d.message;if(call)call.speechError=true;chrome.runtime.sendMessage({type:"notify",message:error}).catch(()=>{})}
  if(d.type==="recording-tracks")log("recording_tracks","outgoing="+d.outgoing+"; incoming="+d.incoming);
  if(d.type==="call-recorded"){
   const job=recordingJobs.get(d.id);if(job){job.data=d.data;job.resolve(d.data)}
  }
  if(d.type==="call-recording-error"){
   log("recording_error",d.message);const job=recordingJobs.get(d.id);if(job){job.resolve(null)}
   $("callRecordingStatus").textContent="Ошибка записи: "+d.message;
  }
  const active=call||finishing;
  if(d.type==="playing")log("voice_playing");
  if(d.type==="speech"&&active&&!active.manual){if(d.final){active.text+=(active.text?" ":"")+d.text;active.interim=""}else active.interim=d.text;const result=classify(active.text+" "+active.interim);if(result&&result!==active.result){active.result=result;log("speech_classified",result)}render()}
 });
 function startCallRecording(item){
  const id=crypto.randomUUID();item.recordingId=id;
  let resolve;const promise=new Promise(r=>resolve=r);recordingJobs.set(id,{promise,resolve,data:null});
  command("call-record-start",{id});log("recording_started");
 }
 async function persistCallRecording(item,counted){
  const id=item.recordingId;if(!id)return;
  const job=recordingJobs.get(id);if(!job)return;
  if(!counted){recordingJobs.delete(id);log("recording_discarded","call below counting threshold");return}
  try{
   const data=await Promise.race([job.promise,sleep(10000).then(()=>null)]);
   if(!data||!data.byteLength)throw Error("Нет аудиоданных разговора");
   async function send(action,fields={}){
    const response=await chrome.runtime.sendMessage({type:"recording",action,id,...fields});
    if(!response?.ok)throw Error(response?.error||"Файл недоступен");
   }
   await send("begin",{startedAt:item.connected});
   const bytes=new Uint8Array(data), chunkSize=30000;
   for(let offset=0;offset<bytes.length;offset+=chunkSize){
    const chunk=bytes.subarray(offset,offset+chunkSize);let binary="";
    for(let i=0;i<chunk.length;i++)binary+=String.fromCharCode(chunk[i]);
    await send("chunk",{data:btoa(binary)});
   }
   await send("end");log("recording_saved");$("callRecordingStatus").textContent="Последний засчитанный звонок сохранён в папку «записи».";
  }catch(error){log("recording_save_error",error.message);$("callRecordingStatus").textContent="Не удалось сохранить запись: "+error.message;try{await chrome.runtime.sendMessage({type:"recording",action:"discard",id})}catch{}}
  finally{recordingJobs.delete(id)}
 }
 async function record(item,status){
  if(item.recorded)return;item.recorded=true;
  const seconds=item.connected?Math.max(0,Math.floor((item.end-item.connected)/1000)):0;
  log("call_recorded","status="+status+"; seconds="+seconds+"; counted="+(seconds>=5));history.push({end:item.end,seconds,status,counted:seconds>=5});history=history.filter(x=>x.end>Date.now()-7*86400000).slice(-2000);await chrome.storage.local.set({history});
  persistCallRecording(item,seconds>=5);
 }
 async function save(item){
  if(item.manual||!auto){await record(item,"Ручной звонок");return}
  const result=!item.connected?"Недозвон":(item.result||classify(item.text+" "+item.interim));
  if(!result||item.speechError&&item.connected&&!item.result){
   await record(item,"Требуется результат");stop("Выбери фактический результат звонка и сохрани номер вручную.");return
  }
  const status=exact(result), button=exact("Сохранить без следующего"), comment=[...document.querySelectorAll("textarea")].find(el=>visible(el)&&(/что сказал клиент/i.test(el.placeholder)||/что сказал клиент/i.test(el.getAttribute("aria-label")||"")))||[...document.querySelectorAll("textarea")].find(visible);
  if(!status||!button||!comment){await record(item,result+" · не сохранён");stop("Не найдены поля результата или сохранения.");return}
  log("result_selected",result);click(status);
  const description=item.connected?(item.text||item.interim||"Речь не распознана"):"Разговор не состоялся";
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,"value").set.call(comment,description);
  comment.dispatchEvent(new Event("input",{bubbles:true}));comment.dispatchEvent(new Event("change",{bubbles:true}));
  await sleep(350);
  if(!auto){await record(item,"Ручной звонок");return}
  log("save_requested",result);
  if(!click(button)){await record(item,result+" · не сохранён");stop("Кнопка сохранения недоступна.");return}
  for(let i=0;i<20;i++){await sleep(250);if(exact("Получить номер")){log("save_confirmed",result);await record(item,result);return}if(!auto)return}
  await record(item,result+" · проверь сохранение");stop("Сайт не подтвердил сохранение номера.");
 }
 async function tick(){
  if(!contextActive()||busy)return;busy=true;
  try{
   const now=Date.now();
   if(auto&&count()<TARGET&&startMarkerHour!==hour(now))setStartTime(now);
   if(!dialerOpened)ensureDialer();
   const observation=scan(), phase=observation?.phase||null;
   if(phase!==lastPhase){log("phase_changed",(lastPhase||"none")+" -> "+(phase||"none")+(observation?"; label="+observation.label:""));lastPhase=phase}
   if(phase){
    waitingForNumber=false;numberRequestAt=0;numberWaitAt=0;
    if(!call){call={phase,started:now,connected:0,text:"",interim:"",manual:!auto,lastSeen:now};log("call_observed","phase="+phase+"; auto="+auto)}
    call.lastSeen=now;call.phase=phase;
    if(phase==="Гудки"&&!call.connected){
     const observedStart=now-observation.elapsed;
     call.ringingSince=Math.min(call.ringingSince||observedStart,observedStart);
     if(auto&&!call.manual&&!call.hangup&&now-call.ringingSince>=RING_LIMIT){
      if(!click(exact("Завершить"))){stop("Не найдена кнопка завершения.");return}
      call.hangup=true;log("hangup","ring timeout 50 seconds");
     }
    }else call.ringingSince=0;
    if(phase==="Набираем"){
     const elapsed=observation.elapsed;
     if(!dialAt)dialAt=now-elapsed;
     else if(elapsed>now-dialAt)dialAt=now-elapsed;
     if(auto&&!call.manual&&!call.connected&&now-dialAt>=STUCK){
      log("reload_requested","dialing_ms="+(now-dialAt));saveMode(true);command("allow-reload");stop("Набор завис: обновляю страницу. Авторежим продолжится.",true);
      try{const reloaded=await chrome.runtime.sendMessage({type:"reload"});if(reloaded===false)stop("Не удалось перезагрузить страницу. Нажми Ctrl+F5.")}
      catch(e){stop("Не удалось перезагрузить страницу: "+e.message)}
      return;
     }
    }else dialAt=0;
    if(phase==="Разговор"){
     if(!call.connected){call.connected=call.started===now?now-observation.elapsed:now;log("connected","elapsed_ms="+observation.elapsed);startCallRecording(call)}
     if(auto&&!call.manual&&!call.audioStarted){
      call.audioStarted=true;command("listen");
      const choices=[0,1,2].filter(i=>i!==lastVoice);const i=choices[Math.floor(Math.random()*choices.length)];lastVoice=i;
      log("voice_selected","slot="+(i+1));command("play",{data:files[i].data});
     }
    }
    if(auto&&!call.manual&&call.connected&&call.result==="Автоответчик"&&now-call.connected>=ROBOT&&!call.hangup){
     const end=exact("Завершить");
     if(!click(end)){stop("Не найдена кнопка завершения.");return}
     call.hangup=true;log("hangup","voicemail");
    }
   }else if(call&&now-call.lastSeen>800){
    const ended=call;ended.end=ended.lastSeen;call=null;finishing=ended;dialAt=0;if(ended.recordingId)command("call-record-stop",{id:ended.recordingId});command("finish");await sleep(650);await save(ended);finishing=null;actionAt=Date.now();
   }else if(auto&&armed&&count()<TARGET&&now-actionAt>1800&&!call){
    const get=exact("Получить номер");
    if(get){
     if(!numberWaitAt)numberWaitAt=now;
     const disabled=get.disabled||get.getAttribute("aria-disabled")==="true";
     if(disabled||numberRequestAt&&now-numberRequestAt<20000){
      if(!waitingForNumber){log("number_wait","button disabled or request pending");waitingForNumber=true}
      if(now-numberWaitAt>=30000){stop("Сайт не выдал номер за 30 секунд. Проверь состояние.");return}
     }else if(click(get)){
      waitingForNumber=true;numberRequestAt=now;log("number_requested");actionAt=now;
     }
    }else{
     if(!waitingForNumber){waitingForNumber=true;numberWaitAt=now;log("number_wait","waiting for dialer state")}
     if(!dialerVisible()){dialerOpened=false;if(now-dialerAttempt>5000)dialerAttempts=0;ensureDialer()}
     if(now-(numberWaitAt||actionAt)>=30000){stop("Не найдено состояние номера. Проверь страницу.");return}
    }
   }
   render();
  }catch(e){if(/extension context invalidated/i.test(e.message))recoverContext(e);else stop(e.message)}finally{busy=false}
 }
 render();setInterval(tick,250);
 if(savedAuto()){
  if(files.every(Boolean)){
   pending=true;log("auto_resume_requested","page reloaded");command("arm");render();
   setTimeout(()=>{if(pending){error="Ожидаю разрешения на воспроизведение звука в браузере.";render()}},5000);
  }else{saveMode(false);error="Не хватает записей для возобновления авторежима.";render()}
 }
})();
