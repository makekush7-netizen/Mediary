import test from 'node:test';import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import path from 'node:path';import {once} from 'node:events';
test('HTTP API: real persisted demo, role token checks, version conflict, full agreement-to-settlement',async()=>{
 const temp=await mkdtemp(path.join(tmpdir(),'mediary-'));const port=19267;const proc=spawn(process.execPath,['server/index.mjs'],{env:{...process.env,PORT:String(port),MEDIARY_DATA_FILE:path.join(temp,'deals.json'),SUPABASE_URL:'',SUPABASE_SERVICE_ROLE_KEY:'',GROQ_API_KEY:'',GEMINI_API_KEY:'',CARTESIA_API_KEY:''},stdio:['ignore','pipe','pipe']});
 try{
 await Promise.race([once(proc.stdout,'data'),new Promise((_,r)=>setTimeout(()=>r(Error('HTTP server startup timeout')),5000))]);
 async function req(p,method='GET',body,token){const r=await fetch('http://127.0.0.1:'+port+'/api'+p,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()}}
 assert.equal((await req('/health')).data.payment,'simulated');
 const {data:reset}=await req('/demo/reset','POST',{snapshot:false});let d=reset.deal,t=reset.tokens;
 const denied=await req('/deals/demo');assert.equal(denied.status,403);
 async function action(r,action,payload={}){const x=await req('/deals/demo/action','POST',{revision:d.revision,action,payload},t[r]);assert.equal(x.status,200,JSON.stringify(x.data));d=x.data}
 const invalid=await req('/deals/demo/action','POST',{revision:99,action:'fund',payload:{}},t.buyer);assert.equal(invalid.status,409);
 await action('buyer','compile',{scope:['Five-page website','Mobile responsiveness','Two revisions','Deployment'],deadline:'2027-01-10'});
 const v=d.versions.at(-1).id;await action('buyer','approveAgreement',{id:v});await action('seller','approveAgreement',{id:v});await action('buyer','fund',{id:v});
 await action('buyer','message',{text:'Please add payment gateway integration.'});let am=d.amendments.at(-1);assert.equal(am.additional,300000);
 await action('buyer','approveAmendment',{id:am.id});await action('seller','approveAmendment',{id:am.id});assert.equal(d.versions.length,1);await action('buyer','topup',{id:am.id});assert.equal(d.versions.length,2);assert.equal(d.versions[1].deadline,'2027-01-12');assert.equal(d.versions[0].amount,1000000);
 await action('seller','evidence',{obligationId:d.versions.at(-1).obligations[0].id,text:'Submitted preview',link:'https://example.com'});
 await action('seller','submit');await action('buyer','dispute',{reason:'Need deployment evidence'});assert.ok(d.review.findings.includes('Deployment'));assert.equal(d.assessment.filter(a=>a.evidenceIds.length).length,1);
 await action('buyer','proposeSettlement',{release:1200000,refund:100000,reason:'Mutually approved split'});let s=d.settlements.at(-1);await action('buyer','approveSettlement',{id:s.id});await action('seller','approveSettlement',{id:s.id});assert.equal(d.state,'settled');assert.equal(d.balances.held,0);
 const reload=await req('/deals/demo','GET',null,t.buyer);assert.equal(reload.data.state,'settled');assert.equal(reload.data.balances.fund,1300000);
 }finally{proc.kill();await once(proc,'exit');await rm(temp,{recursive:true,force:true})}
});
