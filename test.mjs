import assert from 'node:assert/strict';
import {handle,extract} from './worker/index.js';
const map=new Map();
const env={HG_RECORDS:{
 async put(k,v,o){map.set(k,{v,customMetadata:o?.customMetadata})},
 async get(k){const x=map.get(k);return x?{...x,body:x.v,json:()=>JSON.parse(x.v)}:null},
 async delete(k){map.delete(k)},
 async list(o){return {objects:[...map].filter(([k])=>k.startsWith(o.prefix)).map(([,x])=>({customMetadata:x.customMetadata}))}},
}};
const base='https://example.test';
const send=(p,{owner='test-user-one',...opts}={})=>handle(new Request(base+p,{...opts,headers:{...(owner?{'oai-authenticated-user-id':owner}:{}),...opts.headers}}),env);
const data=async(p,o)=>{const r=await send(p,o);return [r.status,await r.json()]};
assert.deepEqual(extract('I have had stomach pain for two days.'),{mentions:['Abdominal pain'],negated:[],uncertain:[],duration:'2 days',durations:['2 days']});
assert.deepEqual(extract('Fever and cough for 1 week'),{mentions:['Fever','Cough'],negated:[],uncertain:[],duration:'1 week',durations:['1 week']});
const cases=[
 ['No fever or cough, but I have a headache for 2 hours.', ['Headache'],['Fever','Cough'],[],['2 hours']],
 ['Maybe nausea, but I have fatigue.', ['Fatigue'],[],['Nausea'],[]],
 ['No fever. I have fever now.', [],[],['Fever'],[]],
 ['I have a cough for two days and a headache for 3 hours.', ['Cough','Headache'],[],[],['2 days','3 hours']],
 ["I'm not sure if I have fever.", [],[],['Fever'],[]],
 ['Cough resolved. Headache for 1 day.', ['Headache'],['Cough'],[],['1 day']],
 ['No fever, cough.', [],['Fever'],['Cough'],[]],
 ['Cough 2 days ago.', ['Cough'],[],[],['2 days ago']],
 ['Fever for 2-3 days.', ['Fever'],[],[],['2–3 days']]
];
for(const [input,mentions,negated,uncertain,durations] of cases){
 const r=extract(input);assert.deepEqual(r,{mentions,negated,uncertain,duration:durations.length===1?durations[0]:null,durations},input);
}
assert.equal((await send('/api/timeline',{owner:null})).status,401);
assert.equal((await send('/api/timeline',{headers:{Origin:'https://different.test'}})).status,403);
assert.equal((await send('/')).status,200);
assert.equal((await send('/ui.js')).status,200);
const write={method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:'I have had stomach pain for two days.',fictional:true})};
assert.equal((await send('/api/notes',{...write,body:JSON.stringify({input:'a note',fictional:false})})).status,400);
assert.equal((await send('/api/notes',{...write,body:JSON.stringify({input:'ரெண்டு நாளா வயிறு வலிக்குது',fictional:true})})).status,400);
assert.equal((await send('/api/reports',{method:'POST',headers:{'Content-Type':'text/plain','X-Fictional-Demo':'yes'},body:'தமிழ் அறிக்கை'})).status,400);
const [noteStatus,note]=await data('/api/notes',write);assert.equal(noteStatus,201);
const [reportStatus,report]=await data('/api/reports',{method:'POST',headers:{'Content-Type':'text/csv','X-Fictional-Demo':'yes','X-Report-Name':'example.csv'},body:'Hemoglobin,13.4,g/dL\n'});
assert.equal(reportStatus,201);assert.equal(JSON.parse(report.extracted)[0].value,'13.4');
const rt=await send('/api/reports/'+report.id);assert.equal(rt.status,200);assert.equal(await rt.text(),'Hemoglobin,13.4,g/dL\n');
assert.equal((await send('/api/reports/'+report.id,{owner:'separate-user'})).status,404);
await send('/api/reports/'+report.id,{method:'DELETE',owner:'separate-user'});
assert.equal((await send('/api/reports/'+report.id)).status,200);
const [,privateData]=await data('/api/timeline');assert.equal(privateData.notes[0].input,'I have had stomach pain for two days.');assert.equal(privateData.reports.length,1);
const [,negativeNote]=await data('/api/notes',{...write,body:JSON.stringify({input:'No cough, but maybe nausea.',fictional:true})});
const negSaved=(await data('/api/timeline'))[1].notes.find(x=>x.id===negativeNote.id);assert.deepEqual(JSON.parse(negSaved.mentions),[]);assert.deepEqual(negSaved.negated,['Cough']);assert.deepEqual(negSaved.uncertain,['Nausea']);await send('/api/notes/'+negativeNote.id,{method:'DELETE'});
assert.deepEqual((await data('/api/timeline',{owner:'separate-user'}))[1],{notes:[],reports:[],metrics:[],history:[],profile:null});
await send('/api/notes/'+note.id,{method:'DELETE'});await send('/api/reports/'+report.id,{method:'DELETE'});
assert.deepEqual((await data('/api/timeline'))[1],{notes:[],reports:[],metrics:[],history:[],profile:null});
assert.equal((await send('/api/reports',{method:'POST',headers:{'Content-Type':'application/pdf','X-Fictional-Demo':'yes'},body:'not a pdf'})).status,400);
const fixture=await send('/demo-report.pdf');assert.equal(fixture.status,200);
const fixtureBytes=await fixture.arrayBuffer();
const [pdfStatus,pdf]=await data('/api/reports',{method:'POST',headers:{'Content-Type':'application/pdf','X-Fictional-Demo':'yes','X-Report-Name':'fictional.pdf','X-Pdf-Text':btoa('Glucose: 92 mg/dL')},body:fixtureBytes});
assert.equal(pdfStatus,201);assert.equal(JSON.parse(pdf.extracted)[0].label,'Glucose');
assert.deepEqual(new Uint8Array(await (await send('/api/reports/'+pdf.id)).arrayBuffer()),new Uint8Array(fixtureBytes));
assert.equal((await send('/pdf.worker.mjs')).status,200);
const postJson=(obj,owner)=>({method:'POST',owner,headers:{'Content-Type':'application/json'},body:JSON.stringify(obj)});
const [metricCode,metric]=await data('/api/metrics',postJson({kind:'pressure',value:117,secondary:79,day:'2026-12-19',detail:'Test fixture',fictional:true}));
assert.equal(metricCode,201);assert.equal(metric.secondary,79);
const [historyCode,rec]=await data('/api/history',postJson({kind:'Allergy',title:'Fictional test record',detail:'A test note',day:'2026-12-19',fictional:true}));
assert.equal(historyCode,201);
assert.equal((await data('/api/profile',postJson({alias:'Fictional profile',fictional:true})))[0],200);
assert.equal((await data('/api/metrics',postJson({kind:'pressure',value:117,day:'2026-12-19',fictional:true})))[0],400);
assert.equal((await data('/api/history',postJson({kind:'Other',title:'record',day:'2026-02-31',fictional:true})))[0],400);
let saved=(await data('/api/timeline'))[1];assert.equal(saved.metrics[0].secondary,79);assert.equal(saved.history[0].title,'Fictional test record');assert.equal(saved.profile.alias,'Fictional profile');
assert.deepEqual((await data('/api/timeline',{owner:'separate-user'}))[1],{notes:[],reports:[],metrics:[],history:[],profile:null});
await send('/api/metrics/'+metric.id,{method:'DELETE',owner:'separate-user'});
assert.equal((await data('/api/timeline'))[1].metrics.length,1);
assert.equal((await send('/api/metrics/'+metric.id,{method:'DELETE'})).status,200);
assert.equal((await send('/api/history/'+rec.id,{method:'DELETE'})).status,200);
saved=(await data('/api/timeline'))[1];assert.equal(saved.metrics.length,0);assert.equal(saved.history.length,0);
const page=await (await send('/')).text();
assert.match(page,/id="sign-in"[^>]*class="primary sign"/);
const css=await (await send('/ui.css')).text();
assert(css.includes('--logo-blue:#12a8db')&&css.includes('--action-blue:#10a5df')&&css.includes('.primary:not(.sign){background:var(--action-blue);'));
assert.match(page,/class="primary" href="#symptoms">Check Symptoms/);
assert.match(page,/class="primary" id="save-note"[^>]*>Review and Save Note/);
assert.match(page,/id="upload" class="primary"[^>]*>Upload Report/);
const logoResponse=await send('/brand.svg');assert.equal(logoResponse.status,200);
assert.match(logoResponse.headers.get('content-type'),/image\/svg\+xml/);
assert.match(await logoResponse.text(),/viewBox="48 16 70 70".*data:image\/png;base64,/);
assert(page.includes('class="brand-art" src="/brand.svg"')&&page.includes('rel="icon" href="/brand.svg"'));
for(const section of ['dashboard','symptoms','reports','metrics','history','privacy'])assert(page.includes('data-nav="'+section+'"'));
assert(!/Medical Offline|AI Active|Try a Sample PDF|Try an example|[\u0B80-\u0BFF]/i.test(page));
console.log('Passed: English symptom and duration, gated requests, save/reload, real file round-trip, separate accounts, delete, file validation, six-screen shell, metric/history/profile persistence and isolation.');

// Trial adapter: only fictional, fixed inputs may reach the provider.
const fictionalTrial={case:'documented-example',fictional:true};
const testTrial=(body=fictionalTrial,owner='trial-user')=>send('/api/trial/assessment',postJson(body,owner));
assert.equal((await testTrial(fictionalTrial,null)).status,401);
assert.equal((await testTrial({...fictionalTrial,input:'Do not send private text'})).status,400);
assert.equal((await testTrial()).status,503);
const origFetch=globalThis.fetch;
let calls=[];
try {
 env.INFERMEDICA_APP_ID='mock-app-id';env.INFERMEDICA_APP_KEY='mock-api-key';
 globalThis.fetch=async(url,options)=>{
  calls.push(url);
  assert.equal(options.headers['App-Id'],'mock-app-id');
  assert.equal(options.headers['App-Key'],'mock-api-key');
  assert.equal(options.headers['Dev-Mode'],'true');
  assert.equal(options.redirect,'error');
  const sent=JSON.parse(options.body);
  assert.ok([30,28,35].includes(sent.age.value));
  const expected={30:['s_1193','s_488','s_418'],28:['s_102','s_98'],35:['s_13','s_1852','s_156']};
  assert.deepEqual(sent.evidence.map(x=>x.id),expected[sent.age.value]);
  assert.ok(sent.evidence.every(x=>x.choice_id==='present'&&x.source==='predefined'));
  assert.deepEqual(Object.keys(sent).sort(),['age','evidence','sex']);
  if(url.endsWith('/diagnosis'))return Response.json({conditions:[{name:'Fictional response',probability:.5}]});
  assert.ok(url.endsWith('/triage'));return Response.json({triage_level:'consultation'});
 };
 const testResponse=await testTrial();
 assert.equal(testResponse.status,200);
 assert.deepEqual(await testResponse.json(),{source:'Infermedica',fictional:true,case:'documented-example',scenario:'Severe headache with light sensitivity and stiff neck',conditions:['Fictional response'],triage:'consultation'});
 assert.equal(calls.length,2);
 assert.equal((await testTrial({...fictionalTrial,input:'not allowed'})).status,400);
 assert.equal(calls.length,2);
 for(const caseId of ['cough-fever','abdominal-pain']){
  const res=await testTrial({case:caseId,fictional:true},'scenario-user');
  assert.equal(res.status,200);assert.equal((await res.json()).case,caseId);
 }
 assert.equal(calls.length,6);
 for(const caseId of ['unknown','__proto__','constructor']){
  assert.equal((await testTrial({case:caseId,fictional:true})).status,400);
 }
 assert.equal(calls.length,6);
 // Provider errors fail closed; no result or credential echo.
 globalThis.fetch=async()=>new Response('mock-api-key',{status:403});
 const failure=await testTrial();assert.equal(failure.status,502);
 const failureText=await failure.text();assert(!failureText.includes('mock-api-key'));assert(!failureText.includes('conditions'));
 for(let n=0;n<3;n++)assert.equal((await testTrial()).status,502);
 assert.equal((await testTrial()).status,429);
 assert.equal((await testTrial(fictionalTrial,'separate-trial-user')).status,502);
} finally {
 globalThis.fetch=origFetch;
 delete env.INFERMEDICA_APP_ID;delete env.INFERMEDICA_APP_KEY;
}
assert.match(page,/id="trial-case"/);
assert.match(page,/Infermedica developer trial \(fictional case only\)/);
console.log('Passed: authenticated fictional-only trial route, no user journal data sent, server credentials not returned, errors fail closed, per-account daily limit.');

// Provider-driven fictional interviews: server validates each offered answer and preserves evidence.
const interview=(body,owner='interview-user')=>send('/api/trial/interview',postJson(body,owner));
const start={case:'cough-fever',fictional:true};
assert.equal((await interview(start,null)).status,401);
assert.equal((await interview({...start,note:'personal'})).status,400);
assert.equal((await interview(start)).status,503);
const choices=[{id:'present',label:'Yes'},{id:'absent',label:'No'},{id:'unknown',label:'Not known'}];
const questions=[
 {type:'single',text:'Question one',items:[{id:'s_156',name:'A fictional symptom',choices}]},
 {type:'group_single',text:'Question two',items:[{id:'s_99',name:'Option 1',choices},{id:'s_100',name:'Option 2',choices}]},
 {type:'group_multiple',text:'Question three',items:[{id:'s_21',name:'Option 1',choices},{id:'s_13',name:'Option 2',choices}]}
];
let round=0,interviewIds=[],bodies=[];
try{
 env.INFERMEDICA_APP_ID='mock-app-id';env.INFERMEDICA_APP_KEY='mock-api-key';
 globalThis.fetch=async(url,options)=>{
  assert.equal(options.headers['Dev-Mode'],'true');assert.equal(options.headers['App-Key'],'mock-api-key');
  let sent=JSON.parse(options.body);assert.deepEqual(Object.keys(sent).sort(),['age','evidence','sex']);
  assert.equal(sent.sex,'female');assert.equal(sent.age.value,28);
  if(url.endsWith('/diagnosis')){
   bodies.push(sent);interviewIds.push(options.headers['Interview-Id']);
   const question=questions[round++]||null;
   return Response.json({conditions:[{name:'Provider mock condition'}],question,should_stop:!question});
  }
  assert.ok(url.endsWith('/triage'));return Response.json({triage_level:'consultation'});
 };
 let r=await interview(start),d=await r.json();assert.equal(r.status,200);assert.equal(d.question.type,'single');assert.equal(d.answered,0);
 assert.equal(d.question.items[0].id,undefined);assert.equal(bodies[0].evidence[0].source,'initial');
 const first={token:d.token,fictional:true,answers:[{item:0,choice:'absent'}]};
 assert.equal((await interview(first,'other-user')).status,409);
 assert.equal((await interview({...first,answers:[{item:0,choice:'absent',id:'s_123'}]})).status,400);
 assert.equal((await interview({...first,answers:[{item:99,choice:'present'}]})).status,400);
 r=await interview(first);d=await r.json();assert.equal(r.status,200);assert.equal(d.question.type,'group_single');assert.equal(d.answered,1);assert.notEqual(d.token,first.token);
 assert.deepEqual(bodies[1].evidence.at(-1),{id:'s_156',choice_id:'absent'});assert.equal((await interview(first)).status,409);
 assert.equal((await interview({token:d.token,fictional:true,answers:[{item:1,choice:'absent'}]})).status,400);
 r=await interview({token:d.token,fictional:true,answers:[{item:1,choice:'present'}]});d=await r.json();assert.equal(d.question.type,'group_multiple');
 assert.equal((await interview({token:d.token,fictional:true,answers:[{item:0,choice:'present'}]})).status,400);
 assert.equal((await interview({token:d.token,fictional:true,answers:[{item:0,choice:'present'},{item:0,choice:'absent'}]})).status,400);
 const finish={token:d.token,fictional:true,answers:[{item:0,choice:'unknown'},{item:1,choice:'absent'}]};
 r=await interview(finish);d=await r.json();assert.equal(d.stop,'provider_complete');assert.equal(d.token,null);assert.equal(d.answered,3);
 assert.equal(new Set(interviewIds).size,1);assert.equal(bodies[3].evidence.length,6);
 assert.equal((await interview(finish)).status,409);assert.ok(!map.has('user/interview-user/trial-interview/active'));
 assert.equal(JSON.stringify(d).includes('mock-api-key'),false);
 globalThis.fetch=async()=>new Response('mock-api-key',{status:403});
 r=await interview(start);assert.equal(r.status,502);assert.ok(!(await r.text()).includes('mock-api-key'));
}finally{globalThis.fetch=origFetch;delete env.INFERMEDICA_APP_ID;delete env.INFERMEDICA_APP_KEY;}
assert.match(page,/Start Fictional Interview/);
console.log('Passed: provider-driven single and grouped questions, answer validation, evidence accumulation, replay/account isolation, stop and failure handling.');

// Dynamic fictional text becomes reviewed features; the provider receives structured codes only.
const review=(body,owner='dynamic-user')=>send('/api/trial/symptom-review',postJson(body,owner));
assert.equal((await review({text:'Fever',fictional:false})).status,400);
let rr=await review({text:'I have had fever for 3 days, but no cough.',fictional:true});
let rev=await rr.json();assert.equal(rr.status,200);assert.deepEqual(rev.mentions,['Fever']);assert.deepEqual(rev.negated,['Cough']);assert.deepEqual(rev.durations,['3 days']);
rr=await review({text:'Sudden crushing chest pain and severe difficulty breathing and dizziness.',fictional:true});rev=await rr.json();assert.deepEqual(rev.mentions,['Chest pain','Shortness of breath','Dizziness','Severe chest pain','Sudden chest pain']);assert.equal(rev.safetyNotice,true);
const custom={case:'custom-fictional',fictional:true,age:30,sex:'male',symptoms:['Fever','Cough']};
assert.equal((await interview({...custom,symptoms:['s_98']})).status,400);
assert.equal((await interview({...custom,age:12})).status,400);
assert.equal((await interview({...custom,input:'never send this'})).status,400);
try{
 env.INFERMEDICA_APP_ID='mock-app-id';env.INFERMEDICA_APP_KEY='mock-api-key';
 globalThis.fetch=async(url,options)=>{
  const sent=JSON.parse(options.body);assert.deepEqual(Object.keys(sent).sort(),['age','evidence','sex']);
  assert.deepEqual(sent.evidence.map(e=>e.id),['s_98','s_102']);
  if(url.endsWith('/diagnosis'))return Response.json({conditions:[{common_name:'Fictional mock'}],question:null,should_stop:true});
  return Response.json({triage_level:'consultation'});
 };
 const r=await interview(custom,'custom-user'),d=await r.json();assert.equal(r.status,200);assert.equal(d.case,'custom-fictional');assert.equal(d.stop,'provider_complete');
}finally{globalThis.fetch=origFetch;delete env.INFERMEDICA_APP_ID;delete env.INFERMEDICA_APP_KEY;}
assert.match(page,/Evaluate Symptoms/);
console.log('Passed: fictional free-text review, negation, reference warning-sign extraction, confirmed code allowlist, age/sex validation and provider payload minimization.');
