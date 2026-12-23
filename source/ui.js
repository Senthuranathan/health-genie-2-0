'use strict';
const $=id=>document.getElementById(id);
let notes=[],reports=[],metrics=[],historyRows=[],profile=null,signedIn=false,busy=false,loaded=false,droppedReport=null,metricKind='pressure',historyKind='All';
const safe=(v='')=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=s=>new Intl.DateTimeFormat('en',{dateStyle:'medium',timeStyle:'short'}).format(new Date(s));
const parse=x=>{if(Array.isArray(x))return x;try{return JSON.parse(x||'[]')}catch{return []}};
const timing=x=>parse(x.durations).join('; ')||x.duration||'Not captured';
const tagText=x=>parse(x).join(', ')||'None identified';
function status(msg,error=false){const o=$('global');o.textContent=msg;o.hidden=false;o.classList.toggle('error',error);}
async function api(path,options){
 const resp=await fetch(path,options),out=await resp.json().catch(()=>({error:'The server did not return a result.'}));
 if(!resp.ok){const e=new Error(out.error||'Could not complete this action.');e.status=resp.status;throw e}
 return out;
}
function working(value){
 busy=value;
 $('save-note').disabled=busy||!signedIn;
 $('upload').disabled=busy||!signedIn;
 for(const id of ['metric-open','history-open','profile-save','export-workspace','run-trial','trial-case','start-interview','interview-next','evaluate-symptoms'])$(id).disabled=busy||!signedIn;
}
const hasNonLatinLetters=text=>/\p{L}/u.test(String(text??'').replace(/\p{Script=Latin}/gu,''));
const noteDisplay=x=>hasNonLatinLetters(x?.input)?'Original note is not shown in the English-only view.':x?.input;
const englishNotes=()=>notes.filter(x=>!hasNonLatinLetters(x.input));
const englishTitle=(text,fallback)=>hasNonLatinLetters(text)?fallback:text;
function match(latest){
 const wanted=parse(latest.mentions);
 return englishNotes().filter(row=>row.id!==latest.id).map(row=>({row,common:parse(row.mentions).filter(x=>wanted.includes(x))})).filter(x=>x.common.length);
}
function replay(){
 $('notes').innerHTML=notes.length?notes.map(x=>'<article class="record"><div class="line"><strong>'+safe(date(x.stamp))+'</strong><button type="button" class="del" data-delete="notes/'+safe(x.id)+'">Delete note</button></div><p>'+safe(noteDisplay(x))+'</p>'+((x.duration||parse(x.durations).length)&&!hasNonLatinLetters(x.input)?'<small>Time wording: '+safe(timing(x))+'</small>':'')+'</article>').join(''):'<p class="empty">No notes yet. Add one above.</p>';
 $('report-list').innerHTML=reports.length?reports.map(x=>{
  const extracted=parse(x.extracted);
  return '<article class="record"><div class="line"><strong>'+safe(x.name)+'</strong><button type="button" class="del" data-delete="reports/'+safe(x.id)+'">Delete report</button></div><small>'+safe(date(x.stamp))+' · '+Math.max(1,Math.ceil(Number(x.size)/1024))+' KB</small><a href="/api/reports/'+safe(x.id)+'">Download original</a>'+(extracted.length?'<p><strong>Extracted rows, not interpreted</strong></p><ul>'+extracted.map(m=>'<li>'+safe(m.label)+': '+safe(m.value)+' '+safe(m.unit)+'</li>').join('')+'</ul>':'<p class="cue">Stored as a document. No values were interpreted.</p>')+'</article>';
 }).join(''):'<p class="empty">No reports yet. Upload a fictional test report to get started.</p>';
 const latest=englishNotes()[0];
 $('download-summary').disabled=!latest;
 if(!latest){$('summary').innerHTML='<p class="empty">Save an English note to see its summary.</p>';return;}
 const mentions=parse(latest.mentions),related=match(latest);
 $('summary').innerHTML='<div class="record"><strong>Latest note</strong><small>'+safe(date(latest.stamp))+'</small><p>'+safe(latest.input)+'</p><p><strong>Time wording (not assigned to specific symptoms):</strong> '+safe(timing(latest))+'</p><p><strong>Unqualified mentions:</strong> '+(mentions.length?mentions.map(x=>'<span class="tag">'+safe(x)+'</span>').join(' '):'No terms identified')+'</p><p><strong>Negated or resolved wording:</strong> '+safe(tagText(latest.negated))+'</p><p><strong>Uncertain or conflicting wording:</strong> '+safe(tagText(latest.uncertain))+'</p></div><p><strong>Earlier notes with overlapping unqualified mentions</strong></p>'+(related.length?'<ul>'+related.slice(0,6).map(x=>'<li>'+safe(date(x.row.stamp))+': '+safe(x.common.join(', '))+'</li>').join('')+'</ul>':'<p class="cue">No overlap found in saved notes. This does not rule out a medical condition.</p>')+'<p class="cue">Review the original note. These lexical labels can be wrong and do not establish whether a symptom is present or absent.</p>';
}
async function refresh(){
 try{const d=await api('/api/timeline');notes=d.notes;reports=d.reports;metrics=d.metrics||[];historyRows=d.history||[];profile=d.profile||null;signedIn=true;$('account').textContent='Private workspace';$('sign-in').hidden=true;replay();renderModules();}
 catch(e){signedIn=false;$('sign-in').hidden=e.status!==401;$('account').textContent=e.status===401?'Sign-in required':'Not connected';status(e.message,true);}
 finally{working(false);loaded=true;showScreen();}
}
$('entry').onsubmit=async ev=>{
 ev.preventDefault();
 if(busy||!signedIn)return;
 if(!$('note-fiction').checked){status('Confirm that the note is fictional before saving.',true);return;}
 working(true);
 try{await api('/api/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({input:$('input').value,fictional:true})});$('input').value='';$('note-fiction').checked=false;status('Note saved to your timeline.');await refresh();}
 catch(e){status(e.message,true);}
 finally{working(false);}
};
const fileType=f=>({'pdf':'application/pdf','txt':'text/plain','csv':'text/csv','png':'image/png','jpg':'image/jpeg','jpeg':'image/jpeg'})[f.name.split('.').at(-1).toLowerCase()];
async function extractPdf(file){
 let task;
 try{
  const lib=await import('/pdf.mjs');
  lib.GlobalWorkerOptions.workerSrc='/pdf.worker.mjs';
  task=lib.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,disableFontFace:true,useWorkerFetch:false,enableXfa:false});
  const pdf=await task.promise;
  const lines=[];
  for(let page=1;page<=Math.min(3,pdf.numPages);page++){
   const workerPage=await pdf.getPage(page),content=await workerPage.getTextContent();
   let current='',lastY;
   for(const item of content.items){
    if(typeof item.str!=='string')continue;
    const y=item.transform?.[5];
    if(current&&((Number.isFinite(y)&&Number.isFinite(lastY)&&Math.abs(y-lastY)>2)||current.length>160)){
     lines.push(current.trim());current='';
    }
    current+=(current?' ':'')+item.str;
    lastY=y;
    if(item.hasEOL){lines.push(current.trim());current='';}
   }
   if(current)lines.push(current.trim());
  }
  const rows=lines.filter(x=>/^[a-z][a-z0-9 ()%/-]{1,35}\s*:\s*-?\d/i.test(x)).slice(0,10);
  const bytes=new TextEncoder().encode(rows.join('\n'));
  return bytes.length<=2350?btoa(String.fromCharCode(...bytes)):'';
 }catch{return '';}finally{if(task)await task.destroy().catch(()=>{});}
}
async function upload(file){
 if(!file){status('Choose a fictional report first.',true);return;}
 const type=fileType(file);
 if(!type){status('Choose a PDF, PNG, JPEG, TXT or CSV file.',true);return;}
 if(file.size>4*1024*1024){status('Choose a file under 4 MB.',true);return;}
 working(true);
 try{
  const headers={'Content-Type':type,'X-Report-Name':file.name.replace(/[^a-zA-Z0-9._-]/g,'-'),'X-Fictional-Demo':'yes'};
  if(type==='application/pdf'){
    status('Reading text from the first three PDF pages…');
    const value=await extractPdf(file);
    if(value)headers['X-Pdf-Text']=value;
  }
  await api('/api/reports',{method:'POST',headers,body:file});
  $('file').value='';droppedReport=null;$('file-name').hidden=true;$('report-fiction').checked=false;status('Report uploaded and saved.');await refresh();
 }catch(e){status(e.message,true);}finally{working(false);}
}
$('report-form').onsubmit=ev=>{
 ev.preventDefault();if(busy||!signedIn)return;
 if(!$('report-fiction').checked){status('Confirm that the report is fictional before uploading.',true);return;}
 upload(droppedReport||$('file').files[0]);
};
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('button[data-delete]');if(!b||busy||!signedIn||!confirm('Delete this saved demo item?'))return;
 working(true);
 try{await api('/api/'+b.dataset.delete,{method:'DELETE'});status('Item deleted.');await refresh();}
 catch(e){status(e.message,true);}finally{working(false);}
});
$('download-summary').onclick=()=>{
 const n=englishNotes()[0];if(!n)return;
 const data=['Health Genie 2.0 – fictional demo summary',date(n.stamp),'','Latest self-reported note:',n.input,'Time wording (not assigned to specific symptoms): '+timing(n),'Unqualified mentions: '+tagText(n.mentions),'Negated or resolved wording: '+tagText(n.negated),'Uncertain or conflicting wording: '+tagText(n.uncertain),'','Earlier notes with overlapping unqualified mentions:',...match(n).slice(0,6).map(x=>date(x.row.stamp)+' '+x.common.join(', ')),'','Report filenames (files are not included):',...reports.map(x=>x.name),'','Not a medical assessment or diagnosis.'].join('\n');
 const url=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');
 a.href=url;a.download='health-genie-summary.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
const labels={pressure:['Blood Pressure','mmHg'],pulse:['Heart Rate','bpm'],glucose:['Blood Glucose','mg/dL'],oxygen:['Oxygen Saturation','%'],temperature:['Body Temperature','°C'],weight:['Weight','kg'],bmi:['Body Mass Index','kg/m²'],systolic:['Systolic','mmHg'],diastolic:['Diastolic','mmHg']};
const available=['pressure','pulse','glucose','oxygen','temperature','weight','bmi'];
const categories=['All','Condition','Medication','Allergy','Surgery','Hospitalization','Vaccination','Other'];
const screenIds=['dashboard','symptoms','reports','metrics','history','privacy'];
const valueText=x=>safe(x.secondary==null?x.value:x.value+' / '+x.secondary)+' '+safe(x.unit);
const localToday=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const newer=(a,b)=>b.day.localeCompare(a.day)||b.stamp.localeCompare(a.stamp);
function showScreen(){
 const hash=location.hash.slice(1),current=screenIds.includes(hash)?hash:'dashboard';
 $('loading').hidden=loaded;
 for(const id of screenIds)$(id).hidden=!loaded||id!==current;
 for(const anchor of document.querySelectorAll('[data-nav]')) {
   if(anchor.dataset.nav===current)anchor.setAttribute('aria-current','page');else anchor.removeAttribute('aria-current');
 }
}
window.addEventListener('hashchange',()=>{showScreen();window.scrollTo({top:0});});
function showQuarter(rows,empty,draw){return rows.length?rows.slice(0,3).map(draw).join(''):'<p class="empty">'+safe(empty)+'</p>';}
function renderModules(){
 $('dash-greeting').textContent=profile?.alias&&!hasNonLatinLetters(profile.alias)?'Welcome, '+profile.alias:'Welcome to Health Genie';
 $('dashboard-metrics').innerHTML=showQuarter([...metrics].sort(newer),'No measurements yet. Use Log Metrics to record your first reading.',x=>'<div class="mini-metric"><small>'+safe(labels[x.kind]?.[0]||x.kind)+'</small><strong>'+valueText(x)+'</strong><small>'+safe(x.day)+'</small></div>');
 $('dashboard-notes').innerHTML=showQuarter(notes,'No symptom notes yet.',r=>'<article class="record"><small>'+safe(date(r.stamp))+'</small><p>'+safe(noteDisplay(r))+'</p></article>');
 $('dashboard-reports').innerHTML=showQuarter(reports,'No reports yet.',r=>'<article class="record"><strong>'+safe(r.name)+'</strong><small>'+safe(date(r.stamp))+'</small></article>');
 $('dashboard-history').innerHTML=showQuarter([...historyRows].sort(newer),'No medical history recorded yet.',r=>'<article class="record"><strong>'+safe(englishTitle(r.title,'Saved record'))+'</strong><small>'+safe(r.kind)+' · '+safe(r.day)+'</small></article>');
 $('profile-alias').value=englishTitle(profile?.alias||'','');
 $('privacy-count').textContent=notes.length+' symptom notes · '+reports.length+' reports · '+metrics.length+' measurements · '+historyRows.length+' history records';
 renderMetrics();
 renderHistory();
}
function drawChart(rows){
 const chron=rows.slice(0,40).reverse(),w=620,h=205;
 const values=chron.flatMap(x=>x.secondary==null?[Number(x.value)]:[Number(x.value),Number(x.secondary)]);
 const min=Math.min(...values),max=Math.max(...values),pad=Math.max((max-min)*.13,1),lo=min-pad,hi=max+pad;
 const xy=(n,i)=>[48+(chron.length===1?1/2:i/(chron.length-1))*533,173-(n-lo)/(hi-lo)*143];
 const points=field=>chron.flatMap((x,i)=>x[field]==null?[]:[xy(Number(x[field]),i)]);
 const glyph=(p,second=false)=>'<polyline class="series '+(second?'second':'')+'" points="'+p.map(x=>x.map(n=>n.toFixed(1)).join(',')).join(' ')+'"/>'+p.map(([x,y])=>'<circle class="point '+(second?'second':'')+'" cx="'+x.toFixed(1)+'" cy="'+y.toFixed(1)+'" r="4" />').join('');
 const grid=[30,77,125,173].map((y,i)=>'<line class="axis" x1="48" y1="'+y+'" x2="581" y2="'+y+'"/><text x="2" y="'+(y+5)+'" font-size="12" fill="#536878">'+(hi-i*(hi-lo)/3).toFixed(1)+'</text>').join('');
 const last=chron.at(-1);
 return '<svg class="chartplot" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Descriptive trend for '+safe(labels[metricKind]?.[0]||metricKind)+'">'+grid+glyph(points('value'))+(metricKind==='pressure'?glyph(points('secondary'),true):'')+'<text x="48" y="197" font-size="12" fill="#536878">'+safe(chron[0].day)+'</text>'+(chron.length>1?'<text x="581" y="197" text-anchor="end" font-size="12" fill="#536878">'+safe(last.day)+'</text>':'')+'</svg>'+(metricKind==='pressure'?'<p class="legend">Blue: systolic · Gold: diastolic</p>':'');
}
function renderMetrics(){
 $('metric-filters').innerHTML=available.map(k=>'<button class="secondary" type="button" data-metric="'+k+'" aria-pressed="'+String(k===metricKind)+'">'+safe(labels[k][0])+'</button>').join('');
 const rows=metrics.filter(x=>x.kind===metricKind).sort(newer);
 $('chart-title').textContent=labels[metricKind][0];
 if(!rows.length){
  $('chart').innerHTML='<p class="empty">No readings for this measurement yet.</p>';
  $('trend').innerHTML='<p class="muted">Record a reading to see its date and numerical summary here.</p>';
  $('metric-list').innerHTML='<p class="empty">No saved measurements in this category.</p>';return;
 }
 const values=rows.map(x=>Number(x.value)),mean=values.reduce((a,b)=>a+b,0)/values.length;
 $('chart').innerHTML=drawChart(rows);
 $('trend').innerHTML='<div class="trend-row"><span>Latest log</span><strong>'+valueText(rows[0])+'</strong></div><div class="trend-row"><span>'+ (metricKind==='pressure'?'Systolic range':'Observed range')+'</span><strong>'+Math.min(...values)+'–'+Math.max(...values)+' '+safe(rows[0].unit)+'</strong></div><div class="trend-row"><span>'+ (metricKind==='pressure'?'Average systolic':'Average')+'</span><strong>'+Number(mean.toFixed(2))+' '+safe(rows[0].unit)+'</strong></div><p class="fine">Descriptive only. No health status is inferred from these values.</p>';
 $('metric-list').innerHTML=rows.map(r=>'<article class="record"><div class="line"><strong>'+valueText(r)+'</strong><button type="button" class="del" data-delete="metrics/'+safe(r.id)+'">Delete Measurement</button></div><small>'+safe(r.day)+'</small>'+(r.detail?'<p>'+safe(englishTitle(r.detail,'Original text is not shown in the English-only view.'))+'</p>':'')+'</article>').join('');
}
function renderHistory(){
 $('history-filters').innerHTML=categories.map(k=>'<button type="button" class="secondary" data-history="'+k+'" aria-pressed="'+String(k===historyKind)+'">'+(k==='All'?'All Records':safe(k))+'</button>').join('');
 const rows=historyRows.filter(x=>historyKind==='All'||x.kind===historyKind).sort(newer);
 $('record-list').innerHTML=rows.length?rows.map(r=>'<article class="record"><div class="line"><strong>'+safe(englishTitle(r.title,'Saved record'))+'</strong><button type="button" class="del" data-delete="history/'+safe(r.id)+'">Delete Record</button></div><small>'+safe(r.day)+' · '+safe(r.kind)+'</small>'+(r.detail?'<p>'+safe(englishTitle(r.detail,'Original text is not shown in the English-only view.'))+'</p>':'')+'</article>').join(''):'<p class="empty">No medical history records in this category yet.</p>';
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.metric){metricKind=b.dataset.metric;renderMetrics();document.querySelector('[data-metric="'+metricKind+'"]').focus();}
 if(b.dataset.history){historyKind=b.dataset.history;renderHistory();document.querySelector('[data-history="'+historyKind+'"]').focus();}
 if(b.dataset.close)$(b.dataset.close).close();
});
$('metric-type').innerHTML=available.map(k=>'<option value="'+k+'">'+safe(labels[k][0])+'</option>').join('');
function metricControls(){
 const kind=$('metric-type').value,paired=kind==='pressure';
 $('metric-value-label').textContent=paired?'Systolic (mmHg)':'Reading ('+labels[kind][1]+')';
 $('metric-secondary-wrap').hidden=!paired;
 $('metric-secondary').required=paired;
}
$('metric-type').onchange=metricControls;
$('metric-open').onclick=()=>{if(!signedIn||busy)return;$('metric-form').reset();$('metric-type').value=metricKind;$('metric-date').value=localToday();metricControls();$('metric-dialog').showModal();};
$('history-open').onclick=()=>{if(!signedIn||busy)return;$('history-form').reset();$('record-day').value=localToday();$('history-dialog').showModal();};
$('safety-open').onclick=()=>$('safety-dialog').showModal();
async function saveModule(path,payload,success,dialog){
 if(!signedIn||busy)return;
 working(true);
 try{
  await api(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
  if(dialog)$(dialog).close();
  status(success);await refresh();
 }catch(e){status(e.message,true);if(dialog)$(dialog).close();}
 finally{working(false);}
}
$('metric-form').onsubmit=e=>{
 e.preventDefault();const kind=$('metric-type').value;
 const payload={kind,value:Number($('metric-value').value),day:$('metric-date').value,detail:$('metric-note').value,fictional:$('metric-fiction').checked};
 if(kind==='pressure')payload.secondary=Number($('metric-secondary').value);
 metricKind=kind;saveModule('/api/metrics',payload,'Measurement saved.','metric-dialog');
};
$('history-form').onsubmit=e=>{
 e.preventDefault();historyKind='All';
 saveModule('/api/history',{kind:$('record-kind').value,title:$('record-title').value,day:$('record-day').value,detail:$('record-detail').value,fictional:$('history-fiction').checked},'Medical history record saved.','history-dialog');
};
$('profile-form').onsubmit=e=>{e.preventDefault();saveModule('/api/profile',{alias:$('profile-alias').value,fictional:$('profile-fiction').checked},'Profile saved.');};
$('file').onchange=()=>{droppedReport=null;$('file-name').hidden=true;};
const drop=$('drop');
for(const k of ['dragenter','dragover'])drop.addEventListener(k,e=>{e.preventDefault();drop.classList.add('drag');});
for(const k of ['drop','dragleave'])drop.addEventListener(k,e=>{e.preventDefault();drop.classList.remove('drag');});
drop.addEventListener('drop',e=>{
 droppedReport=e.dataTransfer?.files?.[0]||null;
 $('file').value='';
 $('file-name').textContent=droppedReport?'Selected: '+droppedReport.name:'';
 $('file-name').hidden=!droppedReport;
});
$('export-workspace').onclick=()=>{
 if(!signedIn)return;
 const blob=new Blob([JSON.stringify({notes:englishNotes(),reports,metrics:metrics.map(x=>({...x,detail:englishTitle(x.detail,'')})),history:historyRows.filter(x=>!hasNonLatinLetters(x.title+' '+x.detail)),profile:profile?.alias&&!hasNonLatinLetters(profile.alias)?profile:null},null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='health-genie-data-summary.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
metricControls();renderModules();refresh();

$('trial-case').onchange=()=>{resetInterview();$('trial-result').textContent='Run the test for the selected fictional scenario.';};
$('run-trial').onclick=async()=>{
 if(busy||!signedIn)return;
 resetInterview();
 const result=$('trial-result'),caseId=$('trial-case').value;
 result.textContent='Running the selected fictional test…';working(true);
 try{
  const d=await api('/api/trial/assessment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({case:caseId,fictional:true})});
  if(d?.fictional!==true||d.source!=='Infermedica'||d.case!==caseId||typeof d.scenario!=='string'||!Array.isArray(d.conditions))throw Error('No verified trial response.');
  result.innerHTML='<div class="record"><strong>Infermedica response · Fictional case only</strong><p>'+safe(d.scenario)+'</p><p>Returned possible conditions:</p>'+(d.conditions.length?'<ol>'+d.conditions.map(x=>'<li>'+safe(x)+'</li>').join('')+'</ol>':'<p>No condition names returned.</p>')+'<p>Provider triage category: <strong>'+safe(d.triage.replaceAll('_',' '))+'</strong></p><p class="cue">This preliminary result is for the selected fictional scenario only, without a full interview. Do not use it to make a healthcare decision.</p></div>';
 }catch(e){result.textContent=e.message;}finally{working(false);}
};

let interviewState=null,expectedCase=null;
function resetInterview(){interviewState=null;$('interview-panel').hidden=true;$('interview-question').replaceChildren();$('interview-status').textContent='';}
function renderInterview(d){
 if(d?.fictional!==true||d.source!=='Infermedica'||d.case!==expectedCase||!Array.isArray(d.conditions)||typeof d.triage!=='string')throw Error('No verified interview response.');
 interviewState=d;
 $('trial-result').innerHTML='<div class="record"><strong>Infermedica response · Fictional interview only</strong><p>'+safe(d.scenario)+'</p><p>Follow-up answers: '+safe(d.answered)+'</p><p>Returned possible conditions:</p>'+(d.conditions.length?'<ol>'+d.conditions.map(x=>'<li>'+safe(x)+'</li>').join('')+'</ol>':'<p>No condition names returned.</p>')+'<p>Provider triage category: <strong>'+safe(d.triage.replaceAll('_',' '))+'</strong></p><p class="cue">For the fictional character only. This is not a medical decision.</p></div>';
 if(['emergency_ambulance','emergency'].includes(d.triage)){$('trial-result').insertAdjacentHTML('afterbegin','<div class="fiction-alert" role="status"><strong>Emergency category returned for this fictional scenario</strong><p>For a real medical emergency, do not use this demo. Contact local emergency services immediately.</p></div>');}
 const q=d.question,panel=$('interview-panel'),root=$('interview-question'),next=$('interview-next');root.replaceChildren();panel.hidden=false;
 if(!q){next.hidden=true;$('interview-status').textContent=d.stop==='provider_complete'?'Provider stop recommendation reached.':d.stop==='demo_limit'?'Five follow-ups completed. This demo limit is not a completed clinical assessment.':'No supported follow-up question returned. The interview may be incomplete.';return;}
 next.hidden=false;$('interview-status').textContent='Choose an answer for the fictional character.';
 const field=document.createElement('fieldset'),legend=document.createElement('legend');legend.textContent=q.text;field.append(legend);
 if(q.type==='group_multiple'){
  q.items.forEach((item,i)=>{const label=document.createElement('label');label.textContent=item.name;const select=document.createElement('select');select.dataset.answerItem=i;const blank=new Option('Choose an answer','');select.append(blank);item.choices.forEach(c=>select.append(new Option(c.label,c.id)));label.append(select);field.append(label);});
 }else{
  const choices=q.type==='single'?q.items[0].choices.map(c=>({item:0,choice:c.id,label:c.label})):q.items.map((item,i)=>({item:i,choice:'present',label:item.name}));
  choices.forEach(c=>{const label=document.createElement('label');label.className='check';const radio=document.createElement('input');radio.type='radio';radio.name='fiction-choice';radio.value=c.item+':'+c.choice;label.append(radio,document.createTextNode(' '+c.label));field.append(label);});
 }
 root.append(field);
}
async function requestInterview(payload){
 working(true);$('interview-status').textContent='Waiting for Infermedica…';try{
 const d=await api('/api/trial/interview',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});renderInterview(d);
 }catch(e){$('interview-panel').hidden=false;$('interview-status').textContent=e.message;if(!interviewState)$('interview-next').hidden=true;}
 finally{working(false);}
}
$('start-interview').onclick=()=>{if(!signedIn||busy)return;resetInterview();expectedCase=$('trial-case').value;$('trial-result').textContent='Starting a fictional interview…';$('interview-panel').hidden=false;$('interview-next').hidden=true;requestInterview({case:$('trial-case').value,fictional:true});};
$('interview-next').onclick=()=>{
 if(!signedIn||busy||!interviewState?.token)return;
 const q=interviewState.question;let answers;
 if(q.type==='group_multiple'){answers=[...$('interview-question').querySelectorAll('select')].map(x=>({item:Number(x.dataset.answerItem),choice:x.value}));}
 else{const selected=$('interview-question').querySelector('input:checked');answers=selected?[{item:Number(selected.value.split(':')[0]),choice:selected.value.split(':')[1]}]:[];}
 if(answers.length!==(q.type==='group_multiple'?q.items.length:1)||answers.some(a=>!a.choice)){$('interview-status').textContent='Select an answer for every requested item.';return;}
 requestInterview({token:interviewState.token,answers,fictional:true});
};

function clearDynamicReview(){$('dynamic-review').innerHTML='<p class="empty">Evaluate the fictional description to review recognized symptoms.</p>';}
for(const id of ['input','fiction-age','fiction-sex','note-fiction'])$(id).addEventListener('input',clearDynamicReview);
$('evaluate-symptoms').onclick=async()=>{
 if(busy||!signedIn)return;
 const root=$('dynamic-review'),text=$('input').value.trim(),age=Number($('fiction-age').value),sex=$('fiction-sex').value;
 if(!$('note-fiction').checked||!text||!Number.isInteger(age)||age<18||age>99||!['male','female'].includes(sex)){root.textContent='Enter a fictional English symptom description, fictional adult age and sex, and check the fictional-data box.';return;}
 resetInterview();$('trial-result').textContent='Review the extracted symptoms before requesting possible conditions.';
 working(true);root.textContent='Extracting structured symptoms…';
 try{
  const d=await api('/api/trial/symptom-review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,fictional:true})});
  root.replaceChildren();const heading=document.createElement('h3');heading.textContent='Review recognized symptom features';root.append(heading);
  if(d.safetyNotice){const warning=document.createElement('div');warning.className='fiction-alert';warning.setAttribute('role','alert');warning.innerHTML='<strong>Emergency warning signs mentioned in this fictional text</strong><p>If a real person has sudden or severe chest pain, chest pain with breathlessness or dizziness, or severe breathing difficulty, seek emergency medical help immediately. Do not wait for this unvalidated demo or rely on its provider category.</p><a href="https://www.nhs.uk/symptoms/chest-pain/" target="_blank" rel="noopener">Emergency guidance (NHS)</a>';root.append(warning);}
  const details=document.createElement('p');details.className='fine';details.textContent='Time wording: '+(d.durations.join(', ')||'Not captured')+' (not assigned to individual symptoms). Uncertain: '+(d.uncertain.join(', ')||'None identified')+'. Negated/resolved: '+(d.negated.join(', ')||'None identified')+'.';root.append(details);
  if(!d.mentions.length){root.append(document.createTextNode('No supported positive symptom was recognized. Rephrase the fictional description in English.'));return;}
  const cards=document.createElement('div');cards.className='feature-cards';d.mentions.forEach(name=>{const label=document.createElement('label');label.className='feature-card';const check=document.createElement('input');check.type='checkbox';check.value=name;check.checked=false;label.append(check,document.createTextNode(' '+name));cards.append(label);});root.append(cards);
  const hint=document.createElement('p');hint.className='fine';hint.textContent='Select only the confirmed features of your fictional character. Unsupported or uncertain words are not sent. Only selected symptom codes and fictional age/sex will go to Infermedica.';root.append(hint);
  const confirm=document.createElement('button');confirm.type='button';confirm.className='primary';confirm.textContent='Confirm & Evaluate Fictional Symptoms';root.append(confirm);
  confirm.onclick=()=>{
   if(busy||!signedIn||!$('note-fiction').checked)return;
   if($('input').value.trim()!==text||Number($('fiction-age').value)!==age||$('fiction-sex').value!==sex){clearDynamicReview();return;}
   const symptoms=[...cards.querySelectorAll('input:checked')].map(e=>e.value);if(!symptoms.length){hint.textContent='Select at least one confirmed fictional symptom.';return;}
   expectedCase='custom-fictional';resetInterview();$('trial-result').textContent='Requesting possible conditions from Infermedica…';$('interview-panel').hidden=false;$('interview-next').hidden=true;requestInterview({case:'custom-fictional',fictional:true,age,sex,symptoms});
  };
 }catch(e){root.textContent=e.message;}finally{working(false);}
};
