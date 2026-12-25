chrome.runtime.onMessage.addListener((m,s,reply)=>{
 if (!s.tab || !(s.url||s.tab.url||"").startsWith("https://prod.otl.media/")) return;
 if(m.type==="log"){writeLog(m.event,m.detail);return}
 if(m.type==="recording"){
  const allowed=["begin","chunk","end","discard"];
  if(!allowed.includes(m.action)||typeof m.id!=="string"){reply({ok:false,error:"Invalid recording request"});return}
  requestNative({kind:"recording",action:m.action,id:m.id,startedAt:m.startedAt,data:m.data}).then(reply,error=>reply({ok:false,error:error.message}));return true;
 }
 if(m.type==="reload"){
  writeLog("reload_background","bypassCache=true");
  reloadTab(s.tab.id).then(()=>reply(true),error=>{writeLog("reload_error",error.message);reply(false)});return true
 }
 if(m.type==="notify")chrome.notifications.create({type:"basic",iconUrl:"icon.png",title:"OTL — звонки",message:m.message}).catch(console.warn);
});

async function reloadTab(tabId){
 try{
  await chrome.scripting.executeScript({target:{tabId},world:"MAIN",func:()=>{window.__otlAllowReload=true;window.onbeforeunload=null}});
 }catch(error){writeLog("reload_prepare_error",error.message)}
 await chrome.tabs.reload(tabId,{bypassCache:true});
}
async function showPanel(tabId, reveal=false){
 try{
  await chrome.scripting.executeScript({target:{tabId},world:"MAIN",files:["audio.js"]});
  await chrome.scripting.executeScript({target:{tabId},files:["panel.js"]});
  if(reveal)await chrome.scripting.executeScript({target:{tabId},func:()=>document.getElementById("otl-helper")?.dispatchEvent(new Event("otl-show"))});
 }catch(error){console.warn("OTL: ",error.message)}
}
chrome.runtime.onInstalled.addListener(async details=>{
 if(!["install","update"].includes(details.reason))return;
 const tabs=await chrome.tabs.query({url:"https://prod.otl.media/work*"});
 for(const tab of tabs){
  if(tab.id===undefined)continue;
  writeLog("extension_updated","reason="+details.reason+"; reloading OTL tab");
  try{await reloadTab(tab.id)}
  catch(error){writeLog("extension_reload_error",error.message)}
 }
});
chrome.action.onClicked.addListener(tab=>{
 if(tab.id!==undefined&&tab.url?.startsWith("https://prod.otl.media/work"))showPanel(tab.id,true);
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
