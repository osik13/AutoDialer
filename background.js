const voiceOwners=new Map(),outputOwners=new Set(),previewOwners=new Map();
chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if (!s.tab || !(s.url||s.tab.url||"").startsWith("https://otl.media/")) return;
 if(m.type==="log"){writeLog(m.event,m.detail);return}
 if(m.type==="recording"){
  const allowed=["begin","chunk","end","discard"];
  if(!allowed.includes(m.action)||typeof m.id!=="string"){reply({ok:false,error:"Invalid recording request"});return}
  requestNative({kind:"recording",action:m.action,id:m.id,startedAt:m.startedAt,data:m.data}).then(reply,error=>reply({ok:false,error:error.message}));return true;
 }
 if(m.type==="output-warm"){
  const tabId=s.tab.id;
  if(m.enabled){outputOwners.add(tabId);requestNative({kind:"output",action:"warm"}).then(reply,error=>reply({ok:false,error:error.message}));return true}
  outputOwners.delete(tabId);
  if(!outputOwners.size)requestNative({kind:"output",action:"release"}).catch(()=>{});
  return;
 }
 if(m.type==="voice-library"){
  if(!["list","read","write-begin","write-chunk","write-end","write-index","discard"].includes(m.action)){reply({ok:false,error:"Invalid voice library request"});return}
  requestNative({kind:"voice-library",action:m.action,id:m.id,name:m.name,bytes:m.bytes,data:m.data,offset:m.offset,index:m.index}).then(reply,error=>reply({ok:false,error:error.message}));return true;
 }
 if(m.type==="voice-preview"){
  if(!["begin","chunk","play","status","stop","volume"].includes(m.action)){reply({ok:false,error:"Invalid playback request"});return}
  if(m.action==="begin")previewOwners.set(m.id,s.tab.id);
  else if(m.action!=="volume"&&previewOwners.get(m.id)!==s.tab.id){reply({ok:false,error:"Воспроизведение не найдено"});return}
  requestNative({kind:"output",action:m.action,id:m.id,data:m.data,volume:m.volume}).then(result=>{
   if(m.action==="stop"||m.action==="begin"&&!result.ok||m.action==="status"&&["ended","stopped","error"].includes(result.state))previewOwners.delete(m.id);
   reply(result);
  },error=>{previewOwners.delete(m.id);reply({ok:false,error:error.message})});return true;
 }
 if(m.type==="voice-capture"){
  if(!["start","stop","read","discard"].includes(m.action)||typeof m.id!=="string"){reply({ok:false,error:"Invalid microphone request"});return}
  const tabId=s.tab.id;
  if(m.action==="start")voiceOwners.set(m.id,tabId);
  else if(voiceOwners.get(m.id)!==tabId){reply({ok:false,error:"Запись микрофона не найдена"});return}
  requestNative({kind:"voice",action:m.action,id:m.id,offset:m.offset}).then(result=>{
   if(m.action==="discard"||m.action==="start"&&!result.ok)voiceOwners.delete(m.id);
   reply(result);
  },error=>{voiceOwners.delete(m.id);reply({ok:false,error:error.message})});return true;
 }
 if(m.type==="learning"){
  requestNative({kind:"learning"}).then(reply,error=>reply({ok:false,error:error.message}));return true;
 }
 if(m.type==="feedback"){
  requestNative({kind:"feedback",event:m.event,eventId:m.eventId,callId:m.callId,proposal:m.proposal,decision:m.decision,actual:m.actual,transcript:m.transcript,basis:m.basis,similarity:m.similarity,support:m.support,file:m.file,seconds:m.seconds}).then(reply,error=>reply({ok:false,error:error.message}));return true;
 }
 if(m.type==="reload"){
  writeLog("reload_background","bypassCache=true");
  reloadTab(s.tab.id).then(()=>reply(true),error=>{writeLog("reload_error",error.message);reply(false)});return true
 }
 if(m.type==="notify")chrome.notifications.create({type:"basic",iconUrl:"icon.png",title:"OTL — звонки",message:m.message}).catch(console.warn);
});

function releaseTabVoice(tabId){
 for(const [id,owner] of previewOwners){
  if(owner!==tabId)continue;
  previewOwners.delete(id);
  requestNative({kind:"output",action:"stop",id}).catch(()=>{});
 }
 if(outputOwners.delete(tabId)&&!outputOwners.size)requestNative({kind:"output",action:"release"}).catch(()=>{});
 for(const [id,owner] of voiceOwners){
  if(owner!==tabId)continue;
  voiceOwners.delete(id);
  requestNative({kind:"voice",action:"discard",id}).catch(()=>{});
 }
}
chrome.tabs.onRemoved.addListener(releaseTabVoice);
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.status==="loading")releaseTabVoice(tabId)});

async function reloadTab(tabId){
 try{
  await chrome.scripting.executeScript({target:{tabId},world:"MAIN",func:()=>{window.__otlAllowReload=true;window.onbeforeunload=null}});
 }catch(error){writeLog("reload_prepare_error",error.message)}
 await chrome.tabs.reload(tabId,{bypassCache:true});
}
async function showPanel(tabId, reveal=false){
 try{
  await chrome.scripting.executeScript({target:{tabId},world:"MAIN",files:["audio.js"]});
  await chrome.scripting.executeScript({target:{tabId},files:["learning.js","voice-recorder.js","voice-player.js","voice-library.js","panel.js"]});
  if(reveal)await chrome.scripting.executeScript({target:{tabId},func:()=>document.getElementById("otl-helper")?.dispatchEvent(new Event("otl-show"))});
 }catch(error){console.warn("OTL: ",error.message)}
}
chrome.runtime.onInstalled.addListener(async details=>{
 if(!["install","update"].includes(details.reason))return;
 const tabs=await chrome.tabs.query({url:"https://otl.media/work*"});
 for(const tab of tabs){
  if(tab.id===undefined)continue;
  writeLog("extension_updated","reason="+details.reason+"; reloading OTL tab");
  try{await reloadTab(tab.id)}
  catch(error){writeLog("extension_reload_error",error.message)}
 }
});
chrome.action.onClicked.addListener(tab=>{
 if(tab.id!==undefined&&tab.url?.startsWith("https://otl.media/work"))showPanel(tab.id,true);
});

let logPort=null, logQueue=Promise.resolve(), retryAfter=0;
const nativePending=new Map();
function connectLogger(){
 if(logPort)return logPort;
 if(Date.now()<retryAfter)throw Error("Локальный помощник временно недоступен");
 const port=chrome.runtime.connectNative("com.otl.autodialer.logger");logPort=port;
 port.onMessage.addListener(message=>{
  if(message.requestId){
   const pending=nativePending.get(message.requestId);
   if(pending){clearTimeout(pending.timer);nativePending.delete(message.requestId);pending.resolve(message)}
  }else{
   const state=message.ok?"Файл: логи.txt (папка AutoDialer)":"Ошибка записи файла: "+String(message.error||"unknown");
   chrome.storage.local.set({logFileState:state});
  }
 });
 port.onDisconnect.addListener(()=>{
  if(logPort===port)logPort=null;retryAfter=Date.now()+10000;
  const message=chrome.runtime.lastError?.message||"соединение закрыто";
  chrome.storage.local.set({logFileState:"Файл недоступен: "+message});
  for(const [id,pending] of nativePending){clearTimeout(pending.timer);pending.reject(Error(message));nativePending.delete(id)}
 });
 return port;
}
function nativeLog(line){
 try{connectLogger().postMessage({line})}
 catch(error){chrome.storage.local.set({logFileState:"Файл недоступен: "+error.message})}
}
function requestNative(message){
 return new Promise((resolve,reject)=>{
  let port;try{port=connectLogger()}catch(error){reject(error);return}
  const requestId=crypto.randomUUID();
  const timer=setTimeout(()=>{nativePending.delete(requestId);reject(Error("Локальный помощник не ответил"))},120000);
  nativePending.set(requestId,{resolve,reject,timer});
  try{port.postMessage({...message,requestId})}
  catch(error){clearTimeout(timer);nativePending.delete(requestId);reject(error)}
 });
}
function writeLog(event,detail=""){
 const clean=value=>String(value??"").replace(/[\r\n]+/g," ").slice(0,400);
 const line=new Date().toLocaleString("ru-RU")+" | "+clean(event)+" | "+clean(detail);
 nativeLog(line);
 logQueue=logQueue.then(async()=>{
  const {debugLog=[]}=await chrome.storage.local.get("debugLog");
  debugLog.push(line);await chrome.storage.local.set({debugLog:debugLog.slice(-2000)});
 }).catch(console.warn);
}

const CLEANUP_ALARM="otl-recording-cleanup";
async function cleanupRecordings(){
 const today=new Date();today.setHours(0,0,0,0);
 try{
  const result=await requestNative({kind:"cleanup",before:today.getTime()});
  if(!result.ok)throw Error(result.error);
  if(result.deleted)writeLog("recordings_cleaned",String(result.deleted));
 }catch(error){writeLog("cleanup_error",error.message)}
}
async function scheduleCleanup(){
 await chrome.alarms.create(CLEANUP_ALARM,{periodInMinutes:10});
 await cleanupRecordings();
}
chrome.runtime.onInstalled.addListener(scheduleCleanup);
chrome.runtime.onStartup.addListener(scheduleCleanup);
chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===CLEANUP_ALARM)cleanupRecordings()});
