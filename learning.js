(()=>{
 if(globalThis.OTLCallLearning)return;
 const LIMIT=300;
 const labels=new Set(["Перевод","Анкета","Перезвонить","Не интересно","Передумал/отложил","Уже купил","Недозвон","Автоответчик","ЧС"]);
 const stopWords=new Set(["алло","здравствуйте","добрый","день","вечер","привет","ну","вот","это","вы","я","мы","вам","вас","мне","меня","моя","мой","у","в","на","и","а","что","как","по","с","он","она","они","же","бы","ли","да","так","очень","еще","уже","все"]);
 function normalize(text){return String(text||"").toLowerCase().replace(/ё/g,"е").replace(/[^\p{L}\p{N}]+/gu," ").trim()}
 function profile(text){
  const words=normalize(text).split(/\s+/).filter(word=>word.length>=2&&!stopWords.has(word)).slice(-100);
  if(words.length<2)return null;
  const features=new Map();
  const add=(key,weight)=>{if(!features.has(key))features.set(key,weight)};
  for(let i=0;i<words.length;i++){
   const word=words[i];add("w:"+word,2);
   if(i)add("b:"+words[i-1]+" "+word,2.5);
   for(let j=0;j<=word.length-3;j++)add("c:"+word.slice(j,j+3),.25);
  }
  let weight=0;for(const value of features.values())weight+=value;
  return {words,key:words.join(" "),features,weight};
 }
 function similarity(a,b){
  if(a.key===b.key)return 1;
  const shorter=a.words.length<=b.words.length?a:b,longer=shorter===a?b:a;
  if(shorter.words.length>=3&&shorter.key.length>=12&&(" "+longer.key+" ").includes(" "+shorter.key+" "))return .97;
  let overlap=0;for(const [key,weight] of a.features)if(b.features.has(key))overlap+=Math.min(weight,b.features.get(key));
  return overlap/Math.sqrt(a.weight*b.weight);
 }
 function cleanExamples(examples){
  const result=[],seen=new Set();
  for(const sample of Array.isArray(examples)?examples:[]){
   if(!sample||typeof sample.callId!=="string"||!labels.has(sample.label)||typeof sample.text!=="string")continue;
   const key=sample.callId+"|"+sample.label+"|"+Boolean(sample.negative);if(seen.has(key)||!profile(sample.text))continue;
   seen.add(key);result.push({callId:sample.callId,label:sample.label,text:sample.text.slice(-800),negative:Boolean(sample.negative),source:sample.source||""});
   if(result.length>=LIMIT)break;
  }
  return result;
 }
 function mergeExamples(previous,fresh){
  const current=cleanExamples(fresh),replaced=new Set((Array.isArray(fresh)?fresh:[]).filter(Boolean).map(sample=>sample.callId));
  return cleanExamples([...current,...cleanExamples(previous).filter(sample=>!replaced.has(sample.callId))]);
 }
 function create(examples){
  const samples=cleanExamples(examples),compiled=samples.map(sample=>({...sample,profile:profile(sample.text)}));
  function predict(text,rule=null,{ignoreRobot=false}={}){
   const fallback={result:rule||null,source:rule?"rule":"unknown",similarity:0,support:0};
   const query=profile(text);if(!query)return fallback;
   const matches=new Map(),negative=new Map();
   for(const sample of compiled){
    if(ignoreRobot&&sample.label==="Автоответчик")continue;
    const score=similarity(query,sample.profile);if(score<.58)continue;
    if(sample.negative){negative.set(sample.label,Math.max(negative.get(sample.label)||0,score));continue}
    if(!matches.has(sample.label))matches.set(sample.label,[]);
    matches.get(sample.label).push({score,callId:sample.callId,words:sample.profile.words.length});
   }
   const ranked=[...matches].map(([label,group])=>{
    const distinct=new Map();for(const match of group){if(!distinct.has(match.callId)||distinct.get(match.callId).score<match.score)distinct.set(match.callId,match)}
    const scores=[...distinct.values()].sort((a,b)=>b.score-a.score);return {label,best:scores[0].score,second:scores[1]?.score||0,support:scores.filter(x=>x.score>=.64).length,words:scores[0].words};
   }).sort((a,b)=>b.best-a.best||b.support-a.support);
   const best=ranked[0],rival=ranked[1],veto=Boolean(rule&&(negative.get(rule)||0)>=.88);
   if(best){
    const margin=best.best-(rival?.best||0),blocked=(negative.get(best.label)||0)>=.85;
    const multiple=best.support>=2&&best.best>=.74&&best.second>=.64&&margin>=.10;
    const nearExact=best.best>=.97&&best.words>=3&&query.words.length>=3&&margin>=.14;
    const confident=!blocked&&(multiple||nearExact);
    const override=best.support>=2&&best.best>=.9&&best.second>=.78&&margin>=.15;
    if(confident&&(!rule||veto||best.label===rule||override))return {result:best.label,source:best.label===rule?"rule":"learned",similarity:Math.round(best.best*100),support:best.support};
   }
   if(veto)return {result:null,source:"rejected",rejected:rule,similarity:Math.round(negative.get(rule)*100),support:1};
   return fallback;
  }
  return {predict,samples,positive:samples.filter(x=>!x.negative).length,negative:samples.filter(x=>x.negative).length};
 }
 globalThis.OTLCallLearning={create,mergeExamples};
})();
