(async()=>{
 if(!location.pathname.startsWith("/work"))return;
 if(document.getElementById("otl-helper"))return;
 const TARGET=22, MIN=5000, ROBOT=6000, STUCK=4000, RING_LIMIT=40000;
 const host=document.createElement("div"); host.id="otl-helper"; document.body.append(host);
 const shadow=host.attachShadow({mode:"open"});
 shadow.innerHTML='<style>:host{position:fixed;right:14px;bottom:14px;z-index:2147483647;font:13px Arial;color:#252525}section{width:274px;background:white;border:1px solid #dcd9d4;border-radius:8px;box-shadow:0 6px 24px #0002;overflow:hidden}header{background:#171717;color:white;padding:10px 12px;display:flex;justify-content:space-between;align-items:center;cursor:grab;touch-action:none;user-select:none}header.dragging{cursor:grabbing}header button{cursor:pointer}section{max-width:calc(100vw - 16px);max-height:calc(100vh - 16px);overflow:auto}main{padding:10px}button{cursor:pointer;border:1px solid #d8d8d8;border-radius:5px;background:#fff;padding:6px;color:#242424}#mic{width:100%;background:#ff701e;color:white;font-weight:bold;border:0;padding:10px}#mic.on{background:#dc3545}#count{font-size:23px;font-weight:bold}#countRow{display:flex;align-items:center;gap:6px}#editCount{margin-left:auto;font-size:12px;padding:4px 8px}#countEditor{margin:7px 0;display:flex;gap:5px;align-items:center}#countEditor[hidden],#startEditor[hidden]{display:none}#startRow{display:flex;align-items:center;justify-content:space-between;margin-bottom:5px}#editStart{font-size:12px;padding:4px 8px}#startEditor{display:flex;gap:4px;align-items:center;margin-bottom:7px}#startEditor input{min-width:0;width:98px;font-size:12px}#startEditor button{font-size:11px;padding:4px}#countEditor input{min-width:0;width:67px;border:1px solid #d8d8d8;border-radius:4px;padding:5px}#countEditor button{font-size:11px;padding:5px}#status{margin:8px 0;color:#606973;min-height:17px}progress{width:100%;accent-color:#ff701e}details{margin-top:8px;border-top:1px solid #eee;padding-top:7px}summary{cursor:pointer}label{display:block;margin:7px 0;font-size:12px}.row{display:flex;gap:6px;align-items:center;margin:5px 0}.row input{width:110px;font-size:10px}.recording{background:#dc3545;color:white;border-color:#dc3545}.saved-voice{color:#247a3b;flex-shrink:0}.muted{color:#69727b;font-size:11px}#history{max-height:150px;overflow:auto}#history div{padding:5px 0;border-bottom:1px solid #eee}#alert{color:#a73524;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}#transcript{max-height:75px;overflow:auto;overflow-wrap:anywhere}#phrasePanel{position:fixed;right:302px;bottom:14px;width:232px}#phraseButtons{display:grid;gap:6px}#phraseButtons button{width:100%;text-align:left;padding:9px;white-space:normal}#phrasePanel[hidden],#phraseMain[hidden]{display:none}.phrase-title{width:100%;min-width:0;margin:6px 0;padding:5px;box-sizing:border-box}.phrase-setting{border-top:1px solid #eee;margin-top:8px;padding-top:5px}</style><section><header><b>☎ OTL Помощник</b><button id="collapse" title="Свернуть">−</button></header><main><div id="countRow"><span id="count">0 / 22</span><span class="muted">за час</span><button id="editCount" title="Изменить количество засчитанных звонков">✎</button></div><form id="countEditor" hidden><input id="countInput" type="number" min="0" max="999" step="1" aria-label="Количество звонков" required><button type="submit">Сохранить</button><button type="button" id="cancelCount">Отмена</button></form><progress id="progress" max="22" value="0"></progress><p id="status">Ручной режим</p><div id="startRow"><span id="startTime" class="muted">Старт: —</span><button id="editStart" title="Изменить время старта">✎</button></div><form id="startEditor" hidden><input id="startInput" type="time" step="1" required aria-label="Время старта"><button type="submit">Сохранить</button><button type="button" id="cancelStart">Отмена</button></form><div id="hourCountdown" class="muted" style="margin-bottom:9px"></div><button id="mic">▶ Начать автономную работу</button><div id="alert"></div><details><summary>Голосовые записи</summary><div class="row"><button id="exportVoices" type="button">Выгрузить записи</button><button id="importVoices" type="button">Загрузить записи</button></div><p id="voiceTransferStatus" class="muted" aria-live="polite"></p><div id="voices"></div><div id="customVoiceSettings"></div><form id="phraseAdd"><input class="phrase-title" id="newPhrase" maxlength="100" placeholder="Новая фраза" required><button type="submit">Добавить фразу</button></form><label>Громкость в наушниках <input id="volume" type="range" min="0" max="100" value="65"></label><p class="muted">Распознавание: аудио собеседника может обрабатываться сервисом Chrome.</p></details><details><summary>Последние звонки</summary><div id="history"></div></details><details><summary>Распознанная речь</summary><div id="transcript" class="muted"></div><p id="learningStatus" class="muted"></p></details><details><summary>Записи разговоров</summary><div id="callRecordingStatus" class="muted">Засчитанные разговоры сохраняются в папку «записи» до следующего календарного дня.</div></details><details><summary>Журнал событий</summary><div id="logState" class="muted">Логи записываются при работе</div><button id="exportLog">Скачать журнал</button></details></main></section><section id="phrasePanel"><header id="phraseHeader"><b>Быстрые фразы</b><button id="phraseCollapse" title="Свернуть">−</button></header><main id="phraseMain"><div id="phraseButtons"></div><div class="row"><button id="phraseStop">■ Стоп</button><span id="phraseStatus" class="muted"></span></div></main></section>';
 const $=id=>shadow.getElementById(id);
 host.addEventListener("otl-show",()=>{const main=shadow.querySelector("main");main.hidden=false;$("collapse").textContent="−";host.style.display="";chrome.storage.local.set({panelCollapsed:false});});
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));
 let voicePlayer=null;
 const command=(type,data={})=>{
  if(["stop-playback","disarm","finish"].includes(type))voicePlayer?.stop();
  document.dispatchEvent(new CustomEvent("otl-command",{detail:{type,...data}}));
 };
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
 const store=await chrome.storage.local.get({history:[],volume:65,panelPosition:null,panelCollapsed:false,countAdjustment:null,lastStartAt:null,startMarkerHour:null,preparedPhrases:null,phrasePanelPosition:null,phrasePanelCollapsed:false,learningExamples:[],feedbackOutbox:[]});
 $("exportLog").onclick=async()=>{const result=await chrome.storage.local.get({debugLog:[]});const link=document.createElement("a");const url=URL.createObjectURL(new Blob([result.debugLog.join("\r\n")],{type:"text/plain;charset=utf-8"}));link.href=url;link.download="логи.txt";link.click();setTimeout(()=>URL.revokeObjectURL(url),2000)};
 async function updateLogState(){try{const {logFileState}=await chrome.storage.local.get({logFileState:"Ожидание подключения"});$("logState").textContent=logFileState}catch(error){recoverContext(error)}}
 updateLogState();setInterval(updateLogState,4000);
 let recording=null;
 let learningModel=OTLCallLearning.create(store.learningExamples),learningRefreshPromise=null,learningRefreshAgain=false;
 let pendingLearningCall=null;
 const LEARNING_CALL_KEY="otl-learning-call";
 try{pendingLearningCall=JSON.parse(sessionStorage.getItem(LEARNING_CALL_KEY)||"null")}catch{}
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
 const dbReady=new Promise((resolve,reject)=>{const r=indexedDB.open("otl-audio-helper",1);r.onupgradeneeded=()=>r.result.createObjectStore("voices");r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error("Хранилище аудио занято"))});
 dbReady.catch(()=>{});
 const defaults=[{id:"listen",text:"Да, я вас слушаю"},{id:"clarify",text:"Вы ещё рассматриваете варианты по новостройкам?"},{id:"callback",text:"Когда вам удобно перезвонить?"}];
 let preparedPhrases=Array.isArray(store.preparedPhrases)?store.preparedPhrases:defaults;
 const voiceKeys=phrase=>[0,1,2].map(i=>"phrase:"+phrase.id+":"+i);
 const files=Array(3).fill(null),phraseFiles=new Map(),voiceRows=new Map(),editedVoices=new Set(),pendingVoices=new Map();
 let voicesLoading=true,voiceTransferBusy=false;
 const getVoice=key=>typeof key==="number"&&key<3?files[key]:phraseFiles.get(key);
 function setVoice(key,item){
  if(typeof key==="number"&&key<3)files[key]=item;else phraseFiles.set(key,item);
  voiceRows.get(key)?.();
 }
 async function loadVoices(){
  try{
   const db=await dbReady,keys=[0,1,2,3,4,5,...preparedPhrases.flatMap(voiceKeys)];
   const transaction=db.transaction("voices"),store=transaction.objectStore("voices");
   await Promise.all(keys.map(key=>new Promise(resolve=>{
    const r=store.get(key);
    r.onsuccess=()=>{
     if(!editedVoices.has(key)&&r.result?.data?.byteLength>128)setVoice(key,r.result);
     else if(r.result?.data?.byteLength&&r.result.data.byteLength<=128)log("voice_invalid",String(key)+"; bytes="+r.result.data.byteLength);
     resolve();
    };
    r.onerror=()=>resolve();
   })));
  }catch(e){log("voice_load_error",e.message)}
  finally{voicesLoading=false;updateTransferButtons();renderQuickButtons();render()}
 }
 function saveVoice(index,data,name,mime){
  const item={name,data,mime};editedVoices.add(index);setVoice(index,item);
  command("invalidate-voice",{voiceKey:String(index)});
  renderQuickButtons();
  dbReady.then(db=>{
   const tx=db.transaction("voices","readwrite");tx.objectStore("voices").put(item,index);
   tx.onabort=()=>log("voice_storage_error",tx.error?.message);
  }).catch(e=>log("voice_storage_error",e.message));
 }
 const voiceRecorder=OTLVoiceRecorder.create(log);
 voicePlayer=OTLVoicePlayer.create();
 function warmOutput(enabled=!document.hidden){
  try{chrome.runtime.sendMessage({type:"output-warm",enabled}).catch(()=>{})}catch{}
 }
 warmOutput();
 const voiceDetails=$("voices").closest("details");
 voiceDetails.addEventListener("toggle",()=>{if(!voiceDetails.open)voiceRecorder.release()});
 window.addEventListener("pagehide",()=>{voiceRecorder.release();voicePlayer.stop();warmOutput(false)});
 document.addEventListener("visibilitychange",()=>{warmOutput();if(document.hidden){voicePlayer.stop();if(!recording)voiceRecorder.release()}});
 function voiceSettingsLocked(){return auto||pending||call||finishing||recording||pendingVoices.size>0||voiceTransferBusy}
 function addVoiceRow(index,number,description,parent){
  const row=document.createElement("div");row.className="row";
  const label=document.createElement("span");label.className="saved-voice";
  const input=document.createElement("input");input.type="file";input.accept="audio/*";input.title="Загрузить готовую запись";
  const recordButton=document.createElement("button");recordButton.type="button";recordButton.textContent="●";recordButton.title="Записать с микрофона";
  const preview=document.createElement("button");preview.textContent="▶";
  const refresh=()=>{
   const item=getVoice(index),finishing=pendingVoices.has(index);
   label.textContent=number+(finishing?" …":item?" ✓":"");
   preview.title=finishing?"Воспроизвести после окончания записи":item?.name||"Нет записи";
   preview.disabled=!item&&!finishing;
  };
  voiceRows.set(index,refresh);
  input.onchange=async()=>{
   if(!input.files[0])return;
   if(voiceSettingsLocked()){error="Останови авторежим или запись перед заменой аудио.";render();return}
   try{
    command("stop-playback");quickPlayback=null;$("phraseStatus").textContent="";
    const file=input.files[0],data=await file.arrayBuffer();
    const decoder=new OfflineAudioContext(1,1,48000);
    await decoder.decodeAudioData(data.slice(0));
    saveVoice(index,data,file.name,file.type);error="";render();
   }catch(e){error="Не удалось прочитать аудиофайл: "+e.message;render()}
  };
  let take=0;
  function resetButton(){recordButton.textContent="●";recordButton.title="Записать с микрофона";recordButton.classList.remove("recording")}
  recordButton.onclick=()=>{
   if(recording){
    if(recording.index!==index){error="Закончи текущую запись.";render();return}
    const session=recording;recording=null;pendingVoices.set(index,session);
    resetButton();refresh();renderQuickButtons();error="";render();voiceRecorder.stop();return;
   }
   if(voiceTransferBusy){error="Дождись завершения загрузки или выгрузки.";render();return}
   if(auto||pending||call||finishing){error="Запись доступна между звонками в ручном режиме.";render();return}
   command("stop-playback");warmOutput();quickPlayback=null;$("phraseStatus").textContent="";
   const session={index,take:++take,started:false,previewRequested:false};recording=session;
   pendingVoices.delete(index);refresh();
   recordButton.textContent="■";recordButton.title="Остановить запись";recordButton.classList.add("recording");error="";render();
   voiceRecorder.start(index,()=>{
    if(recording===session){session.started=true;render()}
   },(data,mime,message)=>{
    if(recording===session){recording=null;resetButton()}
    if(pendingVoices.get(index)===session)pendingVoices.delete(index);
    if(session.take!==take)return;
    if(data){
     saveVoice(index,data,description+" "+number,mime);
     log("voice_capture_stopped",String(index)+"; bytes="+data.byteLength);
     if(session.previewRequested&&!recording)playVoice(index);
     if(session.quickRequested&&quickPlayback===session.quickRequested&&!recording)playQuick(session.quickRequested.group);
    }else if(session.quickRequested&&quickPlayback===session.quickRequested){quickPlayback=null;$("phraseStatus").textContent="Ошибка записи"}
    if(!recording)error=message;
    refresh();renderQuickButtons();render();
   });
  };
  preview.onclick=()=>{
   if(recording)return;
   const pendingTake=pendingVoices.get(index);
   if(pendingTake){pendingTake.previewRequested=true;quickPlayback=null;$("phraseStatus").textContent="";return}
   if(getVoice(index)){quickPlayback=null;$("phraseStatus").textContent="";command("stop-playback");playVoice(index)}
  };
  refresh();row.append(label,recordButton,preview,input);parent.append(row);
 }
 for(let i=0;i<6;i++){
  const title=i<3?"Приветствие":"Спасибо, до свидания";
  if(i===0||i===3){const heading=document.createElement("b");heading.textContent=title;$("voices").append(heading)}
  addVoiceRow(i,i%3+1,title,$("voices"));
 }
 function savePhraseSettings(){chrome.storage.local.set({preparedPhrases});renderQuickButtons()}
 function renderPreparedSettings(){
  const box=$("customVoiceSettings");box.replaceChildren();
  for(const phrase of preparedPhrases){
   const group=document.createElement("div");group.className="phrase-setting";
   const title=document.createElement("input");title.className="phrase-title";title.value=phrase.text;title.maxLength=100;title.title="Название быстрой фразы";
   title.onchange=()=>{if(voiceSettingsLocked()){title.value=phrase.text;error="Останови авторежим перед изменением фраз.";render();return}const text=title.value.trim();if(!text){title.value=phrase.text;return}phrase.text=text;savePhraseSettings()};
   const remove=document.createElement("button");remove.textContent="Удалить фразу";remove.onclick=()=>{if(voiceSettingsLocked()){error="Останови авторежим перед удалением фраз.";render();return}preparedPhrases=preparedPhrases.filter(x=>x.id!==phrase.id);savePhraseSettings();renderPreparedSettings()};
   group.append(title);voiceKeys(phrase).forEach((key,i)=>addVoiceRow(key,i+1,phrase.text,group));group.append(remove);box.append(group);
  }
 }
 $("phraseAdd").onsubmit=e=>{e.preventDefault();if(voiceSettingsLocked()){error="Останови авторежим перед добавлением фразы.";render();return}const text=$("newPhrase").value.trim();if(!text)return;preparedPhrases.push({id:crypto.randomUUID(),text});$("newPhrase").value="";savePhraseSettings();renderPreparedSettings()};
 const lastQuick=new Map();
 let quickPlayback=null;
 function previewVoice(index,item,playback=null,monitor=false){
  voicePlayer.play(item.data,Number($("volume").value)/100,
   (duration,wait)=>log("voice_playback_started",String(index)+"; duration_ms="+Math.round(duration)+"; context=windows-player; wait_ms="+wait),
   (message,invalid)=>{
    if(monitor){if(message)log("voice_monitor_error",message);return}
    if(invalid){invalidateVoice(String(index),message);if(playback&&quickPlayback===playback){playNextQuick(playback);return}}
    if(playback&&quickPlayback===playback){quickPlayback=null;$("phraseStatus").textContent=message?"Ошибка воспроизведения":""}
    if(message){error=message;render()}
   });
 }
 function playVoice(index,playback=null){
  const item=getVoice(index);if(!item)return;
  warmOutput();log("voice_playback_requested",String(index)+"; bytes="+item.data.byteLength);
  if(playback?.inCall){
   voicePlayer.stop();
   command("play-phrase",{data:item.data,voiceKey:String(index),phraseId:playback.id});
  }else previewVoice(index,item,playback);
 }
 function playNextQuick(playback){
  if(quickPlayback!==playback)return;
  while(playback.keys.length&&!getVoice(playback.keys[0]))playback.keys.shift();
  const key=playback.keys.shift();
  if(key===undefined){quickPlayback=null;$("phraseStatus").textContent="Перезапиши фразу";return}
  lastQuick.set(playback.group.id,key);
  $("phraseStatus").textContent=(playback.inCall?"В линию: ":"В наушниках: ")+playback.group.text;
  log("prepared_phrase_requested",playback.group.text+"; slot="+(playback.group.keys.indexOf(key)+1));
  playVoice(key,playback);
 }
 function playQuick(group){
  if(recording)return;
  const pendingTake=group.keys.map(key=>pendingVoices.get(key)).find(Boolean);
  if(pendingTake){
   quickPlayback={id:crypto.randomUUID(),group};
   pendingTake.quickRequested=quickPlayback;
   $("phraseStatus").textContent="Завершаю запись…";return;
  }
  const available=group.keys.filter(key=>getVoice(key));
  if(!available.length){error="Запиши хотя бы один вариант фразы.";render();return}
  const previous=lastQuick.get(group.id);
  const keys=available.filter(key=>key!==previous);
  for(let i=keys.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[keys[i],keys[j]]=[keys[j],keys[i]]}
  if(available.includes(previous))keys.push(previous);
  const inCall=call?.phase==="Разговор"||scan()?.phase==="Разговор";
  quickPlayback={id:crypto.randomUUID(),inCall,group,keys};
  playNextQuick(quickPlayback);
 }
 function invalidateVoice(key,message){
  const index=/^\d+$/.test(key)?Number(key):key;
  if(!getVoice(index))return;
  editedVoices.add(index);setVoice(index,null);renderQuickButtons();
  log("voice_invalid",String(index)+"; "+message);
 }
 function voiceGroups(){
  return [{id:"greeting",kind:"greeting",title:"Приветствие",keys:[0,1,2]},
   {id:"farewell",kind:"farewell",title:"Спасибо, до свидания",keys:[3,4,5]},
   ...preparedPhrases.map(phrase=>({id:phrase.id,kind:"phrase",title:phrase.text,keys:voiceKeys(phrase)}))];
 }
 function renderQuickButtons(){
  const groups=voiceGroups().map(group=>({...group,text:group.title}));
  const box=$("phraseButtons");box.replaceChildren();
  for(const group of groups){
   const button=document.createElement("button");button.textContent=group.text;
   button.disabled=!group.keys.some(key=>getVoice(key)||pendingVoices.has(key));
   button.title=button.disabled?"Запиши хотя бы один вариант":"Воспроизвести фразу";
   button.onclick=()=>playQuick(group);box.append(button);
  }
 }
 function transferStatus(message){$("voiceTransferStatus").textContent=message}
 function updateTransferButtons(){
  const disabled=voicesLoading||voiceTransferBusy;
  $("exportVoices").disabled=disabled;$("importVoices").disabled=disabled;
 }
 async function runVoiceTransfer(action){
  if(voicesLoading||voiceSettingsLocked()){
   transferStatus("Заверши запись или останови авторежим.");return;
  }
  voiceTransferBusy=true;updateTransferButtons();
  try{await action()}catch(e){transferStatus("Ошибка: "+e.message);log("voice_transfer_error",e.message)}
  finally{voiceTransferBusy=false;updateTransferButtons();render()}
 }
 $("exportVoices").onclick=()=>runVoiceTransfer(async()=>{
  transferStatus("Выгружаю записи…");
  const result=await OTLVoiceLibrary.exportVoices(voiceGroups(),getVoice,(done,total)=>transferStatus("Выгрузка: "+done+" / "+total));
  transferStatus("Выгружено: "+result.count+". Папка «голосовые записи»."+(result.errors.length?" Ошибок: "+result.errors.length+". "+result.errors[0]:""));
  log("voice_library_exported","count="+result.count+"; errors="+result.errors.length);
 });
 function importSlots(entries){
  const nextPhrases=preparedPhrases.map(phrase=>({...phrase}));
  const usedIds=new Set(nextPhrases.map(phrase=>phrase.id)),sourceGroups=new Map(),claimed=new Set();
  const updates=new Map();
  let duplicates=0;
  const titleKey=OTLVoiceLibrary.titleKey;
  function customGroup(entry){
   const sourceId=entry.id&&entry.kind==="phrase"?"id:"+entry.id:"title:"+titleKey(entry.title);
   if(sourceGroups.has(sourceId))return sourceGroups.get(sourceId);
   let phrase=entry.kind==="phrase"?nextPhrases.find(p=>p.id===entry.id):null;
   if(!phrase)phrase=nextPhrases.find(p=>titleKey(p.text)===titleKey(entry.title)&&(!claimed.has(p.id)||!entry.indexed));
   if(!phrase){
    const preferred=entry.kind==="phrase"&&typeof entry.id==="string"&&/^[a-zA-Z0-9_-]{1,100}$/.test(entry.id)&&!["greeting","farewell"].includes(entry.id)?entry.id:null;
    const id=preferred&&!usedIds.has(preferred)?preferred:crypto.randomUUID();
    phrase={id,text:String(entry.title).trim().slice(0,100)};
    nextPhrases.push(phrase);usedIds.add(id);
   }
   claimed.add(phrase.id);sourceGroups.set(sourceId,phrase);return phrase;
  }
  for(const entry of entries){
   const title=titleKey(entry.title),number=entry.number-1;
   let key;
   if(entry.kind==="greeting"||entry.kind!=="phrase"&&title===titleKey("Приветствие"))key=number;
   else if(entry.kind==="farewell"||entry.kind!=="phrase"&&[titleKey("Спасибо, до свидания"),titleKey("Прощание")].includes(title))key=3+number;
   else key=voiceKeys(customGroup(entry))[number];
   if(updates.has(key)){duplicates++;continue}
   updates.set(key,entry.item);
  }
  return {nextPhrases,updates,duplicates};
 }
 $("importVoices").onclick=()=>runVoiceTransfer(async()=>{
  transferStatus("Загружаю записи…");
  const result=await OTLVoiceLibrary.importVoices((done,total)=>transferStatus("Загрузка: "+done+" / "+total));
  const {nextPhrases,updates,duplicates}=importSlots(result.entries);
  if(!updates.size){
   transferStatus("Подходящие аудиофайлы отсутствуют в папке «голосовые записи»."+(result.errors.length?" "+result.errors[0]:""));return;
  }
  command("stop-playback");quickPlayback=null;$("phraseStatus").textContent="";
  const db=await dbReady,tx=db.transaction("voices","readwrite"),voiceStore=tx.objectStore("voices");
  for(const [key,item] of updates)voiceStore.put(item,key);
  const completed=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
  await completed;await chrome.storage.local.set({preparedPhrases:nextPhrases});
  preparedPhrases=nextPhrases;
  for(const [key,item] of updates){editedVoices.add(key);setVoice(key,item);command("invalidate-voice",{voiceKey:String(key)})}
  renderPreparedSettings();renderQuickButtons();
  const skipped=result.errors.length+result.skipped+duplicates;
  transferStatus("Загружено: "+updates.size+"."+(skipped?" Пропущено: "+skipped+".":"")+(result.errors.length?" "+result.errors[0]:""));
  log("voice_library_imported","count="+updates.size+"; skipped="+skipped);
 });
 updateTransferButtons();
 $("phraseStop").onclick=()=>{quickPlayback=null;command("stop-playback");$("phraseStatus").textContent=""};
 renderPreparedSettings();renderQuickButtons();
 $("volume").value=store.volume;command("volume",{value:store.volume/100});
 $("volume").oninput=()=>{const v=Number($("volume").value);command("volume",{value:v/100});voicePlayer.changeVolume(v/100);chrome.storage.local.set({volume:v})};
 const header=shadow.querySelector("header"), main=shadow.querySelector("main");
 let phrasePosition=store.phrasePanelPosition, phraseDrag=null;
 function movePhrasePanel(x,y){const panel=$("phrasePanel"),rect=panel.getBoundingClientRect();const left=Math.max(8,Math.min(x,innerWidth-rect.width-8)),top=Math.max(8,Math.min(y,innerHeight-rect.height-8));panel.style.left=left+"px";panel.style.top=top+"px";panel.style.right="auto";panel.style.bottom="auto";phrasePosition={left,top}}
 if(phrasePosition)movePhrasePanel(phrasePosition.left,phrasePosition.top);
 $("phraseMain").hidden=Boolean(store.phrasePanelCollapsed);$("phraseCollapse").textContent=store.phrasePanelCollapsed?"+":"−";
 $("phraseCollapse").onclick=()=>{const hidden=!$("phraseMain").hidden;$("phraseMain").hidden=hidden;$("phraseCollapse").textContent=hidden?"+":"−";chrome.storage.local.set({phrasePanelCollapsed:hidden})};
 $("phraseHeader").onpointerdown=e=>{if(e.button!==0||e.target.closest("button"))return;const rect=$("phrasePanel").getBoundingClientRect();phraseDrag={id:e.pointerId,x:e.clientX-rect.left,y:e.clientY-rect.top};$("phraseHeader").setPointerCapture(e.pointerId);e.preventDefault()};
 $("phraseHeader").onpointermove=e=>{if(phraseDrag?.id===e.pointerId)movePhrasePanel(e.clientX-phraseDrag.x,e.clientY-phraseDrag.y)};
 $("phraseHeader").onpointerup=$("phraseHeader").onpointercancel=e=>{if(phraseDrag?.id!==e.pointerId)return;phraseDrag=null;if(phrasePosition)chrome.storage.local.set({phrasePanelPosition:phrasePosition})};
 window.addEventListener("resize",()=>{if(phrasePosition)movePhrasePanel(phrasePosition.left,phrasePosition.top)});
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
 function setCollapsed(value){if(value)voiceRecorder.release();main.hidden=value;$("collapse").textContent=value?"+":"−";keepVisible()}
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
  $("learningStatus").textContent="Обучение: "+learningModel.positive+" подтверждённых примеров, "+learningModel.negative+" отклонений";
  $("history").replaceChildren(...history.slice(-12).reverse().map(x=>{const d=document.createElement("div");d.textContent=new Date(x.end).toLocaleTimeString("ru-RU")+" · "+x.seconds+" сек · "+x.status+(x.counted?" ✓":"");return d}));
 }
 function stop(reason="",preserveMode=false){if(!preserveMode)saveMode(false);log(preserveMode?"auto_paused_for_reload":"auto_stop",reason||"manual stop");auto=false;pending=false;armed=false;waitingForNumber=false;numberRequestAt=0;numberWaitAt=0;command("disarm");if(call)call.manual=true;if(finishing)finishing.manual=true;error=reason;if(reason)chrome.runtime.sendMessage({type:"notify",message:reason}).catch(()=>{});render()}
 $("mic").onclick=()=>{
  if(auto||pending){stop();return}
  if(voiceTransferBusy){error="Дождись окончания загрузки или выгрузки записей.";render();return}
  if(recording||pendingVoices.size){error="Сначала закончи запись.";log("start_blocked","recording");render();return}
  if(voicesLoading){error="Заготовки ещё загружаются.";render();return}
  if(files.some(f=>!f)){const missing=files.filter(f=>!f).length;error=missing===3?"Голосовых записей нет. Добавь три записи перед запуском.":"Не хватает записей: "+missing+". Добавь их перед запуском.";shadow.querySelector("details").open=true;log("start_blocked","missing voices="+missing);render();return}
  voiceRecorder.release();error="";pending=true;saveMode(true);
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
 function refreshLearning(){
  if(learningRefreshPromise){learningRefreshAgain=true;return learningRefreshPromise}
  learningRefreshPromise=(async()=>{
   do{
    learningRefreshAgain=false;
    const response=await chrome.runtime.sendMessage({type:"learning"});
    if(!response?.ok)throw Error(response?.error||"Не удалось загрузить обучение");
    const samples=OTLCallLearning.mergeExamples(learningModel.samples,response.examples);
    learningModel=OTLCallLearning.create(samples);
    await chrome.storage.local.set({learningExamples:samples});render();
   }while(learningRefreshAgain)
  })().catch(error=>log("learning_error",error.message)).finally(()=>{learningRefreshPromise=null});
  return learningRefreshPromise;
 }
 let feedbackQueue=Promise.resolve();
 function flushFeedback(entry){
  const task=feedbackQueue.then(async()=>{
   const {feedbackOutbox=[]}=await chrome.storage.local.get("feedbackOutbox");
   if(entry){feedbackOutbox.push(entry);await chrome.storage.local.set({feedbackOutbox})}
   if(!feedbackOutbox.length)return;
   let learningChanged=false;
   try{
    while(feedbackOutbox.length){
     const entryToSend=feedbackOutbox[0];
     const response=await chrome.runtime.sendMessage({type:"feedback",...entryToSend});
     if(!response?.ok)throw Error(response?.error||"Не удалось записать проверку");
     feedbackOutbox.shift();await chrome.storage.local.set({feedbackOutbox});
     if(["manual_label","review","hangup_review","final"].includes(entryToSend.event)&&!["auto_timeout","auto_yes_timeout","interrupted"].includes(entryToSend.decision))learningChanged=true;
    }
   }catch(error){log("feedback_pending",error.message)}
   if(learningChanged)refreshLearning();
  });
  feedbackQueue=task.catch(error=>log("feedback_write_error",error.message));return task;
 }
 function writeFeedback(state,event,extra={}){
  if(!state?.callId)return Promise.resolve();
  return flushFeedback({eventId:crypto.randomUUID(),event,callId:state.callId,proposal:state.proposal||"",decision:state.decision||"",actual:state.result||"",transcript:(state.transcript||"").slice(0,8000),basis:state.basis||"",similarity:state.similarity??"",support:state.support??"",seconds:state.seconds??0,file:state.file||"",...extra});
 }
 function learnedResult(item){
  const text=(item.text+" "+item.interim).trim();
  const decision=learningModel.predict(text,classify(text));
  item.learningDecision=decision;return decision.result;
 }
 function learningState(item){
  const decision=item.learningDecision;
  return {callId:item.learningId||item.recordingId,proposal:item.result||"",result:item.manualResult||"",transcript:(item.text+" "+item.interim).trim(),basis:decision?.source||"manual_selection",similarity:decision?.similarity,support:decision?.support};
 }
 function rememberLearningCall(item){
  pendingLearningCall=item;
  try{
   if(item)sessionStorage.setItem(LEARNING_CALL_KEY,JSON.stringify({learningId:item.learningId,recordingId:item.recordingId,text:item.text,interim:item.interim,result:item.result,manualResult:item.manualResult,learningDecision:item.learningDecision}));
   else sessionStorage.removeItem(LEARNING_CALL_KEY);
  }catch{}
 }
 const knownResults=new Set(["Перевод","Анкета","Перезвонить","Не интересно","Передумал/отложил","Уже купил","Недозвон","Автоответчик","ЧС"]);
 function resultText(element){return clean(element.innerText||element.getAttribute("aria-label")||element.value||"").replace(/^[●•·]+\s*/,"")}
 function manualResultFrom(target){
  if(!(target instanceof Element)||host.contains(target))return null;
  if(target.matches("select")){
   const label=clean(target.selectedOptions[0]?.textContent);
   return knownResults.has(label)?label:null;
  }
  if(target.matches("input[type=radio]"))target=target.labels?.[0]||target;
  const control=target.closest("button,a,[role=button],[role=radio],label,input[type=button]");
  for(let el=target;el&&el!==document.body;el=el.parentElement){
   const label=resultText(el);
   if(knownResults.has(label)&&visible(el))return label;
   if(el===control)break;
  }
  return null;
 }
 function rememberUserResult(event){
  if(!event.isTrusted||!(event.target instanceof Element)||host.contains(event.target))return;
  const item=call||finishing||pendingLearningCall;
  if(!item)return;
  const control=event.target.closest("button,a,[role=button],input[type=submit]");
  if(control&&resultText(control)==="Получить номер"){rememberLearningCall(null);return}
  const label=manualResultFrom(event.target);
  if(!label||item.manualResult===label)return;
  item.manualResult=label;
  const state=learningState(item);
  if(item===pendingLearningCall)rememberLearningCall(item);
  if(!state.transcript)return;
  if(state.proposal)writeFeedback(state,"proposal").catch(e=>log("feedback_write_error",e.message));
  writeFeedback(state,"manual_label",{decision:"manual",actual:label}).catch(e=>log("feedback_write_error",e.message));
 }
 document.addEventListener("click",rememberUserResult,true);
 document.addEventListener("change",rememberUserResult,true);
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
  if(d.type==="phrase-ended"&&d.id===quickPlayback?.id){quickPlayback=null;$("phraseStatus").textContent=""}
  if(d.type==="voice-invalid"){
   invalidateVoice(d.key,d.message);
   if(d.id&&d.id===quickPlayback?.id)playNextQuick(quickPlayback);
   else{error="Запись не читается. Запиши её ещё раз.";render()}
  }
  if(d.type==="phrase-error"&&d.id===quickPlayback?.id){quickPlayback=null;$("phraseStatus").textContent="Ошибка воспроизведения";error=d.message;render()}
  if(d.type==="voice-playback-started"){
   log("voice_line_playback_started",d.key+"; duration_ms="+Math.round(d.duration*1000)+"; context="+d.state);
   const index=/^\d+$/.test(d.key)?Number(d.key):d.key,item=getVoice(index);
   if(item)previewVoice(index,item,null,true);
  }
  if(d.type==="speech"&&active&&!active.manual){if(d.final){active.text+=(active.text?" ":"")+d.text;active.interim=""}else active.interim=d.text;const result=learnedResult(active);if(result!==active.result){active.result=result;log("speech_classified",result||"unknown")}render()}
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
  const result=!item.connected?"Недозвон":learnedResult(item);
  if(!item.manual&&auto)item.result=result;
  const evidence=learningState(item);
  if(evidence.transcript){
   rememberLearningCall(item);
   if(evidence.proposal)writeFeedback(evidence,"proposal").catch(e=>log("feedback_write_error",e.message));
   if(item.manualResult)writeFeedback(evidence,"manual_label",{decision:"manual",actual:item.manualResult}).catch(e=>log("feedback_write_error",e.message));
  }else rememberLearningCall(null);
  if(item.manual||!auto){await record(item,"Ручной звонок");return}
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
  if(!contextActive()||busy||recording||pendingVoices.size)return;busy=true;
  try{
   const now=Date.now();
   if(auto&&count()<TARGET&&startMarkerHour!==hour(now))setStartTime(now);
   if(!dialerOpened)ensureDialer();
   const observation=scan(), phase=observation?.phase||null;
   if(phase!==lastPhase){log("phase_changed",(lastPhase||"none")+" -> "+(phase||"none")+(observation?"; label="+observation.label:""));lastPhase=phase}
   if(phase){
    waitingForNumber=false;numberRequestAt=0;numberWaitAt=0;
    if(!call){rememberLearningCall(null);call={learningId:crypto.randomUUID(),phase,started:now,connected:0,text:"",interim:"",manual:!auto,lastSeen:now};log("call_observed","phase="+phase+"; auto="+auto)}
    call.lastSeen=now;call.phase=phase;
    if(phase==="Гудки"&&!call.connected){
     const observedStart=now-observation.elapsed;
     call.ringingSince=Math.min(call.ringingSince||observedStart,observedStart);
     if(auto&&!call.manual&&!call.hangup&&now-call.ringingSince>=RING_LIMIT){
      if(!click(exact("Завершить"))){stop("Не найдена кнопка завершения.");return}
      call.hangup=true;log("hangup","ring timeout 40 seconds");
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
      log("voice_selected","slot="+(i+1));command("play",{data:files[i].data,voiceKey:String(i)});
     }
    }
    if(auto&&!call.manual&&call.connected&&call.result==="Автоответчик"&&now-call.connected>=ROBOT&&!call.hangup){
     const end=exact("Завершить");
     if(!click(end)){stop("Не найдена кнопка завершения.");return}
     call.hangup=true;log("hangup","voicemail");
    }
   }else if(call&&now-call.lastSeen>800){
    const ended=call;quickPlayback=null;$("phraseStatus").textContent="";ended.end=ended.lastSeen;call=null;finishing=ended;dialAt=0;if(ended.recordingId)command("call-record-stop",{id:ended.recordingId});command("finish");await sleep(650);await save(ended);finishing=null;actionAt=Date.now();
   }else if(auto&&armed&&count()<TARGET&&now-actionAt>1800&&!call){
    const get=exact("Получить номер");
    if(get){
     if(!numberWaitAt)numberWaitAt=now;
     const disabled=get.disabled||get.getAttribute("aria-disabled")==="true";
     if(disabled||numberRequestAt&&now-numberRequestAt<20000){
      if(!waitingForNumber){log("number_wait","button disabled or request pending");waitingForNumber=true}
      if(now-numberWaitAt>=30000){stop("Сайт не выдал номер за 30 секунд. Проверь состояние.");return}
     }else if(click(get)){
      rememberLearningCall(null);waitingForNumber=true;numberRequestAt=now;log("number_requested");actionAt=now;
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
 refreshLearning();flushFeedback().catch(()=>{});setInterval(()=>flushFeedback().catch(()=>{}),15000);
 render();setInterval(tick,250);
 await loadVoices();
 if(savedAuto()&&!recording&&!voiceTransferBusy){
  if(files.every(Boolean)){
   pending=true;log("auto_resume_requested","page reloaded");command("arm");render();
   setTimeout(()=>{if(pending){error="Ожидаю разрешения на воспроизведение звука в браузере.";render()}},5000);
  }else{saveMode(false);error="Не хватает записей для возобновления авторежима.";render()}
 }
})();
