const MAX=4*1024*1024, LIMIT=40;
const types={"application/pdf":"pdf","text/plain":"txt","text/csv":"csv","image/png":"png","image/jpeg":"jpg"};
const baseHeaders={"X-Content-Type-Options":"nosniff","Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{...baseHeaders,"Content-Type":"application/json; charset=utf-8"}});
const ready=(value,headers)=>new Response(value,{headers:{...baseHeaders,...headers}});
const err=(status,error)=>json({error},status);
const leaf=/^[0-9a-f-]{36}$/;
const hasNonLatinLetters=text=>/\p{L}/u.test(String(text??'').replace(/\p{Script=Latin}/gu,''));
const selections=[
 ["Abdominal pain",/\b(?:abdominal|stomach|tummy|belly) (?:pain|ache)\b/iu],
 ["Fever",/\bfever\b/iu],
 ["Cough",/\bcough\b/iu],
 ["Headache",/\bheadache\b/iu],
 ["Nausea",/\bnausea\b/iu],
 ["Fatigue",/\b(?:fatigue|tired)\b/iu],
 ["Vomiting",/\b(?:vomit(?:ing)?|throwing up)\b/iu]
];
export function extract(input){
 const text=input.normalize('NFC').trim();
 const mentions=selections.filter(([,r])=>r.test(text)).map(([n])=>n);
 const words={one:1,two:2,three:3,four:4,five:5,six:6,seven:7};
 const m=text.match(/(\d{1,3}|one|two|three|four|five|six|seven)\s*-?\s*(days?\b|weeks?\b|hours?\b)/iu);
 const n=m?(Number(m[1])||words[m[1].toLowerCase()]):null;
 const unit=m?(/week/i.test(m[2])?'week':/hour/i.test(m[2])?'hour':'day'):null;
 return {mentions,duration:n&&n<=365?n+' '+unit+(n===1?'':'s'):null};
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
  return rows.map(x=>x.mentions?({...x,mentions:JSON.stringify(x.mentions)}):x).sort((a,b)=>b.stamp.localeCompare(a.stamp));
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
