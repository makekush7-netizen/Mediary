import test from 'node:test';
import assert from 'node:assert/strict';
import {newRoom,acceptRoom,membership} from '../server/quests.mjs';
import {apply,view} from '../server/deals.mjs';

const giver={id:crypto.randomUUID(),email:'giver@example.org'};
const taker={id:crypto.randomUUID(),email:'taker@example.org'};
const input={title:'Logo',buyer:'Sam',seller:'Jo',amount:80000,description:'Draw a logo',creator:'buyer',invite:taker.email};

test('email-bound invitation is single-use and grants a fixed identity',()=>{
  const row=newRoom(input,giver);
  assert.equal(membership(row,giver),'buyer');
  assert.equal(membership(row,taker),undefined);
  assert.throws(()=>acceptRoom(row,{...taker,email:'outsider@example.org'}));
  assert.throws(()=>acceptRoom(row,giver));
  const joined=acceptRoom(row,taker);
  assert.equal(membership(joined,taker),'seller');
  assert.throws(()=>acceptRoom(joined,taker));
  assert.equal(joined.document.revision,1);
  assert.equal(joined.document.participants.buyer.token,undefined);
  assert.equal(view(joined.document).invite_email,undefined);
});
test('a seller can create a quest, and plain chat stays separate from scope approval',()=>{
  const room=newRoom({...input,creator:'seller',invite:giver.email},taker);
  const row=acceptRoom(room,giver);
  assert.equal(membership(row,taker),'seller');
  const count=row.document.messages.length;
  const d=apply(row.document,membership(row,giver),'chat',{text:'Please share your timeline.'});
  assert.equal(d.messages.length,count+1);
  assert.equal(d.messages.at(-1).actor,'buyer');
  assert.equal(d.ledger.length,0);
  assert.equal(d.revision,2);
});

import {questServer} from '../server/quests.mjs';
test('shared API verifies identity, rejects outsiders, derives the sender and checks concurrent revisions',async()=>{
  const identities={a:giver,b:taker,c:{id:crypto.randomUUID(),email:'third@example.org'}};
  const db=new Map();
  const client={
    auth:{getUser:async token=>({data:{user:identities[token]&&{...identities[token],email_confirmed_at:'2026-12-27'}}})},
    from(){
      const where={};
      let change;
      return {
        eq(k,v){where[k]=v;return this},
        select(){
          if(!change)return this;
          const row=db.get(change.id);
          if(row&&row.revision!==where.revision)return {data:[]};
          db.set(change.id,structuredClone(change));
          return {data:[{id:change.id}]};
        },
        maybeSingle:()=>({data:structuredClone(db.get(where.id))}),
        insert(row){change=row;return this},
        update(row){change=row;return this}
      };
    }
  };
  const handler=questServer({},client);
  const call=(token,path,payload)=>handler({
    method:payload?'POST':'GET',headers:{authorization:'Bearer '+token}
  },null,'/api/deals'+path,async()=>payload,(_,status,data)=>({status,data}));
  assert.equal((await call('bad','',input)).status,401);
  const created=await call('a','',input);
  assert.equal(created.status,201);
  const url='/'+created.data.deal.id;
  assert.equal((await call('c',url)).status,403);
  assert.equal((await call('b',url)).status,403);
  assert.equal((await call('b',url+'/accept',{})).status,200);
  const payload={revision:1,action:'chat',payload:{actor:'buyer',text:'Hi there'}};
  const responses=await Promise.all([call('b',url+'/action',payload),call('b',url+'/action',payload)]);
  assert.equal(responses.filter(x=>x.status===200).length,1);
  const saved=(await call('a',url)).data;
  assert.equal(saved.messages.at(-1).actor,'seller');
  assert.equal(saved.revision,2);
  assert.equal((await call('c',url+'/action',{...payload,revision:2})).status,403);
});

import {confirm} from '../server/checkout.mjs';
test('test checkout matches the authenticated payer, agreement and exact paise',()=>{
 const entry={amount:123456,ref:'v1'};
 const quest={id:'room',paymentPending:{payer:giver.id,target:entry.ref,sessionId:'cs_test_fake',amount:entry.amount,id:'pending'}};
 const session={id:'cs_test_fake',mode:'payment',status:'complete',livemode:false,payment_status:'paid',currency:'inr',amount_total:entry.amount,
   metadata:{payer:giver.id,target_id:entry.ref,deal_id:quest.id,payment_id:'pending'}};
 for(const patch of [{livemode:true},{payment_status:'unpaid'},{currency:'usd'},{amount_total:1},{metadata:{}}]){
   assert.throws(()=>confirm({...session,...patch},entry,quest,giver));
 }
 assert.throws(()=>confirm(session,entry,quest,taker));
 assert.throws(()=>confirm(session,entry,{id:'other'},giver));
 confirm(session,entry,quest,giver);
 assert.equal(entry.mode,'STRIPE_TEST');
 assert.equal(entry.checkout,session.id);
});

import {privateRooms} from '../server/store.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('local signed-in rooms isolate invitations, persist chat and reject stale writes',t=>{
  const dir=mkdtempSync(join(tmpdir(),'quest-local-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'private-quests.json');
  const db=privateRooms(file);
  const first=newRoom(input,giver);
  assert.ok(db.save(first));
  assert.equal(membership(db.find(first.id),taker),undefined);
  const joined=acceptRoom(first,taker);
  assert.ok(db.save(joined,first));
  assert.equal(db.save(acceptRoom(first,taker),first),false);
  const doc=apply(structuredClone(joined.document),'seller','chat',{text:'Ready for review'});
  assert.ok(db.save({...joined,document:doc,revision:doc.revision},joined));
  const saved=privateRooms(file).find(first.id);
  assert.equal(saved.document.messages.at(-1).text,'Ready for review');
  assert.equal(membership(saved,taker),'seller');
  assert.equal(membership(saved,{id:crypto.randomUUID()}),undefined);
});
