import {handleMcp} from './drafts.mjs';
import http from 'node:http';
import {checkoutEnabled} from './checkout.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {configured,speech} from './providers.mjs';
import {apply,makeDeal,seedDeal,view,fail} from './deals.mjs';
import {advise,suggestScope} from './mediator.mjs';
import {openStore,privateRooms} from './store.mjs';
import {questServer} from './quests.mjs';
let google=false;
let checkedAt=0;
async function providerSettings(){
if(Date.now()-checkedAt<15000)return;
checkedAt=Date.now();
if(process.env.SUPABASE_URL&&process.env.VITE_SUPABASE_ANON_KEY){
  try{
    const settings=await fetch(process.env.SUPABASE_URL+'/auth/v1/settings',{
      headers:{apikey:process.env.VITE_SUPABASE_ANON_KEY},signal:AbortSignal.timeout(3500)
    });
    google=Boolean((await settings.json()).external?.google);
  }catch{console.warn('Unable to confirm Google provider settings.')}
}
}
const hosted=process.env.MEDIARY_HOSTED==='1';
const cloud=Boolean(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY);
const verified=Boolean(process.env.SUPABASE_URL&&process.env.VITE_SUPABASE_ANON_KEY);
const localAccounts=verified&&!cloud&&!hosted&&process.env.NODE_ENV!=='production';
const remote=cloud?questServer(process.env):localAccounts?questServer(process.env,undefined,privateRooms()):null;
const store=remote||hosted?null:await openStore();
const host=hosted?'0.0.0.0':process.env.HOST_BIND||(cloud&&process.env.NODE_ENV==='production'?'0.0.0.0':'127.0.0.1');
if(!hosted&&process.env.NODE_ENV==='production'&&!cloud)throw Error('Production requires Supabase credentials');
if(!hosted&&!cloud && host!=='127.0.0.1')throw Error('Shared hosting requires Supabase credentials');
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))};
async function body(req){let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1600000)throw Error('Request too large')}return JSON.parse(raw||'{}')}
const credentials=d=>Object.fromEntries(Object.entries(d.participants).map(([k,v])=>[k,v.token]));
const actor=(d,req)=>Object.keys(d.participants).find(k=>d.participants[k].token===req.headers.authorization?.replace(/^Bearer /,''));
const server=http.createServer(async(req,res)=>{
 try{
 const url=new URL(req.url,'http://localhost'),p=url.pathname;
 if(hosted){
   res.setHeader('X-Content-Type-Options','nosniff');
   res.setHeader('Referrer-Policy','no-referrer');
   res.setHeader('X-Frame-Options','SAMEORIGIN');
 }
 // Local-only demo. Origin guard prevents cross-origin browser writes. Tokens enforce actor at action boundary; local demo index intentionally offers both roles.
 if(req.method==='POST'&&req.headers.origin){const origin=new URL(req.headers.origin);if(cloud||hosted)fail(origin.host===req.headers.host||origin.origin===process.env.APP_ORIGIN||hosted&&origin.origin==='https://'+process.env.APP_NAME+'.embarko.app','Untrusted origin');else fail(['localhost','127.0.0.1','0.0.0.0'].includes(origin.hostname)||origin.host===req.headers.host,'Untrusted origin')}
 if(req.method==='GET'&&p==='/api/health'&&(!hosted||cloud))await providerSettings();
 if(req.method==='GET'&&p==='/api/health')return json(res,200,{ok:true,setupRequired:hosted&&!cloud,...configured(),persistence:hosted&&!cloud?'pending':cloud?'Supabase':localAccounts?'Private local quests':'local JSON',payment:cloud&&checkoutEnabled()?'stripe-test':'simulated',supabase:cloud,accounts:!!remote,google,avatarUrl:process.env.MEDIARY_AVATAR_URL||'/avatars/mediary.vrm',avatarPresent:fs.existsSync('public/avatars/mediary.vrm')});
 if(hosted&&!cloud&&p.startsWith('/api/'))return json(res,503,{error:'Private quest storage is awaiting hosting setup.'});
 if(remote&&p==='/api/mcp'){
   if(req.method!=='POST'){res.writeHead(405,{Allow:'POST'});return res.end()}
   const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{56})$/)?.[1];
   const result=handleMcp(token,await body(req));
   if(result.status===202){res.writeHead(202);return res.end()}
   return json(res,result.status,result.data);
 }
 if(remote&&p.startsWith('/api/'))return await remote(req,res,p,body,json);
 const db=p.startsWith('/api/deals')||p==='/api/demo/reset'?await store.read():null;
 if(req.method==='GET'&&p==='/api/deals')return json(res,200,db.deals.map(d=>({id:d.id,title:d.title,state:d.state,demo:d.demo,tokens:credentials(d)})));
 if(req.method==='POST'&&p==='/api/deals'){const d=makeDeal(await body(req));await store.write(d);return json(res,201,{deal:view(d),tokens:credentials(d)})}
 if(req.method==='POST'&&p==='/api/demo/reset'){const b=await body(req);const d=seedDeal(b.snapshot!==false);await store.write(d,db.deals.find(x=>x.demo));return json(res,200,{deal:view(d),tokens:credentials(d)})}
 const m=p.match(/^\/api\/deals\/([^/]+)(\/action|\/suggest)?$/);
 if(m){const d=db.deals.find(x=>x.id===m[1]);fail(d,'Deal not found');const role=actor(d,req);if(!role)return json(res,403,{error:'Participant token required'});
 if(req.method==='GET'&&!m[2])return json(res,200,view(d));
 if(req.method==='POST'&&m[2]==='/suggest'){const b=await body(req);fail(['clarifying','awaiting_approval'].includes(d.state),'Agreement is locked');fail(typeof b.answers==='string'&&b.answers.length<=6500,'Invalid clarification');return json(res,200,await suggestScope(d,b.answers))}
 if(req.method==='POST'&&m[2]==='/action'){const b=await body(req);if(b.revision!==d.revision)return json(res,409,{error:'Deal changed. Refresh and review the current version.'});const next=apply(structuredClone(d),role,b.action,b.payload||{});
 const advice=await advise(d,b.action,b.payload||{});const latest=(await store.read()).deals.find(x=>x.id===d.id);if(latest?.createdAt!==d.createdAt||latest?.revision!==d.revision)return json(res,409,{error:'Deal changed during review. Refresh and try again.'});const updated=advice?apply(structuredClone(d),role,b.action,b.payload||{},advice):next;await store.write(updated,d);return json(res,200,view(updated))}}
 if(req.method==='POST'&&p==='/api/tts'){const {text}=await body(req);const audio=await speech(text);res.writeHead(200,{'Content-Type':'audio/wav','Cache-Control':'no-store'});return res.end(audio)}
 if(['GET','HEAD'].includes(req.method)&&!p.startsWith('/api/')){
  const root=path.resolve(p.startsWith('/avatars/')?'public':'dist');const target=path.resolve(root,'.'+decodeURIComponent(p==='/'?'/index.html':p));
  if(target.startsWith(root+path.sep)&&fs.existsSync(target)&&fs.statSync(target).isFile()){
   const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript','.css':'text/css','.png':'image/png','.vrm':'model/gltf-binary','.fbx':'application/octet-stream','.woff2':'font/woff2','.ttf':'font/ttf'}[path.extname(target)]||'application/octet-stream';
   // Revalidate HTML on each visit so a new deploy never points at an obsolete bundle.
   const cache=p.startsWith('/assets/')?'public, max-age=31536000, immutable':'no-cache, must-revalidate';
   res.writeHead(200,{'Cache-Control':cache,'Content-Type':mime,'Content-Length':fs.statSync(target).size});return req.method==='HEAD'?res.end():fs.createReadStream(target).pipe(res);
  }
 }
 json(res,404,{error:'Not found'});
 }catch(e){json(res,400,{error:cloud&&!(e instanceof Error)?'Request failed':e.message})}
});
if(cloud)checkoutEnabled();
server.listen(Number(process.env.PORT||8787),host,()=>console.log('Mediary API ready.',cloud&&checkoutEnabled()?'Stripe Sandbox':'Simulated payments only.'));
