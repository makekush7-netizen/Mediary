import test from 'node:test';
import assert from 'node:assert/strict';
import {createCheckout,verifyCheckout,stripeMode,stripeRequest} from '../server/stripe.mjs';
import {pair,handleMcp,collect} from '../server/drafts.mjs';
import {trackRecord} from '../server/profile.mjs';
import {apply,current,seedDeal,view} from '../server/deals.mjs';

test('Server binds the sandbox session to a single quest, currency, amount and target',async()=>{
 const d={id:'quest'},payment={id:'attempt',action:'topup',target:'revision',payer:'client',amount:12345};
 const result=await createCheckout(d,payment,async(path,{params,idempotency})=>{
  assert.equal(path,'/checkout/sessions');
  assert.equal(params['line_items[0][price_data][unit_amount]'],'12345');
  assert.equal(params['metadata[payer]'],payment.payer);
  assert.equal(idempotency,payment.id);
  assert.equal(new URL(params.success_url).searchParams.get('checkout'),payment.id);
  return {id:'cs_test_abc',livemode:false,url:'https://checkout.stripe.com/g/pay/cs_test_abc'};
 });
 payment.sessionId=result.sessionId;
 const s={id:result.sessionId,mode:'payment',livemode:false,status:'complete',payment_status:'paid',currency:'inr',amount_total:12345,
  metadata:{deal_id:d.id,payment_id:payment.id,target_id:payment.target,payer:payment.payer}};
 assert.equal(verifyCheckout(s,d,payment),true);
 for(const change of [{status:'open'},{payment_status:'unpaid'}])assert.equal(verifyCheckout({...s,...change},d,payment),false);
 for(const change of [{livemode:true},{id:'cs_test_other'},{mode:'subscription'},{currency:'usd'},{amount_total:1},{metadata:{...s.metadata,target_id:'other'}}]){
  assert.throws(()=>verifyCheckout({...s,...change},d,payment));
 }
});
test('Reject live keys, unexpected production data, and untrusted redirect URLs',async t=>{
 const old=process.env;
 process.env={...old,STRIPE_TEST_SECRET_KEY:'sk_live_invalid'};
 t.after(()=>{process.env=old});
 assert.throws(stripeMode);
 process.env.STRIPE_TEST_SECRET_KEY='rk_test_mock';
 await assert.rejects(stripeRequest('/checkout/sessions/x',{fetcher:async()=>Response.json({livemode:true})}));
 await assert.rejects(createCheckout({id:'d'},{id:'i'},async()=>({id:'cs_test_bad',livemode:false,url:'https://checkout.stripe.com.example.org/'})));
});
test('MCP drafts pair to a single owner, only fill once and strip approval fields',()=>{
 const {key}=pair('seller');
 const rpc={jsonrpc:'2.0',id:1,method:'tools/call',params:{name:'fill_quest',arguments:{creator:'seller',title:'Scope',approved:true,amount:2000}}};
 assert.equal(handleMcp('bad',rpc).status,401);
 assert.equal(handleMcp(key,rpc).status,200);
 assert.ok(handleMcp(key,rpc).data.error);
 assert.throws(()=>collect(key,'another user'));
 assert.deepEqual(collect(key,'seller').draft,{creator:'seller',title:'Scope',amount:2000});
 assert.equal(handleMcp(key,rpc).status,401);
});
test('Profile reports only the participant’s role-specific totals',()=>{
 const [client,contractor]=trackRecord([{buyer:'a',seller:'b',state:'settled',approved:true},{buyer:'b',seller:'a',state:'funded'},{buyer:'b',seller:'c',state:'settled'}],'a');
 assert.equal(client.completed,1);assert.equal(client.mutual,1);assert.equal(contractor.active,1);assert.equal(contractor.completed,0);
});
test('Vague evidence triggers an advisory, stale approval cannot bind to replacement proof',()=>{
 const d=seedDeal(),o=current(d).obligations[0];
 apply(d,'buyer','declineAmendment',{id:d.amendments[0].id});
 apply(d,'seller','evidence',{obligationId:o.id,text:'jee'});
 assert.equal(view(d).insight.weak,1);
 const p={obligationId:o.id,id:d.evidence[0].id,decision:'accepted'};
 apply(d,'buyer','evaluateEvidence',p);
 apply(d,'seller','evidence',{obligationId:o.id,text:'evidence'});
 assert.throws(()=>apply(d,'buyer','evaluateEvidence',p));
 assert.equal(view(d).insight.release,0);
});
