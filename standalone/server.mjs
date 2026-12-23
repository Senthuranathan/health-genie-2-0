import {createServer} from 'node:http';
import {createHash,randomBytes,randomUUID,scrypt,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {handle} from '../worker/index.js';
import {openDatabase,recordsAdapter} from './storage.mjs';
const derive=promisify(scrypt), hash=x=>createHash('sha256').update(x).digest('hex'), token=()=>randomBytes(32).toString('base64url');
const KDF={N:131072,r:8,p:1,maxmem:160*1024*1024};
const MAX_BODY=4*1024*1024+4096,SESSION_MS=8*60*60*1000;
const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self';style-src 'self';script-src 'self';img-src 'self' data:;connect-src 'self';worker-src 'self';object-src 'none';base-uri 'none';form-action 'self';frame-ancestors 'none'"};
const emailValue=x=>typeof x==='string'&&x.trim().length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x.trim())?x.trim().toLowerCase():null;
const passwordOK=x=>typeof x==='string'&&x.length>=12&&Buffer.byteLength(x)<=512&&!x.includes('\0');
const passwordHash=async(p,s)=>Buffer.from(await derive(p,Buffer.from(s,'hex'),64,KDF)).toString('hex');
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...extra}});
const error=(status,message)=>json({error:message},status);
const publicFiles={'/auth.css':['auth.css','text/css'],'/auth.js':['auth.js','text/javascript']};
const publicAssets=new Set(['/brand.svg','/ui.css','/ui.js','/pdf.mjs','/pdf.worker.mjs','/pdf-license.txt','/demo-report.pdf']);
const page=readFileSync(new URL('./auth.html',import.meta.url),'utf8');
const dummySalt=randomBytes(16).toString('hex');
export function issueInvite(db,email,now=Date.now()){
 const e=emailValue(email);if(!e)throw Error('Enter a valid intended account email.');
 if(db.prepare('SELECT id FROM member WHERE email=?').get(e))throw Error('Account already exists.');
 const value=token();
 db.prepare('INSERT INTO invite(token_hash,email,expires) VALUES(?,?,?)').run(hash(value),e,now+24*60*60*1000);
 return value;
}
export function createApplication({db,origin='http://127.0.0.1:3000',medicalEnv={},now=()=>Date.now()}){
 const secure=origin.startsWith('https://'),cookieName=secure?'__Host-hg_session':'hg_session';
 if(!secure&&!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin))throw Error('Non-local environments require HTTPS.');
 const bucket=recordsAdapter(db);
 const cookie=(value,seconds)=>cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(secure?'; Secure':'');
 const sessionToken=req=>{const parts=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(cookieName+'='));const value=parts.length===1?parts[0].slice(cookieName.length+1):'';return /^[A-Za-z0-9_-]{43}$/.test(value)?value:null};
 const actor=req=>{const value=sessionToken(req);if(!value)return null;return db.prepare('SELECT member.id,member.email FROM session JOIN member ON member.id=session.member_id WHERE token_hash=? AND expires>?').get(hash(value),now())||null;};
 function newSession(req,id){
  const prior=sessionToken(req);if(prior)db.prepare('DELETE FROM session WHERE token_hash=?').run(hash(prior));
  db.prepare('DELETE FROM session WHERE expires<=?').run(now());
  const value=token();db.prepare('INSERT INTO session(token_hash,member_id,expires) VALUES(?,?,?)').run(hash(value),id,now()+SESSION_MS);return cookie(value,SESSION_MS/1000);
 }
 function attempt(key,max=6){
  db.prepare('DELETE FROM attempt WHERE expires<=?').run(now());
  const r=db.prepare('SELECT count FROM attempt WHERE key=?').get(key);
  if(r?.count>=max)return false;
  db.prepare('INSERT INTO attempt(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1').run(key,now()+60_000);return true;
 }
 async function parse(req){if(!req.headers.get('content-type')?.startsWith('application/json'))throw Error('Expected JSON');const raw=await req.text();if(raw.length>2500)throw Error('Too long');return JSON.parse(raw);}
 let kdfBusy=false;
 return async function app(req,ip='local'){
  try{
   const url=new URL(req.url),path=url.pathname,method=req.method;
   if(url.origin!==origin)return error(400,'Invalid request origin.');
   if(!['GET','HEAD'].includes(method)&&req.headers.get('origin')!==origin)return error(403,'Request must originate from this application.');
   if(publicFiles[path]&&method==='GET'){const [file,type]=publicFiles[path];return new Response(readFileSync(new URL(file,import.meta.url)),{headers:{...headers,'Content-Type':type+'; charset=utf-8'}});}
   if(path==='/auth/signup'||path==='/auth/login'){
    if(method!=='POST')return error(405,'Use the sign-in form.');
    if(!attempt('ip:'+hash(ip),12))return error(429,'Too many attempts. Try again in one minute.');
    let p;try{p=await parse(req);}catch{return error(400,'Enter valid account details.');}
    const e=emailValue(p?.email),pwd=p?.password,signup=path==='/auth/signup';
    if(!e||!passwordOK(pwd)||Object.keys(p).length!==(signup?3:2))return error(400,'Enter a valid email and password of at least 12 characters.');
    if(!attempt('account:'+hash(e)))return error(429,'Too many attempts. Try again in one minute.');
    if(kdfBusy)return error(429,'Authentication is busy. Try again shortly.');
    kdfBusy=true;
    try{
     if(signup){
      if(typeof p.invite!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(p.invite))return error(403,'Invalid or expired invitation.');
      const key=hash(p.invite),iv=db.prepare('SELECT email,expires,used FROM invite WHERE token_hash=?').get(key);
      if(!iv||iv.used||iv.expires<=now()||iv.email!==e||db.prepare('SELECT id FROM member WHERE email=?').get(e))return error(403,'Invalid or expired invitation.');
      const salt=randomBytes(16).toString('hex'),digest=await passwordHash(pwd,salt),id=randomUUID();
      db.exec('BEGIN IMMEDIATE');
      try{const claim=db.prepare('UPDATE invite SET used=1 WHERE token_hash=? AND used=0 AND expires>?').run(key,now());if(claim.changes!==1)throw Error('Invitation unavailable');db.prepare('INSERT INTO member(id,email,salt,password_hash,created) VALUES(?,?,?,?,?)').run(id,e,salt,digest,now());db.exec('COMMIT');}catch{db.exec('ROLLBACK');return error(403,'Invalid or expired invitation.');}
      return json({ok:true},201,{'Set-Cookie':newSession(req,id)});
     }
     const member=db.prepare('SELECT id,salt,password_hash FROM member WHERE email=?').get(e);const result=await passwordHash(pwd,member?.salt||dummySalt);
     if(!member||!timingSafeEqual(Buffer.from(result,'hex'),Buffer.from(member.password_hash,'hex')))return error(401,'Email or password is incorrect.');
     return json({ok:true},200,{'Set-Cookie':newSession(req,member.id)});
    }finally{kdfBusy=false;}
   }
   if(path==='/auth/logout'){
    if(method!=='POST')return error(405,'Sign out using the app.');
    const value=sessionToken(req);if(value)db.prepare('DELETE FROM session WHERE token_hash=?').run(hash(value));
    return new Response(null,{status:303,headers:{...headers,Location:'/','Set-Cookie':cookie('',0)}});
   }
   if(path==='/signin-with-chatgpt')return new Response(null,{status:303,headers:{...headers,Location:'/'}});
   if(path==='/auth/me'){const user=actor(req);return user?json({id:user.id,email:user.email}):error(401,'Sign in first.');}
   const user=actor(req);
   if(path==='/'&&method==='GET'&&!user)return new Response(page,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
   if(!publicAssets.has(path)&&!user)return error(401,'Sign in first.');
   // Ignore any browser-injected identities. Only the validated server session can set the worker's trusted identity.
   const internalHeaders=new Headers(req.headers);internalHeaders.delete('oai-authenticated-user-id');internalHeaders.delete('cookie');if(user)internalHeaders.set('oai-authenticated-user-id',user.id);
   const inner=new Request(req,{headers:internalHeaders});
   const response=await handle(inner,{...medicalEnv,HG_RECORDS:bucket});
   if(path==='/'&&method==='GET'&&response.ok){
    let html=await response.text();html=html.replace(/<a class="(?:account-link|secondary)" href="\/signout-with-chatgpt[^>]*>Sign Out<\/a>/g,'<form action="/auth/logout" method="post"><button type="submit" class="quiet">Sign Out</button></form>').replace('Sign in with ChatGPT','Sign In').replace('/signin-with-chatgpt?return_to=/','/');
    return new Response(html,{status:response.status,headers:{...Object.fromEntries(response.headers),...headers}});
   }
   return response;
  }catch{return error(503,'The request could not be completed. Please try again.');}
 };
}
export function startServer({app,host='127.0.0.1',port=3000,origin='http://127.0.0.1:3000'}){
 if(host!=='127.0.0.1'&&host!=='localhost')throw Error('Standalone demo must bind to loopback. Use a reviewed TLS reverse proxy for staging.');
 const server=createServer(async(req,res)=>{
  try{
   if(req.headers.host!==new URL(origin).host){res.writeHead(400);res.end();return;}
   let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>MAX_BODY){res.writeHead(413);res.end();return;}chunks.push(chunk);}
   const body=chunks.length?Buffer.concat(chunks):undefined,h=new Headers();for(const [k,v] of Object.entries(req.headers))if(v!=null)h.set(k,Array.isArray(v)?v.join(', '):v);
   const path=req.url;if(!path?.startsWith('/')||path.startsWith('//')){res.writeHead(400);res.end();return;}
   const result=await app(new Request(origin+path,{method:req.method,headers:h,body:['GET','HEAD'].includes(req.method)?undefined:body}),req.socket.remoteAddress||'local');
   res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));
  }catch{if(!res.headersSent)res.writeHead(503);res.end();}
 });
 return server.listen(port,host);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 process.umask(0o077);
 const db=openDatabase(process.env.HG_DB_PATH||'.hg-data/health-genie.sqlite');
 if(process.argv[2]==='invite'){try{console.log('One-time invitation (expires in 24 hours): '+issueInvite(db,process.argv[3]));}catch(e){console.error(e.message);process.exitCode=1;}db.close();}
 else{const port=Number(process.env.PORT||3000),origin=process.env.HG_PUBLIC_ORIGIN||'http://127.0.0.1:'+port;
 const app=createApplication({db,origin,medicalEnv:{INFERMEDICA_APP_ID:process.env.INFERMEDICA_APP_ID,INFERMEDICA_APP_KEY:process.env.INFERMEDICA_APP_KEY}});startServer({app,port,origin});console.log('Health Genie fictional staging ready on '+origin);}
}
