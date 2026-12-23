const MAX=4*1024*1024, LIMIT=40;
const types={"application/pdf":"pdf","text/plain":"txt","text/csv":"csv","image/png":"png","image/jpeg":"jpg"};
const baseHeaders={"X-Content-Type-Options":"nosniff","Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...baseHeaders,"Content-Type":"application/json; charset=utf-8"}});
const ready=(value,headers)=>new Response(value,{headers:{...baseHeaders,...headers}});
const err=(status,error)=>json({error},status);
const leaf=/^[0-9a-f-]{36}$/;
const hasNonLatinLetters=text=>/\p{L}/u.test(String(text??'').replace(/\p{Script=Latin}/gu,''));
const selections=[
 ["Abdominal pain",/\b(?:(?:abdominal|stomach|tummy|belly)\s+(?:pain|aches?)|stomachache|bellyache)\b/giu],
 ["Fever",/\b(?:fever|feverish)\b/giu],
 ["Cough",/\bcough(?:ing|s)?\b/giu],
 ["Headache",/\bheadaches?\b/giu],
 ["Nausea",/\b(?:nausea|nauseous)\b/giu],
 ["Fatigue",/\b(?:fatigue|tired|exhausted)\b/giu],
 ["Vomiting",/\b(?:vomit(?:ed|ing|s)?|throwing up|threw up)\b/giu],
 ["Chest pain",/\b(?:chest (?:pain|pressure|tightness)|pain in (?:my|the) chest)\b/giu],
 ["Shortness of breath",/\b(?:shortness of breath|breathless(?:ness)?|difficulty breathing|trouble breathing|cannot breathe|can't breathe|dyspnea)\b/giu],
 ["Dizziness",/\b(?:dizz(?:y|iness)|lightheaded(?:ness)?)\b/giu],
 ["Sore throat",/\b(?:sore throat|throat pain)\b/giu],
 ["Diarrhea",/\b(?:diarrh(?:ea|oea)|loose stools)\b/giu],
 ["Light sensitivity",/\b(?:light sensitivity|sensitive to light|photophobia)\b/giu],
 ["Stiff neck",/\b(?:stiff neck|neck stiffness)\b/giu],
 ["Chills",/\bchills?\b/giu]
];
// A bounded lexical parser for fictional journaling, not a medical assessment.
// Explicitly distinguish negative/uncertain wording; conflicting mentions remain uncertain.
export function extract(input){
 const text=input.normalize('NFC').trim().replace(/[’‘]/g,"'");
 const states=new Map();
 const uncertainCue=/\b(?:not sure|unsure|uncertain|wonder(?:ing)? (?:if|whether)|maybe|possibly|possible|might|may|could|suspect(?:ed)?|question(?:able)?|history of|previously|used to|family history of|if|whether)\b/gi;
 const negativeCue=/\b(?:no|not|never|without|denies|denied|deny|negative for|free of|absence of|do(?:es)?n't|didn't|haven't|hasn't|hadn't)\b/gi;
 const positiveCue=/\b(?:i (?:have|had|feel|felt|am experiencing|experienced|developed|started)|now (?:have|has|having|with)|with|reports?|experiencing|developed)\b/gi;
 const last=(r,x)=>[...x.matchAll(r)].at(-1)?.index??-1;
 const clauses=text.split(/(?:[.!?;\n]+|\b(?:but|however|although|yet|except)\b|\band\s+(?=(?:i |no\b|not\b|maybe\b|possibly\b|denies\b|without\b)))/i);
 for(const clause of clauses){
  for(const [label,pattern] of selections){
   for(const m of clause.matchAll(pattern)){
    const before=clause.slice(0,m.index),after=clause.slice(m.index+m[0].length);
    const n=last(negativeCue,before),u=last(uncertainCue,before),a=last(positiveCue,before);
    let state='present';
    if(u>=0&&u>=n&&u>=a)state='uncertain';
    else if(n>=0&&n>=a)state='negated';
    // A comma after a cue can mean a list or a new statement; avoid asserting either.
    if(state!=='present'&&before.slice(Math.max(n,u)).includes(',')&&n!==-1)state='uncertain';
    if(/\bnot only\b/i.test(before))state='uncertain';
    if(/^\s*(?:is |was |has |had )?(?:absent|denied|negative|resolved|gone|ruled out|not present|not anymore|no longer)\b/i.test(after))state='negated';
    else if(/^\s*(?:\?|(?:is |was )?(?:possible|uncertain|questionable))/.test(after)||/\?\s*$/.test(text)&&clauses.length<=2)state='uncertain';
    if(/\b(?:not sure|don't know|unsure|wonder(?:ing)? (?:if|whether)|if|whether)\b/i.test(before))state='uncertain';
    if(!states.has(label))states.set(label,new Set());
    states.get(label).add(state);
   }
  }
 }
 const mentions=[],negated=[],uncertain=[];
 for(const [label] of selections){
  const v=states.get(label);if(!v)continue;
  if(v.size!==1||v.has('uncertain'))uncertain.push(label);
  else if(v.has('negated'))negated.push(label);else mentions.push(label);
 }
 const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7};
 const times=[];
 for(const m of text.matchAll(/\b(\d{1,3}|one|two|three|four|five|six|seven)(?:\s*(?:[-–]|to)\s*(\d{1,3}|one|two|three|four|five|six|seven))?\s*-?\s*(days?\b|weeks?\b|hours?\b)(\s+ago\b)?/giu)){
  const n=Number(m[1])||words[m[1].toLowerCase()],end=m[2]?(Number(m[2])||words[m[2].toLowerCase()]):null,unit=/week/i.test(m[3])?'week':/hour/i.test(m[3])?'hour':'day';
  if(n>0&&n<=365&&(!m[2]||(end>=n&&end<=365)))times.push(n+(end?'–'+end:'')+' '+unit+(n===1&&!end?'':'s')+(m[4]?' ago':''));
 }
 const durations=[...new Set(times)];
 return {mentions,negated,uncertain,duration:durations.length===1?durations[0]:null,durations};
}
function bytesType(bytes,type){
 const x=new Uint8Array(bytes);
 const has=(a)=>a.every((b,i)=>x[i]===b);
 if(type==='application/pdf')return has([37,80,68,70,45]);
 if(type==='image/png')return has([137,80,78,71,13,10,26,10]);
 if(type==='image/jpeg')return has([255,216,255]);
 try {return !new TextDecoder('utf-8',{fatal:true}).decode(x).includes(String.fromCharCode(0));}catch{return false;}
}
const safeFile=(name,ext)=>((name||'sample-report').replace(/\.[^.]+$/,'').replace(/[^a-zA-Z0-9_-]/g,'-').slice(0,55)||'sample-report')+'.'+ext;
function scanText(bytes){
 const rows=new TextDecoder().decode(bytes).split(/\r?\n/).slice(0,80);
 return rows.map(s=>s.match(/^([a-z][a-z0-9 ()%/-]{1,35})\s*[:,]\s*(-?\d+(?:\.\d+)?)\s*[,]?\s*([a-z0-9%/^ μµ.-]{0,20})\s*$/i))
  .filter(Boolean).slice(0,8).map(m=>({label:m[1].trim(),value:m[2],unit:m[3].trim()}));
}
function owner(request){
 const id=request.headers.get("oai-authenticated-user-id");
 return id&&id.length<=220?encodeURIComponent(id):null;
}
async function list(bucket,prefix){
 const out=await bucket.list({prefix,limit:100,include:['customMetadata']});
 const data=out.objects.map(x=>x.customMetadata).filter(m=>m?.stamp);
 if(!prefix.endsWith('/reports/')){
  const items=await Promise.all(data.map(m=>bucket.get(prefix+m.id)));
  const rows=await Promise.all(items.filter(Boolean).map(x=>x.json()));
  return rows.map(x=>{
   if(typeof x.input==='string'&&!hasNonLatinLetters(x.input)){const f=extract(x.input);return {...x,...f,mentions:JSON.stringify(f.mentions)};}
   return x.mentions?({...x,mentions:JSON.stringify(x.mentions)}):x;
  }).sort((a,b)=>b.stamp.localeCompare(a.stamp));
 }
 return data.sort((a,b)=>b.stamp.localeCompare(a.stamp));
}
const metricUnits={pressure:'mmHg',bmi:'kg/m²',weight:'kg',temperature:'°C',pulse:'bpm',systolic:'mmHg',diastolic:'mmHg',glucose:'mg/dL',oxygen:'%'};
const historyKinds=new Set(['Allergy','Medication','Condition','Procedure','Surgery','Hospitalization','Vaccination','Other']);
const isoDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
async function readSmallJson(req){
 if(!req.headers.get('Content-Type')?.includes('application/json'))throw new Error('Expected JSON.');
 const reader=req.body?.getReader(), decoder=new TextDecoder();
 if(!reader)throw new Error('Missing data.');
 let out='',length=0;
 for(;;){const {done,value}=await reader.read();if(done)break;length+=value.length;if(length>6000){await reader.cancel();throw new Error('This entry is too long.');}out+=decoder.decode(value,{stream:true});}
 return JSON.parse(out+decoder.decode());
}
function sameOrigin(req,url){
 const origin=req.headers.get('Origin');
 if(origin&&origin!==url.origin)return false;
 const f=req.headers.get('Sec-Fetch-Site');
 return f!=='cross-site';
}
// Trial adapter: only explicitly allowlisted fictional fixtures may be sent.
const trialCases=Object.freeze({
 'documented-example':{title:'Severe headache with light sensitivity and stiff neck',sex:'male',age:30,ids:['s_1193','s_488','s_418']},
 'cough-fever':{title:'Cough and fever',sex:'female',age:28,ids:['s_102','s_98']},
 'abdominal-pain':{title:'Abdominal pain for two days with nausea',sex:'male',age:35,ids:['s_13','s_1852','s_156']}
});
// Provider-documented general symptom IDs, not inferred diagnoses.
const dynamicCodes=Object.freeze({'Abdominal pain':'s_13',Fever:'s_98',Cough:'s_102',Headache:'s_21',Nausea:'s_156',Fatigue:'s_2100',Vomiting:'s_305','Chest pain':'s_50','Severe chest pain':'s_1197','Sudden chest pain':'s_1200','Shortness of breath':'s_88',Dizziness:'s_370','Sore throat':'s_20',Diarrhea:'s_8','Light sensitivity':'s_488','Stiff neck':'s_418',Chills:'s_81'});
function dynamicStart(p){
 if(!p||p.case!=='custom-fictional'||p.fictional!==true||Object.keys(p).length!==5||!Number.isInteger(p.age)||p.age<18||p.age>99||!['male','female'].includes(p.sex)||!Array.isArray(p.symptoms)||!p.symptoms.length||p.symptoms.length>10||p.symptoms.some(x=>typeof x!=='string'||!Object.hasOwn(dynamicCodes,x))||new Set(p.symptoms).size!==p.symptoms.length)return null;
 return {title:'Custom fictional scenario',sex:p.sex,age:p.age,ids:p.symptoms.map(x=>dynamicCodes[x])};
}
const trialInFlight=new Set();
async function infermedicaExample(env,caseId){
 const scenario=trialCases[caseId];
 const id=env.INFERMEDICA_APP_ID,key=env.INFERMEDICA_APP_KEY;
 if(typeof id!=='string'||!id.trim()||typeof key!=='string'||!key.trim())return err(503,'The trial credentials are not configured on the server.');
 const headers={'App-Id':id,'App-Key':key,'Interview-Id':crypto.randomUUID(),'Dev-Mode':'true','Content-Type':'application/json','Accept':'application/json'};
 const payload={sex:scenario.sex,age:{value:scenario.age},evidence:scenario.ids.map(id=>({id,choice_id:'present',source:'predefined'}))};
 const run=async path=>{
  const response=await fetch('https://api.infermedica.com/v3/'+path,{method:'POST',headers,body:JSON.stringify(payload),redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('Provider error');
  return response.json();
 };
 try{
  const assessment=await run('diagnosis');
  if(!Array.isArray(assessment?.conditions))throw new Error('Unexpected response');
  const triage=await run('triage');
  const levels=new Set(['emergency_ambulance','emergency','consultation_24','consultation','self_care']);
  if(!levels.has(triage?.triage_level))throw new Error('Unexpected response');
  const conditions=assessment.conditions.slice(0,5).map(x=>x?.common_name||x?.name).filter(x=>typeof x==='string'&&x.length>0&&x.length<=160);
  return json({source:'Infermedica',fictional:true,case:caseId,scenario:scenario.title,conditions,triage:triage.triage_level});
 }catch{return err(502,'The external trial API could not return a verified response. No result was generated.');}
}
// A temporary, server-bound fictional interview. Only provider-issued choices can be sent.
const interviewChoices=new Set(['present','absent','unknown']);
const interviewLimit=5;
const safeQuestionText=x=>typeof x==='string'&&x.trim().length>0&&x.length<=600;
function normalizeQuestion(q){
 if(!q||!['single','group_single','group_multiple'].includes(q.type)||!safeQuestionText(q.text)||!Array.isArray(q.items)||!q.items.length||q.items.length>16)return null;
 if(q.type==='single'&&q.items.length!==1)return null;
 const items=[];
 for(const item of q.items){
  if(!item||typeof item.id!=='string'||! /^(s|p|lt)_\d+$/.test(item.id)||!safeQuestionText(item.name)||!Array.isArray(item.choices)||items.some(x=>x.id===item.id))return null;
  const choices=item.choices.filter(c=>c&&interviewChoices.has(c.id)&&safeQuestionText(c.label)).map(c=>({id:c.id,label:c.label}));
  if(!choices.length||new Set(choices.map(c=>c.id)).size!==choices.length||(q.type==='group_single'&&!choices.some(c=>c.id==='present')))return null;
  items.push({id:item.id,name:item.name,choices});
 }
 return {type:q.type,text:q.text,items};
}
function validateAnswers(question,answers){
 if(!question||!Array.isArray(answers)||answers.length!==(question.type==='group_multiple'?question.items.length:1))return null;
 const seen=new Set(),out=[];
 for(const a of answers){
  if(!a||typeof a!=='object'||Object.keys(a).length!==2||!Number.isInteger(a.item)||a.item<0||a.item>=question.items.length||seen.has(a.item))return null;
  const item=question.items[a.item];
  if(!item.choices.some(c=>c.id===a.choice)||(question.type==='group_single'&&a.choice!=='present'))return null;
  seen.add(a.item);out.push({id:item.id,choice_id:a.choice});
 }
 return out;
}
async function conductInterview(env,state){
 const scenario=state.case==='custom-fictional'?state.scenario:trialCases[state.case];
 const headers={'App-Id':env.INFERMEDICA_APP_ID,'App-Key':env.INFERMEDICA_APP_KEY,'Interview-Id':state.interviewId,'Dev-Mode':'true','Content-Type':'application/json','Accept':'application/json'};
 const body=JSON.stringify({sex:scenario.sex,age:{value:scenario.age},evidence:state.evidence});
 const run=async path=>{
  const response=await fetch('https://api.infermedica.com/v3/'+path,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw new Error('Provider error');
  return response.json();
 };
 const assessment=await run('diagnosis');
 if(!Array.isArray(assessment?.conditions))throw Error('Unexpected response');
 const triage=await run('triage');
 if(!new Set(['emergency_ambulance','emergency','consultation_24','consultation','self_care']).has(triage?.triage_level))throw Error('Unexpected response');
 const question=normalizeQuestion(assessment.question);
 const stop=assessment.should_stop===true?'provider_complete':state.count>=interviewLimit?'demo_limit':!question?'no_supported_question':null;
 state.question=stop?null:question;
 return {source:'Infermedica',fictional:true,case:state.case,scenario:scenario.title,conditions:assessment.conditions.slice(0,5).map(x=>x?.common_name||x?.name).filter(x=>safeQuestionText(x)&&x.length<=160),triage:triage.triage_level,question:state.question?{type:question.type,text:question.text,items:question.items.map(({name,choices})=>({name,choices}))}:null,answered:state.count,stop,token:stop?null:state.token};
}

export async function handle(req,env){
 const url=new URL(req.url), path=url.pathname;
 if(path==='/'&&req.method==='GET')return ready(PAGE,{"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"});
 if(path==='/brand.svg'&&req.method==='GET')return ready(BRAND_SVG,{"Content-Type":"image/svg+xml; charset=utf-8"});
 if(path==='/ui.css'&&req.method==='GET')return ready(CSS,{"Content-Type":"text/css; charset=utf-8"});
 if(path==='/ui.js'&&req.method==='GET')return ready(UI,{"Content-Type":"text/javascript; charset=utf-8"});
 if(path==='/pdf.mjs'&&req.method==='GET')return ready(PDF_JS,{"Content-Type":"text/javascript; charset=utf-8"});
 if(path==='/pdf.worker.mjs'&&req.method==='GET')return ready(PDF_WORKER,{"Content-Type":"text/javascript; charset=utf-8"});
 if(path==='/pdf-license.txt'&&req.method==='GET')return ready(PDF_LICENSE,{"Content-Type":"text/plain; charset=utf-8"});
 if(path==='/demo-report.pdf'&&req.method==='GET')return ready(Uint8Array.from(atob(SAMPLE_PDF),c=>c.charCodeAt(0)),{"Content-Type":"application/pdf"});
 const actor=owner(req);
 if(!actor)return err(401,'Sign in with ChatGPT first.');
 if(!env.HG_RECORDS)return err(503,'Private records storage is not ready.');
 if(!sameOrigin(req,url))return err(403,'This request must come from the Health Genie website.');
 const bucket=env.HG_RECORDS,prefix='user/'+actor+'/';
 try{
  if(path==='/api/trial/assessment'&&req.method==='POST'){
   let p;try{p=await readSmallJson(req);}catch{return err(400,'Choose the fictional test case.');}
   if(!p||typeof p.case!=='string'||!Object.hasOwn(trialCases,p.case)||p.fictional!==true||Object.keys(p).length!==2)return err(400,'Only the listed fictional test cases are allowed.');
   if(typeof env.INFERMEDICA_APP_ID!=='string'||!env.INFERMEDICA_APP_ID.trim()||typeof env.INFERMEDICA_APP_KEY!=='string'||!env.INFERMEDICA_APP_KEY.trim())return err(503,'The trial credentials are not configured on the server.');
   if(trialInFlight.has(actor))return err(429,'A fictional test is already running.');
   trialInFlight.add(actor);
   try{
    const limitKey=prefix+'trial/'+new Date().toISOString().slice(0,10),stored=await bucket.get(limitKey);
    const used=stored?Number(await stored.json()):0;
    if(!Number.isInteger(used)||used<0||used>=5)return err(429,'Today’s five fictional trials have been used. Try again tomorrow.');
    await bucket.put(limitKey,JSON.stringify(used+1));
    return await infermedicaExample(env,p.case);
   }finally{trialInFlight.delete(actor);}
  }
  if(path==='/api/trial/symptom-review'&&req.method==='POST'){
   let p;try{p=await readSmallJson(req);}catch{return err(400,'Enter a fictional English symptom description.');}
   if(!p||p.fictional!==true||Object.keys(p).length!==2||typeof p.text!=='string'||p.text.trim().length<3||p.text.length>900||hasNonLatinLetters(p.text))return err(400,'Enter only fictional, non-identifying English text.');
   const result=extract(p.text);
   const mentions=result.mentions.filter(x=>Object.hasOwn(dynamicCodes,x));
   // Offer explicit chest-pain qualifiers for confirmation; do not infer a diagnosis.
   if(mentions.includes('Chest pain')){
    if(/\b(?:severe|crushing|intense)\s+chest pain\b/i.test(p.text))mentions.push('Severe chest pain');
    if(/\bsudden(?:ly)?\s+(?:(?:severe|crushing|intense)\s+)?chest pain\b/i.test(p.text))mentions.push('Sudden chest pain');
   }
   const safetyNotice=(mentions.includes('Chest pain')&&(mentions.includes('Shortness of breath')||mentions.includes('Dizziness')||mentions.includes('Severe chest pain')||mentions.includes('Sudden chest pain')))||(mentions.includes('Shortness of breath')&&/\bsevere\s+(?:difficulty breathing|shortness of breath)\b/i.test(p.text));
   return json({fictional:true,...result,mentions,safetyNotice});
  }
  if(path==='/api/trial/interview'&&req.method==='POST'){
   let p;try{p=await readSmallJson(req);}catch{return err(400,'Choose a fictional scenario.');}
   if(!p||p.fictional!==true)return err(400,'Only fictional interviews are allowed.');
   const dynamic=dynamicStart(p),starting=!!dynamic||(Object.keys(p).length===2&&typeof p.case==='string'&&Object.hasOwn(trialCases,p.case));
   const answering=Object.keys(p).length===3&&typeof p.token==='string'&&Array.isArray(p.answers);
   if(!starting&&!answering)return err(400,'Choose a fictional case or an offered answer.');
   if(!env.INFERMEDICA_APP_ID?.trim()||!env.INFERMEDICA_APP_KEY?.trim())return err(503,'The trial credentials are not configured on the server.');
   if(trialInFlight.has(actor))return err(429,'A fictional test is already running.');
   trialInFlight.add(actor);
   try{
    const sessionKey=prefix+'trial-interview/active';let state;
    if(starting){
     const scenario=dynamic||trialCases[p.case];
     state={case:p.case,...(dynamic?{scenario}:{}),interviewId:crypto.randomUUID(),count:0,evidence:scenario.ids.map((id,i)=>({id,choice_id:'present',source:i===0?'initial':'predefined'}))};
    }else{
     const item=await bucket.get(sessionKey);state=item?await item.json():null;
     if(!state||state.expires<=Date.now()||state.token!==p.token||!state.question||state.count>=interviewLimit)return err(409,'This fictional interview has ended or expired. Start a new one.');
     const answers=validateAnswers(state.question,p.answers);if(!answers)return err(400,'Select valid answers to the current question.');
     for(const entry of answers){state.evidence=state.evidence.filter(e=>e.id!==entry.id);state.evidence.push(entry);}
     state.count++;
    }
    const limitKey=prefix+'trial-interview/'+new Date().toISOString().slice(0,10),stored=await bucket.get(limitKey);
    const used=stored?Number(await stored.json()):0;
    if(!Number.isInteger(used)||used<0||used>=12)return err(429,'Today’s fictional interview limit has been reached.');
    await bucket.put(limitKey,JSON.stringify(used+1));
    // Rotate the turn token; never accept arbitrary evidence from the browser.
    state.token=crypto.randomUUID();state.expires=Date.now()+20*60*1000;
    let result;try{result=await conductInterview(env,state);}catch{return err(502,'Infermedica could not return a verified response. No new result was generated.');}
    if(result.stop)await bucket.delete(sessionKey);else await bucket.put(sessionKey,JSON.stringify(state));
    return json(result);
   }finally{trialInFlight.delete(actor);}
  }
  if(path==='/api/timeline'&&req.method==='GET'){
   const [notes,reports,metrics,history,profile]=await Promise.all([list(bucket,prefix+'notes/'),list(bucket,prefix+'reports/'),list(bucket,prefix+'metrics/'),list(bucket,prefix+'history/'),bucket.get(prefix+'profile')]);
   return json({notes,reports,metrics,history,profile:profile?await profile.json():null});
  }
  if(path==='/api/notes'&&req.method==='POST'){
   if(!req.headers.get('Content-Type')?.includes('application/json'))return err(415,'Expected a JSON note.');
   const reader=req.body?.getReader();
   if(!reader)return err(400,'Could not read the note.');
   let raw='',used=0;
   const decoder=new TextDecoder();
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    used+=value.length;
    if(used>6000){await reader.cancel();return err(413,'That note is too long.');}
    raw+=decoder.decode(value,{stream:true});
   }
   raw+=decoder.decode();
   if(raw.length>6000)return err(413,'That note is too long.');
   let p;
   try{p=JSON.parse(raw);}catch{return err(400,'Could not read the note.');}
   const input=typeof p?.input==='string'?p.input.trim():'';
   if(p?.fictional!==true||input.length<4||input.length>900)return err(400,'Enter 4–900 characters of fictional text and confirm demo use.');
   if(hasNonLatinLetters(input))return err(400,'Please write the symptom note in English.');
   const notes=await list(bucket,prefix+'notes/');
   if(notes.length>=LIMIT)return err(409,'Demo timeline is full. Delete an older note first.');
   const fields=extract(input),id=crypto.randomUUID(),stamp=new Date().toISOString();
   const data={id,stamp,input,...fields};
   await bucket.put(prefix+'notes/'+id,JSON.stringify(data),{customMetadata:{id,stamp}});
   return json(data,201);
  }
  if((path==='/api/metrics'||path==='/api/history'||path==='/api/profile')&&req.method==='POST'){
   let p;try{p=await readSmallJson(req);}catch{return err(400,'Could not read this entry.');}
   if(p?.fictional!==true)return err(400,'Use fictional demo data and confirm before saving.');
   const stamp=new Date().toISOString(), id=crypto.randomUUID();
   const mode=path.split('/').at(-1);
   if(mode==='profile'){
    const alias=typeof p.alias==='string'?p.alias.trim():'';
    if(hasNonLatinLetters(alias))return err(400,'Please use an English display alias.');
    if(alias.length>60)return err(400,'Keep the demo alias under 60 characters.');
    const data={alias};await bucket.put(prefix+'profile',JSON.stringify(data));return json(data);
   }
   const records=await list(bucket,prefix+mode+'/');
   if(records.length>=LIMIT)return err(409,'This demo list is full. Delete an older item first.');
   let data;
   if(mode==='metrics'){
    if(!Object.hasOwn(metricUnits,p.kind)||typeof p.value!=='number'||!Number.isFinite(p.value)||p.value<=0||p.value>9999||!isoDay(p.day))return err(400,'Choose a metric and enter a positive numerical reading and valid date.');
    const detail=typeof p.detail==='string'?p.detail.trim():'';
    if(hasNonLatinLetters(detail))return err(400,'Please write measurement notes in English.');
    if(detail.length>200)return err(400,'Keep measurement notes under 200 characters.');
    if(p.kind==='pressure'&&(!Number.isFinite(p.secondary)||p.secondary<=0||p.secondary>9999))return err(400,'Enter both blood pressure values.');
    data={id,stamp,kind:p.kind,value:p.value,secondary:p.kind==='pressure'?p.secondary:null,unit:metricUnits[p.kind],day:p.day,detail};
   }else{
    const title=typeof p.title==='string'?p.title.trim():'',detail=typeof p.detail==='string'?p.detail.trim():'';
    if(hasNonLatinLetters(title+' '+detail))return err(400,'Please write medical history in English.');
    if(!historyKinds.has(p.kind)||!title||title.length>100||detail.length>650||!isoDay(p.day))return err(400,'Enter a category, title, and valid date.');
    data={id,stamp,kind:p.kind,title,detail,day:p.day};
   }
   await bucket.put(prefix+mode+'/'+id,JSON.stringify(data),{customMetadata:{id,stamp}});return json(data,201);
  }
  if(path==='/api/reports'&&req.method==='POST'){
   const type=(req.headers.get('Content-Type')||'').split(';')[0];
   if(!types[type])return err(415,'Use a fictional PDF, PNG, JPEG, TXT or CSV report.');
   if(req.headers.get('X-Fictional-Demo')!=='yes')return err(400,'Confirm this is a fictional report.');
   const size=Number(req.headers.get('Content-Length')||0);
   if(size>MAX)return err(413,'Use a file under 4 MB.');
   const reader=req.body?.getReader();
   if(!reader)return err(400,'Choose a report first.');
   const pieces=[];let total=0;
   for(;;){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX){await reader.cancel();return err(413,'Use a file under 4 MB.');}pieces.push(value);}
   const bytes=new Uint8Array(total);let offset=0;
   for(const piece of pieces){bytes.set(piece,offset);offset+=piece.length;}
   if(!total||!bytesType(bytes,type))return err(400,'The file contents do not match the selected format.');
   if((type==='text/plain'||type==='text/csv')&&hasNonLatinLetters(new TextDecoder().decode(bytes)))return err(400,'Please upload an English text or CSV report.');
   const reports=await list(bucket,prefix+'reports/');
   if(reports.length>=LIMIT)return err(409,'Demo report shelf is full. Delete an older report first.');
   const id=crypto.randomUUID(), stamp=new Date().toISOString(),name=safeFile(req.headers.get('X-Report-Name'),types[type]);
   let extracted=(type==='text/plain'||type==='text/csv')?scanText(bytes):[];
   if(type==='application/pdf'){
    const header=req.headers.get('X-Pdf-Text');
    if(header&&header.length<=3200){
     try{extracted=scanText(Uint8Array.from(atob(header),c=>c.charCodeAt(0)));}catch{}
    }
   }
   const meta={id,stamp,name,type,size:String(bytes.length),extracted:JSON.stringify(extracted)};
   await bucket.put(prefix+'reports/'+id,bytes,{customMetadata:meta});
   return json(meta,201);
  }
  const m=path.match(/^\/api\/(notes|reports|metrics|history)\/([^/]+)$/);
  if(m&&leaf.test(m[2])){
   const key=prefix+m[1]+'/'+m[2];
   if(req.method==='DELETE'){await bucket.delete(key);return json({ok:true});}
   if(req.method==='GET'&&m[1]==='reports'){
    const file=await bucket.get(key);
    if(!file)return err(404,'Report not found.');
    return ready(file.body,{"Content-Type":"application/octet-stream","Content-Disposition":'attachment; filename="'+(file.customMetadata?.name??'sample-report')+'"',"X-Download-Options":"noopen"});
   }
  }
  return err(404,'This page or action was not found.');
 }catch{return err(503,'Could not complete the request. Please try again.');}
}
export default {fetch:handle};
